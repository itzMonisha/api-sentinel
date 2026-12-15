# API Sentinel — Database Design & Entity-Relationship Specification

This document provides the definitive relational database architecture and entity-relationship specification for **API Sentinel**, corresponding to Flyway migrations `V1__init_baseline.sql` through `V6__init_reliability_monitoring.sql`.

---

## 1. Relational Database Strategy (MySQL 8 / PostgreSQL 16)

API Sentinel uses **MySQL 8** as its primary production relational store (with dual-dialect support for **PostgreSQL 16**) managed by **Flyway** for versioned, deterministic database migrations.

### Core Architectural Principles:
1. **Primary Keys**: UUID strings (`VARCHAR(36)` / `UUID()`) for all entities (`User`, `Project`, `ApiEndpoint`, `TestSuite`, `TestCase`, `TestRun`, `TestResult`, `SecurityScan`, `SecurityFinding`, `HealthCheck`, `HealthCheckRecord`, `Incident`, `AlertNotification`) to prevent **Insecure Direct Object Reference (IDOR)** and enumeration attacks.
2. **Timestamps**: Microsecond-precision `DATETIME(6)` strictly in **UTC** (`UTC_TIMESTAMP()` / `CURRENT_TIMESTAMP(6)`).
3. **Storage Engine & Encoding**: `InnoDB` with `utf8mb4` character set and `utf8mb4_unicode_ci` collation, providing full Unicode support and case-insensitive uniqueness checks.
4. **Soft Deletion**: Applied to `Project`, `ApiEndpoint`, `TestSuite`, and `TestCase` via `deleted_at IS NULL` with application-level validation and composite indexing.
5. **Referential Integrity**: Cascading deletes (`ON DELETE CASCADE`) for tight parent-child ownership (`projects` $\rightarrow$ `project_members`, `projects` $\rightarrow$ `api_endpoints`, `test_suites` $\rightarrow$ `test_cases`, `test_runs` $\rightarrow$ `test_results`, `health_checks` $\rightarrow$ `health_check_records`). Set-null constraints (`ON DELETE SET NULL`) for contextual foreign keys (`endpoint_id`, `triggered_by`, `acknowledged_by`).

---

