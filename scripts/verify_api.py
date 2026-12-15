#!/usr/bin/env python3
"""Reproducible smoke and contract checks for API Sentinel."""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from typing import Any, Callable


API_BASE_URL = os.getenv("API_BASE_URL", "http://localhost").rstrip("/")
AI_SERVICE_URL = os.getenv("AI_SERVICE_URL", "").rstrip("/")
ACCESS_TOKEN = os.getenv("SENTINEL_ACCESS_TOKEN", "").strip()
INTERNAL_TOKEN = os.getenv("AI_INTERNAL_TOKEN", "").strip()
PROJECT_ID = os.getenv("SENTINEL_PROJECT_ID", "").strip()
ENDPOINT_ID = os.getenv("SENTINEL_ENDPOINT_ID", "").strip()
PLACEHOLDER_UUID = "00000000-0000-0000-0000-000000000001"

passed = 0
failed = 0
skipped = 0


def request_json(
    method: str,
    url: str,
    *,
    token: str = "",
    internal_token: str = "",
    body: dict[str, Any] | None = None,
) -> tuple[int, Any]:
    headers = {"Accept": "application/json"}
    if token:
        normalized_token = token[7:] if token.lower().startswith("bearer ") else token
        headers["Authorization"] = f"Bearer {normalized_token}"
    if internal_token:
        headers["X-Sentinel-Internal-Token"] = internal_token

    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=90) as response:
            status = response.status
            raw = response.read()
    except urllib.error.HTTPError as error:
        status = error.code
        raw = error.read()

    if not raw:
        return status, None
    try:
        return status, json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return status, raw.decode("utf-8", errors="replace")


def check(name: str, action: Callable[[], None]) -> None:
    global passed, failed
    try:
        action()
        passed += 1
        print(f"PASS  {name}")
    except Exception as error:  # noqa: BLE001 - report each independent check
        failed += 1
        print(f"FAIL  {name}: {error}")


def skip(name: str, reason: str) -> None:
    global skipped
    skipped += 1
    print(f"SKIP  {name}: {reason}")


def expect_status(actual: int, *expected: int) -> None:
    if actual not in expected:
        raise AssertionError(f"expected HTTP {expected}, got HTTP {actual}")


def api_request(
    method: str,
    path: str,
    *,
    token: str = "",
    body: dict[str, Any] | None = None,
) -> tuple[int, Any]:
    return request_json(method, f"{API_BASE_URL}{path}", token=token, body=body)


def ai_request(
    method: str,
    path: str,
    *,
    body: dict[str, Any] | None = None,
    query: dict[str, str] | None = None,
) -> tuple[int, Any]:
    suffix = f"?{urllib.parse.urlencode(query)}" if query else ""
    return request_json(
        method,
        f"{AI_SERVICE_URL}{path}{suffix}",
        internal_token=INTERNAL_TOKEN,
        body=body,
    )


def data_of(response: Any) -> dict[str, Any]:
    if not isinstance(response, dict) or not isinstance(response.get("data"), dict):
        raise AssertionError("response did not contain an object at 'data'")
    return response["data"]


