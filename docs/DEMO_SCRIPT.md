# API Sentinel — End-to-End Demo Script & Presentation Guide

This demo script outlines a comprehensive **5-to-7 minute end-to-end demonstration** of API Sentinel. It is structured for technical interviews, product walkthroughs, and portfolio presentations.

---

## 🎯 Demo Overview & Narrative
**The Problem**: Modern engineering teams ship distributed microservices without centralized visibility into schema drift, OWASP security misconfigurations, or silent SLA degradation.  
**The Solution**: API Sentinel acts as an enterprise-grade control plane providing zero-trust security scanning, automated regression testing, and real-time reliability monitoring with zero mocked data.

---

## 🎬 Step-by-Step Walkthrough

### Step 1: Secure Authentication & Multi-Tenant Login (0:00 - 0:45)
1. Navigate to the API Sentinel Shell (`http://localhost:5173`).
2. Log in with the pre-seeded developer credentials:
   - **Email**: `developer@apisentinel.dev`
   - **Password**: `SentinelDev123!`
3. **Key Talking Point**:
   > *"Authentication uses a 15-minute stateless JWT signed with HMAC-SHA256, paired with a cryptographically hashed (SHA-256) refresh token stored in PostgreSQL. If a revoked token is reused, API Sentinel flags an automatic replay attack and revokes all active sessions for that user."*

---

### Step 2: Workspace & API Registry Management (0:45 - 1:30)
1. Select the **Projects** tab.
2. Click **Create Project**:
   - **Name**: `Fintech Payments Gateway`
   - **Slug**: `fintech-payments-gateway`
   - **Description**: `Core payment processing and settlement APIs`
3. Click into the project workspace to inspect the role-based membership (`OWNER`, `EDITOR`, `VIEWER`).
4. **Key Talking Point**:
   > *"Every operation in API Sentinel enforces strict project boundary checks. We protect against Broken Object-Level Authorization (BOLA/IDOR) by verifying membership on every single database query, not just at the HTTP route level."*

---

### Step 3: OpenAPI 3.0/3.1 Specification Ingestion (1:30 - 2:30)
1. Navigate to the **Endpoints** tab.
2. Click **Import OpenAPI Spec**.
3. Paste or upload a standard OpenAPI 3.0 specification (e.g., Stripe or Swagger Petstore):
   - Notice the instant **Preview Table** displaying discovered paths, HTTP methods, operation IDs, and authentication schemes.
4. Click **Confirm Import**.
5. Inspect the newly registered endpoints in the catalog, complete with schema viewer and parameter drawers.
6. **Key Talking Point**:
   > *"The ingestion engine enforces a hard 5MB upload limit and a 500-endpoint parser complexity cap. It validates schema syntax and checks for duplicate routes without executing any outbound requests during parsing."*

---

### Step 4: Automated Test Suite & Assertion Engine (2:30 - 3:45)
1. Navigate to the **Test Runs** tab.
2. View the pre-configured test suite `Payment Checkout Regression Suite`.
3. Inspect the test case assertions:
   - `STATUS_CODE_EQUALS`: 200
   - `RESPONSE_TIME_BELOW`: 500 ms
   - `HEADER_EXISTS`: `Content-Type`
   - `JSON_FIELD_EQUALS`: `$.status == "SUCCESS"`
4. Click **Run Test Suite**.
5. Observe the live execution transition from `QUEUED` $\rightarrow$ `RUNNING` $\rightarrow$ `PASSED`.
6. Click into the run details to inspect individual step latencies and serialized assertion results.
7. **Key Talking Point**:
   > *"All outbound test requests pass through our custom SafeHttpClient. It evaluates DNS before opening sockets and matches IP addresses against an O(1) CIDR blocklist, strictly preventing SSRF attacks against AWS metadata (169.254.169.254) or internal subnets."*

---

### Step 5: Safe OWASP Security Scanner (3:45 - 4:45)
1. Navigate to the **Security Scans** tab.
2. Click **Launch Security Scan**.
3. Select `Fintech Payments Gateway` as the target project.
4. Watch the 7 modular, non-destructive checks execute:
   - `SecurityHeadersCheck` (Missing HSTS, CSP, X-Frame-Options)
   - `InsecureTransportCheck` (Cleartext `http://` transport detection)
   - `UnauthenticatedAccessCheck` (Publicly exposed endpoints)
   - `AuthenticationConsistencyCheck` (500 leaks on malformed JWTs)
   - `SensitiveDataExposureCheck` (Stack trace and DB error leaks)
5. Review the generated finding cards:
   - Note the clear severity badges (`CRITICAL`, `HIGH`, `MEDIUM`).
   - Observe that sensitive authorization headers and JWTs in the evidence drawer are automatically redacted (`[REDACTED]`).
6. **Key Talking Point**:
   > *"Our scanner is strictly read-only. It executes safe GET and HEAD probes to confirm vulnerabilities without attempting destructive payloads, SQL injection, or brute-force attacks."*

---

### Step 6: Reliability Monitoring, Incident Trigger & Auto-Recovery (4:45 - 6:00)
1. Navigate to the **Incidents & SLA** tab.
2. View the configured health probe `Payments Gateway /health`.
3. Click **Trigger Immediate Probe** to demonstrate live polling.
4. Explain the incident threshold crossing:
   - If an endpoint fails 3 consecutive checks (`failure_threshold = 3`), an incident in status `TRIGGERED` is created.
   - Additional failures increment `failure_count` rather than creating duplicate incidents.
   - When the service returns healthy for 2 consecutive checks (`recovery_threshold = 2`), the incident automatically transitions to `RESOLVED`.
5. Open the **In-App Alert Center** drawer in the navigation bar to inspect the alert notification stream.
6. **Key Talking Point**:
   > *"Notice the mathematical rigor in our metrics engine: uptime SLA requires a minimum of 3 persisted probe records before claiming an SLA percentage. We never invent or mock numbers."*

---

### Step 7: Executive Metrics Dashboard (6:00 - 6:30)
1. Return to the **Dashboard** page.
2. Review the aggregated high-level KPIs:
   - Overall Monitored Endpoints
   - Healthy vs Degraded vs Down counts
   - Real-time rolling uptime percentage
   - Open incidents & security findings breakdown
3. **Closing Summary**:
   > *"API Sentinel delivers production-grade API governance, zero-trust SSRF defense, automated test execution, and continuous observability in a single, resilient modular monolith."*
