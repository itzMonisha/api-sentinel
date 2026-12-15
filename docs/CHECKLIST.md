# API Sentinel — Implementation Master Checklist

This checklist tracks the end-to-end development of API Sentinel across incremental, testable phases. In accordance with production engineering standards, every phase must satisfy the **Definition of Done** before advancing to the next.

---

## Phase 00: Planning, Architecture & Repository Inspection (CURRENT PHASE)
- [x] Inspect workspace and check system dependencies (Java, Maven, Node, Docker, Git).
- [x] Create Product Requirements Document (`docs/REQUIREMENTS.md`).
- [x] Create Technical Architecture & Engineering Guide (`docs/ARCHITECTURE.md`).
- [x] Create Database Design & Schema Specification (`docs/DATABASE_DESIGN.md`).
- [x] Create REST API Contract Specification (`docs/API_CONTRACT.md`).
- [x] Create Master Implementation Checklist (`docs/CHECKLIST.md`).
- [x] Create Project README (`README.md`).
- [ ] User review and approval of Phase 00 deliverables.

---

## Phase 01: Project Scaffolding & Infrastructure (COMPLETED)
- [x] Initialize Spring Boot 3.x project with Maven wrapper (`mvnw`).
- [x] Configure `pom.xml` with compatible stable dependencies:
  - Spring Boot Starter Web, Spring Boot Starter Security, Spring Boot Starter Validation
  - Spring Boot Starter Data JPA, PostgreSQL Driver, Flyway Core, Flyway PostgreSQL
  - JJWT (JSON Web Token 0.12.x)
  - Swagger Parser / OpenAPI v3 Parser (`swagger-parser:2.1.22+`)
  - Springdoc OpenAPI (Swagger UI for backend documentation)
  - Testcontainers (PostgreSQL), JUnit 5, Mockito
- [x] Configure `application.yml`, `application-local.yml`, and `application-test.yml` with externalized environment variables.
- [x] Set up `docker-compose.yml` for PostgreSQL 16 with health check and volume persistence.
- [x] Set up global exception handling with RFC 7807 Problem Details (`@RestControllerAdvice`).
- [x] Implement health probe endpoint `GET /api/v1/health` and restricted Actuator endpoints.
- [x] Implement React 18 + TypeScript + Vite frontend with dark-mode Shell and 7 navigable pages.
- [x] Verify clean compilation and 100% test pass rate (`./mvnw clean test`).

---

## Phase 02: Secure Authentication, Authorization & RBAC (COMPLETED)
- [x] Implement Flyway migration `V2__init_users_and_auth.sql` (Users and Refresh Tokens with UTC timestamps).
- [x] Implement `User` entity, `Role` enum (`ROLE_USER`, `ROLE_ADMIN`), and `UserRepository` with lowercased email uniqueness.
- [x] Implement `RefreshToken` entity and `RefreshTokenRepository` with SHA-256 hashed storage.
- [x] Configure `SecurityConfig` with stateless session management, BCrypt password encoder (cost 12), and public vs protected route rules.
- [x] Implement `JwtTokenProvider` (HMAC-SHA256 signature, 15m expiration, configurable secrets, claim validation).
- [x] Implement `JwtAuthenticationFilter` and `UserPrincipal` for context injection.
- [x] Implement `AuthController` and `AuthService`:
  - `POST /api/v1/auth/register` (DTO validation, password complexity, duplicate email detection).
  - `POST /api/v1/auth/login` (Authentication, disabled account check, issue access + refresh tokens).
  - `POST /api/v1/auth/refresh` (Token rotation, automatic replay/theft detection revoking all sessions).
  - `GET /api/v1/auth/me` (Context-derived user profile, anti-IDOR, no security fields exposed).
  - `POST /api/v1/auth/logout` (Revokes active refresh token).
- [x] Implement `RateLimiterService` (In-memory sliding-window IP limiter returning HTTP 429).
- [x] Document Browser Token Strategy (In-memory access token + HttpOnly SameSite=Strict cookie) and CSRF implications.
- [x] Write comprehensive unit & integration tests (`AuthControllerTest`) verifying all auth flows, invalid credentials, disabled accounts, expired tokens, replay attacks, and cross-user isolation (19/19 tests passing).

---

