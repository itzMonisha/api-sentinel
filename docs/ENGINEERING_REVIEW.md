# API Sentinel — Production Engineering & Code Review

This document provides an in-depth, rigorous architectural and code quality review of the **API Sentinel** platform across 9 critical software engineering dimensions. It evaluates current implementation strengths, concurrency and performance characteristics, identified risks, and architectural trade-offs.

---

## 1. Database Indexing and Query Behavior

### Current Implementation & Strengths
All relational entities and migrations (`backend/src/main/resources/db/migration/V1__init_baseline.sql` through `V6__init_reliability_monitoring.sql`) follow strict PostgreSQL indexing best practices:

- **Foreign Key Indexing**: In PostgreSQL, foreign key constraints do NOT automatically create backing indexes. API Sentinel explicitly creates indexes on all foreign key columns (`idx_refresh_tokens_user`, `idx_projects_created_by`, `idx_project_members_project`, `idx_api_endpoints_project`, `idx_test_cases_suite`, `idx_test_results_run`, `idx_security_findings_scan`, `idx_health_checks_endpoint`, `idx_incidents_project_status`). This prevents sequential table scans during cascading deletes and join operations.
- **Partial Unique Indexes for Soft Deletes**: Soft-deleted entities (`Project`, `ApiEndpoint`, `TestSuite`, `TestCase`) use partial unique indexes to maintain unique business constraints only among active records:
  ```sql
  CREATE UNIQUE INDEX idx_projects_slug_active ON projects (slug) WHERE deleted_at IS NULL;
  CREATE UNIQUE INDEX uq_api_endpoint_project_method_url ON api_endpoints (project_id, http_method, url) WHERE deleted_at IS NULL;
  ```
  This allows a project or endpoint to be re-created with the same slug/URL after deletion without constraint violations.
- **Composite Polling Index**: The health check background scheduler executes high-frequency polling queries (`findDueChecks`). It is supported by a dedicated composite index:
  ```sql
  CREATE INDEX idx_health_checks_poll ON health_checks (is_active, next_check_at);
  ```
  This allows PostgreSQL to execute an index scan rather than a full table scan every poll cycle (5 seconds).
- **Time-Series Metric Ordering**: High-frequency execution logs (`health_check_records`) are indexed with descending timestamps for rapid time-series retrieval:
  ```sql
  CREATE INDEX idx_hc_records_check_time ON health_check_records (health_check_id, executed_at DESC);
  ```

### Identified Risks & Recommendations
1. **Unbounded Historical Growth**: The `health_check_records` and `test_results` tables are append-only. At scale (e.g., 500 endpoints probed every 30 seconds), `health_check_records` will accumulate ~1.44 million rows per day.
   - *Recommendation*: Implement table partitioning by month (`PARTITION BY RANGE (executed_at)`) and a scheduled retention purge job (e.g., deleting raw records older than 30 or 90 days).

---

## 2. Pagination and N+1 Query Risks

### Current Implementation & Strengths
- **Enforced Page Boundaries**: All list endpoints (`/projects`, `/projects/{id}/endpoints`, `/projects/{id}/incidents`, `/projects/{id}/alerts`) accept Spring Data `Pageable` parameters and enforce max-size upper bounds (defaulting to 20 or 50 records) to prevent unbounded memory allocation and buffer pool bloat.
- **No Cascade-Fetch on High Cardinality**: JPA associations use lazy loading (`fetch = FetchType.LAZY`) by default on collection mappings (`@OneToMany`) to prevent accidentally pulling thousands of child records into the persistence context.

### Identified Risks & Recommendations
1. **N+1 Risk in Test Runs**: In `TestExecutionService`, fetching test cases and executing them against their parent suite does not explicitly use `JOIN FETCH` or `@EntityGraph`. While test cases are fetched in a single query by `testSuiteId`, accessing `tc.getEndpoint().getResponseSchema()` within the loop could trigger lazy-loading queries if the endpoint association is not pre-fetched.
   - *Recommendation*: Add an explicit `@EntityGraph(attributePaths = {"endpoint"})` on `TestCaseRepository.findAllByTestSuiteIdAndDeletedAtIsNullOrderByExecutionOrderAsc`.

---

## 3. Transaction Boundaries

### Current Implementation & Strengths
- **Service-Level Boundaries**: All transactional state mutations are annotated with `@Transactional` on Spring service methods (`AuthService`, `ProjectService`, `ApiEndpointService`, `TestExecutionService`, `SecurityScannerService`, `ReliabilityMonitoringService`).
- **Read-Only Optimization**: Read methods are explicitly decorated with `@Transactional(readOnly = true)`. This signals to the Hibernate session to disable dirty checking (reducing CPU overhead) and allows the JDBC driver to route queries to read replicas where available.
- **Open Session in View Disabled**: `spring.jpa.open-in-view: false` is configured across all profiles (`application.yml`). This prevents long-lived database connections being held open throughout the HTTP response serialization phase, eliminating thread pool exhaustion under slow network clients.

### Identified Risks & Recommendations
1. **Network I/O Inside Transaction Boundary**: In `TestExecutionService.triggerTestRun()` and `ReliabilityMonitoringService.executeProbe()`, outbound HTTP calls (`safeHttpClient.execute()`) occur inside methods annotated with `@Transactional`. If an external target stalls for the duration of the timeout (e.g., 5-10 seconds), the database connection from HikariCP is held idle by that worker thread for the full duration.
   - *Recommendation*: Refactor probe execution into a two-phase architecture:
     1. Phase 1: Read endpoint configuration and release database transaction.
     2. Phase 2: Execute outbound network call over `SafeHttpClient` with zero open DB transactions.
     3. Phase 3: Open a short, focused `@Transactional` boundary to persist `TestResult` or `HealthCheckRecord` and update incident state.

