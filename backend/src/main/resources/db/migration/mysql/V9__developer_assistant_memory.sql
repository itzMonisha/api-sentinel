CREATE TABLE assistant_runbooks (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36),
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_assistant_runbook_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_assistant_runbook_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_assistant_runbooks_project_updated
    ON assistant_runbooks (project_id, updated_at DESC);
