package com.sentinel.shared.redis;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.MapperFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Map;
import java.util.TreeMap;

/**
 * Deterministic SHA-256 cache-key generator producing compact, collision-resistant
 * Redis keys with canonical parameter ordering.
 */
public final class CacheKeyHasher {

    private static final String KEY_PREFIX = "sentinel:cache";
    private static final int HASH_HEX_LENGTH = 32; // 128-bit truncated SHA-256 prefix
    private static final ObjectMapper CANONICAL_MAPPER = JsonMapper.builder()
            .configure(MapperFeature.SORT_PROPERTIES_ALPHABETICALLY, true)
            .configure(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS, true)
            .build();

    private CacheKeyHasher() {
    }

    /**
     * Builds a deterministic Redis cache key: sentinel:cache:{namespace}:{scope}:{sha256_32}
     */
    public static String buildKey(String namespace, String scope, Object params) {
        String cleanNs = sanitizeSegment(namespace);
        String cleanScope = sanitizeSegment(scope);
        String digest = hashCanonical(params);
        return KEY_PREFIX + ":" + cleanNs + ":" + cleanScope + ":" + digest;
    }

    /**
     * Builds a deterministic Redis cache key from key-value parameter map.
     */
    public static String buildKey(String namespace, Map<String, ?> params) {
        String cleanNs = sanitizeSegment(namespace);
        TreeMap<String, Object> sorted = params == null ? new TreeMap<>() : new TreeMap<>(params);
        String digest = hashCanonical(sorted);
        return KEY_PREFIX + ":" + cleanNs + ":" + digest;
    }

    public static String hashCanonical(Object payload) {
        String canonical;
        if (payload == null) {
            canonical = "null";
        } else if (payload instanceof String s) {
            canonical = s;
        } else {
            try {
                canonical = CANONICAL_MAPPER.writeValueAsString(payload);
            } catch (JsonProcessingException e) {
                canonical = String.valueOf(payload);
            }
        }
        return sha256Hex(canonical).substring(0, HASH_HEX_LENGTH);
    }

    public static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest((input == null ? "" : input).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", e);
        }
    }

    private static String sanitizeSegment(String segment) {
        if (segment == null || segment.isBlank()) {
            return "default";
        }
        return segment.trim().toLowerCase().replaceAll("[^a-z0-9._-]", "_");
    }
}
