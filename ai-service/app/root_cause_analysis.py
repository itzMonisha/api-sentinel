from __future__ import annotations

import hashlib
import math
import re
from collections import Counter
from typing import Any
from uuid import UUID

TOKEN_RE = re.compile(r"[a-z0-9_]+")
VECTOR_SIZE = 256

OPERATIONAL_GUIDES: list[dict[str, Any]] = [
    {
        "id": "guide-upstream-timeout",
        "category": "UPSTREAM_TIMEOUT",
        "title": "Upstream dependency timeouts",
        "content": "Look for timeout and connection reset events, then check upstream health and network latency. Set connect/read timeouts explicitly, use bounded retries with jitter, and enforce an overall request deadline.",
        "metadata": {"scope": "global", "source_type": "RUNBOOK"},
    },
    {
        "id": "guide-database-contention",
        "category": "DATABASE_CONTENTION",
        "title": "Database lock and slow query investigation",
        "content": "Look for SQL lock waits, slow query duration, pool exhaustion, and transaction contention. Inspect the query plan and indexes, shorten transactions, and tune pool limits only after checking database capacity.",
        "metadata": {"scope": "global", "source_type": "RUNBOOK"},
    },
    {
        "id": "guide-auth-config-drift",
        "category": "AUTH_CONFIG_DRIFT",
        "title": "Authentication and configuration drift",
        "content": "Repeated 401 or 403 responses suggest expired credentials, changed scopes, mismatched issuer or audience, or environment configuration drift. Verify secret rotation, token claims, and configuration source without logging credentials.",
        "metadata": {"scope": "global", "source_type": "RUNBOOK"},
    },
    {
        "id": "guide-rate-limit",
        "category": "RATE_LIMIT",
        "title": "Rate limiting and throttling",
        "content": "HTTP 429 and Retry-After headers indicate throttling. Compare request volume with quota, identify retry amplification, honor Retry-After, and use bounded exponential backoff with jitter.",
        "metadata": {"scope": "global", "source_type": "RUNBOOK"},
    },
]

CAUSE_RULES: tuple[dict[str, Any], ...] = (
    {
        "category": "UPSTREAM_TIMEOUT",
        "title": "Upstream dependency timeout",
        "terms": ("timeout", "timed out", "connection reset", "upstream", "gateway timeout", "http 504"),
        "fixes": [
            "Set explicit connect/read timeouts and an overall deadline for the upstream call.",
            "Add bounded retries with exponential backoff and jitter; retry only idempotent operations.",
            "Check upstream health and connection-pool saturation before increasing timeout values.",
        ],
        "diff": "--- a/application.yml\n+++ b/application.yml\n@@\n+upstream:\n+  connect-timeout: 2s\n+  read-timeout: 5s\n+  retry:\n+    max-attempts: 3\n+    backoff: 200ms",
    },
    {
        "category": "DATABASE_CONTENTION",
        "title": "Database lock wait or slow query",
        "terms": ("deadlock", "lock wait", "slow query", "query timeout", "connection pool", "sqlstate"),
        "fixes": [
            "Inspect database lock-wait and slow-query logs for the correlated time window.",
            "Review the query plan and add an index only where the plan confirms a scan bottleneck.",
            "Keep transactions short and align connection-pool size with database capacity.",
        ],
        "diff": "--- a/application.yml\n+++ b/application.yml\n@@\n spring:\n+  transaction:\n+    default-timeout: 5s\n+  datasource:\n+    hikari:\n+      connection-timeout: 2000",
    },
    {
        "category": "AUTH_CONFIG_DRIFT",
        "title": "Authentication or configuration drift",
        "terms": ("unauthorized", "forbidden", "http 401", "http 403", "invalid token", "issuer", "audience", "credential"),
        "fixes": [
            "Compare issuer, audience, scopes, and credential versions between the failing service and its last known-good deployment.",
            "Check secret-rotation and environment-variable rollout status; never print secret values.",
            "Add a startup validation for required auth configuration and token claim expectations.",
        ],
        "diff": "--- a/application.yml\n+++ b/application.yml\n@@\n security:\n+  jwt:\n+    issuer: ${JWT_ISSUER:?JWT_ISSUER must be configured}\n+    audience: ${JWT_AUDIENCE:?JWT_AUDIENCE must be configured}",
    },
    {
        "category": "RATE_LIMIT",
        "title": "Rate limiting or retry amplification",
        "terms": ("http 429", "too many requests", "rate limit", "throttl", "retry-after", "quota exceeded"),
        "fixes": [
            "Honor the upstream Retry-After value and identify which client is exceeding its quota.",
            "Use bounded exponential retry with jitter and avoid retrying non-idempotent requests.",
            "Check for retry amplification before changing provider quotas or local rate limits.",
        ],
        "diff": "--- a/client.yml\n+++ b/client.yml\n@@\n retries:\n-  backoff: fixed\n+  backoff: exponential\n+  jitter: true\n+  max-attempts: 3",
    },
)


