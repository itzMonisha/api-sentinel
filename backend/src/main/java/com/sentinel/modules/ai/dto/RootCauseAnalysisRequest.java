package com.sentinel.modules.ai.dto;

import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Pattern;

import java.util.UUID;

public record RootCauseAnalysisRequest(
        UUID incidentId,
        UUID anomalyId,
        UUID endpointId,
        @Size(max = 128) @Pattern(regexp = "^[A-Za-z0-9._:-]+$") String traceId,
        @Size(max = 4000) String failureSummary
) {
}
