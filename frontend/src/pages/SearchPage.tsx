import { useEffect, useState } from "react";
import { searchCollection, type GlobalSearchResults, type SearchScope } from "../api/search";

const BUCKETS: { key: keyof GlobalSearchResults; label: string; metaKey: string }[] = [
  { key: "books", label: "Books", metaKey: "author" },
  { key: "cds", label: "CDs", metaKey: "artist" },
  { key: "board_games", label: "Board Games", metaKey: "company" },
  { key: "video_games", label: "Video Games", metaKey: "developer" },
];

export function SearchPage() {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<SearchScope>("all");
  const [results, setResults] = useState<GlobalSearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await searchCollection(query, scope);
        setResults(res.results);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Search failed");
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query, scope]);

  return (
    <section>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search across all collections..."
          style={{ flex: 1, padding: 8 }}
        />
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value as SearchScope)}
          style={{ padding: 8 }}
        >
          <option value="all">All</option>
          <option value="books">Books</option>
          <option value="cds">CDs</option>
          <option value="board_games">Board Games</option>
          <option value="video_games">Video Games</option>
        </select>
      </div>

      {error && (
        <div style={{ padding: 10, background: "#fdf0f0", border: "1px solid #e09b9b", marginBottom: 12 }}>
          {error}
        </div>
      )}

      {loading ? (
        <p>Searching...</p>
      ) : results ? (
        <div style={{ display: "grid", gap: 16 }}>
          {BUCKETS.map((bucket) => {
            const rows = results[bucket.key] as unknown as Record<string, unknown>[];
            return (
              <div key={bucket.key}>
                <h2 style={{ fontSize: 16, marginBottom: 6 }}>
                  {bucket.label} ({rows.length})
                </h2>
                {rows.length === 0 ? (
                  <p style={{ color: "#666", margin: 0 }}>No matches.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 20 }}>
                    {rows.map((row, idx) => (
                      <li key={`${bucket.key}-${idx}`}>
                        {String(row.title ?? "")}
                        {row[bucket.metaKey] ? ` — ${String(row[bucket.metaKey])}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
