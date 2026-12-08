"use client";

import { useEffect, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import { usePilotApi } from "./pilot-api";
import { Question } from "./project-question";
import { RecordSelect } from "./record-select";
import { Button, Field } from "./ui";

type S = components["schemas"];
type Exchange = { question: string; answer: S["ChatAnswer"] };

export function ChatWorkspace({ transport }: { transport: typeof fetch }) {
  const [project, setProject] = useState(
    () => new URLSearchParams(window.location.search).get("project") || "",
  );
  return (
    <>
      <section className="panel" aria-label="Chat scope">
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
      </section>
      <ProjectChat key={project} project={project} transport={transport} />
    </>
  );
}

function citation(source: S["ChatSource"]) {
  if (source.kind === "document_citation")
    return `/documents?project=${source.project_id}&citation=${source.id}&document=${source.document_id}`;
  const path = `/projects/${source.project_id}`;
  return source.kind === "projects"
    ? path
    : path +
        "?" +
        new URLSearchParams({ kind: source.kind, record: source.id });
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
      {sources.map((source) => (
        <a
          key={source.id}
          href={citation(source)}
          target={guided ? "_blank" : undefined}
          rel={guided ? "noopener" : undefined}
        >
          {source.name}
        </a>
      ))}
    </div>
  );
}

