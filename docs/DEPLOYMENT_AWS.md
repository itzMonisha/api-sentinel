# API Sentinel Pro — AWS Deployment Guide

This guide covers the current production Compose stack (React/Nginx, Spring Boot, FastAPI, MySQL, Redis, and Qdrant). Use it for a controlled single-EC2 deployment. For production scale and managed data services, use the ECS/RDS/ElastiCache topology below. Do not expose MySQL, Redis, Qdrant, Spring Boot, or FastAPI directly to the internet.

## 1. Choose a deployment shape

### Single EC2 with Docker Compose

Suitable for a pilot or low-volume installation with an explicit single-host availability trade-off. Place an Application Load Balancer (ALB) in public subnets and the EC2 instance in private subnets. The host publishes only the Nginx frontend port. Keep a tested backup/restore procedure for the MySQL and Qdrant volumes.

### Recommended production topology

- ALB in at least two public subnets; terminate HTTPS with an ACM certificate.
- ECS services (Fargate or EC2 capacity providers) for the frontend, Spring Boot, and FastAPI, distributed across private application subnets.
- Amazon RDS for MySQL in private database subnets, with Multi-AZ, encryption, automated backups, and deletion protection.
- Amazon ElastiCache for Redis in private subnets, with encryption in transit/at rest and AUTH enabled.
- Qdrant on a private ECS/EC2 service with encrypted persistent storage whose filesystem semantics and IOPS have been validated, or a separately managed vector service.
- ECR for immutable image tags; use a release tag or image digest, not `latest`.

The supplied Compose file is a deployment reference, not an ECS task definition. For ECS, translate the same image, environment, health-check, resource, and network settings into task definitions and services; use RDS/ElastiCache endpoints instead of Compose database/cache containers.

## 2. VPC and security groups

1. Use a VPC with at least two Availability Zones. Create public ALB subnets and private application/data subnets; add NAT egress only where application services need outbound access.
2. ALB security group: allow inbound TCP 443 from approved client CIDRs (or the internet if this is a public service); redirect HTTP 80 to HTTPS. Permit egress only to the frontend target port.
3. Application security group: allow the frontend target port only from the ALB security group. Do not add public ingress for 8080, 8001, 3306, 6379, or 6333.
4. RDS security group: allow MySQL TCP 3306 only from the backend application security group.
5. ElastiCache security group: allow Redis TCP 6379 only from the Spring and FastAPI application security groups.
6. Permit application egress only to required dependencies (RDS, Redis, Qdrant, the configured model endpoint, AWS logging/telemetry endpoints, and approved API destinations). API Sentinel's outbound target protections do not replace VPC egress controls.
7. Prefer Systems Manager Session Manager for host access. Avoid public SSH; if SSH is unavoidable, restrict it to a managed administrative CIDR and use short-lived access.

## 3. Secrets and environment configuration

1. Copy [.env.example](../.env.example) only for local Compose development. Never put production secrets in a committed file, image, user-data script, or frontend `VITE_*` variable.
2. Store production credentials in AWS Secrets Manager (or tightly scoped SSM Parameter Store SecureString) and inject them at deployment time. Give the ECS task role/EC2 instance role access only to the specific secret ARNs it needs.
3. Generate separate high-entropy values for `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `REDIS_PASSWORD`, `JWT_SECRET`, `AI_INTERNAL_TOKEN`, and `QDRANT_API_KEY`. The Redis password used in the sample Compose URL must be URL-safe (`A-Z`, `a-z`, `0-9`, `_`, `-`) or percent-encoded.
4. Set `CHAT_LLM_BASE_URL` and `CHAT_LLM_MODEL` to a reachable, approved OpenAI-compatible inference service. If it requires an API key, supply `CHAT_LLM_API_KEY` as a secret. Do not place API keys in the React build.
5. Set `CORS_ALLOWED_ORIGINS` to the exact HTTPS browser origins. Set `ALLOW_LOCAL_TARGETS=false`; do not override it in production.
6. For RDS, set `DB_HOST`, `DB_PORT=3306`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` to the private endpoint and least-privilege application account. Keep root credentials out of the application container. Enable TLS and validate the deployed MySQL driver's certificate-verification mode against the AWS RDS CA bundle.
7. For ElastiCache, use its TLS endpoint and auth token. Set `REDIS_URL` to a `rediss://` URL for FastAPI and enable Spring Data Redis TLS (`SPRING_DATA_REDIS_SSL_ENABLED=true`); keep the auth token in Secrets Manager.

