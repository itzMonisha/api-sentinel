# API Sentinel — Operations & Troubleshooting Guide

This guide provides diagnostic procedures and resolution runbooks for common operational, deployment, and development issues in **API Sentinel**.

---

## 1. Port Conflicts

### Symptom: `Web server failed to start. Port 8080 was already in use.`
- **Cause**: Another instance of API Sentinel, an existing Tomcat server, or a background process is bound to TCP port 8080.
- **Resolution**:
  ```powershell
  # Windows PowerShell: Find and terminate process on port 8080
  netstat -ano | findstr :8080
  # Note the PID in the rightmost column, then terminate:
  taskkill /PID <PID> /F
  ```
  ```bash
  # Linux / macOS:
  lsof -i :8080
  kill -9 <PID>
  ```
  Alternatively, override the port via environment variable:
  ```powershell
  $env:SERVER_PORT="8081"
  .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=test"
  ```

### Symptom: `Port 5173 is in use, trying another one...`
- **Cause**: Another Vite instance or frontend service is running.
- **Resolution**: Kill the running Node process or allow Vite to bind to `http://localhost:5174`. Remember to update the backend CORS origin if changed: `$env:CORS_ALLOWED_ORIGINS="http://localhost:5174"`.

---

## 2. Database Connectivity & PostgreSQL Issues

### Symptom: `Connection to localhost:5432 refused`
- **Cause**: PostgreSQL is not running locally, or Docker Compose has not been started.
- **Resolution**:
  1. Start the PostgreSQL Docker service:
     ```bash
     docker compose up -d postgres
     ```
  2. Verify PostgreSQL is healthy:
     ```bash
     docker compose ps
     ```
  3. If Docker is unavailable, boot the backend using the embedded test profile:
     ```powershell
     .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=test"
     ```

### Symptom: `FATAL: password authentication failed for user "sentinel_user"`
- **Cause**: Environment variable mismatch between PostgreSQL container credentials and Spring datasource configuration.
- **Resolution**: Verify `.env` matches `docker-compose.yml`:
  ```bash
  DB_USER=sentinel_user
  DB_PASSWORD=sentinel_password
  DB_NAME=api_sentinel
  ```

### Symptom: Cloud PostgreSQL SSL Connection Error (`SSL connection required`)
- **Cause**: Managed cloud providers (AWS RDS, Render, Railway) require encrypted connections.
- **Resolution**: Ensure `DB_SSL_MODE=require` is passed to the application container:
  ```bash
  export DB_SSL_MODE=require
  ```

---

## 3. Flyway Database Migration Issues

### Symptom: `FlywayException: Validate failed: Migration checksum mismatch for migration version X`
- **Cause**: An existing, previously applied SQL migration file was modified after being executed in the target database.
- **Resolution**:
  1. In local development:
     ```bash
     docker compose down -v
     docker compose up -d postgres
     ```
  2. In production: **Never edit applied migration files**. Create a new additive migration (`V7__your_fix.sql`).
  3. To repair checksums in a non-production database:
     ```bash
     ./mvnw flyway:repair
     ```

### Symptom: `Flyway clean is disabled on this profile`
- **Cause**: `spring.flyway.clean-disabled: true` is enforced in `application-prod.yml` to prevent catastrophic data loss in production.
- **Resolution**: This is by design. Never attempt `flyway:clean` on production databases.

---

## 4. Zero-Trust SSRF & Outbound Scanning Issues

### Symptom: `Application exception [SSRF_TARGET_BLOCKED]: Access to localhost and internal hostnames is prohibited`
- **Cause**: Attempting to scan or probe `http://localhost`, `127.0.0.1`, `10.0.0.0/8`, `192.168.0.0/16`, or `169.254.169.254`.
- **Explanation**: This is the core SSRF defense engine functioning correctly. By default, API Sentinel rejects all loopback and private subnets.
- **Resolution for Local Testing**:
  - In development/test environments only, set `ALLOW_LOCAL_TARGETS=true`:
    ```powershell
    $env:ALLOW_LOCAL_TARGETS="true"
    .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=test"
    ```
  - In production (`application-prod.yml`), `allow-local-targets: false` is hardcoded and cannot be bypassed.

### Symptom: `Application exception [DNS_RESOLUTION_FAILED]: Failed to resolve host`
- **Cause**: The submitted endpoint domain cannot be resolved by system DNS (e.g., misspelled domain or offline host).
- **Resolution**: Verify the target domain resolves via `nslookup` or `dig`:
  ```bash
  nslookup api.example.com
  ```

---

## 5. Authentication & JWT Issues

### Symptom: `IllegalArgumentException: JWT Secret must not be null or empty in production profile!`
- **Cause**: The application was booted with `-Dspring.profiles.active=prod` without supplying `${JWT_SECRET}`.
- **Resolution**: Provide a secure 256-bit+ base64 or plaintext secret:
  ```bash
  export JWT_SECRET="your-secure-production-secret-key-at-least-256-bits-long"
  ```

### Symptom: HTTP 429 `Too many requests from this IP address. Please wait a minute before trying again.`
- **Cause**: `RateLimiterService` triggered after exceeding 15 login/register attempts within 60 seconds from the same IP address.
- **Resolution**: Wait 60 seconds for the sliding window to expire, or clear cache in testing via `rateLimiterService.clear(ip, action)`.

---

## 6. Frontend CORS Rejection

### Symptom: Browser Console: `Access to fetch at 'http://localhost:8080/api/v1/projects' has been blocked by CORS policy`
- **Cause**: The frontend origin is not in the allowed CORS list.
- **Resolution**:
  - In development, Vite runs on `http://localhost:5173`.
  - Ensure `CORS_ALLOWED_ORIGINS` includes your frontend origin:
    ```bash
    export CORS_ALLOWED_ORIGINS="http://localhost:5173,http://127.0.0.1:5173"
    ```
  - In production, set your verified custom domain:
    ```bash
    export CORS_ALLOWED_ORIGINS="https://app.apisentinel.dev"
    ```