## 2. Complete Mermaid Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "owns"
    users ||--o{ project_members : "participates"
    users ||--o{ projects : "creates"
    users ||--o{ test_runs : "triggers"
    users ||--o{ security_scans : "triggers"
    users ||--o{ incidents : "acknowledges/resolves"

    projects ||--o{ project_members : "has"
    projects ||--o{ api_endpoints : "registers"
    projects ||--o{ test_suites : "contains"
    projects ||--o{ security_scans : "initiates"
    projects ||--o{ health_checks : "configures"
    projects ||--o{ incidents : "tracks"
    projects ||--o{ alert_notifications : "receives"

    api_endpoints ||--o{ test_cases : "targets"
    api_endpoints ||--o{ security_findings : "has"
    api_endpoints ||--o{ health_checks : "monitored by"
    api_endpoints ||--o{ health_check_records : "logs"
    api_endpoints ||--o{ incidents : "subject of"

    test_suites ||--o{ test_cases : "orders"
    test_suites ||--o{ test_runs : "executes"

    test_runs ||--o{ test_results : "produces"
    test_cases ||--o{ test_results : "records"

    security_scans ||--o{ security_findings : "identifies"

    health_checks ||--o{ health_check_records : "records"
    health_checks ||--o{ incidents : "triggers"

    users {
        uuid id PK
        varchar email UK
        varchar password_hash
        varchar full_name
        varchar role
        boolean enabled
        timestamptz created_at
        timestamptz updated_at
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        varchar token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }

    projects {
        uuid id PK
        varchar name
        varchar slug UK
        text description
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    project_members {
        uuid id PK
        uuid project_id FK
        uuid user_id FK
        varchar project_role
        timestamptz created_at
    }

    api_endpoints {
        uuid id PK
        uuid project_id FK
        varchar name
        varchar url
        varchar http_method
        text description
        varchar operation_id
        text auth_config
        text parameters
        text headers
        text request_schema
        text response_schema
        boolean deprecated
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    test_suites {
        uuid id PK
        uuid project_id FK
        varchar name
        text description
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    test_cases {
        uuid id PK
        uuid test_suite_id FK
        uuid endpoint_id FK
        varchar name
        int execution_order
        varchar http_method
        varchar target_path
        text headers
        text query_params
        text request_body
        text assertions
        text extractors
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    test_runs {
        uuid id PK
        uuid test_suite_id FK
        uuid triggered_by FK
        varchar status
        int total_tests
        int passed_tests
        int failed_tests
        bigint duration_ms
        timestamptz started_at
        timestamptz finished_at
        timestamptz created_at
    }

    test_results {
        uuid id PK
        uuid test_run_id FK
        uuid test_case_id FK
        varchar test_case_name
        varchar status
        int http_status_code
        bigint response_time_ms
        text assertion_results
        text error_message
        timestamptz created_at
    }

    security_scans {
        uuid id PK
        uuid project_id FK
        uuid triggered_by FK
        varchar status
        int total_checks
        int critical_count
        int high_count
        int medium_count
        int low_count
        int info_count
        timestamptz started_at
        timestamptz finished_at
        timestamptz created_at
    }

    security_findings {
        uuid id PK
        uuid security_scan_id FK
        uuid endpoint_id FK
        varchar rule_id
        varchar title
        varchar severity
        varchar confidence
        varchar owasp_category
        text description
        text evidence
        text remediation
        timestamptz created_at
    }

    health_checks {
        uuid id PK
        uuid endpoint_id FK
        uuid project_id FK
        varchar name
        int interval_seconds
        int timeout_ms
        int expected_status
        int failure_threshold
        int recovery_threshold
        int consecutive_failures
        int consecutive_successes
        boolean is_active
        varchar last_status
        timestamptz last_checked_at
        timestamptz next_check_at
        timestamptz created_at
        timestamptz updated_at
    }

    health_check_records {
        uuid id PK
        uuid health_check_id FK
        uuid endpoint_id FK
        int status_code
        bigint response_time_ms
        boolean is_success
        varchar error_message
        timestamptz executed_at
    }

    incidents {
        uuid id PK
        uuid project_id FK
        uuid endpoint_id FK
        uuid health_check_id FK
        varchar title
        text description
        varchar severity
        varchar status
        int failure_count
        text root_cause
        timestamptz started_at
        timestamptz acknowledged_at
        timestamptz resolved_at
        uuid acknowledged_by FK
        uuid resolved_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    alert_notifications {
        uuid id PK
        uuid project_id FK
        uuid incident_id FK
        varchar title
        text message
        varchar channel
        varchar severity
        boolean is_read
        timestamptz sent_at
    }
```

---

## 3. Database Indexes Specification

| Table | Index Name | Columns / Expressions | Type / Condition | Purpose |
|---|---|---|---|---|
| `users` | `idx_users_email_lower` | `LOWER(email)` | UNIQUE | Fast case-insensitive login lookup |
| `refresh_tokens` | `idx_refresh_tokens_user` | `user_id` | B-Tree | Cascade delete & user active sessions lookup |
| `refresh_tokens` | `idx_refresh_tokens_hash` | `token_hash` | B-Tree UNIQUE | Fast $O(1)$ token rotation verification |
| `projects` | `idx_projects_slug_active` | `slug` | UNIQUE WHERE `deleted_at IS NULL` | URL routing & soft delete safe slug collision |
| `projects` | `idx_projects_created_by` | `created_by` | B-Tree | Owner lookup |
| `project_members` | `uq_project_member` | `(project_id, user_id)` | UNIQUE | Prevents duplicate memberships |
| `api_endpoints` | `idx_api_endpoints_project` | `project_id` | WHERE `deleted_at IS NULL` | Active project endpoint catalog filtering |
| `api_endpoints` | `uq_api_endpoint_project_method_url` | `(project_id, http_method, url)` | UNIQUE WHERE `deleted_at IS NULL` | Prevents duplicate routes in a workspace |
| `test_suites` | `idx_test_suites_project` | `project_id` | B-Tree | Workspace test suites list |
| `test_cases` | `idx_test_cases_suite` | `(test_suite_id, execution_order)` | Composite B-Tree | Sequential chained execution ordering |
| `test_runs` | `idx_test_runs_suite` | `(test_suite_id, created_at DESC)` | Composite B-Tree | Historical run timeline display |
| `test_results` | `idx_test_results_run` | `test_run_id` | B-Tree | Step results retrieval for run drawer |
| `security_scans` | `idx_security_scans_project` | `(project_id, created_at DESC)` | Composite B-Tree | Workspace scan history |
| `security_findings` | `idx_security_findings_scan` | `security_scan_id` | B-Tree | Vulnerability findings for scan report |
| `health_checks` | `idx_health_checks_poll` | `(is_active, next_check_at)` | Composite B-Tree | High-speed polling of due checks |
| `health_check_records` | `idx_hc_records_check_time` | `(health_check_id, executed_at DESC)` | Composite B-Tree | Latency percentile & SLA calculations |
| `incidents` | `idx_incidents_project_status` | `(project_id, status)` | Composite B-Tree | Incident filter & active incident deduplication |
| `alert_notifications` | `idx_alerts_project_unread` | `(project_id, is_read, sent_at DESC)` | Composite B-Tree | In-App Alert Center unread count & feed |
