import { useCallback, useEffect, useMemo, useState } from "react";

type ResourceKey = "books" | "cds" | "board-games" | "video-games";
type RouteMode = "home" | ResourceKey | "search";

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

interface RecentItem {
  id: number | string;
  title: string;
  creator: string;
}

interface StatsResponse {
  total_items: number;
  counts: {
    books: number;
    cds: number;
    board_games: number;
    video_games: number;
  };
  recent: {
    books: RecentItem[];
    cds: RecentItem[];
    board_games: RecentItem[];
    video_games: RecentItem[];
  };
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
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
  if (pathname === "/" || pathname === "") return "home";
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

   // Login state
  const [loginUser, setLoginUser] = useState("");
  const [loginPass, setLoginPass] = useState("");

  // Dashboard state
  const [stats, setStats] = useState<StatsResponse | null>(null);
  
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

  const handleLogout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken("");
    setItems([]);
    setStats(null);
    setSearchResults(null);
    setShowAddForm(false);
    setDraftItem({});
    setError(null);
    setNotice(null);
  }, []);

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
  
  const authHeaders = useMemo(
    () => (token ? { Authorization: `Bearer ${token}` } : {}),
    [token]
  );

  const fetchStats = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const url = `${API_BASE_URL}/api/stats`;
      const res = await fetch(url, { headers: authHeaders });
      const data = await parseApiJson<StatsResponse>(res, url);
      setStats(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleLogout();
        setError("Session expired. Please sign in again.");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load dashboard stats");
    } finally {
      setLoading(false);
    }
  }, [token, authHeaders, handleLogout]);

  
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
  }, [token, authHeaders, handleLogout]);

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
  }, [token, authHeaders, handleLogout]);

  useEffect(() => {
  if (!token) return;
  if (route === "home") {
    void fetchStats();
    return;
  }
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
}, [token, route, page, query, field, searchScope, fetchStats, fetchCatalog, fetchSearch])
  
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const url = `${API_BASE_URL}/api/auth/login`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: loginUser.trim(), password: loginPass }),
      });
      const data = await parseApiJson<{ token: string; message?: string }>(res, url);
      localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setToken(data.token);
      setLoginPass("");
      navigate("home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };
  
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
    if (route === "home" || route === "search") return;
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
          ...authHeaders,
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
      if (err instanceof ApiError && err.status === 401) {
        handleLogout();
        setError("Session expired. Please sign in again.");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to create item");
    }
  };

  if (!token) {
    return (
      <div
        style={{
          maxWidth: 400,
          margin: "80px auto",
          padding: 24,
          border: "1px solid #ddd",
          borderRadius: 8,
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <h1 style={{ marginTop: 0, fontSize: 24 }}>Narku Collection</h1>
        <p style={{ color: "#555", fontSize: 14, marginBottom: 16 }}>
          Sign in to view and manage the collection.
        </p>

        {error && (
          <div
            style={{
              padding: 10,
              background: "#fdf0f0",
              border: "1px solid #e09b9b",
              marginBottom: 12,
              fontSize: 14,
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} style={{ display: "grid", gap: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
            Username
            <input
              type="text"
              required
              autoComplete="username"
              value={loginUser}
              onChange={(e) => setLoginUser(e.target.value)}
              style={{ padding: 8 }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={loginPass}
              onChange={(e) => setLoginPass(e.target.value)}
              style={{ padding: 8 }}
            />
          </label>
          <button type="submit" disabled={loading} style={{ padding: 10, fontWeight: 600 }}>
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>
      </div>
    );
  }
  const totalPages = Math.max(1, Math.ceil((meta.total || 0) / (meta.per_page || 25)));

   return (
    <div style={{ maxWidth: 1040, margin: "0 auto", padding: "24px 16px", fontFamily: "system-ui, sans-serif" }}>
      <header style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24 }}>Narku Collection</h1>
          <p style={{ margin: "4px 0 0", color: "#555", fontSize: 14 }}>
            Signed in{username ? ` as ${username}` : ""} ({role || "reader"})
          </p>
        </div>
        <button type="button" onClick={handleLogout}>
          Sign Out
        </button>
      </header>

      <nav style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
        <button
          type="button"
          onClick={() => navigate("home")}
          style={{ fontWeight: route === "home" ? 700 : 400 }}
        >
          Home
        </button>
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

      {notice && (
        <div style={{ padding: 10, background: "#eef8f0", border: "1px solid #9bd1a8", marginBottom: 12 }}>
          {notice}
        </div>
      )}
      {error && (
        <div style={{ padding: 10, background: "#fdf0f0", border: "1px solid #e09b9b", marginBottom: 12 }}>
          {error}
        </div>
      )}

      {route === "home" ? (
        <section style={{ display: "grid", gap: 20 }}>
          {loading && !stats ? (
            <p>Loading dashboard...</p>
          ) : stats ? (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: 12,
                }}
              >
                {[
                  { label: "Total Items", value: stats.total_items, target: null },
                  { label: "Books", value: stats.counts.books, target: "books" as RouteMode },
                  { label: "CDs", value: stats.counts.cds, target: "cds" as RouteMode },
                  { label: "Board Games", value: stats.counts.board_games, target: "board-games" as RouteMode },
                  { label: "Video Games", value: stats.counts.video_games, target: "video-games" as RouteMode },
                ].map((card) => (
                  <div
                    key={card.label}
                    onClick={() => card.target && navigate(card.target)}
                    style={{
                      border: "1px solid #ddd",
                      borderRadius: 8,
                      padding: 16,
                      cursor: card.target ? "pointer" : "default",
                      background: "#fafafa",
                    }}
                  >
                    <div style={{ fontSize: 13, color: "#666" }}>{card.label}</div>
                    <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }}>{card.value}</div>
                  </div>
                ))}
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                  gap: 16,
                }}
              >
                {(
                  [
                    { key: "books", label: "Recent Books", target: "books" },
                    { key: "cds", label: "Recent CDs", target: "cds" },
                    { key: "board_games", label: "Recent Board Games", target: "board-games" },
                    { key: "video_games", label: "Recent Video Games", target: "video-games" },
                  ] as const
                ).map(({ key, label, target }) => (
                  <div key={key} style={{ border: "1px solid #e0e0e0", borderRadius: 8, padding: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                      <h2 style={{ fontSize: 15, margin: 0 }}>{label}</h2>
                      <button
                        type="button"
                        onClick={() => navigate(target)}
                        style={{ fontSize: 12, padding: "4px 8px" }}
                      >
                        View all
                      </button>
                    </div>
                    {stats.recent[key].length === 0 ? (
                      <p style={{ color: "#666", fontSize: 13, margin: 0 }}>No entries yet.</p>
                    ) : (
                      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, display: "grid", gap: 4 }}>
                        {stats.recent[key].map((item) => (
                          <li key={`${key}-${item.id}`}>
                            <strong>{item.title}</strong>
                            {item.creator ? ` — ${item.creator}` : ""}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </section>
      ) : route === "search" ? (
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
