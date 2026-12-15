package com.sentinel.modules.ai.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sentinel.modules.ai.dto.GenerateTestSuiteRequest;
import com.sentinel.modules.ai.dto.GeneratedTestSuiteResponse;
import com.sentinel.modules.ai.entity.GeneratedTestSuite;
import com.sentinel.modules.ai.repository.GeneratedTestSuiteRepository;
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
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class GeneratedTestSuiteService {

    private static final List<String> DEFAULT_CATEGORIES =
            List.of("POSITIVE", "NEGATIVE", "AUTH", "BOUNDARY", "CONTRACT");

    private final ProjectSecurityService projectSecurityService;
    private final GeneratedTestSuiteRepository suiteRepository;
    private final RestClient aiServiceClient;
    private final ObjectMapper objectMapper;

    public GeneratedTestSuiteService(
            ProjectSecurityService projectSecurityService,
            GeneratedTestSuiteRepository suiteRepository,
            RestClient.Builder restClientBuilder,
            ObjectMapper objectMapper,
            @Value("${api-sentinel.ai.base-url:http://localhost:8001}") String aiServiceBaseUrl,
            @Value("${api-sentinel.ai.internal-token:dev-internal-token-change-in-prod}") String internalToken) {
        this.projectSecurityService = projectSecurityService;
        this.suiteRepository = suiteRepository;
        this.aiServiceClient = restClientBuilder
                .baseUrl(aiServiceBaseUrl)
                .defaultHeader("X-Sentinel-Internal-Token", internalToken)
                .build();
        this.objectMapper = objectMapper;
    }

    @Transactional
    public GeneratedTestSuiteResponse generate(
            UUID projectId,
            UUID endpointId,
            GenerateTestSuiteRequest request,
            UserPrincipal principal) {
        ApiEndpoint endpoint = projectSecurityService.getAuthorizedEndpoint(
                projectId, endpointId, principal, ProjectRole.VIEWER);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("project_id", projectId.toString());
        payload.put("endpoint_id", endpointId.toString());
        payload.put("endpoint_name", endpoint.getName());
        payload.put("http_method", endpoint.getHttpMethod());
        payload.put("target_path", endpointPath(endpoint.getUrl()));
        payload.put("headers", headerNames(endpoint.getHeaders()));
        payload.put("request_schema", endpoint.getRequestSchema());
        payload.put("response_schema", endpoint.getResponseSchema());
        payload.put("openapi_snippet", request.openapiSnippet());
        payload.put("categories", request.categories() == null || request.categories().isEmpty()
                ? DEFAULT_CATEGORIES : request.categories());
        payload.put("max_cases", request.maxCases() == null ? 10 : request.maxCases());

        JsonNode data;
        try {
            JsonNode response = aiServiceClient.post()
                    .uri("/internal/v1/ai/test-cases/generate")
                    .body(payload)
                    .retrieve()
                    .body(JsonNode.class);
            data = response == null ? null : response.path("data");
        } catch (RestClientResponseException exception) {
            throw mapAiServiceError(exception, "AI test-case generation service rejected the request");
        } catch (RestClientException exception) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "AI test-case generation service is unavailable",
                    exception);
        }
        if (data == null || !data.path("test_cases").isArray()) {
            throw new IllegalStateException("AI service returned an invalid generated test suite");
        }

        GeneratedTestSuite suite = new GeneratedTestSuite();
        suite.setProject(endpoint.getProject());
        suite.setEndpoint(endpoint);
        suite.setTitle(data.path("title").asText(endpoint.getName() + " generated tests"));
        suite.setStatus(data.path("status").asText("PENDING_REVIEW"));
        suite.setGenerationStrategy(data.path("generation_strategy").asText("OPENAPI_AND_RISK"));
        suite.setTestCasesPayload(serialize(data.path("test_cases")));
        suite.setRationale(data.path("rationale").asText(""));
        suite.setModelUsed(data.path("model_used").asText("schema-driven-test-synthesizer"));
        suite.setCaseCount(data.path("test_cases").size());
        return toResponse(suiteRepository.save(suite));
    }

    @Transactional(readOnly = true)
    public List<GeneratedTestSuiteResponse> list(UUID projectId, UserPrincipal principal) {
        Project project = projectSecurityService.getAuthorizedProject(projectId, principal, ProjectRole.VIEWER);
        return suiteRepository.findByProjectIdOrderByCreatedAtDesc(project.getId(), PageRequest.of(0, 100))
                .stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public GeneratedTestSuiteResponse get(UUID projectId, UUID suiteId, UserPrincipal principal) {
        projectSecurityService.getAuthorizedProject(projectId, principal, ProjectRole.VIEWER);
        return toResponse(findSuite(projectId, suiteId));
    }

    @Transactional(readOnly = true)
    public JsonNode runViaMcp(
            UUID projectId,
            UUID suiteId,
            int maxCases,
            boolean dryRun,
            UserPrincipal principal) {
        projectSecurityService.getAuthorizedProject(projectId, principal, ProjectRole.VIEWER);
        findSuite(projectId, suiteId);
        Map<String, Object> payload = Map.of(
                "project_id", projectId.toString(),
                "suite_id", suiteId.toString(),
                "read_only_only", true,
                "dry_run", dryRun,
                "max_cases", maxCases,
                "timeout_seconds", 15.0);
        try {
            JsonNode response = aiServiceClient.post()
                    .uri("/internal/v1/ai/test-cases/run-via-mcp")
                    .body(payload)
                    .retrieve()
                    .body(JsonNode.class);
            if (response == null || !response.path("success").asBoolean()) {
                throw new IllegalStateException("AI service returned an empty MCP execution response");
            }
            return response.path("data");
        } catch (RestClientResponseException exception) {
            throw mapAiServiceError(exception, "MCP test execution service rejected the request");
        } catch (RestClientException exception) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "MCP test execution service is unavailable",
                    exception);
        }
    }

    @Transactional(readOnly = true)
    public GeneratedTestSuite findSuite(UUID projectId, UUID suiteId) {
        return suiteRepository.findByIdAndProjectId(suiteId, projectId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Generated test suite not found in project: " + suiteId));
    }

    private GeneratedTestSuiteResponse toResponse(GeneratedTestSuite suite) {
        try {
            JsonNode cases = objectMapper.readTree(suite.getTestCasesPayload());
            return new GeneratedTestSuiteResponse(
                    suite.getId(),
                    suite.getProject().getId(),
                    suite.getEndpoint().getId(),
                    suite.getTitle(),
                    suite.getStatus(),
                    suite.getGenerationStrategy(),
                    cases,
                    suite.getRationale(),
                    suite.getModelUsed(),
                    suite.getCaseCount(),
                    suite.getCreatedAt());
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Stored generated test cases contain invalid JSON", exception);
        }
    }

    private String serialize(JsonNode value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Could not serialize generated test cases", exception);
        }
    }

    private String endpointPath(String endpointUrl) {
        try {
            URI uri = URI.create(endpointUrl);
            String path = uri.getPath();
            return path == null || path.isBlank() ? "/" : path;
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Registered endpoint URL is invalid", exception);
        }
    }

    private Map<String, String> headerNames(String headersJson) {
        Map<String, String> names = new LinkedHashMap<>();
        if (headersJson == null || headersJson.isBlank()) {
            return names;
        }
        try {
            JsonNode headers = objectMapper.readTree(headersJson);
            if (headers != null && headers.isObject()) {
                headers.fieldNames().forEachRemaining(name -> names.put(name, ""));
            }
            return names;
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Registered endpoint headers contain invalid JSON", exception);
        }
    }

    private ResponseStatusException mapAiServiceError(RestClientResponseException exception, String message) {
        int status = exception.getStatusCode().value();
        HttpStatus resolvedStatus = HttpStatus.resolve(status);
        if (resolvedStatus != null && resolvedStatus.is4xxClientError()
                && resolvedStatus != HttpStatus.UNAUTHORIZED && resolvedStatus != HttpStatus.FORBIDDEN) {
            return new ResponseStatusException(resolvedStatus, message, exception);
        }
        return new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "AI service could not complete the request",
                exception);
    }
}
