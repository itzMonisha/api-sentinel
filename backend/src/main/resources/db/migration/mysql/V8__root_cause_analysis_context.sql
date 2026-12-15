ALTER TABLE root_cause_reports
    MODIFY incident_id VARCHAR(36) NULL,
    ADD COLUMN source_type VARCHAR(30) NOT NULL DEFAULT 'INCIDENT',
    ADD COLUMN source_id VARCHAR(128),
    ADD COLUMN analysis_context LONGTEXT;

CREATE INDEX idx_rca_source_created ON root_cause_reports (project_id, source_type, source_id, created_at DESC);

CREATE TABLE api_request_observations (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36) NOT NULL,
    trace_id VARCHAR(128),
    status_code INT NOT NULL,
    latency_ms BIGINT NOT NULL,
    error_message VARCHAR(1000),
    observed_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_request_obs_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_request_obs_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_request_obs_project_trace ON api_request_observations (project_id, trace_id, observed_at);
CREATE INDEX idx_request_obs_endpoint_time ON api_request_observations (endpoint_id, observed_at);
