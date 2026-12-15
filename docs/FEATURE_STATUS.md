# API Sentinel — Feature Implementation & Roadmap Status

This document provides a transparent, candid inventory of all functional capabilities in **API Sentinel**, distinguishing between fully implemented features, partially implemented features, and genuine future roadmap enhancements.

---

## 1. Fully Implemented Features (Verified in Code & Tests)

### Authentication, RBAC & Multi-Tenancy
- [x] **User Registration & Login**: Validated DTOs, BCrypt password hashing (cost factor 12), and case-insensitive unique email handling.
- [x] **Stateless JWT Engine**: 15-minute access tokens signed with HMAC-SHA256 via `JJWT`.
- [x] **Secure Refresh Token Rotation**: Refresh tokens stored as SHA-256 hashes in PostgreSQL; one-time-use rotation with automatic session termination upon replay / token reuse detection.
- [x] **Role-Based Access Control (RBAC)**: System roles (`ROLE_USER`, `ROLE_ADMIN`) and granular project roles (`OWNER`, `EDITOR`, `VIEWER`).
- [x] **BOLA / IDOR Protection**: Strict multi-tenant project boundary validation on every database read and mutation via `ProjectSecurityService`.

### API Registry & OpenAPI 3.0 / 3.1 Ingestion
- [x] **Endpoint Registry**: Full CRUD operations for REST endpoints with URL, method, headers, query parameters, request schema, and response schema.
- [x] **OpenAPI Specification Parsing**: Fast ingestion supporting OpenAPI 3.0.x and 3.1.x via Swagger Parser.
- [x] **Pre-Import Preview**: Structural preview table displaying discovered paths, HTTP methods, and parameter schemas before persisting.
- [x] **Ingestion Quotas & Safety**: Hard 5MB upload size limit and a 500-endpoint parser complexity cap; safe parsing with zero outbound requests executed during ingestion.

### Zero-Trust SSRF Defense Engine
- [x] **Pre-Connection DNS Validation**: Resolves all target host IPs using `InetAddress.getAllByName(host)` before initiating TCP handshakes.
- [x] **$O(1)$ Bitmask CIDR Filter**: Fast bitwise validation blocking IPv4/IPv6 loopback (`127.0.0.0/8`, `::1`), RFC 1918 private subnets (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), unique local IPv6 (`fc00::/7`), link-local / cloud metadata (`169.254.0.0/16`, `fe80::/10`), and Google metadata (`metadata.google.internal`).
- [x] **Per-Hop Redirect Re-Validation**: Intercepts HTTP redirect `Location` headers, re-running the full SSRF validation pipeline on every redirect hop (up to 3 hops).
- [x] **Byte Stream Quotas & Timeouts**: 5s connect timeout, 10s read timeout, and hard 5MB response body cutoff preventing memory exhaustion.
- [x] **Production Lockdown**: Hardcoded `allow-local-targets: false` in `application-prod.yml`.

### Automated Testing & Assertion Engine
- [x] **Chained Test Execution**: Sequential test case execution (`execution_order`) within test suites.
- [x] **8 Core Assertion Types**:
  1. `STATUS_CODE_EQUALS`
  2. `RESPONSE_TIME_BELOW`
  3. `HEADER_EXISTS`
  4. `CONTENT_TYPE_MATCHES`
  5. `JSON_FIELD_EXISTS`
  6. `JSON_FIELD_EQUALS`
  7. `OPENAPI_SCHEMA_MATCH`
  8. Connection failure & timeout checks
- [x] **Execution Persistence**: Complete run history with step latencies, HTTP status codes, serialized assertion results, and overall pass/fail status.
- [x] **Concurrency Quotas**: Max 5 concurrent runs per project and 5 per user (`MAX_CONCURRENT_RUNS = 5`).

