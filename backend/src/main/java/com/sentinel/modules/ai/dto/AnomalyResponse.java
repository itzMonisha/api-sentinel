package com.sentinel.modules.ai.dto;

import com.sentinel.modules.ai.entity.Anomaly;

import java.time.Instant;
import java.util.UUID;

public record AnomalyResponse(
        UUID id,
        UUID projectId,
        UUID endpointId,
        String endpointName,
        String endpointUrl,
        String anomalyType,
        String severity,
        String status,
        double anomalyScore,
        Long baselineP95Ms,
        Long observedLatencyMs,
        Double baselineErrorRate,
        Double observedErrorRate,
        int occurrenceCount,
        String summary,
        String metricsSnapshot,
        Instant detectedAt,
        Instant lastSeenAt
) {
    public static AnomalyResponse fromEntity(Anomaly anomaly) {
        return new AnomalyResponse(
                anomaly.getId(),
                anomaly.getProject().getId(),
                anomaly.getEndpoint().getId(),
                anomaly.getEndpoint().getName(),
                anomaly.getEndpoint().getUrl(),
                anomaly.getAnomalyType(),
                anomaly.getSeverity(),
                anomaly.getStatus(),
                anomaly.getAnomalyScore(),
                anomaly.getBaselineP95Ms(),
                anomaly.getObservedLatencyMs(),
                anomaly.getBaselineErrorRate(),
                anomaly.getObservedErrorRate(),
                anomaly.getOccurrenceCount(),
                anomaly.getSummary(),
                anomaly.getMetricsSnapshot(),
                anomaly.getDetectedAt(),
                anomaly.getLastSeenAt()
        );
    }
}
