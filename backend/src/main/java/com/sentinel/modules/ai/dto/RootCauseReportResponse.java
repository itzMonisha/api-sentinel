package com.sentinel.modules.ai.dto;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sentinel.modules.ai.entity.RootCauseReport;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record RootCauseReportResponse(
        UUID id,
        UUID projectId,
        UUID incidentId,
        UUID endpointId,
        String sourceType,
        String sourceId,
        String status,
        String probableRootCause,
        String summary,
        List<Map<String, Object>> contributingFactors,
        List<Map<String, Object>> evidenceCitations,
        List<String> recommendedRemediations,
        List<String> similarIncidentIds,
        Map<String, Object> analysisContext,
        Double confidenceScore,
        String modelUsed,
        Long latencyMs,
        Instant createdAt,
        Instant updatedAt
) {
    public static RootCauseReportResponse fromEntity(RootCauseReport report, ObjectMapper mapper) {
        return new RootCauseReportResponse(
                report.getId(),
                report.getProject().getId(),
                report.getIncident() == null ? null : report.getIncident().getId(),
                report.getEndpoint() == null ? null : report.getEndpoint().getId(),
                report.getSourceType(),
                report.getSourceId(),
                report.getStatus(),
                report.getProbableRootCause(),
                report.getSummary(),
                read(report.getContributingFactors(), new TypeReference<>() { }, mapper),
                read(report.getEvidenceCitations(), new TypeReference<>() { }, mapper),
                read(report.getRecommendedRemediations(), new TypeReference<>() { }, mapper),
                read(report.getSimilarIncidentIds(), new TypeReference<>() { }, mapper),
                read(report.getAnalysisContext(), new TypeReference<>() { }, mapper),
                report.getConfidenceScore(),
                report.getModelUsed(),
                report.getLatencyMs(),
                report.getCreatedAt(),
                report.getUpdatedAt()
        );
    }

    private static <T> T read(String value, TypeReference<T> type, ObjectMapper mapper) {
        if (value == null || value.isBlank()) return null;
        try {
            return mapper.readValue(value, type);
        } catch (Exception exception) {
            throw new IllegalStateException("Could not decode stored root-cause report JSON", exception);
        }
    }
}
