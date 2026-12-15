package com.sentinel.modules.ai.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.sentinel.modules.ai.dto.AssistantChatRequest;
import com.sentinel.modules.ai.dto.AssistantRunbookResponse;
import com.sentinel.modules.ai.dto.CreateAssistantRunbookRequest;
import com.sentinel.modules.ai.service.AssistantMemoryContextService;
import com.sentinel.modules.ai.service.DeveloperAssistantService;
import com.sentinel.shared.model.ApiResponse;
import com.sentinel.shared.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class DeveloperAssistantController {

    private final DeveloperAssistantService assistantService;
    private final AssistantMemoryContextService memoryContextService;
    private final String internalToken;

    public DeveloperAssistantController(
            DeveloperAssistantService assistantService,
            AssistantMemoryContextService memoryContextService,
            @Value("${api-sentinel.ai.internal-token:dev-internal-token-change-in-prod}") String internalToken) {
        this.assistantService = assistantService;
        this.memoryContextService = memoryContextService;
        this.internalToken = internalToken;
    }

    @PostMapping("/projects/{projectId}/assistant/chat")
    public ApiResponse<JsonNode> chat(
            @PathVariable UUID projectId,
            @Valid @RequestBody AssistantChatRequest request,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(assistantService.chat(projectId, request, principal));
    }

    @GetMapping("/projects/{projectId}/assistant/sessions/{sessionId}")
    public ApiResponse<JsonNode> getSession(
            @PathVariable UUID projectId,
            @PathVariable UUID sessionId,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(assistantService.getSession(projectId, sessionId, principal));
    }

    @PostMapping("/projects/{projectId}/assistant/runbooks")
    public ApiResponse<AssistantRunbookResponse> createRunbook(
            @PathVariable UUID projectId,
            @Valid @RequestBody CreateAssistantRunbookRequest request,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.created(
                assistantService.createRunbook(projectId, request, principal),
                "Runbook added to assistant memory");
    }

    @GetMapping("/projects/{projectId}/assistant/runbooks")
    public ApiResponse<List<AssistantRunbookResponse>> listRunbooks(
            @PathVariable UUID projectId,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(assistantService.listRunbooks(projectId, principal));
    }

    @GetMapping("/internal/ai/context/projects/{projectId}/assistant")
    public ApiResponse<Object> fetchAssistantContext(
            @PathVariable UUID projectId,
            @RequestParam(required = false) UUID endpointId,
            @RequestParam(required = false) UUID incidentId,
            @RequestHeader(name = "X-Sentinel-Internal-Token", required = false) String providedToken) {
        verifyInternalToken(providedToken);
        return ApiResponse.ok(memoryContextService.fetch(projectId, endpointId, incidentId));
    }

    private void verifyInternalToken(String providedToken) {
        if (providedToken == null || !MessageDigest.isEqual(
                providedToken.getBytes(StandardCharsets.UTF_8),
                internalToken.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid or missing internal service token");
        }
    }
}
