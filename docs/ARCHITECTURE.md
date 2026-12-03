# Architecture notes

## Request flow

1. The React client submits the query and selected filters to `GET /api/search`.
2. FastAPI validates the request, reads the library from SQLite, and records the query.
3. The ranker tokenizes title, category, and body text; computes document frequencies; and scores matches with BM25.
4. The API returns ordered results, matched terms, snippets, and elapsed time.
5. The client renders result evidence and refreshes the sidebar history and category counts.

## Data model

`documents` stores title, category, text, optional unique source URL, and creation time. `search_history` stores a case-insensitive query, last searched time, and count. Search history is capped to the 12 most recent unique queries.

## Ranking

The ranker uses the standard BM25 inverse document frequency and term saturation formula with `k1=1.5`, `b=0.75`, and length normalization. Title terms receive a simple 2x term-frequency boost. Category text is included so collection categories are searchable. Results with no matching query terms are omitted.

This implementation computes ranking statistics from the current collection per search. An inverted index, tokenizer language handling, pagination, and offline relevance judgments are natural next steps for larger corpora.
