package com.sentinel.modules.ai.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.sentinel.modules.ai.entity.ApiRequestObservation;
import com.sentinel.modules.ai.repository.ApiRequestObservationRepository;
import com.sentinel.modules.ai.dto.TelemetrySampleRequest;
import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.entity.ProjectRole;
import com.sentinel.modules.project.service.ProjectSecurityService;
import com.sentinel.shared.security.UserPrincipal;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Service
public class AnomalyIngestionService {

    private final ProjectSecurityService projectSecurityService;
    private final ApiRequestObservationRepository observationRepository;
    private final RestClient aiServiceClient;
    private final String internalToken;

    public AnomalyIngestionService(
            ProjectSecurityService projectSecurityService,
            ApiRequestObservationRepository observationRepository,
            RestClient.Builder restClientBuilder,
            @Value("${api-sentinel.ai.base-url:http://localhost:8001}") String aiServiceBaseUrl,
            @Value("${api-sentinel.ai.internal-token:dev-internal-token-change-in-prod}") String internalToken) {
        this.projectSecurityService = projectSecurityService;
        this.observationRepository = observationRepository;
        this.aiServiceClient = restClientBuilder.baseUrl(aiServiceBaseUrl).build();
        this.internalToken = internalToken;
    }

    public JsonNode ingest(UUID projectId, TelemetrySampleRequest request, UserPrincipal principal) {
        ApiEndpoint endpoint = projectSecurityService.getAuthorizedEndpoint(
                projectId, request.endpointId(), principal, ProjectRole.EDITOR);
        String path = URI.create(endpoint.getUrl()).getRawPath();
        long observedAtMs = request.timestampMs() == null ? System.currentTimeMillis() : request.timestampMs();
        String errorMessage = request.statusCode() >= 400 ? sanitizeError(request.errorMessage()) : null;
        observationRepository.save(new ApiRequestObservation(
                endpoint.getProject(),
                endpoint,
                request.traceId(),
                request.statusCode(),
                request.latencyMs(),
                errorMessage,
                Instant.ofEpochMilli(observedAtMs)
        ));
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("project_id", projectId.toString());
        payload.put("endpoint_id", endpoint.getId().toString());
        payload.put("endpoint_name", endpoint.getName());
        payload.put("endpoint_path", path == null || path.isBlank() ? "/" : path);
        payload.put("status_code", request.statusCode());
        payload.put("latency_ms", request.latencyMs());
        payload.put("timestamp_ms", observedAtMs);
        payload.put("trace_id", request.traceId());
        payload.put("error_message", errorMessage);
        try {
            JsonNode result = aiServiceClient.post()
                    .uri("/internal/v1/ai/telemetry")
                    .header("X-Sentinel-Internal-Token", internalToken)
                    .body(payload)
                    .retrieve()
                    .body(JsonNode.class);
            if (result == null || !result.has("data")) {
                throw new IllegalStateException("AI service returned an empty telemetry response");
            }
            return result.get("data");
        } catch (RestClientException exception) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "AI anomaly detection service is unavailable",
                    exception
            );
        }
    }

    private String sanitizeError(String message) {
        if (message == null || message.isBlank()) return "HTTP error response";
        String sanitized = message
                .replaceAll("(?i)Bearer\\s+\\S+", "Bearer [REDACTED]")
                .replaceAll("(?i)(password|token|secret|api[_-]?key)=\\S+", "$1=[REDACTED]");
        return sanitized.length() > 1000 ? sanitized.substring(0, 1000) : sanitized;
    }
}
