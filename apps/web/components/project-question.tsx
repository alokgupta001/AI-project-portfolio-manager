"use client";

import { useEffect, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import { Button, Field } from "./ui";
import { usePilotApi } from "./pilot-api";

type Answer = components["schemas"]["ProjectAnswer"];
const prompts = [
  "Give me a 30-second status update.",
  "Why does this project have this health status?",
  "Which overdue tasks need attention first, and why?",
  "What is the next milestone, and what could put it at risk?",
  "What does the ML result tell me about this project?",
  "What changed since the last update?",
];
const comparisonPrompts = [
  "Why does this project need attention?",
  "What changed against its baseline?",
];

export function Question({
  project,
  transport,
  comparison = false,
  guided = false,
  onPendingChange,
}: {
  project: string;
  transport: typeof fetch;
  comparison?: boolean;
  guided?: boolean;
  onPendingChange?: (pending: boolean) => void;
}) {
  const api = usePilotApi(transport);
  const [question, setQuestion] = useState("");
  const [projectName, setProjectName] = useState("");
  const [workItem, setWorkItem] = useState<string | null>(null);
  const [lastAsked, setLastAsked] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    onPendingChange?.(busy);
  }, [busy, onPendingChange]);

  useEffect(
    () => () => {
      onPendingChange?.(false);
    },
    [onPendingChange],
  );

  useEffect(() => {
    let active = true;
    void api<components["schemas"]["RecordView"]>(
      `delivery/projects/${project}`,
    )
      .then((record) => {
        if (active) setProjectName(record.data.name);
      })
      .catch(() => {
        /* The answer request reports scope and connection errors. */
      });
    return () => {
      active = false;
    };
  }, [api, project]);

  async function ask(text: string) {
    setQuestion(text);
    setLastAsked(text);
    setAnswer(null);
    setError("");
    setBusy(true);
    try {
      const response = await transport(
        new Request(window.location.origin + "/api/v1/ai/project-answer", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            project_id: project,
            question: text,
            work_item_id: workItem,
          }),
        }),
      );
      if (!response.ok)
        throw new Error(
          apiError(await response.json().catch(() => null), response.status),
        );
      const result: Answer = await response.json();
      if (result.project_id === project) {
        setAnswer(result);
        if (result.work_item_id) setWorkItem(result.work_item_id);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {projectName && (
        <p>
          Active project <strong>{projectName}</strong>
        </p>
      )}
      <p className="muted">
        Offline records lookup · fixed checks against current records
      </p>
      <div className="actions assistant-prompts">
        {(comparison ? [...prompts, ...comparisonPrompts] : prompts).map(
          (text) => (
            <Button
              key={text}
              variant="secondary"
              disabled={busy}
              onClick={() => void ask(text)}
            >
              {text}
            </Button>
          ),
        )}
      </div>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void ask(question.trim());
        }}
      >
        <Field label="Project question">
          <input
            maxLength={160}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            required
          />
        </Field>
        <Button disabled={busy || !question.trim()}>
          Ask project question
        </Button>
      </form>
      {busy && <p role="status">Checking authorized project records…</p>}
      {error && (
        <div className="stack">
          <p role="alert">{error}</p>
          <div>
            <Button variant="secondary" onClick={() => void ask(lastAsked)}>
              Retry answer
            </Button>
          </div>
        </div>
      )}
      {answer && (
        <section aria-label="Project answer" className="stack">
          <h3>{answer.project_name}</h3>
          <p>
            Response mode:{" "}
            {answer.mode === "deterministic"
              ? "Deterministic · no model call"
              : answer.mode}
          </p>
          {answer.status === "unsupported" && (
            <p>
              This question is outside the supported project checks. Try a
              prompt about health, overdue work, milestones, the model or
              recorded changes.
            </p>
          )}
          <p className="muted">Question: {lastAsked}</p>
          {answer.claims.map((claim) => (
            <div key={claim.text}>
              <p>{claim.text}</p>
              <ul>
                {claim.sources.map((source) => (
                  <li key={source.id}>
                    <a
                      target={guided ? "_blank" : undefined}
                      rel={guided ? "noopener" : undefined}
                      href={`/projects/${answer.project_id}${source.kind === "projects" ? "" : "?" + new URLSearchParams({ kind: source.kind, record: source.id })}`}
                    >
                      {source.name}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
