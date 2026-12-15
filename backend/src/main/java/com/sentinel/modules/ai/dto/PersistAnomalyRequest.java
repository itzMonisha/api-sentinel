package com.sentinel.modules.ai.dto;

import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record PersistAnomalyRequest(
        @NotNull UUID projectId,
        @NotNull UUID endpointId,
        @NotBlank String anomalyType,
        @NotBlank String severity,
        @DecimalMin("0.0") @DecimalMax("1.0") double anomalyScore,
        Long baselineP95Ms,
        Long observedLatencyMs,
        @DecimalMin("0.0") @DecimalMax("1.0") Double baselineErrorRate,
        @DecimalMin("0.0") @DecimalMax("1.0") Double observedErrorRate,
        @NotBlank String detectionSource,
        @NotBlank @Size(max = 2000) String summary,
        @NotNull Map<String, Object> metricsSnapshot,
        @NotNull Instant detectedAt
) {
}