export function ProjectChat({
  project,
  projectName,
  transport,
  guided = false,
}: {
  project: string;
  projectName?: string;
  transport: typeof fetch;
  guided?: boolean;
}) {
  const api = usePilotApi(transport);
  const [name, setName] = useState(projectName || "");
  const [provider, setProvider] = useState<S["ChatStatus"]>();
  const [selectedModelId, setSelectedModelId] = useState("");
  const [check, setCheck] = useState(0);
  const [turns, setTurns] = useState<Exchange[]>([]);
  const [draft, setDraft] = useState("");
  const [failedQuestion, setFailedQuestion] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [scopeError, setScopeError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => controller.current?.abort(), []);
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
    void api<S["ChatStatus"]>("ai/chat/status")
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
  }, [api, check]);

  function reset() {
    controller.current?.abort();
    setTurns([]);
    setPending("");
    setDraft("");
    setFailedQuestion("");
    setError("");
    input.current?.focus();
  }

  async function send(question: string) {
    if (!question || pending) return;
    const attempt = new AbortController();
    controller.current = attempt;
    setDraft((current) => (current.trim() === question ? "" : current));
    setPending(question);
    setFailedQuestion("");
    setError("");
    try {
      const response = await transport("/api/v1/ai/chat", {
        method: "POST",
        signal: attempt.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          project_id: project || null,
          previous_turn: turns.at(-1)?.answer.turn || null,
          model_id: selectedModelId || null,
          question,
        } satisfies S["ChatInput"]),
      });
      const data = await response.json().catch(() => null);
      if (attempt.signal.aborted) return;
      if (response.status === 503 && !selectedModelId)
        setProvider({ state: "unavailable", model: null });
      if (!response.ok) throw new Error(apiError(data, response.status));
      setTurns((current) =>
        [...current, { question, answer: data }].slice(-20),
      );
    } catch (cause) {
      if (attempt.signal.aborted) return;
      setError((cause as Error).message);
      setFailedQuestion(question);
      setDraft((current) => (current.trim() ? current : question));
    } finally {
      if (!attempt.signal.aborted) setPending("");
    }
  }

  return (
    <section
      className="panel stack project-chat"
      aria-labelledby="project-chat-title"
    >
      <div className="section-heading">
        <div>
          <h2 id="project-chat-title">AI Chat</h2>
          <p className="muted">
            Scope{" "}
            <strong>
              {project ? name || "Selected project" : "Workspace"}
            </strong>
          </p>
        </div>
        <Button variant="secondary" onClick={reset}>
          New chat
        </Button>
      </div>
      {scopeError && <p role="alert">{scopeError}</p>}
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
      <p className="muted" role="status">
        {provider?.state === "ready"
          ? (() => {
              const selected = (provider.models ?? []).find(
                (m) => m.id === selectedModelId,
              );
              return selected?.mode === "cloud"
                ? `Cloud model · ${selected.label}`
                : `Local model · ${selected?.model || provider.model}`;
            })()
          : provider?.state === "disabled"
            ? "AI Chat is disabled in this deployment."
            : provider?.state === "unavailable"
              ? "The local language model is unavailable."
              : "Checking the local language model…"}
      </p>
      {provider && provider.state !== "ready" && (
        <div>
          <Button variant="secondary" onClick={() => setCheck((n) => n + 1)}>
            Check provider again
          </Button>
        </div>
      )}
      {guided && (
        <p className="muted">
          Evidence links open in a new tab. Return here to continue the
          presentation.
        </p>
      )}
      {turns.length > 0 && (
        <ol className="chat-turns" aria-label="Conversation">
          {turns.map(({ question, answer }) => {
            const tabular = /\b(table|tabular)\b/i.test(question);
            return (
              <li className="stack" key={answer.turn}>
                <p className="chat-user">
                  <strong>You</strong> {question}
                </p>
                <div className="stack">
                  <strong>
                    Assistant · {answer.provider} ({answer.model})
                  </strong>
                  {answer.claims.length > 0 && tabular && (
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
                          {answer.claims.map((claim, index) => (
                            <tr key={index}>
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
                  )}
                  {answer.claims.length > 0 && !tabular && (
                    <ul
                      className="chat-facts"
                      aria-label="From current records"
                    >
                      {answer.claims.map((claim, index) => (
                        <li key={index}>
                          <p>{claim.text}</p>
                          <ClaimSources
                            sources={claim.sources}
                            guided={guided}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                  {answer.forecasts.map(({ project_id, forecast }) => (
                    <div className="stack" key={project_id}>
                      <p>
                        <a
                          href={`/projects/${project_id}/forecasts`}
                          target={guided ? "_blank" : undefined}
                          rel={guided ? "noopener" : undefined}
                        >
                          ML Forecasts
                        </a>{" "}
                        {forecast.status === "available"
                          ? `· ${forecast.milestone_name}, due ${forecast.due_date}. ${Math.round(forecast.probability * 100)}% estimated chance of missing the due date.`
                          : `· ${forecast.reason}`}
                      </p>
                      {forecast.status === "available" && (
                        <details>
                          <summary>Forecast inputs</summary>
                          <p>
                            {forecast.features.days_remaining} days until due,{" "}
                            {forecast.features.overdue_work} overdue open tasks,{" "}
                            {forecast.features.blocked_work} blocked open tasks,
                            and{" "}
                            {Math.round(
                              forecast.features.completion_fraction * 100,
                            )}
                            % of work completed.{" "}
                            {forecast.features.critical
                              ? "Critical milestone."
                              : "Noncritical milestone."}{" "}
                            Work counts cover the project.
                          </p>
                        </details>
                      )}
                    </div>
                  ))}
                  {answer.answer && (
                    <p className="chat-answer">{answer.answer}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void send(draft.trim());
        }}
      >
        <Field label="Message">
          <textarea
            ref={input}
            rows={3}
            maxLength={1500}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={
              project
                ? "Ask about the forecast, owners, or next steps"
                : "Ask anything, or compare projects you can see"
            }
            required
          />
        </Field>
        <div className="actions">
          <Button
            disabled={
              !draft.trim() ||
              !!pending ||
              !!scopeError ||
              provider?.state !== "ready"
            }
          >
            Send message
          </Button>
          {error && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => void send(failedQuestion || draft.trim())}
              disabled={!!pending || !(failedQuestion || draft.trim())}
            >
              Retry message
            </Button>
          )}
        </div>
      </form>
      {pending && (
        <p role="status">
          {(provider?.models ?? []).find((m) => m.id === selectedModelId)
            ?.mode === "cloud"
            ? "Cloud model is working…"
            : "Local model is working…"}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {project && !scopeError && (
        <details className="stack">
          <summary>Offline records lookup</summary>
          <Question
            project={project}
            transport={transport}
            comparison
            guided={guided}
          />
        </details>
      )}
    </section>
  );
}