def run_read_only_checks() -> None:
    def verify_spring_actuator() -> None:
        status, response = request_json("GET", f"{API_BASE_URL}/actuator/health")
        expect_status(status, 200)
        if not isinstance(response, dict) or response.get("status") != "UP":
            raise AssertionError(f"actuator is not UP: {response}")

    def verify_spring_api_health() -> None:
        status, response = api_request("GET", "/api/v1/health")
        expect_status(status, 200)
        if data_of(response).get("status") != "UP":
            raise AssertionError(f"API health is not UP: {response}")

    check("Spring Boot actuator health", verify_spring_actuator)
    check("Spring Boot API health", verify_spring_api_health)
    if AI_SERVICE_URL:
        def verify_ai_health() -> None:
            status, _ = request_json("GET", f"{AI_SERVICE_URL}/healthz")
            expect_status(status, 200)

        def verify_ai_readiness() -> None:
            status, response = request_json("GET", f"{AI_SERVICE_URL}/readyz")
            expect_status(status, 200)
            if not isinstance(response, dict) or response.get("status") != "READY":
                raise AssertionError(f"FastAPI dependencies are not ready: {response}")

        check("FastAPI liveness", verify_ai_health)
        check("FastAPI Redis readiness", verify_ai_readiness)
    else:
        skip("FastAPI liveness", "set AI_SERVICE_URL to a private/reachable FastAPI URL")

    check("Protected profile rejects missing token", lambda: expect_status(
        api_request("GET", "/api/v1/auth/me")[0], 401, 403
    ))
    check("Protected profile rejects invalid token", lambda: expect_status(
        api_request("GET", "/api/v1/auth/me", token="not-a-valid-jwt")[0], 401, 403
    ))

    project_id = PROJECT_ID or PLACEHOLDER_UUID
    endpoint_id = ENDPOINT_ID or PLACEHOLDER_UUID
    project_path = f"/api/v1/projects/{project_id}"

    check("Protected anomalies list rejects missing token", lambda: expect_status(
        api_request("GET", f"{project_path}/anomalies")[0], 401, 403
    ))
    if ACCESS_TOKEN:
        check("Telemetry rejects a missing endpoint ID", lambda: expect_status(
            api_request(
                "POST",
                f"{project_path}/telemetry/samples",
                token=ACCESS_TOKEN,
                body={},
            )[0],
            400,
            422,
        ))
        check("Root-cause analysis rejects a missing target", lambda: expect_status(
            api_request(
                "POST",
                f"{project_path}/root-cause/analyze",
                token=ACCESS_TOKEN,
                body={},
            )[0],
            400,
            422,
        ))
        check("Test generation rejects maxCases outside range", lambda: expect_status(
            api_request(
                "POST",
                f"{project_path}/endpoints/{endpoint_id}/generated-test-suites",
                token=ACCESS_TOKEN,
                body={"maxCases": 0},
            )[0],
            400,
            422,
        ))
        check("Assistant rejects a blank message", lambda: expect_status(
            api_request(
                "POST",
                f"{project_path}/assistant/chat",
                token=ACCESS_TOKEN,
                body={"message": "   "},
            )[0],
            400,
            422,
        ))
    else:
        skip("Authenticated validation checks", "set SENTINEL_ACCESS_TOKEN")

    if not AI_SERVICE_URL or not INTERNAL_TOKEN:
        skip("FastAPI auth, anomaly scoring, and cache-key checks",
             "set AI_SERVICE_URL and AI_INTERNAL_TOKEN; keep this URL private")
        return

    check("FastAPI internal route rejects missing token", lambda: expect_status(
        request_json(
            "POST",
            f"{AI_SERVICE_URL}/internal/v1/ai/anomalies/score",
            body={},
        )[0],
        401,
    ))
    check("Anomaly scorer rejects invalid payload", lambda: expect_status(
        ai_request("POST", "/internal/v1/ai/anomalies/score", body={})[0], 422
    ))

    score_payload = {
        "project_id": PROJECT_ID or PLACEHOLDER_UUID,
        "endpoint_id": ENDPOINT_ID or PLACEHOLDER_UUID,
        "observed_latency_ms": 100,
        "observed_status_code": 200,
        "probe_success": True,
        "recent_latencies_ms": [95, 98, 100, 102, 105, 99, 101],
    }

    def verify_normal_anomaly_score() -> None:
        status, response = ai_request(
            "POST", "/internal/v1/ai/anomalies/score", body=score_payload
        )
        expect_status(status, 200)
        if data_of(response).get("is_anomalous") is not False:
            raise AssertionError("normal traffic was marked anomalous")

    check("Anomaly scorer accepts normal traffic", verify_normal_anomaly_score)

    def verify_latency_anomaly_score() -> None:
        payload = {**score_payload, "observed_latency_ms": 8000}
        status, response = ai_request(
            "POST", "/internal/v1/ai/anomalies/score", body=payload
        )
        expect_status(status, 200)
        if data_of(response).get("is_anomalous") is not True:
            raise AssertionError("latency spike was not marked anomalous")

    check("Anomaly scorer detects a latency spike", verify_latency_anomaly_score)

    def get_cache_key(scope: str, param: str) -> str:
        status, response = ai_request(
            "GET",
            "/internal/v1/ai/cache/key-preview",
            query={"namespace": "verify-api", "scope": scope, "param": param},
        )
        expect_status(status, 200)
        key = data_of(response).get("cache_key")
        if not isinstance(key, str) or not key:
            raise AssertionError("cache key was absent")
        return key

    def verify_cache_key_contract() -> None:
        first = get_cache_key("scope-a", "same-value")
        repeat = get_cache_key("scope-a", "same-value")
        different_scope = get_cache_key("scope-b", "same-value")
        different_parameter = get_cache_key("scope-a", "other-value")
        if first != repeat:
            raise AssertionError("identical cache inputs produced different keys")
        if first == different_scope or first == different_parameter:
            raise AssertionError("different cache inputs collided")

    check("Cache-key determinism and scope isolation", verify_cache_key_contract)


