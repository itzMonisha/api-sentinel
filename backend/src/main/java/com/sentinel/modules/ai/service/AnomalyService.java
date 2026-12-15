package com.sentinel.modules.ai.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sentinel.modules.ai.dto.AnomalyResponse;
import com.sentinel.modules.ai.dto.PersistAnomalyRequest;
import com.sentinel.modules.ai.entity.Anomaly;
import com.sentinel.modules.ai.repository.AnomalyRepository;
import com.sentinel.modules.monitoring.alert.AlertNotificationService;
import com.sentinel.modules.monitoring.entity.IncidentSeverity;
import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.entity.Project;
import com.sentinel.modules.project.entity.ProjectRole;
import com.sentinel.modules.project.repository.ApiEndpointRepository;
import com.sentinel.modules.project.repository.ProjectRepository;
import com.sentinel.modules.project.service.ProjectSecurityService;
import com.sentinel.shared.exception.ResourceNotFoundException;
import com.sentinel.shared.security.UserPrincipal;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class AnomalyService {

    private static final Duration DEDUPLICATION_WINDOW = Duration.ofMinutes(15);
    private static final int MAX_TREND_POINTS = 24;
    private static final Set<String> ANOMALY_TYPES = Set.of(
            "LATENCY_SPIKE", "ERROR_BURST", "RPM_SPIKE", "SLA_DRIFT", "AVAILABILITY_DROP"
    );

    private final AnomalyRepository anomalyRepository;
    private final ProjectRepository projectRepository;
    private final ApiEndpointRepository endpointRepository;
    private final ProjectSecurityService projectSecurityService;
    private final AlertNotificationService alertNotificationService;
    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;

    public AnomalyService(
            AnomalyRepository anomalyRepository,
            ProjectRepository projectRepository,
            ApiEndpointRepository endpointRepository,
            ProjectSecurityService projectSecurityService,
            AlertNotificationService alertNotificationService,
            StringRedisTemplate redisTemplate,
            ObjectMapper objectMapper) {
        this.anomalyRepository = anomalyRepository;
        this.projectRepository = projectRepository;
        this.endpointRepository = endpointRepository;
        this.projectSecurityService = projectSecurityService;
        this.alertNotificationService = alertNotificationService;
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public PersistedAnomalyResponse persist(PersistAnomalyRequest request) {
        if (!ANOMALY_TYPES.contains(request.anomalyType())) {
            throw new IllegalArgumentException("Unsupported anomaly type: " + request.anomalyType());
        }
        IncidentSeverity alertSeverity = toAlertSeverity(request.severity());
        Project project = projectRepository.findByIdAndDeletedAtIsNull(request.projectId())
                .orElseThrow(() -> new ResourceNotFoundException("Project not found with id: " + request.projectId()));
        ApiEndpoint endpoint = endpointRepository.findByIdAndProjectIdAndDeletedAtIsNull(
                        request.endpointId(), request.projectId())
                .orElseThrow(() -> new ResourceNotFoundException("Endpoint not found in project: " + request.projectId()));

        Instant now = Instant.now();
        Anomaly activeAnomaly = anomalyRepository
                .findFirstByEndpointIdAndAnomalyTypeAndStatusOrderByLastSeenAtDesc(
                        endpoint.getId(), request.anomalyType(), "OPEN")
                .orElse(null);
        boolean cooldownExpired = activeAnomaly == null
                || !activeAnomaly.getLastSeenAt().isAfter(now.minus(DEDUPLICATION_WINDOW));
        Anomaly anomaly = activeAnomaly != null
                ? activeAnomaly
                : newAnomaly(project, endpoint, request);

        boolean created = anomaly.getId() == null;
        if (!created) anomaly.setOccurrenceCount(anomaly.getOccurrenceCount() + 1);
        anomaly.setProject(project);
        anomaly.setEndpoint(endpoint);
        anomaly.setAnomalyType(request.anomalyType());
        anomaly.setSeverity(request.severity());
        anomaly.setAnomalyScore(request.anomalyScore());
        anomaly.setBaselineP95Ms(request.baselineP95Ms());
        anomaly.setObservedLatencyMs(request.observedLatencyMs());
        anomaly.setBaselineErrorRate(request.baselineErrorRate());
        anomaly.setObservedErrorRate(request.observedErrorRate());
        anomaly.setDetectionSource(request.detectionSource());
        anomaly.setSummary(request.summary());
        anomaly.setMetricsSnapshot(mergeSnapshot(anomaly.getMetricsSnapshot(), request.metricsSnapshot()));
        anomaly.setLastSeenAt(now);
        if (created) {
            anomaly.setDetectedAt(request.detectedAt());
        }
        anomaly = anomalyRepository.save(anomaly);

        boolean alertPublished = created || cooldownExpired;
        if (alertPublished) {
            String title = request.anomalyType().replace('_', ' ') + " detected";
            alertNotificationService.sendAlert(project, null, title, request.summary(), alertSeverity);
            publishEvent(anomaly);
        }
        return new PersistedAnomalyResponse(AnomalyResponse.fromEntity(anomaly), alertPublished);
    }

    @Transactional(readOnly = true)
    public List<AnomalyResponse> getProjectAnomalies(
            UUID projectId,
            String status,
            UserPrincipal principal) {
        Project project = projectSecurityService.getAuthorizedProject(projectId, principal, ProjectRole.VIEWER);
        String normalizedStatus = status == null || status.isBlank() ? "OPEN" : status.toUpperCase();
        if (!Set.of("OPEN", "RESOLVED", "ACKNOWLEDGED").contains(normalizedStatus)) {
            throw new IllegalArgumentException("Unsupported anomaly status: " + status);
        }
        return anomalyRepository.findByProjectIdAndStatusOrderByLastSeenAtDesc(
                        project.getId(), normalizedStatus, PageRequest.of(0, 100))
                .stream()
                .map(AnomalyResponse::fromEntity)
                .toList();
    }

    private Anomaly newAnomaly(Project project, ApiEndpoint endpoint, PersistAnomalyRequest request) {
        Anomaly anomaly = new Anomaly();
        anomaly.setProject(project);
        anomaly.setEndpoint(endpoint);
        anomaly.setAnomalyType(request.anomalyType());
        anomaly.setSeverity(request.severity());
        anomaly.setStatus("OPEN");
        anomaly.setOccurrenceCount(1);
        anomaly.setDetectedAt(request.detectedAt());
        return anomaly;
    }

    private String mergeSnapshot(String previousJson, Map<String, Object> currentSnapshot) {
        Map<String, Object> merged = new LinkedHashMap<>(currentSnapshot);
        List<Map<String, Object>> trend = new ArrayList<>();
        if (previousJson != null && !previousJson.isBlank()) {
            try {
                Map<String, Object> previous = objectMapper.readValue(
                        previousJson, new TypeReference<>() { }
                );
                Object previousTrend = previous.get("trend");
                if (previousTrend instanceof List<?> points) {
                    for (Object point : points) {
                        if (point instanceof Map<?, ?>) {
                            trend.add(objectMapper.convertValue(point, new TypeReference<>() { }));
                        }
                    }
                }
            } catch (JsonProcessingException exception) {
                throw new IllegalStateException("Could not read the previous anomaly metrics snapshot", exception);
            }
        }
        Object currentTrend = currentSnapshot.get("trend");
        if (currentTrend instanceof List<?> points) {
            for (Object point : points) {
                if (point instanceof Map<?, ?>) {
                    trend.add(objectMapper.convertValue(point, new TypeReference<>() { }));
                }
            }
        }
        if (trend.size() > MAX_TREND_POINTS) {
            trend = new ArrayList<>(trend.subList(trend.size() - MAX_TREND_POINTS, trend.size()));
        }
        merged.put("trend", trend);
        try {
            return objectMapper.writeValueAsString(merged);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Could not serialize anomaly metrics snapshot", exception);
        }
    }

    private void publishEvent(Anomaly anomaly) {
        Map<String, Object> event = Map.of(
                "eventType", "ANOMALY_DETECTED",
                "anomalyId", anomaly.getId().toString(),
                "projectId", anomaly.getProject().getId().toString(),
                "endpointId", anomaly.getEndpoint().getId().toString(),
                "anomalyType", anomaly.getAnomalyType(),
                "severity", anomaly.getSeverity(),
                "status", anomaly.getStatus(),
                "summary", anomaly.getSummary(),
                "detectedAt", anomaly.getDetectedAt().toString()
        );
        try {
            redisTemplate.convertAndSend("sentinel:alerts", objectMapper.writeValueAsString(event));
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Could not serialize anomaly alert event", exception);
        }
    }

    private IncidentSeverity toAlertSeverity(String severity) {
        return switch (severity.toUpperCase()) {
            case "CRITICAL" -> IncidentSeverity.CRITICAL;
            case "HIGH" -> IncidentSeverity.MAJOR;
            case "MEDIUM", "LOW", "WARNING" -> IncidentSeverity.MINOR;
            default -> throw new IllegalArgumentException("Unsupported anomaly severity: " + severity);
        };
    }

    public record PersistedAnomalyResponse(AnomalyResponse anomaly, boolean alertPublished) {
        public UUID getId() {
            return anomaly.id();
        }
    }
}
