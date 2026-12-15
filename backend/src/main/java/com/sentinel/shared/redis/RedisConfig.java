package com.sentinel.shared.redis;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;

/**
 * Redis configuration providing pooled StringRedisTemplate and atomic Lua scripts
 * for bounded sliding-window telemetry and distributed rate limiting.
 */
@Configuration
public class RedisConfig {

    /**
     * Atomic Lua script that records a telemetry sample into a time-bounded ZSET
     * and a fixed-capacity latency ring LIST in one round-trip.
     *
     * KEYS[1] = sliding-window ZSET key
     * KEYS[2] = bounded latency ring LIST key
     * ARGV[1] = sample score (epoch millis)
     * ARGV[2] = sample member payload ("ts:status:ok:latencyMs:uid")
     * ARGV[3] = cutoff epoch millis (nowMs - windowMs)
     * ARGV[4] = max ZSET entries (e.g. 1440)
     * ARGV[5] = TTL millis (e.g. 90000000)
     * ARGV[6] = latency value string for ring buffer
     * ARGV[7] = max ring index (maxRingSize - 1, e.g. 299)
     */
    private static final String SLIDING_WINDOW_RECORD_LUA = """
            redis.call('ZADD', KEYS[1], tonumber(ARGV[1]), ARGV[2])
            redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', tonumber(ARGV[3]))
            local count = redis.call('ZCARD', KEYS[1])
            local maxEntries = tonumber(ARGV[4])
            if count > maxEntries then
                redis.call('ZREMRANGEBYRANK', KEYS[1], 0, count - maxEntries - 1)
            end
            redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[5]))

            redis.call('LPUSH', KEYS[2], ARGV[6])
            redis.call('LTRIM', KEYS[2], 0, tonumber(ARGV[7]))
            redis.call('PEXPIRE', KEYS[2], tonumber(ARGV[5]))
            return redis.call('ZCARD', KEYS[1])
            """;

    /**
     * Atomic Lua script for distributed sliding-window rate limiting.
     *
     * KEYS[1] = rate limit ZSET key
     * ARGV[1] = now epoch millis
     * ARGV[2] = window start epoch millis (nowMs - windowMs)
     * ARGV[3] = max allowed requests in window
     * ARGV[4] = unique member id
     * ARGV[5] = window TTL millis
     *
     * Returns {allowed (1 or 0), currentCount, resetAfterSeconds}
     */
    private static final String DISTRIBUTED_RATE_LIMIT_LUA = """
            local now = tonumber(ARGV[1])
            local windowStart = tonumber(ARGV[2])
            local limit = tonumber(ARGV[3])
            local ttlMs = tonumber(ARGV[5])

            redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', windowStart)
            local current = redis.call('ZCARD', KEYS[1])
            if current >= limit then
                local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
                local resetMs = ttlMs
                if oldest[2] then
                    resetMs = math.max(0, (tonumber(oldest[2]) + ttlMs) - now)
                end
                return {0, current, math.ceil(resetMs / 1000)}
            end
            redis.call('ZADD', KEYS[1], now, ARGV[4])
            redis.call('PEXPIRE', KEYS[1], ttlMs)
            return {1, current + 1, math.ceil(ttlMs / 1000)}
            """;

    @Bean
    public StringRedisTemplate stringRedisTemplate(RedisConnectionFactory connectionFactory) {
        return new StringRedisTemplate(connectionFactory);
    }

    @Bean("slidingWindowRecordScript")
    public DefaultRedisScript<Long> slidingWindowRecordScript() {
        DefaultRedisScript<Long> script = new DefaultRedisScript<>();
        script.setScriptText(SLIDING_WINDOW_RECORD_LUA);
        script.setResultType(Long.class);
        return script;
    }

    @Bean("distributedRateLimitScript")
    @SuppressWarnings("rawtypes")
    public DefaultRedisScript<java.util.List> distributedRateLimitScript() {
        DefaultRedisScript<java.util.List> script = new DefaultRedisScript<>();
        script.setScriptText(DISTRIBUTED_RATE_LIMIT_LUA);
        script.setResultType(java.util.List.class);
        return script;
    }
}
