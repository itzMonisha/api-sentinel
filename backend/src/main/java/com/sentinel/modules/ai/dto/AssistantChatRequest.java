package com.sentinel.modules.ai.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record AssistantChatRequest(
        UUID sessionId,
        @NotBlank @Size(max = 8000) String message,
        UUID endpointId,
        UUID incidentId
) {
}
