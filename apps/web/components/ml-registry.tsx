"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import type { components } from "@ppm/contracts/schema";
import { RunEvaluation } from "./ml";
import styles from "./models.module.css";
import { apiError } from "./api-error";

type S = components["schemas"];
export type RegistryView = S["RegistryView"];
export type RunView = S["RunView"];
export type RegistryEntity = S["RegistryInput"]["entity"];
export type GroundTruthFeedbackRequest = S["GroundTruthFeedbackRequest"];
export type GroundTruthFeedbackResponse = S["GroundTruthFeedbackResponse"];

export type ModelItem = RegistryView & {
  slot?: string;
};

let csrfTokenCache = "";

async function getTransport(): Promise<typeof fetch> {
  if (!csrfTokenCache && typeof window !== "undefined") {
    try {
      const response = await fetch("/api/v1/auth/csrf", { cache: "no-store" });
      if (response.ok) {
        const body = (await response.json()) as { csrf_token?: string };
        csrfTokenCache = body.csrf_token || "";
      }
    } catch {
      // Graceful fallback if csrf endpoint unavailable
    }
  }

  return async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const req = new Request(input, init);
    if (csrfTokenCache) {
      req.headers.set("x-csrf-token", csrfTokenCache);
    }
    return fetch(req);
  };
}