def run_stateful_checks() -> None:
    if not ACCESS_TOKEN or not PROJECT_ID or not ENDPOINT_ID:
        skip("Stateful feature checks",
             "set SENTINEL_ACCESS_TOKEN, SENTINEL_PROJECT_ID, and SENTINEL_ENDPOINT_ID")
        return

    project_path = f"/api/v1/projects/{PROJECT_ID}"

    def telemetry_sample(status_code: int, latency_ms: int, timestamp_ms: int) -> tuple[int, Any]:
        return api_request(
            "POST",
            f"{project_path}/telemetry/samples",
            token=ACCESS_TOKEN,
            body={
                "endpointId": ENDPOINT_ID,
                "statusCode": status_code,
                "latencyMs": latency_ms,
                "timestampMs": timestamp_ms,
                "traceId": f"verify-{uuid.uuid4().hex[:16]}",
                "errorMessage": "verification error sample" if status_code >= 400 else None,
            },
        )

    def verify_error_surge_detection() -> None:
        now_ms = time.time_ns() // 1_000_000
        baseline_start = now_ms - 20 * 60 * 1000
        for index in range(5):
            status, response = telemetry_sample(200, 100, baseline_start + index * 1000)
            expect_status(status, 200)
            if data_of(response).get("accepted") is not True:
                raise AssertionError("baseline telemetry sample was not accepted")

        last_response: Any = None
        for index in range(5):
            status, last_response = telemetry_sample(500, 150, now_ms - 2000 + index * 100)
            expect_status(status, 200)
        result = data_of(last_response)
        if result.get("is_anomalous") is not True or result.get("anomaly_type") != "ERROR_BURST":
            raise AssertionError(f"expected ERROR_BURST, received {result}")
        if not result.get("anomaly_id"):
            raise AssertionError("detected anomaly was not persisted")

    check("Telemetry pipeline detects and persists an error surge",
          verify_error_surge_detection)

    def verify_root_cause_persistence() -> None:
        status, response = api_request(
            "POST",
            f"{project_path}/root-cause/analyze",
            token=ACCESS_TOKEN,
            body={
                "endpointId": ENDPOINT_ID,
                "failureSummary": "Smoke-test failure: intermittent upstream timeout",
            },
        )
        expect_status(status, 200)
        data = data_of(response)
        report = data.get("report")
        if not isinstance(report, dict) or not report.get("id"):
            raise AssertionError("root-cause response did not include a persisted report ID")

        report_id = report["id"]
        get_status, stored = api_request(
            "GET",
            f"{project_path}/root-cause-reports/{report_id}",
            token=ACCESS_TOKEN,
        )
        expect_status(get_status, 200)
        if data_of(stored).get("id") != report_id:
            raise AssertionError("persisted root-cause report could not be read back")

    check("Root-cause report generation and persistence", verify_root_cause_persistence)

    def verify_test_suite_persistence() -> None:
        status, response = api_request(
            "POST",
            f"{project_path}/endpoints/{ENDPOINT_ID}/generated-test-suites",
            token=ACCESS_TOKEN,
            body={
                "categories": ["POSITIVE", "NEGATIVE", "AUTH", "BOUNDARY", "CONTRACT"],
                "maxCases": 5,
            },
        )
        expect_status(status, 201)
        suite = data_of(response)
        if not suite.get("id") or not suite.get("testCases"):
            raise AssertionError("generated suite did not contain an ID and test cases")
        get_status, stored = api_request(
            "GET",
            f"{project_path}/generated-test-suites/{suite['id']}",
            token=ACCESS_TOKEN,
        )
        expect_status(get_status, 200)
        if data_of(stored).get("id") != suite["id"]:
            raise AssertionError("generated suite could not be read back")

    check("Test generation and suite persistence", verify_test_suite_persistence)

    def verify_assistant_chat_and_session() -> None:
        status, response = api_request(
            "POST",
            f"{project_path}/assistant/chat",
            token=ACCESS_TOKEN,
            body={
                "message": "For verification, reply with a short status summary. Do not execute tools.",
                "endpointId": ENDPOINT_ID,
            },
        )
        expect_status(status, 200)
        assistant = data_of(response)
        session_id = assistant.get("session_id")
        if not session_id or not assistant.get("message"):
            raise AssertionError("assistant response did not contain a session ID and message")

        get_status, session = api_request(
            "GET",
            f"{project_path}/assistant/sessions/{session_id}",
            token=ACCESS_TOKEN,
        )
        expect_status(get_status, 200)
        stored = data_of(session)
        if stored.get("session_id") != session_id or len(stored.get("messages", [])) < 2:
            raise AssertionError("assistant conversation was not retained in session memory")

    if os.getenv("CHAT_LLM_BASE_URL") or os.getenv("ASSISTANT_CHAT_READY") == "true":
        check("Developer chat and Redis session-memory round trip",
              verify_assistant_chat_and_session)
    else:
        skip("Developer chat and Redis session-memory round trip",
             "set ASSISTANT_CHAT_READY=true after configuring the model endpoint")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--run-stateful",
        action="store_true",
        help="create telemetry observations, anomalies, root-cause reports, and test suites; staging only",
    )
    args = parser.parse_args()

    print(f"API base: {API_BASE_URL}")
    print(f"AI service checks: {'enabled' if AI_SERVICE_URL else 'not configured'}")
    run_read_only_checks()
    if args.run_stateful:
        run_stateful_checks()
    else:
        skip("Stateful feature checks", "pass --run-stateful to create persistent verification data")

    print(f"\nResult: {passed} passed, {failed} failed, {skipped} skipped")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