---

## 4. HTTP Client Resource Management

### Current Implementation & Strengths
`SafeHttpClient.java` implements enterprise-grade zero-trust network resource hygiene:
- **Connection Teardown**: Connections are guaranteed to close in a `finally` block via `connection.disconnect()`.
- **Byte Stream Quotas**: Response stream consumption is guarded by a hard byte counter (`defaultMaxResponseBytes = 5MB`). If an upstream server attempts an infinite stream or gzip bomb, reading halts immediately, and the buffer is truncated.
- **Defensive Timeouts**: Hard connection timeouts (5,000 ms) and socket read timeouts (10,000 ms) are enforced per request, preventing worker thread leakage.
- **Stream Redaction**: Passwords, authorization tokens, cookies, and internal IP addresses are sanitized before logging or response snapshot serialization.

---

## 5. Thread Safety and Background-Job Concurrency

### Current Implementation & Strengths
- **Bounded Worker Pool**: `HealthCheckScheduler` dispatches polling tasks into a dedicated, bounded `ExecutorService` (`Executors.newFixedThreadPool(threads, "SentinelHealthProbeWorker")`). Threads are marked as daemon threads to avoid blocking JVM shutdown.
- **Next-Check Immediate Deferral**: To prevent duplicate concurrent execution of slow probes, the scheduler updates `nextCheckAt` to `now + interval` in the database immediately upon selecting the task, before dispatching it to the worker thread.
- **Graceful Lifecycle Shutdown**: `@PreDestroy` handles clean termination: invoking `shutdown()`, waiting up to 3 seconds for active tasks to conclude, and falling back to `shutdownNow()`.
- **Concurrency Quotas**:
  - Max concurrent test runs per project: **5** (`MAX_CONCURRENT_RUNS_PER_PROJECT`)
  - Max concurrent test runs per user: **5** (`MAX_CONCURRENT_RUNS_PER_USER`)
  - Max concurrent security scans per project: **1** (`MAX_CONCURRENT_SCANS_PER_PROJECT`)

---

## 6. Rate Limiting and Abuse Prevention

### Current Implementation & Strengths
- **Sliding-Window In-Memory Limiter**: `RateLimiterService` implements a 60-second sliding window using `ConcurrentHashMap<String, ConcurrentLinkedDeque<Instant>>`.
- **Auth Endpoint Protection**: Critical authentication actions (`/auth/login`, `/auth/register`) are limited to **15 attempts per minute per IP address**. Exceeding this returns HTTP 429 (`RATE_LIMIT_EXCEEDED`).
- **Input Upload Quotas**: Multipart OpenAPI uploads are constrained to **5MB**, with an endpoint discovery complexity cap of **500 operations** per specification file.

### Identified Limitations
- In-memory rate limiting is node-local. In a multi-replica deployment behind a load balancer, each pod maintains its own deque, allowing requests to be multiplied across instances.
- *Remediation*: In clustered production deployments, swap `RateLimiterService` with a Redis token bucket (e.g., via Bucket4j or Redis Lua script).

---

## 7. Logging and Error Handling

### Current Implementation & Strengths
- **Automatic Secret Masking**: `MaskingMessageConverter` intercepts Logback events with regular expressions covering JWTs, Bearer tokens, Authorization headers, AWS access keys, RSA/EC private keys, JSON secrets, URL query parameters, and database connection URIs.
- **RFC 7807 Problem Details**: `GlobalExceptionHandler` converts all uncaught runtime exceptions, validation failures, access denials, and domain errors into consistent JSON problem details payloads (`ApiErrorResponse`).
- **No Stack Trace Leakage**: `server.error.include-stacktrace: never` is strictly enforced. Internal database errors and file paths are never serialized to external API consumers.

---

## 8. API Backward Compatibility and Validation

### Current Implementation & Strengths
- **Strict URI Versioning**: All public endpoints are rooted under `/api/v1/`.
- **Bean Validation & RegEx Sanitization**: Incoming DTOs are validated using Jakarta Validation annotations (`@NotBlank`, `@Size`, `@Pattern`, `@Email`). URLs are validated for scheme (`http://` or `https://`) and host resolution.
- **Additive Schema Changes**: Flyway migrations strictly append non-breaking columns with sensible default values (`DEFAULT TRUE`, `DEFAULT 'UNKNOWN'`), preventing schema incompatibility during rolling zero-downtime updates.

---

## 9. Configuration Separation Between Development and Production

### Current Implementation & Strengths
- **12-Factor Environment Externalization**: All operational parameters are externalized through environment variables with sensible defaults for local development.
- **Production Hardening (`application-prod.yml`)**:
  - `spring.flyway.clean-disabled: true`: Accidental database dropping is physically disabled at the Flyway engine level.
  - `spring.datasource.url`: Enforces SSL (`sslmode=require`).
  - `api-sentinel.security.allow-local-targets: false`: Zero-trust outbound network scanning cannot be toggled to permit local or private IPs in production.
  - `api-sentinel.security.jwt.secret`: Has no fallback default in production, causing Spring Boot startup to fail fast if `${JWT_SECRET}` is missing.
  - Actuator metrics are restricted behind `ROLE_ADMIN` authentication.
