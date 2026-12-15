package com.sentinel.modules.ai.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sentinel.modules.ai.dto.ReadOnlyTestsRequest;
import com.sentinel.modules.ai.dto.ReadOnlyTestsResponse;
import com.sentinel.modules.ai.dto.TestCaseExecutionResult;
import com.sentinel.modules.ai.entity.GeneratedTestSuite;
import com.sentinel.modules.ai.repository.GeneratedTestSuiteRepository;
import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.repository.ApiEndpointRepository;
import com.sentinel.modules.testing.assertion.AssertionEngine;
import com.sentinel.modules.testing.dto.AssertionDefinition;
import com.sentinel.modules.testing.dto.AssertionResult;
import com.sentinel.modules.testing.entity.AssertionType;
import com.sentinel.shared.net.HttpRequestSnapshot;
import com.sentinel.shared.net.HttpResponseSnapshot;
import com.sentinel.shared.net.SafeHttpClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

@Service
public class GeneratedTestSuiteExecutionService {

    private static final Logger log = LoggerFactory.getLogger(GeneratedTestSuiteExecutionService.class);
    private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS");
    private static final Set<String> SAFE_HEADERS = Set.of("accept", "content-type");
    private static final Pattern QUERY_KEY = Pattern.compile("^[A-Za-z0-9._~-]{1,80}$");
    private static final int MAX_CASES_PER_RUN = 5;
    private static final int REQUEST_TIMEOUT_MS = 2000;

    private final GeneratedTestSuiteRepository suiteRepository;
    private final ApiEndpointRepository endpointRepository;
    private final SafeHttpClient safeHttpClient;
    private final AssertionEngine assertionEngine;
    private final ObjectMapper objectMapper;

