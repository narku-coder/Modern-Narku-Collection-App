import { useCallback, useEffect, useMemo, useState } from "react";

type ResourceKey = "books" | "cds" | "board-games" | "video-games";
type RouteMode = ResourceKey | "search";

interface Meta {
  page: number;
  per_page: number;
  total: number;
  query?: string;
  field?: string;
}

interface PaginatedResponse<T> {
  resource: string;
  items: T[];
  meta: Meta;
}

interface SearchResponse {
  query: string;
  scope: string;
  results: {
    books: Record<string, unknown>[];
    cds: Record<string, unknown>[];
    board_games: Record<string, unknown>[];
    video_games: Record<string, unknown>[];
  };
}

const TOKEN_STORAGE_KEY = "narku_collection_jwt";
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");
const ROUTE_CONFIG: Record<
  ResourceKey,
  {
    label: string;
    path: string;
    idKeys: string[];
    columns: { key: string; label: string }[];
    fields: { key: string; label: string }[];
    requiredFields: string[];
    insertFields: { key: string; label: string; type?: "text" | "number" }[];
  }
> = {
  books: {
    label: "Books",
    path: "/books",
    idKeys: ["book_id", "id"],
    columns: [
      { key: "title", label: "Title" },
      { key: "author", label: "Author" },
      { key: "year_published", label: "Year" },
      { key: "publisher", label: "Publisher" },
    ],
    fields: [
      { key: "title", label: "Title" },
      { key: "author", label: "Author" },
      { key: "year_published", label: "Year" },
      { key: "publisher", label: "Publisher" },
    ],
    requiredFields: ["title", "author"],
    insertFields: [
      { key: "title", label: "Title" },
      { key: "author", label: "Author" },
      { key: "year_published", label: "Year Published", type: "number" },
      { key: "publisher", label: "Publisher" },
    ],
  },
  cds: {
    label: "CDs",
    path: "/cds",
    idKeys: ["cd_id", "id"],
    columns: [
      { key: "title", label: "Title" },
      { key: "artist", label: "Artist" },
      { key: "year_released", label: "Year" },
      { key: "label", label: "Label" },
    ],
    fields: [
      { key: "title", label: "Title" },
      { key: "artist", label: "Artist" },
      { key: "year_released", label: "Year" },
      { key: "label", label: "Label" },
    ],
    requiredFields: ["title", "artist"],
    insertFields: [
      { key: "title", label: "Title" },
      { key: "artist", label: "Artist" },
      { key: "year_released", label: "Year Released", type: "number" },
      { key: "label", label: "Label" },
    ],
  },
  "board-games": {
    label: "Board Games",
    path: "/board-games",
    idKeys: ["board_game_id", "id"],
    columns: [
      { key: "title", label: "Title" },
      { key: "company", label: "Company" },
      { key: "year_released", label: "Year" },
      { key: "category", label: "Category" },
    ],
    fields: [
      { key: "title", label: "Title" },
      { key: "company", label: "Company" },
      { key: "year_released", label: "Year" },
      { key: "category", label: "Category" },
    ],
    requiredFields: ["title", "company"],
    insertFields: [
      { key: "title", label: "Title" },
      { key: "company", label: "Company" },
      { key: "year_released", label: "Year Released", type: "number" },
      { key: "category", label: "Category" },
    ],
  },
  "video-games": {
    label: "Video Games",
    path: "/video-games",
    idKeys: ["game_id", "id"],
    columns: [
      { key: "title", label: "Title" },
      { key: "developer", label: "Developer" },
      { key: "year_released", label: "Year" },
      { key: "genre", label: "Genre" },
    ],
    fields: [
      { key: "title", label: "Title" },
      { key: "developer", label: "Developer" },
      { key: "year_released", label: "Year" },
      { key: "genre", label: "Genre" },
    ],
    requiredFields: ["title", "developer"],
    insertFields: [
      { key: "title", label: "Title" },
      { key: "developer", label: "Developer" },
      { key: "year_released", label: "Year Released", type: "number" },
      { key: "genre", label: "Genre" },
    ],
  },
};

