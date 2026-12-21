"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import {
  Badge,
  Button,
  Field,
  StatePanel,
  ConfirmDialog,
  type Confirmation,
} from "./ui";
import { RecordSelect } from "./record-select";

type S = components["schemas"];
type Doc = S["DocumentView"];
type Version = S["VersionView"];
type LinkedCitation = {
  source: Doc;
  version: Version;
  chunk: S["ChunkView"];
  latestNumber: number;
};

const categories = [
  "SRS",
  "BRD",
  "PRD",
  "MOM",
  "sprint_report",
  "risk_log",
  "charter",
  "policy",
] as const;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && uuidPattern.test(value));
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException || error instanceof Error) &&
    error.name === "AbortError"
  );
}

function maxVersionNumber(versions: Version[]): number {
  return versions.reduce((max, v) => Math.max(max, v.number), 0);
}

function describeVersionState(
  version: Version,
  versions: Version[],
  deleted: boolean,
  previewLoaded: boolean,
  previewEmpty: boolean,
  isFirstPage: boolean,
): { label: string; tone: "neutral" | "success" | "warning" } {
  if (version.status === "purged") {
    return { label: "Purged", tone: "neutral" };
  }
  if (deleted) {
    return { label: "Deleted (retained)", tone: "neutral" };
  }
  if (version.status === "queued" || version.status === "processing") {
    return { label: "Processing", tone: "warning" };
  }
  if (version.status === "failed") {
    return { label: "Failed", tone: "warning" };
  }
  if (version.status === "quarantined") {
    return { label: "Restricted", tone: "warning" };
  }
  if (version.status !== "ready") {
    return { label: version.status, tone: "neutral" };
  }
  if (previewLoaded && previewEmpty && isFirstPage) {
    return { label: "Empty", tone: "neutral" };
  }
  return version.number === maxVersionNumber(versions)
    ? { label: "Current version", tone: "success" }
    : { label: "Older version", tone: "warning" };
}

function statusTone(
  status: string | undefined,
): "neutral" | "success" | "warning" {
  if (status === "ready") return "success";
  if (
    status === "queued" ||
    status === "processing" ||
    status === "quarantined" ||
    status === "failed"
  ) {
    return "warning";
  }
  return "neutral";
}

function readCitationQuery(scopedProject?: string) {
  if (scopedProject) {
    return {
      visible: false,
      valid: false,
      projectId: "",
      chunkId: "",
      documentId: "",
    };
  }
  const params = new URLSearchParams(window.location.search);
  const hasCitation = params.has("citation") || params.has("document");
  if (!hasCitation) {
    return {
      visible: false,
      valid: false,
      projectId: "",
      chunkId: "",
      documentId: "",
    };
  }
  const projectId = params.get("project") || "";
  const chunkId = params.get("citation") || "";
  const documentId = params.get("document") || "";
  const valid = isUuid(projectId) && isUuid(chunkId) && isUuid(documentId);
  return { visible: true, valid, projectId, chunkId, documentId };
}

