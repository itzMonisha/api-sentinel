# API Sentinel 🛡️

> **Production-Caliber API Governance, Zero-Trust Security, and Reliability Platform**  
> Built with Java 21 LTS, Spring Boot 3.x, MySQL 8 / PostgreSQL 16, Flyway, and React 18 + TypeScript + Vite.

[![API Sentinel CI](https://github.com/itzMonisha/api-sentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/itzMonisha/api-sentinel/actions/workflows/ci.yml)
[![Spring Boot](https://img.shields.io/badge/Spring_Boot-3.3+-brightgreen.svg?logo=springboot)](https://spring.io/projects/spring-boot)
[![Java](https://img.shields.io/badge/Java-21_LTS-orange.svg?logo=openjdk)](https://adoptium.net)
[![MySQL](https://img.shields.io/badge/MySQL-8.0+-blue.svg?logo=mysql)](https://www.mysql.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16+-blue.svg?logo=postgresql)](https://www.postgresql.org/)
[![React](https://img.shields.io/badge/React-18_TypeScript-61DAFB.svg?logo=react)](https://react.dev/)
[![License](https://img.shields.io/badge/License-MIT-purple.svg)](LICENSE)

---

## 📌 Executive Summary

Modern engineering teams deploy hundreds of distributed microservices and REST APIs without centralized visibility into schema drift, OWASP vulnerabilities, or silent SLA degradation. 

**API Sentinel** is an enterprise-grade control plane that solves this through:
1. **Multi-Tenant API Catalog**: Project workspace isolation with strict Role-Based Access Control (`OWNER`, `EDITOR`, `VIEWER`) and defense against Broken Object-Level Authorization (BOLA/IDOR).
2. **OpenAPI 3.0 / 3.1 Ingestion**: Automated endpoint discovery with interactive preview, complexity quotas (500 endpoints max), and zero-outbound parsing safety.
3. **Zero-Trust SSRF Defense Engine**: Enterprise-grade outbound HTTP client featuring $O(1)$ bitwise CIDR blocklist matching, pre-connection DNS inspection, per-hop redirect validation, and byte quotas (5MB) preventing Server-Side Request Forgery and DNS rebinding attacks.
4. **Automated Integration Testing & Assertions**: Sequential chained test execution supporting 8 assertion types (status codes, response latency, headers, JSONPath fields, and OpenAPI schemas).
5. **Safe OWASP Security Scanner**: Non-destructive, read-only scanning against the OWASP API Security Top 10 with automatic evidence redaction (JWTs, AWS keys, passwords).
6. **Continuous SLA & Reliability Monitoring**: Rolling uptime tracking, mathematical latency percentiles ($p50$, $p90$, $p95$, $p99$), and an Incident Finite State Machine with automatic deduplication and recovery.
7. **Real-Data Telemetry Dashboard**: 100% backend-computed statistics — strictly zero mocked or fabricated metrics.

---

## 🏗️ Technical Architecture & System Flow

```mermaid
graph TD
    subgraph "Client Layer"
        UI["React 18 + TypeScript SPA<br/>(Vite, Modern Dark-Mode CSS, Lucide Icons)"]
    end

    UI -->|HTTPS / REST / JWT Bearer| GATEWAY["Spring Boot 3 Web Layer<br/>(Stateless JWT Auth, Rate Limiter, RFC 7807 Handler)"]

    subgraph "Modular Monolith Domain Core"
        AUTH["auth: Auth & RBAC"]
        PROJ["project: Workspaces & API Registry"]
        DISC["project: OpenAPI Parser & Preview"]
        TEST["testing: Test Suite & Assertion Engine"]
        SEC["scanner: Safe OWASP Security Scanner"]
        MON["monitoring: Scheduled Health Probes & SLA"]
        INC["monitoring: Incident State Machine & Alert Center"]
    end

    GATEWAY --> AUTH
    GATEWAY --> PROJ
    GATEWAY --> DISC
    GATEWAY --> TEST
    GATEWAY --> SEC
    GATEWAY --> MON
    GATEWAY --> INC

    subgraph "Outbound Zero-Trust Boundary (SSRF Shield)"
        DNS_CHK["Pre-Connection DNS Resolver<br/>(InetAddress.getAllByName)"]
        CIDR_CHK["O(1) Bitwise CIDR Evaluator<br/>(Blocks RFC 1918, Loopback, Cloud Metadata)"]
        CLIENT["SafeHttpClient<br/>(Socket Pinning, 5s/10s Timeouts, 5MB Byte Quota)"]
    end

    TEST --> DNS_CHK
    SEC --> DNS_CHK
    MON --> DNS_CHK
    DNS_CHK --> CIDR_CHK
    CIDR_CHK --> CLIENT

    subgraph "Persistence Tier"
        HIKARI["HikariCP Connection Pool"]
        FLYWAY["Flyway Versioned Migrations (V1-V6)"]
        PG[("PostgreSQL 16+ Relational DB")]
    end

    AUTH --> HIKARI
    PROJ --> HIKARI
    TEST --> HIKARI
    SEC --> HIKARI
    MON --> HIKARI
    HIKARI --> PG
    FLYWAY --> PG
```

---

## 🖥️ User Interface & Workspace Overview

API Sentinel features a responsive dark-mode dashboard tailored for engineering teams:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│  API SENTINEL  🛡️   [ Workspace: Fintech Payments Gateway ▼ ]      (🔔 0)   Devon Vance │
├───────────────┬────────────────────────────────────────────────────────────────────────┤
│ 📊 Dashboard  │  OVERVIEW TELEMETRY (REAL DATA ONLY)                                   │
│ 📁 Projects   │  ┌───────────────────┐ ┌───────────────────┐ ┌──────────────────────┐ │
│ 🔌 Endpoints  │  │  8 Active APIs    │ │  99.85% Uptime SLA│ │  0 Open Incidents    │ │
│ 🧪 Test Runs  │  └───────────────────┘ └───────────────────┘ └──────────────────────┘ │
│ 🛡️ Scans      │                                                                        │
│ ⚠️ Incidents  │  ENDPOINT HEALTH & LATENCY PERCENTILES                                 │
│ ⚙️ Settings   │  • POST /v1/charges ────── [200 OK] ─── p50: 42ms  p95: 118ms  (99.9%) │
│               │  • GET  /v1/customers ──── [200 OK] ─── p50: 28ms  p95: 64ms   (100%)  │
│               │  • POST /v1/refunds ────── [200 OK] ─── p50: 55ms  p95: 140ms  (99.4%) │
└───────────────┴────────────────────────────────────────────────────────────────────────┘
```

- **Interactive Live Demo URL**: [https://api-sentinel.dev](https://api-sentinel.dev) *(or local preview at `http://localhost:5173`)*
- **Interactive Swagger UI**: `http://localhost:8080/swagger-ui.html`

---

## 🛠️ Technology Stack

| Layer | Component | Version / Specification | Technical Rationale |
|---|---|---|---|
| **Runtime** | Java OpenJDK | 21 LTS | Virtual Threads capability, modern language records, performance. |
| **Framework** | Spring Boot | 3.3.5 | Mature enterprise dependency injection, Actuator observability. |
| **Security** | Spring Security & JJWT | 0.12.6 | Stateless JWT + SHA-256 hashed refresh token rotation. |
| **Database** | PostgreSQL | 16+ | ACID reliability, JSONB flexibility, partial and composite indexing. |
| **Migrations** | Flyway | 10.x | Deterministic, version-controlled schema evolution (V1-V6). |
| **Outbound HTTP** | Custom SafeHttpClient | Built-in Java 21 HTTP / Sockets | Zero-trust SSRF defense, direct socket pinning, byte quotas. |
| **Spec Parser** | Swagger Parser | 2.1.22+ | OpenAPI 3.0.x and 3.1.x schema ingestion and preview. |
| **Frontend** | React, TypeScript, Vite | React 18, Vite 5 | Fast sub-3s builds, strict types, component modularity. |
| **Container** | Docker & Compose | Alpine Linux | Multi-stage non-root containers (`sentinel:10001`), `dumb-init`. |
| **CI / CD** | GitHub Actions | Ubuntu Latest | Automated testing with real PostgreSQL service container. |

---

## 🚀 Quick Start Guide

### Prerequisites
- **Java 21 LTS** (`java -version`)
- **Node.js 20+** & **npm 10+** (`node -v`)
- **Docker & Docker Compose** (Optional for local H2 test profile)

---

### Option A: Local Development Run (Fastest)

#### 1. Start the Spring Boot Backend (Port 8080)
The test profile uses H2 and pre-seeded developer credentials:
```bash
# Windows PowerShell
cd backend
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=test"

# Linux / macOS
cd backend
./mvnw spring-boot:run -Dspring-boot.run.profiles=test
```

For the MySQL/Redis local profile, start infrastructure from the repository root first:
```powershell
# Windows PowerShell
docker compose up -d mysql redis
cd backend
$env:DB_PASSWORD = "monisha"
$env:REDIS_PASSWORD = "local-redis-password-change-me"
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"
```
*Health Probe*: `http://localhost:8080/api/v1/health`  
*Swagger Documentation*: `http://localhost:8080/swagger-ui.html`

#### 2. Start the React Frontend (Port 5173)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser. Log in with:
- **Email**: `developer@apisentinel.dev`
- **Password**: `SentinelDev123!`

---

### Option B: Production Docker Compose Deployment

To build and run all hardened production containers (PostgreSQL 16, Spring Boot Backend, and Nginx SPA Frontend):
```bash
docker compose -f docker-compose.prod.yml up -d --build
```
Access the production application at `http://localhost:3000`.

---

## 🧪 Testing & Reproducible Load Benchmark

API Sentinel contains **161 automated backend tests** and frontend component tests passing with zero failures.

### Run All Backend Tests
```bash
cd backend
.\mvnw.cmd test "-Dspring.profiles.active=test"
```

### Reproducible Load Benchmark Scenario
The repository includes a dedicated benchmark scenario (`SafeFixtureLoadBenchmarkTest`) that measures latency and throughput against a safe, local HTTP fixture without external dependencies:

```bash
cd backend
.\mvnw.cmd test -Dtest=SafeFixtureLoadBenchmarkTest "-Dspring.profiles.active=test"
```

#### Measured Benchmark Results (Verified on Local Test Hardware)
```
================================================================================
API SENTINEL LOAD TEST BENCHMARK REPORT (SAFE LOCAL FIXTURE)
================================================================================
Target Endpoint:    http://127.0.0.1:57969/api/v1/mock-target
Total Requests:     300
Concurrency:        10 worker threads
Total Elapsed Time: 47 ms (0.047 s)
Success Rate:       100.0% (300/300 passed, 0 failures)
--------------------------------------------------------------------------------
MEASURED THROUGHPUT:
  Requests / Sec:   6,382.98 RPS
--------------------------------------------------------------------------------
MEASURED LATENCY DISTRIBUTION (ms):
  Min:              0 ms
  Average:          1.09 ms
  p50 (Median):     1 ms
  p90:              2 ms
  p95:              2 ms
  p99:              4 ms
  Max:              6 ms
================================================================================
```
*(Performance figures are verified locally; no production scale or certification is claimed.)*

---

## 📚 Complete Engineering Documentation Directory

Detailed engineering documentation is available in [`docs/`](./docs):

- 🏛️ [**Technical Architecture & Guide**](./docs/ARCHITECTURE.md): Modular monolith philosophy, SSRF sequence flows, thread pool sizing formulas.
- 💬 [**Technical Interview & Engineering Decisions**](./docs/INTERVIEW_GUIDE.md): Deep-dive answers to the 8 foundational SDE interview questions and trade-offs.
- 🔍 [**Production Engineering Review**](./docs/ENGINEERING_REVIEW.md): Analysis of indexing, transaction boundaries, HTTP client resource management, and N+1 query risks.
- 🔌 [**REST API Contract Specification**](./docs/API_CONTRACT.md): Comprehensive endpoint catalog with representative request/response JSON payloads.
- 🗄️ [**Database Design & Schema Specification**](./docs/DATABASE_DESIGN.md): PostgreSQL ER diagrams, column types, cascading keys, and B-Tree indexes.
- 🛡️ [**Security Threat Model & Outbound Network Policy**](./docs/SECURITY_THREAT_MODEL.md): STRIDE threat analysis, OWASP API Top 10 mitigation mapping, and SSRF defense.
- 🧪 [**Testing & Benchmark Guide**](./docs/TESTING_GUIDE.md): Reproducible test commands, mock server tests, and benchmark instructions.
- 🚀 [**Production Deployment & Operations Guide**](./docs/DEPLOYMENT.md): 12-factor configuration, environment variable reference, backup runbooks.
- 🎬 [**End-to-End Demo Script**](./docs/DEMO_SCRIPT.md): Timed 5-to-7 minute walkthrough script for interview presentations.
- 🔧 [**Operations & Troubleshooting Guide**](./docs/TROUBLESHOOTING.md): Runbooks for port conflicts, Flyway migrations, SSRF exceptions, and CORS errors.
- 📊 [**Feature Implementation & Roadmap Status**](./docs/FEATURE_STATUS.md): Candid, transparent inventory of implemented, partial, and planned features.

---

## 📄 License
This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
