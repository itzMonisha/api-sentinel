# API Sentinel — Technical Interview & Key Engineering Decisions Guide

This guide provides technical explanations of the 8 foundational architectural decisions and mechanisms in **API Sentinel**. It is designed for software engineering interviews, architectural reviews, and deep-dive technical evaluations.

---

## 1. Why a Modular Monolith Was Chosen Over Microservices

### The Interview Answer
In distributed systems design, prematurely adopting microservices for greenfield systems or cohesive domains is a classic anti-pattern that creates artificial complexity without tangible benefits.

API Sentinel was intentionally architected as a **Modular Monolith**:
1. **Elimination of Distributed State & Two-Phase Commits**: A single relational database (PostgreSQL) allows ACID guarantees across related entities (e.g., executing a health probe, persisting its record, updating consecutive failure counters, and transitioning incident state in a clean transaction boundary).
2. **Zero Network Serialization Overhead**: In a microservice architecture, communication between the Auth service, Project registry, and Test engine would require REST or gRPC over HTTP/2, adding serialization latency, network transit time, connection pooling overhead, and partial failure modes. In API Sentinel, modules interact via in-memory Java interfaces and domain events with zero overhead.
3. **Operational Simplicity**: A single deployable JAR running on a single container reduces operational cognitive load, eliminates complex service meshes (e.g., Istio/Linkerd), and enables zero-dependency local developer onboarding via `./mvnw spring-boot:run`.
4. **Clean Decoupling for Future Extraction**: Module boundaries (`auth`, `project`, `testing`, `scanner`, `monitoring`) are strictly enforced with unidirectional dependencies. If high-throughput health probing or CPU-bound security scanning requires independent horizontal scaling in the future, that module can be carved into an asynchronous worker process or microservice without refactoring the domain logic.

---

## 2. How JWT Authentication and Resource Ownership (Anti-BOLA) Work

### The Interview Answer
API Sentinel enforces a defense-in-depth security model combining stateless authentication with multi-tenant access control:

```
[Incoming Request]
        │
        ▼ (Extract Bearer Header)
[JwtAuthenticationFilter] ──(Invalid Signature/Expired)──► [HTTP 401 Unauthorized]
        │ (Valid)
        ▼
[Populate SecurityContext (UserPrincipal)]
        │
        ▼
[ProjectSecurityService]
        │ ── Query: project_members (project_id, user_id)
        │
        ├── User is NOT Member? ───────────────► [HTTP 403 Forbidden]
        ├── Role < Required Role (e.g. VIEWER)? ─► [HTTP 403 Forbidden]
        │
        ▼ (Authorized)
[Execute Domain Operation]
```

1. **Stateless JWT + Refresh Token Rotation**:
   - Access tokens are signed using HMAC-SHA256 (`JJWT`) and carry an expiration of 15 minutes (`sub`, `roles`, `userId`).
   - Refresh tokens are long-lived (7 days) and stored in PostgreSQL as **SHA-256 hashes** (`token_hash`), never in plaintext.
   - **Automatic Replay / Theft Detection**: When a refresh token is presented, the server validates its hash and issues a brand-new access token and refresh token while marking the old token revoked. If a client attempts to present an already-revoked refresh token, API Sentinel flags a security anomaly and immediately revokes **all** active sessions for that user account.
2. **Resource Ownership & Broken Object-Level Authorization (BOLA/IDOR)**:
   - Possession of a valid JWT only verifies *who* the user is, not *what* they own.
   - Every protected operation delegates to `ProjectSecurityService.getAuthorizedProject(projectId, principal, requiredRole)`.
   - The system checks the `project_members` association table. If the authenticated user is not an active member of that project, or if their project role (`VIEWER`, `EDITOR`, `OWNER`) does not meet the method requirement, an `AccessDeniedException` (HTTP 403 Forbidden) is thrown immediately.
   - Child resources (`ApiEndpoint`, `TestSuite`, `TestCase`, `HealthCheck`, `SecurityScan`) are always verified against the project boundary before any read or mutation occurs.

---

## 3. How the Test Engine Prevents SSRF (Server-Side Request Forgery)

