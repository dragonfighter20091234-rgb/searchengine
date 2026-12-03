import sqlite3
from contextlib import contextmanager
from pathlib import Path
from collections.abc import Iterator

from .catalog import SEED_DOCUMENTS


@contextmanager
def connect(path: Path) -> Iterator[sqlite3.Connection]:
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, check_same_thread=False)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize(path: Path) -> None:
    with connect(path) as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                content TEXT NOT NULL,
                url TEXT,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE UNIQUE INDEX IF NOT EXISTS documents_url_unique
                ON documents(url) WHERE url IS NOT NULL AND url != '';
            CREATE INDEX IF NOT EXISTS documents_category_idx ON documents(category);
            CREATE TABLE IF NOT EXISTS search_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                query TEXT NOT NULL COLLATE NOCASE UNIQUE,
                searched_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                search_count INTEGER NOT NULL DEFAULT 1
            );
            """
        )
        count = db.execute("SELECT COUNT(*) FROM documents").fetchone()[0]
        if count == 0:
            db.executemany(
                "INSERT INTO documents(title, category, content, url) VALUES (?, ?, ?, ?)",
                [(doc.title, doc.category, doc.content, doc.url) for doc in SEED_DOCUMENTS],
            )
