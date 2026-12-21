"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import { usePilotApi } from "./pilot-api";
import {
  describeForecastState,
  formatEvaluationSummary,
  formatForecastFeatures,
  formatGeneratedAtWithTimezone,
  SYNTHETIC_TRAINING_BADGE,
  UNMEASURED_ACCURACY_COPY,
} from "./forecast-labels";
import { Badge, Button, Field, Modal, Skeleton } from "./ui";

type S = components["schemas"];
type Project = S["ProjectMetrics"];
type Metric = S["Metric"];
type Briefing = S["ProjectBriefing"];
type ChatAnswer = S["ChatAnswer"];
type ChatStatus = S["ChatStatus"];

export type ComponentBreakdown = {
  key: "schedule_risk" | "financial_risk" | "capacity_risk";
  label: string;
  weight: number;
  value: number | null;
  explanation: string;
  href: string;
  actionLabel: string;
};

export type HealthSummary = {
  reason: string;
  solution: string;
  components: ComponentBreakdown[];
  overdueCritical: number;
  overallRisk: number | null;
};

function findMetric(project: Project, key: string): Metric | undefined {
  return project.metrics.find((m) => m.key === key);
}

function numValue(metric: Metric | undefined): number | null {
  return metric?.value == null ? null : Number(metric.value);
}

export function summarizeHealth(
  project: Project,
  amber: number,
  red: number,
): HealthSummary {
  const schedule = findMetric(project, "schedule_risk");
  const financial = findMetric(project, "financial_risk");
  const capacity = findMetric(project, "capacity_risk");
  const critical = findMetric(project, "critical");
  const risk = findMetric(project, "risk");
  const health = findMetric(project, "health");

  const overdueCritical = Number(critical?.value ?? 0) || 0;
  const overallRisk = numValue(risk);
  const scheduleVal = numValue(schedule);
  const financialVal = numValue(financial);
  const capacityVal = numValue(capacity);

  const components: ComponentBreakdown[] = [
    {
      key: "schedule_risk",
      label: "Schedule",
      weight: 40,
      value: scheduleVal,
      explanation:
        schedule?.explanation ||
        "Set start/target/forecast dates, capture a baseline, and link a working calendar in Metric plans.",
      href: `/projects/${project.id}?kind=metric_plans`,
      actionLabel: "Open Metric plans",
    },
    {
      key: "financial_risk",
      label: "Financial",
      weight: 35,
      value: financialVal,
      explanation:
        financial?.explanation ||
        "Add an approved budget above zero and enter forecast cost in Metric plans.",
      href: `/projects/${project.id}?kind=budget_lines`,
      actionLabel: "Open Budget lines",
    },
    {
      key: "capacity_risk",
      label: "Capacity",
      weight: 25,
      value: capacityVal,
      explanation:
        capacity?.explanation ||
        "Add a project allocation covering the next 28 days in Resources.",
      href: "/resources",
      actionLabel: "Open Resource planning",
    },
  ];

  const hasComponentDetails = Boolean(schedule || financial || capacity);
  const missing = components.filter((c) => c.value === null);

  if (project.computed_health === "Unknown") {
    if (!hasComponentDetails) {
      return {
        reason:
          health?.explanation ||
          "Required schedule, financial, or capacity evidence is unavailable.",
        solution:
          "Open the project and complete baselines, approved budgets, Metric plans, and 28-day resource allocations.",
        components,
        overdueCritical,
        overallRisk,
      };
    }
    const missingNames = missing.map((m) => m.label).join(", ");
    const solutionParts = missing.map((m) => m.explanation);
    return {
      reason: `Missing ${missingNames} evidence (${missing.length} of 3 required health inputs).`,
      solution: solutionParts.join(" "),
      components,
      overdueCritical,
      overallRisk,
    };
  }

  const elevated = components
    .filter((c) => c.value !== null && c.value > 0)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

  const reasonParts: string[] = [];
  if (elevated.length > 0) {
    reasonParts.push(
      elevated
        .map((c) => `${c.label} risk ${c.value!.toFixed(1)} pts`)
        .join(", "),
    );
  } else if (overallRisk !== null) {
    reasonParts.push(
      `Weighted risk ${overallRisk.toFixed(1)} pts (Amber ${amber}, Red ${red})`,
    );
  } else if (health?.explanation) {
    reasonParts.push(health.explanation);
  }
  if (overdueCritical > 0) {
    reasonParts.push(
      `${overdueCritical} overdue critical ${overdueCritical === 1 ? "milestone" : "milestones"}`,
    );
  }
  if (project.discrepancy) {
    reasonParts.push(
      `Reported ${project.reported_health} differs from computed ${project.computed_health}`,
    );
  }

  const fixes: string[] = [];
  if (scheduleVal !== null && scheduleVal >= amber) {
    fixes.push(
      "Review schedule delay against baseline and update target/forecast dates.",
    );
  }
  if (financialVal !== null && financialVal >= amber) {
    fixes.push(
      "Review forecast cost against approved budget lines in Metric plans.",
    );
  }
  if (capacityVal !== null && capacityVal >= amber) {
    fixes.push(
      "Rebalance over-allocated team hours over the next 28 days in Resources.",
    );
  }
  if (overdueCritical > 0) {
    fixes.push(
      "Review or close overdue critical milestones on the Milestones tab.",
    );
  }
  if (project.discrepancy) {
    fixes.push(
      "Update reported health or reconcile the discrepancy in Command center.",
    );
  }
  if (fixes.length === 0) {
    fixes.push(
      project.computed_health === "Green"
        ? "All 3 evidence inputs are within Green threshold; keep baselines, budgets, and allocations current."
        : "Inspect project metrics and open risks in the project overview.",
    );
  }

  return {
    reason: reasonParts.join(" · "),
    solution: fixes.join(" "),
    components,
    overdueCritical,
    overallRisk,
  };
}