def _vectorize(text: str) -> list[float]:
    vector = [0.0] * VECTOR_SIZE
    tokens = TOKEN_RE.findall(text.lower())
    counts = Counter(tokens)
    for token, count in counts.items():
        digest = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
        index = int.from_bytes(digest[:4], "big") % VECTOR_SIZE
        sign = 1.0 if digest[4] & 1 else -1.0
        vector[index] += sign * (1.0 + math.log(count))
    norm = math.sqrt(sum(value * value for value in vector))
    return [value / norm for value in vector] if norm else vector


def _cosine(left: list[float], right: list[float]) -> float:
    return sum(a * b for a, b in zip(left, right, strict=True))


def retrieve_relevant_documents(
    query: str,
    project_id: UUID,
    endpoint_id: UUID | None,
    past_incidents: list[dict[str, Any]],
    limit: int = 6,
) -> list[dict[str, Any]]:
    """Cosine retrieve runbooks and resolved fixes after project/endpoint metadata filtering."""
    documents = list(OPERATIONAL_GUIDES)
    for incident in past_incidents:
        metadata = incident.get("metadata") or {}
        incident_project_id = str(metadata.get("project_id", incident.get("project_id", "")))
        incident_endpoint_id = metadata.get("endpoint_id", incident.get("endpoint_id"))
        if incident_project_id != str(project_id):
            continue
        if endpoint_id and incident_endpoint_id and str(incident_endpoint_id) != str(endpoint_id):
            continue
        documents.append({
            "id": str(incident.get("id", "past-incident")),
            "category": str(incident.get("root_cause_category") or "PAST_FIX"),
            "title": str(incident.get("fix_summary") or "Resolved incident"),
            "content": str(incident.get("action_taken") or ""),
            "metadata": {
                **metadata,
                "project_id": incident_project_id,
                "endpoint_id": str(incident_endpoint_id) if incident_endpoint_id else None,
                "source_type": "PAST_FIX",
            },
        })

    query_vector = _vectorize(query)
    ranked = []
    for document in documents:
        metadata = document.get("metadata") or {}
        if metadata.get("scope") != "global" and str(metadata.get("project_id")) != str(project_id):
            continue
        content = f"{document.get('title', '')} {document.get('content', '')}"
        ranked.append((_cosine(query_vector, _vectorize(content)), document))
    ranked.sort(key=lambda result: (-result[0], str(result[1].get("id", ""))))
    return [
        {**document, "similarity": round(score, 4)}
        for score, document in ranked[:max(1, min(limit, 10))]
    ]


def _all_text(context: dict[str, Any], failure_summary: str | None) -> str:
    values = [failure_summary or ""]
    for key in ("logs", "spans", "incident", "anomaly", "request_observations"):
        items = context.get(key)
        if isinstance(items, list):
            values.extend(str(item) for item in items)
        elif items:
            values.append(str(items))
    return " ".join(values).lower()


def correlate_trace_evidence(items: list[dict[str, Any]], trace_id: str | None) -> list[dict[str, Any]]:
    if not trace_id:
        return items
    return [
        item for item in items
        if item.get("trace_id") == trace_id or item.get("correlation_id") == trace_id
    ]


