package com.sentinel.modules.ai.dto;

import com.sentinel.modules.ai.entity.AssistantRunbook;

import java.time.Instant;
import java.util.UUID;

public record AssistantRunbookResponse(
        UUID id,
        UUID projectId,
        UUID endpointId,
        String title,
        String content,
        Instant createdAt,
        Instant updatedAt
) {
    public static AssistantRunbookResponse fromEntity(AssistantRunbook runbook) {
        return new AssistantRunbookResponse(
                runbook.getId(),
                runbook.getProject().getId(),
                runbook.getEndpoint() == null ? null : runbook.getEndpoint().getId(),
                runbook.getTitle(),
                runbook.getContent(),
                runbook.getCreatedAt(),
                runbook.getUpdatedAt()
        );
    }
}
