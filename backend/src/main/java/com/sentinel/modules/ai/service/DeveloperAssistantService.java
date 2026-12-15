package com.sentinel.modules.ai.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.sentinel.modules.ai.dto.AssistantChatRequest;
import com.sentinel.modules.ai.dto.AssistantRunbookResponse;
import com.sentinel.modules.ai.dto.CreateAssistantRunbookRequest;
import com.sentinel.modules.ai.entity.AssistantRunbook;
import com.sentinel.modules.ai.repository.AssistantRunbookRepository;
import com.sentinel.modules.monitoring.entity.Incident;
import com.sentinel.modules.monitoring.repository.IncidentRepository;
import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.entity.Project;
import com.sentinel.modules.project.entity.ProjectRole;
import com.sentinel.modules.project.service.ProjectSecurityService;
import com.sentinel.shared.exception.ResourceNotFoundException;
import com.sentinel.shared.security.UserPrincipal;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class DeveloperAssistantService {

    private final ProjectSecurityService projectSecurityService;
    private final IncidentRepository incidentRepository;
    private final AssistantRunbookRepository runbookRepository;
    private final RestClient aiServiceClient;
    private final String internalToken;

    public DeveloperAssistantService(
            ProjectSecurityService projectSecurityService,
            IncidentRepository incidentRepository,
            AssistantRunbookRepository runbookRepository,
            RestClient.Builder restClientBuilder,
            @Value("${api-sentinel.ai.base-url:http://localhost:8001}") String aiServiceBaseUrl,
            @Value("${api-sentinel.ai.internal-token:dev-internal-token-change-in-prod}") String internalToken) {
        this.projectSecurityService = projectSecurityService;
        this.incidentRepository = incidentRepository;
        this.runbookRepository = runbookRepository;
        this.aiServiceClient = restClientBuilder.baseUrl(aiServiceBaseUrl).build();
        this.internalToken = internalToken;
    }

    public JsonNode chat(UUID projectId, AssistantChatRequest request, UserPrincipal principal) {
        Project project = projectSecurityService.getAuthorizedProject(projectId, principal, ProjectRole.VIEWER);
        UUID endpointId = request.endpointId();
        if (endpointId != null) {
            projectSecurityService.getAuthorizedEndpoint(projectId, endpointId, principal, ProjectRole.VIEWER);
        }
        Incident incident = request.incidentId() == null ? null : incidentRepository.findById(request.incidentId())
                .filter(item -> item.getProject().getId().equals(project.getId()))
                .orElseThrow(() -> new ResourceNotFoundException("Incident not found: " + request.incidentId()));
        if (endpointId == null && incident != null && incident.getEndpoint() != null) {
            endpointId = incident.getEndpoint().getId();
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("project_id", projectId.toString());
        payload.put("user_id", principal.getId().toString());
        payload.put("session_id", request.sessionId() == null ? null : request.sessionId().toString());
        payload.put("message", request.message());
        payload.put("endpoint_id", endpointId == null ? null : endpointId.toString());
        payload.put("incident_id", request.incidentId() == null ? null : request.incidentId().toString());
        return postAi("/internal/v1/ai/assistant/chat", payload);
    }

    public JsonNode getSession(UUID projectId, UUID sessionId, UserPrincipal principal) {
        projectSecurityService.getAuthorizedProject(projectId, principal, ProjectRole.VIEWER);
        try {
            JsonNode response = aiServiceClient.get()
                    .uri(uriBuilder -> uriBuilder.path("/internal/v1/ai/assistant/sessions/{sessionId}")
                            .queryParam("project_id", projectId)
                            .queryParam("user_id", principal.getId())
                            .build(sessionId))
                    .header("X-Sentinel-Internal-Token", internalToken)
                    .retrieve()
                    .body(JsonNode.class);
            return readData(response, "assistant session");
        } catch (RestClientException exception) {
            throw serviceUnavailable(exception);
        }
    }

    @Transactional
    public AssistantRunbookResponse createRunbook(
            UUID projectId,
            CreateAssistantRunbookRequest request,
            UserPrincipal principal) {
        Project project = projectSecurityService.getAuthorizedProject(projectId, principal, ProjectRole.EDITOR);
        ApiEndpoint endpoint = request.endpointId() == null ? null
                : projectSecurityService.getAuthorizedEndpoint(projectId, request.endpointId(), principal, ProjectRole.EDITOR);
        AssistantRunbook runbook = new AssistantRunbook();
        runbook.setProject(project);
        runbook.setEndpoint(endpoint);
        runbook.setTitle(request.title().trim());
        runbook.setContent(request.content().trim());
        return AssistantRunbookResponse.fromEntity(runbookRepository.save(runbook));
    }

    @Transactional(readOnly = true)
    public List<AssistantRunbookResponse> listRunbooks(UUID projectId, UserPrincipal principal) {
        Project project = projectSecurityService.getAuthorizedProject(projectId, principal, ProjectRole.VIEWER);
        return runbookRepository.findByProjectIdOrderByUpdatedAtDesc(project.getId(), PageRequest.of(0, 100))
                .stream().map(AssistantRunbookResponse::fromEntity).toList();
    }

    private JsonNode postAi(String path, Object payload) {
        try {
            JsonNode response = aiServiceClient.post()
                    .uri(path)
                    .header("X-Sentinel-Internal-Token", internalToken)
                    .body(payload)
                    .retrieve()
                    .body(JsonNode.class);
            return readData(response, "developer assistant");
        } catch (RestClientException exception) {
            throw serviceUnavailable(exception);
        }
    }

    private JsonNode readData(JsonNode response, String operation) {
        if (response == null || !response.path("success").asBoolean() || response.get("data") == null) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "AI service returned an empty " + operation + " response");
        }
        return response.get("data");
    }

    private ResponseStatusException serviceUnavailable(RestClientException exception) {
        return new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Developer assistant service is unavailable",
                exception
        );
    }
}
