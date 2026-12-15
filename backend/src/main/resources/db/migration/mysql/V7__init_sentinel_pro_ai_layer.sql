-- API Sentinel Pro — Telemetry Rollups, Anomalies, Root-Cause Reports, Generated Test Suites & Fix History (V7 - MySQL 8)

-- Composite indexes on existing core tables for fast (timestamp, endpoint_id, status) queries
CREATE INDEX idx_api_endpoints_proj_status_ts ON api_endpoints (project_id, deprecated, deleted_at, updated_at DESC);
CREATE INDEX idx_hc_records_ep_status_ts ON health_check_records (endpoint_id, is_success, executed_at DESC);
CREATE INDEX idx_incidents_ep_status_ts ON incidents (endpoint_id, status, started_at DESC);

-- 1. Bounded Time-Window Telemetry Rollups (1m / 5m / 1h / 1d)
CREATE TABLE IF NOT EXISTS telemetry_rollups (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36) NOT NULL,
    bucket_granularity VARCHAR(10) NOT NULL,
    bucket_timestamp DATETIME(6) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'HEALTHY',
    total_requests BIGINT NOT NULL DEFAULT 0,
    success_count BIGINT NOT NULL DEFAULT 0,
    error_count BIGINT NOT NULL DEFAULT 0,
    avg_latency_ms DOUBLE NOT NULL DEFAULT 0,
    p50_latency_ms DOUBLE,
    p95_latency_ms DOUBLE,
    p99_latency_ms DOUBLE,
    min_latency_ms BIGINT,
    max_latency_ms BIGINT,
    uptime_pct DOUBLE,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT uq_rollup_ep_gran_bucket UNIQUE (endpoint_id, bucket_granularity, bucket_timestamp),
    CONSTRAINT fk_rollup_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_rollup_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_rollups_ts_ep_status ON telemetry_rollups (bucket_timestamp, endpoint_id, status);
CREATE INDEX idx_rollups_ep_status_ts ON telemetry_rollups (endpoint_id, status, bucket_timestamp DESC);
CREATE INDEX idx_rollups_proj_ts ON telemetry_rollups (project_id, bucket_timestamp DESC);

-- 2. AI Anomaly Detection Records
CREATE TABLE IF NOT EXISTS anomalies (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36) NOT NULL,
    health_check_id VARCHAR(36),
    anomaly_type VARCHAR(50) NOT NULL,
    severity VARCHAR(20) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    anomaly_score DOUBLE NOT NULL,
    baseline_p95_ms BIGINT,
    observed_latency_ms BIGINT,
    baseline_error_rate DOUBLE,
    observed_error_rate DOUBLE,
    occurrence_count INT NOT NULL DEFAULT 1,
    detection_source VARCHAR(30) NOT NULL DEFAULT 'STATISTICAL_HYBRID',
    summary TEXT NOT NULL,
    metrics_snapshot TEXT,
    detected_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    last_seen_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    resolved_at DATETIME(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_anomalies_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_anomalies_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE CASCADE,
    CONSTRAINT fk_anomalies_hc FOREIGN KEY (health_check_id) REFERENCES health_checks(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_anomalies_ts_ep_status ON anomalies (detected_at, endpoint_id, status);
CREATE INDEX idx_anomalies_ep_status_ts ON anomalies (endpoint_id, status, detected_at DESC);
CREATE INDEX idx_anomalies_proj_status_ts ON anomalies (project_id, status, last_seen_at DESC);

-- 3. AI Root-Cause Analysis Reports
CREATE TABLE IF NOT EXISTS root_cause_reports (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    incident_id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36),
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    probable_root_cause TEXT NOT NULL,
    summary TEXT NOT NULL,
    contributing_factors LONGTEXT,
    evidence_citations LONGTEXT,
    recommended_remediations LONGTEXT,
    similar_incident_ids LONGTEXT,
    confidence_score DOUBLE,
    model_used VARCHAR(100),
    latency_ms BIGINT,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_rca_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_rca_incident FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE,
    CONSTRAINT fk_rca_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_rca_ts_ep_status ON root_cause_reports (created_at, endpoint_id, status);
CREATE INDEX idx_rca_inc_status_ts ON root_cause_reports (incident_id, status, created_at DESC);
CREATE INDEX idx_rca_proj_status_ts ON root_cause_reports (project_id, status, created_at DESC);

-- 4. AI Generated Test Suites (Human-in-the-loop staging before TestSuite/TestCase persistence)
CREATE TABLE IF NOT EXISTS generated_test_suites (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36) NOT NULL,
    target_suite_id VARCHAR(36),
    created_by VARCHAR(36),
    title VARCHAR(200) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING_REVIEW',
    generation_strategy VARCHAR(50) NOT NULL DEFAULT 'OPENAPI_AND_RISK',
    test_cases_payload LONGTEXT NOT NULL,
    rationale TEXT,
    model_used VARCHAR(100),
    case_count INT NOT NULL DEFAULT 0,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    reviewed_at DATETIME(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_gen_suite_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_gen_suite_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE CASCADE,
    CONSTRAINT fk_gen_suite_target FOREIGN KEY (target_suite_id) REFERENCES test_suites(id) ON DELETE SET NULL,
    CONSTRAINT fk_gen_suite_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_gen_suites_ts_ep_status ON generated_test_suites (created_at, endpoint_id, status);
CREATE INDEX idx_gen_suites_proj_status_ts ON generated_test_suites (project_id, status, created_at DESC);

-- 5. Incident Fix History (Organizational Resolution Memory & Vector Sync)
CREATE TABLE IF NOT EXISTS incident_fix_history (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    incident_id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36),
    rca_report_id VARCHAR(36),
    resolved_by VARCHAR(36),
    status VARCHAR(30) NOT NULL DEFAULT 'RESOLVED',
    fix_summary TEXT NOT NULL,
    root_cause_category VARCHAR(80),
    action_taken LONGTEXT NOT NULL,
    verification_status VARCHAR(30) NOT NULL DEFAULT 'UNVERIFIED',
    time_to_resolve_ms BIGINT,
    embedding_synced BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_fix_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_fix_incident FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE,
    CONSTRAINT fk_fix_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE SET NULL,
    CONSTRAINT fk_fix_rca FOREIGN KEY (rca_report_id) REFERENCES root_cause_reports(id) ON DELETE SET NULL,
    CONSTRAINT fk_fix_user FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_fix_hist_ts_ep_status ON incident_fix_history (created_at, endpoint_id, status);
CREATE INDEX idx_fix_hist_inc_ts ON incident_fix_history (incident_id, created_at DESC);
CREATE INDEX idx_fix_hist_proj_status_ts ON incident_fix_history (project_id, status, created_at DESC);
