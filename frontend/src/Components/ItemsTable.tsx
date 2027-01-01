import type { PaginationMeta } from "../api/client";

export interface TableColumn {
  key: string;
  label: string;
}

interface ItemsTableProps {
  items: Record<string, unknown>[];
  columns: TableColumn[];
  idKeys: string[];
  meta: PaginationMeta;
  onPageChange: (nextPage: number) => void;
}

function getRowKey(row: Record<string, unknown>, idKeys: string[], index: number): string {
  for (const key of idKeys) {
    const val = row[key];
    if (val !== undefined && val !== null) return String(val);
  }
  return `row-${index}`;
}

export function ItemsTable({ items, columns, idKeys, meta, onPageChange }: ItemsTableProps) {
  const totalPages = Math.max(1, Math.ceil((meta.total || 0) / (meta.per_page || 25)));

  return (
    <div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={{ textAlign: "left", borderBottom: "2px solid #ccc", padding: 8 }}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={columns.length} style={{ padding: 12, color: "#666" }}>
                  No items found.
                </td>
              </tr>
            ) : (
              items.map((row, idx) => (
                <tr
                  key={getRowKey(row, idKeys, idx)}
                  style={{ backgroundColor: idx % 2 === 1 ? "#f9f9f9" : "transparent" }}
                >
                  {columns.map((col) => (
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

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginTop: 12,
        }}
      >
        <span style={{ fontSize: 13, color: "#555" }}>
          Page {meta.page} of {totalPages} ({meta.total} total)
        </span>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            disabled={meta.page <= 1}
            onClick={() => onPageChange(Math.max(1, meta.page - 1))}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={meta.page >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, meta.page + 1))}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
