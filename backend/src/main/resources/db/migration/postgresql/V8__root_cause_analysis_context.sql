ALTER TABLE root_cause_reports
    ALTER COLUMN incident_id DROP NOT NULL,
    ADD COLUMN source_type VARCHAR(30) NOT NULL DEFAULT 'INCIDENT',
    ADD COLUMN source_id VARCHAR(128),
    ADD COLUMN analysis_context TEXT;

CREATE INDEX IF NOT EXISTS idx_rca_source_created
    ON root_cause_reports (project_id, source_type, source_id, created_at DESC);

CREATE TABLE IF NOT EXISTS api_request_observations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    endpoint_id UUID NOT NULL REFERENCES api_endpoints(id) ON DELETE CASCADE,
    trace_id VARCHAR(128),
    status_code INT NOT NULL,
    latency_ms BIGINT NOT NULL,
    error_message VARCHAR(1000),
    observed_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_request_obs_project_trace
    ON api_request_observations (project_id, trace_id, observed_at);
CREATE INDEX IF NOT EXISTS idx_request_obs_endpoint_time
    ON api_request_observations (endpoint_id, observed_at);
