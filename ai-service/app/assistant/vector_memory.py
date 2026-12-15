from __future__ import annotations

from typing import Any
from uuid import NAMESPACE_URL, UUID, uuid5

import httpx

from app.assistant.prompt_safety import sanitize_untrusted_text
from app.root_cause_analysis import VECTOR_SIZE, _vectorize

class QdrantMemoryStore:
    def __init__(
        self,
        http_client: httpx.AsyncClient,
        base_url: str,
        collection: str,
        api_key: str = "",
    ) -> None:
        self._http = http_client
        self._base_url = base_url.rstrip("/")
        self._collection = collection
        self._headers = {"api-key": api_key} if api_key else {}

    async def search_and_index(
        self,
        *,
        project_id: UUID,
        endpoint_id: UUID | None,
        query: str,
        documents: list[dict[str, Any]],
        limit: int = 6,
    ) -> list[dict[str, Any]]:
        await self._ensure_collection()
        points = []
        for document in documents[:100]:
            content = sanitize_untrusted_text(
                f"{document.get('title', '')}\n{document.get('content', '')}",
                max_chars=8000,
            )
            source_id = str(document.get("id", ""))
            if not source_id:
                continue
            metadata = document.get("metadata") or {}
            scoped_project = str(metadata.get("project_id") or document.get("project_id") or project_id)
            if scoped_project != str(project_id):
                continue
            scoped_endpoint = metadata.get("endpoint_id") or document.get("endpoint_id")
            point_id = str(uuid5(NAMESPACE_URL, f"api-sentinel:{project_id}:{document.get('source_type')}:{source_id}"))
            payload = {
                "project_id": str(project_id),
                "endpoint_id": str(scoped_endpoint) if scoped_endpoint else None,
                "source_type": str(document.get("source_type", "MEMORY")),
                "source_id": source_id,
                "title": sanitize_untrusted_text(str(document.get("title", "")), 500),
                "content": content,
            }
            points.append({"id": point_id, "vector": _vectorize(content), "payload": payload})
        if points:
            response = await self._http.put(
                f"{self._base_url}/collections/{self._collection}/points?wait=true",
                headers=self._headers,
                json={"points": points},
                timeout=10.0,
            )
            response.raise_for_status()

        conditions: list[dict[str, Any]] = [
            {"key": "project_id", "match": {"value": str(project_id)}},
        ]
        if endpoint_id:
            conditions.append({
                "should": [
                    {"key": "endpoint_id", "match": {"value": str(endpoint_id)}},
                    {"is_null": {"key": "endpoint_id"}},
                ]
            })
        response = await self._http.post(
            f"{self._base_url}/collections/{self._collection}/points/query",
            headers=self._headers,
            json={
                "query": _vectorize(sanitize_untrusted_text(query, max_chars=8000)),
                "filter": {"must": conditions},
                "limit": max(1, min(limit, 10)),
                "with_payload": True,
            },
            timeout=10.0,
        )
        response.raise_for_status()
        result = response.json().get("result", {})
        points_result = result.get("points", []) if isinstance(result, dict) else []
        ranked: list[dict[str, Any]] = []
        for point in points_result:
            payload = point.get("payload") or {}
            if payload.get("project_id") != str(project_id):
                continue
            if endpoint_id and payload.get("endpoint_id") not in {None, str(endpoint_id)}:
                continue
            ranked.append({
                "id": payload.get("source_id", ""),
                "source_type": payload.get("source_type", "MEMORY"),
                "title": payload.get("title", ""),
                "content": payload.get("content", ""),
                "score": float(point.get("score", 0.0)),
            })
        return ranked

    async def _ensure_collection(self) -> None:
        response = await self._http.get(
            f"{self._base_url}/collections/{self._collection}",
            headers=self._headers,
            timeout=5.0,
        )
        if response.status_code == 200:
            return
        if response.status_code != 404:
            response.raise_for_status()
        create = await self._http.put(
            f"{self._base_url}/collections/{self._collection}",
            headers=self._headers,
            json={"vectors": {"size": VECTOR_SIZE, "distance": "Cosine"}},
            timeout=10.0,
        )
        if create.status_code == 409:
            return
        create.raise_for_status()

