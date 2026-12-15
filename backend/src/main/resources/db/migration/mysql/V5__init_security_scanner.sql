-- API Sentinel — Security Scanner Schema Migration (V5) for MySQL 8

CREATE TABLE IF NOT EXISTS security_scans (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    triggered_by VARCHAR(36),
    status VARCHAR(50) NOT NULL DEFAULT 'QUEUED',
    total_checks INT NOT NULL DEFAULT 0,
    critical_count INT NOT NULL DEFAULT 0,
    high_count INT NOT NULL DEFAULT 0,
    medium_count INT NOT NULL DEFAULT 0,
    low_count INT NOT NULL DEFAULT 0,
    info_count INT NOT NULL DEFAULT 0,
    started_at DATETIME(6),
    finished_at DATETIME(6),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_security_scans_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_security_scans_user FOREIGN KEY (triggered_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_security_scans_project ON security_scans (project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS security_findings (
    id VARCHAR(36) NOT NULL,
    security_scan_id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36),
    rule_id VARCHAR(100) NOT NULL,
    title VARCHAR(200) NOT NULL,
    severity VARCHAR(20) NOT NULL,
    confidence VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED',
    owasp_category VARCHAR(100),
    description TEXT NOT NULL,
    evidence LONGTEXT,
    remediation TEXT NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_security_findings_scan FOREIGN KEY (security_scan_id) REFERENCES security_scans(id) ON DELETE CASCADE,
    CONSTRAINT fk_security_findings_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_security_findings_scan ON security_findings (security_scan_id);
CREATE INDEX idx_security_findings_endpoint ON security_findings (endpoint_id);
