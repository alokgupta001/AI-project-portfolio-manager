"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import type { createApiClient } from "@ppm/contracts";
import { Delivery } from "./delivery";
import { Documents } from "./documents";
import { PortfolioDashboard } from "./portfolio-dashboard";
import { ProjectBriefing } from "./project-briefing";
import { ProjectChat } from "./project-chat";
import { usePilotApi } from "./pilot-api";
import { Button, Modal, Skeleton, StatePanel } from "./ui";

type StepSpec = {
  title: string;
  purpose: string;
  action: string;
  result: string;
  reviewAction?: string;
  reviewResult?: string;
  tab?: "milestones" | "budget_lines";
};

const steps: readonly StepSpec[] = [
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
    reviewAction:
      "Find an unfinished critical gate in Milestones. Open Work items to inspect cards in read-only detail view.",
    reviewResult:
      "Actual finish dates and statuses remain visible. Editing and creation controls are hidden while Review only is on.",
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
    reviewAction:
      "Open a released document from this project to inspect its metadata, checksum and extracted text preview.",
    reviewResult:
      "Authorized metadata and previews stay readable. Uploads, downloads and record changes are suppressed in Review only mode.",
  },
  {
    title: "Read the milestone forecast",
    purpose:
      "A fitted model estimates whether the next milestone will finish after its due date.",
    action:
      "Read the input counts and generation time. Open Model evaluation, then select Refresh forecast.",
    result:
      "A new estimate uses the current records and displays the synthetic evaluation beside the baseline.",
    reviewAction:
      "Read the input counts, generation time and Model evaluation. Use Refresh forecast to re-read current records.",
    reviewResult:
      "The forecast and synthetic evaluation display read-only without changing project records.",
  },
  {
    title: "Ask the project assistant",
    purpose:
      "The project assistant turns current records into a short answer with evidence links.",
    action:
      "Type a question about the health or forecast, ask a follow-up, then open one of the cited records.",
    result:
      "Check the answer against the live records. The chat shows the local model status and offers an offline records lookup.",
    reviewAction:
      "Review the deterministic project evidence briefing below while AI submissions are suppressed.",
    reviewResult:
      "Health, risk and forecast evidence remain readable. Chat and offline lookup submissions are suppressed in Review only mode.",
  },
  {
    title: "Recap and return",
    purpose:
      "The portfolio, evidence, forecast and assistant show how a manager can move from a signal to a decision.",
    action:
      "Use the selected project’s current health and forecast below to recap the walkthrough, then select Exit.",
    result: "You return to the same project and can start again from step one.",
  },
];

