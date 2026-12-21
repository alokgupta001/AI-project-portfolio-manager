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
  const listKey = `${kind}|${q}|${offset}|${refreshKey}`;
  const [listLoadedKey, setListLoadedKey] = useState("");
  const [selectedLabel, setSelectedLabel] = useState<{
    key: string;
    name: string;
    settled: boolean;
  } | null>(null);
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
            setListLoadedKey(listKey);
          }
        })
        .catch((e) => {
          if (live) {
            setRows([]);
            setError(e.message);
            setListLoadedKey(listKey);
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
  }, [api, kind, listKey, q, offset, refreshKey]);
  const labelKey = value ? `${kind}:${value}:${refreshKey}` : "";
  const inRows = Boolean(value && rows.some((r) => r.id === value));
  useEffect(() => {
    if (!value || inRows || listLoadedKey !== listKey || error) {
      setSelectedLabel(null);
      return;
    }
    setSelectedLabel({ key: labelKey, name: "", settled: false });
    const controller = new AbortController();
    let live = true;
    if (kind === "people") {
      void fetchAllActivePeople(transport, controller.signal)
        .then((res) => {
          if (!live) return;
          const name = res.names.get(value) ?? "";
          setSelectedLabel({ key: labelKey, name, settled: true });
        })
        .catch(() => {
          if (live) {
            setSelectedLabel({ key: labelKey, name: "", settled: true });
          }
        });
    } else {
      void api<{ data?: { name?: string }; name?: string }>(
        `delivery/${kind}/${encodeURIComponent(value)}`,
      )
        .then((rec) => {
          if (!live) return;
          const name = rec.data?.name ?? rec.name ?? "";
          setSelectedLabel({ key: labelKey, name, settled: true });
        })
        .catch(() => {
          if (live) {
            setSelectedLabel({ key: labelKey, name: "", settled: true });
          }
        });
    }
    return () => {
      live = false;
      controller.abort();
    };
  }, [
    api,
    error,
    inRows,
    kind,
    labelKey,
    listKey,
    listLoadedKey,
    transport,
    value,
  ]);
  const fallbackOptionLabel =
    selectedLabel?.key === labelKey && selectedLabel.settled
      ? selectedLabel.name || "Selected record (inactive or unavailable)"
      : listLoadedKey === listKey && error
        ? "Selected record (inactive or unavailable)"
        : "Loading selection…";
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
          {value && !inRows && (
            <option value={value}>{fallbackOptionLabel}</option>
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
