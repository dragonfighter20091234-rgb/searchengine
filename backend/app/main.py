import os
import sqlite3
import time
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import JSONResponse

from .database import connect, initialize
from .models import DocumentCreate, DocumentResponse, SearchResponse
from .ranking import make_snippet, rank_documents, tokenize


def create_app(database_path: Path | None = None) -> FastAPI:
    path = database_path or Path(os.getenv("SEARCHENGINE_DB", "data/searchengine.db"))
    initialize(path)
    app = FastAPI(title="Index/01 Search API", version="1.0.0", description="A small information retrieval lab using BM25 ranking.")

    def documents(db: sqlite3.Connection) -> list[dict[str, Any]]:
        return [dict(row) for row in db.execute("SELECT * FROM documents ORDER BY id DESC")]

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "engine": "bm25"}

    @app.get("/api/filters")
    def filters() -> dict[str, Any]:
        with connect(path) as db:
            categories = [dict(row) for row in db.execute("SELECT category, COUNT(*) AS count FROM documents GROUP BY category ORDER BY category")]
            total = db.execute("SELECT COUNT(*) FROM documents").fetchone()[0]
        return {"total_documents": total, "categories": categories}

    @app.get("/api/documents", response_model=list[DocumentResponse])
    def list_documents() -> list[dict[str, Any]]:
        with connect(path) as db:
            return documents(db)

    @app.post("/api/documents", response_model=DocumentResponse, status_code=201)
    def add_document(payload: DocumentCreate) -> dict[str, Any]:
        with connect(path) as db:
            try:
                cursor = db.execute(
                    "INSERT INTO documents(title, category, content, url) VALUES (?, ?, ?, ?)",
                    (payload.title.strip(), payload.category.strip(), payload.content.strip(), str(payload.url) if payload.url else None),
                )
            except sqlite3.IntegrityError as error:
                raise HTTPException(status_code=409, detail="A document with this source URL is already indexed.") from error
            row = db.execute("SELECT * FROM documents WHERE id = ?", (cursor.lastrowid,)).fetchone()
            return dict(row)

    @app.delete("/api/documents/{document_id}", status_code=204)
    def remove_document(document_id: int) -> None:
        with connect(path) as db:
            deleted = db.execute("DELETE FROM documents WHERE id = ?", (document_id,)).rowcount
        if not deleted:
            raise HTTPException(status_code=404, detail="Document was not found.")

    @app.get("/api/search", response_model=SearchResponse)
    def search(
        q: str = Query(min_length=1, max_length=180),
        category: str | None = Query(default=None, max_length=40),
        year: int | None = Query(default=None, ge=1900, le=2100),
        limit: int = Query(default=20, ge=1, le=50),
    ) -> dict[str, Any]:
        query = q.strip()
        if len(query) < 2:
            raise HTTPException(status_code=422, detail="Enter at least two characters to search.")
        started = time.perf_counter()
        with connect(path) as db:
            all_documents = documents(db)
            db.execute(
                "INSERT INTO search_history(query, searched_at, search_count) VALUES (?, CURRENT_TIMESTAMP, 1) "
                "ON CONFLICT(query) DO UPDATE SET searched_at=CURRENT_TIMESTAMP, search_count=search_count+1",
                (query,),
            )
            db.execute("DELETE FROM search_history WHERE id NOT IN (SELECT id FROM search_history ORDER BY searched_at DESC LIMIT 12)")
        ranked = rank_documents(query, all_documents)
        if category:
            ranked = [entry for entry in ranked if entry[0]["category"].casefold() == category.casefold()]
        if year:
            ranked = [entry for entry in ranked if entry[0]["created_at"][:4] == str(year)]
        results = [
            {
                "id": doc["id"], "title": doc["title"], "category": doc["category"], "url": doc["url"],
                "created_at": doc["created_at"], "score": round(score, 4),
                "snippet": make_snippet(doc["content"], matched), "matched_terms": matched,
            }
            for doc, score, matched in ranked[:limit]
        ]
        return {"query": query, "total": len(ranked), "results": results, "elapsed_ms": round((time.perf_counter() - started) * 1000, 2)}

    @app.get("/api/suggestions")
    def suggestions(q: str = Query(default="", max_length=80)) -> dict[str, list[str]]:
        prefix = q.strip().lower()
        if len(prefix) < 2:
            return {"suggestions": []}
        with connect(path) as db:
            corpus = " ".join(f"{row['title']} {row['content']}" for row in db.execute("SELECT title, content FROM documents"))
            terms = sorted({term for term in tokenize(corpus) if term.startswith(prefix)})
            recent = [row["query"] for row in db.execute("SELECT query FROM search_history ORDER BY searched_at DESC LIMIT 12")]
        query_suggestions = [item for item in recent if item.lower().startswith(prefix)]
        return {"suggestions": list(dict.fromkeys([*query_suggestions, *terms]))[:7]}

    @app.get("/api/history")
    def history() -> dict[str, list[dict[str, Any]]]:
        with connect(path) as db:
            rows = [dict(row) for row in db.execute("SELECT query, searched_at, search_count FROM search_history ORDER BY searched_at DESC LIMIT 12")]
        return {"history": rows}

    @app.delete("/api/history", status_code=204)
    def clear_history() -> None:
        with connect(path) as db:
            db.execute("DELETE FROM search_history")

    @app.exception_handler(sqlite3.Error)
    def database_error(_request: Any, error: sqlite3.Error) -> JSONResponse:
        return JSONResponse(status_code=503, content={"detail": f"Search storage is unavailable: {error}"})

    return app


app = create_app()