## Phase 03: Projects, API Endpoints & OpenAPI Ingestion (COMPLETED)
- [x] Implement Flyway migration `V3__init_projects_and_endpoints.sql` (`projects`, `project_members`, `api_endpoints`).
- [x] Implement `Project`, `ProjectMember`, `ProjectRole` (`OWNER`, `EDITOR`, `VIEWER`), and `ApiEndpoint` entities and repositories.
- [x] Implement project ownership checks and BOLA protection (`ProjectSecurityService`) on every resource operation.
- [x] Implement `ProjectService` and `ProjectController` with slug generation, pagination, and search filtering.
- [x] Implement `ApiEndpointService` and `ApiEndpointController`:
  - Endpoint registration with name, URL, HTTP method, description, auth config.
  - Secret masking for auth credentials (tokens never persisted in plaintext).
  - Validation of URLs and standard uppercase HTTP methods.
  - Pagination, search, and HTTP method filtering.
  - Endpoint details and test execution history drawer.
- [x] Implement `OpenApiParserService` and `OpenApiController`:
  - 5MB file size limit and parser complexity cap (max 500 endpoints).
  - Empty specification and malformed syntax rejection with actionable errors.
  - Path, method, parameter, requestBody, and response schema discovery.
  - Preview endpoint before importing (`/api/v1/projects/{projectId}/openapi/preview`).
  - Selective import and duplicate prevention (`overwriteExisting` flag).
  - Safe parsing without executing outbound operations.
- [x] Implement React frontend interfaces:
  - `ProjectsPage.tsx`: Full CRUD modals, search, stats, role badges, and responsive dark-mode cards.
  - `EndpointsPage.tsx`: Method badge filters, endpoint catalog, manual registration modal, schema inspection drawer, and dual-mode OpenAPI upload/paste workflow with preview table.
  - `App.tsx`: Seamless workspace navigation and active project state synchronization.
- [x] Write comprehensive unit & integration tests (`ProjectAndEndpointIntegrationTest`) verifying cross-user access prevention, invalid URLs/methods, malformed/oversized files, duplicate imports, and empty specs (37/37 tests passing).

---

## Phase 04: Zero-Trust Network Defense & SSRF Protection Engine (COMPLETED)
- [x] Implement `CidrBlocklist` with bitwise IPv4/IPv6 mask matching algorithms.
- [x] Implement DNS resolution validator (`TargetValidator`) (checks all returned IPs before TCP handshake).
- [x] Implement `SafeHttpClient` with zero-trust network boundary and SSRF protection.
- [x] Enforce request/response quotas (5s connect timeout, 10s read timeout, 5MB response size limit, 2MB request body cap).
- [x] Enforce redirect inspection (disabled by default, re-validated per redirect hop up to 3 hops).
- [x] Implement development mode toggle (`api-sentinel.security.allow-local-targets=true/false`).
- [x] Write comprehensive unit tests for CIDR matching (loopback, private, link-local, cloud metadata, public IPs).
- [x] Write integration tests simulating network defense, redirect traps, and offline failures.

---

## Phase 06: Test Suites, Assertions & Execution Engine (COMPLETED)
- [x] Implement Flyway migration `V4__init_test_engine.sql` (`test_suites`, `test_cases`, `test_runs`, `test_results`).
- [x] Implement `TestSuite`, `TestCase`, `TestRun`, and `TestResult` entities and JPA repositories.
- [x] Implement Assertion Engine supporting 8 core validation checks:
  - `STATUS_CODE_EQUALS` (HTTP status equals expected status)
  - `RESPONSE_TIME_BELOW` (Response time below configured threshold)
  - `HEADER_EXISTS` (Required response header presence)
  - `CONTENT_TYPE_MATCHES` (Content-Type header matches expectation)
  - `JSON_FIELD_EXISTS` (JSON response contains expected field / path)
  - `JSON_FIELD_EQUALS` (JSON field equals expected value)
  - `OPENAPI_SCHEMA_MATCH` (Response conforms to OpenAPI response schema)
  - Error and failure checks (Connection failure, timeout, unexpected server errors)
- [x] Implement `TestSuiteController`, `TestCaseController`, and `TestRunController`:
  - `POST /api/v1/test-suites`
  - CRUD endpoints for test suites and cases (`/api/v1/test-suites/{id}`, `/api/v1/test-cases/{id}`, etc.)
  - `POST /api/v1/test-suites/{id}/runs`
  - `GET /api/v1/test-runs/{id}`
  - `GET /api/v1/test-runs/{id}/results`
  - `GET /api/v1/endpoints/{id}/test-runs`
