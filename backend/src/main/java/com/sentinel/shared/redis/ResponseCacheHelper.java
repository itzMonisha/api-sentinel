package com.sentinel.shared.redis;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;

/**
 * Redis response caching helper with deterministic SHA-256 key hashing,
 * explicit TTLs, and bounded jitter to prevent cache stampedes.
 */
@Component
public class ResponseCacheHelper {

    private static final Logger log = LoggerFactory.getLogger(ResponseCacheHelper.class);

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;

    public ResponseCacheHelper(StringRedisTemplate redisTemplate, ObjectMapper objectMapper) {
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
    }

    public <T> Optional<T> get(String cacheKey, Class<T> type) {
        try {
            String raw = redisTemplate.opsForValue().get(cacheKey);
            if (raw == null || raw.isBlank()) {
                return Optional.empty();
            }
            return Optional.of(objectMapper.readValue(raw, type));
        } catch (Exception ex) {
            log.debug("Cache read miss/error for key [{}]: {}", cacheKey, ex.getMessage());
            return Optional.empty();
        }
    }

    public <T> void put(String cacheKey, T value, Duration baseTtl, double jitterFraction) {
        if (value == null || baseTtl == null || baseTtl.isZero() || baseTtl.isNegative()) {
            return;
        }
        try {
            String json = objectMapper.writeValueAsString(value);
            Duration effectiveTtl = applyJitter(baseTtl, jitterFraction);
            redisTemplate.opsForValue().set(cacheKey, json, effectiveTtl);
        } catch (Exception ex) {
            log.debug("Cache write skipped for key [{}]: {}", cacheKey, ex.getMessage());
        }
    }

    public <T> T getOrLoad(String namespace, String scope, Object params, Class<T> type, Duration ttl, Supplier<T> loader) {
        String key = CacheKeyHasher.buildKey(namespace, scope, params);
        Optional<T> cached = get(key, type);
        if (cached.isPresent()) {
            return cached.get();
        }
        T loaded = loader.get();
        if (loaded != null) {
            put(key, loaded, ttl, 0.10);
        }
        return loaded;
    }

    public void evict(String cacheKey) {
        try {
            redisTemplate.delete(cacheKey);
        } catch (Exception ex) {
            log.debug("Cache eviction skipped for key [{}]: {}", cacheKey, ex.getMessage());
        }
    }

    /**
     * Applies bounded +/- jitter to prevent synchronized thundering-herd expirations.
     */
    public static Duration applyJitter(Duration baseTtl, double jitterFraction) {
        if (jitterFraction <= 0.0) {
            return baseTtl;
        }
        double clamped = Math.min(0.5, jitterFraction);
        long baseMs = Math.max(1000L, baseTtl.toMillis());
        long deltaMax = Math.max(1L, Math.round(baseMs * clamped));
        long offset = ThreadLocalRandom.current().nextLong(-deltaMax, deltaMax + 1);
        return Duration.ofMillis(Math.max(1000L, baseMs + offset));
    }
}
