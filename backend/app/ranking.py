import math
import re
from collections import Counter
from typing import Any


TOKEN_PATTERN = re.compile(r"[a-z0-9]+(?:['-][a-z0-9]+)*", re.IGNORECASE)
STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "how", "in", "is", "it",
    "of", "on", "or", "that", "the", "this", "to", "was", "what", "when", "where", "which", "with",
}


def tokenize(text: str) -> list[str]:
    return [token for token in TOKEN_PATTERN.findall(text.lower()) if token not in STOP_WORDS]


def rank_documents(query: str, documents: list[dict[str, Any]], *, k1: float = 1.5, b: float = 0.75) -> list[tuple[dict[str, Any], float, list[str]]]:
    terms = list(dict.fromkeys(tokenize(query)))
    if not terms or not documents:
        return []
    corpus_size = len(documents)
    lengths = [len(tokenize(f"{doc['title']} {doc['category']} {doc['content']}")) for doc in documents]
    average_length = sum(lengths) / corpus_size or 1
    document_frequency = Counter(
        term
        for doc in documents
        for term in set(tokenize(f"{doc['title']} {doc['category']} {doc['content']}"))
    )
    ranked: list[tuple[dict[str, Any], float, list[str]]] = []
    for doc, length in zip(documents, lengths, strict=True):
        title_tokens = tokenize(doc["title"])
        body_tokens = tokenize(f"{doc['category']} {doc['content']}")
        counts = Counter([*title_tokens, *title_tokens, *body_tokens])
        score = 0.0
        matched: list[str] = []
        for term in terms:
            frequency = counts[term]
            if not frequency:
                continue
            matched.append(term)
            df = document_frequency[term]
            inverse_frequency = math.log(1 + (corpus_size - df + 0.5) / (df + 0.5))
            numerator = frequency * (k1 + 1)
            denominator = frequency + k1 * (1 - b + b * length / average_length)
            score += inverse_frequency * numerator / denominator
        if score > 0:
            ranked.append((doc, score, matched))
    ranked.sort(key=lambda item: (-item[1], item[0]["title"].casefold()))
    return ranked


def make_snippet(content: str, terms: list[str], width: int = 180) -> str:
    lowered = content.lower()
    positions = [lowered.find(term.lower()) for term in terms if term and lowered.find(term.lower()) >= 0]
    start = max(0, min(positions) - width // 3) if positions else 0
    end = min(len(content), start + width)
    snippet = content[start:end].strip()
    return ("…" if start else "") + snippet + ("…" if end < len(content) else "")
