package com.sentinel.modules.ai.entity;

import com.sentinel.modules.monitoring.entity.Incident;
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
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "root_cause_reports",
        indexes = {
                @Index(name = "idx_rca_ts_ep_status", columnList = "created_at, endpoint_id, status"),
                @Index(name = "idx_rca_inc_status_ts", columnList = "incident_id, status, created_at"),
                @Index(name = "idx_rca_proj_status_ts", columnList = "project_id, status, created_at")
        }
)
public class RootCauseReport {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Project project;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "incident_id")
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Incident incident;

    @Column(name = "source_type", nullable = false, length = 30)
    private String sourceType = "INCIDENT";

    @Column(name = "source_id", length = 128)
    private String sourceId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "endpoint_id")
    @OnDelete(action = OnDeleteAction.SET_NULL)
    private ApiEndpoint endpoint;

    @Column(nullable = false, length = 30)
    private String status = "PENDING";

    @Column(name = "probable_root_cause", nullable = false, columnDefinition = "TEXT")
    private String probableRootCause;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String summary;

    @Column(name = "contributing_factors", columnDefinition = "TEXT")
    private String contributingFactors;

    @Column(name = "evidence_citations", columnDefinition = "TEXT")
    private String evidenceCitations;

    @Column(name = "recommended_remediations", columnDefinition = "TEXT")
    private String recommendedRemediations;

    @Column(name = "similar_incident_ids", columnDefinition = "TEXT")
    private String similarIncidentIds;

    @Column(name = "analysis_context", columnDefinition = "TEXT")
    private String analysisContext;

    @Column(name = "confidence_score")
    private Double confidenceScore;

    @Column(name = "model_used", length = 100)
    private String modelUsed;

    @Column(name = "latency_ms")
    private Long latencyMs;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public RootCauseReport() {
    }

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public Project getProject() { return project; }
    public void setProject(Project project) { this.project = project; }
    public Incident getIncident() { return incident; }
    public void setIncident(Incident incident) { this.incident = incident; }
    public String getSourceType() { return sourceType; }
    public void setSourceType(String sourceType) { this.sourceType = sourceType; }
    public String getSourceId() { return sourceId; }
    public void setSourceId(String sourceId) { this.sourceId = sourceId; }
    public ApiEndpoint getEndpoint() { return endpoint; }
    public void setEndpoint(ApiEndpoint endpoint) { this.endpoint = endpoint; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getProbableRootCause() { return probableRootCause; }
    public void setProbableRootCause(String probableRootCause) { this.probableRootCause = probableRootCause; }
    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }
    public String getContributingFactors() { return contributingFactors; }
    public void setContributingFactors(String contributingFactors) { this.contributingFactors = contributingFactors; }
    public String getEvidenceCitations() { return evidenceCitations; }
    public void setEvidenceCitations(String evidenceCitations) { this.evidenceCitations = evidenceCitations; }
    public String getRecommendedRemediations() { return recommendedRemediations; }
    public void setRecommendedRemediations(String recommendedRemediations) { this.recommendedRemediations = recommendedRemediations; }
    public String getSimilarIncidentIds() { return similarIncidentIds; }
    public void setSimilarIncidentIds(String similarIncidentIds) { this.similarIncidentIds = similarIncidentIds; }
    public String getAnalysisContext() { return analysisContext; }
    public void setAnalysisContext(String analysisContext) { this.analysisContext = analysisContext; }
    public Double getConfidenceScore() { return confidenceScore; }
    public void setConfidenceScore(Double confidenceScore) { this.confidenceScore = confidenceScore; }
    public String getModelUsed() { return modelUsed; }
    public void setModelUsed(String modelUsed) { this.modelUsed = modelUsed; }
    public Long getLatencyMs() { return latencyMs; }
    public void setLatencyMs(Long latencyMs) { this.latencyMs = latencyMs; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
