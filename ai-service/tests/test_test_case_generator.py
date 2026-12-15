from __future__ import annotations

import unittest
from uuid import uuid4

from pydantic import ValidationError

from app.schemas.testgen import TestCategoryEnum as CategoryEnum
from app.schemas.testgen import TestGenerationRequest as GenerationRequest
from app.test_case_generator import generate_test_suite


class TestCaseGenerator(unittest.TestCase):
    def make_request(self, **overrides: object) -> GenerationRequest:
        values: dict[str, object] = {
            "project_id": uuid4(),
            "endpoint_id": uuid4(),
            "endpoint_name": "List orders",
            "http_method": "GET",
            "target_path": "/v1/orders",
            "headers": {"Accept": "text/plain", "Authorization": "Bearer real-secret"},
            "request_schema": None,
            "response_schema": '{"type":"object","properties":{"items":{"type":"array"}}}',
            "openapi_snippet": None,
        }
        values.update(overrides)
        return GenerationRequest.model_validate(values)

    def test_generates_categories_and_only_marks_bounded_read_only_cases_safe(self) -> None:
        suite = generate_test_suite(self.make_request())

        self.assertEqual(
            {case.category for case in suite.test_cases},
            set(CategoryEnum),
        )
        self.assertNotIn("real-secret", str(suite.model_dump(mode="json")))
        by_name = {case.name: case for case in suite.test_cases}
        self.assertTrue(by_name["GET valid request"].safe_to_execute)
        self.assertTrue(by_name["GET missing credentials"].safe_to_execute)
        self.assertFalse(by_name["GET invalid credential"].safe_to_execute)
        self.assertFalse(by_name["GET rate-limit response observation"].safe_to_execute)
        self.assertIn("curl", by_name["GET valid request"].curl_command)
        self.assertIn("def test_", by_name["GET valid request"].pytest_assertions)
        for case in suite.test_cases:
            with self.subTest(case=case.name):
                compile(case.pytest_assertions, "<generated-pytest>", "exec")

    def test_schema_driven_generation_reads_yaml_without_resolving_refs(self) -> None:
        request = self.make_request(
            http_method="POST",
            request_schema=None,
            response_schema=None,
            openapi_snippet=(
                "openapi: 3.0.0\n"
                "paths:\n"
                "  /v1/orders:\n"
                "    post:\n"
                "      requestBody:\n"
                "        content:\n"
                "          application/json:\n"
                "            schema:\n"
                "              type: object\n"
                  "              required: [orderId]\n"
                "              properties:\n"
                "                orderId:\n"
                "                  type: integer\n"
                "      responses:\n"
                "        '201':\n"
                "          content:\n"
                "            application/json:\n"
                "              schema:\n"
                "                $ref: '#/components/schemas/Order'\n"
            ),
        )
        suite = generate_test_suite(request)
        positive = next(case for case in suite.test_cases if case.category == CategoryEnum.POSITIVE)

        self.assertEqual(positive.request_body, '{"orderId": 1}')
        self.assertFalse(positive.safe_to_execute)
        self.assertIn("body-free", positive.manual_review_reason or "")

    def test_write_idempotency_case_contains_two_manual_replay_requests(self) -> None:
        suite = generate_test_suite(self.make_request(
            http_method="POST",
            request_schema='{"type":"object","required":["id"],"properties":{"id":{"type":"integer"}}}',
            headers={},
        ))
        replay = next(case for case in suite.test_cases if "idempotency replay" in case.name.lower())

        self.assertFalse(replay.safe_to_execute)
        self.assertIn("first_response", replay.pytest_assertions)
        self.assertIn("replay_response", replay.pytest_assertions)
        self.assertIn(" && ", replay.curl_command)

    def test_rejects_external_and_traversal_paths_and_yaml_aliases(self) -> None:
        for path in ("https://example.test/x", "//example.test/x", "/v1/../admin", "/v1/x?q=1"):
            with self.subTest(path=path), self.assertRaises(ValidationError):
                self.make_request(target_path=path)

        request = self.make_request(
            openapi_snippet="openapi: 3.0.0\npaths: &paths {}\nother: *paths\n"
        )
        with self.assertRaises(ValueError):
            generate_test_suite(request)


if __name__ == "__main__":
    unittest.main()
