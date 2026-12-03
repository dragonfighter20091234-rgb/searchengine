import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownWideNarrow, ArrowRight, BookOpen, Check, ChevronDown, Clock3, Command, FilePlus2, Filter, Hash, Layers3, ListFilter, Moon, Search, Sparkles, Sun, Trash2, X } from "lucide-react";

type SearchResult = { id: number; title: string; category: string; url: string | null; created_at: string; score: number; snippet: string; matched_terms: string[] };
type HistoryItem = { query: string; searched_at: string; search_count: number };
type Category = { category: string; count: number };
type ApiResponse = { query: string; total: number; results: SearchResult[]; elapsed_ms: number };

const examples = ["BM25 ranking", "accessible search", "document index", "search filters"];
const prettyDate = (date: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(`${date.slice(0, 10)}T12:00:00`));
const demoSeed: SearchResult[] = [
  { id: 1, title: "How BM25 ranks a document collection", category: "Research", url: null, created_at: "2026-11-18", score: 0, snippet: "BM25 balances term frequency with inverse document frequency. A term that appears in fewer documents contributes a stronger relevance signal, while document length keeps long pages from winning by volume alone.", matched_terms: [] },
  { id: 2, title: "Designing accessible search results", category: "Design", url: null, created_at: "2026-11-12", score: 0, snippet: "Accessible search gives the input a visible label, announces result changes, keeps filter names clear, and supports keyboard navigation through suggestions and result cards.", matched_terms: [] },
  { id: 3, title: "A small document index", category: "Engineering", url: null, created_at: "2026-10-24", score: 0, snippet: "An inverted index maps each normalized term to the documents that contain it. Search can then score a small reading library without scanning every paragraph for every query.", matched_terms: [] },
  { id: 4, title: "Useful filters for a research library", category: "Product", url: null, created_at: "2026-10-08", score: 0, snippet: "Category and year filters help readers narrow a collection after search. Filters should compose with the query and stay visible so a person can understand why a result is present.", matched_terms: [] },
  { id: 5, title: "Tokenization and stop words", category: "Engineering", url: null, created_at: "2026-09-21", score: 0, snippet: "Tokenization converts text into terms that can be compared consistently. Removing common stop words can reduce noise, but query processing should preserve meaningful phrases and punctuation when possible.", matched_terms: [] },
];
const isLocalHost = () => typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname);
const tokenize = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

function rankDemoDocuments(documents: SearchResult[], terms: string[]) {
  const corpus = documents.map((document) => ({
    document,
    titleTokens: tokenize(document.title),
    bodyTokens: tokenize(document.snippet),
  }));
  const averageLength = corpus.reduce((total, item) => total + item.titleTokens.length + item.bodyTokens.length, 0) / Math.max(corpus.length, 1);
  const k1 = 1.5;
  const b = 0.75;

  return corpus.map(({ document, titleTokens, bodyTokens }) => {
    const allTokens = [...titleTokens, ...bodyTokens];
    const matchedTerms = terms.filter((term) => allTokens.includes(term));
    if (!matchedTerms.length) return null;
    const length = allTokens.length;
    const score = matchedTerms.reduce((total, term) => {
      const documentFrequency = corpus.filter((item) => [...item.titleTokens, ...item.bodyTokens].includes(term)).length;
      const inverseDocumentFrequency = Math.log(1 + (corpus.length - documentFrequency + 0.5) / (documentFrequency + 0.5));
      const bodyFrequency = bodyTokens.filter((token) => token === term).length;
      const titleFrequency = titleTokens.filter((token) => token === term).length;
      const normalizedBody = (bodyFrequency * (k1 + 1)) / (bodyFrequency + k1 * (1 - b + b * length / Math.max(averageLength, 1)));
      const boostedTitle = (titleFrequency * (k1 + 1) * 2) / (titleFrequency + k1);
      return total + inverseDocumentFrequency * (normalizedBody + boostedTitle);
    }, 0);
    return { ...document, matched_terms: matchedTerms, score };
  }).filter((item): item is SearchResult => item !== null).sort((left, right) => right.score - left.score);
}

