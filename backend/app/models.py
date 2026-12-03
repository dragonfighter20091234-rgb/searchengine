from pydantic import BaseModel, Field, HttpUrl


class DocumentCreate(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    category: str = Field(min_length=2, max_length=40)
    content: str = Field(min_length=20, max_length=30_000)
    url: HttpUrl | None = None


class DocumentResponse(BaseModel):
    id: int
    title: str
    category: str
    content: str
    url: str | None
    created_at: str


class SearchResult(BaseModel):
    id: int
    title: str
    category: str
    url: str | None
    created_at: str
    score: float
    snippet: str
    matched_terms: list[str]


class SearchResponse(BaseModel):
    query: str
    total: int
    results: list[SearchResult]
    elapsed_ms: float