function citationHref(source: S["ChatSource"]) {
  if (source.kind === "document_citation") {
    return `/documents?project=${source.project_id}&citation=${source.id}&document=${source.document_id}`;
  }
  const base = `/projects/${source.project_id}`;
  return source.kind === "projects"
    ? base
    : `${base}?${new URLSearchParams({ kind: source.kind, record: source.id })}`;
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException || error instanceof Error) &&
    error.name === "AbortError"
  );
}

export function ProjectDiagnosisModal({
  project,
  organizationId = null,
  amber,
  red,
  transport,
  onClose,
}: {
  project: Project | null;
  organizationId?: string | null;
  amber: number;
  red: number;
  transport: typeof fetch;
  onClose: () => void;
}) {
  return (
    <Modal
      open={Boolean(project)}
      onClose={onClose}
      drawer
      title={
        project ? `Health, ML & AI diagnosis · ${project.name}` : "Diagnosis"
      }
    >
      {project && (
        <ProjectDiagnosisBody
          key={`${organizationId ?? ""}:${project.id}`}
          project={project}
          organizationId={organizationId}
          amber={amber}
          red={red}
          transport={transport}
        />
      )}
    </Modal>
  );
}

function ProjectDiagnosisBody({
  project,
  organizationId,
  amber,
  red,
  transport,
}: {
  project: Project;
  organizationId: string | null;
  amber: number;
  red: number;
  transport: typeof fetch;
}) {
  const api = usePilotApi(transport);
  const scopeKey = `${organizationId ?? ""}:${project.id}`;
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [briefingError, setBriefingError] = useState("");
  const [chatStatus, setChatStatus] = useState<ChatStatus | null>(null);
  const [selectedModelId, setSelectedModelId] = useState("");
  const [aiAnswer, setAiAnswer] = useState<ChatAnswer | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const requestGenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const activeRef = useRef(false);
  const activeScopeRef = useRef(scopeKey);
  const activeModelRef = useRef("");

  const invalidateAi = useCallback(() => {
    requestGenRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const runAiDiagnosis = useCallback(
    async (targetId: string, modelId?: string) => {
      const normalizedModelId = modelId || "";
      invalidateAi();
      const generation = requestGenRef.current;
      const controller = new AbortController();
      abortRef.current = controller;
      activeModelRef.current = normalizedModelId;
      const isCurrent = () =>
        activeRef.current &&
        requestGenRef.current === generation &&
        activeScopeRef.current === scopeKey &&
        activeModelRef.current === normalizedModelId &&
        !controller.signal.aborted;

      setAiAnswer(null);
      setAiError("");
      setAiBusy(true);
      try {
        const res = await transport("/api/v1/ai/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            project_id: targetId,
            previous_turn: null,
            model_id: modelId || null,
            question:
              "Why does this project have its current health status, what are the missing inputs or risks, and what should we fix next?",
          } satisfies S["ChatInput"]),
        });
        if (!isCurrent()) return;
        const data = await res.json().catch(() => null);
        if (!isCurrent()) return;
        if (!res.ok) throw new Error(apiError(data, res.status));
        if (!data) throw new Error("AI diagnosis response could not be read.");
        setAiAnswer(data as ChatAnswer);
      } catch (e) {
        if (!isCurrent() || isAbortError(e)) return;
        setAiError(
          e instanceof Error ? e.message : "AI diagnosis is unavailable.",
        );
      } finally {
        if (isCurrent()) setAiBusy(false);
      }
    },
    [invalidateAi, scopeKey, transport],
  );

  useEffect(() => {
    let active = true;
    activeRef.current = true;
    activeScopeRef.current = scopeKey;
    invalidateAi();
    setBriefing(null);
    setBriefingError("");
    setChatStatus(null);
    setSelectedModelId("");
    setAiAnswer(null);
    setAiError("");
    setAiBusy(false);

    const isScopeActive = () =>
      active && activeRef.current && activeScopeRef.current === scopeKey;

    void api<Briefing>(`command/projects/${project.id}/briefing`)
      .then((res) => {
        if (isScopeActive()) setBriefing(res);
      })
      .catch((e: Error) => {
        if (isScopeActive()) setBriefingError(e.message);
      });

    void api<ChatStatus>(
      `ai/chat/status?project_id=${encodeURIComponent(project.id)}`,
    )
      .then((status) => {
        if (!isScopeActive()) return;
        setChatStatus(status);
        const options = status.models ?? [];
        const defaultId = status.default_model_id || options[0]?.id || "";
        setSelectedModelId(defaultId);
        if (status.state === "ready") {
          void runAiDiagnosis(project.id, defaultId);
        }
      })
      .catch(() => {
        if (isScopeActive()) {
          setChatStatus({ state: "unavailable", model: null });
        }
      });

    return () => {
      active = false;
      activeRef.current = false;
      invalidateAi();
    };
  }, [api, invalidateAi, project.id, runAiDiagnosis, scopeKey]);

  const metricSource = briefing?.project ?? project;
  const parsedAmber = briefing ? Number(briefing.amber) : NaN;
  const parsedRed = briefing ? Number(briefing.red) : NaN;
  const effectiveAmber = Number.isFinite(parsedAmber) ? parsedAmber : amber;
  const effectiveRed = Number.isFinite(parsedRed) ? parsedRed : red;
  const summary = summarizeHealth(metricSource, effectiveAmber, effectiveRed);
  const forecast = briefing?.forecast;
  const forecastState = briefing ? describeForecastState(forecast) : null;

  return (
    <div className="stack">
      <section className="diagnosis-section stack">
        <div className="section-heading">
          <h3>Health cause & solution</h3>
          <Badge
            tone={
              metricSource.computed_health === "Green"
                ? "success"
                : metricSource.computed_health === "Unknown"
                  ? "neutral"
                  : "warning"
            }
          >
            {metricSource.computed_health}
          </Badge>
        </div>
        <p className="muted">
          Reported: <strong>{metricSource.reported_health}</strong> · Computed:{" "}
          <strong>{metricSource.computed_health}</strong>
          {metricSource.discrepancy ? " · Discrepancy" : ""}
          {summary.overdueCritical > 0
            ? ` · ${summary.overdueCritical} overdue critical ${summary.overdueCritical === 1 ? "milestone" : "milestones"}`
            : ""}
        </p>
        <p className="muted">
          Evidence computed:{" "}
          {briefing?.computed_at
            ? new Date(briefing.computed_at).toLocaleString()
            : briefingError
              ? "Unavailable"
              : "Loading…"}
        </p>
        <p>
          <strong>Reason:</strong> {summary.reason}
        </p>
        <p>
          <strong>Recommended fix:</strong> {summary.solution}
        </p>
        <dl className="diagnosis-list">
          {summary.components.map((c) => {
            const updatedAt = findMetric(
              metricSource,
              c.key,
            )?.source_updated_at;
            return (
              <div key={c.key} className="diagnosis-item">
                <dt>
                  {c.label} ({c.weight}%) —{" "}
                  <strong>
                    {c.value === null
                      ? "Missing"
                      : `${c.value.toFixed(1)} risk pts`}
                  </strong>
                </dt>
                <dd>{c.explanation}</dd>
                <dd>
                  Source updated:{" "}
                  {updatedAt
                    ? new Date(updatedAt).toLocaleString()
                    : "Unavailable"}
                </dd>
                <dd>
                  <a className="text-action" href={c.href}>
                    {c.actionLabel}
                  </a>
                </dd>
              </div>
            );
          })}
        </dl>
        <div className="actions">
          <a className="button primary" href={`/projects/${project.id}`}>
            Open project
          </a>
          {summary.overdueCritical > 0 && (
            <a
              className="button secondary"
              href={`/projects/${project.id}?kind=milestones`}
            >
              Open milestones
            </a>
          )}
        </div>
      </section>

      <section className="diagnosis-section stack">
        <div className="section-heading">
          <h3>ML milestone forecast</h3>
          {forecastState?.kind === "available" && (
            <Badge>{SYNTHETIC_TRAINING_BADGE}</Badge>
          )}
        </div>
        {briefingError ? (
          <p role="alert">{briefingError}</p>
        ) : !forecastState ? (
          <Skeleton label="Loading ML milestone forecast" />
        ) : forecastState.kind === "available" ? (
          <>
            <p>
              <strong>{forecastState.percent}</strong> estimated chance of
              missing <strong>{forecastState.forecast.milestone_name}</strong>{" "}
              (due{" "}
              <time dateTime={forecastState.forecast.due_date}>
                {forecastState.forecast.due_date}
              </time>
              ). {UNMEASURED_ACCURACY_COPY}
            </p>
            <p className="muted">
              Generated{" "}
              <time dateTime={forecastState.forecast.generated_at}>
                {formatGeneratedAtWithTimezone(
                  forecastState.forecast.generated_at,
                )}
              </time>
            </p>
            <p className="muted">
              Inputs:{" "}
              {formatForecastFeatures(forecastState.forecast.features)
                .map((item) => `${item.label}: ${item.value}`)
                .join(" · ")}
            </p>
            <details>
              <summary>Model evaluation</summary>
              <p>{formatEvaluationSummary(forecastState.forecast)}</p>
            </details>
          </>
        ) : (
          <p role={forecastState.kind === "unavailable" ? "alert" : "status"}>
            <strong>{forecastState.title}</strong> {forecastState.reason}
          </p>
        )}
        <a className="text-action" href={`/projects/${project.id}/forecasts`}>
          Open ML Forecasts
        </a>
      </section>

      <section className="diagnosis-section stack">
        <div className="section-heading">
          <h3>AI diagnosis</h3>
          <Badge tone={chatStatus?.state === "ready" ? "success" : "neutral"}>
            {aiAnswer
              ? `${aiAnswer.provider} · ${aiAnswer.model}`
              : chatStatus?.state === "ready"
                ? (chatStatus.models ?? []).find(
                    (m) => m.id === selectedModelId,
                  )?.label || `Model · ${chatStatus.model}`
                : chatStatus?.state === "disabled"
                  ? "Disabled"
                  : chatStatus?.state === "unavailable"
                    ? "Unavailable"
                    : "Checking…"}
          </Badge>
        </div>
        {(chatStatus?.models?.length ?? 0) > 0 && (
          <Field label="AI model">
            <select
              value={selectedModelId}
              disabled={chatStatus?.state !== "ready"}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedModelId(nextId);
                if (chatStatus?.state === "ready") {
                  void runAiDiagnosis(project.id, nextId);
                }
              }}
            >
              {(chatStatus?.models ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        {aiBusy && <Skeleton label="Analyzing project evidence with AI" />}
        {aiError && <p role="alert">{aiError}</p>}
        {aiAnswer ? (
          <>
            <p>{aiAnswer.answer}</p>
            {aiAnswer.claims.length > 0 && (
              <ul className="diagnosis-claims">
                {aiAnswer.claims.map((claim, idx) => (
                  <li key={idx}>
                    <span>{claim.text}</span>
                    {claim.sources.length > 0 && (
                      <div className="actions">
                        {claim.sources.map((src) => (
                          <a key={src.id} href={citationHref(src)}>
                            {src.name}
                          </a>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          !aiBusy && (
            <p className="muted">
              {chatStatus?.state === "disabled"
                ? "AI Chat is disabled in this deployment; deterministic evidence breakdown above remains active."
                : chatStatus?.state === "unavailable"
                  ? "AI models are currently unavailable; deterministic cause and ML forecast above remain active."
                  : "Run a grounded AI check against this project's records."}
            </p>
          )
        )}
        <div className="actions">
          <Button
            variant="secondary"
            disabled={aiBusy || chatStatus?.state !== "ready"}
            onClick={() => void runAiDiagnosis(project.id, selectedModelId)}
          >
            {aiBusy ? "Analyzing…" : "Ask AI again"}
          </Button>
          <a className="text-action" href={`/ai?project=${project.id}`}>
            Open AI Chat
          </a>
        </div>
      </section>
    </div>
  );
}
