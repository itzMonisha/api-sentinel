package com.sentinel.modules.ai.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sentinel.modules.ai.dto.ReadOnlyTestsRequest;
import com.sentinel.modules.ai.entity.GeneratedTestSuite;
import com.sentinel.modules.ai.repository.GeneratedTestSuiteRepository;
import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.entity.Project;
import com.sentinel.modules.project.repository.ApiEndpointRepository;
import com.sentinel.modules.testing.assertion.AssertionEngine;
import com.sentinel.modules.testing.dto.AssertionResult;
import com.sentinel.modules.testing.entity.AssertionType;
import com.sentinel.shared.net.HttpRequestSnapshot;
import com.sentinel.shared.net.HttpResponseSnapshot;
import com.sentinel.shared.net.SafeHttpClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GeneratedTestSuiteExecutionServiceTest {

    @Mock
    private GeneratedTestSuiteRepository suiteRepository;
    @Mock
    private ApiEndpointRepository endpointRepository;
    @Mock
    private SafeHttpClient safeHttpClient;
    @Mock
    private AssertionEngine assertionEngine;

    private ObjectMapper objectMapper;
    private GeneratedTestSuiteExecutionService service;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        service = new GeneratedTestSuiteExecutionService(
                suiteRepository, endpointRepository, safeHttpClient, assertionEngine, objectMapper);
    }

    @Test
    void executesSafeGetUsingRegisteredEndpointAndEncodedQuery() {
        UUID projectId = UUID.randomUUID();
        UUID suiteId = UUID.randomUUID();
        ApiEndpoint endpoint = endpoint(projectId, "GET");
        GeneratedTestSuite suite = suite(suiteId, endpoint, """
                [{
                  "case_id":"%s",
                  "name":"GET safe request",
                  "http_method":"GET",
                  "target_path":"/v1/items",
                  "headers":{"Accept":"application/json"},
                  "query_params":{"q":"a b&c"},
                  "request_body":null,
                  "assertions":[{"type":"STATUS_CODE_IN_RANGE","expected":"200-299"}],
                  "safe_to_execute":true
                }]
                """.formatted(UUID.randomUUID()));
        when(suiteRepository.findByIdAndProjectId(suiteId, projectId)).thenReturn(Optional.of(suite));
        when(safeHttpClient.execute(any(HttpRequestSnapshot.class))).thenReturn(
                new HttpResponseSnapshot(200, Map.of(), "{}", 25, false, null, true));
        when(assertionEngine.evaluate(anyList(), any(HttpResponseSnapshot.class), isNull()))
                .thenReturn(List.of(AssertionResult.pass(
                        AssertionType.STATUS_CODE_IN_RANGE.name(), null, "200-299", "200", "ok")));

        var result = service.run(projectId, new ReadOnlyTestsRequest(suiteId, null, 10, false, true));

        ArgumentCaptor<HttpRequestSnapshot> requestCaptor = ArgumentCaptor.forClass(HttpRequestSnapshot.class);
        verify(safeHttpClient).execute(requestCaptor.capture());
        assertThat(requestCaptor.getValue().getUrl())
                .isEqualTo("https://api.example.test/v1/items?q=a%20b%26c");
        assertThat(requestCaptor.getValue().getHttpMethod()).isEqualTo("GET");
        assertThat(requestCaptor.getValue().getBody()).isNull();
        assertThat(result.passed()).isEqualTo(1);
        assertThat(result.results().get(0).status()).isEqualTo("PASSED");
    }

    @Test
    void skipsMutationWithoutCallingOutboundClient() {
        UUID projectId = UUID.randomUUID();
        UUID suiteId = UUID.randomUUID();
        ApiEndpoint endpoint = endpoint(projectId, "POST");
        GeneratedTestSuite suite = suite(suiteId, endpoint, """
                [{
                  "name":"POST write",
                  "http_method":"POST",
                  "target_path":"/v1/items",
                  "request_body":"{}",
                  "assertions":[{"type":"STATUS_CODE_IN_RANGE","expected":"200-299"}],
                  "safe_to_execute":false,
                  "manual_review_reason":"Write request is manual-only"
                }]
                """);
        when(suiteRepository.findByIdAndProjectId(suiteId, projectId)).thenReturn(Optional.of(suite));

        var result = service.run(projectId, new ReadOnlyTestsRequest(suiteId, null, 10, false, true));

        verify(safeHttpClient, never()).execute(any(HttpRequestSnapshot.class));
        assertThat(result.totalExecuted()).isZero();
        assertThat(result.skipped()).isEqualTo(1);
        assertThat(result.results().get(0).failureReason()).contains("Only GET, HEAD, and OPTIONS");
    }

    @Test
    void endpointOnlyMcpCheckSkipsRegisteredMutation() {
        UUID projectId = UUID.randomUUID();
        UUID endpointId = UUID.randomUUID();
        ApiEndpoint endpoint = endpoint(projectId, "DELETE");
        endpoint.setId(endpointId);
        when(endpointRepository.findByIdAndProjectIdAndDeletedAtIsNull(endpointId, projectId))
                .thenReturn(Optional.of(endpoint));

        var result = service.run(
                projectId,
                new ReadOnlyTestsRequest(null, endpointId, 10, false, true));

        verify(safeHttpClient, never()).execute(any(HttpRequestSnapshot.class));
        assertThat(result.suiteId()).isNull();
        assertThat(result.endpointId()).isEqualTo(endpointId);
        assertThat(result.skipped()).isEqualTo(1);
    }

    private ApiEndpoint endpoint(UUID projectId, String method) {
        Project project = new Project();
        project.setId(projectId);
        ApiEndpoint endpoint = new ApiEndpoint();
        endpoint.setId(UUID.randomUUID());
        endpoint.setProject(project);
        endpoint.setUrl("https://api.example.test/v1/items");
        endpoint.setHttpMethod(method);
        return endpoint;
    }

    private GeneratedTestSuite suite(UUID id, ApiEndpoint endpoint, String cases) {
        GeneratedTestSuite suite = new GeneratedTestSuite();
        suite.setId(id);
        suite.setProject(endpoint.getProject());
        suite.setEndpoint(endpoint);
        suite.setTestCasesPayload(cases);
        return suite;
    }
}
