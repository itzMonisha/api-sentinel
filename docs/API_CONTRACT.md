# API Sentinel — REST API Contract & Integration Specification

This document provides the definitive REST API specification for **API Sentinel**, complete with request headers, parameters, and representative JSON request and response examples for all endpoints across all domain modules.

---

## 1. Global Standards & Protocols

- **Base URL**: `/api/v1`
- **Content Type**: `application/json; charset=UTF-8`
- **Timestamps**: ISO-8601 UTC formatted strings (`YYYY-MM-DDTHH:mm:ss.sssZ`).
- **Authentication**: Bearer Token in standard HTTP header:
  ```http
  Authorization: Bearer <JWT_ACCESS_TOKEN>
  ```
- **Error Standard**: RFC 7807 Problem Details (`application/problem+json`).

---

## 2. Authentication & Session Module (`/api/v1/auth`)

### 2.1 Register New User
- **Method**: `POST /api/v1/auth/register`
- **Auth**: Public

**Request Example**:
```json
{
  "email": "lead.engineer@apisentinel.dev",
  "password": "SecurePassword123!",
  "fullName": "Devon Vance"
}
```

**Response Example (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.ey...",
    "refreshToken": "7f8b9c0d1e2f3a4b5c6d7e8f...",
    "tokenType": "Bearer",
    "expiresIn": 900,
    "user": {
      "id": "e4b2d6a1-9c8e-4a3b-b2f1-7c9d0e1f2a3b",
      "email": "lead.engineer@apisentinel.dev",
      "fullName": "Devon Vance",
      "role": "ROLE_USER"
    }
  },
  "message": "User registered successfully",
  "timestamp": "2026-10-25T14:30:00.000Z"
}
```

---

### 2.2 Authenticate & Login
- **Method**: `POST /api/v1/auth/login`
- **Auth**: Public

**Request Example**:
```json
{
  "email": "lead.engineer@apisentinel.dev",
  "password": "SecurePassword123!"
}
```

**Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.ey...",
    "refreshToken": "8a9b0c1d2e3f4a5b6c7d8e9f...",
    "tokenType": "Bearer",
    "expiresIn": 900,
    "user": {
      "id": "e4b2d6a1-9c8e-4a3b-b2f1-7c9d0e1f2a3b",
      "email": "lead.engineer@apisentinel.dev",
      "fullName": "Devon Vance",
      "role": "ROLE_USER"
    }
  },
  "message": "Authentication successful",
  "timestamp": "2026-10-25T14:31:00.000Z"
}
```

---

### 2.3 Rotate Refresh Token
- **Method**: `POST /api/v1/auth/refresh`
- **Auth**: Public

**Request Example**:
```json
{
  "refreshToken": "8a9b0c1d2e3f4a5b6c7d8e9f..."
}
```

**Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.ey...",
    "refreshToken": "9b0c1d2e3f4a5b6c7d8e9f0a...",
    "tokenType": "Bearer",
    "expiresIn": 900
  },
  "message": "Token refreshed successfully",
  "timestamp": "2026-10-25T14:45:00.000Z"
}
```

---

## 3. Projects & Workspaces (`/api/v1/projects`)

### 3.1 Create Project Workspace
- **Method**: `POST /api/v1/projects`
- **Auth**: Bearer (`ROLE_USER` / `ROLE_ADMIN`)

**Request Example**:
```json
{
  "name": "Payments Core Gateway",
  "description": "PCI-compliant transactional payment and settlement microservices",
  "slug": "payments-core-gateway"
}
```

**Response Example (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "id": "7b8a9c0d-1e2f-3a4b-5c6d-7e8f9a0b1c2d",
    "name": "Payments Core Gateway",
    "slug": "payments-core-gateway",
    "description": "PCI-compliant transactional payment and settlement microservices",
    "createdBy": "e4b2d6a1-9c8e-4a3b-b2f1-7c9d0e1f2a3b",
    "myRole": "OWNER",
    "totalEndpoints": 0,
    "createdAt": "2026-10-25T14:32:00.000Z"
  },
  "message": "Project created successfully",
  "timestamp": "2026-10-25T14:32:00.000Z"
}
```