    public GeneratedTestSuiteExecutionService(
            GeneratedTestSuiteRepository suiteRepository,
            ApiEndpointRepository endpointRepository,
            SafeHttpClient safeHttpClient,
            AssertionEngine assertionEngine,
            ObjectMapper objectMapper) {
        this.suiteRepository = suiteRepository;
        this.endpointRepository = endpointRepository;
        this.safeHttpClient = safeHttpClient;
        this.assertionEngine = assertionEngine;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public ReadOnlyTestsResponse run(
            UUID projectId,
            ReadOnlyTestsRequest request) {
        if (request.readOnlyOnly() == null || !request.readOnlyOnly()) {
            throw new IllegalArgumentException("Only read-only generated tests are supported");
        }
        GeneratedTestSuite suite = null;
        ApiEndpoint endpoint;
        JsonNode cases;
        if (request.suiteId() != null) {
            suite = suiteRepository.findByIdAndProjectId(request.suiteId(), projectId)
                    .orElseThrow(() -> new IllegalArgumentException("Generated test suite was not found in project"));
            endpoint = suite.getEndpoint();
            cases = readCases(suite.getTestCasesPayload());
        } else if (request.endpointId() != null) {
            endpoint = endpointRepository.findByIdAndProjectIdAndDeletedAtIsNull(request.endpointId(), projectId)
                    .orElseThrow(() -> new IllegalArgumentException("Endpoint was not found in project"));
            cases = endpointProbeCases(endpoint);
        } else {
            throw new IllegalArgumentException("Either suiteId or endpointId is required");
        }
        if (endpoint == null || endpoint.getProject() == null
                || !projectId.equals(endpoint.getProject().getId())) {
            throw new IllegalArgumentException("Generated test suite endpoint does not belong to project");
        }

        int requestedLimit = request.maxCases() == null ? MAX_CASES_PER_RUN : request.maxCases();
        int limit = Math.min(requestedLimit, MAX_CASES_PER_RUN);
        List<TestCaseExecutionResult> results = new ArrayList<>();
        for (int index = 0; index < Math.min(cases.size(), limit); index++) {
            JsonNode testCase = cases.get(index);
            results.add(executeCase(testCase, endpoint, request.dryRun() != null && request.dryRun()));
        }
        int passed = (int) results.stream().filter(result -> "PASSED".equals(result.status())).count();
        int failed = (int) results.stream()
                .filter(result -> "FAILED".equals(result.status()) || "ERROR".equals(result.status()))
                .count();
        int skipped = (int) results.stream().filter(result -> "SKIPPED".equals(result.status())).count();
        return new ReadOnlyTestsResponse(
                projectId,
                suite == null ? null : suite.getId(),
                endpoint.getId(),
                true,
                request.dryRun() != null && request.dryRun(),
                results.size() - skipped,
                passed,
                failed,
                skipped,
                results);
    }

    private JsonNode endpointProbeCases(ApiEndpoint endpoint) {
        ArrayNode cases = objectMapper.createArrayNode();
        ObjectNode testCase = cases.addObject();
        testCase.put("case_id", UUID.randomUUID().toString());
        testCase.put("name", "Registered endpoint read-only check");
        testCase.put("http_method", endpoint.getHttpMethod());
        testCase.put("target_path", registeredPath(endpoint.getUrl()));
        testCase.putObject("headers").put("Accept", "application/json");
        testCase.putObject("query_params");
        testCase.putNull("request_body");
        testCase.put("safe_to_execute", SAFE_METHODS.contains(endpoint.getHttpMethod()));
        ArrayNode assertions = testCase.putArray("assertions");
        assertions.addObject()
                .put("type", "STATUS_CODE_IN_RANGE")
                .put("expected", "200-399");
        return cases;
    }

    private TestCaseExecutionResult executeCase(JsonNode testCase, ApiEndpoint endpoint, boolean dryRun) {
        String method = testCase.path("http_method").asText(testCase.path("httpMethod").asText(""));
        String name = testCase.path("name").asText("Generated test case");
        UUID caseId = parseUuid(testCase.path("case_id").asText(testCase.path("caseId").asText(null)));
        String unsafeReason = getUnsafeReason(testCase, endpoint, method);
        if (dryRun || unsafeReason != null) {
            return skipped(caseId, name, method, dryRun
                    ? "Dry run requested; no API request was sent."
                    : unsafeReason);
        }

        try {
            Map<String, String> headers = readSafeHeaders(testCase.path("headers"));
            Map<String, String> query = readSafeQuery(testCase.path("query_params"));
            String url = buildUrl(endpoint.getUrl(), query);
            HttpResponseSnapshot response = safeHttpClient.execute(HttpRequestSnapshot.builder()
                    .url(url)
                    .httpMethod(method)
                    .headers(headers)
                    .connectTimeoutMs(REQUEST_TIMEOUT_MS)
                    .readTimeoutMs(REQUEST_TIMEOUT_MS)
                    .followRedirects(false)
                    .build());
            List<AssertionResult> assertions = assertionEngine.evaluate(
                    readAssertions(testCase.path("assertions")),
                    response,
                    endpoint.getResponseSchema());
            boolean passed = response.isSuccess() && !assertions.isEmpty()
                    && assertions.stream().allMatch(AssertionResult::isPassed);
            String failure = passed ? null : response.getErrorMessage();
            if (!passed && failure == null) {
                failure = assertions.stream()
                        .filter(result -> !result.isPassed())
                        .map(AssertionResult::getMessage)
                        .findFirst()
                        .orElse("Generated test assertions failed");
            }
            return new TestCaseExecutionResult(
                    caseId,
                    name,
                    method,
                    response.isSuccess() ? (passed ? "PASSED" : "FAILED") : "ERROR",
                    response.getStatusCode() > 0 ? response.getStatusCode() : null,
                    Math.max(0, response.getResponseTimeMs()),
                    failure);
        } catch (IllegalArgumentException exception) {
            log.warn("Skipping malformed generated test case {}: {}", caseId, exception.getMessage());
            return skipped(caseId, name, method, "Generated case failed safety validation.");
        }
    }

    private String getUnsafeReason(JsonNode testCase, ApiEndpoint endpoint, String method) {
        if (!SAFE_METHODS.contains(method)) {
            return "Only GET, HEAD, and OPTIONS requests are allowed by MCP.";
        }
        if (!method.equalsIgnoreCase(endpoint.getHttpMethod())) {
            return "Generated request method does not match the registered endpoint.";
        }
        if (!testCase.path("safe_to_execute").asBoolean(testCase.path("safeToExecute").asBoolean(false))) {
            return testCase.path("manual_review_reason").asText(
                    testCase.path("manualReviewReason").asText("This case requires manual review."));
        }
        JsonNode body = testCase.has("request_body") ? testCase.get("request_body") : testCase.get("requestBody");
        if (body != null && !body.isNull()) {
            return "MCP execution never sends request bodies.";
        }
        String casePath = testCase.path("target_path").asText(testCase.path("targetPath").asText(""));
        try {
            if (!registeredPath(endpoint.getUrl()).equals(casePath)) {
                return "Generated request path does not match the registered endpoint.";
            }
        } catch (IllegalArgumentException exception) {
            return "Registered endpoint URL is invalid.";
        }
        return null;
    }

    private Map<String, String> readSafeHeaders(JsonNode node) {
        Map<String, String> headers = new LinkedHashMap<>();
        if (node == null || !node.isObject()) {
            return headers;
        }
        node.fields().forEachRemaining(entry -> {
            String key = entry.getKey();
            String value = entry.getValue().asText("");
            String lower = key.toLowerCase(Locale.ROOT);
            if (!SAFE_HEADERS.contains(lower) || value.length() > 200
                    || value.contains("\r") || value.contains("\n")) {
                throw new IllegalArgumentException("Header is not permitted for read-only execution");
            }
            headers.put(key, value);
        });
        return headers;
    }

    private Map<String, String> readSafeQuery(JsonNode node) {
        Map<String, String> query = new LinkedHashMap<>();
        if (node == null || !node.isObject()) {
            return query;
        }
        node.fields().forEachRemaining(entry -> {
            String key = entry.getKey();
            String value = entry.getValue().asText("");
            if (!QUERY_KEY.matcher(key).matches() || value.length() > 200
                    || value.contains("\r") || value.contains("\n")) {
                throw new IllegalArgumentException("Query parameter is not permitted for read-only execution");
            }
            query.put(key, value);
        });
        return query;
    }

    private List<AssertionDefinition> readAssertions(JsonNode node) {
        List<AssertionDefinition> assertions = new ArrayList<>();
        if (node == null || !node.isArray() || node.isEmpty()) {
            throw new IllegalArgumentException("Generated test case has no assertions");
        }
        for (JsonNode assertion : node) {
            AssertionType type;
            try {
                type = AssertionType.valueOf(assertion.path("type").asText());
            } catch (IllegalArgumentException exception) {
                throw new IllegalArgumentException("Generated test contains an unsupported assertion");
            }
            String property = assertion.path("target").asText(null);
            String expected = assertion.path("expected").asText("");
            assertions.add(AssertionDefinition.of(type, property, expected));
        }
        return assertions;
    }

    private String buildUrl(String endpointUrl, Map<String, String> query) {
        URI uri = URI.create(endpointUrl);
        String scheme = uri.getScheme();
        if (scheme == null || (!scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https"))
                || uri.getHost() == null || uri.getUserInfo() != null || uri.getFragment() != null) {
            throw new IllegalArgumentException("Registered endpoint URL is not safe for outbound requests");
        }
        if (query.isEmpty()) {
            return uri.toString();
        }
        StringBuilder url = new StringBuilder(uri.toString());
        url.append(uri.getRawQuery() == null ? '?' : '&');
        boolean first = true;
        for (Map.Entry<String, String> entry : query.entrySet()) {
            if (!first) {
                url.append('&');
            }
            url.append(URLEncoder.encode(entry.getKey(), StandardCharsets.UTF_8).replace("+", "%20"));
            url.append('=');
            url.append(URLEncoder.encode(entry.getValue(), StandardCharsets.UTF_8).replace("+", "%20"));
            first = false;
        }
        return url.toString();
    }

    private String registeredPath(String endpointUrl) {
        URI uri = URI.create(endpointUrl);
        String path = uri.getPath();
        return path == null || path.isBlank() ? "/" : path;
    }

    private JsonNode readCases(String json) {
        try {
            JsonNode parsed = objectMapper.readTree(json);
            if (parsed == null || !parsed.isArray()) {
                throw new IllegalStateException("Generated test suite payload must be a JSON array");
            }
            return parsed;
        } catch (com.fasterxml.jackson.core.JsonProcessingException exception) {
            throw new IllegalStateException("Generated test suite payload contains invalid JSON", exception);
        }
    }

    private UUID parseUuid(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(value);
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }

    private TestCaseExecutionResult skipped(UUID caseId, String name, String method, String reason) {
        String displayedMethod = method.isBlank() ? "GET" : method;
        return new TestCaseExecutionResult(caseId, name, displayedMethod, "SKIPPED", null, 0, reason);
    }
}