export function StateBadge({ state }: { state: string }) {
  const normalized = state.toLowerCase();
  let badgeStyle =
    "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700";

  if (normalized === "eligible") {
    badgeStyle =
      "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700";
  } else if (normalized === "promoted") {
    badgeStyle =
      "bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300 border-blue-300 dark:border-blue-700";
  } else if (normalized === "retired") {
    badgeStyle =
      "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700";
  } else if (normalized === "rejected") {
    badgeStyle =
      "bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border-rose-300 dark:border-rose-700";
  } else if (normalized === "candidate") {
    badgeStyle =
      "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border-amber-300 dark:border-amber-700";
  }

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badgeStyle}`}
    >
      {state}
    </span>
  );
}

export function EvaluationCard({
  model,
  run,
  historyUnavailable,
  onClose,
}: {
  model: ModelItem;
  run?: RunView;
  historyUnavailable: boolean;
  onClose: () => void;
}) {
  const matched =
    run?.id === model.run_id && run.project_id === model.project_id
      ? run
      : undefined;
  return (
    <section
      role="region"
      aria-label="Model evaluation card"
      className={"panel " + styles.evidence}
    >
      <header className="actions">
        <h3>Evaluation Details · {model.id.slice(0, 8)}</h3>
        <StateBadge state={model.state} />
        <button type="button" className="button secondary" onClick={onClose}>
          Close details
        </button>
      </header>
      <p>Serving is disabled.</p>
      <dl className={styles.facts}>
        <div>
          <dt>Registry ID</dt>
          <dd>
            <code>{model.id}</code>
          </dd>
        </div>
        <div>
          <dt>Run ID</dt>
          <dd>
            <code>{model.run_id}</code>
          </dd>
        </div>
        <div>
          <dt>Project ID</dt>
          <dd>
            <code>{model.project_id}</code>
          </dd>
        </div>
        <div>
          <dt>Current slot entry</dt>
          <dd>
            <code>{model.current_id ?? "None"}</code>
          </dd>
        </div>
        <div>
          <dt>Slot</dt>
          <dd>{slotName(model)}</dd>
        </div>
        <div>
          <dt>Revision</dt>
          <dd>
            r{model.revision} (Head r{model.head_revision})
          </dd>
        </div>
        <div>
          <dt>Created</dt>
          <dd>
            <time dateTime={model.created_at}>
              {new Date(model.created_at).toLocaleString()}
            </time>
          </dd>
        </div>
        <div>
          <dt>Lineage and target</dt>
          <dd>
            {model.evidence?.lineage ?? "Unavailable"} ·{" "}
            {model.evidence?.target ?? "Unavailable"}
          </dd>
        </div>
        <div>
          <dt>Evidence digest</dt>
          <dd>
            <code>
              {model.eligibility?.evidence_digest ??
                model.evidence?.artifact_hash ??
                "Unavailable"}
            </code>
          </dd>
        </div>
        <div>
          <dt>Eligibility</dt>
          <dd>{model.eligibility?.status ?? "Unavailable"}</dd>
        </div>
      </dl>
      <div>
        <h4>Eligibility reasons</h4>
        {model.eligibility?.reasons.length ? (
          <ul>
            {model.eligibility.reasons.map((reason, index) => (
              <li key={index}>{reason.replaceAll("_", " ")}</li>
            ))}
          </ul>
        ) : (
          <p>No eligibility reasons reported.</p>
        )}
      </div>
      <details>
        <summary>Evidence and lineage</summary>
        <pre className={styles.json}>
          {JSON.stringify(model.evidence, null, 2)}
        </pre>
      </details>
      {matched ? (
        <section aria-label="Related evaluation" className={styles.evidence}>
          <h4>Related evaluation</h4>
          <RunEvaluation run={matched} />
        </section>
      ) : (
        <p>
          {historyUnavailable
            ? "Related evaluation history is unavailable."
            : "No related evaluation matches both the run and project."}
        </p>
      )}
    </section>
  );
}

const slotName = (model: ModelItem) =>
  model.slot ||
  (model.evidence
    ? model.evidence.target + ":" + model.evidence.entity
    : "Unavailable");
const completedStates = new Set([
  "succeeded",
  "insufficient_data",
  "failed",
  "blocked",
  "cancelled",
]);

export function ModelRegistryTable({
  transport,
  account,
  onSelectModel,
}: {
  transport?: typeof fetch;
  account?: S["AccountView"];
  onSelectModel?: (model: ModelItem) => void;
}) {
  const admin = account?.role === "Admin";
  const [models, setModels] = useState<ModelItem[]>([]);
  const [runs, setRuns] = useState<RunView[]>([]);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [entity, setEntity] = useState<RegistryEntity>("project");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ModelItem | null>(null);
  const [lookupId, setLookupId] = useState("");
  const [loading, setLoading] = useState(admin);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionBusy, setActionBusy] = useState("");
  const write = useRef(false);
  const indexRequest = useRef<AbortController | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const selection = useRef<string | null>(null);
  const selectionGen = useRef(0);
  const detailTrigger = useRef<HTMLElement | null>(null);

  const fetchResource = useCallback(
    async (path: string, options?: RequestInit) => {
      const request = transport || (await getTransport());
      return request(
        new Request(window.location.origin + "/api/v1/ml" + path, options),
      );
    },
    [transport],
  );

  const loadRegistry = useCallback(async () => {
    if (!admin) return;
    indexRequest.current?.abort();
    const controller = new AbortController();
    indexRequest.current = controller;
    setLoading(true);
    setLoadError("");
    try {
      const [index, evaluations] = await Promise.all([
        fetchResource("/registry", { signal: controller.signal }),
        fetchResource("/runs", { signal: controller.signal })
          .then((response) =>
            response.ok ? (response.json() as Promise<RunView[]>) : null,
          )
          .catch(() => null),
      ]);
      if (!index.ok)
        throw new Error(
          apiError(await index.json().catch(() => null), index.status),
        );
      const entries: ModelItem[] = await index.json();
      if (controller.signal.aborted) return;
      setModels(entries);
      setHistoryUnavailable(evaluations === null);
      setRuns(
        evaluations?.filter((run) => completedStates.has(run.status)) ?? [],
      );
    } catch (problem) {
      if (controller.signal.aborted) return;
      setModels([]);
      setRuns([]);
      setDetail(null);
      setLoadError(
        problem instanceof Error ? problem.message : "Registry is unavailable.",
      );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [admin, fetchResource]);
  useEffect(() => {
    void loadRegistry();
    return () => {
      indexRequest.current?.abort();
      detailRequest.current?.abort();
    };
  }, [loadRegistry]);

  const registrationRun =
    runs.find((run) => run.id === selectedRunId) ?? runs[0];
  const registrationEntity = selectedRunId
    ? entity
    : registrationRun?.card.target === "sentiment"
      ? "team"
      : "project";
  function remember(model: ModelItem) {
    setModels((previous) =>
      previous.some((entry) => entry.id === model.id)
        ? previous.map((entry) =>
            entry.id === model.id && entry.revision <= model.revision
              ? model
              : entry,
          )
        : [model, ...previous],
    );
    if (selection.current === model.id) {
      setDetail((previous) =>
        previous?.id === model.id && previous.revision > model.revision
          ? previous
          : model,
      );
      onSelectModel?.(model);
    }
  }
  async function readDetail(id: string, signal?: AbortSignal) {
    const response = await fetchResource(
      "/registry/" + encodeURIComponent(id),
      { signal },
    );
    if (!response.ok)
      throw new Error(
        apiError(await response.json().catch(() => null), response.status),
      );
    const record: ModelItem = await response.json();
    if (record.id !== id)
      throw new Error("The registry returned a different entry.");
    return record;
  }
  function closeDetail() {
    selectionGen.current += 1;
    detailRequest.current?.abort();
    selection.current = null;
    setSelectedId(null);
    setDetail(null);
    setLoadingDetail(false);
    detailTrigger.current?.focus();
    detailTrigger.current = null;
  }
  async function inspect(raw: string, trigger: HTMLElement | null) {
    const id = raw.trim().toLowerCase();
    if (!admin || !id) return;
    detailTrigger.current = trigger;
    selectionGen.current += 1;
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    selection.current = id;
    setSelectedId(id);
    setDetail(null);
    setError("");
    setNotice("");
    setLoadingDetail(true);
    try {
      const record = await readDetail(id, controller.signal);
      if (!controller.signal.aborted) remember(record);
    } catch (problem) {
      if (!controller.signal.aborted)
        setError(
          problem instanceof Error
            ? problem.message
            : "Unable to inspect this registry entry.",
        );
    } finally {
      if (!controller.signal.aborted) setLoadingDetail(false);
    }
  }
  async function register(event: FormEvent) {
    event.preventDefault();
    if (!admin || !registrationRun || loadError || write.current) return;
    write.current = true;
    const startGen = selectionGen.current;
    setActionBusy("register");
    setError("");
    setNotice("");
    try {
      const response = await fetchResource("/registry", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          run_id: registrationRun.id,
          entity: registrationEntity,
        } satisfies S["RegistryInput"]),
      });
      if (!response.ok)
        throw new Error(
          apiError(await response.json().catch(() => null), response.status),
        );
      const record: ModelItem = await response.json();
      if (selectionGen.current === startGen) {
        detailRequest.current?.abort();
        selection.current = record.id;
        setSelectedId(record.id);
        setLoadingDetail(false);
      }
      remember(record);
      setNotice(
        "Registered candidate " +
          record.id.slice(0, 8) +
          " (" +
          record.state +
          ").",
      );
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Failed to register model run.",
      );
    } finally {
      write.current = false;
      setActionBusy("");
    }
  }
  async function evaluate(model: ModelItem) {
    const evidenceDigest =
      model.eligibility?.evidence_digest || model.evidence?.artifact_hash;
    if (!admin || !evidenceDigest || write.current || loading || loadError)
      return;
    write.current = true;
    setActionBusy(model.id);
    setError("");
    setNotice("");
    try {
      const response = await fetchResource(
        "/registry/" + encodeURIComponent(model.id) + "/transitions",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
            "if-match": String(model.revision),
          },
          body: JSON.stringify({
            action: "evaluate",
            head_revision: model.head_revision,
            evidence_digest: evidenceDigest,
            reason: "Evaluation triggered from Model Registry dashboard",
          } satisfies S["RegistryAction"]),
        },
      );
      if (!response.ok) {
        const message = apiError(
          await response.json().catch(() => null),
          response.status,
        );
        if ([409, 412, 428].includes(response.status)) {
          try {
            remember(await readDetail(model.id));
          } catch {
            closeDetail();
            await loadRegistry();
          }
        }
        throw new Error(message);
      }
      const result: S["TransitionResult"] = await response.json();
      setNotice(
        "Model " +
          model.id.slice(0, 8) +
          " evaluated: " +
          result.status +
          " (" +
          result.state +
          ")",
      );
      remember(await readDetail(model.id));
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Failed to evaluate model.",
      );
    } finally {
      write.current = false;
      setActionBusy("");
    }
  }

  if (!admin)
    return (
      <section className="panel">
        <h2>Registered Models</h2>
        <p>Model registry requires Admin in the active organization.</p>
      </section>
    );
  return (
    <section className={"panel " + styles.workspace}>
      <h2>Registered Models</h2>
      <p>
        Inspect registered candidates, slot assignments and eligibility. Serving
        is disabled.
      </p>
      <form
        className={styles.lookup}
        onSubmit={(event) => {
          event.preventDefault();
          void inspect(lookupId, (event.nativeEvent as SubmitEvent).submitter);
        }}
      >
        <label>
          Inspect model UUID{" "}
          <input
            value={lookupId}
            onChange={(event) => setLookupId(event.target.value)}
            aria-label="Inspect model UUID"
          />
        </label>
        <button
          type="submit"
          className="button secondary"
          disabled={!lookupId.trim()}
        >
          Inspect
        </button>
      </form>
      {loadError && (
        <div role="alert">
          <p>{loadError}</p>
          <button
            type="button"
            className="button secondary"
            onClick={() => void loadRegistry()}
          >
            Retry registry
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!loadError && registrationRun && (
        <form
          className={styles.lookup}
          onSubmit={(event) => void register(event)}
        >
          <label>
            Trained Run
            <select
              value={registrationRun.id}
              disabled={Boolean(actionBusy)}
              onChange={(event) => {
                setSelectedRunId(event.target.value);
                setEntity(
                  runs.find((run) => run.id === event.target.value)?.card
                    .target === "sentiment"
                    ? "team"
                    : "project",
                );
              }}
            >
              {runs.map((run) => (
                <option value={run.id} key={run.id}>
                  {run.id.slice(0, 8)} · {String(run.card.target || "unknown")}{" "}
                  · {run.status}
                </option>
              ))}
            </select>
          </label>
          <label>
            Entity
            <select
              value={registrationEntity}
              disabled={Boolean(actionBusy)}
              onChange={(event) => {
                if (!selectedRunId) setSelectedRunId(registrationRun.id);
                setEntity(event.target.value as RegistryEntity);
              }}
            >
              {["project", "milestone", "sprint", "team"].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="button secondary"
            disabled={Boolean(actionBusy)}
          >
            {actionBusy === "register" ? "Registering…" : "Register candidate"}
          </button>
        </form>
      )}
      {loading ? (
        <p role="status">Loading model registry…</p>
      ) : !loadError && !models.length ? (
        <p>No models registered yet.</p>
      ) : null}
      <div className={styles.split}>
        {models.length > 0 && (
          <div
            className="table-scroll"
            role="region"
            aria-label="Registered models"
            tabIndex={0}
          >
            <table>
              <caption>Registered candidates and slots</caption>
              <thead>
                <tr>
                  <th scope="col">Model ID and slot</th>
                  <th scope="col">State</th>
                  <th scope="col">Revision</th>
                  <th scope="col">Created</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {models.map((model) => (
                  <tr key={model.id}>
                    <th scope="row">
                      <button
                        type="button"
                        className="button secondary"
                        aria-label={"Inspect model " + model.id}
                        aria-pressed={selectedId === model.id}
                        onClick={(event) =>
                          void inspect(model.id, event.currentTarget)
                        }
                      >
                        {model.id.slice(0, 8)}
                      </button>
                      <br />
                      {slotName(model)}
                    </th>
                    <td>
                      <StateBadge state={model.state} />
                    </td>
                    <td>r{model.revision}</td>
                    <td>{new Date(model.created_at).toLocaleDateString()}</td>
                    <td>
                      <button
                        type="button"
                        className="button secondary"
                        disabled={
                          Boolean(actionBusy) ||
                          !(
                            model.eligibility?.evidence_digest ||
                            model.evidence?.artifact_hash
                          )
                        }
                        onClick={() => void evaluate(model)}
                      >
                        {actionBusy === model.id ? "Evaluating…" : "Evaluate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {loadingDetail ? (
          <p role="status">Loading registry entry…</p>
        ) : detail ? (
          <EvaluationCard
            model={detail}
            historyUnavailable={historyUnavailable}
            run={runs.find(
              (run) =>
                run.id === detail.run_id &&
                run.project_id === detail.project_id,
            )}
            onClose={closeDetail}
          />
        ) : models.length > 0 && !error ? (
          <p>Choose a registered candidate to inspect its evidence.</p>
        ) : null}
      </div>
    </section>
  );
}

export function GroundTruthForm({
  transport,
  account,
  onRecorded,
}: {
  transport?: typeof fetch;
  account?: S["AccountView"];
  onRecorded?: (res: GroundTruthFeedbackResponse) => void;
}) {
  const [projectId, setProjectId] = useState("");
  const [inferenceId, setInferenceId] = useState("");
  const [metricName, setMetricName] = useState("");
  const [actualValue, setActualValue] = useState<string>("");
  const submitting = useRef(false);
  const attemptRef = useRef<{
    payloadKey: string;
    idempotencyKey: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const executeFetch = useCallback(
    async (path: string, options?: RequestInit): Promise<Response> => {
      const activeTransport = transport || (await getTransport());
      return activeTransport(
        new Request(window.location.origin + path, options),
      );
    },
    [transport],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting.current || account?.role !== "Admin") return;
    setError("");
    setNotice("");

    if (!projectId.trim()) {
      setError("Project ID is required.");
      return;
    }
    if (!metricName.trim()) {
      setError("Metric name is required.");
      return;
    }
    if (actualValue === "" || isNaN(Number(actualValue))) {
      setError("Actual value must be a valid number.");
      return;
    }

    submitting.current = true;
    setBusy(true);
    try {
      const payload: GroundTruthFeedbackRequest = {
        project_id: projectId.trim(),
        inference_id: inferenceId.trim() ? inferenceId.trim() : null,
        metric_name: metricName.trim(),
        actual_value: Number(actualValue),
      };
      const payloadKey = JSON.stringify(payload);
      if (attemptRef.current?.payloadKey !== payloadKey) {
        attemptRef.current = {
          payloadKey,
          idempotencyKey: crypto.randomUUID(),
        };
      }

      const res = await executeFetch("/api/v1/ml/feedback", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": attemptRef.current.idempotencyKey,
        },
        body: payloadKey,
      });

      if (!res.ok) {
        const errPayload = await res.json().catch(() => null);
        throw new Error(apiError(errPayload, res.status));
      }

      attemptRef.current = null;
      const data = (await res.json()) as GroundTruthFeedbackResponse;
      setNotice(
        `Ground truth recorded successfully! ID: ${data.id.slice(0, 8)}… for ${data.metric_name} = ${data.actual_value}`,
      );

      // Reset form fields
      setMetricName("");
      setActualValue("");
      if (onRecorded) onRecorded(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to record ground truth feedback.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <section
      role="region"
      aria-label="Ground truth feedback entry"
      className="panel space-y-4"
    >
      <div>
        <h2 className="text-lg font-semibold ">Record Ground-Truth Feedback</h2>
        <p className="text-xs muted">
          Submit verified post-delivery observations and actual metric values
          for drift monitoring and model calibration. Admin role required.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs p-3 rounded bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
        >
          {error}
        </p>
      )}

      {notice && (
        <p
          role="status"
          className="text-xs p-3 rounded bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
        >
          {notice}
        </p>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block text-xs font-medium  space-y-1">
            <span>Project ID (UUID) *</span>
            <input
              type="text"
              required
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              placeholder="e.g. 00000000-0000-0000-0000-000000000000"
            />
          </label>

          <label className="block text-xs font-medium  space-y-1">
            <span>Inference ID (Optional UUID)</span>
            <input
              type="text"
              value={inferenceId}
              onChange={(e) => setInferenceId(e.target.value)}
              placeholder="Inference log UUID if linked to prediction"
            />
          </label>

          <label className="block text-xs font-medium  space-y-1">
            <span>Metric Name *</span>
            <input
              type="text"
              required
              maxLength={64}
              value={metricName}
              onChange={(e) => setMetricName(e.target.value)}
              placeholder="e.g. actual_delay_days, actual_cost_overrun"
            />
          </label>

          <label className="block text-xs font-medium  space-y-1">
            <span>Actual Value *</span>
            <input
              type="number"
              step="any"
              required
              value={actualValue}
              onChange={(e) => setActualValue(e.target.value)}
              placeholder="e.g. 14.5 or 0.85"
            />
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={busy || account?.role === "Viewer"}
            className="px-4 py-2 text-xs font-semibold rounded bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition-colors shadow-sm"
          >
            {busy ? "Submitting Feedback…" : "Submit Ground-Truth Feedback"}
          </button>
        </div>
      </form>
    </section>
  );
}
