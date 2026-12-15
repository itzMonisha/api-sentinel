package com.sentinel.modules.ai.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sentinel.modules.ai.entity.AssistantRunbook;
import com.sentinel.modules.ai.entity.IncidentFixHistory;
import com.sentinel.modules.ai.repository.AssistantRunbookRepository;
import com.sentinel.modules.ai.repository.IncidentFixHistoryRepository;
import com.sentinel.modules.monitoring.repository.IncidentRepository;
import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.entity.Project;
import com.sentinel.modules.project.repository.ApiEndpointRepository;
import com.sentinel.modules.project.repository.ProjectRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AssistantMemoryContextServiceTest {

    private final ProjectRepository projectRepository = mock(ProjectRepository.class);
    private final ApiEndpointRepository endpointRepository = mock(ApiEndpointRepository.class);
    private final IncidentRepository incidentRepository = mock(IncidentRepository.class);
    private final IncidentFixHistoryRepository fixHistoryRepository = mock(IncidentFixHistoryRepository.class);
    private final AssistantRunbookRepository runbookRepository = mock(AssistantRunbookRepository.class);
    private final ObjectMapper objectMapper = new ObjectMapper();
    private AssistantMemoryContextService service;

    @BeforeEach
    void setUp() {
        service = new AssistantMemoryContextService(
                projectRepository,
                endpointRepository,
                incidentRepository,
                fixHistoryRepository,
                runbookRepository,
                objectMapper
        );
    }

    @Test
    void returnsProjectScopedMemoryAndOmitsSensitiveEndpointHeaders() {
        UUID projectId = UUID.randomUUID();
        UUID endpointId = UUID.randomUUID();
        Project project = mock(Project.class);
        ApiEndpoint endpoint = mock(ApiEndpoint.class);
        IncidentFixHistory fix = mock(IncidentFixHistory.class);
        AssistantRunbook runbook = mock(AssistantRunbook.class);

        when(project.getId()).thenReturn(projectId);
        when(projectRepository.findByIdAndDeletedAtIsNull(projectId)).thenReturn(Optional.of(project));
        when(endpointRepository.findByIdAndProjectIdAndDeletedAtIsNull(endpointId, projectId))
                .thenReturn(Optional.of(endpoint));
        when(endpointRepository.findAllByProjectIdAndDeletedAtIsNull(projectId)).thenReturn(List.of(endpoint));
        when(endpoint.getId()).thenReturn(endpointId);
        when(endpoint.getName()).thenReturn("Orders");
        when(endpoint.getHttpMethod()).thenReturn("GET");
        when(endpoint.getUrl()).thenReturn("https://api.example.test/v1/orders");
        when(endpoint.getDescription()).thenReturn("Lists recent orders.");
        when(endpoint.getHeaders()).thenReturn("{\"Authorization\":\"Bearer secret\",\"Accept\":\"application/json\"}");
        when(endpoint.getRequestSchema()).thenReturn("{}");
        when(endpoint.getResponseSchema()).thenReturn("{}");

        when(fixHistoryRepository.findByProjectIdAndStatusOrderByCreatedAtDesc(
                org.mockito.ArgumentMatchers.eq(projectId),
                org.mockito.ArgumentMatchers.eq("RESOLVED"),
                org.mockito.ArgumentMatchers.any()))
                .thenReturn(List.of(fix));
        when(fix.getId()).thenReturn(UUID.randomUUID());
        when(fix.getFixSummary()).thenReturn("Timeout remediation");
        when(fix.getRootCauseCategory()).thenReturn("UPSTREAM_TIMEOUT");
        when(fix.getActionTaken()).thenReturn("Set a bounded upstream deadline.");

        when(runbookRepository.findByProjectIdOrderByUpdatedAtDesc(
                org.mockito.ArgumentMatchers.eq(projectId),
                org.mockito.ArgumentMatchers.any()))
                .thenReturn(List.of(runbook));
        when(runbook.getId()).thenReturn(UUID.randomUUID());
        when(runbook.getTitle()).thenReturn("Retry policy");
        when(runbook.getContent()).thenReturn("Use bounded retries.");

        Map<String, Object> context = service.fetch(projectId, endpointId, null);
        Map<?, ?> activeEndpoint = (Map<?, ?>) context.get("endpoint");
        Map<?, ?> headers = (Map<?, ?>) activeEndpoint.get("headers");
        List<?> memories = (List<?>) context.get("memory_documents");
        List<Object> sourceTypes = memories.stream()
                .map(item -> (Object) ((Map<?, ?>) item).get("source_type"))
                .toList();
        boolean hasAcceptHeader = headers.entrySet().stream()
                .anyMatch(entry -> "Accept".equals(entry.getKey())
                        && "application/json".equals(entry.getValue()));
        boolean hasAuthorizationHeader = headers.keySet().stream()
                .anyMatch("Authorization"::equals);

        assertThat(activeEndpoint.get("target_path")).isEqualTo("/v1/orders");
        assertThat(hasAcceptHeader).isTrue();
        assertThat(hasAuthorizationHeader).isFalse();
        assertThat(memories).hasSize(3);
        assertThat(sourceTypes).containsExactly("ENDPOINT_NOTE", "PAST_FIX", "RUNBOOK");
    }
}
