package com.sentinel.modules.ai.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.sentinel.modules.ai.dto.PersistRootCauseReportRequest;
import com.sentinel.modules.ai.dto.RootCauseAnalysisRequest;
import com.sentinel.modules.ai.dto.RootCauseReportResponse;
import com.sentinel.modules.ai.service.RootCauseAnalysisService;
import com.sentinel.modules.ai.service.RootCauseContextService;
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
public class RootCauseAnalysisController {

    private final RootCauseAnalysisService analysisService;
    private final RootCauseContextService contextService;
    private final String internalToken;

    public RootCauseAnalysisController(
            RootCauseAnalysisService analysisService,
            RootCauseContextService contextService,
            @Value("${api-sentinel.ai.internal-token:dev-internal-token-change-in-prod}") String internalToken) {
        this.analysisService = analysisService;
        this.contextService = contextService;
        this.internalToken = internalToken;
    }

    @PostMapping("/projects/{projectId}/root-cause/analyze")
    public ApiResponse<JsonNode> analyze(
            @PathVariable UUID projectId,
            @Valid @RequestBody RootCauseAnalysisRequest request,
            @AuthenticationPrincipal UserPrincipal principal) {
        if (request.incidentId() == null && request.anomalyId() == null
                && request.endpointId() == null && request.traceId() == null) {
            throw new IllegalArgumentException("Provide an incident, anomaly, trace ID, or endpoint ID");
        }
        return ApiResponse.ok(analysisService.analyze(projectId, request, principal));
    }

    @GetMapping("/projects/{projectId}/root-cause-reports")
    public ApiResponse<List<RootCauseReportResponse>> getProjectReports(
            @PathVariable UUID projectId,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(analysisService.getProjectReports(projectId, principal));
    }

    @GetMapping("/projects/{projectId}/root-cause-reports/{reportId}")
    public ApiResponse<RootCauseReportResponse> getReport(
            @PathVariable UUID projectId,
            @PathVariable UUID reportId,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(analysisService.getReport(projectId, reportId, principal));
    }

    @GetMapping("/internal/ai/context/projects/{projectId}/root-cause")
    public ApiResponse<Object> fetchContext(
            @PathVariable UUID projectId,
            @RequestParam(required = false) UUID incidentId,
            @RequestParam(required = false) UUID anomalyId,
            @RequestParam(required = false) UUID endpointId,
            @RequestParam(required = false) String traceId,
            @RequestParam(defaultValue = "60") int lookbackMinutes,
            @RequestHeader(name = "X-Sentinel-Internal-Token", required = false) String providedToken) {
        verifyInternalToken(providedToken);
        if (lookbackMinutes < 1 || lookbackMinutes > 1440) {
            throw new IllegalArgumentException("lookbackMinutes must be between 1 and 1440");
        }
        return ApiResponse.ok(contextService.fetch(
                projectId, incidentId, anomalyId, endpointId, traceId, lookbackMinutes));
    }

    @PostMapping("/internal/ai/root-cause-reports")
    public ApiResponse<RootCauseReportResponse> persistReport(
            @RequestHeader(name = "X-Sentinel-Internal-Token", required = false) String providedToken,
            @Valid @RequestBody PersistRootCauseReportRequest request) {
        verifyInternalToken(providedToken);
        return ApiResponse.created(analysisService.persist(request), "Root-cause report saved");
    }

    @GetMapping("/internal/ai/context/projects/{projectId}/root-cause-reports/{reportId}")
    public ApiResponse<RootCauseReportResponse> fetchReportForAssistant(
            @PathVariable UUID projectId,
            @PathVariable UUID reportId,
            @RequestHeader(name = "X-Sentinel-Internal-Token", required = false) String providedToken) {
        verifyInternalToken(providedToken);
        return ApiResponse.ok(analysisService.getReportForAssistant(projectId, reportId));
    }

    private void verifyInternalToken(String providedToken) {
        if (providedToken == null || !MessageDigest.isEqual(
                providedToken.getBytes(StandardCharsets.UTF_8),
                internalToken.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid or missing internal service token");
        }
    }
}
