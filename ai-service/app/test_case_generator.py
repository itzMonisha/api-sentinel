from __future__ import annotations

import json
import re
import shlex
from typing import Any

import yaml

from app.schemas.testgen import (
    AssertionSpec,
    AssertionTypeEnum,
    GeneratedTestCaseSpec,
    GeneratedTestSuiteSchema,
    TestCategoryEnum,
    TestGenerationRequest,
)

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
SENSITIVE_HEADER_PARTS = ("authorization", "cookie", "token", "secret", "api-key", "apikey", "password")
HEADER_NAME_RE = re.compile(r"^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$")
YAML_ALIAS_RE = re.compile(r"(^|[\s:])[*&][A-Za-z_][A-Za-z0-9_-]*")


def _parse_document(value: str | None) -> dict[str, Any] | None:
    if not value:
        return None
    try:
        parsed = json.loads(value)
    except json.JSONDecodeError:
        if YAML_ALIAS_RE.search(value):
            raise ValueError("YAML anchors and aliases are not supported")
        try:
            parsed = yaml.safe_load(value)
        except yaml.YAMLError as exc:
            raise ValueError("OpenAPI and schema documents must be valid JSON or YAML") from exc
    return parsed if isinstance(parsed, dict) else None


def _schema_from_openapi(
    document: dict[str, Any] | None,
    path: str,
    method: str,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    if not document:
        return None, None
    paths = document.get("paths")
    if not isinstance(paths, dict):
        return None, None
    path_item = paths.get(path)
    if not isinstance(path_item, dict):
        return None, None
    operation = path_item.get(method.lower(), {})
    if not isinstance(operation, dict):
        return None, None

    request_body = operation.get("requestBody")
    content = request_body.get("content") if isinstance(request_body, dict) else None
    json_content = content.get("application/json") if isinstance(content, dict) else None
    request_schema = json_content.get("schema") if isinstance(json_content, dict) else None
    responses = operation.get("responses") or {}
    if not isinstance(responses, dict):
        return request_schema if isinstance(request_schema, dict) else None, None
    success_codes = sorted(
        (code for code in responses if str(code).startswith("2")),
        key=str,
    )
    response_schema = None
    for code in success_codes:
        response = responses[code]
        response_content = response.get("content") if isinstance(response, dict) else None
        response_json = response_content.get("application/json") if isinstance(response_content, dict) else None
        response_schema = response_json.get("schema") if isinstance(response_json, dict) else None
        if response_schema:
            break
    return (
        request_schema if isinstance(request_schema, dict) else None,
        response_schema if isinstance(response_schema, dict) else None,
    )


def _sample_value(schema: dict[str, Any] | None, depth: int = 0) -> Any:
    if not schema or depth > 5:
        return {}
    for union_key in ("oneOf", "anyOf", "allOf"):
        variants = schema.get(union_key)
        if isinstance(variants, list) and variants:
            return _sample_value(variants[0], depth + 1)

    enum_values = schema.get("enum")
    if isinstance(enum_values, list) and enum_values:
        return enum_values[0]
    schema_type = schema.get("type")
    if schema_type == "object" or isinstance(schema.get("properties"), dict):
        properties = schema.get("properties") or {}
        required = schema.get("required")
        property_names = required if isinstance(required, list) else []
        return {
            key: _sample_value(properties.get(key), depth + 1)
            for key in property_names[:20]
            if isinstance(key, str)
        }
    if schema_type == "array":
        return [_sample_value(schema.get("items") or {}, depth + 1)]
    if schema_type == "integer":
        minimum = schema.get("minimum", 1)
        value = max(1, int(minimum)) if isinstance(minimum, (int, float)) else 1
        maximum = schema.get("maximum")
        return min(value, int(maximum)) if isinstance(maximum, (int, float)) else value
    if schema_type == "number":
        minimum = schema.get("minimum", 1)
        value = max(1.0, float(minimum)) if isinstance(minimum, (int, float)) else 1.0
        maximum = schema.get("maximum")
        return min(value, float(maximum)) if isinstance(maximum, (int, float)) else value
    if schema_type == "boolean":
        return True
    if schema_type == "null":
        return None
    if schema_type == "string":
        if schema.get("format") == "email":
            return "user@example.test"
        if schema.get("format") == "date-time":
            return "2026-01-01T00:00:00Z"
        min_length = schema.get("minLength", 1)
        max_length = schema.get("maxLength", 128)
        min_length = min(128, int(min_length)) if isinstance(min_length, (int, float)) else 1
        max_length = max(0, int(max_length)) if isinstance(max_length, (int, float)) else 128
        return ("example" + "x" * min(128, max(0, min_length - 7)))[:max_length]
    return {}


def _response_assertions(response_schema: dict[str, Any] | None) -> list[AssertionSpec]:
    assertions = [
        AssertionSpec(type=AssertionTypeEnum.STATUS_CODE_IN_RANGE, expected="200-299"),
        AssertionSpec(type=AssertionTypeEnum.RESPONSE_TIME_BELOW, expected="5000"),
    ]
    properties = (response_schema or {}).get("properties") or {}
    if properties:
        first_property = next(iter(properties))
        assertions.append(
            AssertionSpec(
                type=AssertionTypeEnum.JSON_FIELD_EXISTS,
                target=first_property,
                expected="exists",
            )
        )
    else:
        assertions.append(
            AssertionSpec(
                type=AssertionTypeEnum.CONTENT_TYPE_MATCHES,
                target="Content-Type",
                expected="application/json",
            )
        )
    return assertions


def _py_literal(value: Any) -> str:
    return json.dumps(value, ensure_ascii=True)


def _pytest_assertions(assertions: list[AssertionSpec]) -> str:
    lines: list[str] = []
    for assertion in assertions:
        if assertion.type == AssertionTypeEnum.STATUS_CODE_IN_RANGE:
            low, high = (int(value) for value in assertion.expected.split("-", 1))
            lines.append(f"assert {low} <= response.status_code <= {high}")
        elif assertion.type == AssertionTypeEnum.STATUS_CODE_EQUALS:
            lines.append(f"assert response.status_code == {int(assertion.expected)}")
        elif assertion.type == AssertionTypeEnum.RESPONSE_TIME_BELOW:
            lines.append(
                "assert response.elapsed.total_seconds() * 1000 <= "
                f"{int(assertion.expected)}"
            )
        elif assertion.type == AssertionTypeEnum.HEADER_EXISTS:
            lines.append(f"assert {_py_literal(assertion.target or '')} in response.headers")
        elif assertion.type == AssertionTypeEnum.CONTENT_TYPE_MATCHES:
            lines.append(
                "assert "
                f"{_py_literal(assertion.expected.lower())} in "
                "response.headers.get('content-type', '').lower()"
            )
        elif assertion.type == AssertionTypeEnum.JSON_FIELD_EXISTS:
            field_path = (assertion.target or "").replace("/", ".").split(".")
            expression = "response.json()"
            for field in filter(None, field_path):
                expression += f"[{_py_literal(field)}]"
            lines.append(f"assert {expression} is not None")
        elif assertion.type == AssertionTypeEnum.OPENAPI_SCHEMA_MATCH:
            lines.append("# Validate response.json() against the supplied OpenAPI schema.")
    return "\n".join(lines)


def _curl_command(case: GeneratedTestCaseSpec) -> str:
    url = f'"${{API_BASE_URL}}"{shlex.quote(case.target_path)}'
    parts = ["curl --silent --show-error", "--request", shlex.quote(case.http_method.value), "--url", url]
    for name, value in case.headers.items():
        parts.extend(["--header", shlex.quote(f"{name}: {value}")])
    for name, value in case.query_params.items():
        parts.extend(["--get", "--data-urlencode", shlex.quote(f"{name}={value}")])
    if case.request_body is not None:
        parts.extend(["--data-raw", shlex.quote(case.request_body)])
    command = " ".join(parts)
    if "idempotency replay" in case.name.lower():
        return f"{command} && {command}"
    return command


def _pytest_code(case: GeneratedTestCaseSpec) -> str:
    request = (
        f"response = httpx.request({_py_literal(case.http_method.value)}, "
        f"BASE_URL + {_py_literal(case.target_path)}, "
        f"params={_py_literal(case.query_params)}, "
        f"headers={_py_literal(case.headers)}"
    )
    if case.request_body is not None:
        request += f", content={_py_literal(case.request_body)}"
    request += ")"
    test_name = re.sub(r"[^a-z0-9_]+", "_", case.name.lower()).strip("_") or "generated_case"
    if "idempotency replay" in case.name.lower():
        expression = request.split(" = ", 1)[1]
        request_lines = [
            f"    first_response = {expression}",
            f"    replay_response = {expression}",
            "    assert replay_response.status_code == first_response.status_code",
            "    assert replay_response.content == first_response.content",
            "    response = first_response",
        ]
    else:
        request_lines = [f"    {request}"]
    return "\n".join([
        "import os",
        "import httpx",
        "",
        'BASE_URL = os.environ.get("API_BASE_URL", "http://localhost:8080")',
        "",
        f"def test_{test_name}():",
        *request_lines,
        *[f"    {line}" for line in _pytest_assertions(case.assertions).splitlines()],
    ])


def _make_case(
    *,
    name: str,
    category: TestCategoryEnum,
    method: str,
    path: str,
    assertions: list[AssertionSpec],
    rationale: str,
    body: str | None = None,
    headers: dict[str, str] | None = None,
    query: dict[str, str] | None = None,
    explicit_manual_reason: str | None = None,
) -> GeneratedTestCaseSpec:
    effective_headers = headers or {}
    if body is not None and not any(name.lower() == "content-type" for name in effective_headers):
        effective_headers = {**effective_headers, "Content-Type": "application/json"}
    unsafe_headers = any(
        any(part in name.lower() for part in SENSITIVE_HEADER_PARTS)
        for name in effective_headers
    )
    is_safe = (
        method in SAFE_METHODS
        and body is None
        and not unsafe_headers
        and explicit_manual_reason is None
    )
    case = GeneratedTestCaseSpec(
        name=name,
        category=category,
        http_method=method,
        target_path=path,
        headers=effective_headers,
        query_params=query or {},
        request_body=body,
        assertions=assertions,
        rationale=rationale,
        safe_to_execute=is_safe,
        manual_review_reason=(
            explicit_manual_reason
            or (
                "MCP execution is limited to body-free GET, HEAD, and OPTIONS requests."
                if not is_safe
                else None
            )
        ),
    )
    case.curl_command = _curl_command(case)
    case.pytest_assertions = _pytest_code(case)
    return case


def generate_test_suite(request: TestGenerationRequest) -> GeneratedTestSuiteSchema:
    """Generate bounded test specifications and mark only read-only cases runnable via MCP."""
    openapi = _parse_document(request.openapi_snippet)
    openapi_request, openapi_response = _schema_from_openapi(
        openapi, request.target_path, request.http_method.value
    )
    request_schema = _parse_document(request.request_schema) or openapi_request
    response_schema = _parse_document(request.response_schema) or openapi_response

    safe_headers: dict[str, str] = {}
    for name in request.headers:
        if not HEADER_NAME_RE.fullmatch(name):
            continue
        lower = name.lower()
        if any(part in lower for part in SENSITIVE_HEADER_PARTS):
            continue
        if lower == "accept":
            safe_headers[name] = "application/json"
        elif lower == "content-type":
            safe_headers[name] = "application/json"

    method = request.http_method.value
    path = request.target_path
    body_method = method in {"POST", "PUT", "PATCH"}
    valid_body = json.dumps(_sample_value(request_schema), ensure_ascii=True) if body_method else None
    response_assertions = _response_assertions(response_schema)
    error_assertions = [
        AssertionSpec(
            type=AssertionTypeEnum.STATUS_CODE_IN_RANGE,
            expected="400-499",
        )
    ]
    cases_by_category: dict[TestCategoryEnum, list[GeneratedTestCaseSpec]] = {
        TestCategoryEnum.POSITIVE: [
            _make_case(
                name=f"{method} valid request",
                category=TestCategoryEnum.POSITIVE,
                method=method,
                path=path,
                headers=safe_headers,
                body=valid_body,
                assertions=response_assertions,
                rationale="Use a minimal schema-derived valid request and assert a successful response.",
            )
        ],
        TestCategoryEnum.NEGATIVE: [
            _make_case(
                name=f"{method} invalid or missing required input",
                category=TestCategoryEnum.NEGATIVE,
                method=method,
                path=path,
                headers=safe_headers,
                body="{}" if body_method else None,
                query={} if body_method else {"__sentinel_invalid": ""},
                assertions=error_assertions,
                rationale="Omit required fields or send an invalid query value and expect a client error.",
            )
        ],
        TestCategoryEnum.AUTH: [
            _make_case(
                name=f"{method} missing credentials",
                category=TestCategoryEnum.AUTH,
                method=method,
                path=path,
                body=None,
                assertions=[
                    AssertionSpec(type=AssertionTypeEnum.STATUS_CODE_IN_RANGE, expected="401-403")
                ],
                rationale="Make a single request without credentials and verify the endpoint's access policy.",
            ),
            _make_case(
                name=f"{method} invalid credential",
                category=TestCategoryEnum.AUTH,
                method=method,
                path=path,
                headers={"Authorization": "Bearer {{INVALID_TOKEN}}"},
                assertions=[
                    AssertionSpec(type=AssertionTypeEnum.STATUS_CODE_IN_RANGE, expected="401-403")
                ],
                rationale="Manual-only credential rejection check; placeholder credentials are never sent by MCP.",
                explicit_manual_reason="Credential-mutation checks require explicit manual review.",
            ),
        ],
        TestCategoryEnum.BOUNDARY: [
            _make_case(
                name=f"{method} empty or null input",
                category=TestCategoryEnum.BOUNDARY,
                method=method,
                path=path,
                body="null" if body_method else None,
                query={} if body_method else {"limit": ""},
                assertions=error_assertions,
                rationale="Verify empty or null input is rejected or handled according to the contract.",
            ),
            _make_case(
                name=f"{method} bounded large payload",
                category=TestCategoryEnum.BOUNDARY,
                method=method,
                path=path,
                body=json.dumps({"payload": "x" * 16000}),
                assertions=error_assertions,
                rationale="A single 16 KB boundary sample; do not loop or increase payload size automatically.",
                explicit_manual_reason="Large-payload behavior is manual-only to avoid load or resource stress.",
            ),
            _make_case(
                name=f"{method} rate-limit response observation",
                category=TestCategoryEnum.BOUNDARY,
                method=method,
                path=path,
                assertions=[
                    AssertionSpec(type=AssertionTypeEnum.STATUS_CODE_IN_RANGE, expected="200-499"),
                    AssertionSpec(
                        type=AssertionTypeEnum.HEADER_EXISTS,
                        target="Retry-After",
                        expected="present when throttled",
                    ),
                ],
                rationale="Observe one response only; no request burst or rate-limit bypass is generated.",
                explicit_manual_reason="Rate-limit behavior requires manual coordination; MCP never sends bursts.",
            ),
            _make_case(
                name=f"{method} idempotency replay contract",
                category=TestCategoryEnum.BOUNDARY,
                method=method,
                path=path,
                headers={"Idempotency-Key": "{{UNIQUE_TEST_KEY}}"},
                body=valid_body,
                assertions=[
                    AssertionSpec(
                        type=AssertionTypeEnum.STATUS_CODE_IN_RANGE,
                        expected="200-299",
                    )
                ],
                rationale="Manual contract check for replaying the same idempotency key on an idempotent write.",
                explicit_manual_reason="Idempotency replay can mutate server state and is never executed via MCP.",
            ),
        ],
        TestCategoryEnum.CONTRACT: [
            _make_case(
                name=f"{method} response contract",
                category=TestCategoryEnum.CONTRACT,
                method=method,
                path=path,
                headers=safe_headers,
                body=valid_body,
                assertions=response_assertions,
                rationale="Check successful status, response time, and available response schema fields.",
            )
        ],
    }

    selected_cases = [
        case
        for category in request.categories
        for case in cases_by_category[category]
    ][:request.max_cases]
    if not selected_cases:
        raise ValueError("No test cases were generated for the selected categories")
    return GeneratedTestSuiteSchema(
        project_id=request.project_id,
        endpoint_id=request.endpoint_id,
        title=f"{request.endpoint_name} generated tests",
        generation_strategy="OPENAPI_AND_RISK",
        test_cases=selected_cases,
        model_used="schema-driven-test-synthesizer",
        rationale=(
            "Cases are synthesized from the endpoint definition and schemas. "
            "Only body-free GET/HEAD/OPTIONS cases are eligible for bounded MCP execution."
        ),
    )
