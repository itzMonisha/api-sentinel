package com.sentinel.shared.redis;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Distributed Redis sliding-window rate limiter backed by an atomic Lua script.
 * Fails gracefully when Redis is unreachable in local/offline environments.
 */
@Component
public class DistributedRateLimiter {

    private static final Logger log = LoggerFactory.getLogger(DistributedRateLimiter.class);

    private final StringRedisTemplate redisTemplate;
    @SuppressWarnings("rawtypes")
    private final DefaultRedisScript<List> rateLimitScript;

    public DistributedRateLimiter(
            StringRedisTemplate redisTemplate,
            @Qualifier("distributedRateLimitScript") @SuppressWarnings("rawtypes") DefaultRedisScript<List> rateLimitScript) {
        this.redisTemplate = redisTemplate;
        this.rateLimitScript = rateLimitScript;
    }

    public static String rateLimitKey(String scope, String subject) {
        String cleanScope = scope == null ? "default" : scope.trim().toLowerCase().replaceAll("[^a-z0-9._-]", "_");
        String subjectHash = CacheKeyHasher.sha256Hex(subject == null ? "anonymous" : subject).substring(0, 24);
        return "sentinel:ratelimit:" + cleanScope + ":" + subjectHash;
    }

    @SuppressWarnings("unchecked")
    public RateLimitDecision checkLimit(String scope, String subject, int maxRequests, Duration window) {
        int effectiveMax = Math.max(1, maxRequests);
        long windowMs = Math.max(1000L, (window != null ? window : Duration.ofMinutes(1)).toMillis());
        long nowMs = Instant.now().toEpochMilli();
        long windowStartMs = nowMs - windowMs;
        String key = rateLimitKey(scope, subject);
        String member = nowMs + ":" + UUID.randomUUID().toString().substring(0, 8);

        try {
            List<Object> result = redisTemplate.execute(
                    rateLimitScript,
                    List.of(key),
                    String.valueOf(nowMs),
                    String.valueOf(windowStartMs),
                    String.valueOf(effectiveMax),
                    member,
                    String.valueOf(windowMs)
            );
            if (result == null || result.size() < 3) {
                return RateLimitDecision.allowFallback(effectiveMax, windowMs / 1000);
            }
            boolean allowed = toLong(result.get(0)) == 1L;
            long currentCount = toLong(result.get(1));
            long resetAfterSeconds = toLong(result.get(2));
            long remaining = Math.max(0L, effectiveMax - currentCount);
            return new RateLimitDecision(allowed, remaining, resetAfterSeconds, currentCount, false);
        } catch (Exception ex) {
            log.warn("Redis unavailable for distributed rate limit [{}]: {}", scope, ex.getMessage());
            return RateLimitDecision.allowFallback(effectiveMax, windowMs / 1000);
        }
    }

    private static long toLong(Object val) {
        if (val instanceof Number n) {
            return n.longValue();
        }
        return Long.parseLong(String.valueOf(val));
    }

    public record RateLimitDecision(
            boolean allowed,
            long remaining,
            long resetAfterSeconds,
            long currentCount,
            boolean degradedFallback
    ) {
        public static RateLimitDecision allowFallback(int maxRequests, long windowSeconds) {
            return new RateLimitDecision(true, maxRequests, windowSeconds, 0L, true);
        }
    }
}