### The Interview Answer
Because API Sentinel is designed to test external APIs by making outbound HTTP requests, it is inherently vulnerable to SSRF attacks if malicious users submit URLs pointing to internal infrastructure (e.g., `http://169.254.169.254/latest/meta-data/` on AWS or `http://localhost:5432` on the database).

Standard URL checks (`if (url.getHost().equals("localhost"))`) are trivially bypassed via DNS Rebinding, IPv6 shorthand, decimal/hex IP encoding, or HTTP redirects. API Sentinel implements a multi-layer **Zero-Trust Network Defense Engine**:

```
Target URL ──► [Scheme Validation] (Only HTTP / HTTPS permitted)
                     │
                     ▼
             [Pre-DNS Resolution] (InetAddress.getAllByName(host))
                     │
                     ▼
             [O(1) Bitwise CIDR Filter] ──► Checks against:
                     │                       • 127.0.0.0/8 & ::1 (Loopback)
                     │                       • 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16 (RFC 1918)
                     │                       • 169.254.0.0/16 & fe80::/10 (Cloud Metadata / Link-Local)
                     │                       • fc00::/7 (Unique Local IPv6)
                     │                       • metadata.google.internal (Cloud DNS)
                     │
                     ▼ (All returned IPs valid)
             [Safe HTTP Connection]
                     │
                     ▼
             [Redirect Interceptor] (Disabled by default; re-validates each hop up to 3 hops)
                     │
                     ▼
             [Hard Stream Quota] (Truncated at 5MB to prevent gzip / heap exhaustion)
```

1. **DNS Resolution Before Connection**:
   - The hostname is resolved using `InetAddress.getAllByName(host)` to inspect all candidate IP addresses. If **any** returned IP matches a restricted range, the request is rejected with `SSRF_TARGET_BLOCKED`.
2. **$O(1)$ Bitmask CIDR Evaluator**:
   - `CidrBlocklist` converts IPv4 and IPv6 addresses into `BigInteger` byte representations and evaluates subnets using bitwise AND masks (`(ip & mask) == network`).
3. **Per-Hop Redirect Re-Validation**:
   - Following redirects is disabled by default. When enabled, each `Location` header is intercepted and must pass through the full validation pipeline again. If a public URL redirects to an internal IP, it is blocked immediately.
4. **Environment Hardening**:
   - In production (`application-prod.yml`), `allow-local-targets` is hardcoded to `false` and cannot be enabled via API inputs.

---

## 4. How API Test Cases and Results Are Persisted

### The Interview Answer
The automated test engine uses a normalized relational model designed for durability and auditability:

```mermaid
erDiagram
    TestSuite ||--o{ TestCase : "contains (ordered)"
    TestSuite ||--o{ TestRun : "executes"
    TestRun ||--o{ TestResult : "generates"
    TestCase ||--o{ TestResult : "source"
    ApiEndpoint ||--o{ TestCase : "targets"
```

1. **Test Suites & Cases**:
   - `test_suites` represents the logical grouping of related tests within a project.
   - `test_cases` stores individual execution steps with HTTP method, target path, headers, query parameters, and request body.
   - `assertions` are stored as serialized JSON arrays containing assertion type, target path, and expected value.
   - Cases maintain an `execution_order` integer for sequential chain execution.
2. **Test Runs & Execution Lifecycle**:
   - Triggering a suite creates a `TestRun` entity initially in state `QUEUED`, transitioning immediately to `RUNNING` with `started_at = Instant.now()`.
   - As each `TestCase` executes via `SafeHttpClient`, its HTTP response is evaluated against the `AssertionEngine` (checking status codes, latency thresholds, headers, JSONPath fields, and OpenAPI schemas).
   - A `TestResult` record is persisted containing the HTTP status code, response time in milliseconds, serialized assertion results, and error message if failed.
   - Upon completion, the `TestRun` records `finished_at`, `duration_ms`, `total_tests`, `passed_tests`, `failed_tests`, and sets its final status (`PASSED` or `FAILED`).

---

## 5. How Health Metrics and Incidents Are Calculated

### The Interview Answer
API Sentinel's reliability monitoring module is engineered around mathematical rigor and strict avoidance of fabricated data.

