"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import { Icon } from "./icon";
import { usePilotApi } from "./pilot-api";
import {
  describeForecastState,
  formatEvaluationSummary,
  formatForecastFeatures,
  formatGeneratedAtWithTimezone,
  SYNTHETIC_TRAINING_BADGE,
  UNMEASURED_ACCURACY_COPY,
} from "./forecast-labels";
import { Question } from "./project-question";
import { RecordSelect } from "./record-select";
import { Button, Badge, Field } from "./ui";
import styles from "./project-chat.module.css";

type S = components["schemas"];
type Exchange = { question: string; answer: S["ChatAnswer"] };
type ActiveAttempt = {
  id: number;
  question: string;
  projectId: string | null;
  modelId: string | null;
  previousTurn: string | null;
  controller: AbortController;
  draftRevisionAtSend: number;
};
type FailedAttempt = {
  question: string;
  projectId: string | null;
  modelId: string | null;
  previousTurn: string | null;
  message: string;
  draftRevisionAtSend: number;
};

const MAX_MESSAGE_LENGTH = 1500;
const CHAR_COUNT_THRESHOLD = 1200;
const MAX_TURNS = 20;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_SOURCE_KINDS = new Set<string>([
  "risks",
  "benefits",
  "metric_plans",
  "metric_policies",
  "saved_views",
  "resources",
  "calendars",
  "availability",
  "resource_teams",
  "resource_skills",
  "time_off",
  "allocations",
  "resource_access",
  "effort",
  "effort_coverage",
  "capacity_snapshots",
  "settings",
  "departments",
  "teams",
  "goals",
  "portfolios",
  "programs",
  "projects",
  "grants",
  "team_members",
  "sprints",
  "work_items",
  "milestones",
  "blockers",
  "dependencies",
  "budget_lines",
  "expenditures",
  "status_updates",
  "baselines",
  "alignments",
  "document_citation",
]);
const PROJECT_STARTERS = [
  "Explain this project's health",
  "What is the next milestone?",
  "Summarize the budget",
] as const;
const WORKSPACE_STARTERS = [
  "Which visible projects need attention?",
  "Compare upcoming milestones across visible projects",
  "Summarize budgets across visible projects",
] as const;

export function ChatWorkspace({ transport }: { transport: typeof fetch }) {
  const [project, setProject] = useState(
    () => new URLSearchParams(window.location.search).get("project") || "",
  );
  return (
    <div className={styles.workspaceOuter}>
      <div className={styles.scopeBar} aria-label="Chat scope">
        <details className={styles.projectPicker} key={project}>
          <summary>Change project</summary>
          <div className={styles.pickerBody}>
            <RecordSelect
              transport={transport}
              kind="projects"
              label="Chat project (optional)"
              emptyLabel="Workspace"
              value={project}
              onChange={(id) => {
                const url = new URL(window.location.href);
                if (id) url.searchParams.set("project", id);
                else url.searchParams.delete("project");
                window.history.replaceState(null, "", url);
                setProject(id);
              }}
            />
          </div>
        </details>
      </div>
      <ProjectChat key={project} project={project} transport={transport} />
    </div>
  );
}

function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_PATTERN.test(value));
}

function citation(source: S["ChatSource"]): string | null {
  if (
    !ALLOWED_SOURCE_KINDS.has(source.kind) ||
    !isUuid(source.project_id) ||
    !isUuid(source.id)
  ) {
    return null;
  }
  let href: string;
  if (source.kind === "document_citation") {
    if (!isUuid(source.document_id)) return null;
    href = `/documents?project=${source.project_id}&citation=${source.id}&document=${source.document_id}`;
  } else {
    const path = `/projects/${source.project_id}`;
    href =
      source.kind === "projects"
        ? path
        : path +
          "?" +
          new URLSearchParams({ kind: source.kind, record: source.id });
  }
  return href.startsWith("/") && !href.startsWith("//") ? href : null;
}

function sourceKey(source: S["ChatSource"]): string {
  return `${source.kind}|${source.project_id}|${source.id}|${source.document_id ?? ""}`;
}