The Compose file's required-variable checks are guardrails, not a secrets manager. On a single EC2 host, fetch values using an instance role and render a restricted, ephemeral environment file; limit host access, use encrypted EBS, and remove temporary files after deployment. ECS should use task-definition `secrets` references.

The application images declare non-root runtime users; Redis drops to its `redis` account and the Qdrant image runs as UID/GID 10001. The official MySQL entrypoint needs root for initial volume setup, then runs `mysqld` as its dedicated `mysql` account. Before reusing a Qdrant storage volume created by an earlier root-running image, back it up and perform a controlled ownership migration to UID/GID 10001; do not delete the volume as a shortcut.

## 4. Build and deploy

### EC2 Compose pilot

1. Create an ECR repository for each service image, an EC2 instance role with least-privilege ECR pull and Systems Manager access, and an ALB/target group with `/healthz` health checks.
2. Install Docker Engine and the Compose plugin on Amazon Linux 2023. Keep the instance in private subnets and allow its application port only from the ALB security group.
3. Build from the repository root so each Docker build context uses the included Dockerfile:

   ```sh
   docker compose -f docker-compose.prod.yml build
   docker compose -f docker-compose.prod.yml config --quiet
   ```

4. On the CI/deployment runner, set `IMAGE_REGISTRY` to the ECR registry hostname and `IMAGE_TAG` to the release identifier, authenticate Docker to ECR, then build and push the named images:

   ```sh
   aws ecr get-login-password --region "$AWS_REGION" |
     docker login --username AWS --password-stdin "$IMAGE_REGISTRY"
   docker compose -f docker-compose.prod.yml build
   docker compose -f docker-compose.prod.yml push
   ```

   Pin base images to reviewed digests for a release. Store the Compose file and its non-secret settings in a controlled deployment location, together with the mounted `infra/mysql/init.sql` and `infra/redis/redis.conf` files.
5. On EC2, authenticate with its ECR pull role, fetch the immutable images, inject the required variables from Secrets Manager, then start without rebuilding:

   ```sh
   docker compose -f docker-compose.prod.yml pull
   docker compose -f docker-compose.prod.yml up -d --no-build
   docker compose -f docker-compose.prod.yml ps
   ```

6. Wait for healthy status; check `docker compose -f docker-compose.prod.yml logs --tail=200 backend ai-service frontend mysql redis qdrant` before directing ALB traffic to the new revision. Restrict command output and log access because diagnostics can reveal configuration.
7. Enable ALB access logs and host/container log forwarding before launch. Use a rolling replacement procedure and retain the prior image tags for rollback.

### ECS with managed services

1. Build and scan the three application images (frontend, backend, AI service), then push immutable tags to ECR.
2. Create RDS MySQL and ElastiCache Redis in private subnets; enable encryption, backups, Multi-AZ/failover as required, maintenance windows, and monitoring. Create separate least-privilege database users.
3. Create ECS task definitions with non-root users, read-only root filesystems where supported, bounded CPU/memory, secrets references, CloudWatch log groups, and container health checks. Do not include Compose-only MySQL/Redis services when using managed products.
4. Set service discovery/private DNS for inter-service calls; keep the frontend-to-backend route same-origin via Nginx. Ensure FastAPI and Spring Boot can resolve only the private backend/cache/database endpoints and configured model endpoint.
5. Create ECS services across private subnets and attach the frontend service to the ALB target group. Configure deployment circuit breakers/automatic rollback and autoscaling only after database pool and Redis capacity are sized.
6. Run Flyway migrations through a controlled release task or the backend startup identity with DDL permissions limited to rollout. Separate the runtime DB identity from the migration identity where the deployment process supports it.

