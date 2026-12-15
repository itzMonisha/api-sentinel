package com.sentinel.modules.ai.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record TelemetrySampleRequest(
        @NotNull UUID endpointId,
        @Min(100) @Max(599) int statusCode,
        @Min(0) @Max(300000) long latencyMs,
        @Min(0) Long timestampMs,
        @Size(max = 128) @Pattern(regexp = "^[A-Za-z0-9._:-]*$") String traceId,
        @Size(max = 1000) String errorMessage
) {
}
