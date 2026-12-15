package com.sentinel.modules.ai.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record CreateAssistantRunbookRequest(
        UUID endpointId,
        @NotBlank @Size(max = 255) String title,
        @NotBlank @Size(max = 12000) String content
) {
}
