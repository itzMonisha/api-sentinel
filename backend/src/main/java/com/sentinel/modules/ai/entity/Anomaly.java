package com.sentinel.modules.ai.entity;

import com.sentinel.modules.monitoring.entity.HealthCheck;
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
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "anomalies",
        indexes = {
                @Index(name = "idx_anomalies_ts_ep_status", columnList = "detected_at, endpoint_id, status"),
                @Index(name = "idx_anomalies_ep_status_ts", columnList = "endpoint_id, status, detected_at"),
                @Index(name = "idx_anomalies_proj_status_ts", columnList = "project_id, status, last_seen_at")
        }
)
public class Anomaly {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Project project;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "endpoint_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private ApiEndpoint endpoint;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "health_check_id")
    @OnDelete(action = OnDeleteAction.SET_NULL)
    private HealthCheck healthCheck;

    @Column(name = "anomaly_type", nullable = false, length = 50)
    private String anomalyType;

    @Column(nullable = false, length = 20)
    private String severity;

    @Column(nullable = false, length = 30)
    private String status = "OPEN";

    @Column(name = "anomaly_score", nullable = false)
    private double anomalyScore;

    @Column(name = "baseline_p95_ms")
    private Long baselineP95Ms;

    @Column(name = "observed_latency_ms")
    private Long observedLatencyMs;

    @Column(name = "baseline_error_rate")
    private Double baselineErrorRate;

    @Column(name = "observed_error_rate")
    private Double observedErrorRate;

    @Column(name = "occurrence_count", nullable = false)
    private int occurrenceCount = 1;

    @Column(name = "detection_source", nullable = false, length = 30)
    private String detectionSource = "STATISTICAL_HYBRID";

    @Column(nullable = false, columnDefinition = "TEXT")
    private String summary;

    @Column(name = "metrics_snapshot", columnDefinition = "TEXT")
    private String metricsSnapshot;

    @Column(name = "detected_at", nullable = false, updatable = false)
    private Instant detectedAt;

    @Column(name = "last_seen_at", nullable = false)
    private Instant lastSeenAt;

    @Column(name = "resolved_at")
    private Instant resolvedAt;

    public Anomaly() {
    }

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.detectedAt == null) this.detectedAt = now;
        if (this.lastSeenAt == null) this.lastSeenAt = now;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public Project getProject() { return project; }
    public void setProject(Project project) { this.project = project; }
    public ApiEndpoint getEndpoint() { return endpoint; }
    public void setEndpoint(ApiEndpoint endpoint) { this.endpoint = endpoint; }
    public HealthCheck getHealthCheck() { return healthCheck; }
    public void setHealthCheck(HealthCheck healthCheck) { this.healthCheck = healthCheck; }
    public String getAnomalyType() { return anomalyType; }
    public void setAnomalyType(String anomalyType) { this.anomalyType = anomalyType; }
    public String getSeverity() { return severity; }
    public void setSeverity(String severity) { this.severity = severity; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public double getAnomalyScore() { return anomalyScore; }
    public void setAnomalyScore(double anomalyScore) { this.anomalyScore = anomalyScore; }
    public Long getBaselineP95Ms() { return baselineP95Ms; }
    public void setBaselineP95Ms(Long baselineP95Ms) { this.baselineP95Ms = baselineP95Ms; }
    public Long getObservedLatencyMs() { return observedLatencyMs; }
    public void setObservedLatencyMs(Long observedLatencyMs) { this.observedLatencyMs = observedLatencyMs; }
    public Double getBaselineErrorRate() { return baselineErrorRate; }
    public void setBaselineErrorRate(Double baselineErrorRate) { this.baselineErrorRate = baselineErrorRate; }
    public Double getObservedErrorRate() { return observedErrorRate; }
    public void setObservedErrorRate(Double observedErrorRate) { this.observedErrorRate = observedErrorRate; }
    public int getOccurrenceCount() { return occurrenceCount; }
    public void setOccurrenceCount(int occurrenceCount) { this.occurrenceCount = occurrenceCount; }
    public String getDetectionSource() { return detectionSource; }
    public void setDetectionSource(String detectionSource) { this.detectionSource = detectionSource; }
    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }
    public String getMetricsSnapshot() { return metricsSnapshot; }
    public void setMetricsSnapshot(String metricsSnapshot) { this.metricsSnapshot = metricsSnapshot; }
    public Instant getDetectedAt() { return detectedAt; }
    public void setDetectedAt(Instant detectedAt) { this.detectedAt = detectedAt; }
    public Instant getLastSeenAt() { return lastSeenAt; }
    public void setLastSeenAt(Instant lastSeenAt) { this.lastSeenAt = lastSeenAt; }
    public Instant getResolvedAt() { return resolvedAt; }
    public void setResolvedAt(Instant resolvedAt) { this.resolvedAt = resolvedAt; }
}
