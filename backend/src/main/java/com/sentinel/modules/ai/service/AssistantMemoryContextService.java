package com.sentinel.modules.ai.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sentinel.modules.ai.entity.AssistantRunbook;
import com.sentinel.modules.ai.entity.IncidentFixHistory;
import com.sentinel.modules.ai.repository.AssistantRunbookRepository;
import com.sentinel.modules.ai.repository.IncidentFixHistoryRepository;
import com.sentinel.modules.monitoring.entity.Incident;
import com.sentinel.modules.monitoring.repository.IncidentRepository;
import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.entity.Project;
import com.sentinel.modules.project.repository.ApiEndpointRepository;
import com.sentinel.modules.project.repository.ProjectRepository;
import com.sentinel.shared.exception.ResourceNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class AssistantMemoryContextService {

    private static final Logger logger = LoggerFactory.getLogger(AssistantMemoryContextService.class);
    private static final Pattern SENSITIVE_HEADER = Pattern.compile(
            "(?i).*(authorization|cookie|token|secret|password|api[-_]?key).*");

    private final ProjectRepository projectRepository;
    private final ApiEndpointRepository endpointRepository;
    private final IncidentRepository incidentRepository;
    private final IncidentFixHistoryRepository fixHistoryRepository;
    private final AssistantRunbookRepository runbookRepository;
    private final ObjectMapper objectMapper;

    public AssistantMemoryContextService(
            ProjectRepository projectRepository,
            ApiEndpointRepository endpointRepository,
            IncidentRepository incidentRepository,
            IncidentFixHistoryRepository fixHistoryRepository,
            AssistantRunbookRepository runbookRepository,
            ObjectMapper objectMapper) {
        this.projectRepository = projectRepository;
        this.endpointRepository = endpointRepository;
        this.incidentRepository = incidentRepository;
        this.fixHistoryRepository = fixHistoryRepository;
        this.runbookRepository = runbookRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> fetch(UUID projectId, UUID endpointId, UUID incidentId) {
        Project project = projectRepository.findByIdAndDeletedAtIsNull(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project not found: " + projectId));
        Incident incident = incidentId == null ? null : incidentRepository.findById(incidentId)
                .filter(item -> item.getProject().getId().equals(projectId))
                .orElseThrow(() -> new ResourceNotFoundException("Incident not found: " + incidentId));
        UUID resolvedEndpointId = endpointId;
        if (resolvedEndpointId == null && incident != null && incident.getEndpoint() != null) {
            resolvedEndpointId = incident.getEndpoint().getId();
        }
        ApiEndpoint endpoint = resolvedEndpointId == null ? null : endpointRepository
                .findByIdAndProjectIdAndDeletedAtIsNull(resolvedEndpointId, projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Endpoint not found in project: " + projectId));

        List<Map<String, Object>> memoryDocuments = new ArrayList<>();
        for (ApiEndpoint item : endpointRepository.findAllByProjectIdAndDeletedAtIsNull(projectId)) {
            if (item.getDescription() == null || item.getDescription().isBlank()) continue;
            memoryDocuments.add(document(
                    item.getId().toString(),
                    "ENDPOINT_NOTE",
                    item.getHttpMethod() + " " + safePath(item.getUrl()) + " — " + item.getName(),
                    item.getDescription(),
                    projectId,
                    item.getId()
            ));
        }
        for (IncidentFixHistory fix : fixHistoryRepository.findByProjectIdAndStatusOrderByCreatedAtDesc(
                projectId, "RESOLVED", PageRequest.of(0, 50))) {
            memoryDocuments.add(document(
                    fix.getId().toString(),
                    "PAST_FIX",
                    fix.getFixSummary(),
                    fix.getRootCauseCategory() + "\n" + fix.getActionTaken(),
                    projectId,
                    fix.getEndpoint() == null ? null : fix.getEndpoint().getId()
            ));
        }
        for (AssistantRunbook runbook : runbookRepository.findByProjectIdOrderByUpdatedAtDesc(
                projectId, PageRequest.of(0, 50))) {
            memoryDocuments.add(document(
                    runbook.getId().toString(),
                    "RUNBOOK",
                    runbook.getTitle(),
                    runbook.getContent(),
                    projectId,
                    runbook.getEndpoint() == null ? null : runbook.getEndpoint().getId()
            ));
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("project_id", project.getId().toString());
        result.put("endpoint", endpoint == null ? null : endpointContext(endpoint));
        result.put("incident", incident == null ? null : incidentContext(incident));
        result.put("available_endpoints", endpointRepository.findAllByProjectIdAndDeletedAtIsNull(projectId)
                .stream().limit(100).map(this::endpointListItem).toList());
        result.put("memory_documents", memoryDocuments.stream().limit(200).toList());
        return result;
    }

    private Map<String, Object> endpointContext(ApiEndpoint endpoint) {
        Map<String, Object> item = endpointListItem(endpoint);
        item.put("description", endpoint.getDescription());
        item.put("request_schema", endpoint.getRequestSchema());
        item.put("response_schema", endpoint.getResponseSchema());
        item.put("headers", safeHeaders(endpoint.getHeaders()));
        return item;
    }

    private Map<String, Object> endpointListItem(ApiEndpoint endpoint) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", endpoint.getId().toString());
        item.put("name", endpoint.getName());
        item.put("http_method", endpoint.getHttpMethod());
        item.put("target_path", safePath(endpoint.getUrl()));
        return item;
    }

    private Map<String, Object> incidentContext(Incident incident) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", incident.getId().toString());
        item.put("title", incident.getTitle());
        item.put("description", incident.getDescription());
        item.put("severity", incident.getSeverity().name());
        item.put("status", incident.getStatus().name());
        item.put("endpoint_id", incident.getEndpoint() == null ? null : incident.getEndpoint().getId().toString());
        return item;
    }

    private Map<String, Object> document(
            String id,
            String sourceType,
            String title,
            String content,
            UUID projectId,
            UUID endpointId) {
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("project_id", projectId.toString());
        metadata.put("endpoint_id", endpointId == null ? null : endpointId.toString());
        return Map.of(
                "id", id,
                "source_type", sourceType,
                "title", title == null ? "" : title,
                "content", content == null ? "" : content,
                "metadata", metadata
        );
    }

    private String safePath(String url) {
        try {
            String path = URI.create(url).getPath();
            if (path == null || !path.startsWith("/") || path.startsWith("//") || path.contains("..")) {
                return "";
            }
            return path;
        } catch (IllegalArgumentException exception) {
            return "";
        }
    }

    private Map<String, String> safeHeaders(String rawHeaders) {
        if (rawHeaders == null || rawHeaders.isBlank()) return Map.of();
        try {
            Map<String, String> headers = objectMapper.readValue(rawHeaders, new TypeReference<>() { });
            Map<String, String> safe = new LinkedHashMap<>();
            headers.forEach((name, value) -> {
                if (name != null && !SENSITIVE_HEADER.matcher(name).matches()) safe.put(name, value);
            });
            return safe;
        } catch (com.fasterxml.jackson.core.JsonProcessingException exception) {
            logger.warn("Skipping malformed stored endpoint headers while preparing assistant context");
            return Map.of();
        }
    }
}
