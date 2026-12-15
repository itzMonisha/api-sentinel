from __future__ import annotations

import unittest
from uuid import uuid4

import httpx

from app.mcp.backends import HttpSentinelBackendProvider
from app.schemas.mcp import RunApiTestsToolInput


class TestMcpBackend(unittest.IsolatedAsyncioTestCase):
    async def test_parses_spring_camel_case_safe_test_results_and_skips(self) -> None:
        project_id = uuid4()
        suite_id = uuid4()

        async def handler(request: httpx.Request) -> httpx.Response:
            self.assertEqual(request.method, "POST")
            self.assertTrue(request.url.path.endswith("/read-only-tests"))
            self.assertEqual(request.headers["X-Sentinel-Internal-Token"], "test-token")
            return httpx.Response(
                200,
                json={
                    "success": True,
                    "data": {
                        "totalExecuted": 1,
                        "passed": 1,
                        "failed": 0,
                        "skipped": 1,
                        "results": [
                            {
                                "testCaseId": str(uuid4()),
                                "name": "Read-only request",
                                "httpMethod": "GET",
                                "status": "PASSED",
                                "httpStatusCode": 200,
                                "responseTimeMs": 12,
                                "failureReason": None,
                            },
                            {
                                "testCaseId": str(uuid4()),
                                "name": "Manual mutation",
                                "httpMethod": "POST",
                                "status": "SKIPPED",
                                "httpStatusCode": None,
                                "responseTimeMs": 0,
                                "failureReason": "Manual review required",
                            },
                        ],
                    },
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = HttpSentinelBackendProvider(client, "http://spring.test", "test-token")
            result = await provider.run_read_only_api_tests(
                RunApiTestsToolInput(project_id=project_id, suite_id=suite_id)
            )

        self.assertEqual(result.total_executed, 1)
        self.assertEqual(result.passed, 1)
        self.assertEqual(result.skipped, 1)
        self.assertEqual(result.results[1].http_method, "POST")
        self.assertEqual(result.results[1].status, "SKIPPED")


if __name__ == "__main__":
    unittest.main()
