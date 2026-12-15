package com.sentinel.modules.ai.service;

import com.sentinel.modules.ai.entity.Anomaly;
import com.sentinel.modules.ai.entity.ApiRequestObservation;
import com.sentinel.modules.ai.entity.IncidentFixHistory;
import com.sentinel.modules.ai.repository.AnomalyRepository;
import com.sentinel.modules.ai.repository.ApiRequestObservationRepository;
import com.sentinel.modules.ai.repository.IncidentFixHistoryRepository;
import com.sentinel.modules.monitoring.entity.HealthCheckRecord;
import com.sentinel.modules.monitoring.entity.Incident;
import com.sentinel.modules.monitoring.repository.HealthCheckRecordRepository;
import com.sentinel.modules.monitoring.repository.IncidentRepository;
import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.entity.Project;
import com.sentinel.modules.project.repository.ApiEndpointRepository;
import com.sentinel.modules.project.repository.ProjectRepository;
import com.sentinel.shared.exception.ResourceNotFoundException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class RootCauseContextService {

    private final ProjectRepository projectRepository;
    private final IncidentRepository incidentRepository;
    private final AnomalyRepository anomalyRepository;
    private final ApiEndpointRepository endpointRepository;
    private final ApiRequestObservationRepository observationRepository;
    private final HealthCheckRecordRepository healthRecordRepository;
    private final IncidentFixHistoryRepository fixHistoryRepository;

    public RootCauseContextService(
            ProjectRepository projectRepository,
            IncidentRepository incidentRepository,
            AnomalyRepository anomalyRepository,
            ApiEndpointRepository endpointRepository,
            ApiRequestObservationRepository observationRepository,
            HealthCheckRecordRepository healthRecordRepository,
            IncidentFixHistoryRepository fixHistoryRepository) {
        this.projectRepository = projectRepository;
        this.incidentRepository = incidentRepository;
        this.anomalyRepository = anomalyRepository;
        this.endpointRepository = endpointRepository;
        this.observationRepository = observationRepository;
        this.healthRecordRepository = healthRecordRepository;
        this.fixHistoryRepository = fixHistoryRepository;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> fetch(
            UUID projectId,
            UUID incidentId,
            UUID anomalyId,
            UUID endpointId,
            String traceId,
            int lookbackMinutes) {
        Project project = projectRepository.findByIdAndDeletedAtIsNull(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project not found with id: " + projectId));
        Incident incident = incidentId == null ? null : incidentRepository.findById(incidentId)
                .filter(item -> item.getProject().getId().equals(projectId))
                .orElseThrow(() -> new ResourceNotFoundException("Incident not found with id: " + incidentId));
        Anomaly anomaly = anomalyId == null ? null : anomalyRepository.findById(anomalyId)
                .filter(item -> item.getProject().getId().equals(projectId))
                .orElseThrow(() -> new ResourceNotFoundException("Anomaly not found with id: " + anomalyId));

        UUID resolvedEndpointId = endpointId;
        if (resolvedEndpointId == null && incident != null && incident.getEndpoint() != null) {
            resolvedEndpointId = incident.getEndpoint().getId();
        }
        if (resolvedEndpointId == null && anomaly != null) {
            resolvedEndpointId = anomaly.getEndpoint().getId();
        }
        ApiEndpoint endpoint = resolvedEndpointId == null ? null : endpointRepository
                .findByIdAndProjectIdAndDeletedAtIsNull(resolvedEndpointId, projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Endpoint not found in project: " + projectId));

        List<ApiRequestObservation> observations = observations(projectId, endpoint, traceId, lookbackMinutes);
        List<Map<String, Object>> spans = observations.stream().map(this::span).toList();
        List<Map<String, Object>> logs = new ArrayList<>();
        for (ApiRequestObservation observation : observations) {
            if (observation.getStatusCode() >= 400) {
                logs.add(log(observation));
            }
        }

        if (traceId == null && endpoint != null) {
            Instant since = Instant.now().minus(Duration.ofMinutes(lookbackMinutes));
            List<HealthCheckRecord> records = healthRecordRepository.findByEndpointIdOrderByExecutedAtDesc(
                    endpoint.getId(), PageRequest.of(0, 100));
            for (HealthCheckRecord record : records) {
                if (record.getExecutedAt().isBefore(since) || record.isSuccess()) continue;
                logs.add(Map.of(
                        "id", record.getId().toString(),
                        "timestamp", record.getExecutedAt().toString(),
                        "level", "ERROR",
                        "message", record.getErrorMessage() == null
                                ? "Health probe failed with HTTP " + record.getStatusCode()
                                : record.getErrorMessage(),
                        "status_code", record.getStatusCode() == null ? 0 : record.getStatusCode(),
                        "endpoint_id", endpoint.getId().toString()
                ));
            }
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("project_id", projectId.toString());
        response.put("endpoint_id", endpoint == null ? null : endpoint.getId().toString());
        response.put("incident", incident == null ? null : incidentSummary(incident));
        response.put("anomaly", anomaly == null ? null : anomalySummary(anomaly));
        response.put("logs", logs);
        response.put("spans", spans);
        response.put("request_observations", spans);
        response.put("past_incidents", pastIncidents(project, endpoint));
        response.put("context_metadata", Map.of(
                "trace_id", traceId == null ? "" : traceId,
                "lookback_minutes", lookbackMinutes,
                "logs_available", !logs.isEmpty(),
                "spans_available", !spans.isEmpty()
        ));
        return response;
    }

    private List<ApiRequestObservation> observations(
            UUID projectId,
            ApiEndpoint endpoint,
            String traceId,
            int lookbackMinutes) {
        if (traceId != null && !traceId.isBlank()) {
            return observationRepository.findByProjectIdAndTraceIdOrderByObservedAtAsc(
                    projectId, traceId, PageRequest.of(0, 100));
        }
        if (endpoint == null) return List.of();
        return observationRepository.findByEndpointIdAndObservedAtAfterOrderByObservedAtDesc(
                endpoint.getId(),
                Instant.now().minus(Duration.ofMinutes(lookbackMinutes)),
                PageRequest.of(0, 100)
        );
    }

    private Map<String, Object> span(ApiRequestObservation observation) {
        String status = observation.getStatusCode() >= 500 ? "ERROR"
                : observation.getStatusCode() >= 400 ? "ERROR" : "OK";
        Map<String, Object> attributes = Map.of(
                "http.status_code", Integer.toString(observation.getStatusCode()),
                "http.target", observation.getEndpoint().getUrl()
        );
        Map<String, Object> span = new LinkedHashMap<>();
        span.put("trace_id", observation.getTraceId());
        span.put("span_id", observation.getId().toString());
        span.put("operation", observation.getEndpoint().getHttpMethod() + " " + observation.getEndpoint().getUrl());
        span.put("service", "api-sentinel-telemetry");
        span.put("status", status);
        span.put("duration_ms", observation.getLatencyMs());
        span.put("started_at", observation.getObservedAt().toString());
        span.put("attributes", attributes);
        span.put("status_code", observation.getStatusCode());
        span.put("latency_ms", observation.getLatencyMs());
        span.put("endpoint_id", observation.getEndpoint().getId().toString());
        span.put("error_message", observation.getErrorMessage());
        return span;
    }

    private Map<String, Object> log(ApiRequestObservation observation) {
        Map<String, Object> log = new LinkedHashMap<>();
        log.put("id", observation.getId().toString());
        log.put("timestamp", observation.getObservedAt().toString());
        log.put("level", "ERROR");
        log.put("message", observation.getErrorMessage() == null
                ? "HTTP " + observation.getStatusCode()
                : observation.getErrorMessage());
        log.put("trace_id", observation.getTraceId());
        log.put("endpoint_id", observation.getEndpoint().getId().toString());
        log.put("status_code", observation.getStatusCode());
        log.put("latency_ms", observation.getLatencyMs());
        return log;
    }

    private Map<String, Object> incidentSummary(Incident incident) {
        return Map.of(
                "id", incident.getId().toString(),
                "title", incident.getTitle(),
                "description", incident.getDescription(),
                "status", incident.getStatus().name(),
                "severity", incident.getSeverity().name(),
                "endpoint_id", incident.getEndpoint() == null ? "" : incident.getEndpoint().getId().toString()
        );
    }

    private Map<String, Object> anomalySummary(Anomaly anomaly) {
        return Map.of(
                "id", anomaly.getId().toString(),
                "anomaly_type", anomaly.getAnomalyType(),
                "severity", anomaly.getSeverity(),
                "summary", anomaly.getSummary(),
                "metrics_snapshot", anomaly.getMetricsSnapshot() == null ? "" : anomaly.getMetricsSnapshot(),
                "endpoint_id", anomaly.getEndpoint().getId().toString()
        );
    }

    private List<Map<String, Object>> pastIncidents(Project project, ApiEndpoint endpoint) {
        List<IncidentFixHistory> fixes = endpoint == null
                ? fixHistoryRepository.findByProjectIdAndStatusOrderByCreatedAtDesc(
                        project.getId(), "RESOLVED", PageRequest.of(0, 50))
                : fixHistoryRepository.findByEndpointIdAndStatusOrderByCreatedAtDesc(
                        endpoint.getId(), "RESOLVED", PageRequest.of(0, 50));
        return fixes.stream().map(fix -> {
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("id", fix.getId().toString());
            result.put("project_id", project.getId().toString());
            result.put("endpoint_id", fix.getEndpoint() == null ? null : fix.getEndpoint().getId().toString());
            result.put("root_cause_category", fix.getRootCauseCategory());
            result.put("fix_summary", fix.getFixSummary());
            result.put("action_taken", fix.getActionTaken());
            result.put("verification_status", fix.getVerificationStatus());
            result.put("metadata", Map.of(
                    "project_id", project.getId().toString(),
                    "endpoint_id", fix.getEndpoint() == null ? "" : fix.getEndpoint().getId().toString(),
                    "source_type", "PAST_FIX"
            ));
            return result;
        }).toList();
    }
}
