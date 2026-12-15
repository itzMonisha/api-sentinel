package com.sentinel.modules.ai.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sentinel.modules.ai.dto.PersistAnomalyRequest;
import com.sentinel.modules.ai.entity.Anomaly;
import com.sentinel.modules.ai.repository.AnomalyRepository;
import com.sentinel.modules.monitoring.alert.AlertNotificationService;
import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.entity.Project;
import com.sentinel.modules.project.repository.ApiEndpointRepository;
import com.sentinel.modules.project.repository.ProjectRepository;
import com.sentinel.modules.project.service.ProjectSecurityService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AnomalyServiceTest {

    @Mock private AnomalyRepository anomalyRepository;
    @Mock private ProjectRepository projectRepository;
    @Mock private ApiEndpointRepository endpointRepository;
    @Mock private ProjectSecurityService projectSecurityService;
    @Mock private AlertNotificationService alertNotificationService;
    @Mock private StringRedisTemplate redisTemplate;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    private AnomalyService anomalyService;
    private Project project;
    private ApiEndpoint endpoint;
    private UUID projectId;
    private UUID endpointId;

    @BeforeEach
    void setUp() {
        anomalyService = new AnomalyService(
                anomalyRepository,
                projectRepository,
                endpointRepository,
                projectSecurityService,
                alertNotificationService,
                redisTemplate,
                objectMapper
        );
        project = org.mockito.Mockito.mock(Project.class);
        endpoint = org.mockito.Mockito.mock(ApiEndpoint.class);
        projectId = UUID.randomUUID();
        endpointId = UUID.randomUUID();
    }

    @Test
    void acceptsSnakeCaseAnomalyPayloadFromFastApi() throws Exception {
        String payload = """
                {
                  "project_id": "%s",
                  "endpoint_id": "%s",
                  "anomaly_type": "ERROR_BURST",
                  "severity": "HIGH",
                  "anomaly_score": 0.9,
                  "baseline_p95_ms": 40,
                  "observed_latency_ms": 50,
                  "baseline_error_rate": 0.01,
                  "observed_error_rate": 0.6,
                  "detection_source": "STATISTICAL_HYBRID",
                  "summary": "Error rate increased",
                  "metrics_snapshot": {"recent_error_samples": []},
                  "detected_at": "2026-12-12T15:00:00Z"
                }
                """.formatted(projectId, endpointId);

        PersistAnomalyRequest request = objectMapper.readValue(payload, PersistAnomalyRequest.class);

        assertEquals(projectId, request.projectId());
        assertEquals("ERROR_BURST", request.anomalyType());
        assertEquals(0.6, request.observedErrorRate());
    }

    private void stubProjectAndEndpoint() {
        when(project.getId()).thenReturn(projectId);
        when(endpoint.getId()).thenReturn(endpointId);
        when(endpoint.getName()).thenReturn("GET orders");
        when(endpoint.getUrl()).thenReturn("https://api.example.test/orders");
        when(projectRepository.findByIdAndDeletedAtIsNull(projectId)).thenReturn(Optional.of(project));
        when(endpointRepository.findByIdAndProjectIdAndDeletedAtIsNull(endpointId, projectId))
                .thenReturn(Optional.of(endpoint));
    }

    @Test
    void repeatedDetectionWithinCooldownUpdatesRecordWithoutPublishingAnotherAlert() {
        stubProjectAndEndpoint();
        Anomaly active = activeAnomaly(Instant.now().minusSeconds(60));
        when(anomalyRepository.findFirstByEndpointIdAndAnomalyTypeAndStatusOrderByLastSeenAtDesc(
                endpointId, "LATENCY_SPIKE", "OPEN")).thenReturn(Optional.of(active));
        when(anomalyRepository.save(active)).thenReturn(active);

        AnomalyService.PersistedAnomalyResponse result = anomalyService.persist(request(Instant.now()));

        assertEquals(3, result.anomaly().occurrenceCount());
        verify(anomalyRepository).save(active);
        verify(alertNotificationService, never()).sendAlert(any(), any(), any(), any(), any());
        verify(redisTemplate, never()).convertAndSend(any(String.class), any(Object.class));
    }

    @Test
    void detectionAfterCooldownPublishesAgainWithoutCreatingADuplicateRecord() {
        stubProjectAndEndpoint();
        Anomaly active = activeAnomaly(Instant.now().minusSeconds(16 * 60));
        when(anomalyRepository.findFirstByEndpointIdAndAnomalyTypeAndStatusOrderByLastSeenAtDesc(
                endpointId, "LATENCY_SPIKE", "OPEN")).thenReturn(Optional.of(active));
        when(anomalyRepository.save(active)).thenReturn(active);

        AnomalyService.PersistedAnomalyResponse result = anomalyService.persist(request(Instant.now()));

        assertEquals(3, result.anomaly().occurrenceCount());
        assertTrue(result.alertPublished());
        verify(anomalyRepository).save(active);
        verify(alertNotificationService).sendAlert(any(), any(), any(), any(), any());
        verify(redisTemplate).convertAndSend(any(String.class), any(String.class));
    }

    private Anomaly activeAnomaly(Instant lastSeenAt) {
        Anomaly anomaly = new Anomaly();
        anomaly.setId(UUID.randomUUID());
        anomaly.setProject(project);
        anomaly.setEndpoint(endpoint);
        anomaly.setAnomalyType("LATENCY_SPIKE");
        anomaly.setSeverity("HIGH");
        anomaly.setStatus("OPEN");
        anomaly.setAnomalyScore(0.8);
        anomaly.setOccurrenceCount(2);
        anomaly.setSummary("Latency remains elevated");
        anomaly.setMetricsSnapshot("{\"trend\":[]}");
        anomaly.setDetectedAt(lastSeenAt.minusSeconds(60));
        anomaly.setLastSeenAt(lastSeenAt);
        return anomaly;
    }

    private PersistAnomalyRequest request(Instant detectedAt) {
        return new PersistAnomalyRequest(
                projectId,
                endpointId,
                "LATENCY_SPIKE",
                "HIGH",
                0.9,
                40L,
                1200L,
                0.01,
                0.02,
                "STATISTICAL_HYBRID",
                "GET orders latency exceeded its baseline",
                Map.of("trend", java.util.List.of(Map.of("p95_latency_ms", 1200))),
                detectedAt
        );
    }
}