---

### 3.2 List Projects (Paginated)
- **Method**: `GET /api/v1/projects?page=0&size=10&search=payments`
- **Auth**: Bearer

**Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "content": [
      {
        "id": "7b8a9c0d-1e2f-3a4b-5c6d-7e8f9a0b1c2d",
        "name": "Payments Core Gateway",
        "slug": "payments-core-gateway",
        "description": "PCI-compliant transactional payment and settlement microservices",
        "myRole": "OWNER",
        "totalEndpoints": 8,
        "createdAt": "2026-10-25T14:32:00.000Z"
      }
    ],
    "page": 0,
    "size": 10,
    "totalElements": 1,
    "totalPages": 1,
    "last": true
  },
  "timestamp": "2026-10-25T14:33:00.000Z"
}
```

---

## 4. API Endpoint Registry & OpenAPI Ingestion

### 4.1 Register API Endpoint Manually
- **Method**: `POST /api/v1/projects/{projectId}/endpoints`
- **Auth**: Bearer (`ProjectRole.EDITOR`+)

**Request Example**:
```json
{
  "name": "Create Charge Transaction",
  "url": "https://api.merchant.com/v1/charges",
  "httpMethod": "POST",
  "description": "Initiate credit card payment capture",
  "operationId": "createCharge",
  "headers": "{\"Content-Type\":\"application/json\"}",
  "requestSchema": "{\"type\":\"object\",\"properties\":{\"amount\":{\"type\":\"integer\"},\"currency\":{\"type\":\"string\"}}}",
  "responseSchema": "{\"type\":\"object\",\"properties\":{\"id\":{\"type\":\"string\"},\"status\":{\"type\":\"string\"}}}"
}
```

**Response Example (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "id": "1f2e3d4c-5b6a-7f8e-9d0c-1b2a3f4e5d6c",
    "projectId": "7b8a9c0d-1e2f-3a4b-5c6d-7e8f9a0b1c2d",
    "name": "Create Charge Transaction",
    "url": "https://api.merchant.com/v1/charges",
    "httpMethod": "POST",
    "operationId": "createCharge",
    "deprecated": false,
    "createdAt": "2026-10-25T14:35:00.000Z"
  },
  "message": "Endpoint registered successfully",
  "timestamp": "2026-10-25T14:35:00.000Z"
}
```

---

### 4.2 Preview OpenAPI Specification
- **Method**: `POST /api/v1/projects/{projectId}/openapi/preview`
- **Auth**: Bearer (`ProjectRole.EDITOR`+)
- **Body**: Multipart file or JSON raw string

**Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "title": "Swagger Petstore - OpenAPI 3.0",
    "version": "1.0.19",
    "totalDiscoveredEndpoints": 19,
    "endpoints": [
      {
        "name": "Add a new pet to the store",
        "url": "/pet",
        "httpMethod": "POST",
        "operationId": "addPet",
        "description": "Add a new pet to the store",
        "hasRequestSchema": true,
        "hasResponseSchema": true
      },
      {
        "name": "Find pet by ID",
        "url": "/pet/{petId}",
        "httpMethod": "GET",
        "operationId": "getPetById",
        "description": "Returns a single pet",
        "hasRequestSchema": false,
        "hasResponseSchema": true
      }
    ]
  },
  "timestamp": "2026-10-25T14:36:00.000Z"
}
```

---

## 5. Automated Test Engine & Assertions

### 5.1 Create Test Suite
- **Method**: `POST /api/v1/projects/{projectId}/test-suites`
- **Auth**: Bearer (`ProjectRole.EDITOR`+)

**Request Example**:
```json
{
  "name": "Checkout Flow Regression",
  "description": "End-to-end assertions for authorization, capture, and settlement"
}
```

**Response Example (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "id": "3c4d5e6f-7a8b-9c0d-1e2f-3a4b5c6d7e8f",
    "projectId": "7b8a9c0d-1e2f-3a4b-5c6d-7e8f9a0b1c2d",
    "name": "Checkout Flow Regression",
    "description": "End-to-end assertions for authorization, capture, and settlement",
    "createdAt": "2026-10-25T14:38:00.000Z"
  },
  "timestamp": "2026-10-25T14:38:00.000Z"
}
```

