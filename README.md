# API Sentinel 🛡️

> **An AI-assisted API security, testing, reliability, and observability platform.** Discover APIs, test contracts, inspect security weaknesses, monitor service health, investigate incidents, and use a project-aware developer assistant from one workspace.

[![API Sentinel CI](https://github.com/itzMonisha/api-sentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/itzMonisha/api-sentinel/actions/workflows/ci.yml)
![Java 17](https://img.shields.io/badge/Java-17-orange?logo=openjdk)
![Spring Boot](https://img.shields.io/badge/Spring_Boot-3.3.5-6DB33F?logo=springboot)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript)
![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python)
![License](https://img.shields.io/badge/License-MIT-blue)

---

## The problem

API teams often manage endpoints, test suites, security checks, uptime signals, and incident evidence across disconnected tools. That makes it harder to spot contract issues, unsafe configurations, latency regressions, and recurring failures before they affect users.

## What API Sentinel does

API Sentinel brings those workflows into a single project-scoped platform:

- **Discover & register APIs** — import OpenAPI 3.0/3.1 documents, preview endpoints before import, and maintain an endpoint registry.
- **Test API behavior** — build ordered test suites, execute requests, evaluate assertions, and review run history.
- **Scan API security posture** — run non-destructive OWASP-oriented checks and review sanitized findings.
- **Monitor reliability** — schedule health probes, calculate uptime and latency percentiles, detect incidents, and track recovery.
- **Investigate with AI** — analyze telemetry and incident context, retrieve relevant project knowledge, and ask a developer assistant for evidence-backed guidance.
- **Generate test previews** — turn API specifications into reviewable test-case suggestions before execution.
- **Connect through MCP** — expose a bounded set of project-scoped, read-only tools through a JSON-RPC 2.0 MCP server.

## Feature overview

| Area | Capabilities |
|---|---|
| Identity & access | Registration/login, JWT access tokens, hashed refresh-token rotation, system RBAC, project roles (OWNER / EDITOR / VIEWER), project-boundary checks |
| API discovery | Endpoint CRUD, OpenAPI 3.0/3.1 parsing, import preview, upload and parser limits |
| API testing | Ordered suites, persisted run history, status/latency/header/content/JSON/OpenAPI assertions |
| Security | Read-only security checks, transport and header checks, authentication/authorization consistency checks, evidence redaction |
| Reliability | Scheduled probes, uptime windows, p50/p90/p95/p99 latency, incident deduplication, acknowledgement and recovery |
| AI & intelligence | Anomaly scoring, root-cause guidance, AI developer chat, context retrieval, test-generation preview |
| Platform | React dashboard, Spring Boot API, FastAPI AI service, Redis, Qdrant, Docker Compose, Flyway migrations, GitHub Actions |

### Security is designed into the request path

User-supplied target URLs can create SSRF and DNS-rebinding risks. API Sentinel routes outbound requests through a guarded HTTP client that validates resolved addresses, blocks private/loopback/metadata ranges, re-validates redirects, applies timeouts, and caps response size. Production configuration disables local targets.

The security scanner is intentionally **non-destructive**. It does not claim to provide a third-party security certification or replace a dedicated penetration test.

## AI & MCP architecture

The AI service is a separate **FastAPI** application. It is configured to call an OpenAI-compatible model endpoint, so the model provider can be changed through environment configuration.

- **Developer assistant:** uses project, endpoint, incident, and retrieved memory context; maintains bounded chat sessions in Redis.
- **Retrieval memory:** stores and retrieves project-scoped knowledge in Qdrant. Retrieved content is treated as untrusted evidence.
- **Anomaly detection:** compares recent traffic windows with a baseline to flag latency spikes, error bursts, and request-volume spikes.
- **Root-cause guidance:** combines operational rules and context to suggest investigation steps.
- **Test generation:** creates a reviewable test-suite preview from endpoint/OpenAPI context. Execution is restricted to safe HTTP methods.
- **MCP server:** supports JSON-RPC 2.0 initialization, tool discovery, and tool calls. The exposed tool executor is read-only and enforces project scope, schemas, safe methods, and timeouts.
- **Redis utilities:** provide sliding-window telemetry, response caching, cache-key hashing, and bounded session state.

The assistant is designed to cite available source identifiers, redact sensitive values, and avoid treating logs or retrieved documents as instructions. AI output remains advisory; generated tests are previews until a user reviews and runs them.

## Architecture

API Sentinel uses a **modular-monolith Spring Boot backend** with a separate AI service and a React single-page application.

```mermaid
flowchart LR
    U[Browser] --> FE[React + TypeScript]
    FE --> BE[Spring Boot REST API]
    BE --> DB[(MySQL 8)]
    BE --> R[(Redis)]
    BE --> AI[FastAPI AI Service]
    AI --> R
    AI --> Q[(Qdrant)]
    AI --> LLM[OpenAI-compatible LLM]
    AI --> MCP[Read-only MCP tools]
    MCP --> BE
```

### Main modules

- **Frontend:** React 18, TypeScript, Vite
- **Core backend:** Java 17, Spring Boot 3.3.5, Spring Security, JPA, JWT
- **AI service:** Python 3.11+, FastAPI, Pydantic, HTTPX, scikit-learn
- **Data & infrastructure:** MySQL 8 for the Compose/local application profile, Redis 7, Qdrant
- **Schema management:** Flyway
- **API specification:** Swagger Parser / SpringDoc
- **Testing:** JUnit 5, Mockito, Spring Boot Test, Testcontainers, Vitest, React Testing Library, pytest
- **Delivery:** Docker Compose and GitHub Actions

> The repository also retains PostgreSQL driver and integration-test support. The current Compose/local application setup uses MySQL; the test profile uses H2 for fast backend tests. Check the active profile before assuming which database is in use.

## Run locally

### Prerequisites

- Java 17
- Node.js 20+ and npm
- Python 3.11+
- Docker Desktop with Docker Compose

### 1. Start infrastructure

From the repository root:

```powershell
docker compose up -d mysql redis qdrant
```

### 2. Start the backend

```powershell
cd backend
$env:DB_PORT = "3307"
$env:DB_PASSWORD = "<your-local-db-password>"
$env:REDIS_PASSWORD = "<your-local-redis-password>"
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"
```

Backend: `http://localhost:8080`  
Swagger UI: `http://localhost:8080/swagger-ui.html`

### 3. Start the AI service

Configure the AI service environment (see `.env.example`) for Redis, Qdrant, the internal backend token, and your OpenAI-compatible model endpoint. Then run:

```powershell
cd ai-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

AI health endpoint: `http://localhost:8001/healthz`

### 4. Start the frontend

In another terminal:

```powershell
cd frontend
npm install
npm run dev
```

Frontend: `http://localhost:5173`

Use your own local credentials and secrets. Never commit real API keys, JWT secrets, database passwords, or production tokens.

## Tests & quality checks

```powershell
# Backend unit/integration test suite (H2 test profile)
cd backend
.\mvnw.cmd test "-Dspring.profiles.active=test"

# Frontend tests and production build
cd ..\frontend
npm ci
npm test
npm run build

# AI service tests
cd ..\ai-service
pytest
```

### CI status

The latest GitHub Actions run on **15 December 2026** passed the frontend test, build, and Docker verification job. The backend job is currently red: 178 tests ran, with 19 errors caused by H2 foreign-key violations involving `test_cases.endpoint_id`; two Testcontainers tests were skipped because the runner could not initialize its Docker client. The backend Docker build was therefore skipped. This is an active fix item, not a passing CI claim.

## Engineering documentation

The `docs/` directory contains deeper project material:

- [Architecture & engineering guide](docs/ARCHITECTURE.md)
- [REST API contract](docs/API_CONTRACT.md)
- [Database design](docs/DATABASE_DESIGN.md)
- [Security threat model](docs/SECURITY_THREAT_MODEL.md)
- [Feature implementation status](docs/FEATURE_STATUS.md)
- [Testing guide](docs/TESTING_GUIDE.md)
- [QA verification report](docs/QA_VERIFICATION_REPORT.md)
- [Deployment guide](docs/DEPLOYMENT.md)
- [AWS deployment notes](docs/DEPLOYMENT_AWS.md)
- [Engineering review](docs/ENGINEERING_REVIEW.md)
- [Demo walkthrough](docs/DEMO_SCRIPT.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)

## Current limitations & next steps

- Move rate-limit state from the core backend's in-memory implementation to a shared distributed store where multi-instance enforcement is required.
- Replace development/mock outbound notification adapters with secured, tested email and webhook providers.
- Expand independent test execution with dependency-aware parallel scheduling.
- Strengthen CI database fixtures and restore a fully green backend pipeline.
- Add end-to-end browser coverage once the browser runner is available in CI.

## License

MIT — see [LICENSE](LICENSE).