- [x] Enforce project and user concurrency quotas (`MAX_CONCURRENT_RUNS = 5`).
- [x] Redact sensitive authorization headers, cookies, and secrets.
- [x] Build comprehensive end-to-end integration test (`TestExecutionIntegrationTest`) with real local HTTP server returning 200, 404, delayed latency, and invalid JSON, demonstrating real persisted results and failure detection.

---

## Phase 07: Safe Security Analysis Engine (COMPLETED)
- [x] Implement Flyway migration `V5__init_security_scanner.sql` (`security_scans` and `security_findings`).
- [x] Implement `SecurityScan` and `SecurityFinding` entities and JPA repositories.
- [x] Implement modular `ScannerCheck` engine with 7 read-only checks:
  1. `SecurityHeadersCheck` (`Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Server`/`X-Powered-By` banner leakage)
  2. `InsecureTransportCheck` (Detects cleartext `http://` transport schemes)
  3. `UnauthenticatedAccessCheck` (Publicly accessible endpoints expected to require auth)
  4. `AuthenticationConsistencyCheck` (Auth configuration inconsistencies and 500 error leak on malformed token probe)
  5. `OpenApiSecurityRequirementCheck` (OpenAPI mutating operations documented without security requirements)
  6. `SensitiveDataExposureCheck` (Conservative heuristics for stack traces, SQL syntax errors, database leakages, and private keys)
  7. `AuthorizationConsistencyCheck` (Broken Function Level Auth verification using owner-supplied low-privilege test account fixture)
- [x] Implement `Sanitizer` utility: automatic redaction of JWTs, AWS credentials, RSA/EC private keys, emails, passwords, and file paths.
- [x] Enforce safety controls:
  - Read-only probes (GET, HEAD, OPTIONS); never execute exploit payloads, brute force, or DoS.
  - Zero-Trust network validation and allowlist enforcement via `SafeHttpClient` and `TargetValidator`.
  - Distinguish `CONFIRMED` observations from `POTENTIAL_RISK`.
- [x] Implement REST endpoints (`SecurityScanController`):
  - `POST /api/v1/scans` and `POST /api/v1/projects/{projectId}/scans`
  - `GET /api/v1/scans/{id}`
  - `GET /api/v1/scans/{id}/findings`
  - `GET /api/v1/projects/{projectId}/scans`
  - `GET /api/v1/endpoints/{id}/security-findings`
- [x] Unit and Integration Tests:
  - `ScannerRulesTest`: 11 unit tests covering positive findings and false-positive resistance across all 7 checks.
  - `SecurityScannerIntegrationTest`: End-to-end integration test with controlled local vulnerable `HttpServer` fixture verifying real database persistence, evidence redaction, and multi-tenant security boundaries.
- [x] Frontend UI: Full-featured `SecurityScansPage.tsx` with scan launch modal (with optional test account fixture), KPI summary cards, scan history list, and granular findings cards with redacted evidence and remediation guidance.

---

## Phase 08: API Reliability Monitoring, Incidents & Alerting (COMPLETED)
- [x] Implement Flyway migration `V6__init_reliability_monitoring.sql` (`health_checks`, `health_check_records`, `incidents`, `alert_notifications`).
- [x] Implement `HealthCheck`, `HealthCheckRecord`, `Incident`, and `AlertNotification` entities and JPA repositories.
- [x] Implement scheduled health probe runner (`HealthCheckScheduler`) with bounded concurrency worker pool (`Executors.newFixedThreadPool`) and graceful shutdown.
- [x] Implement zero-trust network safety enforcement: all health probes pass outbound URL security policies (`SafeHttpClient`, `TargetValidator`, `CidrBlocklist`), per-user timeouts, and request budgets.
- [x] Implement metric windows & formulas: latency measurements ($p50$, $p95$, $p99$, average), success and failure counts, failure-rate calculation, and insufficient data detection (requires >= 3 persisted records before claiming uptime SLA).
- [x] Implement incident engine with threshold crossing:
  - Incident creation when consecutive failure threshold is crossed.
  - Incident deduplication to prevent duplicate alerts during ongoing outages.
  - Automatic recovery and resolution tracking when consecutive success threshold is reached.
  - Manual operator acknowledge and resolve workflows with root cause logging.
