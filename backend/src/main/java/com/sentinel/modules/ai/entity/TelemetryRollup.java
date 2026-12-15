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
import jakarta.persistence.UniqueConstraint;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "telemetry_rollups",
        uniqueConstraints = @UniqueConstraint(name = "uq_rollup_ep_gran_bucket", columnNames = {"endpoint_id", "bucket_granularity", "bucket_timestamp"}),
        indexes = {
                @Index(name = "idx_rollups_ts_ep_status", columnList = "bucket_timestamp, endpoint_id, status"),
                @Index(name = "idx_rollups_ep_status_ts", columnList = "endpoint_id, status, bucket_timestamp"),
                @Index(name = "idx_rollups_proj_ts", columnList = "project_id, bucket_timestamp")
        }
)
public class TelemetryRollup {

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

    @Column(name = "bucket_granularity", nullable = false, length = 10)
    private String bucketGranularity;

    @Column(name = "bucket_timestamp", nullable = false)
    private Instant bucketTimestamp;

    @Column(nullable = false, length = 30)
    private String status = "HEALTHY";

    @Column(name = "total_requests", nullable = false)
    private long totalRequests = 0;

    @Column(name = "success_count", nullable = false)
    private long successCount = 0;

    @Column(name = "error_count", nullable = false)
    private long errorCount = 0;

    @Column(name = "avg_latency_ms", nullable = false)
    private double avgLatencyMs = 0.0;

    @Column(name = "p50_latency_ms")
    private Double p50LatencyMs;

    @Column(name = "p95_latency_ms")
    private Double p95LatencyMs;

    @Column(name = "p99_latency_ms")
    private Double p99LatencyMs;

    @Column(name = "min_latency_ms")
    private Long minLatencyMs;

    @Column(name = "max_latency_ms")
    private Long maxLatencyMs;

    @Column(name = "uptime_pct")
    private Double uptimePct;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public TelemetryRollup() {
    }

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public Project getProject() { return project; }
    public void setProject(Project project) { this.project = project; }
    public ApiEndpoint getEndpoint() { return endpoint; }
    public void setEndpoint(ApiEndpoint endpoint) { this.endpoint = endpoint; }
    public String getBucketGranularity() { return bucketGranularity; }
    public void setBucketGranularity(String bucketGranularity) { this.bucketGranularity = bucketGranularity; }
    public Instant getBucketTimestamp() { return bucketTimestamp; }
    public void setBucketTimestamp(Instant bucketTimestamp) { this.bucketTimestamp = bucketTimestamp; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public long getTotalRequests() { return totalRequests; }
    public void setTotalRequests(long totalRequests) { this.totalRequests = totalRequests; }
    public long getSuccessCount() { return successCount; }
    public void setSuccessCount(long successCount) { this.successCount = successCount; }
    public long getErrorCount() { return errorCount; }
    public void setErrorCount(long errorCount) { this.errorCount = errorCount; }
    public double getAvgLatencyMs() { return avgLatencyMs; }
    public void setAvgLatencyMs(double avgLatencyMs) { this.avgLatencyMs = avgLatencyMs; }
    public Double getP50LatencyMs() { return p50LatencyMs; }
    public void setP50LatencyMs(Double p50LatencyMs) { this.p50LatencyMs = p50LatencyMs; }
    public Double getP95LatencyMs() { return p95LatencyMs; }
    public void setP95LatencyMs(Double p95LatencyMs) { this.p95LatencyMs = p95LatencyMs; }
    public Double getP99LatencyMs() { return p99LatencyMs; }
    public void setP99LatencyMs(Double p99LatencyMs) { this.p99LatencyMs = p99LatencyMs; }
    public Long getMinLatencyMs() { return minLatencyMs; }
    public void setMinLatencyMs(Long minLatencyMs) { this.minLatencyMs = minLatencyMs; }
    public Long getMaxLatencyMs() { return maxLatencyMs; }
    public void setMaxLatencyMs(Long maxLatencyMs) { this.maxLatencyMs = maxLatencyMs; }
    public Double getUptimePct() { return uptimePct; }
    public void setUptimePct(Double uptimePct) { this.uptimePct = uptimePct; }
    public Instant getCreatedAt() { return createdAt; }
}
