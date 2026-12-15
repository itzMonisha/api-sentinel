package com.sentinel.shared.redis;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class CacheKeyHasherTest {

    @Test
    @DisplayName("Produces identical cache keys regardless of parameter map insertion order")
    void shouldBeDeterministicAcrossMapOrdering() {
        Map<String, Object> first = new LinkedHashMap<>();
        first.put("endpointId", "ep-123");
        first.put("window", "1h");
        first.put("includeErrors", true);

        Map<String, Object> second = new LinkedHashMap<>();
        second.put("includeErrors", true);
        second.put("window", "1h");
        second.put("endpointId", "ep-123");

        String keyA = CacheKeyHasher.buildKey("Telemetry Rollups", "Endpoint-1", first);
        String keyB = CacheKeyHasher.buildKey("telemetry rollups", "endpoint-1", second);

        assertThat(keyA).isEqualTo(keyB);
        assertThat(keyA).startsWith("sentinel:cache:telemetry_rollups:endpoint-1:");
    }

    @Test
    @DisplayName("Produces distinct 32-hex digests for distinct payloads")
    void shouldProduceDistinctHashesForDistinctInputs() {
        String k1 = CacheKeyHasher.buildKey("rca", "inc-1", Map.of("limit", 10));
        String k2 = CacheKeyHasher.buildKey("rca", "inc-1", Map.of("limit", 20));

        assertThat(k1).isNotEqualTo(k2);
        String digest = k1.substring(k1.lastIndexOf(':') + 1);
        assertThat(digest).hasSize(32).matches("^[0-9a-f]{32}$");
    }
}
