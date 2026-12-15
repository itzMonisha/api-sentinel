package com.sentinel.modules.ai.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.sentinel.modules.ai.dto.GenerateTestSuiteRequest;
import com.sentinel.modules.ai.dto.GeneratedTestSuiteResponse;
import com.sentinel.modules.ai.dto.ReadOnlyTestsRequest;
import com.sentinel.modules.ai.dto.ReadOnlyTestsResponse;
import com.sentinel.modules.ai.dto.RunGeneratedTestSuiteRequest;
import com.sentinel.modules.ai.service.GeneratedTestSuiteExecutionService;
import com.sentinel.modules.ai.service.GeneratedTestSuiteService;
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
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class GeneratedTestSuiteController {

    private final GeneratedTestSuiteService suiteService;
    private final GeneratedTestSuiteExecutionService executionService;
    private final String internalToken;

    public GeneratedTestSuiteController(
            GeneratedTestSuiteService suiteService,
            GeneratedTestSuiteExecutionService executionService,
            @Value("${api-sentinel.ai.internal-token:dev-internal-token-change-in-prod}") String internalToken) {
        this.suiteService = suiteService;
        this.executionService = executionService;
        this.internalToken = internalToken;
    }

    @PostMapping("/projects/{projectId}/endpoints/{endpointId}/generated-test-suites")
    public ApiResponse<GeneratedTestSuiteResponse> generate(
            @PathVariable UUID projectId,
            @PathVariable UUID endpointId,
            @Valid @RequestBody GenerateTestSuiteRequest request,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.created(
                suiteService.generate(projectId, endpointId, request, principal),
                "AI test suite generated");
    }

    @GetMapping("/projects/{projectId}/generated-test-suites")
    public ApiResponse<List<GeneratedTestSuiteResponse>> list(
            @PathVariable UUID projectId,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(suiteService.list(projectId, principal));
    }

    @GetMapping("/projects/{projectId}/generated-test-suites/{suiteId}")
    public ApiResponse<GeneratedTestSuiteResponse> get(
            @PathVariable UUID projectId,
            @PathVariable UUID suiteId,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(suiteService.get(projectId, suiteId, principal));
    }

    @PostMapping("/projects/{projectId}/generated-test-suites/{suiteId}/run-via-mcp")
    public ApiResponse<JsonNode> runViaMcp(
            @PathVariable UUID projectId,
            @PathVariable UUID suiteId,
            @Valid @RequestBody RunGeneratedTestSuiteRequest request,
            @AuthenticationPrincipal UserPrincipal principal) {
        int maxCases = request.maxCases() == null ? 5 : request.maxCases();
        return ApiResponse.ok(suiteService.runViaMcp(
                projectId, suiteId, maxCases, Boolean.TRUE.equals(request.dryRun()), principal));
    }

    @PostMapping("/internal/ai/context/projects/{projectId}/read-only-tests")
    public ApiResponse<ReadOnlyTestsResponse> runReadOnlyTests(
            @PathVariable UUID projectId,
            @RequestHeader(name = "X-Sentinel-Internal-Token", required = false) String providedToken,
            @Valid @RequestBody ReadOnlyTestsRequest request) {
        verifyInternalToken(providedToken);
        return ApiResponse.ok(executionService.run(projectId, request));
    }

    private void verifyInternalToken(String providedToken) {
        if (providedToken == null || !MessageDigest.isEqual(
                providedToken.getBytes(StandardCharsets.UTF_8),
                internalToken.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid or missing internal service token");
        }
    }
}
