package com.sentinel.shared.redis;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.data.redis.core.script.DefaultRedisScript;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

class RedisHelpersTest {

    @Test
    @DisplayName("Aggregates sliding-window samples into accurate percentiles, average, and error rate")
    void shouldAggregateSlidingWindowMetricsAccurately() {
        List<String> members = List.of(
                "1700000001000:200:1:10:aaaa1111",
                "1700000002000:200:1:20:bbbb2222",
                "1700000003000:200:1:30:cccc3333",
                "1700000004000:500:0:100:dddd4444",
                "malformed_entry"
        );

        SlidingWindowTelemetryHelper.SlidingWindowStats stats = SlidingWindowTelemetryHelper.aggregateMembers(members);

        assertThat(stats.totalCount()).isEqualTo(4);
        assertThat(stats.successCount()).isEqualTo(3);
        assertThat(stats.errorCount()).isEqualTo(1);
        assertThat(stats.errorRate()).isEqualTo(0.25);
        assertThat(stats.avgLatencyMs()).isEqualTo(40.0);
        assertThat(stats.minLatencyMs()).isEqualTo(10);
        assertThat(stats.maxLatencyMs()).isEqualTo(100);
        assertThat(stats.p50LatencyMs()).isEqualTo(20.0);
        assertThat(stats.p95LatencyMs()).isEqualTo(100.0);
    }

    @Test
    @DisplayName("SlidingWindowTelemetryHelper degrades safely when Redis is unavailable")
    void shouldDegradeSafelyWhenRedisThrowsOnWrite() {
        StringRedisTemplate template = Mockito.mock(StringRedisTemplate.class);
        DefaultRedisScript<Long> script = new DefaultRedisScript<>();
        when(template.execute(eq(script), anyList(), any(Object[].class)))
                .thenThrow(new RuntimeException("Connection refused"));

        SlidingWindowTelemetryHelper helper = new SlidingWindowTelemetryHelper(template, script);
        long res = helper.recordSample(UUID.randomUUID(), 200, true, 42L, Instant.now());
        assertThat(res).isEqualTo(-1L);
    }

    @Test
    @DisplayName("DistributedRateLimiter parses Lua allow/deny decisions and falls back gracefully")
    @SuppressWarnings("rawtypes")
    void shouldHandleDistributedRateLimiterDecisions() {
        StringRedisTemplate template = Mockito.mock(StringRedisTemplate.class);
        DefaultRedisScript<List> script = new DefaultRedisScript<>();
        DistributedRateLimiter limiter = new DistributedRateLimiter(template, script);

        when(template.execute(eq(script), anyList(), any(), any(), any(), any(), any()))
                .thenReturn(List.of(1L, 3L, 58L))
                .thenReturn(List.of(0L, 15L, 42L))
                .thenThrow(new RuntimeException("Redis down"));

        DistributedRateLimiter.RateLimitDecision d1 = limiter.checkLimit("ai_chat", "user-1", 15, Duration.ofMinutes(1));
        assertThat(d1.allowed()).isTrue();
        assertThat(d1.remaining()).isEqualTo(12);
        assertThat(d1.degradedFallback()).isFalse();

        DistributedRateLimiter.RateLimitDecision d2 = limiter.checkLimit("ai_chat", "user-1", 15, Duration.ofMinutes(1));
        assertThat(d2.allowed()).isFalse();
        assertThat(d2.remaining()).isZero();
        assertThat(d2.resetAfterSeconds()).isEqualTo(42L);

        DistributedRateLimiter.RateLimitDecision d3 = limiter.checkLimit("ai_chat", "user-1", 15, Duration.ofMinutes(1));
        assertThat(d3.allowed()).isTrue();
        assertThat(d3.degradedFallback()).isTrue();
    }

    @Test
    @DisplayName("ResponseCacheHelper caches loader result and clamps TTL jitter")
    @SuppressWarnings("unchecked")
    void shouldCacheResponseAndApplyBoundedJitter() {
        StringRedisTemplate template = Mockito.mock(StringRedisTemplate.class);
        ValueOperations<String, String> valueOps = Mockito.mock(ValueOperations.class);
        when(template.opsForValue()).thenReturn(valueOps);
        when(valueOps.get(any())).thenReturn(null).thenReturn("{\"status\":\"OK\"}");

        ResponseCacheHelper cache = new ResponseCacheHelper(template, new ObjectMapper());
        AtomicInteger loads = new AtomicInteger(0);

        SamplePayload first = cache.getOrLoad("health", "ep-1", "k1", SamplePayload.class, Duration.ofMinutes(5), () -> {
            loads.incrementAndGet();
            return new SamplePayload("OK");
        });
        SamplePayload second = cache.getOrLoad("health", "ep-1", "k1", SamplePayload.class, Duration.ofMinutes(5), () -> {
            loads.incrementAndGet();
            return new SamplePayload("SHOULD_NOT_LOAD");
        });

        assertThat(first.status()).isEqualTo("OK");
        assertThat(second.status()).isEqualTo("OK");
        assertThat(loads.get()).isEqualTo(1);

        Duration jittered = ResponseCacheHelper.applyJitter(Duration.ofSeconds(100), 0.10);
        assertThat(jittered.toMillis()).isBetween(90_000L, 110_000L);
    }

    public record SamplePayload(String status) {
    }
}
