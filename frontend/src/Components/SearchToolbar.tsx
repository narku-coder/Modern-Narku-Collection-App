interface FieldOption {
  key: string;
  label: string;
}

interface SearchToolbarProps {
  query: string;
  field: string;
  fields: FieldOption[];
  placeholder: string;
  onQueryChange: (value: string) => void;
  onFieldChange: (value: string) => void;
  action?: React.ReactNode;
}

export function SearchToolbar({
  query,
  field,
  fields,
  placeholder,
  onQueryChange,
  onFieldChange,
  action,
}: SearchToolbarProps) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
      <input
        type="search"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder={placeholder}
        style={{ flex: 1, minWidth: 200, padding: 8 }}
      />
      <select value={field} onChange={(e) => onFieldChange(e.target.value)} style={{ padding: 8 }}>
        {fields.map((f) => (
          <option key={f.key} value={f.key}>
            {f.label}
          </option>
        ))}
      </select>
      {action}
    </div>
  );
}
