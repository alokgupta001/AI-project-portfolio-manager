"use client";
import { useEffect, useState } from "react";
import { fetchAllActivePeople } from "./people-lookup";
import { usePilotApi } from "./pilot-api";

export function RecordSelect({
  transport,
  kind,
  label,
  value,
  onChange,
  name,
  required = false,
  emptyLabel = "None",
  refreshKey = 0,
}: {
  transport: typeof fetch;
  kind: string;
  label: string;
  value?: string;
  onChange?: (value: string) => void;
  name?: string;
  required?: boolean;
  emptyLabel?: string;
  refreshKey?: number;
}) {
  const api = usePilotApi(transport);
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<{ id: string; name: string }[]>([]);
  const [selectedLabel, setSelectedLabel] = useState<string>("");
  const [next, setNext] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setBusy(true);
    setError("");
    const timer = setTimeout(() => {
      void api<
        | { items: { id: string; data: { name: string } }[]; total: number }
        | { id: string; name: string }[]
      >(
        `delivery/${kind}?` +
          new URLSearchParams({ q, offset: String(offset), limit: "25" }),
      )
        .then((p) => {
          if (live) {
            const items = Array.isArray(p)
              ? p
              : p.items.map((r) => ({ id: r.id, name: r.data.name }));
            setRows(items);
            setNext(
              Array.isArray(p) ? items.length === 25 : offset + 25 < p.total,
            );
          }
        })
        .catch((e) => {
          if (live) {
            setRows([]);
            setError(e.message);
          }
        })
        .finally(() => {
          if (live) setBusy(false);
        });
    }, 150);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, kind, q, offset, refreshKey]);
  useEffect(() => {
    if (!value || rows.some((r) => r.id === value)) {
      setSelectedLabel("");
      return;
    }
    const controller = new AbortController();
    let live = true;
    if (kind === "people") {
      void fetchAllActivePeople(transport, controller.signal)
        .then((res) => {
          if (!live) return;
          setSelectedLabel(res.names.get(value) ?? "");
        })
        .catch(() => {
          if (live) setSelectedLabel("");
        });
    } else {
      void api<{ data?: { name?: string }; name?: string }>(
        `delivery/${kind}/${encodeURIComponent(value)}`,
      )
        .then((rec) => {
          if (!live) return;
          setSelectedLabel(rec.data?.name ?? rec.name ?? "");
        })
        .catch(() => {
          if (live) setSelectedLabel("");
        });
    }
    return () => {
      live = false;
      controller.abort();
    };
  }, [api, kind, rows, transport, value]);
  return (
    <div className="reference-field">
      <label>
        Find {label.toLowerCase()}
        <input
          type="search"
          value={q}
          maxLength={160}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
        />
      </label>
      <label>
        {label}
        <select
          name={name}
          required={required}
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
        >
          <option value="">{required ? "Select…" : emptyLabel}</option>
          {value && !rows.some((r) => r.id === value) && (
            <option value={value}>
              {selectedLabel || "Selected record (inactive or unavailable)"}
            </option>
          )}
          {rows.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      {busy && <p role="status">Loading choices…</p>}
      {error && <p role="alert">{error}</p>}
      {!busy && !error && !rows.length && <p>No permitted choices match.</p>}
      <button
        type="button"
        disabled={!offset || busy}
        onClick={() => setOffset(offset - 25)}
      >
        Previous {label.toLowerCase()}
      </button>
      <button
        type="button"
        disabled={!next || busy}
        onClick={() => setOffset(offset + 25)}
      >
        Next {label.toLowerCase()}
      </button>
    </div>
  );
}
