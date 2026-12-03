# Index / 01 — Search Lab

A compact, full-stack search engine for exploring information retrieval. Index a small document library, try keyword search ranked with BM25, inspect why a result matched, and narrow the collection by category or year.

![Index / 01 search dashboard](docs/screenshots/searchengine-dashboard.png)

## Features

- SQLite-backed document indexing with create, list, and delete operations.
- Case-insensitive tokenization, stop-word removal, and BM25 relevance ranking.
- Search snippets, matched-term highlights, and relevance scores.
- Prefix suggestions from indexed terms plus the recent query history.
- Category and year filters, a 12-query history, and clear-history control.
- React interface with responsive layout, keyboard search shortcut, accessible labels, and light/dark themes.
- Twelve editorial sample documents load into an empty database on first run.

## Tech stack

**Backend:** Python 3.11+, FastAPI, SQLite, Pydantic, pytest, Ruff  
**Frontend:** React 19, TypeScript, Vite, Lucide

## Quick start

Prerequisites: Python 3.11 or newer and Node.js 20.19+.

```powershell
# Terminal 1: API
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000

# Terminal 2: web app
cd frontend
npm ci
npm run dev
```

Open <http://localhost:5173>. The Vite development server proxies `/api` requests to FastAPI on port 8000. FastAPI creates `data/searchengine.db` and seeds the sample library automatically. To use another database path, set `SEARCHENGINE_DB` before starting the API.

The API documentation is available at <http://localhost:8000/docs>.

## Static hosting mode

When served from a static host, the frontend runs a browser-local BM25 demo index so search, category filtering, adding and removing notes, and recent searches work without the FastAPI service. Demo content and history stay in that browser's local storage. Running on localhost continues to use the full FastAPI + SQLite implementation described above.

## Architecture

```text
React + TypeScript (Vite)
        │ /api proxy
        ▼
FastAPI routes ── BM25 ranker / tokenizer
        │
        ▼
SQLite documents + search history
```

The search route loads the current filtered library, computes document frequency and average length, scores query terms with BM25, then returns ranked summaries and snippets. This deliberately small corpus keeps the algorithm easy to inspect; the current implementation scans documents at query time and is intended for learning, not large collections.

## API overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service status and ranking method |
| `GET` | `/api/filters` | Available categories and total count |
| `GET` | `/api/documents` | List indexed documents |
| `POST` | `/api/documents` | Add a document to the index |
| `DELETE` | `/api/documents/{id}` | Remove a document |
| `GET` | `/api/search?q=...` | Search with optional `category`, `year`, and `limit` |
| `GET` | `/api/suggestions?q=...` | Prefix suggestions and matching recent queries |
| `GET` | `/api/history` | Recent search history |
| `DELETE` | `/api/history` | Clear search history |

## Verification

```powershell
cd backend
python -m pytest -q
python -m ruff check .

cd ../frontend
npm ci
npm run lint
npm run build
```

GitHub Actions runs the backend suite and frontend lint/build on pushes and pull requests.

## Project structure

```text
backend/app/       FastAPI routes, storage, sample corpus, BM25 ranker
backend/tests/     API and ranking tests using temporary SQLite databases
frontend/src/      React search experience
docs/              Product notes and screenshots
```

## Contributing

Issues and pull requests are welcome. For a change, describe the user-facing behavior, add or update tests for API and ranking changes, and run the verification commands above. Keep the search algorithm explainable and avoid claiming benchmark performance without a measured query set.

## License

MIT. See [LICENSE](LICENSE).
