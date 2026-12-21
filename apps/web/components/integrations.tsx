"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiError } from "./api-error";
import type { components } from "@ppm/contracts/schema";
import { ConnectorControls } from "./connector-controls";
import { RecordSelect } from "./record-select";
import styles from "./integrations.module.css";

type S = components["schemas"];
type Integration = S["IntegrationView"];
type Job = S["JobView"];
type Stage = S["StageView"];

const SUPPORTED_PROVIDERS = new Set(["csv", "github", "jira"]);
const TERMINAL = new Set([
  "succeeded",
  "partially_succeeded",
  "failed",
  "cancelled",
]);

class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException || error instanceof Error) &&
    error.name === "AbortError"
  );
}

function sanitizeText(value: unknown, maxLen = 120): string {
  const raw = typeof value === "string" ? value : String(value ?? "");
  const stripped = raw
    .replace(/<[^>]*>/g, "")
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\bgh[pousr]_[A-Za-z0-9_]+/g, "[redacted]")
    .replace(/\bATATT[A-Za-z0-9_-]+/g, "[redacted]")
    .replace(/\bPPM_CONNECTOR_[A-Z0-9_]+/g, "[connector-ref]")
    .replace(
      /\b(token|secret|password|api_key|apikey)\s*[:=]\s*\S+/gi,
      "$1=[redacted]",
    )
    .replace(/\s+/g, " ")
    .trim();
  if (!stripped) return "UNKNOWN_ISSUE";
  return stripped.length > maxLen ? `${stripped.slice(0, maxLen)}…` : stripped;
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

type LocatedRowIssue = {
  key: string;
  page: number;
  row: number;
  codes: string[];
};

type ParsedJobIssues = {
  locatedRows: LocatedRowIssue[];
  locatedTotalEntries: number;
  unlocated: string[];
  totalRaw: number;
};

function parseJobErrors(jobId: string, rawErrors: unknown[]): ParsedJobIssues {
  const byCoord = new Map<string, LocatedRowIssue>();
  const unlocated: string[] = [];
  let locatedTotalEntries = 0;

  for (const entry of rawErrors) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      unlocated.push("UNSTRUCTURED_ERROR");
      continue;
    }
    const record = entry as Record<string, unknown>;
    const code = sanitizeText(record.code ?? "UNKNOWN_ERROR");
    const page = record.page;
    const row = record.row;
    if (isPositiveInt(page) && isPositiveInt(row)) {
      locatedTotalEntries += 1;
      const key = `${jobId}|${page}|${row}`;
      const existing = byCoord.get(key);
      if (existing) {
        if (!existing.codes.includes(code)) existing.codes.push(code);
      } else {
        byCoord.set(key, { key, page, row, codes: [code] });
      }
    } else {
      unlocated.push(code);
    }
  }

  const locatedRows = [...byCoord.values()].sort(
    (a, b) => a.page - b.page || a.row - b.row,
  );
  return {
    locatedRows,
    locatedTotalEntries,
    unlocated,
    totalRaw: rawErrors.length,
  };
}

function formatStatusLabel(status: string): string {
  return sanitizeText(status.replaceAll("_", " "), 60);
}

