"use client";

import { useEffect, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import type { createApiClient } from "@ppm/contracts";
import { Delivery } from "./delivery";
import { Documents } from "./documents";
import { PortfolioDashboard } from "./portfolio-dashboard";
import { ProjectBriefing } from "./project-briefing";
import { ProjectChat } from "./project-chat";
import { usePilotApi } from "./pilot-api";
import { Button, Skeleton, StatePanel } from "./ui";

const steps = [
  {
    title: "Start with the portfolio",
    purpose:
      "Portfolio health shows which visible projects need a closer look.",
    action: "Select a health category in the dashboard and clear the filter.",
    result: "The project count and matching records follow your selection.",
  },
  {
    title: "Open the project overview",
    purpose:
      "The overview brings the delivery plan, declared status and spending into one place.",
    action:
      "Compare the committed and forecast finish dates, then open Project history.",
    result:
      "The project dates and saved record history are available side by side.",
  },
  {
    title: "Explain evidence health",
    purpose:
      "The health calculation shows how schedule, cost and staffing contribute to the result.",
    action:
      "Open Show health evidence and read the three components and the critical gates.",
    result:
      "You can trace the score or identify exactly which input is missing.",
  },
  {
    title: "Inspect the delivery records",
    purpose:
      "Milestones and work items contain the dates, owners and statuses the team can verify.",
    action:
      "Find an unfinished critical gate in Milestones. Open Work items to see the delivery board.",
    result:
      "The table shows actual finish dates when recorded, and the board shows open and completed work.",
    tab: "milestones",
  },
  {
    title: "Trace budget and staffing",
    purpose:
      "The project shows approved funding, recorded spend and its staffing commitments.",
    action:
      "Open Budget lines, Expenditure and Allocations. If time allows, open Plan baselines.",
    result:
      "The tables show current approved budget, recorded spend and allocation rows when available.",
    tab: "budget_lines",
  },
  {
    title: "Open supporting evidence",
    purpose:
      "Released documents let the audience verify a project claim against its source.",
    action:
      "Open a released document from this project. If available, inspect its checksum or download the verified original.",
    result:
      "The library shows the selected project’s authorized sources or its empty state.",
  },
  {
    title: "Read the milestone forecast",
    purpose:
      "A fitted model estimates whether the next milestone will finish after its due date.",
    action:
      "Read the input counts and generation time. Open Model evaluation, then select Refresh forecast.",
    result:
      "A new estimate uses the current records and displays the synthetic evaluation beside the baseline.",
  },
  {
    title: "Ask the project assistant",
    purpose:
      "The project assistant turns current records into a short answer with evidence links.",
    action:
      "Type a question about the health or forecast, ask a follow-up, then open one of the cited records.",
    result:
      "Check the answer against the live records. The chat shows the local model status and offers an offline records lookup.",
  },
  {
    title: "Recap and return",
    purpose:
      "The portfolio, evidence, forecast and assistant show how a manager can move from a signal to a decision.",
    action:
      "Use the selected project’s current health and forecast below to recap the walkthrough, then select Exit.",
    result: "You return to the same project and can start again from step one.",
  },
] as const;

export function Presentation({
  project,
  account,
  client,
  transport,
}: {
  project: string;
  account: components["schemas"]["AccountView"];
  client: ReturnType<typeof createApiClient>;
  transport: typeof fetch;
}) {
  const api = usePilotApi(transport);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const exit = `/projects/${project}`;

  useEffect(() => {
    let live = true;
    setError("");
    void api<components["schemas"]["RecordView"]>(
      `delivery/projects/${project}`,
    )
      .then((record) => {
        if (live) setName(record.data.name);
      })
      .catch((e: Error) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [api, project, attempt]);

  useEffect(() => {
    const fromUrl = () => {
      const requested = Number(
        new URLSearchParams(window.location.search).get("step"),
      );
      setStep(
        Number.isInteger(requested) &&
          requested >= 1 &&
          requested <= steps.length
          ? requested - 1
          : 0,
      );
    };
    fromUrl();
    window.addEventListener("popstate", fromUrl);
    return () => window.removeEventListener("popstate", fromUrl);
  }, []);

  useEffect(() => {
    if (name) title.current?.focus();
  }, [name, step]);

  function go(next: number) {
    if (next < 0 || next >= steps.length || next === step) return;
    const url = new URL(window.location.href);
    url.searchParams.set("step", String(next + 1));
    window.history.pushState(null, "", url);
    setStep(next);
    window.scrollTo({ top: 0 });
  }

  function keys(event: React.KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      target.closest(
        "input, textarea, select, [contenteditable], dialog, [role=slider], .table-scroll",
      )
    )
      return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      go(step + (event.key === "ArrowRight" ? 1 : -1));
    }
  }

  if (error)
    return (
      <StatePanel
        title="Presentation unavailable"
        kind="error"
        action={
          <Button onClick={() => setAttempt((n) => n + 1)}>
            Retry presentation
          </Button>
        }
      >
        {error} <a href="/projects">Return to projects</a>
      </StatePanel>
    );
  if (!name) return <Skeleton label="Loading presentation project" />;

  const current = steps[step];
  return (
    <div className="presentation-flow" onKeyDown={keys}>
      <section
        className="panel presentation-guide stack"
        aria-labelledby="presentation-title"
      >
        <div className="section-heading">
          <span className="muted">
            {name} · Step {step + 1} of {steps.length}
          </span>
          <a className="button secondary" href={exit}>
            Exit
          </a>
        </div>
        <h1 id="presentation-title" tabIndex={-1} ref={title}>
          {current.title}
        </h1>
        <p>{current.purpose}</p>
        <dl>
          <div>
            <dt>Presenter action</dt>
            <dd>{current.action}</dd>
          </div>
          <div>
            <dt>What the audience sees</dt>
            <dd>{current.result}</dd>
          </div>
        </dl>
        <nav className="actions" aria-label="Presentation controls">
          <Button
            variant="secondary"
            onClick={() => go(step - 1)}
            disabled={step === 0}
          >
            Back
          </Button>
          <Button
            onClick={() => go(step + 1)}
            disabled={step === steps.length - 1}
          >
            Next
          </Button>
          <Button
            variant="secondary"
            onClick={() => go(0)}
            disabled={step === 0}
          >
            Restart
          </Button>
        </nav>
      </section>
      <div className="stack presentation-live" key={step}>
        {step === 0 && (
          <PortfolioDashboard transport={transport} presentProject={project} />
        )}
        {(step === 1 || "tab" in current) && (
          <Delivery
            account={account}
            client={client}
            transport={transport}
            guided={{
              id: project,
              tab: "tab" in current ? current.tab : undefined,
            }}
          />
        )}
        {(step === 2 || step === 6 || step === 7 || step === 8) && (
          <>
            {step === 7 && (
              <ProjectChat
                project={project}
                projectName={name}
                transport={transport}
                guided
              />
            )}
            <ProjectBriefing
              project={project}
              transport={transport}
              guided
              section={
                step === 6 ? "forecast" : step === 8 ? undefined : "health"
              }
            />
          </>
        )}
        {step === 5 && (
          <Documents
            account={account}
            transport={transport}
            scopedProject={project}
          />
        )}
      </div>
    </div>
  );
}
