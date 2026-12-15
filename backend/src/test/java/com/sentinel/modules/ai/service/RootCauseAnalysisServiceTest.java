package com.sentinel.modules.ai.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sentinel.modules.ai.dto.PersistRootCauseReportRequest;
import com.sentinel.modules.ai.entity.RootCauseReport;
import com.sentinel.modules.ai.repository.AnomalyRepository;
import com.sentinel.modules.ai.repository.RootCauseReportRepository;
import com.sentinel.modules.monitoring.entity.Incident;
import com.sentinel.modules.monitoring.repository.IncidentRepository;
import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.entity.Project;
import com.sentinel.modules.project.repository.ApiEndpointRepository;
import com.sentinel.modules.project.repository.ProjectRepository;
import com.sentinel.modules.project.service.ProjectSecurityService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RootCauseAnalysisServiceTest {

    private final ProjectSecurityService projectSecurityService = mock(ProjectSecurityService.class);
    private final ProjectRepository projectRepository = mock(ProjectRepository.class);
    private final IncidentRepository incidentRepository = mock(IncidentRepository.class);
    private final AnomalyRepository anomalyRepository = mock(AnomalyRepository.class);
    private final ApiEndpointRepository endpointRepository = mock(ApiEndpointRepository.class);
    private final RootCauseReportRepository reportRepository = mock(RootCauseReportRepository.class);
    private final RestClient.Builder restClientBuilder = mock(RestClient.Builder.class);
    private final RestClient restClient = mock(RestClient.class);
    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    private RootCauseAnalysisService service;

    @BeforeEach
    void setUp() {
        when(restClientBuilder.baseUrl(anyString())).thenReturn(restClientBuilder);
        when(restClientBuilder.build()).thenReturn(restClient);
        service = new RootCauseAnalysisService(
                projectSecurityService,
                projectRepository,
                incidentRepository,
                anomalyRepository,
                endpointRepository,
                reportRepository,
                restClientBuilder,
                objectMapper,
                "http://localhost:8001",
                "test-internal-token"
        );
    }

    @Test
    void persistsIncidentReportAndSerializesEvidenceAndAnalysisContext() {
        UUID projectId = UUID.randomUUID();
        UUID incidentId = UUID.randomUUID();
        UUID endpointId = UUID.randomUUID();
        Project project = mock(Project.class);
        Incident incident = mock(Incident.class);
        ApiEndpoint endpoint = mock(ApiEndpoint.class);
        when(project.getId()).thenReturn(projectId);
        when(incident.getId()).thenReturn(incidentId);
        when(incident.getProject()).thenReturn(project);
        when(incident.getEndpoint()).thenReturn(endpoint);
        when(endpoint.getId()).thenReturn(endpointId);
        when(projectRepository.findByIdAndDeletedAtIsNull(projectId)).thenReturn(Optional.of(project));
        when(incidentRepository.findById(incidentId)).thenReturn(Optional.of(incident));
        when(endpointRepository.findByIdAndProjectIdAndDeletedAtIsNull(endpointId, projectId))
                .thenReturn(Optional.of(endpoint));
        when(reportRepository.save(any(RootCauseReport.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        PersistRootCauseReportRequest request = new PersistRootCauseReportRequest(
                projectId,
                incidentId,
                null,
                null,
                null,
                "Upstream dependency timeout",
                "Correlated request timed out upstream",
                List.of(Map.of("category", "UPSTREAM_TIMEOUT")),
                List.of(Map.of("source_type", "LOG", "record_id", "log-1")),
                List.of("Set an explicit upstream deadline"),
                List.of(),
                Map.of("partial_context", true),
                0.82,
                "evidence-ranker+hashed-vector-rag",
                24L
        );

        var response = service.persist(request);

        assertThat(response.projectId()).isEqualTo(projectId);
        assertThat(response.incidentId()).isEqualTo(incidentId);
        assertThat(response.endpointId()).isEqualTo(endpointId);
        assertThat(response.sourceType()).isEqualTo("INCIDENT");
        assertThat(response.contributingFactors()).containsExactly(Map.of("category", "UPSTREAM_TIMEOUT"));
        assertThat(response.analysisContext()).containsEntry("partial_context", true);
        verify(reportRepository).save(any(RootCauseReport.class));
    }
}
