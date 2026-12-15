package com.sentinel.modules.ai.entity;

import com.sentinel.modules.project.entity.ApiEndpoint;
import com.sentinel.modules.project.entity.Project;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "api_request_observations", indexes = {
        @Index(name = "idx_request_obs_project_trace", columnList = "project_id, trace_id, observed_at"),
        @Index(name = "idx_request_obs_endpoint_time", columnList = "endpoint_id, observed_at")
})
public class ApiRequestObservation {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id", nullable = false)
    private Project project;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "endpoint_id", nullable = false)
    private ApiEndpoint endpoint;

    @Column(name = "trace_id", length = 128)
    private String traceId;

    @Column(name = "status_code", nullable = false)
    private int statusCode;

    @Column(name = "latency_ms", nullable = false)
    private long latencyMs;

    @Column(name = "error_message", length = 1000)
    private String errorMessage;

    @Column(name = "observed_at", nullable = false)
    private Instant observedAt;

    public ApiRequestObservation() {
    }

    public ApiRequestObservation(
            Project project,
            ApiEndpoint endpoint,
            String traceId,
            int statusCode,
            long latencyMs,
            String errorMessage,
            Instant observedAt) {
        this.project = project;
        this.endpoint = endpoint;
        this.traceId = traceId;
        this.statusCode = statusCode;
        this.latencyMs = latencyMs;
        this.errorMessage = errorMessage;
        this.observedAt = observedAt;
    }

    @PrePersist
    protected void onCreate() {
        if (observedAt == null) observedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public Project getProject() { return project; }
    public ApiEndpoint getEndpoint() { return endpoint; }
    public String getTraceId() { return traceId; }
    public int getStatusCode() { return statusCode; }
    public long getLatencyMs() { return latencyMs; }
    public String getErrorMessage() { return errorMessage; }
    public Instant getObservedAt() { return observedAt; }
}
