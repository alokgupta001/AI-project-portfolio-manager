"use client";

import { useEffect, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { usePilotApi } from "./pilot-api";
import { Badge, Button, Skeleton, StatePanel } from "./ui";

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
}: {
  project: string;
  transport: typeof fetch;
  revision?: number;
  section?: "health" | "forecast";
  guided?: boolean;
}) {
  const api = usePilotApi(transport);
  const [state, setState] = useState<Briefing>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const refresh = () => setAttempt((n) => n + 1);

  useEffect(() => {
    let live = true;
    setState(undefined);
    setError("");
    void api<Briefing>(`command/projects/${project}/briefing`)
      .then((result) => {
        if (live) setState(result);
      })
      .catch((e: Error) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [api, project, revision, attempt]);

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
            <Badge>Synthetic training data</Badge>
          </div>
          {forecast.status === "available" ? (
            <>
              <p className="forecast-estimate">
                <strong>{Math.round(forecast.probability * 100)}%</strong>{" "}
                estimated chance of missing{" "}
                <a
                  href={`/projects/${project}?kind=milestones&record=${forecast.milestone_id}`}
                  target={guided ? "_blank" : undefined}
                  rel={guided ? "noopener" : undefined}
                >
                  <strong>{forecast.milestone_name}</strong>
                </a>
              </p>
              <p>
                Due{" "}
                <time dateTime={forecast.due_date}>{forecast.due_date}</time> ·
                Generated{" "}
                <time dateTime={forecast.generated_at}>
                  {new Date(forecast.generated_at).toLocaleString()}
                </time>{" "}
                · {forecast.model_version}
              </p>
              <p className="muted">
                The model estimates whether the next unfinished milestone due
                within 30 days will finish after its due date.
              </p>
              <dl className="briefing-facts">
                <div>
                  <dt>Days until due</dt>
                  <dd>{forecast.features.days_remaining}</dd>
                </div>
                <div>
                  <dt>Overdue open work</dt>
                  <dd>{forecast.features.overdue_work}</dd>
                </div>
                <div>
                  <dt>Blocked open work</dt>
                  <dd>{forecast.features.blocked_work}</dd>
                </div>
                <div>
                  <dt>Work completed</dt>
                  <dd>
                    {Math.round(forecast.features.completion_fraction * 100)}%
                  </dd>
                </div>
                <div>
                  <dt>Critical milestone</dt>
                  <dd>{forecast.features.critical ? "Yes" : "No"}</dd>
                </div>
              </dl>
              <p>
                Work counts cover this project.{" "}
                <a
                  href={`/projects/${project}?kind=work_items`}
                  target={guided ? "_blank" : undefined}
                  rel={guided ? "noopener" : undefined}
                >
                  Review the work items behind the estimate
                </a>
                .
              </p>
              <details>
                <summary>Model evaluation</summary>
                <p>
                  Brier loss {forecast.model_brier.toFixed(3)} versus{" "}
                  {forecast.baseline_brier.toFixed(3)} for the constant
                  baseline. Fit on {forecast.train_size} fictional projects and
                  evaluated on {forecast.test_size} later fictional projects.
                  Lower is better. Accuracy on real projects is unmeasured.
                </p>
              </details>
            </>
          ) : (
            <p role={forecast.status === "unavailable" ? "alert" : "status"}>
              <strong>
                {forecast.status === "unavailable"
                  ? "Model unavailable."
                  : "More project data needed."}
              </strong>{" "}
              {forecast.reason}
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