- [x] Implement In-App Alert Center and alert delivery interface (`AlertNotificationService`, `DefaultAlertNotificationService`) with safe development dispatching and optional email hook.
- [x] Implement REST controller endpoints (`ReliabilityMonitoringController`):
  - `POST /api/v1/projects/{projectId}/health-checks`
  - `GET /api/v1/projects/{projectId}/health-checks`
  - `GET /api/v1/health-checks/{id}`
  - `PUT /api/v1/health-checks/{id}`
  - `DELETE /api/v1/health-checks/{id}`
  - `POST /api/v1/health-checks/{id}/trigger`
  - `GET /api/v1/health-checks/{id}/records`
  - `GET /api/v1/projects/{projectId}/incidents`
  - `GET /api/v1/incidents/{id}`
  - `POST /api/v1/incidents/{id}/acknowledge`
  - `POST /api/v1/incidents/{id}/resolve`
  - `GET /api/v1/projects/{projectId}/alerts`
  - `POST /api/v1/alerts/{id}/read`
  - `GET /api/v1/projects/{projectId}/dashboard/summary`
- [x] Comprehensive unit and integration tests:
  - `ReliabilityMonitoringUnitTest`: 6 tests verifying metric math, zero denominators, insufficient data detection, threshold crossing, deduplication, and recovery.
  - `ReliabilityMonitoringIntegrationTest`: 4 integration tests verifying dynamic failing local test endpoints creating incidents, deduplication, auto-recovery on healthy probe, manual acknowledge/resolve, bounded scheduler execution, and cross-project authorization.
- [x] Frontend UI: Full-featured `IncidentsPage.tsx` with KPI overview cards, status/severity filters, incident state actions, health check scheduler configuration modal, probe trigger with immediate feedback, execution history drawer, and in-app alert center feed.

---

## Phase 09: Production Deployment & Cloud Readiness (COMPLETED)
- [x] **Production Backend Configuration & Hardening**:
  - `application-prod.yml` with Hikari connection pool tuning, Flyway clean protection, and mandatory `${JWT_SECRET}`.
  - `DatabaseUrlEnvironmentPostProcessor.java`: 12-factor cloud PostgreSQL URI parsing (`postgres://` to `jdbc:postgresql://` with SSL enforcement).
  - Graceful shutdown timeout (30s) and response stream compression.
  - `backend/Dockerfile`: Multi-stage Alpine container, non-root user `sentinel:10001`, `dumb-init` signal handling, and built-in HEALTHCHECK.
- [x] **Optimized Frontend Production Build & Hosting**:
  - Vite production bundle optimization (346 kB bundle size, sub-3s build).
  - Dynamic API base URL resolution via `import.meta.env.VITE_API_URL` or relative fallback.
  - `frontend/nginx.conf`: SPA routing (`try_files`), security headers (HSTS, CSP, X-Frame-Options: DENY, X-Content-Type-Options: nosniff, Referrer-Policy), immutable asset caching, and `/healthz` probe.
  - `frontend/Dockerfile`: Multi-stage Alpine build with `npm ci && npm run build` and `nginx:alpine-slim` runtime.
- [x] **Controlled Flyway Migrations on Startup**:
  - `FlywayStartupValidator.java`: ApplicationReadyEvent listener validating migration checksums, pending scripts, and schema baseline.
  - Expand/Contract zero-downtime migration documentation in `docs/DEPLOYMENT.md`.
- [x] **CORS & Ingress Security**:
  - `CorsConfig.java`: Strict origin matching supporting patterns and explicit production origins.
  - Reverse proxy templates for Caddy (`infra/caddy/Caddyfile`) and Nginx (`infra/nginx/nginx-ssl.conf.template`) with TLS 1.2/1.3 and HSTS.
- [x] **Restricted Actuator Endpoints**:
  - `/actuator/health` and `/actuator/info` exposed for orchestration probes.
  - Administrative endpoints (`/actuator/metrics`, etc.) strictly locked behind `ROLE_ADMIN` authentication.
