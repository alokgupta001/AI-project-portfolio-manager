"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type ButtonHTMLAttributes,
} from "react";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger";
}) {
  return (
    <button
      className={`button ${variant} ${className}`}
      data-autofocus={props.autoFocus || undefined}
      {...props}
    />
  );
}
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "success" | "warning";
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function StatePanel({
  title,
  children,
  kind = "empty",
  action,
}: {
  title: string;
  children: ReactNode;
  kind?: "empty" | "error" | "forbidden" | "partial";
  action?: ReactNode;
}) {
  return (
    <section
      className={`state-panel state-${kind}`}
      role={kind === "error" ? "alert" : undefined}
    >
      <span className="state-symbol" aria-hidden="true">
        {kind === "error" ? "!" : "◇"}
      </span>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </section>
  );
}
export function Skeleton({ label = "Loading workspace" }: { label?: string }) {
  return (
    <div role="status" className="skeleton">
      <span>{label}…</span>
      <div aria-hidden="true" />
      <div aria-hidden="true" />
      <div aria-hidden="true" />
    </div>
  );
}
export function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: ReactNode;
  detail: string;
}) {
  return (
    <article className="metric-card">
      <p>{label}</p>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}
export function Modal({
  open,
  onClose,
  title,
  children,
  drawer = false,
  id,
  className = "",
  dismissOnBackdrop = false,
  trapFocus = false,
  closeOnEscape = false,
  returnFocusTo,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  drawer?: boolean;
  id?: string;
  className?: string;
  dismissOnBackdrop?: boolean;
  trapFocus?: boolean;
  closeOnEscape?: boolean;
  returnFocusTo?: RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const requestClose = () => {
    if (
      ref.current?.querySelector('form[data-unsaved="true"]') &&
      !window.confirm(
        "Discard unsaved changes? Your saved record will not change.",
      )
    )
      return;
    onClose();
  };
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const previous =
      returnFocusTo?.current ?? (document.activeElement as HTMLElement | null);
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus="true"]')?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open, returnFocusTo]);
  return (
    <dialog
      ref={ref}
      id={id}
      aria-label={title}
      className={["modal", drawer && "drawer", className]
        .filter(Boolean)
        .join(" ")}
      onClick={(event) => {
        if (!dismissOnBackdrop || event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX >= bounds.right ||
          event.clientY < bounds.top ||
          event.clientY >= bounds.bottom
        ) {
          requestClose();
        }
      }}
      onKeyDownCapture={(event) => {
        if (!closeOnEscape || event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        requestClose();
      }}
      onKeyDown={(event) => {
        if (!trapFocus || event.key !== "Tab") return;
        const controls = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            "a[href], button, input, select, textarea, [tabindex]",
          ),
        ).filter(
          (control) =>
            control.tabIndex >= 0 &&
            !control.matches(":disabled") &&
            control.getClientRects().length > 0,
        );
        const first = controls[0];
        const last = controls.at(-1);
        if (
          (event.shiftKey && document.activeElement === first) ||
          (!event.shiftKey && document.activeElement === last)
        ) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id={headingId}>{title}</h2>
        <Button
          variant="secondary"
          onClick={requestClose}
          aria-label={`Close ${title}`}
        >
          ×
        </Button>
      </div>
      {children}
    </dialog>
  );
}
export type Confirmation = {
  title: string;
  description: string;
  confirm: () => Promise<void>;
};
export function ConfirmDialog({
  value,
  onClose,
}: {
  value: Confirmation | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={!!value}
      onClose={onClose}
      title={value?.title || "Confirm action"}
    >
      <p>{value?.description}</p>
      <div className="actions">
        <Button variant="secondary" autoFocus onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            const run = value?.confirm;
            onClose();
            void run?.();
          }}
        >
          Confirm change
        </Button>
      </div>
    </Modal>
  );
}
export type Column<T> = {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  sort?: (row: T) => string | number;
};
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  caption,
  searchText,
  pageSize = 5,
  external = false,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  caption: string;
  searchText: (row: T) => string;
  pageSize?: number;
  external?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState({ key: "", descending: false });
  const [density, setDensity] = useState("comfortable");
  const [size, setSize] = useState(pageSize);
  const column = columns.find((c) => c.key === sort.key);
  const filtered = rows.filter((r) =>
    searchText(r).toLowerCase().includes(query.toLowerCase()),
  );
  if (column?.sort)
    filtered.sort(
      (a, b) =>
        String(column.sort!(a)).localeCompare(
          String(column.sort!(b)),
          undefined,
          { numeric: true },
        ) * (sort.descending ? -1 : 1),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, pages - 1);
  const displayed = external
    ? filtered
    : filtered.slice(current * size, (current + 1) * size);
  return (
    <div className="data-table">
      <div className="table-tools">
        {!external && (
          <Field label={`Filter ${caption}`}>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Search loaded records…"
            />
          </Field>
        )}
        <Field label={`Density for ${caption}`}>
          <select value={density} onChange={(e) => setDensity(e.target.value)}>
            <option value="comfortable">Comfortable</option>
            <option value="compact">Compact</option>
          </select>
        </Field>
        {!external && (
          <Field label={`Rows per page for ${caption}`}>
            <select
              value={size}
              onChange={(e) => {
                setSize(Number(e.target.value));
                setPage(0);
              }}
            >
              {Array.from(new Set([pageSize, 5, 10, 25, 50]))
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n} rows
                  </option>
                ))}
            </select>
          </Field>
        )}
      </div>
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label={`${caption} table`}
      >
        <table data-density={density}>
          <caption>
            {caption} · {filtered.length}{" "}
            {external ? "records on this page" : "matching loaded records"}
          </caption>
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={
                    c.key === sort.key
                      ? sort.descending
                        ? "descending"
                        : "ascending"
                      : undefined
                  }
                >
                  {c.sort ? (
                    <button
                      className="sort-button"
                      onClick={() => {
                        setSort({
                          key: c.key,
                          descending: c.key === sort.key && !sort.descending,
                        });
                        setPage(0);
                      }}
                    >
                      {c.label}{" "}
                      <span aria-hidden="true">
                        {sort.key === c.key
                          ? sort.descending
                            ? "↓"
                            : "↑"
                          : "↕"}
                      </span>
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {displayed.map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((c) => (
                  <td key={c.key}>{c.render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filtered.length === 0 && (
        <p className="table-empty">
          No matching records. Try a different filter.
        </p>
      )}
      {!external && query && (
        <Button
          variant="secondary"
          onClick={() => {
            setQuery("");
            setPage(0);
          }}
        >
          Clear filters
        </Button>
      )}
      {!external && (
        <div className="pagination">
          <span>
            Page {current + 1} of {pages}
          </span>
          <div className="actions">
            <Button
              variant="secondary"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={current === pages - 1}
              onClick={() => setPage(current + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
export function ChartFrame({
  title,
  description,
  children,
  table,
}: {
  title: string;
  description: string;
  children: ReactNode;
  table: ReactNode;
}) {
  return (
    <section className="panel chart-frame">
      <h2>{title}</h2>
      <p className="muted">{description}</p>
      <div aria-hidden="true">{children}</div>
      <details>
        <summary>View chart data table</summary>
        {table}
      </details>
    </section>
  );
}
