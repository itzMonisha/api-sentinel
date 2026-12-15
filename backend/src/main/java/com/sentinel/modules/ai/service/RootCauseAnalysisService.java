package com.sentinel.modules.ai.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sentinel.modules.ai.dto.PersistRootCauseReportRequest;
import com.sentinel.modules.ai.dto.RootCauseAnalysisRequest;
import com.sentinel.modules.ai.dto.RootCauseReportResponse;
import com.sentinel.modules.ai.entity.Anomaly;
import com.sentinel.modules.ai.entity.RootCauseReport;
import com.sentinel.modules.ai.repository.AnomalyRepository;
import com.sentinel.modules.ai.repository.RootCauseReportRepository;
import com.sentinel.modules.monitoring.entity.Incident;
import com.sentinel.modules.monitoring.repository.IncidentRepository;
import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.entity.Project;
import com.sentinel.modules.project.entity.ProjectRole;
import com.sentinel.modules.project.repository.ApiEndpointRepository;
import com.sentinel.modules.project.repository.ProjectRepository;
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
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Service
public class RootCauseAnalysisService {

    private final ProjectSecurityService projectSecurityService;
    private final ProjectRepository projectRepository;
    private final IncidentRepository incidentRepository;
    private final AnomalyRepository anomalyRepository;
    private final ApiEndpointRepository endpointRepository;
    private final RootCauseReportRepository reportRepository;
    private final RestClient aiServiceClient;
    private final ObjectMapper objectMapper;
    private final String internalToken;

    public RootCauseAnalysisService(
            ProjectSecurityService projectSecurityService,
            ProjectRepository projectRepository,
            IncidentRepository incidentRepository,
            AnomalyRepository anomalyRepository,
            ApiEndpointRepository endpointRepository,
            RootCauseReportRepository reportRepository,
            RestClient.Builder restClientBuilder,
            ObjectMapper objectMapper,
            @Value("${api-sentinel.ai.base-url:http://localhost:8001}") String aiServiceBaseUrl,
            @Value("${api-sentinel.ai.internal-token:dev-internal-token-change-in-prod}") String internalToken) {
        this.projectSecurityService = projectSecurityService;
        this.projectRepository = projectRepository;
        this.incidentRepository = incidentRepository;
        this.anomalyRepository = anomalyRepository;
        this.endpointRepository = endpointRepository;
        this.reportRepository = reportRepository;
        this.aiServiceClient = restClientBuilder.baseUrl(aiServiceBaseUrl).build();
        this.objectMapper = objectMapper;
        this.internalToken = internalToken;
    }

    public JsonNode analyze(UUID projectId, RootCauseAnalysisRequest request, UserPrincipal principal) {
        projectSecurityService.getAuthorizedProject(projectId, principal, ProjectRole.VIEWER);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("project_id", projectId.toString());
        payload.put("incident_id", request.incidentId());
        payload.put("anomaly_id", request.anomalyId());
        payload.put("endpoint_id", request.endpointId());
        payload.put("trace_id", request.traceId());
        payload.put("failure_summary", request.failureSummary());
        payload.put("lookback_minutes", 60);
        try {
            JsonNode response = aiServiceClient.post()
                    .uri("/internal/v1/ai/root-cause/analyze")
                    .header("X-Sentinel-Internal-Token", internalToken)
                    .body(payload)
                    .retrieve()
                    .body(JsonNode.class);
            if (response == null || !response.path("success").asBoolean()) {
                throw new IllegalStateException("AI service returned an empty root-cause response");
            }
            return response.path("data");
        } catch (RestClientException exception) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "AI root-cause analysis service is unavailable",
                    exception
            );
        }
    }

    @Transactional
    public RootCauseReportResponse persist(PersistRootCauseReportRequest request) {
        Project project = projectRepository.findByIdAndDeletedAtIsNull(request.projectId())
                .orElseThrow(() -> new ResourceNotFoundException("Project not found with id: " + request.projectId()));
        Incident incident = request.incidentId() == null ? null : incidentRepository.findById(request.incidentId())
                .filter(item -> item.getProject().getId().equals(project.getId()))
                .orElseThrow(() -> new ResourceNotFoundException("Incident not found in project: " + project.getId()));
        Anomaly anomaly = request.anomalyId() == null ? null : anomalyRepository.findById(request.anomalyId())
                .filter(item -> item.getProject().getId().equals(project.getId()))
                .orElseThrow(() -> new ResourceNotFoundException("Anomaly not found in project: " + project.getId()));

        UUID endpointId = request.endpointId();
        if (endpointId == null && incident != null && incident.getEndpoint() != null) {
            endpointId = incident.getEndpoint().getId();
        }
        if (endpointId == null && anomaly != null) {
            endpointId = anomaly.getEndpoint().getId();
        }
        ApiEndpoint endpoint = endpointId == null ? null : endpointRepository
                .findByIdAndProjectIdAndDeletedAtIsNull(endpointId, project.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Endpoint not found in project: " + project.getId()));

        RootCauseReport report = new RootCauseReport();
        report.setProject(project);
        report.setIncident(incident);
        report.setEndpoint(endpoint);
        report.setSourceType(incident != null ? "INCIDENT"
                : anomaly != null ? "ANOMALY"
                : request.traceId() != null ? "TRACE" : "ENDPOINT");
        report.setSourceId(incident != null ? incident.getId().toString()
                : anomaly != null ? anomaly.getId().toString()
                : request.traceId() != null ? request.traceId()
                : endpointId == null ? null : endpointId.toString());
        report.setStatus("COMPLETED");
        report.setProbableRootCause(request.probableRootCause());
        report.setSummary(request.summary());
        report.setContributingFactors(serialize(request.contributingFactors()));
        report.setEvidenceCitations(serialize(request.evidenceCitations()));
        report.setRecommendedRemediations(serialize(request.recommendedRemediations()));
        report.setSimilarIncidentIds(serialize(request.similarIncidentIds()));
        report.setAnalysisContext(serialize(request.analysisContext()));
        report.setConfidenceScore(request.confidenceScore());
        report.setModelUsed(request.modelUsed());
        report.setLatencyMs(request.latencyMs());
        return RootCauseReportResponse.fromEntity(reportRepository.save(report), objectMapper);
    }

    @Transactional(readOnly = true)
    public List<RootCauseReportResponse> getProjectReports(
            UUID projectId,
            UserPrincipal principal) {
        Project project = projectSecurityService.getAuthorizedProject(projectId, principal, ProjectRole.VIEWER);
        return reportRepository.findByProjectIdOrderByCreatedAtDesc(project.getId(), PageRequest.of(0, 100))
                .stream()
                .map(report -> RootCauseReportResponse.fromEntity(report, objectMapper))
                .toList();
    }

    @Transactional(readOnly = true)
    public RootCauseReportResponse getReport(UUID projectId, UUID reportId, UserPrincipal principal) {
        projectSecurityService.getAuthorizedProject(projectId, principal, ProjectRole.VIEWER);
        RootCauseReport report = reportRepository.findByIdAndProjectId(reportId, projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Root-cause report not found: " + reportId));
        return RootCauseReportResponse.fromEntity(report, objectMapper);
    }

    @Transactional(readOnly = true)
    public RootCauseReportResponse getReportForAssistant(UUID projectId, UUID reportId) {
        RootCauseReport report = reportRepository.findByIdAndProjectId(reportId, projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Root-cause report not found: " + reportId));
        return RootCauseReportResponse.fromEntity(report, objectMapper);
    }

    private String serialize(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Could not serialize root-cause report data", exception);
        }
    }
}
