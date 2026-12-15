package com.sentinel.modules.ai.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.sentinel.modules.ai.dto.AnomalyResponse;
import com.sentinel.modules.ai.dto.PersistAnomalyRequest;
import com.sentinel.modules.ai.dto.TelemetrySampleRequest;
import com.sentinel.modules.ai.service.AnomalyIngestionService;
import com.sentinel.modules.ai.service.AnomalyService;
import com.sentinel.modules.ai.service.AnomalyService.PersistedAnomalyResponse;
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
public class AnomalyController {

    private final AnomalyService anomalyService;
    private final AnomalyIngestionService ingestionService;
    private final String internalToken;

    public AnomalyController(
            AnomalyService anomalyService,
            AnomalyIngestionService ingestionService,
            @Value("${api-sentinel.ai.internal-token:dev-internal-token-change-in-prod}") String internalToken) {
        this.anomalyService = anomalyService;
        this.ingestionService = ingestionService;
        this.internalToken = internalToken;
    }

    @PostMapping("/projects/{projectId}/telemetry/samples")
    public ApiResponse<JsonNode> ingestTelemetry(
            @PathVariable UUID projectId,
            @Valid @RequestBody TelemetrySampleRequest request,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(ingestionService.ingest(projectId, request, principal));
    }

    @GetMapping("/projects/{projectId}/anomalies")
    public ApiResponse<List<AnomalyResponse>> getProjectAnomalies(
            @PathVariable UUID projectId,
            @RequestParam(defaultValue = "OPEN") String status,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(anomalyService.getProjectAnomalies(projectId, status, principal));
    }

    @PostMapping("/internal/ai/anomalies")
    public ApiResponse<PersistedAnomalyResponse> persistAnomaly(
            @RequestHeader(name = "X-Sentinel-Internal-Token", required = false) String providedToken,
            @Valid @RequestBody PersistAnomalyRequest request) {
        if (providedToken == null || !MessageDigest.isEqual(
                providedToken.getBytes(StandardCharsets.UTF_8),
                internalToken.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid or missing internal service token");
        }
        return ApiResponse.created(anomalyService.persist(request), "Anomaly saved");
    }
}
