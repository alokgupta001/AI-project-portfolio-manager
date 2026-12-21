"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import { Button, Field, StatePanel } from "./ui";
import { RecordSelect } from "./record-select";
import { SelectionPilot } from "./selection-pilot";
import styles from "./agents.module.css";

type S = components["schemas"];
type Analysis = S["AnalysisView"];
type Summary = S["AnalysisSummary"];
type Finding = S["FindingView"];
type Suggestion = S["SuggestionView"];
type Item = Finding | Suggestion;
type QueueFilter = "all" | "pending" | "accepted" | "dismissed";
type SelectionKey = {
  runId: string;
  itemKind: "finding" | "suggestion";
  key: string;
};

const terminal = new Set([
  "succeeded",
  "partially_succeeded",
  "failed",
  "cancelled",
]);
const SCORE_PATTERN = /^(?:100(?:\.0{1,4})?|\d{1,2}(?:\.\d{1,4})?)$/;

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

function isSuggestion(value: Item): value is Suggestion {
  return "dimension_id" in value;
}

function latestReview(reviews: S["ReviewView"][]): S["ReviewView"] | undefined {
  if (reviews.length === 0) return undefined;
  let latest = reviews[0];
  for (let i = 1; i < reviews.length; i += 1) {
    if (reviews[i].revision >= latest.revision) latest = reviews[i];
  }
  return latest;
}

function itemReviewStatus(item: Item): "pending" | "accepted" | "dismissed" {
  const last = latestReview(item.reviews);
  if (!last) return "pending";
  return last.decision === "accepted" ? "accepted" : "dismissed";
}

function statusLabel(status: "pending" | "accepted" | "dismissed"): string {
  if (status === "accepted") return "Accepted";
  if (status === "dismissed") return "Dismissed";
  return "Pending";
}

function validateReason(raw: string): string | null {
  if (raw.length > 1000) return "Review reason must be 1 to 1000 characters.";
  const trimmed = raw.trim();
  if (trimmed.length < 1)
    return "Enter a review reason (1 to 1000 characters).";
  if (trimmed.length > 1000)
    return "Review reason must be 1 to 1000 characters.";
  return null;
}

function validateScore(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!SCORE_PATTERN.test(trimmed)) {
    return "Approved score must be 0 to 100 with at most 4 decimal places.";
  }
  return null;
}

function resolveSpan(
  evidence: S["EvidenceView"][],
  span: S["Span"],
):
  | { ok: true; source: S["EvidenceView"]; excerpt: string }
  | { ok: false; message: string } {
  const matches = evidence.filter((s) => s.source === span.source);
  if (matches.length === 0) {
    return {
      ok: false,
      message: "Evidence reference unavailable or missing in this run.",
    };
  }
  if (matches.length > 1) {
    return {
      ok: false,
      message:
        "Evidence reference ambiguous (multiple matching sources in this run).",
    };
  }
  const source = matches[0];
  if (
    !Number.isInteger(span.start) ||
    !Number.isInteger(span.end) ||
    span.start < 0 ||
    span.end <= span.start
  ) {
    return {
      ok: false,
      message: "Evidence span bounds are invalid for this source.",
    };
  }
  const chars = Array.from(source.text);
  if (span.end > chars.length) {
    return {
      ok: false,
      message: "Evidence span bounds are invalid for this source.",
    };
  }
  return {
    ok: true,
    source,
    excerpt: chars.slice(span.start, span.end).join(""),
  };
}

function findItemBySelection(
  analysis: Analysis | null,
  sel: SelectionKey | null,
): Item | null {
  if (!analysis || !sel || analysis.run.id !== sel.runId) return null;
  const list: Item[] =
    sel.itemKind === "suggestion" ? analysis.suggestions : analysis.findings;
  return list.find((entry) => entry.key === sel.key) ?? null;
}

function displayScore(value: string | number | null, fallback: string): string {
  return value === null ? fallback : String(value);
}