function statusToneClass(status: string): string {
  if (status === "succeeded") return styles.toneSuccess;
  if (status === "partially_succeeded" || status === "retry_wait") {
    return styles.toneWarning;
  }
  if (status === "failed") return styles.toneDanger;
  return styles.toneNeutral;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

function providerLabel(provider: string): string {
  if (provider === "csv") return "CSV";
  if (provider === "github") return "GitHub";
  if (provider === "jira") return "Jira";
  return sanitizeText(provider, 32);
}

export function Integrations({
  account,
  transport,
}: {
  account: S["AccountView"];
  transport: typeof fetch;
}) {
  const [items, setItems] = useState<Integration[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [projectNames, setProjectNames] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [selected, setSelected] = useState("");
  const [active, setActive] = useState<Job | null>(null);
  const [selectionGen, setSelectionGen] = useState(0);
  const [stages, setStages] = useState<Stage[]>([]);
  const [connection, setConnection] = useState("");
  const [provider, setProvider] = useState<"csv" | "github" | "jira">("csv");
  const [statusMapping, setStatusMapping] = useState("{}");
  const [mapping, setMapping] = useState(
    '{"external_id":"id","name":"name","source_updated_at":"updated_at","status":"status"}',
  );
  const [source, setSource] = useState(
    "id,name,updated_at,status\nexample-1,Example work,2026-10-09T00:00:00Z,backlog",
  );
  const [evidence, setEvidence] = useState<S["SourceView"][]>([]);
  const [preview, setPreview] = useState<S["Preview"] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const admin = account.role === "Admin";
  const scopeKey = `${account.organization_id ?? ""}:${account.id}`;

  const mountedRef = useRef(true);
  const listSeqRef = useRef(0);
  const streamSeqRef = useRef(0);
  const streamAbortRef = useRef<AbortController | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      listSeqRef.current += 1;
      streamSeqRef.current += 1;
      streamAbortRef.current?.abort();
      streamAbortRef.current = null;
    };
  }, []);

  const api = useCallback(
    async <T,>(
      path: string,
      method = "GET",
      body?: unknown,
      revision?: number,
      signal?: AbortSignal,
    ): Promise<T> => {
      const response = await transport(
        new Request(window.location.origin + "/api/v1/integrations" + path, {
          method,
          signal,
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
            ...(revision == null ? {} : { "if-match": String(revision) }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new HttpError(apiError(result, response.status), response.status);
      }
      return response.json();
    },
    [transport],
  );

  const loadProjects = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const response = await transport(
          new Request(
            window.location.origin + "/api/v1/delivery/projects?limit=100",
            { signal },
          ),
        );
        if (!response.ok) return new Map<string, string>();
        const page = (await response.json()) as S["PageView"];
        const map = new Map<string, string>();
        for (const row of page.items) {
          if (row.data.kind === "projects") {
            map.set(row.id, row.data.name);
          }
        }
        return map;
      } catch {
        return new Map<string, string>();
      }
    },
    [transport],
  );

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const seq = ++listSeqRef.current;
      const [integrations, activity, names] = await Promise.all([
        api<Integration[]>("", "GET", undefined, undefined, signal),
        api<Job[]>("/activity/jobs", "GET", undefined, undefined, signal),
        loadProjects(signal),
      ]);
      if (!mountedRef.current || listSeqRef.current !== seq || signal?.aborted)
        return;
      setItems(integrations);
      setJobs(activity);
      setProjectNames(names);
    },
    [api, loadProjects],
  );

  // Reset all scoped state cleanly whenever organization or account changes.
  useEffect(() => {
    streamSeqRef.current += 1;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    const controller = new AbortController();
    setItems([]);
    setJobs([]);
    setProjectNames(new Map());
    setSelected("");
    setActive(null);
    setStages([]);
    setConnection("");
    setEvidence([]);
    setPreview(null);
    setError("");
    setNotice("");
    setLoading(true);
    void refresh(controller.signal)
      .catch((e) => {
        if (!controller.signal.aborted && !isAbortError(e)) {
          setError((e as Error).message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [scopeKey, refresh]);

  const selectJob = useCallback((job: Job) => {
    streamSeqRef.current += 1;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setStages([]);
    setConnection("Connecting…");
    setNotice("");
    setActive(job);
    setSelectionGen((g) => g + 1);
  }, []);

  const activeId = active?.id;
  useEffect(() => {
    if (!activeId) return;
    const seq = ++streamSeqRef.current;
    const controller = new AbortController();
    streamAbortRef.current = controller;
    const seenSeq = new Map<number, Stage>();
    let after = 0;

    const isCurrent = () =>
      mountedRef.current &&
      streamSeqRef.current === seq &&
      !controller.signal.aborted;

    const clearOnRevoked = () => {
      const message = "Progress access revoked; sign in or refresh scope.";
      setActive(null);
      setStages([]);
      setConnection(message);
      setNotice(message);
    };

    void (async () => {
      while (isCurrent()) {
        try {
          setConnection(
            after ? "Reconnecting to retained progress…" : "Connecting…",
          );
          const response = await transport(
            new Request(
              window.location.origin +
                `/api/v1/integrations/activity/jobs/${activeId}/events`,
              {
                headers: { "last-event-id": String(after) },
                signal: controller.signal,
              },
            ),
          );
          if (!isCurrent()) break;
          if (
            response.status === 401 ||
            response.status === 403 ||
            response.status === 404
          ) {
            clearOnRevoked();
            break;
          }
          if (!response.ok || !response.body) {
            throw new Error("Progress access unavailable");
          }
          setConnection("Live progress connected");
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let resynced = false;
          let revoked = false;
          let refreshedAt = 0;

          while (isCurrent()) {
            const result = await reader.read();
            if (!isCurrent()) break;
            if (result.done) break;
            buffer += decoder.decode(result.value, { stream: true });
            let boundary;
            while ((boundary = buffer.indexOf("\n\n")) >= 0) {
              const block = buffer.slice(0, boundary);
              buffer = buffer.slice(boundary + 2);
              if (block.includes("event: access_revoked")) {
                revoked = true;
                clearOnRevoked();
                break;
              }
              if (block.includes("event: resync_required")) {
                after = 0;
                seenSeq.clear();
                resynced = true;
                setStages([]);
                setConnection("Progress expired; snapshot refreshed");
                continue;
              }
              const data = block
                .split("\n")
                .find((line) => line.startsWith("data: "));
              if (block.includes("event: stage") && data) {
                const parsed = JSON.parse(data.slice(6)) as Stage;
                if (
                  isPositiveInt(parsed.sequence) &&
                  !seenSeq.has(parsed.sequence)
                ) {
                  seenSeq.set(parsed.sequence, parsed);
                  if (parsed.sequence > after) after = parsed.sequence;
                  const ordered = [...seenSeq.values()]
                    .sort((a, b) => a.sequence - b.sequence)
                    .slice(-50);
                  setStages(ordered);
                  if (Date.now() - refreshedAt > 1000) {
                    refreshedAt = Date.now();
                    try {
                      const latest = await api<Job>(
                        `/activity/jobs/${activeId}`,
                        "GET",
                        undefined,
                        undefined,
                        controller.signal,
                      );
                      if (isCurrent()) setActive(latest);
                    } catch (err) {
                      if (
                        isCurrent() &&
                        err instanceof HttpError &&
                        (err.status === 401 ||
                          err.status === 403 ||
                          err.status === 404)
                      ) {
                        revoked = true;
                        clearOnRevoked();
                        break;
                      }
                    }
                  }
                }
              }
            }
            if (revoked) break;
          }
          if (!isCurrent() || revoked) break;

          const snapshot = await api<Job>(
            `/activity/jobs/${activeId}`,
            "GET",
            undefined,
            undefined,
            controller.signal,
          );
          if (!isCurrent()) break;
          if (resynced) after = Math.max(0, snapshot.sequence);
          setActive(snapshot);
          await refresh(controller.signal);
          if (!isCurrent()) break;
          if (TERMINAL.has(snapshot.status)) {
            setConnection("Processing finished");
            break;
          }
        } catch (e) {
          if (!isCurrent() || isAbortError(e)) break;
          if (
            e instanceof HttpError &&
            (e.status === 401 || e.status === 403 || e.status === 404)
          ) {
            clearOnRevoked();
            break;
          }
          const msg = sanitizeText(
            e instanceof Error ? e.message : "Progress unavailable",
          );
          setConnection(msg);
          if (/access|revoked/i.test(msg)) {
            clearOnRevoked();
            break;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    })();
    return () => {
      controller.abort();
      if (streamSeqRef.current === seq) {
        streamSeqRef.current += 1;
        streamAbortRef.current = null;
      }
    };
  }, [activeId, selectionGen, scopeKey, api, refresh, transport]);

  async function action(fn: () => Promise<void>) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      if (!isAbortError(e)) {
        setError(sanitizeText((e as Error).message, 240));
      }
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }

  const integrationById = useMemo(() => {
    const map = new Map<string, Integration>();
    for (const item of items) {
      if (SUPPORTED_PROVIDERS.has(item.config.provider)) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [items]);

  const summary = useMemo(() => {
    const supported = items.filter((item) =>
      SUPPORTED_PROVIDERS.has(item.config.provider),
    );
    const csvCount = supported.filter(
      (item) => item.config.provider === "csv",
    ).length;
    const connectorCount = supported.length - csvCount;

    let finalAuthorizedCount = 0;
    let inProgressAuthorizedCount = 0;
    let mlCount = 0;
    let unavailableCount = 0;
    let nullCount = 0;
    let acceptedSum = 0;
    let oldestTs = Number.POSITIVE_INFINITY;
    let newestTs = Number.NEGATIVE_INFINITY;
    const locatedKeys = new Set<string>();
    let unlocatedCount = 0;

    for (const job of jobs) {
      if (job.ml_run_id) {
        mlCount += 1;
        continue;
      }
      if (!job.integration_id) {
        nullCount += 1;
        continue;
      }
      if (!integrationById.has(job.integration_id)) {
        unavailableCount += 1;
        continue;
      }
      if (TERMINAL.has(job.status)) {
        finalAuthorizedCount += 1;
        if (
          typeof job.accepted === "number" &&
          Number.isFinite(job.accepted) &&
          job.accepted >= 0
        ) {
          acceptedSum += job.accepted;
        }
        const created = Date.parse(job.created_at);
        const updated = Date.parse(job.updated_at);
        if (!Number.isNaN(created)) oldestTs = Math.min(oldestTs, created);
        if (!Number.isNaN(updated)) newestTs = Math.max(newestTs, updated);
        const parsed = parseJobErrors(job.id, job.errors);
        for (const row of parsed.locatedRows) locatedKeys.add(row.key);
        unlocatedCount += parsed.unlocated.length;
      } else {
        inProgressAuthorizedCount += 1;
      }
    }

    const timeRange =
      finalAuthorizedCount > 0 &&
      Number.isFinite(oldestTs) &&
      Number.isFinite(newestTs)
        ? `${new Date(oldestTs).toLocaleString()} – ${new Date(newestTs).toLocaleString()}`
        : "No finalized authorized imports in this list";

    return {
      sourcesCount: supported.length,
      csvCount,
      connectorCount,
      finalAuthorizedCount,
      inProgressAuthorizedCount,
      mlCount,
      unavailableCount,
      nullCount,
      acceptedSum,
      locatedIssueCount: locatedKeys.size,
      unlocatedCount,
      timeRange,
    };
  }, [items, jobs, integrationById]);

  const sortedJobs = useMemo(
    () =>
      [...jobs]
        .filter((job) => !selected || job.integration_id === selected)
        .sort(
          (a, b) =>
            Date.parse(b.created_at || "") - Date.parse(a.created_at || ""),
        ),
    [jobs, selected],
  );

  function describeJobSource(job: Job): {
    sourceName: string;
    projectLabel: string;
    isImport: boolean;
  } {
    if (job.ml_run_id) {
      return {
        sourceName: "ML training job",
        projectLabel: "—",
        isImport: false,
      };
    }
    if (!job.integration_id) {
      return {
        sourceName: "System / unlinked job",
        projectLabel: "—",
        isImport: false,
      };
    }
    const found = integrationById.get(job.integration_id);
    if (!found) {
      return {
        sourceName: "Unavailable or deleted connector",
        projectLabel: "Restricted",
        isImport: false,
      };
    }
    const proj =
      projectNames.get(found.config.project_id) || "Authorized project";
    return {
      sourceName: `${found.config.name} (${providerLabel(found.config.provider)})`,
      projectLabel: proj,
      isImport: true,
    };
  }

  const integration = items.find((item) => item.id === selected);
  function input() {
    if (integration?.config.mode === "live") return {};
    return integration?.config.provider === "csv"
      ? { csv_text: source }
      : { records: JSON.parse(source) };
  }

  const activeParsedIssues = useMemo(
    () => (active ? parseJobErrors(active.id, active.errors) : null),
    [active],
  );
  const activeSource = active ? describeJobSource(active) : null;

  return (
    <div className="delivery-workspace">
      <section className="panel stack">
        <h1>Integrations & job activity</h1>
        <p className="muted">
          Import project work with source timestamps and provenance. Fixture
          connections are labelled; live credentials stay on the server.
          Supported sources: CSV, GitHub, and Jira.
        </p>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {loading && <p role="status">Loading integrations…</p>}
        <div>
          <button disabled={busy} onClick={() => void action(refresh)}>
            Refresh activity
          </button>
        </div>
        {!admin && (
          <p>
            Integration settings and sync actions require Admin. Job reads also
            require current project access.
          </p>
        )}
      </section>

      <section className={styles.summarySection} aria-label="Sync summaries">
        <p className={styles.summaryMeta}>
          Authorized import summary · {summary.finalAuthorizedCount} final{" "}
          {summary.finalAuthorizedCount === 1 ? "import" : "imports"}
          {summary.inProgressAuthorizedCount > 0
            ? ` · ${summary.inProgressAuthorizedCount} in progress excluded`
            : ""}
          {summary.mlCount + summary.unavailableCount + summary.nullCount > 0
            ? ` · ${summary.mlCount + summary.unavailableCount + summary.nullCount} non-import/unavailable excluded`
            : ""}{" "}
          · Range: {summary.timeRange}
        </p>
        <div className={styles.summaryGrid}>
          <article className={styles.summaryCard}>
            <p className={styles.summaryLabel}>Sources</p>
            <p className={styles.summaryValue}>{summary.sourcesCount}</p>
            <p className={styles.summaryNote}>
              {summary.connectorCount} connectors · {summary.csvCount} CSV
            </p>
          </article>
          <article className={styles.summaryCard}>
            <p className={styles.summaryLabel}>Rows checked</p>
            <p className={styles.summaryValue}>Not reported</p>
            <p className={styles.summaryNote}>
              Page position resets per page; cumulative totals are not supplied
              by job responses.
            </p>
          </article>
          <article className={styles.summaryCard}>
            <p className={styles.summaryLabel}>Accepted</p>
            <p className={styles.summaryValue}>{summary.acceptedSum}</p>
            <p className={styles.summaryNote}>
              Sum across {summary.finalAuthorizedCount} final authorized{" "}
              {summary.finalAuthorizedCount === 1 ? "import" : "imports"} only.
            </p>
          </article>
          <article className={styles.summaryCard}>
            <p className={styles.summaryLabel}>Needs review</p>
            <p className={styles.summaryValue}>{summary.locatedIssueCount}</p>
            <p className={styles.summaryNote}>
              Distinct known job/page/row issues
              {summary.unlocatedCount > 0
                ? ` · ${summary.unlocatedCount} unlocated job-level`
                : ""}
              . Preview validation excluded.
            </p>
          </article>
        </div>
      </section>

      {admin && (
        <section className="panel">
          <h2>Create connection</h2>
          <form
            className="identity-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void action(async () => {
                const created = await api<Integration>("", "POST", {
                  name: f.get("name"),
                  provider,
                  source_namespace: f.get("source_namespace") || "manual",
                  mode: f.get("mode"),
                  project_id: f.get("project"),
                  resource: f.get("resource") || "",
                  jira_project: f.get("jira_project") || "",
                  entity: f.get("entity"),
                  board_id: f.get("board_id")
                    ? Number(f.get("board_id"))
                    : null,
                  team_id: f.get("team_id") || null,
                  secret_ref: f.get("secret_ref") || "",
                  webhook_secret_ref: f.get("webhook_secret_ref") || "",
                  mapping: JSON.parse(mapping),
                  status_map: JSON.parse(String(f.get("status_map") || "{}")),
                });
                await refresh();
                setSelected(created.id);
                setPreview(null);
                setNotice(
                  "Connection created. Preview fixture data before syncing.",
                );
              });
            }}
          >
            <label>
              Connection name
              <input name="name" required maxLength={160} />
            </label>
            <label>
              Source namespace
              <input
                name="source_namespace"
                defaultValue="manual"
                required
                pattern="[A-Za-z0-9_.-]+"
                maxLength={80}
              />
            </label>
            <p className="muted">
              Connections for the same logical source share a namespace. Use
              distinct namespaces for unrelated manual files with overlapping
              IDs.
            </p>
            <RecordSelect
              transport={transport}
              kind="projects"
              label="Project"
              name="project"
              required
            />
            <label>
              Provider
              <select
                value={provider}
                onChange={(e) => {
                  const next = e.target.value as typeof provider;
                  setProvider(next);
                  setStatusMapping(
                    next === "github"
                      ? '{"open":"backlog","closed":"done"}'
                      : next === "jira"
                        ? '{"To Do":"backlog","In Progress":"in_progress","Done":"done"}'
                        : "{}",
                  );
                  setMapping(
                    next === "jira"
                      ? '{"external_id":"id","name":"fields.summary","source_updated_at":"fields.updated","status":"fields.status.name"}'
                      : next === "github"
                        ? '{"external_id":"number","name":"title","source_updated_at":"updated_at","status":"state"}'
                        : '{"external_id":"id","name":"name","source_updated_at":"updated_at","status":"status"}',
                  );
                }}
              >
                <option>csv</option>
                <option>github</option>
                <option>jira</option>
              </select>
            </label>
            <label>
              Mode
              <select name="mode">
                <option value="fixture">
                  Contract fixture (no provider calls)
                </option>
                {provider !== "csv" && (
                  <option value="live">
                    Live (server credentials required)
                  </option>
                )}
              </select>
            </label>
            <label>
              Repository or Jira Cloud host
              <input
                name="resource"
                placeholder="owner/repository or tenant.atlassian.net"
              />
            </label>
            <label>
              Jira project key
              <input name="jira_project" />
            </label>
            <label>
              Entity
              <select
                name="entity"
                onChange={(e) => {
                  if (e.target.value === "sprints") {
                    setMapping(
                      '{"external_id":"id","name":"name","source_updated_at":"updated_at","status":"state","start_date":"startDate","end_date":"endDate"}',
                    );
                    setStatusMapping(
                      '{"future":"planned","active":"active","closed":"closed"}',
                    );
                  }
                }}
              >
                <option value="issues">Issues / work items</option>
                {provider === "github" && (
                  <option value="pulls">Pull requests</option>
                )}
                {provider === "jira" && (
                  <option value="sprints">Sprints</option>
                )}
              </select>
            </label>
            {provider === "jira" && (
              <>
                <label>
                  Board ID (sprints)
                  <input name="board_id" type="number" min="1" />
                </label>
                <label>
                  Local team UUID (sprints)
                  <input name="team_id" />
                </label>
              </>
            )}
            <label>
              Server secret reference
              <input
                name="secret_ref"
                placeholder={`PPM_CONNECTOR_${(account.organization_id || "").replaceAll("-", "").toUpperCase()}_${provider.toUpperCase()}_TOKEN`}
              />
            </label>
            <label>
              Webhook secret reference
              <input
                name="webhook_secret_ref"
                placeholder={`PPM_CONNECTOR_${(account.organization_id || "").replaceAll("-", "").toUpperCase()}_${provider.toUpperCase()}_WEBHOOK`}
              />
            </label>
            <label>
              Field mapping (target to source path)
              <textarea
                required
                value={mapping}
                onChange={(e) => setMapping(e.target.value)}
                rows={4}
              />
            </label>
            <label>
              Status mapping (JSON)
              <textarea
                name="status_map"
                value={statusMapping}
                onChange={(e) => setStatusMapping(e.target.value)}
                rows={2}
              />
            </label>
            <button disabled={busy}>Create connection</button>
          </form>
        </section>
      )}

      <section className="panel stack">
        <h2>Connections & sync history</h2>
        {!loading && !items.length && (
          <p>No connections in your current scope.</p>
        )}
        <label>
          Connection
          <select
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setPreview(null);
            }}
          >
            <option value="">Select connection</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.config.name} · {item.config.provider} · {item.config.mode}{" "}
                · {item.enabled ? "enabled" : "disabled"}
              </option>
            ))}
          </select>
        </label>
        {integration && (
          <>
            {admin && (
              <ConnectorControls
                key={integration.id}
                integration={integration}
                transport={transport}
                refresh={refresh}
              />
            )}
            <p>Source cursor: {integration.cursor || "No completed sync"}</p>
            <button
              disabled={busy}
              onClick={() =>
                void action(async () =>
                  setEvidence(
                    await api<S["SourceView"][]>(`/${selected}/sources`),
                  ),
                )
              }
            >
              Inspect imported source evidence
            </button>
            {evidence.map((sourceRow) => (
              <p key={sourceRow.external_id}>
                Source {sourceRow.external_id} · {sourceRow.target_kind}{" "}
                revision {sourceRow.target_revision} · source timestamp{" "}
                {sourceRow.source_updated_at
                  ? formatTimestamp(sourceRow.source_updated_at)
                  : "Unknown"}{" "}
                · observed {formatTimestamp(sourceRow.source_observed_at)} ·{" "}
                <a href="/projects">Open project records</a>
              </p>
            ))}
            <p>
              Settings revision {integration.revision}. Source timestamps remain
              distinct from job processing time.
            </p>
            {admin && (
              <>
                {!!integration.config.webhook_secret_ref && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      void action(async () => {
                        await api(
                          `/${selected}`,
                          "PATCH",
                          { enabled: integration.enabled },
                          integration.revision,
                        );
                        await refresh();
                        setNotice(
                          "Webhook authority renewed for your current session.",
                        );
                      })
                    }
                  >
                    Renew webhook authorization
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={() =>
                    void action(async () => {
                      await api(
                        `/${selected}`,
                        "PATCH",
                        { enabled: !integration.enabled },
                        integration.revision,
                      );
                      await refresh();
                    })
                  }
                >
                  {integration.enabled
                    ? "Disable connection"
                    : "Enable connection"}
                </button>
                {integration.config.mode === "fixture" && (
                  <label>
                    {integration.config.provider === "csv"
                      ? "CSV source"
                      : "Provider contract records (JSON array)"}
                    <textarea
                      value={source}
                      onChange={(e) => {
                        setSource(e.target.value);
                        setPreview(null);
                      }}
                      rows={6}
                    />
                  </label>
                )}
                <div className="actions">
                  {integration.config.mode === "fixture" && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void action(async () =>
                          setPreview(
                            await api<S["Preview"]>(
                              `/${selected}/preview`,
                              "POST",
                              input(),
                            ),
                          ),
                        )
                      }
                    >
                      Preview import
                    </button>
                  )}
                  <button
                    disabled={
                      busy ||
                      !integration.enabled ||
                      (integration.config.mode === "fixture" && !preview)
                    }
                    onClick={() =>
                      void action(async () => {
                        const job = await api<Job>(
                          `/${selected}/sync`,
                          "POST",
                          input(),
                        );
                        selectJob(job);
                        await refresh();
                      })
                    }
                  >
                    Start sync
                  </button>
                </div>
                {preview && (
                  <div role="status">
                    <p>
                      {preview.valid} valid rows · {preview.errors.length}{" "}
                      validation errors
                    </p>
                    <p className="muted">
                      Preview validation is independent of committed job
                      summaries above.
                    </p>
                    {preview.errors.map((err, i) => (
                      <p key={i}>
                        Row {String(err.row)}:{" "}
                        {sanitizeText(err.code ?? "INVALID_SOURCE_ROW")}
                      </p>
                    ))}
                    <details>
                      <summary>Mapped preview</summary>
                      <pre
                        style={{
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {JSON.stringify(preview.examples, null, 2)}
                      </pre>
                    </details>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {sortedJobs.length > 0 ? (
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Sync history table"
          >
            <table className={styles.historyTable}>
              <caption>
                Select a job to inspect stages, attempt details, and sanitized
                issues.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col">Project</th>
                  <th scope="col">Accepted</th>
                  <th scope="col">Result</th>
                  <th scope="col">Time</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>
                {sortedJobs.map((job) => {
                  const meta = describeJobSource(job);
                  const isSelected = active?.id === job.id;
                  return (
                    <tr
                      key={job.id}
                      data-selected={isSelected ? "true" : undefined}
                    >
                      <td>{meta.sourceName}</td>
                      <td>{meta.projectLabel}</td>
                      <td>
                        {meta.isImport ? `${job.accepted} accepted` : "—"}
                      </td>
                      <td>
                        <span
                          className={`${styles.statusPill} ${statusToneClass(job.status)}`}
                        >
                          {formatStatusLabel(job.status)}
                        </span>
                      </td>
                      <td>{formatTimestamp(job.created_at)}</td>
                      <td>
                        <button
                          type="button"
                          className={styles.inspectBtn}
                          aria-pressed={isSelected}
                          onClick={() => selectJob(job)}
                        >
                          {isSelected ? "Selected" : "Inspect"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          !loading && <p>No jobs yet. A preview does not write project data.</p>
        )}
      </section>

      {active && activeParsedIssues && activeSource && (
        <section className="panel stack" aria-label="Job progress">
          <h2>Job progress & data quality</h2>
          <p role="status">{connection}</p>
          <dl className={styles.detailMetaGrid}>
            <div className={styles.detailMetaCard}>
              <dt>Source</dt>
              <dd>{activeSource.sourceName}</dd>
            </div>
            <div className={styles.detailMetaCard}>
              <dt>Status</dt>
              <dd>
                <span
                  className={`${styles.statusPill} ${statusToneClass(active.status)}`}
                >
                  {formatStatusLabel(active.status)}
                </span>
              </dd>
            </div>
            <div className={styles.detailMetaCard}>
              <dt>Attempt</dt>
              <dd>attempt {active.attempt}</dd>
            </div>
            <div className={styles.detailMetaCard}>
              <dt>Accepted</dt>
              <dd>{active.accepted} accepted</dd>
            </div>
            <div className={styles.detailMetaCard}>
              <dt>Cancellation requested</dt>
              <dd>{active.cancel_requested ? "Yes" : "No"}</dd>
            </div>
            <div className={styles.detailMetaCard}>
              <dt>Worker heartbeat</dt>
              <dd>
                {active.heartbeat_at
                  ? formatTimestamp(active.heartbeat_at)
                  : "Waiting for worker"}
              </dd>
            </div>
          </dl>
          <p className={styles.mono}>
            Job {active.id.slice(0, 8)} · Created{" "}
            {formatTimestamp(active.created_at)} · Updated{" "}
            {formatTimestamp(active.updated_at)}
          </p>

          <h3>Processing stages</h3>
          {stages.length === 0 ? (
            <p className="muted">No stage events recorded yet.</p>
          ) : (
            <ol className={styles.stageList} aria-label="Processing stages">
              {stages.map((s) => (
                <li key={s.sequence}>
                  {s.sequence}. {formatStatusLabel(s.stage)} ·{" "}
                  {new Date(s.occurred_at).toLocaleTimeString()}
                </li>
              ))}
            </ol>
          )}

          {activeParsedIssues.locatedRows.length > 0 && (
            <details className={styles.issueDetails} open>
              <summary>
                Row issues · {activeParsedIssues.locatedRows.length} distinct
                located{" "}
                {activeParsedIssues.locatedRows.length === 1 ? "row" : "rows"} (
                {activeParsedIssues.locatedTotalEntries} total entries)
              </summary>
              <ul className={styles.issueList}>
                {activeParsedIssues.locatedRows.map((entry) => (
                  <li key={entry.key}>
                    Page {entry.page}, row {entry.row}: {entry.codes.join(", ")}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {activeParsedIssues.unlocated.length > 0 && (
            <div className={styles.unlocatedBox}>
              <h3>Job-level / unlocated errors</h3>
              <ul className={styles.issueList}>
                {activeParsedIssues.unlocated.map((code, idx) => (
                  <li key={`${code}-${idx}`}>{code}</li>
                ))}
              </ul>
            </div>
          )}

          {activeParsedIssues.totalRaw === 0 && (
            <p className="muted">
              {active.status === "succeeded"
                ? "No issues reported for this job."
                : "No row-level errors recorded yet."}
            </p>
          )}

          {activeParsedIssues.totalRaw > 0 && (
            <p>
              Correct rejected source rows and submit another sync. Previously
              applied source versions are deduplicated; local edits require
              resolution.
            </p>
          )}

          {admin && !TERMINAL.has(active.status) && (
            <div>
              <button
                disabled={busy || active.cancel_requested}
                onClick={() =>
                  void action(async () =>
                    setActive(
                      await api<Job>(
                        `/activity/jobs/${active.id}/cancel`,
                        "POST",
                      ),
                    ),
                  )
                }
              >
                Request cancellation
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
