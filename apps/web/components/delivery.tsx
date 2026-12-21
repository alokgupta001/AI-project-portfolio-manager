"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { apiError } from "./api-error";
import { createApiClient } from "@ppm/contracts";
import type { components } from "@ppm/contracts/schema";
import { PortfolioComparison, subtractDecimals } from "./portfolio-comparison";
import {
  ProjectBudgetSummary,
  ProjectGrid,
  ProjectHealthBadge,
  ProjectsHeader,
  matchesHealthFilter,
  useProjectDirectoryJoins,
  type ProjectHealthFilter,
  type ProjectLayout,
} from "./project-directory";
import { ProjectBriefing } from "./project-briefing";
import { ProjectBoard, WorkItemDetailsModal } from "./project-board";
import {
  DeliverySectionsMeta,
  type PrimarySection,
  ProjectOverviewSummary,
  ProjectPrimaryNav,
  ProjectSectionContextPanel,
  ProjectWorkspaceHeader,
  sectionGroupForKind,
  useProjectBriefing,
  useProjectContextData,
} from "./project-workspace";
import { Icon } from "./icon";
import { resolveOwnerLabel } from "./people-lookup";
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  Field,
  MetricCard,
  Modal,
  Skeleton,
  StatePanel,
  type Confirmation,
} from "./ui";
import {
  fields,
  labels,
  immutable,
  type DeliveryInput,
  type DeliveryRecord,
  type FieldSpec,
  type Kind,
} from "./delivery-fields";

type Client = ReturnType<typeof createApiClient>;
type Account = components["schemas"]["AccountView"];
type Summary = components["schemas"]["SummaryView"];

const projectLinkKinds = [
  "work_items",
  "risks",
  "milestones",
  "baselines",
  "metric_plans",
  "blockers",
  "status_updates",
  "budget_lines",
  "expenditures",
  "allocations",
] as const satisfies readonly Kind[];

function isProjectLinkKind(
  value: string | null,
): value is (typeof projectLinkKinds)[number] {
  return projectLinkKinds.some((kind) => kind === value);
}

const sectionUrlKinds = [...projectLinkKinds, "dependencies"] as const;

function isSectionUrlKind(
  value: string | null,
): value is (typeof sectionUrlKinds)[number] {
  return sectionUrlKinds.some((kind) => kind === value);
}

type ProjectCitation = { projectId: string; kind: string | null; id: string };