function sourceKindLabel(kind: string): string {
  if (kind === "document_citation") return "Open cited passage";
  if (kind === "projects") return "Project overview";
  const words = kind.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function unavailableSourceLabel(source: S["ChatSource"]): string {
  if (source.kind === "document_citation" && !isUuid(source.document_id)) {
    return "Document source unavailable (missing document reference)";
  }
  return "Source reference unavailable or invalid";
}

function buildSourceIndex(claims: S["ChatClaim"][]) {
  const seen = new Set<string>();
  const valid: Array<{
    key: string;
    source: S["ChatSource"];
    href: string;
    label: string;
  }> = [];
  let unavailableCount = 0;
  let totalRaw = 0;
  for (const claim of claims) {
    for (const source of claim.sources) {
      totalRaw += 1;
      const key = sourceKey(source);
      if (seen.has(key)) continue;
      seen.add(key);
      const href = citation(source);
      if (!href) {
        unavailableCount += 1;
        continue;
      }
      valid.push({
        key,
        source,
        href,
        label: source.name.trim() || "Untitled source",
      });
    }
  }
  const labelCounts = new Map<string, number>();
  for (const item of valid) {
    labelCounts.set(item.label, (labelCounts.get(item.label) ?? 0) + 1);
  }
  return { valid, unavailableCount, totalRaw, labelCounts };
}

function ClaimSources({
  sources,
  guided,
}: {
  sources: S["ChatSource"][];
  guided: boolean;
}) {
  return (
    <div className="actions">
      {sources.map((source, index) => {
        const href = citation(source);
        if (!href) {
          return (
            <span
              key={`${sourceKey(source)}-${index}`}
              className={styles.sourceUnavailable}
            >
              {unavailableSourceLabel(source)}
            </span>
          );
        }
        return (
          <a
            key={`${sourceKey(source)}-${index}`}
            href={href}
            target={guided ? "_blank" : undefined}
            rel={guided ? "noopener" : undefined}
          >
            {source.name.trim() || "Untitled source"}
          </a>
        );
      })}
    </div>
  );
}

function AssistantTurn({
  question,
  answer,
  guided,
}: {
  question: string;
  answer: S["ChatAnswer"];
  guided: boolean;
}) {
  const [view, setView] = useState<"list" | "table">(() =>
    /\b(table|tabular)\b/i.test(question) ? "table" : "list",
  );
  const index = buildSourceIndex(answer.claims);
  const hasAnswerText = Boolean(answer.answer && answer.answer.trim());
  const noLinkedRecords =
    answer.claims.length === 0 && answer.forecasts.length === 0;
  const sourceSummaryLabel = `Sources · ${index.valid.length} unique ${index.valid.length === 1 ? "source" : "sources"}${index.unavailableCount > 0 ? ` (${index.unavailableCount} unavailable)` : ""}`;

  return (
    <li className={styles.turnItem}>
      <p className={styles.userBubble}>
        <strong>You</strong> {question}
      </p>
      <div className={styles.assistantTurn}>
        <div className={styles.assistantMeta}>
          <span className={styles.assistantIcon} aria-hidden="true">
            <Icon name="ai" size={16} />
          </span>
          <strong>
            Assistant · {answer.provider} ({answer.model})
          </strong>
        </div>

        {hasAnswerText && <p className="chat-answer">{answer.answer}</p>}

        {answer.claims.length > 0 && (
          <div className={styles.evidenceBlock}>
            <div className={styles.evidenceHeader}>
              <span className={styles.evidenceHeading}>
                From current records
              </span>
              <div
                className={styles.viewToggle}
                role="group"
                aria-label="Evidence view"
              >
                <button
                  type="button"
                  className={styles.viewToggleBtn}
                  aria-pressed={view === "list"}
                  onClick={() => setView("list")}
                >
                  List
                </button>
                <button
                  type="button"
                  className={styles.viewToggleBtn}
                  aria-pressed={view === "table"}
                  onClick={() => setView("table")}
                >
                  Table
                </button>
              </div>
            </div>
            {view === "table" ? (
              <div
                className="table-scroll"
                role="region"
                aria-label="Record evidence table"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Finding</th>
                      <th scope="col">Source records</th>
                    </tr>
                  </thead>
                  <tbody>
                    {answer.claims.map((claim, i) => (
                      <tr key={i}>
                        <td>{claim.text}</td>
                        <td>
                          <ClaimSources
                            sources={claim.sources}
                            guided={guided}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <ul
                className={styles.claimsList}
                aria-label="From current records"
              >
                {answer.claims.map((claim, i) => (
                  <li key={i}>
                    <p>{claim.text}</p>
                    <ClaimSources sources={claim.sources} guided={guided} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {answer.forecasts.map(({ project_id, forecast }) => {
          const state = describeForecastState(forecast);
          return (
            <div className={styles.forecastBlock} key={project_id}>
              <div className={styles.forecastHeader}>
                <a
                  href={`/projects/${project_id}/forecasts`}
                  target={guided ? "_blank" : undefined}
                  rel={guided ? "noopener" : undefined}
                >
                  ML Forecasts
                </a>
                {state.kind === "available" && (
                  <Badge>{SYNTHETIC_TRAINING_BADGE}</Badge>
                )}
              </div>
              {state.kind === "available" ? (
                <>
                  <p>
                    {state.forecast.milestone_name}, due{" "}
                    <time dateTime={state.forecast.due_date}>
                      {state.forecast.due_date}
                    </time>
                    . {state.percent} estimated chance of missing the due date
                    (estimate trained on synthetic data).{" "}
                    {UNMEASURED_ACCURACY_COPY}
                  </p>
                  <details>
                    <summary>Forecast inputs</summary>
                    <p>
                      {formatForecastFeatures(state.forecast.features)
                        .map((item) => `${item.label}: ${item.value}`)
                        .join(" · ")}{" "}
                      · Generated{" "}
                      <time dateTime={state.forecast.generated_at}>
                        {formatGeneratedAtWithTimezone(
                          state.forecast.generated_at,
                        )}
                      </time>
                      . Work counts cover the project.
                    </p>
                    <p>{formatEvaluationSummary(state.forecast)}</p>
                  </details>
                </>
              ) : (
                <p role={state.kind === "unavailable" ? "alert" : "status"}>
                  <strong>{state.title}</strong> {state.reason}
                </p>
              )}
            </div>
          );
        })}

        {noLinkedRecords && (
          <p className="muted">
            No linked records were returned for this reply.
          </p>
        )}

        {index.totalRaw > 0 && (
          <details className={styles.sourcesDisclosure}>
            <summary className={styles.sourcesSummary}>
              {sourceSummaryLabel}
            </summary>
            <ul className={styles.sourceIndex}>
              {index.valid.map((item) => {
                const ambiguous = (index.labelCounts.get(item.label) ?? 0) > 1;
                const kindText = sourceKindLabel(item.source.kind);
                return (
                  <li key={item.key}>
                    <a
                      className={styles.sourceCard}
                      href={item.href}
                      target={guided ? "_blank" : undefined}
                      rel={guided ? "noopener" : undefined}
                    >
                      <span
                        className={styles.sourceCardIcon}
                        aria-hidden="true"
                      >
                        <Icon
                          name={
                            item.source.kind === "document_citation"
                              ? "documents"
                              : "projects"
                          }
                          size={16}
                        />
                      </span>
                      <span className={styles.sourceCardText}>
                        <span className={styles.sourceCardTitle}>
                          {item.label}
                        </span>
                        <span className={styles.sourceCardMeta}>
                          {kindText}
                          {ambiguous
                            ? ` · project ${item.source.project_id.slice(0, 8)}`
                            : ""}
                        </span>
                      </span>
                      <span
                        className={styles.sourceCardArrow}
                        aria-hidden="true"
                      >
                        <Icon name="arrow" size={14} />
                      </span>
                    </a>
                  </li>
                );
              })}
              {index.unavailableCount > 0 && (
                <li className={styles.sourceUnavailableRow}>
                  {index.unavailableCount} cited{" "}
                  {index.unavailableCount === 1
                    ? "reference is"
                    : "references are"}{" "}
                  unavailable or invalid (details hidden).
                </li>
              )}
            </ul>
          </details>
        )}
      </div>
    </li>
  );
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function ProjectChat({
  project,
  projectName,
  transport,
  guided = false,
  reviewOnly = false,
  onStateChange,
}: {
  project: string;
  projectName?: string;
  transport: typeof fetch;
  guided?: boolean;
  reviewOnly?: boolean;
  onStateChange?: (state: { dirty: boolean; pending: boolean }) => void;
}) {
  const api = usePilotApi(transport);
  const [name, setName] = useState(projectName || "");
  const [provider, setProvider] = useState<S["ChatStatus"]>();
  const [selectedModelId, setSelectedModelId] = useState("");
  const [check, setCheck] = useState(0);
  const [turns, setTurns] = useState<Exchange[]>([]);
  const [draft, setDraft] = useState("");
  const [lookupPending, setLookupPending] = useState(false);
  const [pending, setPending] = useState<ActiveAttempt | null>(null);
  const [failedAttempt, setFailedAttempt] = useState<FailedAttempt | null>(
    null,
  );
  const [stopNotice, setStopNotice] = useState("");
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const activeReqRef = useRef<ActiveAttempt | null>(null);
  const draftRevisionRef = useRef(0);
  const draftRef = useRef("");
  const nearBottomRef = useRef(true);
  const forceScrollRef = useRef(false);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const projectId = project || null;
  const currentParentTurn = turns.at(-1)?.answer.turn || null;
  const currentModelId = selectedModelId || null;
  const scopeReady = !project || Boolean(name);

  function updateDraft(next: string) {
    draftRevisionRef.current += 1;
    draftRef.current = next;
    setDraft(next);
  }

  useEffect(() => {
    onStateChange?.({
      dirty: Boolean(draft.trim()),
      pending: Boolean(pending) || lookupPending,
    });
  }, [draft, pending, lookupPending, onStateChange]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
      activeReqRef.current?.controller.abort();
      activeReqRef.current = null;
      onStateChange?.({ dirty: false, pending: false });
    };
  }, [onStateChange]);

  useEffect(() => {
    let live = true;
    if (project && !projectName)
      void api<S["RecordView"]>(`delivery/projects/${project}`)
        .then((r) => {
          if (live) setName(r.data.name);
        })
        .catch(() => {
          if (live)
            setScopeError("This project is unavailable in your current scope.");
        });
    return () => {
      live = false;
    };
  }, [api, project, projectName]);

  useEffect(() => {
    let live = true;
    setProvider(undefined);
    const statusPath = project
      ? `ai/chat/status?project_id=${encodeURIComponent(project)}`
      : "ai/chat/status";
    void api<S["ChatStatus"]>(statusPath)
      .then((status) => {
        if (!live) return;
        setProvider(status);
        const options = status.models ?? [];
        setSelectedModelId((current) =>
          options.some((m) => m.id === current)
            ? current
            : status.default_model_id || options[0]?.id || "",
        );
      })
      .catch(() => {
        if (live) setProvider({ state: "unavailable", model: null });
      });
    return () => {
      live = false;
    };
  }, [api, check, project]);

  // Invalidate any stored retry if scope, model, or parent turn changed.
  useEffect(() => {
    setFailedAttempt((prev) => {
      if (!prev) return null;
      if (
        prev.projectId !== projectId ||
        prev.modelId !== currentModelId ||
        prev.previousTurn !== currentParentTurn
      ) {
        return null;
      }
      return prev;
    });
  }, [projectId, currentModelId, currentParentTurn]);

  // Grow textarea from ~2 lines up to ~6 lines, then scroll internally.
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    const next = Math.min(Math.max(el.scrollHeight, 56), 160);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > 160 ? "auto" : "hidden";
  }, [draft]);

  // Follow bottom only on intentional send or when already near the bottom.
  useEffect(() => {
    const el = transcriptRef.current;
    if (!el) return;
    if (turns.length === 0 && !pending && !failedAttempt) {
      setHasNewBelow(false);
      return;
    }
    if (forceScrollRef.current || nearBottomRef.current) {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: prefersReducedMotion() ? "auto" : "smooth",
      });
      forceScrollRef.current = false;
      nearBottomRef.current = true;
      setHasNewBelow(false);
    } else if (turns.length > 0 || failedAttempt) {
      setHasNewBelow(true);
    }
  }, [turns.length, pending, failedAttempt]);

  function handleScroll() {
    const el = transcriptRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distance <= 80;
    nearBottomRef.current = near;
    if (near) setHasNewBelow(false);
  }

  function jumpToLatest() {
    const el = transcriptRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
    nearBottomRef.current = true;
    setHasNewBelow(false);
  }

  function reset() {
    requestSeqRef.current += 1;
    activeReqRef.current?.controller.abort();
    activeReqRef.current = null;
    setTurns([]);
    setPending(null);
    setFailedAttempt(null);
    setStopNotice("");
    setHasNewBelow(false);
    nearBottomRef.current = true;
    forceScrollRef.current = false;
    updateDraft("");
    input.current?.focus();
  }

  function stopWaiting() {
    const current = activeReqRef.current;
    if (!current) return;
    requestSeqRef.current += 1;
    current.controller.abort();
    activeReqRef.current = null;
    setPending(null);
    setStopNotice(
      "Stopped waiting locally. The server may still finish this request.",
    );
    if (draftRevisionRef.current === current.draftRevisionAtSend) {
      updateDraft(current.question);
    }
    input.current?.focus();
  }

  function applyStarter(text: string) {
    if (!draftRef.current.trim()) {
      updateDraft(text);
    }
    input.current?.focus();
  }

  async function executeSend(params: {
    question: string;
    targetProjectId: string | null;
    targetModelId: string | null;
    targetParentTurn: string | null;
    draftRevisionAtSend: number;
  }) {
    if (reviewOnly) return;
    const trimmed = params.question.trim();
    if (
      !trimmed ||
      trimmed.length > MAX_MESSAGE_LENGTH ||
      activeReqRef.current ||
      scopeError ||
      !scopeReady ||
      provider?.state !== "ready" ||
      params.targetProjectId !== projectId ||
      params.targetModelId !== currentModelId ||
      params.targetParentTurn !== currentParentTurn
    ) {
      return;
    }
    const id = ++requestSeqRef.current;
    const controller = new AbortController();
    const attempt: ActiveAttempt = {
      id,
      question: trimmed,
      projectId: params.targetProjectId,
      modelId: params.targetModelId,
      previousTurn: params.targetParentTurn,
      controller,
      draftRevisionAtSend: params.draftRevisionAtSend,
    };
    activeReqRef.current = attempt;
    forceScrollRef.current = true;
    setPending(attempt);
    setFailedAttempt(null);
    setStopNotice("");
    try {
      const response = await transport("/api/v1/ai/chat", {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          project_id: params.targetProjectId,
          previous_turn: params.targetParentTurn,
          model_id: params.targetModelId,
          question: trimmed,
        } satisfies S["ChatInput"]),
      });
      const data = await response.json().catch(() => null);
      if (
        !mountedRef.current ||
        requestSeqRef.current !== id ||
        controller.signal.aborted
      ) {
        return;
      }
      if (response.status === 503 && !params.targetModelId) {
        setProvider({ state: "unavailable", model: null });
      }
      if (!response.ok) {
        throw new Error(apiError(data, response.status));
      }
      setTurns((current) =>
        [...current, { question: trimmed, answer: data }].slice(-MAX_TURNS),
      );
      if (draftRevisionRef.current === params.draftRevisionAtSend) {
        updateDraft("");
      }
    } catch (cause) {
      if (
        !mountedRef.current ||
        requestSeqRef.current !== id ||
        controller.signal.aborted
      ) {
        return;
      }
      setFailedAttempt({
        question: trimmed,
        projectId: params.targetProjectId,
        modelId: params.targetModelId,
        previousTurn: params.targetParentTurn,
        message:
          cause instanceof Error ? cause.message : "AI request unavailable.",
        draftRevisionAtSend: params.draftRevisionAtSend,
      });
    } finally {
      if (mountedRef.current && requestSeqRef.current === id) {
        activeReqRef.current = null;
        setPending(null);
      }
    }
  }

  function submitFromComposer() {
    void executeSend({
      question: draftRef.current,
      targetProjectId: projectId,
      targetModelId: currentModelId,
      targetParentTurn: currentParentTurn,
      draftRevisionAtSend: draftRevisionRef.current,
    });
  }

  function retryFailed() {
    if (!failedAttempt) return;
    void executeSend({
      question: failedAttempt.question,
      targetProjectId: failedAttempt.projectId,
      targetModelId: failedAttempt.modelId,
      targetParentTurn: failedAttempt.previousTurn,
      draftRevisionAtSend: failedAttempt.draftRevisionAtSend,
    });
  }

  const selectedModel = (provider?.models ?? []).find(
    (m) => m.id === selectedModelId,
  );
  const scopeLabel = !project
    ? "Workspace"
    : scopeError
      ? "Unavailable project"
      : name || "Loading project…";
  const starters = project ? PROJECT_STARTERS : WORKSPACE_STARTERS;
  const canSend = Boolean(
    draft.trim() &&
    draft.trim().length <= MAX_MESSAGE_LENGTH &&
    !pending &&
    !scopeError &&
    scopeReady &&
    provider?.state === "ready",
  );
  const canRetry = Boolean(
    failedAttempt &&
    !pending &&
    !scopeError &&
    scopeReady &&
    provider?.state === "ready" &&
    failedAttempt.projectId === projectId &&
    failedAttempt.modelId === currentModelId &&
    failedAttempt.previousTurn === currentParentTurn,
  );

  return (
    <section
      className={
        guided
          ? `panel project-chat ${styles.guidedShell}`
          : `project-chat ${styles.workspace}`
      }
      aria-labelledby="project-chat-title"
    >
      <div className={styles.header}>
        <div className={styles.headerLead}>
          <h2 id="project-chat-title" className={styles.title} tabIndex={-1}>
            AI Chat
          </h2>
          <span className={styles.scopeBadge}>
            Scope <strong>{scopeLabel}</strong>
          </span>
        </div>
        <div className={styles.headerActions}>
          {!guided && (
            <a className={styles.opsLink} href="#ai-operations-heading">
              Operations &amp; evidence
            </a>
          )}
          {!reviewOnly && (
            <Button variant="secondary" onClick={reset}>
              New chat
            </Button>
          )}
        </div>
      </div>

      <div
        ref={transcriptRef}
        onScroll={handleScroll}
        className={guided ? styles.readingColumn : styles.transcript}
        role="region"
        aria-label="Chat transcript"
        tabIndex={0}
      >
        <div className={styles.readingColumn}>
          {scopeError && <p role="alert">{scopeError}</p>}
          {guided && !reviewOnly && (
            <p className="muted">
              Evidence links open in a new tab. Return here to continue the
              presentation.
            </p>
          )}
          {reviewOnly && turns.length === 0 && !pending && (
            <div className={styles.emptyState}>
              <div className={styles.welcomeIcon} aria-hidden="true">
                <Icon name="ai" size={26} />
              </div>
              <p className={styles.welcomeHeading}>
                AI submissions are suppressed in Review only mode
              </p>
              <p className={styles.welcomeHint}>
                Review only is a local UI mode; your account permissions are
                unchanged. Message submission and offline records lookup POST
                requests are suppressed inside this presentation. Use the
                deterministic project evidence briefing below, or{" "}
                <a
                  style={{
                    textDecoration: "underline",
                    textUnderlineOffset: "2px",
                  }}
                  href={project ? `/ai?project=${project}` : "/ai"}
                >
                  open AI Chat
                </a>{" "}
                under your usual permissions.
              </p>
            </div>
          )}
          {!reviewOnly && turns.length === 0 && !pending && !failedAttempt && (
            <div className={styles.emptyState}>
              <div className={styles.welcomeIcon} aria-hidden="true">
                <Icon name="ai" size={26} />
              </div>
              <p className={styles.welcomeHeading}>
                What would you like to review?
              </p>
              <p className={styles.welcomeHint}>
                {project
                  ? scopeError
                    ? "Choose an authorized project or switch to Workspace scope."
                    : `Ask about ${name || "this selected project"}, grounded in records you can access.`
                  : "Ask across permitted projects in this workspace."}
              </p>
              {!scopeError && (
                <div className={styles.starters} aria-label="Starter questions">
                  {starters.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className={styles.starterButton}
                      onClick={() => applyStarter(prompt)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {(turns.length > 0 || pending || failedAttempt) && (
            <ol className={styles.turnList} aria-label="Conversation">
              {turns.map(({ question, answer }) => (
                <AssistantTurn
                  key={answer.turn}
                  question={question}
                  answer={answer}
                  guided={guided}
                />
              ))}
              {pending && (
                <li className={styles.turnItem}>
                  <p className={styles.userBubble}>
                    <strong>You</strong> {pending.question}
                  </p>
                  <div className={styles.pendingRow}>
                    <p role="status" className="muted">
                      Waiting for AI reply…
                    </p>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={stopWaiting}
                    >
                      Stop waiting
                    </Button>
                  </div>
                </li>
              )}
              {failedAttempt && (
                <li className={styles.turnItem}>
                  <p className={styles.userBubble}>
                    <strong>You</strong> {failedAttempt.question}
                  </p>
                  <div className={styles.failedBox}>
                    <p role="alert">{failedAttempt.message}</p>
                    <div className="actions">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={!canRetry}
                        onClick={retryFailed}
                      >
                        Retry message
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setFailedAttempt(null)}
                      >
                        Dismiss
                      </Button>
                    </div>
                  </div>
                </li>
              )}
            </ol>
          )}
        </div>
      </div>

      <div className={styles.composerWrap}>
        {reviewOnly ? (
          <div className={styles.providerMeta}>
            <span role="status">
              Review only is active. Message submission and offline records
              lookup POST requests are suppressed inside this presentation.{" "}
              <a
                style={{
                  textDecoration: "underline",
                  textUnderlineOffset: "2px",
                }}
                href={project ? `/ai?project=${project}` : "/ai"}
              >
                Open AI Chat
              </a>{" "}
              uses your usual permissions.
            </span>
          </div>
        ) : (
          <>
            {hasNewBelow && (
              <div className={styles.jumpBar}>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={jumpToLatest}
                >
                  Jump to latest
                </Button>
              </div>
            )}
            {stopNotice && (
              <p role="status" className="muted">
                {stopNotice}
              </p>
            )}
            <form
              className={styles.composerCard}
              onSubmit={(event) => {
                event.preventDefault();
                submitFromComposer();
              }}
            >
              <Field label="Message">
                <textarea
                  ref={input}
                  rows={2}
                  maxLength={MAX_MESSAGE_LENGTH}
                  value={draft}
                  onChange={(event) => updateDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.nativeEvent.isComposing ||
                      event.keyCode === 229 ||
                      event.repeat ||
                      event.altKey ||
                      event.shiftKey
                    ) {
                      return;
                    }
                    if (
                      (event.ctrlKey || event.metaKey) &&
                      event.key === "Enter"
                    ) {
                      event.preventDefault();
                      submitFromComposer();
                    }
                  }}
                  placeholder={
                    project
                      ? "Ask about the forecast, owners, or next steps"
                      : "Ask anything, or compare projects you can see"
                  }
                  required
                />
              </Field>
              <div className={styles.composerFooter}>
                <div className={styles.composerControls}>
                  {(provider?.models?.length ?? 0) > 0 && (
                    <Field label="AI model">
                      <select
                        value={selectedModelId}
                        disabled={!!pending}
                        onChange={(e) => setSelectedModelId(e.target.value)}
                      >
                        {(provider?.models ?? []).map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  {selectedModel && (
                    <span className={styles.modeBadge}>
                      {selectedModel.mode === "local" ? "Local" : "Cloud"}
                    </span>
                  )}
                </div>
                <div className={styles.composerActions}>
                  {draft.length >= CHAR_COUNT_THRESHOLD && (
                    <span className={styles.charCount}>
                      {draft.length} / {MAX_MESSAGE_LENGTH}
                    </span>
                  )}
                  <button
                    type="submit"
                    className={styles.sendCircle}
                    title="Send message"
                    disabled={!canSend}
                  >
                    <span className={styles.srOnly}>Send message</span>
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <path d="M12 19V5" />
                      <path d="m6 11 6-6 6 6" />
                    </svg>
                  </button>
                </div>
              </div>
            </form>
            <p className={styles.shortcutHint}>
              Ctrl + Enter or Cmd + Enter to send · Enter for new line
            </p>
            <div className={styles.providerMeta}>
              <span role="status">
                {provider?.state === "ready"
                  ? `Active model · ${selectedModel?.label || provider.model}`
                  : provider?.state === "disabled"
                    ? "AI Chat is disabled in this deployment."
                    : provider?.state === "unavailable"
                      ? "AI models are unavailable."
                      : "Checking available AI models…"}
              </span>
              {provider && provider.state !== "ready" && (
                <Button
                  variant="secondary"
                  onClick={() => setCheck((n) => n + 1)}
                >
                  Check provider again
                </Button>
              )}
            </div>
            {project && !scopeError && (
              <details className={styles.offlineDetails}>
                <summary>Offline records lookup</summary>
                <Question
                  project={project}
                  transport={transport}
                  comparison
                  guided={guided}
                  onPendingChange={setLookupPending}
                />
              </details>
            )}
          </>
        )}
      </div>
    </section>
  );
}
