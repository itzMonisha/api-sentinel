package com.sentinel.modules.ai.entity;

import com.sentinel.modules.auth.entity.User;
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
import jakarta.persistence.Table;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "incident_fix_history",
        indexes = {
                @Index(name = "idx_fix_hist_ts_ep_status", columnList = "created_at, endpoint_id, status"),
                @Index(name = "idx_fix_hist_inc_ts", columnList = "incident_id, created_at"),
                @Index(name = "idx_fix_hist_proj_status_ts", columnList = "project_id, status, created_at")
        }
)
public class IncidentFixHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Project project;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "incident_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Incident incident;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "endpoint_id")
    @OnDelete(action = OnDeleteAction.SET_NULL)
    private ApiEndpoint endpoint;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "rca_report_id")
    @OnDelete(action = OnDeleteAction.SET_NULL)
    private RootCauseReport rcaReport;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "resolved_by")
    @OnDelete(action = OnDeleteAction.SET_NULL)
    private User resolvedBy;

    @Column(nullable = false, length = 30)
    private String status = "RESOLVED";

    @Column(name = "fix_summary", nullable = false, columnDefinition = "TEXT")
    private String fixSummary;

    @Column(name = "root_cause_category", length = 80)
    private String rootCauseCategory;

    @Column(name = "action_taken", nullable = false, columnDefinition = "TEXT")
    private String actionTaken;

    @Column(name = "verification_status", nullable = false, length = 30)
    private String verificationStatus = "UNVERIFIED";

    @Column(name = "time_to_resolve_ms")
    private Long timeToResolveMs;

    @Column(name = "embedding_synced", nullable = false)
    private boolean embeddingSynced = false;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public IncidentFixHistory() {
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
    public Incident getIncident() { return incident; }
    public void setIncident(Incident incident) { this.incident = incident; }
    public ApiEndpoint getEndpoint() { return endpoint; }
    public void setEndpoint(ApiEndpoint endpoint) { this.endpoint = endpoint; }
    public RootCauseReport getRcaReport() { return rcaReport; }
    public void setRcaReport(RootCauseReport rcaReport) { this.rcaReport = rcaReport; }
    public User getResolvedBy() { return resolvedBy; }
    public void setResolvedBy(User resolvedBy) { this.resolvedBy = resolvedBy; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getFixSummary() { return fixSummary; }
    public void setFixSummary(String fixSummary) { this.fixSummary = fixSummary; }
    public String getRootCauseCategory() { return rootCauseCategory; }
    public void setRootCauseCategory(String rootCauseCategory) { this.rootCauseCategory = rootCauseCategory; }
    public String getActionTaken() { return actionTaken; }
    public void setActionTaken(String actionTaken) { this.actionTaken = actionTaken; }
    public String getVerificationStatus() { return verificationStatus; }
    public void setVerificationStatus(String verificationStatus) { this.verificationStatus = verificationStatus; }
    public Long getTimeToResolveMs() { return timeToResolveMs; }
    public void setTimeToResolveMs(Long timeToResolveMs) { this.timeToResolveMs = timeToResolveMs; }
    public boolean isEmbeddingSynced() { return embeddingSynced; }
    public void setEmbeddingSynced(boolean embeddingSynced) { this.embeddingSynced = embeddingSynced; }
    public Instant getCreatedAt() { return createdAt; }
}
