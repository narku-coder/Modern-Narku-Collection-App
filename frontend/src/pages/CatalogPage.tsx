import { useCallback, useEffect, useState } from "react";
import { ApiError, type PaginationMeta } from "../api/client";
import { createItem, listItems, type ResourceKey } from "../api/items";
import { useAuth } from "../auth/AuthContext";
import { AddItemModal, type FormFieldSpec } from "../components/AddItemModal";
import { ItemsTable, type TableColumn } from "../components/ItemsTable";
import { SearchToolbar } from "../components/SearchToolbar";

const RESOURCE_UI: Record<
  ResourceKey,
  { label: string; idKeys: string[]; columns: TableColumn[]; insertFields: FormFieldSpec[] }
> = {
  books: {
    label: "Books",
    idKeys: ["book_id", "id"],
    columns: [
      { key: "title", label: "Title" },
      { key: "author", label: "Author" },
      { key: "year_published", label: "Year" },
      { key: "publisher", label: "Publisher" },
    ],
    insertFields: [
      { key: "title", label: "Title", required: true },
      { key: "author", label: "Author", required: true },
      { key: "year_published", label: "Year Published", type: "number" },
      { key: "publisher", label: "Publisher" },
    ],
  },
  cds: {
    label: "CDs",
    idKeys: ["cd_id", "id"],
    columns: [
      { key: "title", label: "Title" },
      { key: "artist", label: "Artist" },
      { key: "year_released", label: "Year" },
      { key: "label", label: "Label" },
    ],
    insertFields: [
      { key: "title", label: "Title", required: true },
      { key: "artist", label: "Artist", required: true },
      { key: "year_released", label: "Year Released", type: "number" },
      { key: "label", label: "Label" },
    ],
  },
  "board-games": {
    label: "Board Games",
    idKeys: ["board_game_id", "id"],
    columns: [
      { key: "title", label: "Title" },
      { key: "company", label: "Company" },
      { key: "year_released", label: "Year" },
      { key: "category", label: "Category" },
    ],
    insertFields: [
      { key: "title", label: "Title", required: true },
      { key: "company", label: "Company", required: true },
      { key: "year_released", label: "Year Released", type: "number" },
      { key: "category", label: "Category" },
    ],
  },
  "video-games": {
    label: "Video Games",
    idKeys: ["game_id", "id"],
    columns: [
      { key: "title", label: "Title" },
      { key: "developer", label: "Developer" },
      { key: "year_released", label: "Year" },
      { key: "genre", label: "Genre" },
    ],
    insertFields: [
      { key: "title", label: "Title", required: true },
      { key: "developer", label: "Developer", required: true },
      { key: "year_released", label: "Year Released", type: "number" },
      { key: "genre", label: "Genre" },
    ],
  },
};

export function CatalogPage({ resource }: { resource: ResourceKey }) {
  const { token, canWrite } = useAuth();
  const ui = RESOURCE_UI[resource];

  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, per_page: 25, total: 0 });
  const [query, setQuery] = useState("");
  const [field, setField] = useState("title");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listItems(resource, { q: query, field, page, perPage: 25 });
      setItems(res.items as unknown as Record<string, unknown>[]);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load catalog");
    } finally {
      setLoading(false);
    }
  }, [resource, query, field, page]);

  useEffect(() => {
    setPage(1);
    setQuery("");
    setField("title");
    setShowAdd(false);
    setNotice(null);
  }, [resource]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(timer);
  }, [load]);

  const handleCreate = async (payload: Record<string, string | number | null>) => {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await createItem(resource, payload as never, token);
      setNotice(`Added item to ${ui.label}.`);
      setShowAdd(false);
      await load();
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setError("Curator/admin Bearer token required to add items.");
      } else {
        setError(err instanceof Error ? err.message : "Failed to create item");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section>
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

      <SearchToolbar
        query={query}
        field={field}
        fields={ui.columns}
        placeholder={`Search ${ui.label.toLowerCase()}...`}
        onQueryChange={(val: string) => {
          setQuery(val);
          setPage(1);
        }}
        onFieldChange={(val: string) => {
          setField(val);
          setPage(1);
        }}
        action={
          canWrite ? (
            <button type="button" onClick={() => setShowAdd((v) => !v)}>
              {showAdd ? "Cancel" : `Add ${ui.label.slice(0, -1)}`}
            </button>
          ) : null
        }
      />

      {showAdd && canWrite && (
        <AddItemModal
          title={`Add to ${ui.label}`}
          fields={ui.insertFields}
          submitting={submitting}
          onSubmit={handleCreate}
          onClose={() => setShowAdd(false)}
        />
      )}

      {loading ? (
        <p>Loading {ui.label.toLowerCase()}...</p>
      ) : (
        <ItemsTable
          items={items}
          columns={ui.columns}
          idKeys={ui.idKeys}
          meta={meta}
          onPageChange={setPage}
        />
      )}
    </section>
  );
}