export default function App() {
  const [demoMode] = useState(() => !isLocalHost());
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [year, setYear] = useState("");
  const [result, setResult] = useState<ApiResponse | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [documentCount, setDocumentCount] = useState(0);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [manage, setManage] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem("index01:theme") === "dark");
  const [demoDocuments, setDemoDocuments] = useState<SearchResult[]>(demoSeed);
  const inputRef = useRef<HTMLInputElement>(null);
  const hasFilters = Boolean(category || year);

  const refreshSidebar = useCallback(async () => {
    if (demoMode) {
      try {
        const storedDocuments = localStorage.getItem("index01:documents");
        const docs = storedDocuments ? JSON.parse(storedDocuments) as SearchResult[] : demoSeed;
        const storedHistory = localStorage.getItem("index01:history");
        const counts = docs.reduce<Record<string, number>>((result, item) => ({ ...result, [item.category]: (result[item.category] ?? 0) + 1 }), {});
        setDemoDocuments(docs); setCategories(Object.entries(counts).map(([category, count]) => ({ category, count }))); setDocumentCount(docs.length);
        setHistory(storedHistory ? JSON.parse(storedHistory) as HistoryItem[] : []); setError("");
      } catch { setError("The saved demo index could not be loaded."); }
      return;
    }
    try {
      const [filterResponse, historyResponse] = await Promise.all([fetch("/api/filters"), fetch("/api/history")]);
      if (filterResponse.ok) { const data = await filterResponse.json(); setCategories(data.categories); setDocumentCount(data.total_documents); }
      if (historyResponse.ok) setHistory((await historyResponse.json()).history);
    } catch { setError("The search service is offline. Start the FastAPI server and try again."); }
  }, [demoMode]);

  useEffect(() => { void refreshSidebar(); }, [refreshSidebar]);
  useEffect(() => { localStorage.setItem("index01:theme", dark ? "dark" : "light"); document.documentElement.dataset.theme = dark ? "dark" : "light"; }, [dark]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); inputRef.current?.focus(); } if (event.key === "Escape") { setShowSuggestions(false); setDialog(false); } };
    window.addEventListener("keydown", listener); return () => window.removeEventListener("keydown", listener);
  }, []);
  useEffect(() => {
    if (!showSuggestions || query.trim().length < 2) { setSuggestions([]); return; }
    const timer = window.setTimeout(async () => {
      if (demoMode) {
        const candidates = [...new Set([...examples, ...demoDocuments.map((document) => document.title)])];
        setSuggestions(candidates.filter((value) => value.toLowerCase().includes(query.toLowerCase())).slice(0, 5));
        return;
      }
      try { const response = await fetch(`/api/suggestions?q=${encodeURIComponent(query)}`); if (response.ok) setSuggestions((await response.json()).suggestions); }
      catch { setSuggestions([]); }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [query, showSuggestions, demoMode, demoDocuments]);

  const resultLabel = useMemo(() => result ? `Showing ${result.results.length} of ${result.total} matching documents` : "Explore the collection", [result]);

  async function runSearch(nextQuery = query, nextCategory = category, nextYear = year) {
    const cleaned = nextQuery.trim();
    if (cleaned.length < 2) { setError("Add at least two characters to start a search."); inputRef.current?.focus(); return; }
    setQuery(cleaned); setShowSuggestions(false); setLoading(true); setError("");
    try {
      if (demoMode) {
        const terms = [...new Set(tokenize(cleaned))].filter((term) => term.length > 1);
        const matchingDocuments = demoDocuments.filter((document) => (!nextCategory || document.category === nextCategory) && (!nextYear || document.created_at.startsWith(nextYear)));
        const results = rankDemoDocuments(matchingDocuments, terms);
        const response: ApiResponse = { query: cleaned, total: results.length, results, elapsed_ms: 1 };
        setResult(response);
        const nextHistory = [{ query: cleaned, searched_at: new Date().toISOString(), search_count: (history.find((item) => item.query === cleaned)?.search_count ?? 0) + 1 }, ...history.filter((item) => item.query !== cleaned)].slice(0, 12);
        localStorage.setItem("index01:history", JSON.stringify(nextHistory)); setHistory(nextHistory);
        return;
      }
      const params = new URLSearchParams({ q: cleaned }); if (nextCategory) params.set("category", nextCategory); if (nextYear) params.set("year", nextYear);
      const response = await fetch(`/api/search?${params}`); const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? "Search could not be completed.");
      setResult(data as ApiResponse); await refreshSidebar();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Search could not be completed."); }
    finally { setLoading(false); }
  }

  async function addDocument(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const payload = { title: String(form.get("title")), category: String(form.get("category")), url: String(form.get("url") || "") || null, content: String(form.get("content")) };
    if (demoMode) {
      const document: SearchResult = { id: Date.now(), title: payload.title, category: payload.category, url: payload.url, created_at: new Date().toISOString().slice(0, 10), score: 0, snippet: payload.content, matched_terms: [] };
      const docs = [...demoDocuments, document]; setDemoDocuments(docs); localStorage.setItem("index01:documents", JSON.stringify(docs));
      setDialog(false); setNotice("Document indexed and ready to search"); window.setTimeout(() => setNotice(""), 2600); await refreshSidebar(); return;
    }
    try {
      const response = await fetch("/api/documents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json(); if (!response.ok) throw new Error(data.detail ?? "This document could not be added.");
      setDialog(false); setNotice("Document indexed and ready to search"); window.setTimeout(() => setNotice(""), 2600); await refreshSidebar();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "This document could not be added."); }
  }

  async function removeDocument(id: number) {
    if (demoMode) {
      const docs = demoDocuments.filter((item) => item.id !== id); setDemoDocuments(docs); localStorage.setItem("index01:documents", JSON.stringify(docs));
      await refreshSidebar(); if (query.trim()) await runSearch(); return;
    }
    try { const response = await fetch(`/api/documents/${id}`, { method: "DELETE" }); if (!response.ok) throw new Error("Document could not be removed."); await refreshSidebar(); if (query.trim()) await runSearch(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Document could not be removed."); }
  }

  async function clearHistory() {
    if (demoMode) { localStorage.removeItem("index01:history"); setHistory([]); return; }
    try { await fetch("/api/history", { method: "DELETE" }); setHistory([]); }
    catch { setError("Search history could not be cleared."); }
  }

  function chooseSuggestion(value: string) { setQuery(value); setActiveSuggestion(-1); void runSearch(value); }

  return <div className="app-frame" data-theme={dark ? "dark" : "light"}>
    <aside className="sidebar">
      <a className="brand" href="#top" aria-label="Index 01 home"><span className="brand-icon"><Layers3 size={18} /></span><span>index<span className="brand-slash">/</span><b>01</b></span></a>
      <div className="workspace-chip"><span className="workspace-glyph"><BookOpen size={14} /></span><span><strong>Fieldnotes Library</strong><small>Personal index</small></span><ChevronDown size={14} /></div>
      <div className="side-label">YOUR INDEX <span>{documentCount.toString().padStart(2, "0")}</span></div>
      <nav className="side-nav" aria-label="Library sections"><button className="side-nav-item is-current" onClick={() => { setResult(null); setQuery(""); }}><Search size={16} />Search library</button><button className={`side-nav-item ${manage ? "is-current" : ""}`} onClick={() => setManage(!manage)}><Layers3 size={16} />Manage index<span className="side-nav-count">{documentCount}</span></button></nav>
      <div className="side-label history-label">RECENT SEARCHES<button onClick={clearHistory} disabled={!history.length} aria-label="Clear search history" title="Clear search history"><Trash2 size={13} /></button></div>
      <div className="history-list">{history.length ? history.slice(0, 6).map((item) => <button key={item.query} className="history-item" onClick={() => { setQuery(item.query); void runSearch(item.query); }}><Clock3 size={13} /><span>{item.query}</span></button>) : <p className="history-empty">Your recent searches will show up here.</p>}</div>
      <div className="sidebar-bottom"><div className="engine-card"><span className="engine-icon"><Hash size={15} /></span><div><strong>BM25 engine</strong><small>Keyword relevance · v1.0</small></div><span className="engine-dot" /></div><div className="sidebar-person"><div className="avatar">AS</div><span><strong>Aadithyan S</strong><small>{demoMode ? "Browser demo" : "Local workspace"}</small></span><button aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={() => setDark(!dark)}>{dark ? <Sun size={16} /> : <Moon size={16} />}</button></div></div>
    </aside>

    <main className="main-content" id="top">
      <header className="topbar"><div className="breadcrumb">WORKSPACE <span>/</span> <strong>Search</strong></div><div className="topbar-actions"><span className="collection-status"><i /> {documentCount} documents indexed</span><button className="top-icon-button" aria-label="Toggle color theme" onClick={() => setDark(!dark)}>{dark ? <Sun size={16} /> : <Moon size={16} />}</button><div className="top-avatar">AS</div></div></header>
      <div className="content-wrap">
        <div className="intro-row"><div><div className="eyebrow"><span className="eyebrow-rule" /> THE RESEARCH DESK <span className="eyebrow-index">INDEX / 01</span></div><h1>Find the thread.<br /><em>Follow it somewhere.</em></h1><p className="intro-copy">Search your reading library with a little more signal and a lot less noise.</p></div><div className="index-stamp"><span>COLLECTION</span><strong>FIELDNOTES<br />LIBRARY</strong><i>{demoMode ? "PUBLIC BROWSER DEMO" : "PRIVATE · LOCAL"}</i></div></div>

        <form className="search-card" onSubmit={(event) => { event.preventDefault(); void runSearch(); }}>
          <div className="search-input-row"><Search size={20} className="search-symbol" /><label className="visually-hidden" htmlFor="search-query">Search your documents</label><input ref={inputRef} id="search-query" value={query} onChange={(event) => setQuery(event.target.value)} onFocus={() => setShowSuggestions(true)} onBlur={() => window.setTimeout(() => setShowSuggestions(false), 160)} onKeyDown={(event) => { if (event.key === "ArrowDown" && suggestions.length) { event.preventDefault(); setActiveSuggestion((value) => (value + 1) % suggestions.length); } if (event.key === "ArrowUp" && suggestions.length) { event.preventDefault(); setActiveSuggestion((value) => (value - 1 + suggestions.length) % suggestions.length); } if (event.key === "Enter" && activeSuggestion >= 0) { event.preventDefault(); chooseSuggestion(suggestions[activeSuggestion]); } }} placeholder="Try a topic, phrase, or idea…" autoComplete="off" aria-autocomplete="list" aria-controls="search-suggestions" aria-expanded={showSuggestions && suggestions.length > 0} /><kbd><Command size={11} /> K</kbd><button className="search-submit" type="submit" disabled={loading}>{loading ? <span className="spinner" /> : <><span>Search</span><ArrowRight size={16} /></>}</button></div>
          {showSuggestions && suggestions.length > 0 && <div className="suggestion-menu" id="search-suggestions" role="listbox" aria-label="Search suggestions">{suggestions.map((item, index) => <button key={item} type="button" role="option" aria-selected={activeSuggestion === index} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseSuggestion(item)}><Search size={13} /><span>{item}</span><span className="suggestion-hint">Search this</span></button>)}</div>}
          <div className="search-footer"><div className="search-tips"><span><Sparkles size={13} /> Suggested</span>{examples.map((term) => <button type="button" key={term} onClick={() => chooseSuggestion(term)}>{term}</button>)}</div><span className="powered-by">RANKED WITH <b>BM25</b></span></div>
        </form>

        <div className="filter-row"><div className="filter-heading"><ListFilter size={15} /><strong>Refine results</strong><span>Optional</span></div><div className="filters"><label className="filter-select"><Filter size={13} /><span>Category</span><select aria-label="Filter by category" value={category} onChange={(event) => { const value = event.target.value; setCategory(value); if (query.trim()) void runSearch(query, value, year); }}><option value="">All categories</option>{categories.map((item) => <option key={item.category} value={item.category}>{item.category} ({item.count})</option>)}</select><ChevronDown size={13} /></label><label className="filter-select"><Clock3 size={13} /><span>Added</span><select aria-label="Filter by year" value={year} onChange={(event) => { const value = event.target.value; setYear(value); if (query.trim()) void runSearch(query, category, value); }}><option value="">Any time</option>{[new Date().getFullYear(), new Date().getFullYear() - 1].map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={13} /></label>{hasFilters && <button className="clear-filters" onClick={() => { setCategory(""); setYear(""); if (query.trim()) void runSearch(query, "", ""); }} type="button">Clear filters <X size={12} /></button>}<button className="index-document-button" onClick={() => setDialog(true)} type="button"><FilePlus2 size={15} />Index a document</button></div></div>

        {error && <div className="error-banner" role="alert"><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}

        <section className="results-section" aria-live="polite">
          <div className="results-heading"><div><div className="section-kicker"><span className="section-line" /> {result ? "SEARCH RESULTS" : "A GOOD PLACE TO BEGIN"}</div><h2>{result ? <>“{result.query}” <span className="result-count">{result.total}</span></> : "Explore the collection"}</h2></div><div className="result-controls">{result && <><span className="latency">{result.elapsed_ms.toFixed(1)} ms</span><span className="sort-indicator"><ArrowDownWideNarrow size={13} /> BM25 rank</span></>}{manage && <span className="manage-note">Remove controls are visible on each card.</span>}</div></div>
          {result && <p className="results-summary">{resultLabel}{hasFilters ? ` · filtered by ${[category, year].filter(Boolean).join(" · ")}` : ""}</p>}
          {loading ? <div className="loading-state"><span className="large-spinner" /><strong>Looking through the index…</strong><span>Matching terms and measuring relevance.</span></div> : result?.results.length ? <div className="result-list">{result.results.map((item, index) => <article className="result-card" key={item.id}><div className="result-number">{String(index + 1).padStart(2, "0")}</div><div className="result-body"><div className="result-meta"><span className={`category-tag tag-${item.category.toLowerCase()}`}>{item.category}</span><span>{prettyDate(item.created_at)}</span>{item.url && <span className="source-host">{new URL(item.url).hostname}</span>}</div><h3>{item.url ? <a href={item.url} target="_blank" rel="noreferrer">{item.title}<ArrowRight size={15} /></a> : item.title}</h3><p className="snippet">{highlight(item.snippet, item.matched_terms)}</p><div className="result-bottom"><div className="matched-terms"><span>MATCHED</span>{item.matched_terms.slice(0, 4).map((term) => <i key={term}>{term}</i>)}</div><div className="score-pill"><span>BM25</span><strong>{item.score.toFixed(2)}</strong></div></div></div>{manage && <button className="remove-document" onClick={() => void removeDocument(item.id)} aria-label={`Remove ${item.title} from index`} title="Remove from index"><Trash2 size={15} /></button>}</article>)}</div> : result ? <div className="empty-results"><span className="empty-mark"><Search size={22} /></span><h3>No documents found for that query.</h3><p>Try a broader term, adjust your filters, or add a document to the index.</p><button onClick={() => { setCategory(""); setYear(""); setQuery(""); setResult(null); inputRef.current?.focus(); }}>Clear search and filters <ArrowRight size={14} /></button></div> : <div className="welcome-grid"><div className="welcome-note"><span className="note-glyph">01</span><div><strong>Built for finding the useful bit.</strong><p>Explore a small, curated collection of notes on research, design, product, and engineering.</p></div><div className="note-doodle">✳</div></div><div className="browse-categories"><div className="browse-title"><span>CATEGORIES IN THIS INDEX</span><span>{categories.length.toString().padStart(2, "0")}</span></div>{categories.map((item, index) => <button key={item.category} className="browse-category" onClick={() => { setCategory(item.category); setQuery("search"); void runSearch("search"); }}><span className="browse-index">0{index + 1}</span><strong>{item.category}</strong><span className="browse-count">{String(item.count).padStart(2, "0")} DOCS</span><ArrowRight size={14} /></button>)}</div></div>}
        </section>
        <footer className="footer-note"><span>SMALL COLLECTION · BIG IDEAS</span><span><span className="footer-dot" /> Indexed locally with care</span><span>Index / 01 <b>© 2026</b></span></footer>
      </div>
    </main>
    {notice && <div className="toast" role="status"><Check size={15} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={14} /></button></div>}
    {dialog && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(false); }}><form className="document-dialog" onSubmit={addDocument}><div className="dialog-top"><div><div className="section-kicker"><span className="section-line" /> ADD TO THE COLLECTION</div><h2>Index a document</h2></div><button type="button" className="close-dialog" onClick={() => setDialog(false)} aria-label="Close"><X size={18} /></button></div><p className="dialog-intro">Add a short note or article. Its title and text become searchable right away.</p><label className="form-field">Document title<input name="title" required minLength={2} maxLength={160} placeholder="e.g. Notes on search relevance" autoFocus /></label><div className="form-columns"><label className="form-field">Category<select name="category" defaultValue="Research"><option>Research</option><option>Design</option><option>Engineering</option><option>Product</option><option>Other</option></select></label><label className="form-field">Source URL <span>(optional)</span><input name="url" type="url" placeholder="https://…" /></label></div><label className="form-field">Document text<textarea name="content" required minLength={20} maxLength={30000} rows={6} placeholder="Paste text to index. This public demo saves it in this browser only." /></label><div className="dialog-actions"><span>{demoMode ? "Saved in this browser only" : "Stored on this machine"}</span><button className="dialog-submit" type="submit"><FilePlus2 size={15} />Add to index</button></div></form></div>}
  </div>;
}

function highlight(text: string, terms: string[]) {
  if (!terms.length) return text;
  const regex = new RegExp(`(${terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(regex).map((part, index) => terms.some((term) => term.toLowerCase() === part.toLowerCase()) ? <mark key={index}>{part}</mark> : part);
}