def analyze_root_cause(
    *,
    request: dict[str, Any],
    context: dict[str, Any],
    retrieved_documents: list[dict[str, Any]],
) -> dict[str, Any]:
    """Rank evidence-backed causes; avoid high confidence when correlated context is absent."""
    trace_id = request.get("trace_id")
    logs = correlate_trace_evidence(list(context.get("logs") or []), trace_id)
    spans = correlate_trace_evidence(list(context.get("spans") or []), trace_id)
    observations = correlate_trace_evidence(
        list(context.get("request_observations") or []), trace_id
    )
    evidence_text = _all_text(
        {
            **context,
            "logs": logs,
            "spans": spans,
            "request_observations": observations,
        },
        request.get("failure_summary"),
    )
    evidence_items: list[dict[str, Any]] = []
    seen_records: set[str] = set()
    for source_type, items in (("LOG", logs), ("SPAN", spans), ("REQUEST", observations)):
        for item in items:
            record_id = str(item.get("id") or item.get("span_id") or item.get("trace_id") or "unavailable")
            if record_id in seen_records:
                continue
            seen_records.add(record_id)
            evidence_items.append({
                "source_type": source_type,
                "record_id": record_id,
                "timestamp": item.get("timestamp") or item.get("started_at") or item.get("observed_at"),
                "summary": str(item.get("message") or item.get("operation") or item.get("summary") or item)[:500],
                "trace_id": item.get("trace_id") or item.get("correlation_id"),
                "status": item.get("status") or item.get("status_code"),
                "duration_ms": item.get("duration_ms") or item.get("latency_ms"),
            })

    evidence_count = len(evidence_items)
    candidates = []
    for rule in CAUSE_RULES:
        hits = [term for term in rule["terms"] if term in evidence_text]
        if not hits:
            continue
        supporting_docs = [
            doc for doc in retrieved_documents
            if doc.get("category") == rule["category"] or any(
                term in f"{doc.get('title', '')} {doc.get('content', '')}".lower()
                for term in hits
            )
        ]
        raw_score = min(0.95, 0.42 + 0.13 * len(hits) + 0.08 * min(len(supporting_docs), 2))
        confidence = min(raw_score, 0.62) if evidence_count == 0 else raw_score
        candidate_evidence = [
            item for item in evidence_items
            if any(term in item["summary"].lower() for term in hits)
        ]
        candidates.append({
            "category": rule["category"],
            "title": rule["title"],
            "confidence": round(confidence, 2),
            "matched_signals": hits,
            "supporting_evidence": candidate_evidence[:8],
            "related_documents": [
                {"id": doc.get("id"), "title": doc.get("title"), "similarity": doc.get("similarity")}
                for doc in supporting_docs[:3]
            ],
            "fix_steps": list(rule["fixes"]),
            "fix_diff": rule["diff"],
        })
    candidates.sort(key=lambda candidate: (-candidate["confidence"], candidate["category"]))
    if not candidates:
        candidates.append({
            "category": "INSUFFICIENT_EVIDENCE",
            "title": "Insufficient correlated evidence",
            "confidence": 0.2 if evidence_count else 0.1,
            "matched_signals": [],
            "supporting_evidence": evidence_items[:8],
            "related_documents": [],
            "fix_steps": [
                "Attach a trace/correlation ID and capture the failing request's status, latency, and error message.",
                "Check service logs and upstream dependency health for the incident time window before changing configuration.",
            ],
            "fix_diff": "",
        })
    top = candidates[0]
    return {
        "probable_root_cause": top["title"],
        "summary": (
            f"{top['title']} ranked first with {top['confidence']:.0%} confidence "
            f"from {evidence_count} correlated evidence item(s)."
        ),
        "contributing_factors": candidates,
        "evidence_citations": evidence_items[:25],
        "recommended_remediations": top["fix_steps"],
        "confidence_score": top["confidence"],
        "model_used": "evidence-ranker+hashed-vector-rag",
        "data_completeness": {
            "logs": bool(logs),
            "spans": bool(spans),
            "request_observations": bool(observations),
            "retrieved_documents": len(retrieved_documents),
            "partial_context": not bool(logs and spans),
        },
        "retrieved_documents": retrieved_documents,
        "candidates": candidates,
    }