### Safe Security Scanner
- [x] **7 Read-Only Security Checks**:
  1. `SecurityHeadersCheck` (`Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Server` banner leak)
  2. `InsecureTransportCheck` (Cleartext `http://` transport scheme detection)
  3. `UnauthenticatedAccessCheck` (Publicly exposed endpoints expected to require authentication)
  4. `AuthenticationConsistencyCheck` (Detection of 500 internal errors on malformed bearer tokens)
  5. `OpenApiSecurityRequirementCheck` (Mutating operations documented without security requirements)
  6. `SensitiveDataExposureCheck` (Stack traces, database error signatures, private keys)
  7. `AuthorizationConsistencyCheck` (Broken Function Level Auth verification using low-privilege test account)
- [x] **Evidence Sanitization**: Automatic redaction of JWTs, AWS keys, RSA private keys, passwords, and file paths.

### Reliability Monitoring & Incident Management
- [x] **Scheduled Health Probes**: Bounded worker thread pool (`Executors.newFixedThreadPool`) polling due health checks.
- [x] **SLA & Latency Calculation**: Accurate mathematical windowing for $p50$, $p90$, $p95$, $p99$, and average latency; minimum data requirement (`MIN_CHECKS_FOR_UPTIME = 3`) preventing false uptime claims.
- [x] **Incident Finite State Machine**: Threshold crossing (`failure_threshold = 3`), deduplication during ongoing outages, and auto-resolution after consecutive successes (`recovery_threshold = 2`).
- [x] **In-App Alert Center**: Notification feed with unread counts and read-state acknowledgment.

### Observability & Infrastructure
- [x] **Flyway Versioned Migrations**: 6 schema migrations with checksum validation on startup.
- [x] **Log Redaction**: Custom Logback `MaskingMessageConverter` redacting credentials in logs.
- [x] **Docker Multi-Stage Builds**: Hardened Alpine containers running as non-root user `sentinel:10001` with `dumb-init`.

---

## 2. Partially Implemented Features (Operational Caveats)

1. **In-Memory Rate Limiting**:
   - *Status*: Fully implemented using sliding-window `ConcurrentLinkedDeque` in `RateLimiterService`.
   - *Limitation*: State is node-local in JVM memory. In a multi-replica deployment, rate limits are not shared across pods without Redis.
2. **Alert Notification Delivery**:
   - *Status*: `AlertNotificationService` persists all alerts to the `alert_notifications` database table and delivers them to the frontend In-App Alert Center.
   - *Limitation*: Outbound delivery (SMTP email, Slack webhooks, PagerDuty) uses a development logging adapter rather than live external webhook dispatchers.
3. **Sequential Test Case Execution**:
   - *Status*: Test cases within a suite execute sequentially based on `execution_order`.
   - *Limitation*: Independent test cases cannot yet execute concurrently across a directed acyclic graph (DAG) topological pipeline.

---

## 3. Explicitly Non-Implemented / Out of Scope (Honest Disclaimers)

To preserve engineering integrity and avoid false marketing claims:
- **No Third-Party Security Certification**: API Sentinel is built following OWASP API Security best practices, but has NOT undergone third-party SOC 2, ISO 27001, or FedRAMP audits.
- **No Production Traffic Claim**: Benchmark numbers cited in documentation are derived from local test fixtures (`SafeFixtureLoadBenchmarkTest`), not live enterprise production workloads.
- **Non-Destructive Scanner Only**: The security engine is intentionally read-only. It does not perform active SQL injection, blind fuzzing, or denial-of-service stress tests.

---

## 4. Prioritized List of Genuine Future Improvements

| Priority | Feature / Enhancement | Rationale & Impact |
|---|---|---|
| **P1** | **Distributed Rate Limiting via Redis** | Replace in-memory sliding window with Redis token bucket for multi-replica horizontal clustering. |
| **P2** | **TimescaleDB / ClickHouse for Telemetry Storage** | Offload high-volume `health_check_records` and `test_results` to an append-only time-series database with automatic TTL pruning. |
| **P3** | **Decoupled Asynchronous Worker Queue** | Decouple test suite execution and security scanning from the HTTP request thread into RabbitMQ / SQS background workers. |
| **P4** | **Outbound Webhooks & Slack Alerting** | Deliver incident alerts directly to Slack channels and external webhook endpoints (with SSRF protection). |
| **P5** | **Parallel Topological Sort DAG Test Runner** | Parse test variable dependencies to execute non-dependent test cases in parallel, reducing suite runtime. |
