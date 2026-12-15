-- API Sentinel — Test Engine Schema Migration (V4) for MySQL 8

CREATE TABLE IF NOT EXISTS test_suites (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    deleted_at DATETIME(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_test_suites_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_test_suites_project ON test_suites (project_id);

CREATE TABLE IF NOT EXISTS test_cases (
    id VARCHAR(36) NOT NULL,
    test_suite_id VARCHAR(36) NOT NULL,
    endpoint_id VARCHAR(36),
    name VARCHAR(150) NOT NULL,
    execution_order INT NOT NULL DEFAULT 0,
    http_method VARCHAR(10) NOT NULL,
    target_path VARCHAR(500) NOT NULL,
    headers TEXT,
    query_params TEXT,
    request_body LONGTEXT,
    assertions LONGTEXT NOT NULL,
    extractors LONGTEXT,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    deleted_at DATETIME(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_test_cases_suite FOREIGN KEY (test_suite_id) REFERENCES test_suites(id) ON DELETE CASCADE,
    CONSTRAINT fk_test_cases_endpoint FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_test_cases_suite ON test_cases (test_suite_id, execution_order);
CREATE INDEX idx_test_cases_endpoint ON test_cases (endpoint_id);

CREATE TABLE IF NOT EXISTS test_runs (
    id VARCHAR(36) NOT NULL,
    test_suite_id VARCHAR(36) NOT NULL,
    triggered_by VARCHAR(36),
    status VARCHAR(50) NOT NULL DEFAULT 'QUEUED',
    total_tests INT NOT NULL DEFAULT 0,
    passed_tests INT NOT NULL DEFAULT 0,
    failed_tests INT NOT NULL DEFAULT 0,
    duration_ms BIGINT,
    started_at DATETIME(6),
    finished_at DATETIME(6),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_test_runs_suite FOREIGN KEY (test_suite_id) REFERENCES test_suites(id) ON DELETE CASCADE,
    CONSTRAINT fk_test_runs_user FOREIGN KEY (triggered_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_test_runs_suite ON test_runs (test_suite_id, created_at DESC);

CREATE TABLE IF NOT EXISTS test_results (
    id VARCHAR(36) NOT NULL,
    test_run_id VARCHAR(36) NOT NULL,
    test_case_id VARCHAR(36),
    test_case_name VARCHAR(150) NOT NULL,
    status VARCHAR(50) NOT NULL,
    http_status_code INT,
    response_time_ms BIGINT NOT NULL,
    assertion_results LONGTEXT NOT NULL,
    error_message TEXT,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT fk_test_results_run FOREIGN KEY (test_run_id) REFERENCES test_runs(id) ON DELETE CASCADE,
    CONSTRAINT fk_test_results_case FOREIGN KEY (test_case_id) REFERENCES test_cases(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_test_results_run ON test_results (test_run_id);
CREATE INDEX idx_test_results_case ON test_results (test_case_id);