### Uptime Percentage & SLA Calculation
- **Minimum Data Requirement**: To prevent misleading 100% or 0% uptime claims on new endpoints, API Sentinel enforces a strict minimum threshold (`MIN_CHECKS_FOR_UPTIME = 3`). If fewer than 3 records exist, `hasSufficientData = false` and uptime is reported as `null` (`Insufficient Data`).
- **Formula**:
  $$\text{Uptime \%} = \text{round}\left(\frac{\text{Successful Checks}}{\text{Total Checks}} \times 100, 2\right)$$
- **Zero Denominator Protection**: If total checks are 0, failure rate defaults to `0.0` and uptime is `null`.

### Latency Percentiles ($p50$, $p90$, $p95$, $p99$)
- Recent latency samples from `health_check_records` (up to 100 records) are extracted and sorted in ascending order.
- Percentiles are computed using the standard **Nearest Rank** algorithm:
  $$\text{Index}_P = \min\left(\lfloor n \times P \rfloor, n - 1\right)$$
  - $p50$ (Median): index $\lfloor n \times 0.50 \rfloor$
  - $p90$: index $\lfloor n \times 0.90 \rfloor$
  - $p95$: index $\lfloor n \times 0.95 \rfloor$
  - $p99$: index $\lfloor n \times 0.99 \rfloor$

### Incident State Machine & Deduplication
```
[Health Check Probe]
        │
        ├── Probe Fails (consecutive_failures++)
        │       │
        │       └── Failures >= failure_threshold (3)?
        │               │
        │               ├── Active Incident Exists? ──► Increment failure_count (DEDUPLICATE)
        │               └── No Active Incident?   ──► Create Incident (TRIGGERED) & Dispatch Alert
        │
        └── Probe Succeeds (consecutive_successes++)
                │
                └── Successes >= recovery_threshold (2)?
                        │
                        └── Active Incident Exists? ──► Auto-Resolve Incident (RESOLVED) & Dispatch Alert
```
- **Deduplication**: During an ongoing outage, repeated probe failures increment `failureCount` on the existing incident rather than generating duplicate incident tickets and spamming alert notifications.
- **Auto-Recovery**: When the service returns to health and maintains `recovery_threshold` (default: 2) consecutive successful probes, the incident is automatically marked `RESOLVED` with root cause set to `"Endpoint automatically recovered with 2 consecutive successful probes"`.

---

## 6. How Concurrency Limits Protect the System

### The Interview Answer
Outbound network testing and security scanning are resource-intensive operations that can easily exhaust thread pools, database connection pools, and external target bandwidth. API Sentinel enforces multi-layered concurrency quotas:

1. **Project & User Execution Quotas**:
   - `MAX_CONCURRENT_RUNS_PER_PROJECT = 5`: Prevents a single project from monopolizing worker threads.
   - `MAX_CONCURRENT_RUNS_PER_USER = 5`: Prevents an individual user token from exhausting execution resources.
   - `MAX_CONCURRENT_SCANS_PER_PROJECT = 1`: Security scanning involves comprehensive inspection across all registered endpoints; only one scan may run per project at any given time.
   - Violations reject the request immediately with HTTP 429 Too Many Requests (`PROJECT_CONCURRENCY_LIMIT_EXCEEDED` or `SCAN_CONCURRENCY_LIMIT_EXCEEDED`).
2. **Dedicated, Bounded Worker Pool**:
   - `HealthCheckScheduler` uses a fixed thread pool (`Executors.newFixedThreadPool(workerThreads, "SentinelHealthProbeWorker")`).
   - Probing tasks are dispatched into this pool rather than spawning unbounded threads per check.
   - If a probe is slow or hangs, it only occupies one worker thread until the connection/read timeout (3s-5s) expires, protecting the main Spring MVC request handling threads.

---

## 7. How Unit, Integration, and End-to-End Tests Differ in API Sentinel

### The Interview Answer
API Sentinel employs a comprehensive testing pyramid comprising **161 automated backend tests** and **frontend component tests**:

