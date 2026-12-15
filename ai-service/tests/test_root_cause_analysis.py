from __future__ import annotations

import unittest
from uuid import uuid4

from app.root_cause_analysis import analyze_root_cause, correlate_trace_evidence, retrieve_relevant_documents
from app.schemas.rca import RootCauseAnalyzeRequest


class TestRootCauseAnalysis(unittest.TestCase):
    def test_trace_correlation_excludes_unrelated_and_deduplicates_request_evidence(self) -> None:
        project_id = uuid4()
        context = {
            "logs": [
                {"id": "request-1", "trace_id": "trace-1", "message": "upstream timeout"},
                {"id": "request-2", "trace_id": "trace-2", "message": "database deadlock"},
            ],
            "spans": [
                {"span_id": "request-1", "trace_id": "trace-1", "operation": "GET /orders"},
                {"span_id": "span-2", "trace_id": "trace-2", "operation": "SQL query"},
            ],
            "request_observations": [
                {"id": "request-1", "trace_id": "trace-1", "status_code": 504},
            ],
        }
        documents = retrieve_relevant_documents("upstream timeout", project_id, None, [])

        result = analyze_root_cause(
            request={"trace_id": "trace-1"},
            context=context,
            retrieved_documents=documents,
        )

        self.assertEqual(len(result["evidence_citations"]), 1)
        self.assertEqual(result["evidence_citations"][0]["record_id"], "request-1")
        self.assertEqual(result["probable_root_cause"], "Upstream dependency timeout")
        self.assertTrue(result["data_completeness"]["logs"])
        self.assertTrue(result["data_completeness"]["spans"])

    def test_trace_without_correlated_logs_or_spans_falls_back_to_insufficient_evidence(self) -> None:
        context = {
            "logs": [{"id": "unrelated", "message": "database lock wait"}],
            "spans": [{"span_id": "unrelated-span", "operation": "SQL query"}],
        }

        result = analyze_root_cause(
            request={"trace_id": "missing-trace"},
            context=context,
            retrieved_documents=[],
        )

        self.assertEqual(result["probable_root_cause"], "Insufficient correlated evidence")
        self.assertEqual(result["evidence_citations"], [])
        self.assertTrue(result["data_completeness"]["partial_context"])

    def test_document_retrieval_filters_resolved_fixes_by_project_and_endpoint(self) -> None:
        project_id = uuid4()
        endpoint_id = uuid4()
        docs = retrieve_relevant_documents(
            "database slow query",
            project_id,
            endpoint_id,
            [
                {
                    "id": "matching",
                    "fix_summary": "Database query timeout",
                    "action_taken": "Added query index",
                    "metadata": {"project_id": str(project_id), "endpoint_id": str(endpoint_id)},
                },
                {
                    "id": "other-endpoint",
                    "fix_summary": "Database lock",
                    "action_taken": "Changed lock policy",
                    "metadata": {"project_id": str(project_id), "endpoint_id": str(uuid4())},
                },
                {
                    "id": "other-project",
                    "fix_summary": "Database lock",
                    "action_taken": "Changed pool size",
                    "metadata": {"project_id": str(uuid4()), "endpoint_id": str(endpoint_id)},
                },
            ],
        )

        fix_ids = {
            document["id"]
            for document in docs
            if document.get("metadata", {}).get("source_type") == "PAST_FIX"
        }
        self.assertEqual(fix_ids, {"matching"})

    def test_analysis_request_requires_a_target(self) -> None:
        with self.assertRaises(ValueError):
            RootCauseAnalyzeRequest(project_id=uuid4())

    def test_correlation_helper_requires_matching_trace_id(self) -> None:
        items = [
            {"id": "match", "trace_id": "wanted"},
            {"id": "missing"},
            {"id": "other", "trace_id": "different"},
        ]
        self.assertEqual(
            [item["id"] for item in correlate_trace_evidence(items, "wanted")],
            ["match"],
        )


if __name__ == "__main__":
    unittest.main()
