package com.sentinel.shared.redis;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Bounded Redis sliding-window telemetry helper storing per-endpoint time-windowed
 * samples (ZSET) and fixed-capacity latency ring buffers (LIST) for O(log N) / O(1)
 * percentile and error-rate calculation.
 */
@Component
public class SlidingWindowTelemetryHelper {

    private static final Logger log = LoggerFactory.getLogger(SlidingWindowTelemetryHelper.class);

    public static final long DEFAULT_WINDOW_MS = Duration.ofHours(24).toMillis();
    public static final int DEFAULT_MAX_WINDOW_ENTRIES = 1440;
    public static final int DEFAULT_RING_CAPACITY = 300;
    public static final long DEFAULT_TTL_MS = Duration.ofHours(25).toMillis();

    private final StringRedisTemplate redisTemplate;
    private final DefaultRedisScript<Long> slidingWindowRecordScript;

    public SlidingWindowTelemetryHelper(
            StringRedisTemplate redisTemplate,
            @Qualifier("slidingWindowRecordScript") DefaultRedisScript<Long> slidingWindowRecordScript) {
        this.redisTemplate = redisTemplate;
        this.slidingWindowRecordScript = slidingWindowRecordScript;
    }

    public static String windowKey(UUID endpointId) {
        return "sentinel:metrics:ep:" + endpointId + ":win";
    }

    public static String ringKey(UUID endpointId) {
        return "sentinel:metrics:ep:" + endpointId + ":ring";
    }

    /**
     * Atomically records a probe/request sample into both the bounded sliding window
     * and the fixed-capacity latency ring buffer.
     */
    public long recordSample(UUID endpointId, int statusCode, boolean success, long latencyMs, Instant timestamp) {
        long nowMs = (timestamp != null ? timestamp : Instant.now()).toEpochMilli();
        long cutoffMs = nowMs - DEFAULT_WINDOW_MS;
        String uniqueSuffix = UUID.randomUUID().toString().substring(0, 8);
        String member = nowMs + ":" + statusCode + ":" + (success ? 1 : 0) + ":" + Math.max(0, latencyMs) + ":" + uniqueSuffix;

        try {
            Long size = redisTemplate.execute(
                    slidingWindowRecordScript,
                    List.of(windowKey(endpointId), ringKey(endpointId)),
                    String.valueOf(nowMs),
                    member,
                    String.valueOf(cutoffMs),
                    String.valueOf(DEFAULT_MAX_WINDOW_ENTRIES),
                    String.valueOf(DEFAULT_TTL_MS),
                    String.valueOf(Math.max(0, latencyMs)),
                    String.valueOf(DEFAULT_RING_CAPACITY - 1)
            );
            return size != null ? size : 0L;
        } catch (Exception ex) {
            log.warn("Redis unavailable while recording sliding-window metric for endpoint {}: {}", endpointId, ex.getMessage());
            return -1L;
        }
    }

    /**
     * Reads samples within the requested lookback duration and computes bounded latency & error stats.
     */
    public SlidingWindowStats computeWindowStats(UUID endpointId, Duration lookback) {
        long nowMs = Instant.now().toEpochMilli();
        long sinceMs = nowMs - Math.max(1000L, (lookback != null ? lookback : Duration.ofHours(1)).toMillis());

        try {
            Set<String> members = redisTemplate.opsForZSet().rangeByScore(windowKey(endpointId), sinceMs, nowMs);
            if (members == null || members.isEmpty()) {
                return SlidingWindowStats.empty();
            }
            return aggregateMembers(members);
        } catch (Exception ex) {
            log.warn("Redis unavailable while reading sliding-window stats for endpoint {}: {}", endpointId, ex.getMessage());
            return SlidingWindowStats.empty();
        }
    }

    /**
     * Pure deterministic aggregation helper (also unit-tested directly).
     */
    public static SlidingWindowStats aggregateMembers(Iterable<String> members) {
        List<Long> latencies = new ArrayList<>();
        long total = 0;
        long successes = 0;
        long sumLatency = 0;
        long minLatency = Long.MAX_VALUE;
        long maxLatency = Long.MIN_VALUE;

        for (String member : members) {
            if (member == null || member.isBlank()) {
                continue;
            }
            String[] parts = member.split(":");
            if (parts.length < 4) {
                continue;
            }
            try {
                boolean ok = "1".equals(parts[2]);
                long lat = Long.parseLong(parts[3]);
                total++;
                if (ok) {
                    successes++;
                }
                latencies.add(lat);
                sumLatency += lat;
                if (lat < minLatency) minLatency = lat;
                if (lat > maxLatency) maxLatency = lat;
            } catch (NumberFormatException ignored) {
                // Skip malformed entry safely
            }
        }

        if (total == 0) {
            return SlidingWindowStats.empty();
        }

        Collections.sort(latencies);
        long failures = total - successes;
        double errorRate = Math.round(((double) failures / total) * 10000.0) / 10000.0;
        double avgMs = Math.round(((double) sumLatency / total) * 100.0) / 100.0;

        return new SlidingWindowStats(
                total,
                successes,
                failures,
                errorRate,
                avgMs,
                minLatency,
                maxLatency,
                percentile(latencies, 0.50),
                percentile(latencies, 0.95),
                percentile(latencies, 0.99)
        );
    }

    private static double percentile(List<Long> sorted, double p) {
        if (sorted.isEmpty()) return 0.0;
        int idx = (int) Math.ceil(p * sorted.size()) - 1;
        idx = Math.max(0, Math.min(idx, sorted.size() - 1));
        return sorted.get(idx);
    }

    public record SlidingWindowStats(
            long totalCount,
            long successCount,
            long errorCount,
            double errorRate,
            double avgLatencyMs,
            long minLatencyMs,
            long maxLatencyMs,
            double p50LatencyMs,
            double p95LatencyMs,
            double p99LatencyMs
    ) {
        public static SlidingWindowStats empty() {
            return new SlidingWindowStats(0, 0, 0, 0.0, 0.0, 0L, 0L, 0.0, 0.0, 0.0);
        }
    }
}
