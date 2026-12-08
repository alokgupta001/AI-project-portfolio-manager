"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import { usePilotApi } from "./pilot-api";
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

export function ProjectDiagnosisModal({
  project,
  amber,
  red,
  transport,
  onClose,
}: {
  project: Project | null;
  amber: number;
  red: number;
  transport: typeof fetch;
  onClose: () => void;
}) {
  const api = usePilotApi(transport);
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [briefingError, setBriefingError] = useState("");
  const [chatStatus, setChatStatus] = useState<ChatStatus | null>(null);
  const [selectedModelId, setSelectedModelId] = useState("");
  const [aiAnswer, setAiAnswer] = useState<ChatAnswer | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const attemptRef = useRef<AbortController | null>(null);

  const runAiDiagnosis = useCallback(
    async (target: Project, modelId?: string) => {
      attemptRef.current?.abort();
      const attempt = new AbortController();
      attemptRef.current = attempt;
      setAiBusy(true);
      setAiError("");
      try {
        const res = await transport("/api/v1/ai/chat", {
          method: "POST",
          signal: attempt.signal,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            project_id: target.id,
            previous_turn: null,
            model_id: modelId || null,
            question:
              "Why does this project have its current health status, what are the missing inputs or risks, and what should we fix next?",
          } satisfies S["ChatInput"]),
        });
        const data = await res.json().catch(() => null);
        if (attempt.signal.aborted) return;
        if (!res.ok) throw new Error(apiError(data, res.status));
        setAiAnswer(data as ChatAnswer);
      } catch (e) {
        if (attempt.signal.aborted) return;
        setAiError(
          e instanceof Error ? e.message : "AI diagnosis is unavailable.",
        );
      } finally {
        if (!attempt.signal.aborted && attemptRef.current === attempt) {
          setAiBusy(false);
        }
      }
    },
    [transport],
  );

  useEffect(() => {
    if (!project) {
      attemptRef.current?.abort();
      return;
    }
    let active = true;
    setBriefing(null);
    setBriefingError("");
    setChatStatus(null);
    setSelectedModelId("");
    setAiAnswer(null);
    setAiError("");
    setAiBusy(false);

    void api<Briefing>(`command/projects/${project.id}/briefing`)
      .then((res) => {
        if (active) setBriefing(res);
      })
      .catch((e: Error) => {
        if (active) setBriefingError(e.message);
      });

    void api<ChatStatus>("ai/chat/status")
      .then((status) => {
        if (!active) return;
        setChatStatus(status);
        const options = status.models ?? [];
        const defaultId = status.default_model_id || options[0]?.id || "";
        setSelectedModelId(defaultId);
        if (status.state === "ready") {
          void runAiDiagnosis(project, defaultId);
        }
      })
      .catch(() => {
        if (active) setChatStatus({ state: "unavailable", model: null });
      });

    return () => {
      active = false;
      attemptRef.current?.abort();
    };
  }, [api, project, runAiDiagnosis]);

  if (!project) return null;
  const summary = summarizeHealth(project, amber, red);
  const forecast = briefing?.forecast;

  return (
    <Modal
      open={Boolean(project)}
      onClose={onClose}
      drawer
      title={`Health, ML & AI diagnosis · ${project.name}`}
    >
      <div className="stack">
        <section className="diagnosis-section stack">
          <div className="section-heading">
            <h3>Health cause & solution</h3>
            <Badge
              tone={
                project.computed_health === "Green"
                  ? "success"
                  : project.computed_health === "Unknown"
                    ? "neutral"
                    : "warning"
              }
            >
              {project.computed_health}
            </Badge>
          </div>
          <p>
            <strong>Reason:</strong> {summary.reason}
          </p>
          <p>
            <strong>Recommended fix:</strong> {summary.solution}
          </p>
          <dl className="diagnosis-list">
            {summary.components.map((c) => (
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
                  <a className="text-action" href={c.href}>
                    {c.actionLabel}
                  </a>
                </dd>
              </div>
            ))}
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
            <Badge>Synthetic training data</Badge>
          </div>
          {briefingError ? (
            <p role="alert">{briefingError}</p>
          ) : !briefing ? (
            <Skeleton label="Loading ML milestone forecast" />
          ) : forecast?.status === "available" ? (
            <>
              <p>
                <strong>{Math.round(forecast.probability * 100)}%</strong>{" "}
                estimated chance of missing{" "}
                <strong>{forecast.milestone_name}</strong> (due{" "}
                {forecast.due_date}).
              </p>
              <p className="muted">
                Inputs: {forecast.features.days_remaining} days left ·{" "}
                {forecast.features.overdue_work} overdue work ·{" "}
                {forecast.features.blocked_work} blocked work ·{" "}
                {Math.round(forecast.features.completion_fraction * 100)}%
                completed.
              </p>
            </>
          ) : (
            <p>
              <strong>More project data needed.</strong> {forecast?.reason}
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
                disabled={aiBusy}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedModelId(nextId);
                  void runAiDiagnosis(project, nextId);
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
              onClick={() => void runAiDiagnosis(project, selectedModelId)}
            >
              {aiBusy ? "Analyzing…" : "Ask AI again"}
            </Button>
            <a className="text-action" href={`/ai?project=${project.id}`}>
              Open AI Chat
            </a>
          </div>
        </section>
      </div>
    </Modal>
  );
}