| Test Level | Scope & Target | Execution Characteristics | Key Examples in API Sentinel |
|---|---|---|---|
| **Unit Tests** | Single class / algorithmic logic in isolation with zero Spring context or network I/O. | Runs in milliseconds (< 50ms). Pure mock objects (`Mockito`). | `CidrBlocklistTest` (CIDR bitmask logic), `ReliabilityMonitoringUnitTest` (uptime math, percentiles, deduplication), `ScannerRulesTest` (7 security checks), `MaskingMessageConverterTest` (secret regex masking). |
| **Integration Tests** | Spring Web + Service + JPA layer with embedded H2 or PostgreSQL container. | Boots Spring application context. Verifies transaction boundaries, database constraints, and DTO validations. | `AuthControllerTest` (token rotation, auth flows), `ProjectAndEndpointIntegrationTest` (BOLA security, CRUD, OpenAPI parsing), `SecurityScannerIntegrationTest` (finding persistence and redaction). |
| **Outbound Mock Server Tests** | Real network socket interactions between `SafeHttpClient` and an in-process HTTP server fixture. | Starts an in-memory `com.sun.net.httpserver.HttpServer` on a random loopback port. Tests TCP handshakes, real timeouts, redirect loops, and byte truncation. | `SafeHttpClientMockServerTest` (verifies socket read timeouts, redirect loops, and 5MB response truncation), `SafeFixtureLoadBenchmarkTest` (300 requests load test measuring throughput and percentiles). |
| **End-to-End (E2E) & Deployment Verification** | Complete lifecycle simulation from user registration through full workflow execution. | Boots the full application with production security policies active. Validates actuator security, log masking, and complete workflows. | `DeploymentVerificationTest` (10-step complete verification suite), Frontend Vitest suites (`App.test.tsx`). |

---

## 8. What Bottlenecks Might Appear at Larger Scale (and How to Address Them)

### The Interview Answer
Being honest about architectural scaling limits is a hallmark of senior engineering maturity. In its current modular monolith architecture, API Sentinel performs exceptionally well up to hundreds of monitored endpoints and moderate concurrent users. At 10x-100x scale, the following bottlenecks would emerge:

### Bottleneck 1: Database Connection Pool (HikariCP) Contention
- **Problem**: When dozens of concurrent test runs or health checks execute, worker threads hold database connections while performing database operations.
- **Solution**:
  - Implement read/write replica routing using Spring AbstractRoutingDataSource.
  - Offload execution logs (`health_check_records`, `test_results`) to a time-series or document store (e.g., ClickHouse or TimescaleDB) to keep PostgreSQL lean for core relational metadata.

### Bottleneck 2: In-Memory Rate Limiting in Multi-Replica Deployments
- **Problem**: `RateLimiterService` stores sliding-window timestamps in a local `ConcurrentHashMap`. When horizontally scaling the Spring Boot backend to 3+ container replicas behind an Application Load Balancer, rate limits are not synchronized across pods.
- **Solution**: Replace the in-memory deque with a distributed Redis sliding-window counter or token bucket via Bucket4j and Redisson.

### Bottleneck 3: Background Scheduler Polling at High Endpoint Counts
- **Problem**: `HealthCheckScheduler` queries the database every 5 seconds for due checks (`findDueChecks`). With 50,000 active endpoints, database polling becomes a source of database lock contention and CPU load.
- **Solution**: Transition from database polling to a distributed message queue / event-driven delayed scheduler (e.g., RabbitMQ delayed exchange or Kafka scheduled topics) or a specialized job scheduler (e.g., Quartz / Temporal).

---

## 9. Prioritized List of Genuine Future Improvements

1. **P1 — Distributed Rate Limiting & Session Caching**:
   - Integrate Redis to back `RateLimiterService` and cache active project membership checks, reducing database read load.
2. **P2 — TimescaleDB / ClickHouse for Telemetry Storage**:
   - Route `health_check_records` and `test_results` into an append-only time-series partition table or ClickHouse instance with automatic 30-day retention pruning.
3. **P3 — Asynchronous Job Worker Decoupling**:
   - Extract `TestExecutionService` and `SecurityScannerService` into asynchronous background worker consumers backed by a durable queue (RabbitMQ / AWS SQS) to decouple long-running test suites from HTTP request lifecycle.
4. **P4 — External Alert Integrations (Webhooks, Slack, PagerDuty)**:
   - Expand `AlertNotificationService` from in-app notifications to include verified outbound webhooks (SSRF-protected) and Slack incoming webhook integrations.
5. **P5 — Parallel Test Execution via Topological Sort DAG Runner**:
   - Enhance the sequential test runner to construct a directed acyclic graph (DAG) based on variable extraction dependencies, executing independent test cases concurrently.