async function parseApiJson<T>(res: Response, url: string): Promise<T> {
  const contentType = res.headers.get("content-type") || "";
  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}: ${raw.slice(0, 160)}`);
  }
  if (!contentType.includes("application/json")) {
    throw new Error(`Expected JSON from ${url}, got ${contentType || "unknown"}`);
  }
  return JSON.parse(raw) as T;
}

function parseRouteFromLocation(): RouteMode {
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/books";
  if (pathname === "/search") return "search";
  if (pathname === "/cds") return "cds";
  if (pathname === "/board-games" || pathname === "/boardGames") return "board-games";
  if (pathname === "/video-games" || pathname === "/videoGames") return "video-games";
  return "books";
}

function decodeJwtRole(token: string | null): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(normalized);
    const payload = JSON.parse(json) as { role?: string };
    return payload.role ?? "reader";
  } catch {
    return null;
  }
}

function getRowKey(row: Record<string, unknown>, idKeys: string[], index: number): string {
  for (const key of idKeys) {
    const val = row[key];
    if (val !== undefined && val !== null) return String(val);
  }
  return `row-${index}`;
}

export default function App() {
  const [route, setRoute] = useState<RouteMode>(() => parseRouteFromLocation());
  const [token, setToken] = useState<string>(() => localStorage.getItem(TOKEN_STORAGE_KEY) || "");
  const [tokenDraft, setTokenDraft] = useState<string>(() => localStorage.getItem(TOKEN_STORAGE_KEY) || "");
  const [showTokenPanel, setShowTokenPanel] = useState(false);

  // Catalog state
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [meta, setMeta] = useState<Meta>({ page: 1, per_page: 25, total: 0 });
  const [query, setQuery] = useState("");
  const [field, setField] = useState("title");
  const [page, setPage] = useState(1);

  // Global search state
  const [searchScope, setSearchScope] = useState("all");
  const [searchResults, setSearchResults] = useState<SearchResponse["results"] | null>(null);

  // Shared UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [draftItem, setDraftItem] = useState<Record<string, string>>({});

  const role = useMemo(() => decodeJwtRole(token || null), [token]);
  const canWrite = role === "curator" || role === "admin";

  const navigate = useCallback((nextRoute: RouteMode) => {
    const targetPath = nextRoute === "search" ? "/search" : ROUTE_CONFIG[nextRoute].path;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
    setRoute(nextRoute);
    setPage(1);
    setQuery("");
    setField("title");
    setError(null);
    setNotice(null);
    setShowAddForm(false);
    setDraftItem({});
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(parseRouteFromLocation());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const fetchCatalog = useCallback(async (resource: ResourceKey, p: number, q: string, f: string) => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams({ page: String(p), per_page: "25" });
      if (q.trim()) {
        sp.set("q", q.trim());
        sp.set("field", f);
      }
      const url = `${API_BASE_URL}/api/${resource}?${sp.toString()}`;
      const res = await fetch(url);
      const data = await parseApiJson<PaginatedResponse<Record<string, unknown>> & { message?: string }>(res, url);
      if (!res.ok) {
        throw new Error(data.message || `Failed to load ${resource}`);
      }
      setItems(data.items || []);
      setMeta(data.meta || { page: p, per_page: 25, total: (data.items || []).length });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error loading items");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchSearch = useCallback(async (q: string, scope: string) => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams({ q: q.trim(), scope });
      const url = `${API_BASE_URL}/api/search?${sp.toString()}`;
      const res = await fetch(url);
      const data = await parseApiJson<SearchResponse & { message?: string }>(res, url);
      if (!res.ok) {
        throw new Error(data.message || "Search request failed");
      }
      setSearchResults(data.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected search error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (route === "search") {
      const handle = window.setTimeout(() => {
        void fetchSearch(query, searchScope);
      }, 250);
      return () => window.clearTimeout(handle);
    }
    const handle = window.setTimeout(() => {
      void fetchCatalog(route, page, query, field);
    }, 200);
    return () => window.clearTimeout(handle);
  }, [route, page, query, field, searchScope, fetchCatalog, fetchSearch]);

  const handleSaveToken = () => {
    const trimmed = tokenDraft.trim();
    if (trimmed) {
      localStorage.setItem(TOKEN_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
    setToken(trimmed);
    setShowTokenPanel(false);
    setNotice(trimmed ? "Bearer token saved." : "Bearer token cleared.");
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (route === "search") return;
    const spec = ROUTE_CONFIG[route];
    setError(null);
    setNotice(null);

    const payload: Record<string, string | number | null> = {};
    for (const f of spec.insertFields) {
      const raw = (draftItem[f.key] || "").trim();
      if (f.type === "number") {
        payload[f.key] = raw === "" ? null : Number(raw);
      } else {
        payload[f.key] = raw || null;
      }
    }

    try {
      const url = `${API_BASE_URL}/api/${route}`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = await parseApiJson<{ message?: string }>(res, url);
      if (!res.ok) {
        throw new Error(data.message || `Request failed (${res.status})`);
      }
      setNotice(`Added ${spec.label.slice(0, -1)} successfully.`);
      setDraftItem({});
      setShowAddForm(false);
      await fetchCatalog(route, page, query, field);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create item");
    }
  };

  const totalPages = Math.max(1, Math.ceil((meta.total || 0) / (meta.per_page || 25)));

  return (
    <div style={{ maxWidth: 1040, margin: "0 auto", padding: "24px 16px", fontFamily: "system-ui, sans-serif" }}>
      <header style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, marginBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24 }}>Narku Collection</h1>
          <p style={{ margin: "4px 0 0", color: "#555", fontSize: 14 }}>
            Role: <strong>{role || "guest"}</strong>
          </p>
        </div>
        <button type="button" onClick={() => setShowTokenPanel((v) => !v)}>
          {showTokenPanel ? "Hide Token" : "Auth Token"}
        </button>
      </header>

      {showTokenPanel && (
        <section style={{ border: "1px solid #ccc", padding: 12, borderRadius: 6, marginBottom: 16 }}>
          <label style={{ display: "block", fontSize: 13, marginBottom: 6 }}>
            Bearer JWT (curator/admin role required for POST)
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="password"
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
              placeholder="eyJ..."
              style={{ flex: 1, padding: 8 }}
            />
            <button type="button" onClick={handleSaveToken}>Save</button>
          </div>
        </section>
      )}

      <nav style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
        {(Object.keys(ROUTE_CONFIG) as ResourceKey[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => navigate(key)}
            style={{ fontWeight: route === key ? 700 : 400 }}
          >
            {ROUTE_CONFIG[key].label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => navigate("search")}
          style={{ fontWeight: route === "search" ? 700 : 400 }}
        >
          Global Search
        </button>
      </nav>

      {notice && <div style={{ padding: 10, background: "#eef8f0", border: "1px solid #9bd1a8", marginBottom: 12 }}>{notice}</div>}
      {error && <div style={{ padding: 10, background: "#fdf0f0", border: "1px solid #e09b9b", marginBottom: 12 }}>{error}</div>}

      {route === "search" ? (
        <section>
          <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search across collection..."
              style={{ flex: 1, padding: 8 }}
            />
            <select value={searchScope} onChange={(e) => setSearchScope(e.target.value)} style={{ padding: 8 }}>
              <option value="all">All</option>
              <option value="books">Books</option>
              <option value="cds">CDs</option>
              <option value="board_games">Board Games</option>
              <option value="video_games">Video Games</option>
            </select>
          </div>

          {loading ? (
            <p>Searching...</p>
          ) : searchResults ? (
            <div style={{ display: "grid", gap: 16 }}>
              {(["books", "cds", "board_games", "video_games"] as const).map((bucket) => (
                <div key={bucket}>
                  <h2 style={{ fontSize: 16, marginBottom: 6 }}>
                    {bucket.replace("_", " ").toUpperCase()} ({searchResults[bucket].length})
                  </h2>
                  {searchResults[bucket].length === 0 ? (
                    <p style={{ color: "#666", margin: 0 }}>No matches.</p>
                  ) : (
                    <ul style={{ margin: 0, paddingLeft: 20 }}>
                      {searchResults[bucket].map((row, idx) => (
                        <li key={`${bucket}-${idx}`}>
                          {String(row.title ?? "")}
                          {row.author ? ` — ${String(row.author)}` : ""}
                          {row.artist ? ` — ${String(row.artist)}` : ""}
                          {row.company ? ` — ${String(row.company)}` : ""}
                          {row.developer ? ` — ${String(row.developer)}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : (
        <section>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={`Search ${ROUTE_CONFIG[route].label.toLowerCase()}...`}
              style={{ flex: 1, minWidth: 200, padding: 8 }}
            />
            <select
              value={field}
              onChange={(e) => {
                setField(e.target.value);
                setPage(1);
              }}
              style={{ padding: 8 }}
            >
              {ROUTE_CONFIG[route].fields.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
            {canWrite && (
              <button type="button" onClick={() => setShowAddForm((v) => !v)}>
                {showAddForm ? "Cancel" : `Add ${ROUTE_CONFIG[route].label.slice(0, -1)}`}
              </button>
            )}
          </div>

          {showAddForm && canWrite && (
            <form onSubmit={handleCreateItem} style={{ border: "1px solid #ddd", padding: 12, borderRadius: 6, marginBottom: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
                {ROUTE_CONFIG[route].insertFields.map((f) => (
                  <label key={f.key} style={{ display: "flex", flexDirection: "column", fontSize: 13, gap: 4 }}>
                    {f.label}
                    <input
                      type={f.type || "text"}
                      required={ROUTE_CONFIG[route].requiredFields.includes(f.key)}
                      value={draftItem[f.key] || ""}
                      onChange={(e) => setDraftItem((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      style={{ padding: 8 }}
                    />
                  </label>
                ))}
              </div>
              <button type="submit" style={{ marginTop: 10 }}>Save Item</button>
            </form>
          )}

          {loading ? (
            <p>Loading...</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    {ROUTE_CONFIG[route].columns.map((col) => (
                      <th key={col.key} style={{ textAlign: "left", borderBottom: "2px solid #ccc", padding: 8 }}>
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={ROUTE_CONFIG[route].columns.length} style={{ padding: 12, color: "#666" }}>
                        No items found.
                      </td>
                    </tr>
                  ) : (
                    items.map((row, idx) => (
                      <tr key={getRowKey(row, ROUTE_CONFIG[route].idKeys, idx)}>
                        {ROUTE_CONFIG[route].columns.map((col) => (
                          <td key={col.key} style={{ borderBottom: "1px solid #eee", padding: 8 }}>
                            {row[col.key] == null ? "" : String(row[col.key])}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
            <span style={{ fontSize: 13, color: "#555" }}>
              Page {meta.page} of {totalPages} ({meta.total} total)
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                Next
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