type PendingAction =
  | { type: "step"; target: number }
  | { type: "review"; target: boolean }
  | { type: "exit" };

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
  const [reviewOnly, setReviewOnly] = useState(false);
  const [reviewResetKey, setReviewResetKey] = useState(0);
  const [guardNotice, setGuardNotice] = useState("");
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(
    null,
  );
  const childStateRef = useRef<{ dirty: boolean; pending: boolean }>({
    dirty: false,
    pending: false,
  });
  const title = useRef<HTMLHeadingElement>(null);
  const exit = `/projects/${project}`;

  const reportChildState = useCallback(
    (state: { dirty: boolean; pending: boolean }) => {
      childStateRef.current = state;
      if (!state.pending) {
        setGuardNotice("");
      }
    },
    [],
  );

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
      childStateRef.current = { dirty: false, pending: false };
      setGuardNotice("");
      setPendingAction(null);
    };
    fromUrl();
    window.addEventListener("popstate", fromUrl);
    return () => window.removeEventListener("popstate", fromUrl);
  }, []);

  useEffect(() => {
    if (name) title.current?.focus();
  }, [name, step]);

  function performStep(next: number) {
    if (next < 0 || next >= steps.length || next === step) return;
    childStateRef.current = { dirty: false, pending: false };
    setGuardNotice("");
    const url = new URL(window.location.href);
    url.searchParams.set("step", String(next + 1));
    window.history.pushState(null, "", url);
    setStep(next);
    window.scrollTo({ top: 0 });
  }

  function runOrGuard(action: PendingAction) {
    if (childStateRef.current.pending) {
      setGuardNotice(
        "An action is still running. Wait for it to finish before switching steps, changing mode, or exiting.",
      );
      return;
    }
    if (childStateRef.current.dirty) {
      setPendingAction(action);
      return;
    }
    executeAction(action);
  }

  function executeAction(action: PendingAction) {
    if (action.type === "step") {
      performStep(action.target);
    } else if (action.type === "review") {
      if (childStateRef.current.dirty) {
        setReviewResetKey((n) => n + 1);
      }
      childStateRef.current = { dirty: false, pending: false };
      setGuardNotice("");
      setReviewOnly(action.target);
    } else {
      window.location.assign(exit);
    }
  }

  function go(next: number) {
    if (next < 0 || next >= steps.length || next === step) return;
    runOrGuard({ type: "step", target: next });
  }

  function toggleReviewOnly() {
    runOrGuard({ type: "review", target: !reviewOnly });
  }

  function handleExit(event: React.MouseEvent<HTMLAnchorElement>) {
    if (childStateRef.current.pending || childStateRef.current.dirty) {
      event.preventDefault();
      runOrGuard({ type: "exit" });
    }
  }

  function keys(event: React.KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (
      event.defaultPrevented ||
      pendingAction !== null ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      target.closest(
        "input, textarea, select, [contenteditable], dialog, [role=dialog], [role=slider], .table-scroll",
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
  const presenterAction =
    reviewOnly && current.reviewAction ? current.reviewAction : current.action;
  const audienceResult =
    reviewOnly && current.reviewResult ? current.reviewResult : current.result;

  return (
    <div className="presentation-flow" onKeyDown={keys}>
      <div className="presentation-topbar">
        <a
          className="button secondary presentation-exit"
          href={exit}
          onClick={handleExit}
        >
          Exit
        </a>
        <div className="presentation-topbar-meta">
          <button
            type="button"
            className={
              reviewOnly
                ? "presentation-mode-toggle active"
                : "presentation-mode-toggle"
            }
            aria-pressed={reviewOnly}
            onClick={toggleReviewOnly}
          >
            <span className="presentation-mode-dot" aria-hidden="true" />
            <span>{reviewOnly ? "Review only · On" : "Review only · Off"}</span>
          </button>
          <span className="presentation-project-pill" title={name}>
            {name}
          </span>
        </div>
      </div>

      <section
        className="presentation-stage presentation-guide"
        aria-labelledby="presentation-title"
      >
        <div className="presentation-stage-head">
          <span className="presentation-eyebrow">
            {name} · Step {step + 1} of {steps.length}
          </span>
          <span
            className={
              reviewOnly
                ? "presentation-stage-badge active"
                : "presentation-stage-badge"
            }
          >
            {reviewOnly ? "Review only" : "Standard mode"}
          </span>
        </div>
        <h1 id="presentation-title" tabIndex={-1} ref={title}>
          {current.title}
        </h1>
        <p className="presentation-purpose">{current.purpose}</p>
        <p className="presentation-mode-note" role="status">
          {reviewOnly
            ? "Review only · Local UI mode. Write, upload, download-ticket, and AI submission controls are hidden or suppressed here. Your permissions are unchanged and authorized records remain visible. Pages outside Presentation use their usual permissions."
            : "Standard mode · Uses your current permissions. Turn on Review only to hide write and submission controls during a walkthrough."}
        </p>
        <dl className="presentation-guide-grid">
          <div>
            <dt>Presenter action</dt>
            <dd>{presenterAction}</dd>
          </div>
          <div>
            <dt>What the audience sees</dt>
            <dd>{audienceResult}</dd>
          </div>
        </dl>
      </section>

      {guardNotice && (
        <p role="alert" className="notice error presentation-alert">
          {guardNotice}
        </p>
      )}

      <div className="stack presentation-live" key={step}>
        {step === 0 && <PortfolioDashboard transport={transport} />}
        {(step === 1 || "tab" in current) && (
          <Delivery
            account={account}
            client={client}
            transport={transport}
            guided={{
              id: project,
              tab: "tab" in current ? current.tab : undefined,
            }}
            reviewOnly={reviewOnly}
            onStateChange={reportChildState}
          />
        )}
        {(step === 2 || step === 6 || step === 7 || step === 8) && (
          <>
            {step === 7 && (
              <ProjectChat
                key={reviewResetKey}
                project={project}
                projectName={name}
                transport={transport}
                guided
                reviewOnly={reviewOnly}
                onStateChange={reportChildState}
              />
            )}
            <ProjectBriefing
              project={project}
              transport={transport}
              guided
              section={
                step === 6
                  ? "forecast"
                  : step === 8
                    ? undefined
                    : reviewOnly && step === 7
                      ? undefined
                      : "health"
              }
            />
          </>
        )}
        {step === 5 && (
          <Documents
            key={reviewResetKey}
            account={account}
            transport={transport}
            scopedProject={project}
            reviewOnly={reviewOnly}
            onStateChange={reportChildState}
          />
        )}
      </div>

      <nav className="presentation-controls" aria-label="Presentation controls">
        <div className="presentation-nav-left">
          <Button
            variant="secondary"
            onClick={() => go(0)}
            disabled={step === 0}
          >
            Restart
          </Button>
          <Button
            variant="secondary"
            onClick={() => go(step - 1)}
            disabled={step === 0}
          >
            Back
          </Button>
        </div>
        <div
          className="presentation-dots"
          role="group"
          aria-label="Presentation steps"
        >
          {steps.map((s, index) => (
            <button
              key={s.title}
              type="button"
              className={
                index === step
                  ? "presentation-dot current"
                  : index < step
                    ? "presentation-dot done"
                    : "presentation-dot"
              }
              aria-label={`Step ${index + 1} of ${steps.length}: ${s.title}`}
              aria-current={index === step ? "step" : undefined}
              onClick={() => go(index)}
            >
              <span className="presentation-dot-bar" aria-hidden="true" />
              <span className="presentation-sr-only">
                Step {index + 1}: {s.title}
              </span>
            </button>
          ))}
        </div>
        <div className="presentation-nav-right">
          <Button
            onClick={() => go(step + 1)}
            disabled={step === steps.length - 1}
          >
            Next
          </Button>
        </div>
      </nav>

      <Modal
        open={pendingAction !== null}
        onClose={() => setPendingAction(null)}
        title="Discard unsaved changes?"
      >
        <p>
          You have unsaved edits in this step. Switching now will discard those
          unsaved values.
        </p>
        <div className="actions">
          <Button
            variant="secondary"
            autoFocus
            onClick={() => setPendingAction(null)}
          >
            Keep editing
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              const action = pendingAction;
              setPendingAction(null);
              if (action) executeAction(action);
            }}
          >
            Discard and continue
          </Button>
        </div>
      </Modal>
    </div>
  );
}
