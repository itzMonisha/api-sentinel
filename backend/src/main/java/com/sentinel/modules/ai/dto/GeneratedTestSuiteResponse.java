package com.sentinel.modules.ai.dto;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.UUID;

public record GeneratedTestSuiteResponse(
        UUID id,
        UUID projectId,
        UUID endpointId,
        String title,
        String status,
        String generationStrategy,
        JsonNode testCases,
        String rationale,
        String modelUsed,
        int caseCount,
        Instant createdAt
) {
}
