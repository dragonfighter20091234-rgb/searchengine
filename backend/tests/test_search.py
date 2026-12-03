from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app


def client(tmp_path: Path) -> TestClient:
    return TestClient(create_app(tmp_path / "test.sqlite3"))


def test_seeded_documents_are_indexed_and_ranked(tmp_path: Path) -> None:
    response = client(tmp_path).get("/api/search", params={"q": "BM25 relevance ranking"})
    assert response.status_code == 200
    body = response.json()
    assert body["total"] >= 1
    assert body["results"][0]["title"] == "Understanding BM25 relevance scoring"
    assert body["results"][0]["score"] > 0
    assert "ranking" in body["results"][0]["matched_terms"]


def test_category_filter_returns_only_matching_documents(tmp_path: Path) -> None:
    response = client(tmp_path).get("/api/search", params={"q": "search filters", "category": "Product"})
    assert response.status_code == 200
    assert all(row["category"] == "Product" for row in response.json()["results"])


def test_document_can_be_indexed_and_removed(tmp_path: Path) -> None:
    api = client(tmp_path)
    added = api.post("/api/documents", json={"title": "Index maintenance notes", "category": "Engineering", "content": "A concise guide to maintaining the document index and checking token frequencies."})
    assert added.status_code == 201
    doc_id = added.json()["id"]
    assert api.get("/api/search", params={"q": "token frequencies"}).json()["results"][0]["id"] == doc_id
    assert api.delete(f"/api/documents/{doc_id}").status_code == 204
    assert api.delete(f"/api/documents/{doc_id}").status_code == 404


def test_suggestions_and_history_are_persisted_and_clearable(tmp_path: Path) -> None:
    api = client(tmp_path)
    api.get("/api/search", params={"q": "accessible search"})
    assert "accessible search" in api.get("/api/suggestions", params={"q": "acce"}).json()["suggestions"]
    assert api.get("/api/history").json()["history"][0]["query"] == "accessible search"
    assert api.delete("/api/history").status_code == 204
    assert api.get("/api/history").json()["history"] == []


def test_duplicate_source_and_invalid_payload_are_rejected(tmp_path: Path) -> None:
    api = client(tmp_path)
    payload = {"title": "A complete useful article", "category": "Research", "content": "This body has enough text to become a small searchable document.", "url": "https://example.com/research"}
    assert api.post("/api/documents", json=payload).status_code == 201
    assert api.post("/api/documents", json=payload).status_code == 409
    assert api.post("/api/documents", json={"title": "x", "category": "R", "content": "short"}).status_code == 422


def test_query_length_is_validated(tmp_path: Path) -> None:
    assert client(tmp_path).get("/api/search", params={"q": "x"}).status_code == 422
