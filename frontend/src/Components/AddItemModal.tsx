import { useState } from "react";

export interface FormFieldSpec {
  key: string;
  label: string;
  type?: "text" | "number";
  required?: boolean;
}

interface AddItemModalProps {
  title: string;
  fields: FormFieldSpec[];
  submitting: boolean;
  onSubmit: (payload: Record<string, string | number | null>) => Promise<void>;
  onClose: () => void;
}

export function AddItemModal({
  title,
  fields,
  submitting,
  onSubmit,
  onClose,
}: AddItemModalProps) {
  const [values, setValues] = useState<Record<string, string>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Record<string, string | number | null> = {};
    for (const f of fields) {
      const raw = (values[f.key] || "").trim();
      payload[f.key] =
        f.type === "number" ? (raw === "" ? null : Number(raw)) : raw || null;
    }
    await onSubmit(payload);
    setValues({});
  };

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        border: "1px solid #ccc",
        borderRadius: 6,
        padding: 14,
        marginBottom: 16,
        backgroundColor: "#fafafa",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
        <strong style={{ fontSize: 15 }}>{title}</strong>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 10,
        }}
      >
        {fields.map((f) => (
          <label
            key={f.key}
            style={{ display: "flex", flexDirection: "column", fontSize: 13, gap: 4 }}
          >
            {f.label}
            <input
              type={f.type || "text"}
              required={f.required}
              value={values[f.key] || ""}
              onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
              style={{ padding: 8 }}
            />
          </label>
        ))}
      </div>
      <button type="submit" disabled={submitting} style={{ marginTop: 12, padding: "8px 16px" }}>
        {submitting ? "Saving..." : "Save Item"}
      </button>
    </form>
  );
}