export function Agents({
  account,
  transport,
}: {
  account: S["AccountView"];
  transport: typeof fetch;
}) {
  const [runs, setRuns] = useState<Summary[]>([]);
  const [selected, setSelected] = useState<Analysis | null>(null);
  const [definitions, setDefinitions] = useState<S["AgentDefinition"][]>([]);
  const [mode, setMode] =
    useState<NonNullable<S["AnalysisInput"]["analysis_mode"]>>("metrics");
  const [guidedRole, setGuidedRole] =
    useState<S["AgentDefinition"]["agent"]>("financial");
  const [roles, setRoles] = useState<S["AgentDefinition"]["agent"][]>([]);
  const [project, setProject] = useState("");
  const [assessment, setAssessment] = useState("");
  const [assessments, setAssessments] = useState<S["AssessmentRecord"][]>([]);
  const [documents, setDocuments] = useState<S["DocumentView"][]>([]);
  const [versions, setVersions] = useState<string[]>([]);
  const [selection, setSelection] = useState<SelectionKey | null>(null);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("all");
  const [filterNotice, setFilterNotice] = useState("");
  const [reason, setReason] = useState("");
  const [approved, setApproved] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewNotice, setReviewNotice] = useState("");
  const [revoked, setRevoked] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offset, setOffset] = useState(0);
  const mountedRef = useRef(true);
  const detailSeqRef = useRef(0);
  const detailAbortRef = useRef<AbortController | null>(null);
  const submittingRef = useRef(false);
  const busyRef = useRef(false);
  const scopeKey = `${account.organization_id ?? ""}:${account.id}`;
  const admin = account.role === "Admin";
  const hybrid = definitions.some(
    (d) => d.execution_policy === "hybrid_on_demand",
  );
  const guidedEnabled = definitions.some((d) => d.guided_enabled);
  const guidedProjects = definitions[0]?.guided_project_ids ?? [];
  const guidedAccess = guidedEnabled && guidedProjects.length > 0;
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      detailSeqRef.current += 1;
      detailAbortRef.current?.abort();
      detailAbortRef.current = null;
    };
  }, []);
  useEffect(() => {
    if (guidedEnabled) setMode("guided");
  }, [guidedEnabled]);
  const cancelPendingDetail = useCallback(() => {
    detailSeqRef.current += 1;
    detailAbortRef.current?.abort();
    detailAbortRef.current = null;
  }, []);
  const clearDetail = useCallback(() => {
    cancelPendingDetail();
    setSelected(null);
    setSelection(null);
    setQueueFilter("all");
    setFilterNotice("");
    setReason("");
    setApproved("");
    setReviewError("");
    setReviewNotice("");
    setRevoked(false);
    setDetailLoading(false);
  }, [cancelPendingDetail]);
  useEffect(() => {
    clearDetail();
    setRuns([]);
    setError("");
  }, [scopeKey, clearDetail]);
  const api = useCallback(
    async <T,>(
      path: string,
      method = "GET",
      body?: unknown,
      revision?: number,
      signal?: AbortSignal,
    ): Promise<T> => {
      const response = await transport(
        new Request(window.location.origin + "/api/v1" + path, {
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
      if (!response.ok) {
        const message = apiError(
          await response.json().catch(() => null),
          response.status,
        );
        throw new HttpError(message, response.status);
      }
      return response.json();
    },
    [transport],
  );
  const refresh = useCallback(async () => {
    const [values, defs] = await Promise.all([
      api<Summary[]>(`/agents/runs?offset=${offset}`),
      api<S["AgentDefinition"][]>("/agents/definitions"),
    ]);
    setRuns(values);
    setDefinitions(defs);
  }, [api, offset]);
  useEffect(() => {
    let live = true;
    void refresh()
      .catch((e) => {
        if (live && !isAbortError(e)) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [refresh]);
  useEffect(() => {
    let live = true;
    if (admin)
      void api<S["AssessmentRecord"][]>("/assessment/assessments")
        .then((x) => {
          if (live) setAssessments(x.filter((a) => a.can_read_evidence));
        })
        .catch((e) => {
          if (live && !isAbortError(e)) setError(e.message);
        });
    return () => {
      live = false;
    };
  }, [api, admin]);
  useEffect(() => {
    let live = true;
    setVersions([]);
    setDocuments([]);
    if (project)
      void Promise.all([
        api<S["DocumentPage"]>(
          "/documents?" +
            new URLSearchParams({ project_id: project, limit: "100" }),
        ),
        api<S["DocumentPage"]>("/documents?limit=100"),
      ])
        .then(([projectSources, allSources]) => {
          if (live)
            setDocuments([
              ...projectSources.items,
              ...allSources.items.filter(
                (d) => d.project_id === null && d.category === "policy",
              ),
            ]);
        })
        .catch((e) => {
          if (live && !isAbortError(e)) setError(e.message);
        });
    return () => {
      live = false;
    };
  }, [api, project]);
  const openRun = useCallback(
    async (runId: string) => {
      clearDetail();
      setError("");
      const seq = ++detailSeqRef.current;
      const controller = new AbortController();
      detailAbortRef.current = controller;
      setDetailLoading(true);
      try {
        const result = await api<Analysis>(
          `/agents/runs/${runId}`,
          "GET",
          undefined,
          undefined,
          controller.signal,
        );
        if (!mountedRef.current || detailSeqRef.current !== seq) return;
        setSelected(result);
        setRuns((old) =>
          old.map((r) =>
            r.run.id === result.run.id
              ? {
                  ...r,
                  run: { ...r.run, status: result.run.status },
                  semantic_status: result.semantic_status,
                }
              : r,
          ),
        );
      } catch (e) {
        if (
          !mountedRef.current ||
          detailSeqRef.current !== seq ||
          isAbortError(e)
        ) {
          return;
        }
        if (e instanceof HttpError && [401, 403, 404].includes(e.status)) {
          setRevoked(true);
        }
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (mountedRef.current && detailSeqRef.current === seq) {
          detailAbortRef.current = null;
          setDetailLoading(false);
        }
      }
    },
    [api, clearDetail],
  );
  const activeId = selected?.run.id;
  const activeStatus = selected?.run.status;
  useEffect(() => {
    if (!activeId || !activeStatus || !terminal.has(activeStatus) || revoked) {
      return;
    }
    let live = true;
    let focusGeneration = 0;
    let inFlight = false;
    let pendingRevalidate = false;
    const revalidate = () => {
      if (busyRef.current || submittingRef.current) {
        pendingRevalidate = true;
        return;
      }
      if (inFlight) {
        return;
      }
      inFlight = true;
      pendingRevalidate = false;
      const seq = detailSeqRef.current;
      const focus = ++focusGeneration;
      const canApply = () =>
        live &&
        mountedRef.current &&
        !busyRef.current &&
        !submittingRef.current &&
        detailSeqRef.current === seq &&
        focusGeneration === focus;
      void api<Analysis>(`/agents/runs/${activeId}`)
        .then((x) => {
          if (!canApply()) return;
          setSelected(x);
          setRuns((old) =>
            old.map((r) =>
              r.run.id === x.run.id
                ? {
                    ...r,
                    run: { ...r.run, status: x.run.status },
                    semantic_status: x.semantic_status,
                  }
                : r,
            ),
          );
        })
        .catch((e) => {
          if (!canApply()) return;
          clearDetail();
          if (e instanceof HttpError && [401, 403, 404].includes(e.status)) {
            setRevoked(true);
            setError(e.message);
            return;
          }
          setError(e instanceof Error ? e.message : String(e));
        })
        .finally(() => {
          inFlight = false;
        });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") revalidate();
    };
    // Periodically revalidate open terminal runs so revoked excerpts clear even while focused.
    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        !inFlight &&
        (pendingRevalidate || (!busyRef.current && !submittingRef.current))
      ) {
        revalidate();
      }
    }, 5000);
    window.addEventListener("focus", revalidate);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", revalidate);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [api, activeId, activeStatus, revoked, clearDetail]);
  useEffect(() => {
    if (
      !activeId ||
      !activeStatus ||
      terminal.has(activeStatus) ||
      revoked ||
      busy
    ) {
      return;
    }
    let live = true;
    const seq = detailSeqRef.current;
    const controller = new AbortController();
    const timer = setInterval(() => {
      void api<Analysis>(
        `/agents/runs/${activeId}`,
        "GET",
        undefined,
        undefined,
        controller.signal,
      )
        .then((x) => {
          if (!live || busyRef.current || detailSeqRef.current !== seq) return;
          setSelected(x);
          setRuns((old) =>
            old.map((r) =>
              r.run.id === x.run.id
                ? {
                    ...r,
                    run: { ...r.run, status: x.run.status },
                    semantic_status: x.semantic_status,
                  }
                : r,
            ),
          );
        })
        .catch((e) => {
          if (
            !live ||
            busyRef.current ||
            detailSeqRef.current !== seq ||
            isAbortError(e)
          )
            return;
          clearDetail();
          if (e instanceof HttpError && [401, 403, 404].includes(e.status)) {
            setRevoked(true);
          }
          setError(e instanceof Error ? e.message : String(e));
        });
    }, 1500);
    return () => {
      live = false;
      clearInterval(timer);
      controller.abort();
    };
  }, [api, activeId, activeStatus, revoked, busy, clearDetail]);
  async function act(fn: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      if (!isAbortError(e)) setError((e as Error).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  const allItems = useMemo<
    Array<{
      entry: Item;
      itemKind: "finding" | "suggestion";
      status: "pending" | "accepted" | "dismissed";
    }>
  >(() => {
    if (!selected) return [];
    const findings = selected.findings.map((entry) => ({
      entry: entry as Item,
      itemKind: "finding" as const,
      status: itemReviewStatus(entry),
    }));
    const suggestions = selected.suggestions.map((entry) => ({
      entry: entry as Item,
      itemKind: "suggestion" as const,
      status: itemReviewStatus(entry),
    }));
    return [...findings, ...suggestions];
  }, [selected]);
  const filterCounts = useMemo(() => {
    const counts = {
      all: allItems.length,
      pending: 0,
      accepted: 0,
      dismissed: 0,
    };
    for (const row of allItems) counts[row.status] += 1;
    return counts;
  }, [allItems]);
  const filteredItems = useMemo(
    () =>
      queueFilter === "all"
        ? allItems
        : allItems.filter((row) => row.status === queueFilter),
    [allItems, queueFilter],
  );
  const item = useMemo(
    () => findItemBySelection(selected, selection),
    [selected, selection],
  );
  function choose(value: Item) {
    if (!selected) return;
    setSelection({
      runId: selected.run.id,
      itemKind: isSuggestion(value) ? "suggestion" : "finding",
      key: value.key,
    });
    setReason("");
    setApproved("");
    setReviewError("");
    setReviewNotice("");
  }
  function applyFilter(next: QueueFilter) {
    setQueueFilter(next);
    if (!selected) return;
    const matching =
      next === "all" ? allItems : allItems.filter((row) => row.status === next);
    const stillVisible =
      selection &&
      matching.some(
        (row) =>
          row.itemKind === selection.itemKind &&
          row.entry.key === selection.key,
      );
    if (stillVisible) {
      setFilterNotice("");
      return;
    }
    if (matching.length > 0) {
      const first = matching[0];
      setSelection({
        runId: selected.run.id,
        itemKind: first.itemKind,
        key: first.entry.key,
      });
      setReason("");
      setApproved("");
      setReviewError("");
      setReviewNotice("");
      const label = isSuggestion(first.entry)
        ? first.entry.dimension_name
        : first.entry.title;
      setFilterNotice(`Selected first visible item: ${label}.`);
    } else {
      setSelection(null);
      setReason("");
      setApproved("");
      setReviewError("");
      setReviewNotice("");
      setFilterNotice(`No items in the ${next} filter.`);
    }
  }
  const reasonProblem = validateReason(reason);
  const scoreProblem =
    item && isSuggestion(item) ? validateScore(approved) : null;
  async function review(decision: "accepted" | "rejected") {
    if (!selected || !item || submittingRef.current) return;
    const rErr = validateReason(reason);
    if (rErr) {
      setReviewError(rErr);
      return;
    }
    if (decision === "accepted") {
      if (
        !item.available ||
        (isSuggestion(item) && item.suggested_score === null)
      ) {
        setReviewError("This item cannot be accepted in its current state.");
        return;
      }
      if (isSuggestion(item)) {
        const sErr = validateScore(approved);
        if (sErr) {
          setReviewError(sErr);
          return;
        }
      }
    }
    const runId = selected.run.id;
    const itemKey = item.key;
    const itemKind = isSuggestion(item) ? "suggestion" : "finding";
    const revision = item.review_revision;
    const seq = ++detailSeqRef.current;
    submittingRef.current = true;
    setBusy(true);
    setReviewError("");
    setReviewNotice("");
    setError("");
    try {
      const trimmedScore = approved.trim();
      const result = await api<Analysis>(
        `/agents/runs/${runId}/reviews/${encodeURIComponent(itemKey)}`,
        "POST",
        {
          decision,
          reason,
          approved_score:
            decision === "accepted" &&
            itemKind === "suggestion" &&
            trimmedScore !== ""
              ? trimmedScore
              : null,
        },
        revision,
      );
      if (!mountedRef.current || detailSeqRef.current !== seq) return;
      setSelected(result);
      setSelection({ runId: result.run.id, itemKind, key: itemKey });
      setReason("");
      setApproved("");
      setReviewNotice(
        decision === "accepted"
          ? "Review recorded as accepted. Project records remain unchanged."
          : "Review recorded as rejected (dismissed). Project records remain unchanged.",
      );
      await refresh();
    } catch (e) {
      if (!mountedRef.current || detailSeqRef.current !== seq) return;
      if (e instanceof HttpError && (e.status === 412 || e.status === 428)) {
        try {
          const fresh = await api<Analysis>(`/agents/runs/${runId}`);
          if (mountedRef.current && detailSeqRef.current === seq) {
            setSelected(fresh);
            setReviewError(
              "Review changed on the server. Authoritative revision reloaded; review the updated history before submitting again.",
            );
          }
        } catch {
          if (mountedRef.current && detailSeqRef.current === seq) {
            setReviewError(
              "Review changed on the server, but the current revision could not be loaded. Your draft is preserved.",
            );
          }
        }
      } else {
        setReviewError(
          e instanceof Error ? e.message : "Could not save review decision.",
        );
      }
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }
  return (
    <div className="agent-workspace">
      <header className="panel">
        <p className="eyebrow">Evidence and intelligence · Sprint 11</p>
        <h1>Agents & recommendation center</h1>
        <p>
          Nine read-only specialists propose evidence-backed candidates.
          Acceptance records human review. Use normal project forms for any
          later change.
        </p>
        <p>
          Real-provider semantic quality: <strong>UNVERIFIED/BLOCKED</strong>.
          Confidence is separate from maturity.
        </p>
        {guidedEnabled && (
          <p>
            <strong>Limited guided review is available.</strong> The application
            computes observations and writes the review actions. An API can
            select up to two observations for one role. Results remain usable
            when an API is unavailable.
          </p>
        )}
      </header>
      {admin &&
        guidedEnabled &&
        project &&
        guidedProjects.includes(project) && (
          <details className="panel">
            <summary>Evaluate financial API selection</summary>
            <SelectionPilot
              key={project}
              project={project}
              transport={transport}
            />
          </details>
        )}
      {loading && <p role="status">Loading specialist runs…</p>}
      {error && (
        <StatePanel kind="error" title="Analysis unavailable">
          {error}
        </StatePanel>
      )}
      <Button disabled={busy} onClick={() => void act(refresh)}>
        Refresh recommendations
      </Button>
      {admin || guidedAccess ? (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            detailSeqRef.current += 1;
            detailAbortRef.current?.abort();
            detailAbortRef.current = null;
            setDetailLoading(false);
            void act(async () => {
              const result = await api<Analysis>("/agents/runs", "POST", {
                project_id: project,
                version_ids: versions,
                assessment_id: assessment || null,
                ...(hybrid
                  ? {
                      runtime_version: "v2",
                      analysis_mode: mode,
                      requested_agents:
                        mode === "guided"
                          ? [guidedRole]
                          : mode === "all_specialists"
                            ? null
                            : roles.length
                              ? roles
                              : null,
                    }
                  : {}),
              });
              setSelected(result);
              setSelection(null);
              setQueueFilter("all");
              setFilterNotice("");
              setReason("");
              setApproved("");
              setReviewError("");
              setReviewNotice("");
            });
          }}
        >
          <h2>Start a scoped analysis</h2>
          {!admin && (
            <p>
              You can run guided reviews for explicitly permitted projects. Your
              existing project role is unchanged.
            </p>
          )}
          <RecordSelect
            label="Analysis project"
            kind="projects"
            value={project}
            onChange={setProject}
            transport={transport}
            required
          />
          <Field label="Assessment (optional)">
            <select
              disabled={!admin}
              value={assessment}
              onChange={(e) => setAssessment(e.target.value)}
            >
              <option value="">No private assessment</option>
              {assessments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          {hybrid && (
            <>
              <Field label="Analysis goal">
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as typeof mode)}
                >
                  {guidedEnabled && (
                    <option value="guided">
                      Guided review · limited, one API call
                    </option>
                  )}
                  {admin && (
                    <>
                      <option value="auto">Automatic priorities</option>
                      <option value="metrics">
                        Metrics only · no model calls
                      </option>
                      <option value="domain">
                        Selected specialist interpretation
                      </option>
                      <option value="assessment">
                        Assessment rubric review
                      </option>
                      <option value="portfolio">Portfolio synthesis</option>
                      <option value="executive">Executive synthesis</option>
                      <option value="all_specialists">
                        All nine specialists · up to four calls
                      </option>
                    </>
                  )}
                </select>
              </Field>
              {mode === "guided" ? (
                <>
                  <Field label="Guided review role">
                    <select
                      value={guidedRole}
                      onChange={(e) =>
                        setGuidedRole(e.target.value as typeof guidedRole)
                      }
                    >
                      {definitions.map((d) => (
                        <option key={d.agent} value={d.agent}>
                          {d.agent}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <p>
                    Gemini: financial, schedule and resource. Puter: risk,
                    governance and agile coaching. Groq: team support, PMO and
                    executive. All nine checklists remain available. One role
                    per run keeps requests small. Only structured observations
                    are sent; document text and assessment answers are excluded
                    from this mode.
                  </p>
                </>
              ) : (
                <fieldset>
                  <legend>
                    Requested specialists (selection order sets priority)
                  </legend>
                  <p>
                    {mode === "all_specialists"
                      ? "All nine roles are requested in four bounded batches. Missing evidence, provider limits or a failed batch can leave partial coverage. Assessment answers require separate scoped analysis."
                      : "Leave empty for automatic selection. Up to three initial AI sections fit in one run; other requested interpretations remain deferred."}{" "}
                    Metrics and AI coverage are reported separately.
                  </p>
                  {definitions.map((d) => (
                    <label key={d.agent}>
                      <input
                        type="checkbox"
                        disabled={mode === "all_specialists"}
                        checked={
                          mode === "all_specialists" || roles.includes(d.agent)
                        }
                        onChange={(e) =>
                          setRoles((old) =>
                            e.target.checked
                              ? [...old, d.agent]
                              : old.filter((r) => r !== d.agent),
                          )
                        }
                      />{" "}
                      {d.agent}
                    </label>
                  ))}
                  {mode !== "all_specialists" && roles.length > 0 && (
                    <p>Priority: {roles.join(" → ")}</p>
                  )}
                </fieldset>
              )}
            </>
          )}
          <fieldset disabled={!admin}>
            <legend>Ready document evidence (up to five)</legend>
            <p>
              Shows the first 100 project sources and organization policies from
              the latest 100 permitted library entries.
            </p>
            {documents.length === 0 && (
              <p>No project sources loaded. Metrics remain available.</p>
            )}
            {documents.map((d) => {
              const v = d.versions[0];
              return v?.status === "ready" ? (
                <label key={d.id}>
                  <input
                    type="checkbox"
                    checked={versions.includes(v.id)}
                    disabled={!versions.includes(v.id) && versions.length >= 5}
                    onChange={(e) =>
                      setVersions((old) =>
                        e.target.checked
                          ? [...old, v.id]
                          : old.filter((x) => x !== v.id),
                      )
                    }
                  />{" "}
                  {d.title} · version {v.number}
                </label>
              ) : null;
            })}
          </fieldset>
          <Button
            type="submit"
            disabled={
              busy ||
              !project ||
              (!admin &&
                (!guidedProjects.includes(project) || mode !== "guided")) ||
              (hybrid &&
                ((mode === "domain" && roles.length === 0) ||
                  (mode === "assessment" && !assessment) ||
                  (mode === "assessment" &&
                    roles.length > 0 &&
                    !roles.includes("governance")) ||
                  (mode === "portfolio" &&
                    roles.length > 0 &&
                    !roles.includes("pmo")) ||
                  (mode === "executive" &&
                    roles.length > 0 &&
                    !roles.includes("executive"))))
            }
          >
            {hybrid ? "Run scoped analysis" : "Run nine specialists"}
          </Button>
          <p>
            Ordinary cloud guided reviews can wait up to 60 seconds for one API
            response within the shared run deadline. Fixture pilots retain their
            22-second limit and separate acceptance gate. Existing provider
            settings, request limits, budget, retries and cancellation apply.
            Missing providers produce explicit fallback.
          </p>
        </form>
      ) : (
        <StatePanel kind="empty" title="Read and review access">
          Starting analysis requires Admin or an explicit guided project grant.
          Independent project editors or assigned assessment reviewers can
          review permitted results.
        </StatePanel>
      )}
      {selected?.guided_review && (
        <section className="panel" aria-label="Guided review results">
          <h2>Guided review checklist</h2>
          {selected.guided_review.lineage === "synthetic_fixture" && (
            <p>
              <strong>
                Synthetic financial selection fixture. These values are not
                project evidence.
              </strong>
            </p>
          )}
          <p>
            <strong>
              {selected.guided_review.status === "api_selected"
                ? "API selection completed"
                : "Rules-only checklist"}
            </strong>
            {" · "}
            {selected.guided_review.agent}
            {" · assigned provider: "}
            {selected.guided_review.provider}
          </p>
          <p>
            Facts and actions below are produced by the application. API
            selection does not establish accuracy, compliance, a forecast or an
            approved recommendation.
          </p>
          {selected.guided_review.code && (
            <p role="status">
              API assistance unavailable ({selected.guided_review.code}). The
              checklist is still usable. Rate or daily limits require waiting;
              refreshing this page makes no API call.
            </p>
          )}
          {(selected.guided_review.cards ?? []).length === 0 && (
            <p>
              No eligible fresh observations for this role. Use its checklist to
              collect the missing evidence.
            </p>
          )}
          {(selected.guided_review.cards ?? []).map((card) => (
            <article key={card.source}>
              <h3>{card.fact}</h3>
              <p>{card.action}</p>
              <p>Source: {card.location}</p>
            </article>
          ))}
          <details>
            <summary>Review actions for all nine roles</summary>
            <ul>
              {(selected.guided_review.checklists ?? []).map((entry) => (
                <li key={entry.agent}>
                  <strong>{entry.agent}</strong> ({entry.provider}):{" "}
                  {entry.action}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
      <section className="panel">
        <h2>Analysis runs</h2>
        {!loading && runs.length === 0 && (
          <p>No permitted specialist runs on this page.</p>
        )}
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Analysis runs table"
        >
          <table>
            <caption>Latest 25 permitted runs · offset {offset}</caption>
            <thead>
              <tr>
                <th>Run</th>
                <th>Status</th>
                <th>Semantic result</th>
                <th>Open</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.run.id}>
                  <td>
                    {r.run.id.slice(0, 8)} ·{" "}
                    {new Date(r.run.created_at).toLocaleString()}
                  </td>
                  <td>{r.run.status}</td>
                  <td>{r.semantic_status}</td>
                  <td>
                    <Button
                      disabled={busy}
                      onClick={() => void openRun(r.run.id)}
                    >
                      Open run {r.run.id.slice(0, 8)}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button
          disabled={offset === 0 || busy}
          onClick={() => {
            clearDetail();
            setOffset((x) => Math.max(0, x - 25));
          }}
        >
          Previous runs
        </Button>
        <Button
          disabled={runs.length < 25 || offset >= 10000 || busy}
          onClick={() => {
            clearDetail();
            setOffset((x) => x + 25);
          }}
        >
          Next runs
        </Button>
      </section>
      {selected && (
        <section className="panel" aria-label="Agents & reviews workspace">
          <div className={styles.queueHeader}>
            <div className={styles.queueHeadingWrap}>
              <h2 className={styles.queueHeading}>Agents &amp; reviews</h2>
              <p className={styles.runMeta} role="status">
                {detailLoading ? "Loading run details… · " : ""}Run{" "}
                {selected.run.id.slice(0, 8)} · Execution: {selected.run.status}{" "}
                · Semantic result: {selected.semantic_status}
              </p>
            </div>
            <div
              className={styles.filterGroup}
              role="group"
              aria-label="Filter review queue"
            >
              {(
                [
                  ["all", "All"],
                  ["pending", "Pending"],
                  ["accepted", "Accepted"],
                  ["dismissed", "Dismissed"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={styles.filterBtn}
                  aria-pressed={queueFilter === value}
                  onClick={() => applyFilter(value)}
                >
                  {label} ({filterCounts[value]})
                </button>
              ))}
            </div>
          </div>
          {filterNotice && (
            <p role="status" className={styles.runMeta}>
              {filterNotice}
            </p>
          )}
          <div className={styles.splitPane}>
            <div className={styles.queuePane} aria-label="Review queue">
              <h3>Review queue</h3>
              {filteredItems.length === 0 ? (
                <p className={styles.emptyNotice}>
                  No items match the {queueFilter} filter for this run.
                </p>
              ) : (
                <ul className={styles.queueList}>
                  {filteredItems.map(({ entry, itemKind, status }) => {
                    const isSelected = Boolean(
                      selection &&
                      selection.runId === selected.run.id &&
                      selection.itemKind === itemKind &&
                      selection.key === entry.key,
                    );
                    const heading = isSuggestion(entry)
                      ? entry.dimension_name
                      : entry.title;
                    const kindText = isSuggestion(entry)
                      ? "maturity suggestion"
                      : `${entry.kind} · ${entry.severity}`;
                    return (
                      <li key={`${itemKind}:${entry.key}`}>
                        <button
                          type="button"
                          className={styles.queueCard}
                          aria-current={isSelected ? "true" : undefined}
                          onClick={() => choose(entry)}
                        >
                          <span className={styles.queueCardMain}>
                            <span className={styles.queueCardTitle}>
                              {heading}
                            </span>
                            <span className={styles.queueCardMeta}>
                              {kindText}
                            </span>
                          </span>
                          <span className={styles.queueBadges}>
                            <span
                              className={
                                status === "accepted"
                                  ? `${styles.statusPill} ${styles.statusAccepted}`
                                  : status === "dismissed"
                                    ? `${styles.statusPill} ${styles.statusDismissed}`
                                    : styles.statusPill
                              }
                            >
                              {statusLabel(status)}
                            </span>
                            {!entry.available && (
                              <span
                                className={`${styles.statusPill} ${styles.statusUnavailable}`}
                              >
                                Evidence unavailable
                              </span>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <section
              className={styles.detailPane}
              aria-label="Evidence and review"
            >
              <h3>Evidence and human review</h3>
              {!item ? (
                <p className={styles.emptyNotice}>
                  Select a finding or dimension suggestion from the review queue
                  or tables below to inspect supporting evidence and record a
                  human decision.
                </p>
              ) : (
                <>
                  <p>
                    <strong>
                      {isSuggestion(item) ? item.dimension_name : item.title}
                    </strong>{" "}
                    · {statusLabel(itemReviewStatus(item))}
                    {!item.available && " · Evidence unavailable"}
                  </p>
                  <p>{item.improvement}</p>
                  {isSuggestion(item) ? (
                    <>
                      <div className={styles.metricsGrid}>
                        <div className={styles.metricTile}>
                          <span className={styles.metricLabel}>
                            Original deterministic
                          </span>
                          <span className={styles.metricValue}>
                            {displayScore(item.original_score, "Unknown")}
                          </span>
                        </div>
                        <div className={styles.metricTile}>
                          <span className={styles.metricLabel}>
                            AI suggestion
                          </span>
                          <span className={styles.metricValue}>
                            {displayScore(item.suggested_score, "Unavailable")}
                          </span>
                        </div>
                        <div className={styles.metricTile}>
                          <span className={styles.metricLabel}>
                            Reviewer approved
                          </span>
                          <span className={styles.metricValue}>
                            {displayScore(
                              item.approved_score,
                              "No approved score",
                            )}
                          </span>
                        </div>
                        <div className={styles.metricTile}>
                          <span className={styles.metricLabel}>
                            Support confidence (0–1, separate from score)
                          </span>
                          <span className={styles.metricValue}>
                            {displayScore(item.confidence, "Unknown")}
                          </span>
                        </div>
                      </div>
                      {item.gaps.length > 0 && (
                        <ul>
                          {item.gaps.map((g) => (
                            <li key={g}>{g}</li>
                          ))}
                        </ul>
                      )}
                    </>
                  ) : (
                    <div className={styles.metricsGrid}>
                      <div className={styles.metricTile}>
                        <span className={styles.metricLabel}>
                          Kind / signal / severity
                        </span>
                        <span className={styles.metricValue}>
                          {item.kind} · {item.signal} · {item.severity}
                        </span>
                      </div>
                      <div className={styles.metricTile}>
                        <span className={styles.metricLabel}>
                          Support confidence (0–1, separate from score)
                        </span>
                        <span className={styles.metricValue}>
                          {displayScore(item.confidence, "Unknown")}
                        </span>
                      </div>
                      <div className={styles.metricTile}>
                        <span className={styles.metricLabel}>Basis</span>
                        <span className={styles.metricValue}>
                          {item.epistemic} · {item.semantic_status}
                        </span>
                      </div>
                    </div>
                  )}
                  {!item.available && (
                    <StatePanel kind="empty" title="Evidence unavailable">
                      Sources changed, were revoked, or are missing. Acceptance
                      is disabled.
                    </StatePanel>
                  )}
                  {item.spans.map((span, i) => {
                    const resolved = resolveSpan(selected.evidence, span);
                    if (!resolved.ok) {
                      return (
                        <p key={i} className={styles.spanUnavailable}>
                          {resolved.message}
                        </p>
                      );
                    }
                    return (
                      <details key={i} className={styles.spanCard} open>
                        <summary>
                          {resolved.source.location} · characters {span.start}–
                          {span.end}
                        </summary>
                        <p className={styles.runMeta}>
                          Version {resolved.source.version} · SHA-256{" "}
                          {resolved.source.sha256}
                        </p>
                        <blockquote>{resolved.excerpt}</blockquote>
                      </details>
                    );
                  })}
                  <h4>Immutable review history</h4>
                  {item.reviews.length === 0 && <p>No human decision yet.</p>}
                  <ol className={styles.decisionList}>
                    {[...item.reviews]
                      .sort((a, b) => a.revision - b.revision)
                      .map((r) => (
                        <li key={r.id} className={styles.decisionItem}>
                          <span>
                            {r.decision} · revision {r.revision} ·{" "}
                            {new Date(r.created_at).toLocaleString()} ·{" "}
                            {r.actor_id}
                          </span>
                          <p>{r.reason}</p>
                          {r.approved_score !== null && (
                            <p>Approved maturity score: {r.approved_score}</p>
                          )}
                        </li>
                      ))}
                  </ol>
                  {reviewError && (
                    <p role="alert" className={styles.validationText}>
                      {reviewError}
                    </p>
                  )}
                  {reviewNotice && (
                    <p role="status" className={styles.runMeta}>
                      {reviewNotice}
                    </p>
                  )}
                  {selected.can_review ? (
                    <>
                      <Field label="Review reason">
                        <textarea
                          value={reason}
                          onChange={(e) => {
                            setReason(e.target.value);
                            setReviewError("");
                          }}
                        />
                      </Field>
                      {reason.length > 0 && reasonProblem && (
                        <p role="alert" className={styles.validationText}>
                          {reasonProblem}
                        </p>
                      )}
                      {isSuggestion(item) && (
                        <>
                          <Field label="Approved maturity score override (optional, 0–100)">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={approved}
                              onChange={(e) => {
                                setApproved(e.target.value);
                                setReviewError("");
                              }}
                            />
                          </Field>
                          {scoreProblem && (
                            <p role="alert" className={styles.validationText}>
                              {scoreProblem}
                            </p>
                          )}
                        </>
                      )}
                      <div className={styles.formActions}>
                        <Button
                          disabled={
                            busy ||
                            Boolean(reasonProblem) ||
                            Boolean(scoreProblem) ||
                            !item.available ||
                            (isSuggestion(item) &&
                              item.suggested_score === null)
                          }
                          onClick={() => void review("accepted")}
                        >
                          Accept as reviewed
                        </Button>
                        <Button
                          disabled={busy || Boolean(reasonProblem)}
                          onClick={() => void review("rejected")}
                        >
                          Reject suggestion
                        </Button>
                      </div>
                    </>
                  ) : (
                    <p>
                      An independent authorized reviewer must record this
                      decision.
                    </p>
                  )}
                </>
              )}
            </section>
          </div>
        </section>
      )}
      {selected && (
        <section className="panel">
          <h2>Run details</h2>
          <p role="status">
            Execution: {selected.run.status} · Semantic result:{" "}
            {selected.semantic_status}
          </p>
          {selected.blocked_reason && (
            <p>
              <strong>{selected.blocked_reason}</strong>
            </p>
          )}
          {selected.runtime_version === "v2" && (
            <>
              <h3>Baseline and AI coverage</h3>
              <div
                className="table-scroll"
                tabIndex={0}
                role="region"
                aria-label="Capability coverage table"
              >
                <table>
                  <caption>
                    Goal: {selected.analysis_mode}. Zero required items means
                    not applicable.
                  </caption>
                  <thead>
                    <tr>
                      <th>Specialist</th>
                      <th>Baseline</th>
                      <th>AI interpretation</th>
                      <th>AI items covered / required</th>
                      <th>Deferred items</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selected.capability_details ?? []).map((d) => (
                      <tr key={d.agent}>
                        <th>{d.agent}</th>
                        <td>
                          {d.base_outcome} · {d.base_covered_ids?.length ?? 0}/
                          {d.base_required_ids?.length ?? 0}
                        </td>
                        <td>
                          {d.semantic_outcome}
                          {d.code ? ` · ${d.code}` : ""}
                        </td>
                        <td>
                          {d.semantic_required_ids?.length
                            ? `${d.semantic_covered_ids?.length ?? 0}/${d.semantic_required_ids.length}`
                            : "Not applicable"}
                        </td>
                        <td>{d.semantic_deferred_ids?.length || "None"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Hard checks validate structure, numbers and citation identity.
                AI interpretations remain provisional and require human
                judgment.
              </p>
              <details>
                <summary>Model attempts and usage</summary>
                {!selected.route_summary?.length && (
                  <p>No model calls were admitted.</p>
                )}
                <ul>
                  {(selected.route_summary ?? []).map((r, i) => (
                    <li key={i}>
                      {String(r.provider_id)} · {String(r.model_id)} ·{" "}
                      {String(r.finish_category ?? "unknown")} ·{" "}
                      {String(r.latency_ms)} ms · input{" "}
                      {String(r.input_tokens ?? "unknown")} / output{" "}
                      {String(r.output_tokens ?? "unknown")} tokens
                      {r.code ? ` · ${String(r.code)}` : ""}
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
          <p>
            Provider: {selected.run.provider} · Model:{" "}
            {selected.run.model ?? "unavailable"} · Charge USD{" "}
            {selected.run.charged_usd}
          </p>
          <p>
            Prompt {selected.prompt_version} · Rule {selected.rule_version} ·
            Framework {selected.framework_version_id ?? "not selected"} ·
            Assessment revision {selected.assessment_revision ?? "not selected"}
          </p>
          <p>
            Source snapshot SHA-256:{" "}
            <code>{selected.source_snapshot_sha256}</code>
          </p>
          <ul>
            {selected.limitations.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
          <h3>Specialist outcomes</h3>
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Specialist outcomes table"
          >
            <table>
              <caption>
                Missing semantic agents:{" "}
                {selected.missing_agents.join(", ") || "none"}
              </caption>
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Outcome</th>
                  <th>Limitation</th>
                </tr>
              </thead>
              <tbody>
                {selected.agents.map((a) => (
                  <tr key={a.agent}>
                    <th>{a.agent}</th>
                    <td>{a.status}</td>
                    <td>
                      {a.code ??
                        (a.status === "supported"
                          ? "Supported by cited sources"
                          : a.status === "fallback"
                            ? "Canonical fallback; no AI interpretation"
                            : "No supported interpretation")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary>Live processing stages</summary>
            <ol aria-label="Processing stages">
              {selected.stages.map((s) => (
                <li key={s.sequence}>
                  {s.stage} · {new Date(s.occurred_at).toLocaleTimeString()}
                </li>
              ))}
            </ol>
          </details>
          {selected.can_cancel && !terminal.has(selected.run.status) && (
            <Button
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  await api(
                    `/ai/runs/${selected.run.id}/cancel`,
                    "POST",
                    {},
                    selected.run.revision,
                  );
                  setSelected(
                    await api<Analysis>(`/agents/runs/${selected.run.id}`),
                  );
                })
              }
            >
              Cancel specialist run
            </Button>
          )}
          <h3>Recommendations and discrepancies</h3>
          {selected.findings.length === 0 && (
            <p>
              No supported candidate findings. Missing evidence is not a clean
              bill of health.
            </p>
          )}
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Recommendations table"
          >
            <table>
              <caption>
                Review candidates; accepted does not mean applied
              </caption>
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>Severity</th>
                  <th>Support confidence</th>
                  <th>Discrepancy</th>
                  <th>Review</th>
                </tr>
              </thead>
              <tbody>
                {selected.findings.map((f) => (
                  <tr key={f.key}>
                    <td>
                      {f.title} · {f.kind} · {f.signal}
                      <br />
                      {f.agents.join(", ")}
                    </td>
                    <td>{f.severity}</td>
                    <td>
                      {f.confidence === null
                        ? "Unknown"
                        : `${f.confidence} (0–1)`}
                      {f.epistemic && (
                        <p>
                          {f.epistemic} · {f.semantic_status}
                        </p>
                      )}
                    </td>
                    <td>
                      {f.discrepancy
                        ? "Conflicting evidence / reported health"
                        : "None detected"}
                      {f.conflicts.length > 0 && (
                        <p>Conflicts: {f.conflicts.join(", ")}</p>
                      )}
                    </td>
                    <td>
                      <Button onClick={() => choose(f)}>
                        Review candidate {f.key.slice(0, 6)}
                      </Button>
                      <p>
                        {f.available
                          ? (f.reviews.at(-1)?.decision ?? "Pending")
                          : "Evidence stale or revoked"}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>Suggested semantic maturity</h3>
          {!selected.assessment_id && (
            <p>No private assessment selected for this run.</p>
          )}
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Maturity comparison table"
          >
            <table>
              <caption>
                Maturity scores 0–100 · confidence 0–1 shown separately
              </caption>
              <thead>
                <tr>
                  <th>Dimension</th>
                  <th>Original deterministic</th>
                  <th>AI suggestion</th>
                  <th>Reviewer approved</th>
                  <th>Confidence</th>
                  <th>Review</th>
                </tr>
              </thead>
              <tbody>
                {selected.suggestions.map((s) => (
                  <tr key={s.key}>
                    <th>{s.dimension_name}</th>
                    <td>{s.original_score ?? "Unknown"}</td>
                    <td>{s.suggested_score ?? "Unavailable"}</td>
                    <td>{s.approved_score ?? "No approved score"}</td>
                    <td>{s.confidence ?? "Unknown"}</td>
                    <td>
                      <Button onClick={() => choose(s)}>
                        Review dimension {s.dimension_name}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="panel">
        <h2>Specialist contracts</h2>
        {definitions.map((d) => (
          <details key={d.agent}>
            <summary>{d.agent}</summary>
            <p>
              Inputs: {d.inputs.join(", ")} · Read-only tools:{" "}
              {d.tools.join(", ")}
            </p>
            <p>
              Timeout: {d.timeout_seconds}s within the shared run deadline.
              Fallback: {d.fallback}
            </p>
            <p>
              Output: {d.output_schema}. Evaluation cases:{" "}
              {d.evaluation_cases.join(", ")}
            </p>
          </details>
        ))}
      </section>
    </div>
  );
}