export function Documents({
  account,
  transport,
  scopedProject,
  reviewOnly = false,
  onStateChange,
}: {
  account: S["AccountView"];
  transport: typeof fetch;
  scopedProject?: string;
  reviewOnly?: boolean;
  onStateChange?: (state: { dirty: boolean; pending: boolean }) => void;
}) {
  const [items, setItems] = useState<Doc[]>([]);
  const [selected, setSelected] = useState<Doc | null>(null);
  const [active, setActive] = useState<Version | null>(null);
  const [preview, setPreview] = useState<S["ChunkView"][]>([]);
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [hits, setHits] = useState<S["SearchHit"][]>([]);
  const [job, setJob] = useState<S["JobStatus"] | null>(null);
  const [references, setReferences] = useState<S["EvidenceReference"][]>([]);
  const [attachment, setAttachment] = useState("");
  const [focusChunk, setFocusChunk] = useState("");
  const [citationQuery] = useState(() => readCitationQuery(scopedProject));
  const [citationAttempt, setCitationAttempt] = useState(0);
  const [linked, setLinked] = useState<LinkedCitation>();
  const [linkedLoading, setLinkedLoading] = useState(false);
  const [linkedError, setLinkedError] = useState("");
  const [linkedRetryable, setLinkedRetryable] = useState(false);
  const [orphans, setOrphans] = useState<string[] | null>(null);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [deleted, setDeleted] = useState(false);
  const [page, setPage] = useState(0);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<(typeof categories)[number]>("SRS");
  const [projectFilter] = useState(() => {
    if (scopedProject) return scopedProject;
    const raw =
      new URLSearchParams(window.location.search).get("project") || "";
    return isUuid(raw) ? raw : "";
  });
  const [project, setProject] = useState(projectFilter);
  const [newVersion, setNewVersion] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [governanceDirty, setGovernanceDirty] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const generation = useRef(0);
  const selection = useRef(0);
  const inspectGen = useRef(0);
  const citationGen = useRef(0);
  const citationFocusedRef = useRef(false);
  const userInteractedRef = useRef(false);
  const citationHeadingRef = useRef<HTMLHeadingElement>(null);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);
  const viewer = account.role === "Viewer";
  const admin = account.role === "Admin";
  const formDirty =
    !reviewOnly &&
    Boolean(title.trim() || file || attachment.trim() || governanceDirty);

  useEffect(() => {
    onStateChange?.({ dirty: formDirty, pending: busy });
  }, [formDirty, busy, onStateChange]);
  useEffect(
    () => () => {
      onStateChange?.({ dirty: false, pending: false });
    },
    [onStateChange],
  );

  const api = useCallback(
    async <T,>(
      path: string,
      method = "GET",
      body?: unknown,
      revision?: number,
      signal?: AbortSignal,
    ): Promise<T> => {
      if (reviewOnly && method !== "GET") {
        throw new Error("Action suppressed in Review only mode.");
      }
      const response = await transport(
        new Request(window.location.origin + "/api/v1/documents" + path, {
          method,
          signal,
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
            ...(revision === undefined ? {} : { "if-match": String(revision) }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      if (!response.ok)
        throw new Error(
          apiError(await response.json().catch(() => null), response.status),
        );
      return response.json();
    },
    [reviewOnly, transport],
  );

  const clearCitation = useCallback((message = "", retryable = false) => {
    citationGen.current += 1;
    setLinked(undefined);
    setLinkedLoading(false);
    setLinkedError(message);
    setLinkedRetryable(retryable);
  }, []);

  const refresh = useCallback(async () => {
    const current = ++generation.current;
    const result = await api<S["DocumentPage"]>(
      `?${new URLSearchParams({ q, offset: String(offset), limit: "25", deleted: String(deleted), ...(projectFilter && { project_id: projectFilter }) })}`,
    );
    if (current === generation.current) {
      setItems(result.items);
      setTotal(result.total);
    }
  }, [api, q, offset, deleted, projectFilter]);

  useEffect(() => {
    if (!citationQuery.visible) return;
    if (!citationQuery.valid) {
      clearCitation(
        "This citation link is incomplete or invalid. No source details are shown.",
        false,
      );
      return;
    }
    const current = ++citationGen.current;
    const controller = new AbortController();
    let live = true;
    citationFocusedRef.current = false;
    setLinked(undefined);
    setLinkedError("");
    setLinkedRetryable(false);
    setLinkedLoading(true);
    const isCurrent = () =>
      live && current === citationGen.current && !controller.signal.aborted;

    void Promise.all([
      api<S["ChunkView"]>(
        `/citations/${citationQuery.chunkId}`,
        "GET",
        undefined,
        undefined,
        controller.signal,
      ),
      api<Doc>(
        `/${citationQuery.documentId}`,
        "GET",
        undefined,
        undefined,
        controller.signal,
      ),
    ])
      .then(([chunk, source]) => {
        if (!isCurrent()) return;
        if (
          !chunk ||
          !source ||
          chunk.id !== citationQuery.chunkId ||
          source.id !== citationQuery.documentId ||
          !Array.isArray(source.versions) ||
          source.project_id !== citationQuery.projectId ||
          typeof chunk.version_id !== "string" ||
          typeof chunk.location !== "string" ||
          typeof chunk.method !== "string" ||
          typeof chunk.text !== "string"
        ) {
          throw new Error(
            "This citation could not be verified for the selected project and source version.",
          );
        }
        const citedVersion = source.versions.find(
          (v) => v.id === chunk.version_id && v.document_id === source.id,
        );
        if (!citedVersion || citedVersion.status !== "ready") {
          throw new Error(
            "This cited source version is unavailable or not ready for review.",
          );
        }
        setLinked({
          source,
          version: citedVersion,
          chunk,
          latestNumber: maxVersionNumber(source.versions),
        });
      })
      .catch((e: unknown) => {
        if (!isCurrent() || isAbortError(e)) return;
        setLinked(undefined);
        setLinkedError(
          "This cited source could not be verified in your current scope.",
        );
        setLinkedRetryable(true);
      })
      .finally(() => {
        if (isCurrent()) setLinkedLoading(false);
      });

    return () => {
      live = false;
      citationGen.current += 1;
      controller.abort();
    };
  }, [api, citationAttempt, citationQuery, clearCitation]);

  useEffect(() => {
    if (!linked || citationFocusedRef.current || userInteractedRef.current)
      return;
    const activeEl = document.activeElement;
    const canFocus =
      !activeEl ||
      activeEl === document.body ||
      activeEl === document.documentElement ||
      activeEl === citationHeadingRef.current;
    if (canFocus && citationHeadingRef.current) {
      citationHeadingRef.current.focus();
      citationFocusedRef.current = true;
    }
  }, [linked]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    void refresh()
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      generation.current++;
    };
  }, [refresh]);

  async function inspectCited(target: LinkedCitation) {
    const currentInspect = ++inspectGen.current;
    const currentSelection = selection.current;
    try {
      const fresh = await api<Doc>(`/${target.source.id}`);
      if (
        currentInspect !== inspectGen.current ||
        currentSelection !== selection.current
      ) {
        return;
      }
      const citedVer =
        fresh.versions.find((v) => v.id === target.version.id) ??
        target.version;
      setLinked((prev) =>
        prev && prev.source.id === fresh.id
          ? {
              ...prev,
              source: fresh,
              version: citedVer,
              latestNumber: maxVersionNumber(fresh.versions),
            }
          : prev,
      );
      await choose(fresh, citedVer, true);
    } catch (e) {
      if (
        currentInspect !== inspectGen.current ||
        currentSelection !== selection.current
      ) {
        return;
      }
      setError(
        e instanceof Error
          ? e.message
          : "This cited source could not be reloaded.",
      );
    }
  }

  async function choose(d: Doc, version?: Version, focusDetail = false) {
    if (d.id !== selected?.id) setGovernanceDirty(false);
    const current = ++selection.current;
    const nextVersion = version || d.versions[0] || null;
    setSelected(d);
    setActive(nextVersion);
    setPreview([]);
    setPreviewLoaded(false);
    setPreviewError("");
    setPage(0);
    setJob(null);
    setReferences([]);
    setFocusChunk("");
    setError("");
    if (focusDetail) {
      setTimeout(() => {
        if (current === selection.current) detailHeadingRef.current?.focus();
      }, 0);
    }
    if (nextVersion?.status === "ready" && !deleted) {
      setPreviewLoading(true);
      try {
        const result = await api<S["ChunkView"][]>(
          `/versions/${nextVersion.id}/preview`,
        );
        if (current !== selection.current) return;
        setPreview(result);
        setPreviewLoaded(true);
      } catch (e) {
        if (current !== selection.current) return;
        setPreview([]);
        setPreviewLoaded(false);
        setPreviewError(
          e instanceof Error ? e.message : "Preview is unavailable.",
        );
      } finally {
        if (current === selection.current) setPreviewLoading(false);
      }
      try {
        const links = await api<S["EvidenceReference"][]>(
          `/versions/${nextVersion.id}/assessment-links`,
        );
        if (current === selection.current) setReferences(links);
      } catch {
        if (current === selection.current) setReferences([]);
      }
    } else {
      setPreviewLoading(false);
    }
  }

  useEffect(() => {
    if (
      !selected ||
      !active ||
      !["queued", "processing"].includes(active.status)
    )
      return;
    let live = true;
    const timer = setInterval(() => {
      void (async () => {
        try {
          const [d, progress] = await Promise.all([
            api<Doc>(`/${selected.id}`),
            api<S["JobStatus"]>(`/versions/${active.id}/job`).catch(() => null),
          ]);
          if (!live) return;
          const v = d.versions.find((item) => item.id === active.id);
          const parsed =
            v?.status === "ready" && v.status !== active.status
              ? await api<S["ChunkView"][]>(`/versions/${v.id}/preview`)
              : null;
          if (!live) return;
          setSelected(d);
          setJob(progress);
          if (v && v.status !== active.status) {
            setActive(v);
            if (parsed) {
              setPreview(parsed);
              setPreviewLoaded(true);
              setPreviewError("");
            }
            await refresh();
          }
        } catch (e) {
          if (live) {
            setError((e as Error).message);
            if (linked?.source.id === selected.id) {
              clearCitation(
                "This cited source is no longer available in your current scope.",
                false,
              );
            }
            setSelected(null);
            setGovernanceDirty(false);
            setNewVersion(false);
            setActive(null);
            setPreview([]);
            setPreviewLoaded(false);
            setPreviewError("");
            setHits([]);
          }
        }
      })();
    }, 1500);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [api, clearCitation, linked, selected, active, refresh]);

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function readFile(value: File) {
    if (value.size > 8 * 1024 * 1024 || value.size === 0)
      throw new Error("Choose a file from 1 byte to 8 MiB.");
    const bytes = new Uint8Array(await value.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(binary);
  }

  async function command(path: string, method = "POST", body?: unknown) {
    if (reviewOnly || !selected) return;
    await api(path, method, body, selected.revision);
    if (
      (method === "DELETE" || path.endsWith("/purge")) &&
      linked?.source.id === selected.id
    ) {
      clearCitation("This cited source is no longer available.", false);
    }
    selection.current++;
    setSelected(null);
    setGovernanceDirty(false);
    setNewVersion(false);
    setActive(null);
    setPreview([]);
    setPreviewLoaded(false);
    setPreviewError("");
    setHits([]);
    setNotice("Saved. Source access and retention are checked on the server.");
  }

  async function loadPreviewPage(nextOffset: number) {
    if (!active) return;
    const current = ++selection.current;
    setPreviewLoading(true);
    setPreviewError("");
    try {
      const next = await api<S["ChunkView"][]>(
        `/versions/${active.id}/preview?offset=${nextOffset}`,
      );
      if (current !== selection.current) return;
      setPreview(next);
      setPreviewLoaded(true);
      setPage(nextOffset);
    } catch (e) {
      if (current !== selection.current) return;
      setPreview([]);
      setPreviewLoaded(false);
      setPreviewError(
        e instanceof Error ? e.message : "Preview page is unavailable.",
      );
    } finally {
      if (current === selection.current) setPreviewLoading(false);
    }
  }

  const versionMismatch = Boolean(
    linked &&
    selected &&
    selected.id === linked.source.id &&
    active &&
    active.id !== linked.version.id,
  );
  const activeState =
    selected && active
      ? describeVersionState(
          active,
          selected.versions,
          deleted,
          previewLoaded,
          preview.length === 0,
          page === 0,
        )
      : null;

  return (
    <div
      className="stack document-workspace"
      onPointerDownCapture={() => {
        userInteractedRef.current = true;
      }}
      onKeyDownCapture={() => {
        userInteractedRef.current = true;
      }}
    >
      <header className="page-heading document-header">
        <div>
          <p className="eyebrow">EVIDENCE & GOVERNANCE</p>
          <h1>Document library</h1>
          <p>
            Versioned sources with project access, safe processing and traceable
            locations.
          </p>
        </div>
        <div className="document-header-actions">
          <a className="button secondary" href="#document-library-results">
            Find source
          </a>
        </div>
      </header>
      {citationQuery.visible && (
        <section
          className="panel stack document-citation-panel"
          aria-labelledby="cited-source-heading"
        >
          <div className="document-citation-head">
            <h2
              id="cited-source-heading"
              ref={citationHeadingRef}
              tabIndex={-1}
            >
              Cited source location
            </h2>
            {linked && (
              <Badge
                tone={
                  linked.version.number === linked.latestNumber
                    ? "success"
                    : "warning"
                }
              >
                {linked.version.number === linked.latestNumber
                  ? `Current version · v${linked.version.number}`
                  : `Older version · Cited v${linked.version.number} (latest v${linked.latestNumber})`}
              </Badge>
            )}
          </div>
          {linkedLoading && (
            <p role="status">Verifying cited source location…</p>
          )}
          {!linkedLoading && linkedError && (
            <StatePanel
              title="Cited source unavailable"
              kind="error"
              action={
                <div className="actions">
                  {linkedRetryable && citationQuery.valid && (
                    <Button
                      variant="secondary"
                      onClick={() => setCitationAttempt((n) => n + 1)}
                    >
                      Retry citation
                    </Button>
                  )}
                  <a className="button secondary" href="/documents">
                    View all permitted sources
                  </a>
                </div>
              }
            >
              {linkedError}
            </StatePanel>
          )}
          {linked && (
            <>
              <h3>{linked.source.title}</h3>
              <p className="document-citation-meta">
                Version {linked.version.number} · {linked.chunk.location} ·{" "}
                {linked.chunk.method}
                {typeof linked.chunk.ordinal === "number"
                  ? ` · ordinal ${linked.chunk.ordinal}`
                  : ""}
              </p>
              {versionMismatch && active && (
                <div className="document-mismatch" role="status">
                  <span>
                    Version mismatch: viewing version {active.number}; citation
                    refers to version {linked.version.number}.
                  </span>
                  <Button
                    variant="secondary"
                    onClick={() => void inspectCited(linked)}
                  >
                    Return to cited version
                  </Button>
                </div>
              )}
              <pre className="document-citation-excerpt">
                {linked.chunk.text}
              </pre>
              <details className="document-details">
                <summary>Version metadata</summary>
                <p className="muted">
                  Version metadata applies to version {linked.version.number},
                  not quote character offsets.
                </p>
                <p className="muted">
                  SHA-256: {linked.version.sha256} · {linked.version.size} bytes
                  · {linked.version.filename} · {linked.version.parser_version}{" "}
                  · scanner {linked.version.scanner || "not confirmed"}
                </p>
              </details>
              <div className="actions">
                <Button onClick={() => void inspectCited(linked)}>
                  Inspect cited version
                </Button>
                {linked.source.project_id && (
                  <a
                    className="button secondary"
                    href={`/projects/${linked.source.project_id}`}
                  >
                    Open project
                  </a>
                )}
                <a
                  className="button secondary"
                  href="#document-library-results"
                >
                  Jump to library results
                </a>
              </div>
            </>
          )}
          {!linkedLoading && !linked && !linkedError && (
            <div className="actions">
              <a className="button secondary" href="/documents">
                View all permitted sources
              </a>
              <a className="button secondary" href="#document-library-results">
                Jump to library results
              </a>
            </div>
          )}
        </section>
      )}
      {error && (
        <StatePanel
          title="Document action unavailable"
          kind="error"
          action={
            <Button variant="secondary" onClick={() => void perform(refresh)}>
              Retry library
            </Button>
          }
        >
          {error}
        </StatePanel>
      )}
      {notice && <p role="status">{notice}</p>}
      <div id="document-library-results" className="document-split">
        <section className="panel stack document-list-pane">
          <h2>Find sources</h2>
          {projectFilter && (
            <div className="actions">
              <span>Showing sources for this project.</span>
              <a className="button secondary" href="/documents">
                View all permitted sources
              </a>
            </div>
          )}
          <Field label="Filter document titles">
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setOffset(0);
              }}
              maxLength={160}
            />
          </Field>
          {admin && (
            <Field label="Retention view">
              <select
                value={String(deleted)}
                onChange={(e) => {
                  const nextDeleted = e.target.value === "true";
                  selection.current++;
                  setDeleted(nextDeleted);
                  setOffset(0);
                  setSelected(null);
                  setGovernanceDirty(false);
                  setNewVersion(false);
                  setActive(null);
                  setPreview([]);
                  setPreviewLoaded(false);
                  setPreviewError("");
                  setHits([]);
                  if (nextDeleted && linked) {
                    clearCitation(
                      "Cited source panel is hidden in deleted-source retention view.",
                      false,
                    );
                  }
                }}
              >
                <option value="false">Active sources</option>
                <option value="true">Deleted sources and legal holds</option>
              </select>
            </Field>
          )}
          {loading ? (
            <p role="status">Loading permitted sources…</p>
          ) : items.length === 0 ? (
            <StatePanel title="No sources in this view">
              Upload a source you are permitted to manage, or change the title
              filter.
            </StatePanel>
          ) : (
            <div
              className="table-scroll"
              role="region"
              aria-label="Permitted document list; scroll horizontally"
              tabIndex={0}
            >
              <table>
                <caption>{total} permitted sources</caption>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Latest version</th>
                    <th>Status</th>
                    <th>Policy</th>
                    <th>Open</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((d) => {
                    const latest = d.versions[0];
                    const isSelected = selected?.id === d.id;
                    return (
                      <tr
                        key={d.id}
                        className={
                          isSelected ? "document-row-selected" : undefined
                        }
                      >
                        <td>{d.title}</td>
                        <td>{d.category}</td>
                        <td>{latest?.number ?? "Unknown"}</td>
                        <td>
                          <Badge tone={statusTone(latest?.status)}>
                            {latest?.status ?? "Unknown"}
                          </Badge>
                        </td>
                        <td>{d.policy_label || "Not registered"}</td>
                        <td>
                          <Button
                            variant="secondary"
                            aria-current={isSelected ? "true" : undefined}
                            disabled={busy || loading}
                            onClick={() => void choose(d)}
                          >
                            Open {d.title}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="actions">
            <Button
              variant="secondary"
              disabled={offset === 0 || loading}
              onClick={() => setOffset((v) => Math.max(0, v - 25))}
            >
              Previous sources
            </Button>
            <span>Page {offset / 25 + 1}</span>
            <Button
              variant="secondary"
              disabled={offset + 25 >= total || loading}
              onClick={() => setOffset((v) => v + 25)}
            >
              Next sources
            </Button>
          </div>
        </section>
        <section
          className="panel stack document-detail-pane"
          aria-label="Selected source details"
        >
          {!selected ? (
            <StatePanel title="Select a source">
              Choose a permitted source from the list to inspect its versions,
              status, text locations, and permitted actions.
            </StatePanel>
          ) : (
            <>
              <div className="document-detail-head">
                <h2 ref={detailHeadingRef} tabIndex={-1}>
                  {selected.title}
                </h2>
                {active && activeState && (
                  <Badge tone={activeState.tone}>
                    {activeState.label} · v{active.number}
                  </Badge>
                )}
              </div>
              <p>
                Document revision {selected.revision}.{" "}
                {selected.legal_hold ? "Legal hold active." : "No legal hold."}{" "}
                Retain through{" "}
                {new Date(selected.retain_until).toLocaleString()}.
              </p>
              <Field label="Source version">
                <select
                  value={active?.id || ""}
                  onChange={(e) =>
                    void choose(
                      selected,
                      selected.versions.find((v) => v.id === e.target.value),
                    )
                  }
                >
                  {selected.versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      Version {v.number} · {v.filename} · {v.status}
                    </option>
                  ))}
                </select>
              </Field>
              {versionMismatch && linked && active && (
                <div className="document-mismatch" role="status">
                  <span>
                    Version mismatch: viewing version {active.number}; citation
                    refers to version {linked.version.number}.
                  </span>
                  <Button
                    variant="secondary"
                    onClick={() => void inspectCited(linked)}
                  >
                    Return to cited version
                  </Button>
                </div>
              )}
              {active && (
                <>
                  <p role="status">
                    Processing: {active.status}
                    {active.diagnostic ? ` · ${active.diagnostic}` : ""}
                    {job
                      ? ` · attempt ${job.attempt} · ${job.stages.join(" → ")}`
                      : ""}
                  </p>
                  <details className="document-details">
                    <summary>Version metadata</summary>
                    <p className="muted">
                      Version metadata applies to version {active.number}, not
                      quote character offsets.
                    </p>
                    <p className="muted">
                      SHA-256: {active.sha256} · {active.size} bytes ·{" "}
                      {active.parser_version} · scanner{" "}
                      {active.scanner || "not confirmed"}
                    </p>
                  </details>
                  {active.status === "ready" &&
                    !deleted &&
                    (reviewOnly ? (
                      <p className="muted">
                        Downloads are suppressed in Review only mode. Your
                        account permissions are unchanged.{" "}
                        <a
                          style={{
                            textDecoration: "underline",
                            textUnderlineOffset: "2px",
                          }}
                          href={
                            projectFilter
                              ? `/documents?project=${projectFilter}`
                              : "/documents"
                          }
                        >
                          Open Document library
                        </a>{" "}
                        uses your usual permissions.
                      </p>
                    ) : (
                      <div className="actions">
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            void perform(async () => {
                              const ticket = await api<S["DownloadTicket"]>(
                                `/versions/${active.id}/download-ticket`,
                                "POST",
                              );
                              const response = await transport(
                                new Request(
                                  `${window.location.origin}/api/v1/documents/versions/${active.id}/download?token=${encodeURIComponent(ticket.token)}`,
                                ),
                              );
                              if (!response.ok)
                                throw new Error(
                                  apiError(
                                    await response.json().catch(() => null),
                                    response.status,
                                  ),
                                );
                              const url = URL.createObjectURL(
                                await response.blob(),
                              );
                              const link = document.createElement("a");
                              link.href = url;
                              link.download = active.filename;
                              link.click();
                              setTimeout(() => URL.revokeObjectURL(url), 1000);
                            })
                          }
                        >
                          Download verified original
                        </Button>
                      </div>
                    ))}
                  {previewLoading && (
                    <p role="status">Loading version preview…</p>
                  )}
                  {previewError && (
                    <StatePanel
                      title="Preview unavailable"
                      kind="error"
                      action={
                        <Button
                          variant="secondary"
                          onClick={() => void choose(selected, active)}
                        >
                          Retry preview
                        </Button>
                      }
                    >
                      {previewError}
                    </StatePanel>
                  )}
                  {!previewLoading &&
                    !previewError &&
                    active.status === "ready" &&
                    !deleted &&
                    previewLoaded &&
                    preview.length === 0 && (
                      <StatePanel title="No extracted text">
                        This ready version contains no extracted text locations
                        on this page.
                      </StatePanel>
                    )}
                  {preview.map((c) => (
                    <article key={c.id} className="panel">
                      <h3>{c.location}</h3>
                      <p>
                        {c.method} ·{" "}
                        {c.confidence === null
                          ? "Confidence unknown"
                          : `OCR confidence ${Math.round(c.confidence * 100)}%`}
                        {typeof c.ordinal === "number"
                          ? ` · ordinal ${c.ordinal}`
                          : ""}
                      </p>
                      <pre>
                        {focusChunk === c.id ? <mark>{c.text}</mark> : c.text}
                      </pre>
                    </article>
                  ))}
                  {active.status === "ready" && !deleted && (
                    <div className="actions">
                      <Button
                        variant="secondary"
                        disabled={page === 0 || busy || previewLoading}
                        onClick={() =>
                          void loadPreviewPage(Math.max(0, page - 25))
                        }
                      >
                        Previous locations
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={preview.length < 25 || busy || previewLoading}
                        onClick={() => void loadPreviewPage(page + 25)}
                      >
                        Next locations
                      </Button>
                    </div>
                  )}
                  {!reviewOnly && selected.can_manage && !deleted && (
                    <div className="actions">
                      <Button
                        variant="secondary"
                        disabled={
                          busy ||
                          ["queued", "processing", "purged"].includes(
                            active.status,
                          )
                        }
                        onClick={() =>
                          void perform(async () => {
                            if (reviewOnly) return;
                            const result = await api<S["Accepted"]>(
                              `/versions/${active.id}/reprocess`,
                              "POST",
                              undefined,
                              selected.revision,
                            );
                            await choose(
                              result.document,
                              result.document.versions.find(
                                (v) => v.id === active.id,
                              ),
                            );
                          })
                        }
                      >
                        Reprocess version
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={
                          busy ||
                          !["queued", "processing"].includes(active.status)
                        }
                        onClick={() =>
                          void perform(() =>
                            command(`/versions/${active.id}/cancel`),
                          )
                        }
                      >
                        Cancel processing
                      </Button>
                    </div>
                  )}
                </>
              )}
              {!reviewOnly && admin && (
                <form
                  key={`${selected.id}-${selected.revision}`}
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (reviewOnly) return;
                    const data = new FormData(e.currentTarget);
                    void perform(async () => {
                      const policy =
                        selected.category === "policy" && data.get("owner")
                          ? {
                              owner_id: data.get("owner"),
                              version_id: active?.id,
                              applicability: data.get("applicability"),
                              state: data.get("state"),
                              effective_date: data.get("effective"),
                              review_date: data.get("review"),
                            }
                          : null;
                      await command(`/${selected.id}/governance`, "PATCH", {
                        legal_hold: data.get("hold") === "on",
                        retain_until: new Date(
                          String(data.get("retention")),
                        ).toISOString(),
                        policy,
                      });
                      setGovernanceDirty(false);
                    });
                  }}
                  onChange={() => setGovernanceDirty(true)}
                >
                  <h3>Policy and retention</h3>
                  <Field label="Legal hold">
                    <input
                      name="hold"
                      type="checkbox"
                      defaultChecked={selected.legal_hold}
                    />
                  </Field>
                  <Field label="Retain until (local time)">
                    <input
                      required
                      type="datetime-local"
                      name="retention"
                      defaultValue={new Date(
                        new Date(selected.retain_until).getTime() -
                          new Date().getTimezoneOffset() * 60000,
                      )
                        .toISOString()
                        .slice(0, 16)}
                    />
                  </Field>
                  {selected.category === "policy" && (
                    <>
                      <PolicyOwner
                        transport={transport}
                        initial={selected.policy?.owner_id || ""}
                      />
                      <Field label="Policy applicability">
                        <input
                          name="applicability"
                          maxLength={500}
                          defaultValue={selected.policy?.applicability || ""}
                        />
                      </Field>
                      <Field label="Policy state">
                        <select
                          name="state"
                          defaultValue={selected.policy?.state || "draft"}
                        >
                          <option>draft</option>
                          <option>current</option>
                          <option>superseded</option>
                        </select>
                      </Field>
                      <Field label="Effective date">
                        <input
                          name="effective"
                          type="date"
                          defaultValue={selected.policy?.effective_date || ""}
                        />
                      </Field>
                      <Field label="Review date">
                        <input
                          name="review"
                          type="date"
                          defaultValue={selected.policy?.review_date || ""}
                        />
                      </Field>
                      <p>
                        Registers the selected ready source version. Approval
                        workflow is pending Sprint 15.
                      </p>
                    </>
                  )}
                  <Button disabled={busy}>Save governance</Button>
                </form>
              )}
              {!reviewOnly && selected.can_manage && (
                <Button
                  variant="danger"
                  disabled={busy}
                  onClick={() =>
                    setConfirmation({
                      title: deleted
                        ? "Purge retained source?"
                        : "Delete source?",
                      description: deleted
                        ? "Permanently removes original bytes and derived text after retention expires. Legal holds block this action."
                        : "Immediately removes retrieval and download access. Retention and legal holds preserve the original bytes.",
                      confirm: () =>
                        perform(() =>
                          command(
                            `/${selected.id}${deleted ? "/purge" : ""}`,
                            deleted ? "POST" : "DELETE",
                          ),
                        ),
                    })
                  }
                >
                  {deleted ? "Purge expired source" : "Delete source"}
                </Button>
              )}
            </>
          )}
        </section>
      </div>
      {!viewer && !reviewOnly ? (
        <section className="panel stack">
          <h2>Upload evidence</h2>
          <p>
            PDF, Word, UTF-8 text, CSV, XLSX, PNG or JPEG; maximum 8 MiB. Scans
            use English OCR. Quarantined files cannot be previewed, retrieved or
            downloaded. Do not upload restricted workforce notes.
          </p>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (reviewOnly) return;
              void perform(async () => {
                if (!file) throw new Error("Choose a source file.");
                if (newVersion && !selected)
                  throw new Error("Open a document before adding a version.");
                const d = newVersion ? selected : null;
                const result = await api<S["Accepted"]>(
                  "",
                  "POST",
                  {
                    title: d?.title || title,
                    category: d?.category || category,
                    project_id: d ? d.project_id : project || null,
                    document_id: d?.id || null,
                    filename: file.name,
                    content_base64: await readFile(file),
                  },
                  d?.revision,
                );
                await choose(
                  result.document,
                  result.document.versions.find(
                    (v) => v.id === result.version_id,
                  ),
                );
                setNotice(
                  result.duplicate
                    ? "Identical version already exists."
                    : "Upload stored. Processing will report scanning and extraction status.",
                );
              });
            }}
          >
            <Field label="Add version to open document">
              <input
                type="checkbox"
                checked={newVersion}
                onChange={(e) => setNewVersion(e.target.checked)}
                disabled={!selected || deleted}
              />
            </Field>
            {!newVersion && (
              <>
                <Field label="Document title">
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={160}
                  />
                </Field>
                <Field label="Document category">
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as typeof category)
                    }
                  >
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
                <RecordSelect
                  transport={transport}
                  kind="projects"
                  label="Document project"
                  value={project}
                  onChange={setProject}
                  required={category !== "policy"}
                />
                <p className="muted">
                  An organization policy may omit the project; only Admin can
                  manage it.
                </p>
              </>
            )}
            <Field label="Source file">
              <input
                type="file"
                accept=".txt,.csv,.pdf,.docx,.xlsx,.png,.jpg,.jpeg"
                required
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </Field>
            <Button disabled={busy}>Store and process source</Button>
          </form>
        </section>
      ) : reviewOnly && !viewer ? (
        <section className="panel stack">
          <p className="muted">
            Uploads, reprocessing, governance edits, attachment linking, and
            deletion are suppressed in Review only mode. Authorized metadata and
            read previews remain available.{" "}
            <a
              style={{
                textDecoration: "underline",
                textUnderlineOffset: "2px",
              }}
              href={
                projectFilter
                  ? `/documents?project=${projectFilter}`
                  : "/documents"
              }
            >
              Open Document library
            </a>{" "}
            uses your usual permissions.
          </p>
        </section>
      ) : null}
      <section className="panel stack">
        <h2>Search source text</h2>
        <p>
          This view uses keyword search. Budgeted hybrid retrieval is available
          through AI operations when a provider is authorized. Extracted
          findings remain unavailable.
        </p>
        <form
          className="actions"
          onSubmit={(e) => {
            e.preventDefault();
            void perform(async () => {
              const result = await api<S["Retrieval"]>(
                `/search?${new URLSearchParams({ q: term, ...(projectFilter && { project_id: projectFilter }) })}`,
              );
              setHits(result.items);
              setNotice(
                result.items.length
                  ? `${result.items.length} permitted keyword matches.`
                  : "No permitted source text matches these words.",
              );
            });
          }}
        >
          <Field label="Source keywords">
            <input
              required
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              maxLength={160}
            />
          </Field>
          <Button disabled={busy}>Search text</Button>
        </form>
        {hits.map((h) => (
          <article className="panel" key={h.id}>
            <h3>
              {h.title} · version {h.version_number}
            </h3>
            <p>
              {h.location} · {h.method} ·{" "}
              {h.confidence === null
                ? "Confidence unknown"
                : `OCR confidence ${Math.round(h.confidence * 100)}%`}
            </p>
            <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {h.text}
            </p>
            <Button
              variant="secondary"
              onClick={() =>
                void perform(async () => {
                  const c = await api<S["ChunkView"]>(`/citations/${h.id}`);
                  const d = await api<Doc>(`/${h.document_id}`);
                  await choose(
                    d,
                    d.versions.find((v) => v.id === h.version_id),
                  );
                  setPreview([c]);
                  setFocusChunk(c.id);
                })
              }
            >
              Open source location
            </Button>
          </article>
        ))}
      </section>
      {selected && active?.status === "ready" && !deleted && (
        <section className="panel stack">
          <h2>Assessment evidence references</h2>
          <p>
            Only private evidence you can access is listed. Linking an identical
            released attachment preserves all saved scores.
          </p>
          {references.length === 0 ? (
            <p>No permitted assessment references.</p>
          ) : (
            references.map((r) => (
              <p key={r.attachment_id}>
                <a href={`/assessments?assessment=${r.assessment_id}`}>
                  {r.assessment_name}
                </a>
              </p>
            ))
          )}
          {!reviewOnly && selected.can_manage && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                if (reviewOnly) return;
                void perform(async () => {
                  await api(
                    `/versions/${active.id}/assessment-link`,
                    "POST",
                    { attachment_id: attachment },
                    selected.revision,
                  );
                  setReferences(
                    await api(`/versions/${active.id}/assessment-links`),
                  );
                  setNotice(
                    "Released assessment attachment linked; assessment scores are unchanged.",
                  );
                });
              }}
            >
              <Field label="Released assessment attachment reference">
                <input
                  required
                  value={attachment}
                  onChange={(e) => setAttachment(e.target.value)}
                  pattern="[a-fA-F0-9-]{36}"
                />
              </Field>
              <p>
                Copy the reference shown beside the released attachment in
                Assessments.
              </p>
              <Button disabled={busy}>Link released attachment</Button>
            </form>
          )}
        </section>
      )}
      {!reviewOnly && admin && deleted && (
        <section className="panel stack">
          <h2>Orphan cleanup</h2>
          <p>
            Preview up to 100 unreferenced objects at least 30 days old.
            Referenced versions, other organizations and legal holds are
            excluded.
          </p>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void perform(async () =>
                setOrphans(
                  (await api<S["OrphanPage"]>("/retention/orphans")).keys,
                ),
              )
            }
          >
            Preview eligible orphans
          </Button>
          {orphans && (
            <p role="status">{orphans.length} eligible orphan objects.</p>
          )}
          {!!orphans?.length && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() =>
                setConfirmation({
                  title: "Purge eligible orphans?",
                  description:
                    "Permanently removes the previewed old, unreferenced objects after another hold and reference check.",
                  confirm: () =>
                    perform(async () => {
                      await api("/retention/orphans/purge", "POST", {
                        keys: orphans,
                      });
                      setOrphans(null);
                      setNotice("Eligible orphans purged.");
                    }),
                })
              }
            >
              Purge previewed orphans
            </Button>
          )}
        </section>
      )}
      <ConfirmDialog
        value={confirmation}
        onClose={() => setConfirmation(null)}
      />
    </div>
  );
}

function PolicyOwner({
  transport,
  initial,
}: {
  transport: typeof fetch;
  initial: string;
}) {
  const [owner, setOwner] = useState(initial);
  return (
    <RecordSelect
      transport={transport}
      kind="people"
      label="Policy owner"
      name="owner"
      value={owner}
      onChange={setOwner}
    />
  );
}
