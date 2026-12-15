-- API Sentinel — Reliability Monitoring & Incident Management Schema (V6) for MySQL 8

CREATE TABLE IF NOT EXISTS health_checks (
    id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    name VARCHAR(255) NOT NULL,
    interval_seconds INT NOT NULL DEFAULT 60,
    timeout_ms INT NOT NULL DEFAULT 5000,
    expected_status INT NOT NULL DEFAULT 200,
    failure_threshold INT NOT NULL DEFAULT 3,
    recovery_threshold INT NOT NULL DEFAULT 2,
    consecutive_failures INT NOT NULL DEFAULT 0,
    consecutive_successes INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_status VARCHAR(50) DEFAULT 'UNKNOWN',
    last_checked_at DATETIME(6),
    next_check_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_health_checks_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE CASCADE,
    CONSTRAINT fk_health_checks_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_health_checks_poll ON health_checks (is_active, next_check_at);
CREATE INDEX idx_health_checks_project ON health_checks (project_id);
CREATE INDEX idx_health_checks_endpoint ON health_checks (endpoint_id);

CREATE TABLE IF NOT EXISTS health_check_records (
    id VARCHAR(36) NOT NULL,
    health_check_id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36) NOT NULL,
    status_code INT,
    response_time_ms BIGINT NOT NULL,
    is_success BOOLEAN NOT NULL,
    error_message VARCHAR(1000),
    executed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_hc_records_check FOREIGN KEY (health_check_id) REFERENCES health_checks(id) ON DELETE CASCADE,
    CONSTRAINT fk_hc_records_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_hc_records_check_time ON health_check_records (health_check_id, executed_at DESC);
CREATE INDEX idx_hc_records_endpoint_time ON health_check_records (endpoint_id, executed_at DESC);

CREATE TABLE IF NOT EXISTS incidents (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36),
    health_check_id VARCHAR(36),
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    severity VARCHAR(50) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'TRIGGERED',
    failure_count INT NOT NULL DEFAULT 1,
    root_cause TEXT,
    started_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    acknowledged_at DATETIME(6),
    resolved_at DATETIME(6),
    acknowledged_by VARCHAR(36),
    resolved_by VARCHAR(36),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_incidents_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_incidents_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE SET NULL,
    CONSTRAINT fk_incidents_check FOREIGN KEY (health_check_id) REFERENCES health_checks(id) ON DELETE SET NULL,
    CONSTRAINT fk_incidents_ack_user FOREIGN KEY (acknowledged_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_incidents_res_user FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_incidents_project_status ON incidents (project_id, status);
CREATE INDEX idx_incidents_endpoint_status ON incidents (endpoint_id, status);

CREATE TABLE IF NOT EXISTS alert_notifications (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    incident_id VARCHAR(36),
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    channel VARCHAR(50) NOT NULL DEFAULT 'IN_APP',
    severity VARCHAR(50) NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    sent_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_alerts_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_alerts_incident FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_alerts_project_unread ON alert_notifications (project_id, is_read, sent_at DESC);
