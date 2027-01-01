import type { ResourceKey } from "../api/items";

export type RouteMode = ResourceKey | "search";

const TABS: { key: RouteMode; label: string }[] = [
  { key: "books", label: "Books" },
  { key: "cds", label: "CDs" },
  { key: "board-games", label: "Board Games" },
  { key: "video-games", label: "Video Games" },
  { key: "search", label: "Global Search" },
];

interface CategoryTabsProps {
  active: RouteMode;
  onSelect: (route: RouteMode) => void;
}

export function CategoryTabs({ active, onSelect }: CategoryTabsProps) {
  return (
    <nav style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
      {TABS.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onSelect(tab.key)}
          style={{
            padding: "8px 14px",
            fontWeight: active === tab.key ? 700 : 400,
            borderBottom: active === tab.key ? "2px solid #1f4e79" : "1px solid #ccc",
            cursor: "pointer",
          }}
        >
          {tab.label}
        </button>
      ))}
    </nav>
  );
}