---

### 5.2 Add Test Case with Assertions
- **Method**: `POST /api/v1/test-suites/{suiteId}/cases`
- **Auth**: Bearer (`ProjectRole.EDITOR`+)

**Request Example**:
```json
{
  "name": "Verify Charge Creation Status & Latency",
  "endpointId": "1f2e3d4c-5b6a-7f8e-9d0c-1b2a3f4e5d6c",
  "httpMethod": "POST",
  "targetPath": "https://api.merchant.com/v1/charges",
  "headers": "{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer tok_live_test\"}",
  "requestBody": "{\"amount\":2500,\"currency\":\"USD\"}",
  "executionOrder": 1,
  "assertions": [
    {
      "type": "STATUS_CODE_EQUALS",
      "expected": "200"
    },
    {
      "type": "RESPONSE_TIME_BELOW",
      "expected": "500"
    },
    {
      "type": "JSON_FIELD_EXISTS",
      "targetPath": "$.id"
    },
    {
      "type": "JSON_FIELD_EQUALS",
      "targetPath": "$.status",
      "expected": "succeeded"
    }
  ]
}
```

**Response Example (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "id": "5e6f7a8b-9c0d-1e2f-3a4b-5c6d7e8f9a0b",
    "testSuiteId": "3c4d5e6f-7a8b-9c0d-1e2f-3a4b5c6d7e8f",
    "name": "Verify Charge Creation Status & Latency",
    "executionOrder": 1,
    "httpMethod": "POST",
    "targetPath": "https://api.merchant.com/v1/charges"
  },
  "timestamp": "2026-10-25T14:40:00.000Z"
}
```

---

### 5.3 Trigger Test Suite Execution Run
- **Method**: `POST /api/v1/test-suites/{suiteId}/runs`
- **Auth**: Bearer (`ProjectRole.EDITOR`+)

**Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "id": "9f0a1b2c-3d4e-5f6a-7b8c-9d0e1f2a3b4c",
    "testSuiteId": "3c4d5e6f-7a8b-9c0d-1e2f-3a4b5c6d7e8f",
    "status": "PASSED",
    "totalTests": 2,
    "passedTests": 2,
    "failedTests": 0,
    "durationMs": 142,
    "startedAt": "2026-10-25T14:41:00.100Z",
    "finishedAt": "2026-10-25T14:41:00.242Z"
  },
  "message": "Test run completed successfully",
  "timestamp": "2026-10-25T14:41:00.250Z"
}
```

---

### 5.4 Get Test Run Step Results
- **Method**: `GET /api/v1/test-runs/{runId}/results`
- **Auth**: Bearer (`ProjectRole.VIEWER`+)

**Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": [
    {
      "id": "1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d",
      "testCaseName": "Verify Charge Creation Status & Latency",
      "status": "PASSED",
      "httpStatusCode": 200,
      "responseTimeMs": 118,
      "assertionResults": [
        {
          "type": "STATUS_CODE_EQUALS",
          "passed": true,
          "expected": "200",
          "actual": "200"
        },
        {
          "type": "RESPONSE_TIME_BELOW",
          "passed": true,
          "expected": "500",
          "actual": "118"
        },
        {
          "type": "JSON_FIELD_EXISTS",
          "targetPath": "$.id",
          "passed": true,
          "actual": "ch_3MtwBwLkdIwHu7ix28a3tqPa"
        },
        {
          "type": "JSON_FIELD_EQUALS",
          "targetPath": "$.status",
          "passed": true,
          "expected": "succeeded",
          "actual": "succeeded"
        }
      ],
      "errorMessage": null
    }
  ],
  "timestamp": "2026-10-25T14:42:00.000Z"
}
```

---

## 6. Safe Security Scanner (`/api/v1/scans`)

### 6.1 Launch Security Scan
- **Method**: `POST /api/v1/projects/{projectId}/scans`
- **Auth**: Bearer (`ProjectRole.EDITOR`+)

**Request Example**:
```json
{
  "projectId": "7b8a9c0d-1e2f-3a4b-5c6d-7e8f9a0b1c2d",
  "endpointIds": []
}
```

**Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "id": "6a7b8c9d-0e1f-2a3b-4c5d-6e7f8a9b0c1d",
    "projectId": "7b8a9c0d-1e2f-3a4b-5c6d-7e8f9a0b1c2d",
    "status": "COMPLETED",
    "totalChecks": 14,
    "criticalCount": 0,
    "highCount": 1,
    "mediumCount": 1,
    "lowCount": 0,
    "infoCount": 1,
    "startedAt": "2026-10-25T14:43:00.000Z",
    "finishedAt": "2026-10-25T14:43:03.450Z"
  },
  "message": "Security scan completed successfully",
  "timestamp": "2026-10-25T14:43:03.500Z"
}
```

---

### 6.2 Get Security Scan Findings
- **Method**: `GET /api/v1/scans/{scanId}/findings`
- **Auth**: Bearer (`ProjectRole.VIEWER`+)

**Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": [
    {
      "id": "8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c",
      "ruleId": "SEC-HDR-001",
      "title": "Missing Strict-Transport-Security (HSTS) Header",
      "severity": "MEDIUM",
      "confidence": "CONFIRMED",
      "owaspCategory": "API8:2023 Security Misconfiguration",
      "description": "Endpoint does not transmit the Strict-Transport-Security header, allowing man-in-the-middle downgrade attacks.",
      "evidence": "Headers observed: [Server: nginx/1.24, Content-Type: application/json, Authorization: [REDACTED]]",
      "remediation": "Configure 'Strict-Transport-Security: max-age=31536000; includeSubDomains' on reverse proxy or ingress."
    }
  ],
  "timestamp": "2026-10-25T14:44:00.000Z"
}
```

---

## 7. Reliability Monitoring, Health Checks & Incidents

### 7.1 Create Health Check
- **Method**: `POST /api/v1/projects/{projectId}/health-checks`
- **Auth**: Bearer (`ProjectRole.EDITOR`+)

**Request Example**:
```json
{
  "endpointId": "1f2e3d4c-5b6a-7f8e-9d0c-1b2a3f4e5d6c",
  "name": "Payments API Gateway Probe",
  "intervalSeconds": 60,
  "timeoutMs": 5000,
  "expectedStatus": 200,
  "failureThreshold": 3,
  "recoveryThreshold": 2
}
```

**Response Example (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "id": "2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e",
    "endpointId": "1f2e3d4c-5b6a-7f8e-9d0c-1b2a3f4e5d6c",
    "name": "Payments API Gateway Probe",
    "intervalSeconds": 60,
    "expectedStatus": 200,
    "lastStatus": "UNKNOWN",
    "isActive": true
  },
  "timestamp": "2026-10-25T14:46:00.000Z"
}
```

---

### 7.2 Trigger Immediate Probe
- **Method**: `POST /api/v1/health-checks/{checkId}/trigger`
- **Auth**: Bearer (`ProjectRole.EDITOR`+)

**Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "id": "4d5e6f7a-8b9c-0d1e-2f3a-4b5c6d7e8f9a",
    "healthCheckId": "2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e",
    "statusCode": 200,
    "responseTimeMs": 42,
    "isSuccess": true,
    "errorMessage": null,
    "executedAt": "2026-10-25T14:47:00.000Z"
  },
  "timestamp": "2026-10-25T14:47:00.050Z"
}
```

---

### 7.3 Get Project Dashboard Telemetry
- **Method**: `GET /api/v1/projects/{projectId}/dashboard/summary`
- **Auth**: Bearer (`ProjectRole.VIEWER`+)

**Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "projectId": "7b8a9c0d-1e2f-3a4b-5c6d-7e8f9a0b1c2d",
    "projectName": "Payments Core Gateway",
    "totalMonitoredEndpoints": 5,
    "healthyEndpoints": 4,
    "degradedEndpoints": 1,
    "downEndpoints": 0,
    "overallUptimePercentage": 99.85,
    "activeIncidentsCount": 0,
    "totalIncidents": 2,
    "unreadAlertsCount": 0
  },
  "timestamp": "2026-10-25T14:50:00.000Z"
}
```

---

### 7.4 Ingest Telemetry Sample
- **Method**: `POST /api/v1/projects/{projectId}/telemetry/samples`
- **Auth**: Bearer (`ProjectRole.EDITOR`+)
- **Behavior**: Spring validates project/endpoint ownership and forwards the sample to FastAPI. FastAPI keeps a bounded per-endpoint Redis window, compares the latest five minutes with the preceding 55-minute baseline, and checks p95/p99 latency, error rate, and RPM.

**Request Example**:
```json
{
  "endpointId": "e4b2d6a1-9c8e-4a3b-b2f1-7c9d0e1f2a3b",
  "statusCode": 503,
  "latencyMs": 1350,
  "timestampMs": 1797100000000
}
```

**Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "accepted": true,
    "is_anomalous": true,
    "anomaly_type": "ERROR_BURST",
    "anomaly_score": 0.93,
    "anomaly_id": "1e2f3a4b-5c6d-7e8f-9a0b-1c2d3e4f5a6b",
    "alert_published": true,
    "explanation": "Error rate rose to 60.0% from a 1.0% baseline.",
    "window_stats": {
      "total_count": 10,
      "success_count": 4,
      "error_count": 6,
      "error_rate": 0.6,
      "p95_latency_ms": 1350,
      "p99_latency_ms": 1350
    }
  },
  "timestamp": "2026-12-12T14:52:00.000Z"
}
```

### 7.5 List Active Anomalies
- **Method**: `GET /api/v1/projects/{projectId}/anomalies?status=OPEN`
- **Auth**: Bearer (`ProjectRole.VIEWER`+)
- **Status filters**: `OPEN`, `ACKNOWLEDGED`, or `RESOLVED`; defaults to `OPEN`.

The response contains endpoint identity, anomaly type/severity/score, a context summary, occurrence count, baseline and observed values, the serialized window/error-sample snapshot, and detection timestamps. The dashboard polls this endpoint to display active detections and trend sparklines.

### 7.6 Service-Only Anomaly Persistence
- **FastAPI ingress**: `POST /internal/v1/ai/telemetry`
- **Spring persistence**: `POST /api/v1/internal/ai/anomalies`
- **Auth**: `X-Sentinel-Internal-Token`; never call these service routes from a browser.
- **Behavior**: Spring deduplicates by open endpoint/type and increments its occurrence count. It suppresses repeat alerts for 15 minutes, then republishes for a continuing anomaly without creating a duplicate row. New/cooldown-expired detections create an in-app alert and a Redis `sentinel:alerts` event.

### 7.7 Root-Cause Analysis
- **Method**: `POST /api/v1/projects/{projectId}/root-cause/analyze`
- **Auth**: Bearer (`ProjectRole.VIEWER`+)
- **Targets**: Supply at least one of `incidentId`, `anomalyId`, `endpointId`, or `traceId`. An optional `failureSummary` adds request context.
- **Behavior**: Spring verifies project access and forwards to FastAPI. FastAPI retrieves only project/endpoint-filtered resolved fixes and bundled operational guides, correlates persisted request observations by trace ID (or by endpoint and time window), ranks evidence-backed root-cause candidates, and persists the report in MySQL. If correlated context is unavailable, the analyzer returns a lower-confidence fallback and marks the report as partial rather than failing the analysis.

**Request Example**:
```json
{
  "traceId": "trace-7a2c",
  "failureSummary": "GET /orders returned HTTP 504"
}
```

- **Persisted reports**: `GET /api/v1/projects/{projectId}/root-cause-reports` and `GET /api/v1/projects/{projectId}/root-cause-reports/{reportId}`.
- **Service-only routes**: FastAPI `POST /internal/v1/ai/root-cause/analyze`; Spring context lookup `GET /api/v1/internal/ai/context/projects/{projectId}/root-cause`; Spring report persistence `POST /api/v1/internal/ai/root-cause-reports`. All require `X-Sentinel-Internal-Token` and must not be called from browsers.
- **Resolved learnings**: When an incident resolves automatically or by an operator, Spring stores one `incident_fix_history` row per incident and links the latest available RCA report for future retrieval.

### 7.8 AI API Test-Case Generator
- **Generate**: `POST /api/v1/projects/{projectId}/endpoints/{endpointId}/generated-test-suites`
- **Auth**: Bearer (`ProjectRole.VIEWER`+). The endpoint definition, headers, request/response schemas, and optional `openapiSnippet` are sent to FastAPI for bounded JSON/YAML schema-driven generation. OpenAPI `$ref` values are not fetched.
- **Request options**: `categories` accepts `POSITIVE`, `NEGATIVE`, `AUTH`, `BOUNDARY`, and `CONTRACT`; `maxCases` is bounded to 20. Both are optional.
- **Persistence**: Generated cases, curl commands, pytest snippets, rationale, and safety metadata are stored in `generated_test_suites.test_cases_payload`.
- **Browse**: `GET /api/v1/projects/{projectId}/generated-test-suites` and `GET /api/v1/projects/{projectId}/generated-test-suites/{suiteId}`.
- **Run via MCP**: `POST /api/v1/projects/{projectId}/generated-test-suites/{suiteId}/run-via-mcp`, body `{ "maxCases": 5, "dryRun": false }`. The Spring internal runner caps execution at five cases, only sends body-free `GET`, `HEAD`, or `OPTIONS` requests to the registered endpoint, disables redirects, encodes query values, and validates targets through `SafeHttpClient`. Other cases are reported as `SKIPPED` with a reason; this includes writes, large payloads, credential mutation, rate-limit probes, and idempotency replays.
- **Internal routes**: FastAPI generation and MCP execution use `POST /internal/v1/ai/test-cases/generate` and `POST /internal/v1/ai/test-cases/run-via-mcp`; Spring's MCP backend calls `POST /api/v1/internal/ai/context/projects/{projectId}/read-only-tests`. All require `X-Sentinel-Internal-Token` and must not be called from browsers.

### 7.9 AI Developer Assistant
- **Chat**: `POST /api/v1/projects/{projectId}/assistant/chat` accepts `{ "sessionId": "<optional UUID>", "message": "...", "endpointId": "<optional UUID>", "incidentId": "<optional UUID>" }`. The Spring API enforces project access and forwards a user-scoped request to FastAPI.
- **Session history**: `GET /api/v1/projects/{projectId}/assistant/sessions/{sessionId}` returns the recent conversation from Redis. Sessions are isolated by project, user, and session ID and expire after one hour of inactivity by default.
- **Memory**: `POST /api/v1/projects/{projectId}/assistant/runbooks` saves project runbooks in MySQL (`ProjectRole.EDITOR`+); `GET` on the same path lists them. Resolved incident fixes and endpoint descriptions are read from MySQL and project/endpoint-filtered Qdrant retrieval stores searchable vectors. The current implementation uses deterministic local hashed vectors and does not call an external embedding service.
- **Tools and safety**: Chat can invoke only project-scoped read-only health, log, trace, root-cause report, safe API-test, and non-persisted test-preview tools. Test execution is constrained to body-free `GET`, `HEAD`, and `OPTIONS`; the assistant does not expose write-capable MCP tools. Saving a runbook is a user-initiated write and the UI requires explicit confirmation.
- **Internal routes**: `POST /internal/v1/ai/assistant/chat`, `GET /internal/v1/ai/assistant/sessions/{sessionId}`, `GET /api/v1/internal/ai/context/projects/{projectId}/assistant`, and `GET /api/v1/internal/ai/context/projects/{projectId}/root-cause-reports/{reportId}` require `X-Sentinel-Internal-Token` and must not be called from browsers.
- **Privacy and budgeting**: The default Compose configuration targets a local OpenAI-compatible chat endpoint. External log, trace, runbook, and user text is sanitized and secret-redacted before model calls; context assembly reserves output tokens and includes bounded recent history. Configure `CHAT_LLM_BASE_URL`, `CHAT_LLM_MODEL`, optional `CHAT_LLM_API_KEY`, and `QDRANT_API_KEY` through deployment environment variables.

---

## 8. RFC 7807 Problem Details Error Envelopes

API Sentinel transforms all system errors, validation failures, and authorization rejections into RFC 7807 Problem Details JSON:

### 8.1 Validation Failure (HTTP 400 Bad Request)
```json
{
  "success": false,
  "error": {
    "type": "https://api-sentinel.dev/errors/validation-failed",
    "title": "Validation Failed",
    "status": 400,
    "detail": "Validation failed on 1 field(s)",
    "errorCode": "VALIDATION_ERROR",
    "instance": "/api/v1/projects/7b8a9c0d/endpoints",
    "fieldErrors": [
      {
        "field": "url",
        "message": "Only 'http' and 'https' protocols are permitted for outbound requests"
      }
    ]
  },
  "timestamp": "2026-10-25T14:51:00.000Z"
}
```

### 8.2 SSRF Target Blocked (HTTP 400 Bad Request)
```json
{
  "success": false,
  "error": {
    "type": "https://api-sentinel.dev/errors/api-error",
    "title": "Bad Request",
    "status": 400,
    "detail": "Target resolved to blocked internal/metadata address: 169.254.169.254",
    "errorCode": "SSRF_TARGET_BLOCKED",
    "instance": "/api/v1/projects/7b8a9c0d/endpoints"
  },
  "timestamp": "2026-10-25T14:52:00.000Z"
}
```

### 8.3 Rate Limit Exceeded (HTTP 429 Too Many Requests)
```json
{
  "success": false,
  "error": {
    "type": "https://api-sentinel.dev/errors/api-error",
    "title": "Too Many Requests",
    "status": 429,
    "detail": "Too many requests from this IP address. Please wait a minute before trying again.",
    "errorCode": "RATE_LIMIT_EXCEEDED",
    "instance": "/api/v1/auth/login"
  },
  "timestamp": "2026-10-25T14:53:00.000Z"
}
```

### 8.4 Concurrency Quota Exceeded (HTTP 429 Too Many Requests)
```json
{
  "success": false,
  "error": {
    "type": "https://api-sentinel.dev/errors/api-error",
    "title": "Too Many Requests",
    "status": 429,
    "detail": "Maximum concurrent test runs (5) exceeded for project",
    "errorCode": "PROJECT_CONCURRENCY_LIMIT_EXCEEDED",
    "instance": "/api/v1/test-suites/3c4d5e6f/runs"
  },
  "timestamp": "2026-10-25T14:54:00.000Z"
}
```
