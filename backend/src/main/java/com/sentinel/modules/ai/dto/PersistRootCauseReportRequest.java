package com.sentinel.modules.ai.dto;

import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record PersistRootCauseReportRequest(
        @NotNull UUID projectId,
        UUID incidentId,
        UUID endpointId,
        UUID anomalyId,
        @Size(max = 128) String traceId,
        @NotBlank @Size(max = 4000) String probableRootCause,
        @NotBlank @Size(max = 4000) String summary,
        @NotNull List<Map<String, Object>> contributingFactors,
        @NotNull List<Map<String, Object>> evidenceCitations,
        @NotNull List<String> recommendedRemediations,
        @NotNull List<String> similarIncidentIds,
        @NotNull Map<String, Object> analysisContext,
        @DecimalMin("0.0") @DecimalMax("1.0") double confidenceScore,
        @NotBlank @Size(max = 100) String modelUsed,
        @DecimalMin("0") Long latencyMs
) {
}