- [x] **Secret Leakage Prevention & Production Log Masking**:
  - `.gitignore` audit ensuring `.env*`, keys, certificates, and secrets are uncommitted.
  - `MaskingMessageConverter.java`: Logback converter automatically masking JWTs, passwords, Bearer tokens, query credentials, database connection URIs, AWS keys, and private keys.
  - Verified no secrets in frontend bundle or repository.
- [x] **Zero-Trust Outbound Scanning Security Policy**:
  - `ProductionOutboundSecurityPolicyTest`: 23 tests verifying loopback, RFC 1918 private subnets, link-local, and AWS/GCP/Azure cloud metadata are strictly blocked in production (`allow-local-targets=false`).
- [x] **CI/CD Automation**:
  - `.github/workflows/ci.yml`: GitHub Actions workflow validating backend tests with PostgreSQL service container, frontend tests, and Docker builds on pull requests.
- [x] **Operational Runbooks & Comprehensive Documentation**:
  - `docs/DEPLOYMENT.md`: Hosting guides for Render, Railway, Fly.io, AWS ECS+RDS, and VPS Docker Compose.
  - Backup & Disaster Recovery runbook (Continuous WAL archiving, automated snapshots, PITR, `pg_dump` automation, RTO/RPO SLA targets).
  - Rolling update and emergency rollback procedures.
- [x] **End-to-End Deployment Verification**:
  - `DeploymentVerificationTest`: 10/10 automated tests passing across startup, migrations, health probes, actuator restrictions, HTTPS auth, invalid auth rejection, CRUD, test execution, security scans, incident lifecycle, and secret redaction.

---

## Phase 10: Portfolio and Interview Readiness (COMPLETED)
- [x] **Professional Documentation & Showcase**:
  - `README.md`: Updated with verified CI badge (`itzMonisha/api-sentinel`), executive summary, feature matrix, architecture diagrams, technology stack, local & docker setup, verified benchmark figures, UI layout wireframe, and engineering links.
  - `docs/API_CONTRACT.md`: Complete documented REST API with representative request and response JSON examples across all endpoints, plus RFC 7807 problem details error envelopes.
  - `docs/ARCHITECTURE.md`: Architecture diagrams, modular monolith philosophy, zero-trust SSRF sequence flows, thread pool sizing formulas.
  - `docs/DATABASE_DESIGN.md`: Updated Mermaid ER diagram matching Flyway migrations V1-V6 with detailed index catalog.
  - `docs/SECURITY_THREAT_MODEL.md`: STRIDE analysis, OWASP API Top 10 mitigation mapping, and candid security limitations.
  - `docs/TESTING_GUIDE.md`: Comprehensive testing guide with copy-pasteable commands for all 161 backend tests, frontend tests, and load benchmarks.
  - `docs/DEPLOYMENT.md`: Environment variable reference matrix and profile separation.
  - `docs/DEMO_SCRIPT.md`: Timed 5-to-7 minute end-to-end presentation walkthrough script.
  - `docs/TROUBLESHOOTING.md`: Diagnostic runbook for port conflicts, Flyway migrations, SSRF blocklists, and CORS.
  - `docs/FEATURE_STATUS.md`: Honest breakdown of implemented, partially implemented, and genuinely planned features.
  - `docs/ENGINEERING_REVIEW.md`: Detailed engineering review across 9 critical dimensions (indexing, N+1 risks, transactions, HTTP client resources, concurrency, rate limiting, logging/error handling, backward compatibility, and config separation).
  - `docs/INTERVIEW_GUIDE.md`: Deep-dive technical explanations for the 8 core engineering decisions, trade-offs, and prioritized future improvements.
- [x] **Safe Local Fixture Load Benchmark**:
  - Implemented `SafeFixtureLoadBenchmarkTest.java` running 300 requests across 10 concurrent worker threads against an in-memory HTTP server fixture.
  - Verified measured results: **6,382.98 RPS throughput**, **1.09 ms average latency**, **p95 = 2 ms**, **p99 = 4 ms**, **100% success rate (300/300 passed)**. Zero fabricated performance numbers.
- [x] **Verified CI & Build Status**:
  - 161/161 automated backend tests passing (`.\mvnw.cmd test -Dspring.profiles.active=test`).
  - Frontend TypeScript check and production bundle build cleanly in sub-3s (`npm run build`).
  - Frontend Vitest suites passing (`npm test`).

