"use client";

import { useEffect, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { usePilotApi } from "./pilot-api";
import {
  describeForecastState,
  formatEvaluationSummary,
  formatForecastFeatures,
  formatGeneratedAtWithTimezone,
  SYNTHETIC_TRAINING_BADGE,
  UNMEASURED_ACCURACY_COPY,
} from "./forecast-labels";
import { Badge, Button, Skeleton, StatePanel } from "./ui";
import styles from "./project-briefing.module.css";

type Briefing = components["schemas"]["ProjectBriefing"];
const factors = [
  { key: "schedule_risk", weight: 40 },
  { key: "financial_risk", weight: 35 },
  { key: "capacity_risk", weight: 25 },
];

export function ProjectBriefing({
  project,
  transport,
  revision = 0,
  section,
  guided = false,
  prefetched,
}: {
  project: string;
  transport: typeof fetch;
  revision?: number;
  section?: "health" | "forecast";
  guided?: boolean;
  prefetched?: {
    data: Briefing | undefined;
    error: string;
    loading: boolean;
    retry: () => void;
  };
}) {
  const api = usePilotApi(transport);
  const [localState, setLocalState] = useState<Briefing>();
  const [localError, setLocalError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const refresh = prefetched
    ? prefetched.retry
    : () => setAttempt((n) => n + 1);

  useEffect(() => {
    if (prefetched) return;
    let live = true;
    setLocalState(undefined);
    setLocalError("");
    void api<Briefing>(`command/projects/${project}/briefing`)
      .then((result) => {
        if (live) setLocalState(result);
      })
      .catch((e: Error) => {
        if (live) setLocalError(e.message);
      });
    return () => {
      live = false;
    };
  }, [api, project, revision, attempt, prefetched]);

  const state = prefetched ? prefetched.data : localState;
  const error = prefetched ? prefetched.error : localError;

  if (error)
    return (
      <StatePanel
        title="Project evidence unavailable"
        kind="error"
        action={<Button onClick={refresh}>Retry project evidence</Button>}
      >
        {error}
      </StatePanel>
    );
  if (!state) return <Skeleton label="Loading project health and forecast" />;

  const band = state.project.computed_health;
  const metrics = state.project.metrics;
  const health = metrics.find((m) => m.key === "health");
  const risk = metrics.find((m) => m.key === "risk")?.value;
  const critical = metrics.find((m) => m.key === "critical");
  const components = factors.flatMap(({ key, weight }) => {
    const metric = metrics.find((m) => m.key === key);
    return metric ? [{ ...metric, weight }] : [];
  });
  const missing = components.filter((component) => component.value === null);
  const forecast = state.forecast;
  const forecastState = describeForecastState(forecast);
  return (
    <div className={section ? "stack" : "project-briefing"}>
      {section !== "forecast" && (
        <section
          className="panel stack"
          id="project-health"
          aria-labelledby="project-health-title"
        >
          <div className="section-heading">
            <h2 id="project-health-title">Evidence health</h2>
            <Badge
              tone={
                band === "Green"
                  ? "success"
                  : band === "Unknown"
                    ? "neutral"
                    : "warning"
              }
            >
              {band === "Unknown" ? "Unknown health" : band}
            </Badge>
          </div>
          {health?.value != null && risk != null ? (
            <p>
              <strong>{Number(health.value).toFixed(2)} health points</strong> ·{" "}
              {Number(risk).toFixed(2)} risk points
            </p>
          ) : (
            <>
              <p>Health requires schedule, financial and capacity evidence.</p>
              <ul>
                {missing.map((m) => (
                  <li key={m.key}>
                    <strong>{m.label}.</strong> {m.explanation}
                  </li>
                ))}
              </ul>
            </>
          )}
          {critical && Number(critical.value) > 0 && (
            <p>
              <strong>
                {critical.value} overdue critical{" "}
                {Number(critical.value) === 1 ? "milestone" : "milestones"}.
              </strong>{" "}
              Open critical gates are flagged separately from the weighted
              health score.
            </p>
          )}
          <details>
            <summary>Show health evidence</summary>
            <dl className="briefing-facts">
              {components.map((m) => (
                <div key={m.key}>
                  <dt>
                    {m.label} · {m.weight}%
                  </dt>
                  <dd>
                    {m.value === null
                      ? "Missing"
                      : `${Number(m.value).toFixed(1)} risk points`}
                  </dd>
                  <dd className="muted">{m.explanation}</dd>
                </div>
              ))}
            </dl>
            <p className="muted">
              Amber starts at {state.amber} risk points. Red starts at{" "}
              {state.red}. Health is 100 minus weighted risk.
            </p>
            {!!critical && (
              <ul>
                {critical.facts
                  .filter((f) => f.kind === "milestones")
                  .map((f) => (
                    <li key={f.id}>
                      <a
                        href={`/projects/${project}?kind=milestones&record=${f.id}`}
                        target={guided ? "_blank" : undefined}
                        rel={guided ? "noopener" : undefined}
                      >
                        {f.name}
                      </a>{" "}
                      · {f.detail}
                    </li>
                  ))}
              </ul>
            )}
          </details>
        </section>
      )}
      {section !== "health" && (
        <section
          className="panel stack"
          id="milestone-forecast"
          aria-labelledby="milestone-forecast-title"
        >
          <div className="section-heading">
            <h2 id="milestone-forecast-title">Milestone forecast</h2>
            {forecastState.kind === "available" && (
              <Badge>{SYNTHETIC_TRAINING_BADGE}</Badge>
            )}
          </div>
          {forecastState.kind === "available" ? (
            <div className={styles.forecastLayout}>
              <div className={styles.forecastMainPanel}>
                <h3 className={styles.milestoneTitle}>
                  {forecastState.forecast.milestone_name}
                </h3>
                <p className={styles.metaText}>
                  Due{" "}
                  <time dateTime={forecastState.forecast.due_date}>
                    {forecastState.forecast.due_date}
                  </time>
                </p>
                <div className={styles.estimateRow}>
                  <p className={styles.percentValue}>{forecastState.percent}</p>
                  <div className={styles.probTrack} aria-hidden="true">
                    <span
                      className={styles.probFill}
                      style={{
                        width: `${Math.round(forecastState.probability * 100)}%`,
                      }}
                    />
                  </div>
                  <p className={styles.caveat}>
                    Estimated chance of missing{" "}
                    <strong>{forecastState.forecast.milestone_name}</strong> by
                    its due date. {UNMEASURED_ACCURACY_COPY}
                  </p>
                </div>
                <p>
                  <a
                    href={`/projects/${project}?kind=milestones&record=${forecastState.forecast.milestone_id}`}
                    target={guided ? "_blank" : undefined}
                    rel={guided ? "noopener" : undefined}
                  >
                    View source milestone
                  </a>
                </p>
              </div>
              <div className={styles.forecastEvidencePanel}>
                <h3 className={styles.evidenceHeading}>Forecast inputs</h3>
                <p className={styles.metaText}>
                  Generated{" "}
                  <time dateTime={forecastState.forecast.generated_at}>
                    {formatGeneratedAtWithTimezone(
                      forecastState.forecast.generated_at,
                    )}
                  </time>
                </p>
                <p className={styles.modelMeta}>
                  Model version: {forecastState.forecast.model_version}
                </p>
                <dl className={styles.featureGrid}>
                  {formatForecastFeatures(forecastState.forecast.features).map(
                    (item) => (
                      <div key={item.key} className={styles.featureCard}>
                        <dt>{item.label}</dt>
                        <dd>{item.value}</dd>
                      </div>
                    ),
                  )}
                </dl>
                <p className={styles.metaText}>
                  Current project records are shown separately from the
                  fictional training dataset. The model estimates whether the
                  next unfinished milestone due within 30 days will finish after
                  its due date.{" "}
                  <a
                    href={`/projects/${project}?kind=work_items`}
                    target={guided ? "_blank" : undefined}
                    rel={guided ? "noopener" : undefined}
                  >
                    Review the work items behind the estimate
                  </a>
                  .
                </p>
                <details className={styles.evalDetails}>
                  <summary>Model evaluation</summary>
                  <p>{formatEvaluationSummary(forecastState.forecast)}</p>
                </details>
              </div>
            </div>
          ) : (
            <p
              className={styles.statusNotice}
              role={forecastState.kind === "unavailable" ? "alert" : "status"}
            >
              <strong>{forecastState.title}</strong> {forecastState.reason}
            </p>
          )}
          <div className="actions">
            <Button variant="secondary" onClick={refresh}>
              Refresh forecast
            </Button>
            {!section && (
              <a href={`/projects/${project}/forecasts`}>Open ML Forecasts</a>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