## 5. Logs, metrics, and alerts

- Send frontend, Spring Boot, FastAPI, Redis, Qdrant, and MySQL/RDS logs to CloudWatch Logs with retention, encryption, and access controls. Prefer structured JSON logs and correlation/request IDs.
- Enable RDS and ElastiCache metrics/log exports; enable ALB access logs and CloudTrail for control-plane auditing.
- Create alarms for ALB 5xx/latency/healthy-host count, ECS task restarts and CPU/memory, Spring/FastAPI health failures, RDS storage/connections/failover, Redis memory/evictions/connections, and Qdrant disk usage.
- Do not log bearer tokens, model API keys, database passwords, internal service tokens, full request bodies, or unredacted authorization headers. Review log retention and data residency requirements.
- Use AWS Distro for OpenTelemetry or an approved collector for traces/metrics; keep collector endpoints private and validate that trace attributes do not contain secrets or user payloads.

## 6. Post-deployment smoke checklist

Run the read-only checks from a controlled runner that can reach the ALB. For FastAPI internal checks, run the verifier from inside the private application network and set `AI_SERVICE_URL` to its private address.

The verifier checks deterministic cache-key behavior and the assistant's Redis-backed session read-after-write. For the lower-level response-cache hit/miss, TTL, and invalidation contract, also run `python -m pytest ai-service/tests/test_cache_keys_and_redis.py`.

```sh
python scripts/verify_api.py
```

For staging only, configure a dedicated project, an unused test endpoint, and an editor-level token, then run all stateful checks:

```sh
export API_BASE_URL="https://sentinel.example.com"
export AI_SERVICE_URL="http://ai-service.private:8001"
export SENTINEL_ACCESS_TOKEN="..."
export AI_INTERNAL_TOKEN="..."
export SENTINEL_PROJECT_ID="..."
export SENTINEL_ENDPOINT_ID="..."
export ASSISTANT_CHAT_READY=true
python scripts/verify_api.py --run-stateful
```

Stateful checks write telemetry samples, deliberately trigger an error-burst anomaly, persist a root-cause report and generated suite, and create a Redis-backed assistant session. Do not run them against production data or a live customer endpoint. The script does not invoke generated tests against a target API.

After deploy, confirm:

- [ ] ALB certificate and HTTPS redirect work; only expected hostnames/origins are served.
- [ ] `/healthz`, `/actuator/health`, and FastAPI `/healthz` return healthy responses from approved network locations.
- [ ] Spring API rejects missing/invalid JWTs; internal FastAPI routes reject missing/invalid `X-Sentinel-Internal-Token`.
- [ ] The controlled verifier passes health, validation/auth, anomaly scorer, and cache-key checks; staging stateful checks pass when enabled.
- [ ] MySQL migrations complete and a health/readiness query succeeds; Redis, Qdrant, and model endpoint are reachable privately.
- [ ] Database/cache/vector services have no public IP or public ingress; only the ALB reaches the frontend.
- [ ] CloudWatch logs, alarms, backups, restore procedures, and rollback image tags are confirmed.
- [ ] No secrets appear in task definitions, image layers, frontend assets, logs, or shell history.

## 7. Rollback and recovery

Keep the previous application image digests and deployment configuration. Roll back the ECS service/Compose image tags if health checks fail, error rates increase, or the smoke suite fails. Do not automatically reverse database migrations; use forward-compatible expand/contract migrations and restore from encrypted backups only under an approved recovery procedure. Test RDS point-in-time restore and Qdrant volume/snapshot recovery before production launch.