function recordFields(record: DeliveryRecord) {
  const { data } = record;
  return [
    ["Type", labels[data.kind]],
    ["Revision", record.revision],
    ["Status", "status" in data ? data.status : null],
    ["Due date", "due_date" in data ? data.due_date : null],
    ["Actual date", "actual_date" in data ? data.actual_date : null],
    ["Start date", "start_date" in data ? data.start_date : null],
    ["End date", "end_date" in data ? data.end_date : null],
  ] as const;
}
function check<T>(r: { data?: T; error?: unknown; response: Response }): T {
  if (!r.response.ok) {
    throw new Error(apiError(r.error, r.response.status));
  }
  return r.data as T;
}
export function RelatedName({
  client,
  kind,
  id,
}: {
  client: Client;
  kind: Kind;
  id: string;
}) {
  const [name, setName] = useState("Loading reference…");
  useEffect(() => {
    let current = true;
    void client
      .GET("/api/v1/delivery/{kind}/{id_}", {
        params: { path: { kind, id_: id } },
      })
      .then((result) => {
        if (current) setName(check(result).data.name);
      })
      .catch(() => {
        if (current) setName("Unavailable reference");
      });
    return () => {
      current = false;
    };
  }, [client, kind, id]);
  return kind === "projects" ? (
    <a href={`/projects/${id}`}>{name}</a>
  ) : (
    <span>{name}</span>
  );
}
function Relationship({
  row,
  client,
}: {
  row: DeliveryRecord;
  client: Client;
}) {
  const d = row.data;
  if (d.kind === "dependencies")
    return (
      <span>
        <RelatedName client={client} kind="projects" id={d.project_id} />
        {d.source_milestone_id && (
          <>
            {" "}
            /{" "}
            <RelatedName
              client={client}
              kind="milestones"
              id={d.source_milestone_id}
            />
          </>
        )}
        {d.source_work_item_id && (
          <>
            {" "}
            /{" "}
            <RelatedName
              client={client}
              kind="work_items"
              id={d.source_work_item_id}
            />
          </>
        )}
        {" → "}
        <RelatedName client={client} kind="projects" id={d.target_project_id} />
        {d.target_milestone_id && (
          <>
            {" "}
            /{" "}
            <RelatedName
              client={client}
              kind="milestones"
              id={d.target_milestone_id}
            />
          </>
        )}
        {d.target_work_item_id && (
          <>
            {" "}
            /{" "}
            <RelatedName
              client={client}
              kind="work_items"
              id={d.target_work_item_id}
            />
          </>
        )}
        <small>Predecessor → successor</small>
      </span>
    );
  if (d.kind === "alignments")
    return (
      <span>
        <RelatedName client={client} kind="goals" id={d.goal_id} />
        <small>
          Weight {d.weight} · contribution {d.contribution}
        </small>
      </span>
    );
  return null;
}
function Reference({
  spec,
  value,
  onChange,
  client,
  projectId,
}: {
  spec: FieldSpec;
  value: string;
  onChange: (v: string) => void;
  client: Client;
  projectId?: string;
}) {
  const [query, setQuery] = useState("");
  const [choiceOffset, setChoiceOffset] = useState(0);
  const [choiceNext, setChoiceNext] = useState(false);
  const [options, setOptions] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let valid = true;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          let rows: { id: string; name: string }[] = [];
          if (spec.reference === "people")
            rows = check(
              await client.GET("/api/v1/delivery/people", {
                params: {
                  query: { q: query, offset: choiceOffset, limit: 25 },
                },
              }),
            );
          else {
            const scope = [
              "sprints",
              "work_items",
              "milestones",
              "expenditures",
            ].includes(spec.reference || "")
              ? projectId
              : undefined;
            const r = check(
              await client.GET("/api/v1/delivery/{kind}", {
                params: {
                  path: { kind: spec.reference as Kind },
                  query: {
                    q: query,
                    project_id: scope,
                    limit: 25,
                    offset: choiceOffset,
                  },
                },
              }),
            );
            setChoiceNext(choiceOffset + 25 < r.total);
            rows = r.items.map((x) => ({ id: x.id, name: x.data.name }));
            if (value && !rows.some((x) => x.id === value)) {
              const selected = await client.GET(
                "/api/v1/delivery/{kind}/{id_}",
                {
                  params: {
                    path: { kind: spec.reference as Kind, id_: value },
                  },
                },
              );
              if (selected.data)
                rows.push({ id: value, name: selected.data.data.name });
            }
          }
          if (valid) {
            if (spec.reference === "people") setChoiceNext(rows.length === 25);
            setOptions(rows);
            setError("");
          }
        } catch (e) {
          if (valid)
            setError(e instanceof Error ? e.message : "Choices unavailable");
        }
      })();
    }, 150);
    return () => {
      valid = false;
      clearTimeout(timer);
    };
  }, [spec.reference, value, query, projectId, client, choiceOffset]);
  return (
    <div className="reference-field">
      <button
        type="button"
        disabled={!choiceOffset}
        onClick={() => setChoiceOffset(choiceOffset - 25)}
      >
        Previous choices
      </button>
      <button
        type="button"
        disabled={!choiceNext}
        onClick={() => setChoiceOffset(choiceOffset + 25)}
      >
        Next choices
      </button>
      <Field label={`Find ${spec.label.toLowerCase()}`}>
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setChoiceOffset(0);
          }}
          placeholder="Search available choices"
        />
      </Field>
      <Field label={spec.label}>
        <select
          required={spec.required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{spec.required ? "Select…" : "None"}</option>
          {value && !options.some((o) => o.id === value) && (
            <option value={value}>
              {value.slice(0, 8)} (current reference)
            </option>
          )}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} · {o.id.slice(0, 8)}
            </option>
          ))}
        </select>
      </Field>
      {error && <p role="alert">{error}</p>}
      <small className="muted">Up to 100 matching authorized choices.</small>
    </div>
  );
}
export function RecordEditor({
  kind,
  row,
  projectId,
  portfolioId,
  currency,
  resourceId,
  client,
  reviewOnly = false,
  onStateChange,
  onSaved,
  onClose,
}: {
  kind: Kind;
  row: DeliveryRecord | null;
  projectId?: string;
  portfolioId?: string;
  currency?: string;
  resourceId?: string;
  client: Client;
  reviewOnly?: boolean;
  onStateChange?: (state: { dirty: boolean; pending: boolean }) => void;
  onSaved: () => void;
  onClose: () => void;
}) {
  const initial: Record<string, string | boolean> = {
    name: "",
    description: "",
    archived: false,
  };
  for (const f of fields[kind])
    initial[f.key] = f.default ?? (f.type === "checkbox" ? false : "");
  if (projectId && fields[kind].some((f) => f.key === "project_id"))
    initial.project_id = projectId;
  if (portfolioId && fields[kind].some((f) => f.key === "portfolio_id"))
    initial.portfolio_id = portfolioId;
  if (currency && fields[kind].some((f) => f.key === "currency"))
    initial.currency = currency;
  if (row)
    for (const [key, v] of Object.entries(row.data))
      initial[key] = v === null ? "" : typeof v === "boolean" ? v : String(v);
  if (resourceId && fields[kind].some((f) => f.key === "resource_id"))
    initial.resource_id = resourceId;
  const [values, setValues] = useState(initial);
  const [originalValues] = useState(() => JSON.stringify(initial));
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pendingRef = useRef(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [command] = useState(() => crypto.randomUUID());
  const dirty = JSON.stringify(values) !== originalValues || reason !== "";
  useEffect(() => {
    pendingRef.current = busy;
    onStateChange?.({ dirty, pending: busy });
  }, [dirty, busy, onStateChange]);
  useEffect(
    () => () => {
      onStateChange?.({ dirty: false, pending: pendingRef.current });
    },
    [onStateChange],
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function save() {
    if (reviewOnly) {
      setError("Review only is enabled. Turn it off to save changes.");
      return;
    }
    setBusy(true);
    pendingRef.current = true;
    setError("");
    try {
      const body: Record<string, unknown> = {
        kind,
        name: values.name,
        description: values.description,
        archived: values.archived,
      };
      for (const f of fields[kind])
        body[f.key] =
          f.type === "checkbox"
            ? Boolean(values[f.key])
            : values[f.key] === "" && f.key !== "holidays" && !f.emptyString
              ? null
              : values[f.key];
      if (row)
        check(
          await client.PATCH("/api/v1/delivery/{kind}/{id_}", {
            params: {
              path: { kind, id_: row.id },
              header: { "if-match": row.revision, "x-change-reason": reason },
            },
            body: body as DeliveryInput,
          }),
        );
      else
        check(
          await client.POST("/api/v1/delivery/{kind}", {
            params: { path: { kind }, header: { "idempotency-key": command } },
            body: body as DeliveryInput,
          }),
        );
      pendingRef.current = false;
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save");
    } finally {
      pendingRef.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <form
        className="delivery-form"
        data-unsaved={dirty}
        onSubmit={(e) => {
          e.preventDefault();
          if (
            row &&
            (values.archived !== row.data.archived ||
              kind === "grants" ||
              kind === "resource_access")
          )
            setConfirmation({
              title: "Confirm access or archive change?",
              description:
                "This change affects visibility or permissions. Existing history will be retained.",
              confirm: save,
            });
          else void save();
        }}
      >
        {error && (
          <p role="alert" className="notice error">
            {/[.!?]$/.test(error) ? error : `${error}.`} Your unsaved values are
            retained.
          </p>
        )}
        <Field label="Name">
          <input
            required
            maxLength={160}
            value={String(values.name)}
            onChange={(e) => setValues({ ...values, name: e.target.value })}
          />
        </Field>
        {kind !== "time_off" && (
          <Field
            label={kind === "baselines" ? "Baseline reason" : "Description"}
          >
            <textarea
              required={kind === "baselines"}
              maxLength={4000}
              value={String(values.description)}
              onChange={(e) =>
                setValues({ ...values, description: e.target.value })
              }
            />
          </Field>
        )}
        <div className="delivery-fields">
          {fields[kind]
            .filter(
              (f) =>
                !(projectId && f.key === "project_id") &&
                !(portfolioId && f.key === "portfolio_id"),
            )
            .map((f) => (
              <div key={f.key}>
                {f.reference ? (
                  <Reference
                    spec={f}
                    value={String(values[f.key] || "")}
                    client={client}
                    projectId={
                      f.key.startsWith("target_")
                        ? String(values.target_project_id || "")
                        : String(values.project_id || projectId || "")
                    }
                    onChange={(v) => setValues({ ...values, [f.key]: v })}
                  />
                ) : (
                  <Field label={f.label}>
                    {f.options ? (
                      <select
                        value={String(values[f.key] ?? "")}
                        onChange={(e) =>
                          setValues({ ...values, [f.key]: e.target.value })
                        }
                      >
                        {f.label.includes("(optional)") && (
                          <option value="">Unknown</option>
                        )}
                        {f.options.map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    ) : f.type === "checkbox" ? (
                      <input
                        type="checkbox"
                        checked={Boolean(values[f.key])}
                        onChange={(e) =>
                          setValues({ ...values, [f.key]: e.target.checked })
                        }
                      />
                    ) : (
                      <input
                        type={f.type || "text"}
                        required={f.required}
                        step={f.step}
                        value={String(values[f.key] ?? "")}
                        onChange={(e) =>
                          setValues({ ...values, [f.key]: e.target.value })
                        }
                      />
                    )}
                  </Field>
                )}
                {row &&
                  f.key === "status" &&
                  (row.data.kind === "work_items" ||
                    row.data.kind === "projects" ||
                    row.data.kind === "risks" ||
                    row.data.kind === "sprints") &&
                  (() => {
                    const current = row.data.status;
                    const rules: Record<string, Record<string, string[]>> = {
                      work_items: {
                        backlog: ["ready"],
                        ready: ["backlog", "in_progress"],
                        in_progress: ["ready", "done"],
                        done: ["in_progress"],
                      },
                      projects: {
                        draft: ["active", "cancelled"],
                        active: ["on_hold", "completed", "cancelled"],
                        on_hold: ["active", "cancelled"],
                        completed: ["active"],
                        cancelled: ["active"],
                      },
                      risks: {
                        open: ["mitigating", "accepted", "closed"],
                        mitigating: ["open", "accepted", "closed"],
                        accepted: ["open", "closed"],
                        closed: ["open"],
                      },
                      sprints: {
                        planned: ["active"],
                        active: ["closed"],
                        closed: [],
                      },
                    };
                    const flow: Record<string, string> = {
                      work_items: " (backlog → ready → in_progress → done)",
                      sprints: " (planned → active → closed)",
                    };
                    const next = rules[row.data.kind][current] ?? [];
                    const needsReason =
                      (row.data.kind === "work_items" && current === "done") ||
                      (row.data.kind === "risks" && current === "closed") ||
                      (row.data.kind === "projects" &&
                        (current === "completed" || current === "cancelled"));
                    return (
                      <p className="muted">
                        Allowed next from {current}: {next.join(", ") || "none"}
                        {flow[row.data.kind] ?? ""}.
                        {needsReason
                          ? " Reopening requires a Change reason."
                          : ""}
                      </p>
                    );
                  })()}
              </div>
            ))}
        </div>
        {row && (
          <>
            <Field label="Change reason (required when reopening)">
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={1000}
              />
            </Field>
            {!immutable.includes(kind) && (
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={Boolean(values.archived)}
                  onChange={(e) =>
                    setValues({ ...values, archived: e.target.checked })
                  }
                />
                Archived
              </label>
            )}
            <p className="muted">
              Revision {row.revision}. A stale edit is rejected; close and
              reload to use the current revision.
            </p>
          </>
        )}
        <div className="actions">
          <Button disabled={busy}>{busy ? "Saving…" : "Save record"}</Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              if (busy) return;
              if (
                !dirty ||
                window.confirm(
                  "Discard unsaved changes? Your saved record will not change.",
                )
              )
                onClose();
            }}
          >
            Cancel
          </Button>
        </div>
      </form>
      <ConfirmDialog
        value={confirmation}
        onClose={() => setConfirmation(null)}
      />
    </>
  );
}
function Timeline({
  rows,
  baseline,
}: {
  rows: DeliveryRecord[];
  baseline?: components["schemas"]["BaselineView"];
}) {
  const dated = rows.flatMap((r) => {
    const d = r.data as unknown as Record<string, string>;
    const end = d.due_date || d.end_date || d.target_end_date;
    const start = d.start_date || end;
    return start && end ? [{ id: r.id, name: d.name, start, end }] : [];
  });
  const times = dated.flatMap((r) => [Date.parse(r.start), Date.parse(r.end)]);
  const first = Math.min(...times);
  const span = Math.max(86400000, Math.max(...times) - first);
  return (
    <section className="panel">
      <h2>Delivery timeline</h2>
      <p className="muted">
        Current milestones page and up to 100 work items, in calendar days.
        Forecast changes do not rewrite saved baselines.{" "}
        {baseline
          ? `Latest baseline: version ${baseline.version}.`
          : "No baseline captured yet."}
      </p>
      {dated.length ? (
        <>
          <div className="gantt" aria-hidden="true">
            {dated.map((r) => (
              <div className="gantt-row" key={r.id}>
                <span>{r.name}</span>
                <div className="gantt-track">
                  <b
                    style={{
                      marginLeft: `${((Date.parse(r.start) - first) / span) * 90}%`,
                      width: `${Math.max(1, ((Date.parse(r.end) - Date.parse(r.start)) / span) * 90)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Timeline dates"
          >
            <table>
              <caption>Timeline date alternative</caption>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Start</th>
                  <th scope="col">Finish</th>
                </tr>
              </thead>
              <tbody>
                {dated.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>{r.start}</td>
                    <td>{r.end}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <StatePanel title="No dates to display">
          Add dated work or milestones to build the timeline.
        </StatePanel>
      )}
    </section>
  );
}
function PlanSnapshot({ data }: { data: Record<string, unknown> }) {
  const project = (data.project || {}) as Record<string, unknown>;
  const groups = (data.items || {}) as Record<
    string,
    Record<string, unknown>[]
  >;
  return (
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label="Saved plan details"
    >
      <table>
        <caption>Saved plan — never overwritten by current edits</caption>
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col">Planned start</th>
            <th scope="col">Planned finish / amount</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{String(project.name || "Project")}</td>
            <td>{String(project.start_date || "Not set")}</td>
            <td>
              {String(project.target_end_date || "Not set")} · Forecast{" "}
              {String(project.forecast_end_date || "Not set")}
            </td>
          </tr>
          {Object.entries(groups).flatMap(([kind, rows]) =>
            rows.map((r) => (
              <tr key={String(r.id)}>
                <td>
                  {String(r.name)} <small>({kind.replaceAll("_", " ")})</small>
                </td>
                <td>{String(r.start_date || "—")}</td>
                <td>
                  {String(r.due_date || r.end_date || r.amount || "—")}{" "}
                  {String(r.currency || "")}
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}
export function ChangeDetails({
  before,
  after,
}: {
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
}) {
  const keys = Object.keys(after).filter(
    (k) =>
      ![
        "id",
        "organization_id",
        "snapshot",
        "created_at",
        "updated_at",
      ].includes(k) && JSON.stringify(before?.[k]) !== JSON.stringify(after[k]),
  );
  return (
    <dl className="change-details">
      {keys.map((k) => (
        <div key={k}>
          <dt>{k.replaceAll("_", " ")}</dt>
          <dd>
            {before ? String(before[k] ?? "Not set") + " → " : ""}
            {String(after[k] ?? "Not set")}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Delivery({
  account,
  client,
  transport,
  guided,
  reviewOnly = false,
  onStateChange,
}: {
  account: Account;
  client: Client;
  transport: typeof fetch;
  guided?: { id: string; tab?: Kind };
  reviewOnly?: boolean;
  onStateChange?: (state: { dirty: boolean; pending: boolean }) => void;
}) {
  const path = usePathname();
  const projectId =
    guided?.id ||
    (path.startsWith("/projects/") ? path.split("/")[2] : undefined);
  const forecastView = !!projectId && path.endsWith("/forecasts");
  const top: Kind = path.startsWith("/portfolios")
    ? "portfolios"
    : path.startsWith("/organization")
      ? "settings"
      : "projects";
  const [kind, setKind] = useState<Kind>(
    guided?.tab || (projectId ? "work_items" : top),
  );
  const [citation, setCitation] = useState<ProjectCitation | null>(null);
  const [primarySection, setPrimarySection] =
    useState<PrimarySection>("overview");
  const deliveryTabsRef = useRef<HTMLElement | null>(null);
  const registerRef = useRef<HTMLElement | null>(null);
  const pendingFocusRegister = useRef(false);
  const [workViewMode, setWorkViewMode] = useState<"board" | "list">("board");
  const [readonlyWork, setReadonlyWork] = useState<DeliveryRecord | null>(null);
  const [reviewWork, setReviewWork] = useState<DeliveryRecord | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const citationGeneration = useRef(0);
  const linkedProjectId = guided || forecastView ? undefined : projectId;
  useEffect(() => {
    if (!linkedProjectId) return;
    function readSelection() {
      citationGeneration.current++;
      const params = new URLSearchParams(window.location.search);
      const kind = params.get("kind");
      const id = params.get("record");
      setKind(isSectionUrlKind(kind) ? kind : "work_items");
      setCitation(
        id && linkedProjectId ? { projectId: linkedProjectId, kind, id } : null,
      );
      setQ("");
      setOffset(0);
      setStatus("");
      setArchived(false);
    }
    readSelection();
    window.addEventListener("popstate", readSelection);
    return () => window.removeEventListener("popstate", readSelection);
  }, [linkedProjectId]);
  const [rows, setRows] = useState<DeliveryRecord[]>([]);

  const [portfolio, setPortfolio] = useState<
    components["schemas"]["PortfolioSummary"] | null
  >(null);
  const [portfolioSummaryLoading, setPortfolioSummaryLoading] = useState(false);
  const portfolioSummaryGen = useRef(0);
  useEffect(() => {
    setWorkViewMode("board");
    setReadonlyWork(null);
    pendingFocusRegister.current = false;
  }, [account.organization_id, projectId]);
  const portfolioSummaryAbort = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      portfolioSummaryGen.current += 1;
      portfolioSummaryAbort.current?.abort();
    },
    [account.organization_id],
  );
  const [settings, setSettings] = useState<DeliveryRecord | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [industry, setIndustry] = useState("");
  const [sort, setSort] = useState<"name" | "updated">("name");
  const [archived, setArchived] = useState(false);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!pendingFocusRegister.current || workViewMode !== "list") return;
    const table = registerRef.current?.querySelector<HTMLTableElement>("table");
    if (!table) return;
    pendingFocusRegister.current = false;
    table.setAttribute("tabindex", "-1");
    table.scrollIntoView({ block: "nearest", behavior: "instant" });
    table.focus();
  }, [loading, workViewMode, kind]);
  const [editor, setEditor] = useState<{
    kind: Kind;
    row: DeliveryRecord | null;
  } | null>(null);
  const editorPendingRef = useRef(false);
  const handleEditorStateChange = useCallback(
    (state: { dirty: boolean; pending: boolean }) => {
      editorPendingRef.current = state.pending;
      onStateChange?.(state);
    },
    [onStateChange],
  );
  const [history, setHistory] = useState<
    components["schemas"]["HistoryView"][] | null
  >(null);
  const [timeline, setTimeline] = useState<DeliveryRecord[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [portfolioFilter, setPortfolioFilter] = useState("");
  const [portfolioReady, setPortfolioReady] = useState(false);
  const [projectLayout, setProjectLayout] = useState<ProjectLayout>("table");
  const [healthFilter, setHealthFilter] = useState<ProjectHealthFilter>("All");
  const organizationId = account.organization_id;
  const projectKey = projectId
    ? JSON.stringify([organizationId, projectId, refresh])
    : "";
  const [projectResult, setProjectResult] = useState<{
    key: string;
    client: Client;
    summary?: Summary;
    error?: string;
  } | null>(null);
  const currentProject =
    projectResult?.key === projectKey && projectResult.client === client
      ? projectResult
      : null;
  const summary = currentProject?.summary;
  const activeCitation =
    linkedProjectId && citation?.projectId === linkedProjectId
      ? citation
      : null;
  const linkKind =
    isProjectLinkKind(activeCitation?.kind ?? null) &&
    activeCitation?.kind === kind
      ? kind
      : null;
  const recordId =
    activeCitation &&
    /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(activeCitation.id)
      ? activeCitation.id.toLowerCase()
      : null;
  const recordKey =
    linkKind && recordId
      ? JSON.stringify([projectKey, linkKind, recordId])
      : "";
  const [linkedResult, setLinkedResult] = useState<{
    key: string;
    client: Client;
    record: DeliveryRecord | null;
  } | null>(null);
  const currentLink =
    linkedResult?.key === recordKey && linkedResult.client === client
      ? linkedResult
      : null;
  const linkedRecord = currentLink?.record;
  const linkedBaseline =
    linkKind === "baselines"
      ? summary?.baselines.find(({ id }) => id === recordId)
      : undefined;
  const linkUnavailable =
    activeCitation &&
    (!linkKind ||
      !recordId ||
      Boolean(currentProject?.error) ||
      (linkKind === "baselines" && Boolean(summary) && !linkedBaseline) ||
      currentLink?.record === null);
  useEffect(() => {
    if (!projectId) return;
    let current = true;
    void client
      .GET("/api/v1/delivery/project-summary/{id_}", {
        params: { path: { id_: projectId } },
      })
      .then((response) => {
        const details = check(response);
        const project = details.project;
        if (
          project.id !== projectId ||
          project.organization_id !== organizationId ||
          project.data.kind !== "projects"
        ) {
          throw new Error("This project is unavailable in your current scope.");
        }
        if (current)
          setProjectResult({ key: projectKey, client, summary: details });
      })
      .catch((error: unknown) => {
        if (current)
          setProjectResult({
            key: projectKey,
            client,
            error:
              error instanceof Error ? error.message : "Project unavailable",
          });
      });
    return () => {
      current = false;
    };
  }, [client, organizationId, projectId, projectKey]);

  useEffect(() => {
    if (!summary || !linkKind || linkKind === "baselines" || !recordId) return;
    const generation = ++citationGeneration.current;
    void client
      .GET("/api/v1/delivery/{kind}/{id_}", {
        params: { path: { kind: linkKind, id_: recordId } },
      })
      .then((response) => {
        const record = check(response);
        const data = record.data;
        if (
          record.id !== recordId ||
          record.organization_id !== organizationId ||
          data.kind !== linkKind ||
          !("project_id" in data) ||
          data.project_id !== summary.project.id ||
          data.archived
        ) {
          throw new Error("Linked record unavailable");
        }
        if (generation === citationGeneration.current) {
          setLinkedResult({ key: recordKey, client, record });
          setQ(data.name);
          setOffset(0);
        }
      })
      .catch(() => {
        if (generation === citationGeneration.current) {
          setLinkedResult({ key: recordKey, client, record: null });
          setQ("");
          setOffset(0);
        }
      });
    return () => {
      citationGeneration.current++;
    };
  }, [client, organizationId, summary, linkKind, recordId, recordKey]);
  useEffect(() => {
    setPortfolioFilter(
      new URLSearchParams(window.location.search).get("portfolio") || "",
    );
    setPortfolioReady(true);
  }, []);
  const isProjectsDirectory = top === "projects" && !projectId;
  const projectJoins = useProjectDirectoryJoins({
    enabled: isProjectsDirectory && portfolioReady,
    organizationId,
    portfolioFilter,
    refresh,
    transport,
  });
  function changePortfolioScope(nextPortfolio: string) {
    setPortfolioFilter(nextPortfolio);
    setOffset(0);
    setHealthFilter("All");
    const url = new URL(window.location.href);
    if (nextPortfolio) url.searchParams.set("portfolio", nextPortfolio);
    else url.searchParams.delete("portfolio");
    window.history.replaceState(null, "", url);
  }
  function resetProjectFilters() {
    setQ("");
    setIndustry("");
    setStatus("");
    setArchived(false);
    setHealthFilter("All");
    setOffset(0);
  }
  useEffect(() => {
    if (isProjectsDirectory && !portfolioReady) return;
    let valid = true;
    setLoading(true);
    setError("");
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const config = check(
            await client.GET("/api/v1/delivery/{kind}", {
              params: { path: { kind: "settings" } },
            }),
          );
          const list = check(
            await client.GET("/api/v1/delivery/{kind}", {
              params: {
                path: { kind },
                query: {
                  q,
                  sort,
                  ...(kind === "projects" && industry ? { industry } : {}),
                  status: status || undefined,
                  archived,
                  offset,
                  limit: 20,
                  project_id: projectId,
                  portfolio_id:
                    kind === "projects" && portfolioFilter
                      ? portfolioFilter
                      : undefined,
                },
              },
            }),
          );
          if (valid) {
            setRows(list.items);
            setTotal(list.total);
            setSettings(config.items[0] || null);
            setTimeline([]);
          }
          if (projectId && kind === "milestones") {
            const work = check(
              await client.GET("/api/v1/delivery/{kind}", {
                params: {
                  path: { kind: "work_items" },
                  query: { project_id: projectId, limit: 100 },
                },
              }),
            );
            if (valid) setTimeline([...list.items, ...work.items]);
          }
        } catch (e) {
          if (valid) {
            setError(e instanceof Error ? e.message : "Could not load");
            setRows([]);
          }
        } finally {
          if (valid) setLoading(false);
        }
      })();
    }, 150);
    return () => {
      valid = false;
      clearTimeout(timer);
    };
  }, [
    account.organization_id,
    projectId,
    kind,
    q,
    sort,
    status,
    archived,
    offset,
    refresh,
    portfolioFilter,
    portfolioReady,
    isProjectsDirectory,
    client,
  ]);
  const canWrite =
    kind !== "allocations" &&
    (account.role === "Admin" ||
      (projectId
        ? Boolean(summary?.can_edit)
        : kind === "projects" && account.role === "Project Manager"));
  const effectiveCanWrite = !reviewOnly && canWrite;
  const canEditProject = !reviewOnly && Boolean(summary?.can_edit);
  function openEditor(nextKind: Kind, row: DeliveryRecord | null) {
    if (reviewOnly) return;
    setEditor({ kind: nextKind, row });
  }
  const displayRows = isProjectsDirectory
    ? rows.filter((row) =>
        matchesHealthFilter(
          healthFilter,
          projectJoins.metricsByProject.get(row.id),
        ),
      )
    : rows;
  const tabs: Kind[] = projectId
    ? [
        "work_items",
        "milestones",
        "sprints",
        "blockers",
        "risks",
        "benefits",
        "metric_plans",
        "dependencies",
        "budget_lines",
        "expenditures",
        "allocations",
        "status_updates",
        "baselines",
        "alignments",
        ...(account.role === "Admin" ? ["grants" as Kind] : []),
      ]
    : top === "settings"
      ? [
          "settings",
          "metric_policies",
          "departments",
          "teams",
          "team_members",
          "goals",
          "programs",
          "grants",
        ]
      : top === "portfolios"
        ? ["portfolios", "programs", "alignments"]
        : ["projects"];
  function clearCitation(nextKind: Kind, replaceUrl = false) {
    citationGeneration.current++;
    const url = new URL(window.location.href);
    url.searchParams.delete("record");
    if (nextKind !== kind) url.searchParams.set("kind", nextKind);
    if (replaceUrl) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
    setCitation(null);
    setLinkedResult(null);
  }
  function dismissCitation() {
    clearCitation(kind);
    setQ("");
    setOffset(0);
    setStatus("");
    setArchived(false);
    searchInput.current?.focus();
  }
  const activePrimary: PrimarySection =
    primarySection === "evidence"
      ? "evidence"
      : primarySection === "overview" && kind === "work_items" && !citation
        ? "overview"
        : sectionGroupForKind(kind).primary;
  const projectBriefing = useProjectBriefing({
    enabled: Boolean(projectId && !guided && !forecastView),
    projectId,
    organizationId,
    refresh,
    transport,
  });
  const projectContext = useProjectContextData({
    enabled: Boolean(projectId && !guided && !forecastView),
    projectId,
    organizationId,
    refresh,
    transport,
  });
  function jumpToSections() {
    const el = deliveryTabsRef.current;
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: "instant" });
    el.focus();
  }
  function selectPrimary(next: PrimarySection, targetKind?: Kind) {
    setPrimarySection(next);
    if (next === "evidence") {
      requestAnimationFrame(() => {
        document
          .getElementById("project-evidence")
          ?.scrollIntoView({ block: "start", behavior: "instant" });
      });
      return;
    }
    const destination: Kind =
      targetKind ??
      (next === "overview"
        ? "work_items"
        : next === "milestones"
          ? "milestones"
          : next === "risks"
            ? "risks"
            : next === "finance"
              ? "budget_lines"
              : next === "staffing"
                ? "allocations"
                : "work_items");
    if (destination !== kind || activeCitation) {
      tab(destination, next);
    }
  }
  function tab(k: Kind, nextPrimary?: PrimarySection) {
    if (activeCitation) clearCitation(k);
    setKind(k);
    if (nextPrimary) {
      setPrimarySection(nextPrimary);
    } else if (projectId) {
      setPrimarySection(sectionGroupForKind(k).primary);
    }
    setOffset(0);
    setQ("");
    setStatus("");
    setArchived(false);
    portfolioSummaryGen.current += 1;
    portfolioSummaryAbort.current?.abort();
    setPortfolioSummaryLoading(false);
    setPortfolio(null);
  }
  async function loadPortfolioSummary(id: string) {
    const gen = ++portfolioSummaryGen.current;
    portfolioSummaryAbort.current?.abort();
    const controller = new AbortController();
    portfolioSummaryAbort.current = controller;
    setPortfolio(null);
    setPortfolioSummaryLoading(true);
    setError("");
    try {
      const result = check(
        await client.GET("/api/v1/delivery/portfolio-summary/{id_}", {
          params: { path: { id_: id } },
          signal: controller.signal,
        }),
      );
      if (gen === portfolioSummaryGen.current && !controller.signal.aborted) {
        setPortfolio(result);
      }
    } catch (e) {
      if (gen === portfolioSummaryGen.current && !controller.signal.aborted) {
        setError(e instanceof Error ? e.message : "Budget totals unavailable");
      }
    } finally {
      if (gen === portfolioSummaryGen.current && !controller.signal.aborted) {
        setPortfolioSummaryLoading(false);
      }
    }
  }
  async function audit(row: DeliveryRecord, fromCitation = false) {
    const generation = citationGeneration.current;
    try {
      const entries = check(
        await client.GET("/api/v1/delivery/history/{kind}/{id_}", {
          params: { path: { kind: row.data.kind, id_: row.id } },
        }),
      );
      if (!fromCitation || generation === citationGeneration.current) {
        setHistory(entries);
      }
    } catch (e) {
      if (!fromCitation || generation === citationGeneration.current) {
        setError(e instanceof Error ? e.message : "History unavailable");
      }
    }
  }
  if (forecastView && projectId) {
    const match = summary?.project.id === projectId ? summary : null;
    return (
      <>
        <section className="page-heading">
          <div>
            <h1>ML Forecasts</h1>
            {match && <p className="lead">{match.project.data.name}</p>}
          </div>
          <nav aria-label="Project navigation" className="actions">
            <a className="button secondary" href={`/projects/${projectId}`}>
              Project overview
            </a>
            {match && (
              <>
                <a
                  className="button secondary"
                  href={`/ai?project=${projectId}`}
                >
                  AI Chat
                </a>
                <a className="button secondary" href="/ml">
                  History &amp; models
                </a>
                <a className="button primary" href={`/present/${projectId}`}>
                  Present project
                </a>
              </>
            )}
          </nav>
        </section>
        {currentProject?.error || error ? (
          <StatePanel
            title="Project unavailable"
            kind="error"
            action={
              <Button onClick={() => setRefresh((v) => v + 1)}>
                Retry project
              </Button>
            }
          >
            {currentProject?.error || error}
          </StatePanel>
        ) : match ? (
          <ProjectBriefing
            key={projectId}
            project={projectId}
            transport={transport}
            revision={refresh}
            section="forecast"
          />
        ) : (
          <Skeleton label="Loading project" />
        )}
      </>
    );
  }
  return (
    <>
      {kind === "grants" && (
        <section className="panel">
          <h2>Project access</h2>
          <p>
            Admin can grant read, edit or manage access here. Owners need an
            explicit grant. Portfolio read includes projects but does not allow
            project edits. To revoke, edit the grant and archive it; open tabs
            and searches recheck access.
          </p>
        </section>
      )}
      {projectId ? (
        <>
          <ProjectWorkspaceHeader
            projectId={projectId}
            summary={summary}
            context={projectContext}
            guided={Boolean(guided)}
            isAdmin={account.role === "Admin"}
            onJumpToSections={jumpToSections}
          />
          {!guided && (
            <ProjectPrimaryNav
              projectId={projectId}
              activePrimary={activePrimary}
              onSelect={(section) => selectPrimary(section)}
            />
          )}
        </>
      ) : top === "portfolios" && kind === "portfolios" ? (
        <PortfolioComparison
          account={account}
          transport={transport}
          rows={rows}
          total={total}
          offset={offset}
          pageSize={20}
          loading={loading}
          onLoadSummary={(id) => void loadPortfolioSummary(id)}
        />
      ) : isProjectsDirectory ? (
        <ProjectsHeader
          joins={projectJoins}
          portfolioFilter={portfolioFilter}
          onPortfolioChange={changePortfolioScope}
          healthFilter={healthFilter}
          onHealthChange={setHealthFilter}
          organizationId={account.organization_id}
          userId={account.id}
          transport={transport}
        />
      ) : (
        <section className="page-heading">
          <div>
            <p className="eyebrow">PORTFOLIO & DELIVERY</p>
            <h1>
              {projectId
                ? summary?.project.data.name || "Project workspace"
                : top === "settings"
                  ? "Organization setup"
                  : top === "portfolios"
                    ? "Portfolios"
                    : labels[top]}
            </h1>
            <p className="lead">
              {projectId
                ? "Manage delivery, preserve plans and trace every change."
                : "A shared system of record for goals, portfolios and project delivery."}
            </p>
          </div>
          <div className="actions">
            {summary && !guided && (
              <>
                <a
                  className="button primary"
                  href={`/present/${summary.project.id}`}
                >
                  Present project
                </a>
                <a
                  className="button secondary"
                  href={`/projects/${summary.project.id}/forecasts`}
                >
                  ML Forecasts
                </a>
                <a
                  className="button secondary"
                  href={`/ai?project=${summary.project.id}`}
                >
                  AI Chat
                </a>
              </>
            )}
            <a className="button secondary" href="/projects">
              Projects
            </a>
            <a className="button secondary" href="/portfolios">
              Portfolios
            </a>
            {account.role === "Admin" && (
              <a className="button secondary" href="/organization">
                Organization setup
              </a>
            )}
          </div>
        </section>
      )}
      {(error || (currentProject?.error && !activeCitation)) && (
        <p role="alert" className="notice error">
          {error || currentProject?.error}{" "}
          <button onClick={() => setRefresh((v) => v + 1)}>Reload</button>
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {!loading && !settings && (
        <StatePanel
          title="Configure your organization first"
          action={
            account.role === "Admin" && !reviewOnly ? (
              <Button onClick={() => openEditor("settings", null)}>
                Configure organization
              </Button>
            ) : undefined
          }
        >
          An Admin must set timezone and default currency before creating
          delivery records.
        </StatePanel>
      )}
      {projectId && !guided && activePrimary !== "overview" && (
        <ProjectSectionContextPanel
          activePrimary={activePrimary}
          projectId={projectId}
          summary={summary}
          briefing={projectBriefing}
          organizationId={organizationId}
          refresh={refresh}
          transport={transport}
          onSelectKind={(nextKind) => tab(nextKind)}
        />
      )}
      {summary && (
        <>
          {!guided && (
            <ProjectOverviewSummary
              projectId={summary.project.id}
              summary={summary}
              briefing={projectBriefing}
              context={projectContext}
              showInsights={activePrimary === "overview"}
              onSelectSection={(sec, targetKind) =>
                selectPrimary(sec, targetKind)
              }
            />
          )}
          {guided && (
            <div className="metrics-grid">
              <MetricCard
                label="Reported health"
                value={
                  summary.project.data.kind === "projects"
                    ? summary.project.data.reported_health
                    : "Unknown"
                }
                detail="Human-reported; computed health not available"
              />
              <MetricCard
                label="Approved budget"
                value={
                  summary.money.length
                    ? summary.money
                        .map((m) => `${m.currency} ${m.approved_budget}`)
                        .join(" · ")
                    : "Unavailable"
                }
                detail="Approved, active budget lines"
              />
              <MetricCard
                label="Recorded expenditure"
                value={
                  summary.money.length
                    ? summary.money
                        .map((m) => `${m.currency} ${m.recorded_spend}`)
                        .join(" · ")
                    : "Unavailable"
                }
                detail={
                  summary.money.length > 0 &&
                  summary.money.every((m) => m.ledger_complete)
                    ? "Ledger marked complete"
                    : "Partial ledger · recorded entries only"
                }
              />
            </div>
          )}
          <section className="panel project-overview">
            <div>
              <h2>Project overview</h2>
              <p>{summary.project.data.description || "No description yet."}</p>
              {summary.project.data.kind === "projects" && (
                <p>
                  Committed finish{" "}
                  {summary.project.data.target_end_date || "unknown"} · Forecast
                  finish {summary.project.data.forecast_end_date || "unknown"} ·
                  Actual finish{" "}
                  {summary.project.data.actual_end_date || "unrecorded"}
                </p>
              )}
              <p className="muted">
                Goal alignment:{" "}
                {summary.alignment_complete
                  ? `${summary.alignment_percent}%`
                  : "Incomplete — link goals with weights totaling 1"}
                .{" "}
                {summary.project.data.archived
                  ? "Archived · restore to edit."
                  : ""}
              </p>
            </div>
            <div className="actions">
              {canEditProject && (
                <Button
                  variant="secondary"
                  onClick={() => openEditor("projects", summary.project)}
                >
                  Edit project
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() => void audit(summary.project)}
              >
                Project history
              </Button>
              {account.role === "Admin" && (
                <a
                  className="button secondary"
                  href={`/projects/${summary.project.id}/forecasts`}
                >
                  <Icon name="command" size={16} /> Project forecasts
                </a>
              )}
            </div>
          </section>
          {!guided && (
            <ProjectBriefing
              key={summary.project.id}
              project={summary.project.id}
              transport={transport}
              revision={refresh}
              prefetched={projectBriefing}
            />
          )}
        </>
      )}
      {!isProjectsDirectory && (
        <>
          <DeliverySectionsMeta kind={kind} projectId={projectId} />
          <nav
            id="delivery-sections"
            ref={deliveryTabsRef}
            tabIndex={-1}
            className="delivery-tabs"
            aria-label="Delivery sections"
          >
            {tabs.map((k) => (
              <Button
                key={k}
                variant={k === kind ? "primary" : "secondary"}
                onClick={() => tab(k)}
                aria-pressed={k === kind}
              >
                {labels[k]}
              </Button>
            ))}
          </nav>
        </>
      )}
      {isProjectsDirectory && projectJoins.snapshotError && (
        <div role="alert" className="notice error portfolio-snapshot-alert">
          <span>
            Project health unavailable: {projectJoins.snapshotError} Directory
            controls remain usable.
          </span>
          <Button variant="secondary" onClick={projectJoins.retryHealth}>
            Retry health
          </Button>
        </div>
      )}
      <section className="panel" ref={registerRef}>
        <div className="section-heading">
          <h2>{labels[kind]}</h2>
          <div className="projects-toolbar-actions">
            {isProjectsDirectory && (
              <>
                <span className="muted projects-scope-count" role="status">
                  {displayRows.length} of {rows.length} on this page · {total}{" "}
                  total in directory
                  {healthFilter !== "All"
                    ? ` · On this page: ${healthFilter}`
                    : ""}
                </span>
                <div
                  className="projects-layout-switch"
                  role="group"
                  aria-label="Project layout"
                >
                  <Button
                    variant={projectLayout === "grid" ? "primary" : "secondary"}
                    aria-pressed={projectLayout === "grid"}
                    onClick={() => setProjectLayout("grid")}
                  >
                    Grid
                  </Button>
                  <Button
                    variant={
                      projectLayout === "table" ? "primary" : "secondary"
                    }
                    aria-pressed={projectLayout === "table"}
                    onClick={() => setProjectLayout("table")}
                  >
                    Table
                  </Button>
                </div>
              </>
            )}
            {effectiveCanWrite && !(kind === "settings" && settings) && (
              <Button
                data-tutorial={
                  kind === "projects" ? "create-project" : undefined
                }
                disabled={Boolean(summary?.project.data.archived)}
                onClick={() => openEditor(kind, null)}
              >
                Create {labels[kind].toLowerCase()}
              </Button>
            )}
          </div>
        </div>
        <div className="server-filters">
          <Field label="Search records">
            <input
              ref={searchInput}
              type="search"
              value={q}
              onChange={(e) => {
                if (activeCitation) clearCitation(kind, true);
                setQ(e.target.value);
                setOffset(0);
              }}
            />
          </Field>
          {kind === "projects" && (
            <Field label="Industry filter">
              <select
                value={industry}
                onChange={(e) => {
                  setIndustry(e.target.value);
                  setOffset(0);
                }}
              >
                <option value="">All industries</option>
                {[
                  "unknown",
                  "fintech",
                  "technology",
                  "healthcare",
                  "public_sector",
                  "other",
                ].map((i) => (
                  <option key={i} value={i}>
                    {i === "unknown" ? "Unknown" : i.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Sort records">
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as "name" | "updated");
                setOffset(0);
              }}
            >
              <option value="name">Name</option>
              <option value="updated">Recently updated</option>
            </select>
          </Field>
          {fields[kind].some((f) => f.key === "status") && (
            <Field label="Filter status">
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setOffset(0);
                }}
              >
                <option value="">All statuses</option>
                {fields[kind]
                  .find((f) => f.key === "status")
                  ?.options?.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
              </select>
            </Field>
          )}
          <label className="checkbox">
            <input
              type="checkbox"
              checked={archived}
              onChange={(e) => {
                setArchived(e.target.checked);
                setOffset(0);
              }}
            />
            Show archived
          </label>
        </div>
        {activeCitation && (!linkedBaseline || linkUnavailable) && (
          <section
            id="linked-record-panel"
            aria-labelledby="linked-record-heading"
            className="state-panel stack"
          >
            <h3 id="linked-record-heading">Linked record</h3>
            {linkUnavailable ? (
              <p role="status">
                This record is unavailable in your current scope.
              </p>
            ) : linkedRecord ? (
              <>
                <h4>{linkedRecord.data.name}</h4>
                <dl className="briefing-facts">
                  {recordFields(linkedRecord).map(([label, value]) =>
                    value == null || value === "" ? null : (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ),
                  )}
                </dl>
              </>
            ) : (
              <Skeleton label="Loading linked record" />
            )}
            <div className="actions">
              {linkedRecord && !linkUnavailable && (
                <Button
                  variant="secondary"
                  onClick={() => void audit(linkedRecord, true)}
                >
                  Linked record history
                </Button>
              )}
              {linkUnavailable && linkKind && recordId && (
                <Button
                  variant="secondary"
                  onClick={() => setRefresh((v) => v + 1)}
                >
                  Retry linked record
                </Button>
              )}
              <Button variant="secondary" onClick={dismissCitation}>
                Clear linked record
              </Button>
            </div>
          </section>
        )}
        {loading ? (
          <Skeleton label="Loading delivery records" />
        ) : rows.length === 0 ? (
          <StatePanel
            title="No matching records"
            action={
              isProjectsDirectory ? (
                <Button variant="secondary" onClick={resetProjectFilters}>
                  Reset filters
                </Button>
              ) : undefined
            }
          >
            {reviewOnly
              ? "No records match this view. Review only hides creation controls."
              : effectiveCanWrite
                ? "Create the first record or change the filters."
                : "No records are available within your current scope."}
          </StatePanel>
        ) : isProjectsDirectory && displayRows.length === 0 ? (
          <StatePanel
            title={`No projects on this page match ${healthFilter}`}
            action={
              <Button
                variant="secondary"
                onClick={() => setHealthFilter("All")}
              >
                Clear health filter
              </Button>
            }
          >
            {total} total {total === 1 ? "project matches" : "projects match"}{" "}
            your directory filters. Check another page or clear the page-scoped
            health filter.
          </StatePanel>
        ) : isProjectsDirectory && projectLayout === "grid" ? (
          <ProjectGrid
            rows={displayRows}
            joins={projectJoins}
            canWrite={effectiveCanWrite}
            loading={loading}
            onEdit={(row) => openEditor(kind, row)}
            onAudit={(row) => void audit(row)}
          />
        ) : (
          <DataTable
            key={`${kind}-${account.organization_id}-${offset}`}
            caption={labels[kind]}
            rows={displayRows}
            rowKey={(r) => r.id}
            searchText={(r) => r.data.name}
            pageSize={20}
            external
            columns={[
              {
                key: "name",
                label: "Name",
                render: (r) => (
                  <div>
                    {r.data.kind === "projects" ? (
                      <a href={`/projects/${r.id}`}>{r.data.name}</a>
                    ) : (
                      <strong>{r.data.name}</strong>
                    )}
                    {r.id === linkedRecord?.id && <Badge>Linked match</Badge>}
                    {r.data.description && (
                      <small className="record-description">
                        {r.data.description}
                      </small>
                    )}
                  </div>
                ),
              },
              ...(isProjectsDirectory
                ? [
                    {
                      key: "portfolio",
                      label: "Portfolio",
                      render: (r: DeliveryRecord) =>
                        r.data.kind === "projects"
                          ? (projectJoins.portfolioNames.get(
                              r.data.portfolio_id,
                            ) ?? "Unavailable")
                          : "—",
                    },
                    {
                      key: "owner",
                      label: "Owner",
                      render: (r: DeliveryRecord) =>
                        r.data.kind === "projects"
                          ? resolveOwnerLabel(
                              r.data.owner_id,
                              projectJoins.peopleNames,
                              projectJoins.peopleLoadedOk,
                            )
                          : "—",
                    },
                    {
                      key: "health",
                      label: "Health",
                      render: (r: DeliveryRecord) =>
                        r.data.kind === "projects" ? (
                          <ProjectHealthBadge
                            metrics={projectJoins.metricsByProject.get(r.id)}
                            loading={projectJoins.snapshotLoading}
                            error={projectJoins.snapshotError}
                            reportedHealth={r.data.reported_health}
                          />
                        ) : (
                          "—"
                        ),
                    },
                    {
                      key: "budget",
                      label: "Budget used",
                      render: (r: DeliveryRecord) => (
                        <ProjectBudgetSummary
                          metrics={projectJoins.metricsByProject.get(r.id)}
                          loading={projectJoins.snapshotLoading}
                          error={projectJoins.snapshotError}
                        />
                      ),
                    },
                  ]
                : []),
              {
                key: "state",
                label: "Details",
                render: (r) => (
                  <span>
                    <Relationship row={r} client={client} />
                    {[
                      "status",
                      "reported_health",
                      "amount",
                      "currency",
                      "due_date",
                      "critical",
                      ...(r.data.kind === "allocations"
                        ? ["hours_per_day", "start_date", "end_date"]
                        : []),
                      "weight",
                      "access",
                    ]
                      .filter((k) => k in r.data)
                      .map(
                        (k) =>
                          `${k.replaceAll("_", " ")}: ${String((r.data as unknown as Record<string, unknown>)[k])}`,
                      )
                      .join(" · ") || `Revision ${r.revision}`}
                  </span>
                ),
              },
              {
                key: "actions",
                label: "Actions",
                render: (r) => (
                  <div className="actions">
                    {effectiveCanWrite && !immutable.includes(kind) && (
                      <Button
                        variant="secondary"
                        onClick={() => openEditor(kind, r)}
                      >
                        Edit {r.data.name}
                      </Button>
                    )}
                    {kind === "portfolios" && (
                      <>
                        <a href={`/projects?portfolio=${r.id}`}>
                          View projects
                        </a>
                        <Button
                          variant="secondary"
                          onClick={() => void loadPortfolioSummary(r.id)}
                        >
                          Budget totals
                        </Button>
                      </>
                    )}
                    <Button variant="secondary" onClick={() => void audit(r)}>
                      History
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        )}
        <div className="pagination">
          <span>
            {total} matching records · page {Math.floor(offset / 20) + 1}
          </span>
          <div className="actions">
            <Button
              variant="secondary"
              disabled={offset === 0 || loading}
              onClick={() => setOffset(Math.max(0, offset - 20))}
            >
              Previous records
            </Button>
            <Button
              variant="secondary"
              disabled={offset + 20 >= total || loading}
              onClick={() => setOffset(offset + 20)}
            >
              Next records
            </Button>
          </div>
        </div>
      </section>
      {projectId && kind === "work_items" && (
        <ProjectBoard
          projectId={projectId}
          organizationId={organizationId}
          rows={rows}
          loading={loading}
          q={q}
          sort={sort}
          statusFilter={status}
          archived={archived}
          canWrite={effectiveCanWrite}
          guided={Boolean(guided)}
          refresh={refresh}
          transport={transport}
          peopleNames={projectContext.peopleNames}
          viewMode={workViewMode}
          onViewModeChange={(mode) => {
            setWorkViewMode(mode);
            if (mode === "list") {
              const table =
                registerRef.current?.querySelector<HTMLTableElement>("table");
              if (table) {
                pendingFocusRegister.current = false;
                table.setAttribute("tabindex", "-1");
                table.scrollIntoView({
                  block: "nearest",
                  behavior: "instant",
                });
                table.focus();
              } else {
                pendingFocusRegister.current = true;
              }
            } else {
              pendingFocusRegister.current = false;
            }
          }}
          onOpenItem={(row) => {
            if (effectiveCanWrite) openEditor("work_items", row);
            else if (reviewOnly && canWrite) setReviewWork(row);
            else setReadonlyWork(row);
          }}
        />
      )}
      {projectId && kind === "milestones" && (
        <Timeline rows={timeline} baseline={summary?.baselines[0]} />
      )}{" "}
      {summary && kind === "baselines" && (
        <section className="panel">
          <div className="section-heading">
            <h2>Immutable plan history</h2>
            {linkedBaseline && (
              <Button variant="secondary" onClick={dismissCitation}>
                Clear linked record
              </Button>
            )}
          </div>
          {summary.baselines.length === 0 ? (
            <p>No baseline captured.</p>
          ) : (
            summary.baselines.map((b) => (
              <details
                key={b.id}
                open={linkedBaseline?.id === b.id || undefined}
              >
                <summary>
                  Version {b.version} · {b.reason}
                </summary>
                <p>{new Date(b.created_at).toLocaleString()}</p>
                <PlanSnapshot data={b.snapshot} />
              </details>
            ))
          )}
        </section>
      )}
      {portfolioSummaryLoading && (
        <section className="panel" aria-live="polite">
          <Skeleton label="Loading authorized budget totals" />
        </section>
      )}
      {portfolio && !portfolioSummaryLoading && (
        <section className="panel">
          <h2>{portfolio.portfolio.data.name}: authorized budget totals</h2>
          <p>
            {portfolio.visible_projects} visible{" "}
            {portfolio.visible_projects === 1 ? "project" : "projects"} · As of{" "}
            {new Date(portfolio.as_of).toLocaleString()} · Currencies are never
            combined.
          </p>
          {portfolio.money.length === 0 ? (
            <p className="muted">No authorized project totals available.</p>
          ) : (
            portfolio.money.map((m) => {
              const remaining = m.ledger_complete
                ? subtractDecimals(m.approved_budget, m.recorded_spend)
                : null;
              return (
                <p key={m.currency}>
                  {m.currency} · Approved {m.approved_budget} · Recorded{" "}
                  {m.recorded_spend} · Remaining{" "}
                  {remaining !== null ? remaining : "Unknown (partial ledger)"}{" "}
                  · Usage{" "}
                  {m.usage_percent !== null
                    ? `${m.usage_percent}%`
                    : m.ledger_complete
                      ? "Unknown (zero budget)"
                      : "Unknown (partial ledger)"}{" "}
                  · {m.ledger_complete ? "Complete ledger" : "Partial ledger"}
                </p>
              );
            })
          )}
        </section>
      )}
      <Modal
        open={Boolean(!reviewOnly && editor)}
        onClose={() => {
          if (!editorPendingRef.current) setEditor(null);
        }}
        title={
          editor
            ? `${editor.row ? "Edit" : "Create"} ${labels[editor.kind]}`
            : "Record"
        }
      >
        {!reviewOnly && editor && (
          <RecordEditor
            key={`${editor.kind}-${editor.row?.id || "new"}`}
            kind={editor.kind}
            row={editor.row}
            projectId={editor.kind === "projects" ? undefined : projectId}
            currency={
              summary?.money[0]?.currency ||
              (settings?.data.kind === "settings"
                ? settings.data.currency
                : undefined)
            }
            portfolioId={
              editor.kind === "projects" && portfolioFilter
                ? portfolioFilter
                : undefined
            }
            client={client}
            reviewOnly={reviewOnly}
            onStateChange={handleEditorStateChange}
            onClose={() => {
              editorPendingRef.current = false;
              setEditor(null);
            }}
            onSaved={() => {
              setNotice("Record saved.");
              setRefresh((v) => v + 1);
            }}
          />
        )}
      </Modal>
      <Modal
        open={Boolean(reviewWork && reviewWork.data.kind === "work_items")}
        onClose={() => setReviewWork(null)}
        title="Work item details"
      >
        {reviewWork && reviewWork.data.kind === "work_items" && (
          <div className="stack">
            <div className="work-details-head">
              <h3>{reviewWork.data.name}</h3>
              {reviewWork.data.blocked && <Badge tone="warning">Blocked</Badge>}
              {reviewWork.data.archived && <Badge>Archived</Badge>}
            </div>
            <p>{reviewWork.data.description || "No description supplied."}</p>
            <dl className="briefing-facts">
              <div>
                <dt>Status</dt>
                <dd>{reviewWork.data.status.replaceAll("_", " ")}</dd>
              </div>
              <div>
                <dt>Blocked</dt>
                <dd>{reviewWork.data.blocked ? "Yes" : "No"}</dd>
              </div>
              <div>
                <dt>Priority</dt>
                <dd>{reviewWork.data.priority ?? "Not set"}</dd>
              </div>
              <div>
                <dt>Due date</dt>
                <dd>{reviewWork.data.due_date ?? "Not set"}</dd>
              </div>
              <div>
                <dt>Owner</dt>
                <dd>
                  {resolveOwnerLabel(
                    reviewWork.data.owner_id,
                    projectContext.peopleNames,
                    projectContext.peopleLoadedOk,
                    Boolean(projectId && !guided && !forecastView),
                  )}
                </dd>
              </div>
              <div>
                <dt>Revision</dt>
                <dd>{reviewWork.revision}</dd>
              </div>
            </dl>
            <p className="muted project-small-note">
              Read-only preview. Review only is enabled; your permissions are
              unchanged.
            </p>
            <div className="actions">
              <Button variant="secondary" onClick={() => setReviewWork(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
      <WorkItemDetailsModal
        row={readonlyWork}
        peopleNames={projectContext.peopleNames}
        onClose={() => setReadonlyWork(null)}
      />
      <Modal
        open={history !== null}
        onClose={() => setHistory(null)}
        title="Change history"
        drawer
      >
        {history?.length ? (
          history.map((h) => (
            <details key={h.id}>
              <summary>{new Date(h.created_at).toLocaleString()}</summary>
              <ChangeDetails before={h.before} after={h.after} />
            </details>
          ))
        ) : (
          <p>No history visible in your scope.</p>
        )}
      </Modal>
    </>
  );
}
