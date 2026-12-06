"use client";

import { useEffect, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { Icon } from "./icon";
import { usePilotApi } from "./pilot-api";
import { RecordSelect } from "./record-select";
import { Button, Skeleton, StatePanel } from "./ui";

type Snapshot = components["schemas"]["CommandSnapshot"];
const categories = [
  { health: "Green", label: "On track", color: "var(--dashboard-green)" },
  { health: "Amber", label: "Watch closely", color: "var(--dashboard-amber)" },
  { health: "Red", label: "At risk", color: "var(--dashboard-red)" },
  { health: "Unknown", label: "Unknown", color: "var(--dashboard-unknown)" },
] as const;

export function PortfolioDashboard({
  transport,
  presentProject,
}: {
  transport: typeof fetch;
  presentProject?: string;
}) {
  const api = usePilotApi(transport);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [filter, setFilter] = useState("");
  const [portfolio, setPortfolio] = useState("");

  useEffect(() => {
    let current = true;
    setSnapshot(null);
    setError("");
    const today = new Date();
    const day = (offset: number) =>
      new Date(today.getTime() + offset * 86_400_000)
        .toISOString()
        .slice(0, 10);
    void api<Snapshot>(
      "command/snapshot?" +
        new URLSearchParams({
          start: day(-30),
          end: day(1),
          ...(portfolio && { portfolio_id: portfolio }),
        }),
    )
      .then((result) => {
        if (current) setSnapshot(result);
      })
      .catch((e: Error) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [api, portfolio, refresh]);

  const projects = snapshot?.projects ?? [];
  const groups = categories.map((category) => ({
    ...category,
    projects: projects.filter(
      (project) => project.computed_health === category.health,
    ),
  }));
  let shown = 0;
  const slices = groups
    .filter((group) => group.projects.length)
    .map((group) => {
      const start = shown;
      shown += (group.projects.length / projects.length) * 100;
      return `${group.color} ${start}% ${shown}%`;
    });
  const attention = projects.filter(
    (p) =>
      p.discrepancy ||
      p.computed_health === "Red" ||
      p.computed_health === "Amber",
  );
  const selected = groups.find((group) => group.health === filter);
  const queue = selected?.projects ?? attention;
  const presented = projects.find((project) => project.id === presentProject);

  return (
    <div className="portfolio-dashboard">
      <header className="dashboard-header">
        <div>
          <h1>Portfolio dashboard</h1>
          <p>See what’s on track and where to look closer.</p>
          {presented && (
            <p>
              Presenting <strong>{presented.name}</strong>.
            </p>
          )}
        </div>
        <a className="button primary" href="/command-center">
          Open command center <Icon name="arrow" size={18} />
        </a>
      </header>
      <RecordSelect
        transport={transport}
        kind="portfolios"
        label="Dashboard portfolio"
        value={portfolio}
        emptyLabel="All portfolios"
        onChange={(value) => {
          setPortfolio(value);
          setFilter("");
        }}
        refreshKey={refresh}
      />
      {error && (
        <StatePanel
          title="Portfolio health is unavailable"
          kind="error"
          action={
            <Button onClick={() => setRefresh((n) => n + 1)}>
              Retry dashboard
            </Button>
          }
        >
          {error}
        </StatePanel>
      )}
      {!snapshot && !error && <Skeleton label="Loading portfolio dashboard" />}
      {snapshot && (
        <>
          <dl className="dashboard-kpis">
            <div>
              <dt>Visible projects</dt>
              <dd>{projects.length}</dd>
            </div>
            <div>
              <dt>Need a closer look</dt>
              <dd>{attention.length}</dd>
            </div>
            <div>
              <dt>Health unknown</dt>
              <dd>{groups[3].projects.length}</dd>
            </div>
          </dl>
          <div className="dashboard-grid">
            <section
              className="panel dashboard-card"
              aria-labelledby="dashboard-health"
            >
              <h2 id="dashboard-health">Project health</h2>
              <p className="muted">Select a category to see its projects.</p>
              <div className="dashboard-health">
                <div
                  className="dashboard-ring"
                  aria-hidden="true"
                  style={{
                    background: slices.length
                      ? `conic-gradient(${slices.join(", ")})`
                      : "var(--surface-alt)",
                  }}
                >
                  <div>
                    <strong>{projects.length}</strong>
                    <span>projects</span>
                  </div>
                </div>
                <div
                  className="dashboard-legend"
                  aria-label="Project health counts"
                  role="group"
                >
                  {groups.map((group) => (
                    <button
                      key={group.health}
                      type="button"
                      aria-pressed={filter === group.health}
                      onClick={() =>
                        setFilter(filter === group.health ? "" : group.health)
                      }
                    >
                      <i
                        aria-hidden="true"
                        style={{ backgroundColor: group.color }}
                      />
                      <span>{group.label}</span>
                      <strong>{group.projects.length}</strong>
                    </button>
                  ))}
                </div>
              </div>
            </section>
            <section
              className="panel dashboard-card dashboard-queue"
              aria-labelledby="dashboard-queue-title"
            >
              <div className="section-heading">
                <h2 id="dashboard-queue-title">
                  {selected?.label ?? "Needs a closer look"}
                </h2>
                {selected && (
                  <button
                    className="button secondary"
                    onClick={() => setFilter("")}
                  >
                    Clear filter
                  </button>
                )}
              </div>
              <p className="muted" role="status">
                {selected
                  ? `${queue.length} visible projects in this category.`
                  : "At-risk projects and reported health discrepancies."}
              </p>
              {queue.length ? (
                <ul className="dashboard-projects">
                  {queue.slice(0, 4).map((project) => {
                    const overdue = Number(
                      project.metrics.find(
                        (metric) => metric.key === "critical",
                      )?.value,
                    );
                    return (
                      <li key={project.id}>
                        <a
                          href={
                            selected
                              ? `/projects/${project.id}`
                              : `/command-center?portfolio=${project.portfolio_id}`
                          }
                        >
                          <span>
                            <strong>{project.name}</strong>
                            <small>
                              {project.discrepancy
                                ? `Reported ${project.reported_health} · Evidence ${project.computed_health}`
                                : `Evidence ${project.computed_health}`}
                            </small>
                            {overdue > 0 && (
                              <small className="dashboard-milestone">
                                {overdue} overdue critical{" "}
                                {overdue === 1 ? "milestone" : "milestones"}
                              </small>
                            )}
                          </span>
                          <Icon name="arrow" size={18} />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p>
                  {projects.length
                    ? "No projects in this view."
                    : "No projects are visible in this workspace."}
                </p>
              )}
              {queue.length > 4 && (
                <a href="/command-center">
                  Review all {queue.length} in command center
                </a>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
