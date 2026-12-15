-- API Sentinel Pro — Telemetry Rollups, Anomalies, Root-Cause Reports, Generated Test Suites & Fix History (V7 - PostgreSQL)

CREATE INDEX IF NOT EXISTS idx_api_endpoints_proj_status_ts ON api_endpoints (project_id, deprecated, deleted_at, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_hc_records_ep_status_ts ON health_check_records (endpoint_id, is_success, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_ep_status_ts ON incidents (endpoint_id, status, started_at DESC);

CREATE TABLE IF NOT EXISTS telemetry_rollups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    endpoint_id UUID NOT NULL REFERENCES api_endpoints(id) ON DELETE CASCADE,
    bucket_granularity VARCHAR(10) NOT NULL,
    bucket_timestamp TIMESTAMPTZ NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'HEALTHY',
    total_requests BIGINT NOT NULL DEFAULT 0,
    success_count BIGINT NOT NULL DEFAULT 0,
    error_count BIGINT NOT NULL DEFAULT 0,
    avg_latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0,
    p50_latency_ms DOUBLE PRECISION,
    p95_latency_ms DOUBLE PRECISION,
    p99_latency_ms DOUBLE PRECISION,
    min_latency_ms BIGINT,
    max_latency_ms BIGINT,
    uptime_pct DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_rollup_ep_gran_bucket UNIQUE (endpoint_id, bucket_granularity, bucket_timestamp)
);

CREATE INDEX IF NOT EXISTS idx_rollups_ts_ep_status ON telemetry_rollups (bucket_timestamp, endpoint_id, status);
CREATE INDEX IF NOT EXISTS idx_rollups_ep_status_ts ON telemetry_rollups (endpoint_id, status, bucket_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_rollups_proj_ts ON telemetry_rollups (project_id, bucket_timestamp DESC);

CREATE TABLE IF NOT EXISTS anomalies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    endpoint_id UUID NOT NULL REFERENCES api_endpoints(id) ON DELETE CASCADE,
    health_check_id UUID REFERENCES health_checks(id) ON DELETE SET NULL,
    anomaly_type VARCHAR(50) NOT NULL,
    severity VARCHAR(20) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    anomaly_score DOUBLE PRECISION NOT NULL,
    baseline_p95_ms BIGINT,
    observed_latency_ms BIGINT,
    baseline_error_rate DOUBLE PRECISION,
    observed_error_rate DOUBLE PRECISION,
    occurrence_count INT NOT NULL DEFAULT 1,
    detection_source VARCHAR(30) NOT NULL DEFAULT 'STATISTICAL_HYBRID',
    summary TEXT NOT NULL,
    metrics_snapshot TEXT,
    detected_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_anomalies_ts_ep_status ON anomalies (detected_at, endpoint_id, status);
CREATE INDEX IF NOT EXISTS idx_anomalies_ep_status_ts ON anomalies (endpoint_id, status, detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_anomalies_proj_status_ts ON anomalies (project_id, status, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS root_cause_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    endpoint_id UUID REFERENCES api_endpoints(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    probable_root_cause TEXT NOT NULL,
    summary TEXT NOT NULL,
    contributing_factors TEXT,
    evidence_citations TEXT,
    recommended_remediations TEXT,
    similar_incident_ids TEXT,
    confidence_score DOUBLE PRECISION,
    model_used VARCHAR(100),
    latency_ms BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rca_ts_ep_status ON root_cause_reports (created_at, endpoint_id, status);
CREATE INDEX IF NOT EXISTS idx_rca_inc_status_ts ON root_cause_reports (incident_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rca_proj_status_ts ON root_cause_reports (project_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS generated_test_suites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    endpoint_id UUID NOT NULL REFERENCES api_endpoints(id) ON DELETE CASCADE,
    target_suite_id UUID REFERENCES test_suites(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING_REVIEW',
    generation_strategy VARCHAR(50) NOT NULL DEFAULT 'OPENAPI_AND_RISK',
    test_cases_payload TEXT NOT NULL,
    rationale TEXT,
    model_used VARCHAR(100),
    case_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_gen_suites_ts_ep_status ON generated_test_suites (created_at, endpoint_id, status);
CREATE INDEX IF NOT EXISTS idx_gen_suites_proj_status_ts ON generated_test_suites (project_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS incident_fix_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    endpoint_id UUID REFERENCES api_endpoints(id) ON DELETE SET NULL,
    rca_report_id UUID REFERENCES root_cause_reports(id) ON DELETE SET NULL,
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'RESOLVED',
    fix_summary TEXT NOT NULL,
    root_cause_category VARCHAR(80),
    action_taken TEXT NOT NULL,
    verification_status VARCHAR(30) NOT NULL DEFAULT 'UNVERIFIED',
    time_to_resolve_ms BIGINT,
    embedding_synced BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_fix_hist_ts_ep_status ON incident_fix_history (created_at, endpoint_id, status);
CREATE INDEX IF NOT EXISTS idx_fix_hist_inc_ts ON incident_fix_history (incident_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fix_hist_proj_status_ts ON incident_fix_history (project_id, status, created_at DESC);
