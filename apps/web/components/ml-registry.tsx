"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";

type S = components["schemas"];
export type RegistryView = S["RegistryView"];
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
  onClose,
}: {
  model: ModelItem;
  onClose?: () => void;
}) {
  const isEligible = model.eligibility?.status === "ELIGIBLE";
  const reasons = model.eligibility?.reasons ?? [];
  const rawDigest =
    model.eligibility?.evidence_digest || model.evidence?.artifact_hash || "";
  const truncatedDigest =
    rawDigest.length > 20 ? `${rawDigest.slice(0, 20)}…` : rawDigest || "None";

  return (
    <div
      role="region"
      aria-label="Model evaluation card"
      className="p-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm mt-4 space-y-4"
    >
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-3">
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Evaluation Details · {model.id.slice(0, 8)}
          </h3>
          <StateBadge state={model.state} />
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            Close ✕
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        {isEligible ? (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            ELIGIBLE ✓
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            BLOCKED ✗
          </div>
        )}
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          Revision: <strong>r{model.revision}</strong> (Head: r
          {model.head_revision})
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800">
          <span className="text-zinc-500 dark:text-zinc-400 block mb-1 font-medium">
            Evidence Digest:
          </span>
          <code className="text-zinc-800 dark:text-zinc-200 break-all">
            {truncatedDigest}
          </code>
        </div>
        <div className="p-3 rounded bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800">
          <span className="text-zinc-500 dark:text-zinc-400 block mb-1 font-medium">
            Run Lineage / Target:
          </span>
          <span className="text-zinc-800 dark:text-zinc-200">
            {model.evidence?.lineage || "standard"} ·{" "}
            {model.evidence?.target || "delay"}
          </span>
        </div>
      </div>

      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-2">
          Eligibility Reasons
        </h4>
        {reasons.length === 0 ? (
          <p className="text-xs text-zinc-600 dark:text-zinc-400 italic">
            No blockers or reasons reported.
          </p>
        ) : (
          <ul className="space-y-1 text-xs">
            {reasons.map((reason, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 text-zinc-700 dark:text-zinc-300"
              >
                <span className="text-rose-500 dark:text-rose-400 mt-0.5">
                  •
                </span>
                <span>{reason.replaceAll("_", " ")}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function ModelRegistryTable({
  transport,
  account,
  onSelectModel,
}: {
  transport?: typeof fetch;
  account?: S["AccountView"];
  onSelectModel?: (model: ModelItem) => void;
}) {
  const [models, setModels] = useState<ModelItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lookupId, setLookupId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  const executeFetch = useCallback(
    async (path: string, options?: RequestInit): Promise<Response> => {
      const activeTransport = transport || (await getTransport());
      return activeTransport(
        new Request(window.location.origin + path, options),
      );
    },
    [transport],
  );

  const loadRegistry = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await executeFetch("/api/v1/ml/registry");
      if (res.ok) {
        const data = (await res.json()) as unknown;
        const list: ModelItem[] = Array.isArray(data)
          ? (data as ModelItem[])
          : // Type assertion for unexpected single or wrapped response
            (data as { items?: ModelItem[] }).items || [data as ModelItem];
        setModels(list);
      } else {
        // GET /api/v1/ml/registry list endpoint may not exist yet on backend
        setModels([]);
      }
    } catch {
      // Gracefully handle missing list endpoint or network disconnect
      setModels([]);
    } finally {
      setLoading(false);
    }
  }, [executeFetch]);

  useEffect(() => {
    void loadRegistry();
  }, [loadRegistry]);

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    if (!lookupId.trim()) return;
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const res = await executeFetch(`/api/v1/ml/registry/${lookupId.trim()}`);
      if (!res.ok) {
        const errPayload = await res.json().catch(() => null);
        throw new Error(apiError(errPayload, res.status));
      }
      const model = (await res.json()) as ModelItem;
      setModels((prev) => {
        const exists = prev.some((m) => m.id === model.id);
        return exists
          ? prev.map((m) => (m.id === model.id ? model : m))
          : [model, ...prev];
      });
      setSelectedId(model.id);
      if (onSelectModel) onSelectModel(model);
      setNotice(`Loaded model ${model.id.slice(0, 8)}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load model by ID",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleEvaluate = async (model: ModelItem) => {
    setActionBusy(model.id);
    setError("");
    setNotice("");
    try {
      const evidenceDigest =
        model.eligibility?.evidence_digest ||
        model.evidence?.artifact_hash ||
        "";

      const res = await executeFetch(
        `/api/v1/ml/registry/${model.id}/transitions`,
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
          }),
        },
      );

      if (!res.ok) {
        const errPayload = await res.json().catch(() => null);
        throw new Error(apiError(errPayload, res.status));
      }

      const result = (await res.json()) as {
        status?: string;
        state?: string;
        action?: string;
      };

      setNotice(
        `Model ${model.id.slice(0, 8)} evaluated: ${result.status ?? "APPLIED"} (${result.state ?? model.state})`,
      );

      // Refresh the model details
      const detailRes = await executeFetch(`/api/v1/ml/registry/${model.id}`);
      if (detailRes.ok) {
        const updated = (await detailRes.json()) as ModelItem;
        setModels((prev) => prev.map((m) => (m.id === model.id ? updated : m)));
        if (selectedId === model.id && onSelectModel) {
          onSelectModel(updated);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to evaluate model");
    } finally {
      setActionBusy(null);
    }
  };

  const selectedModel = models.find((m) => m.id === selectedId) || null;

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Registered Models
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            View model candidates, slot allocations, and evaluate promotion
            eligibility.
          </p>
        </div>
        <form
          onSubmit={(e) => void handleLookup(e)}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
            placeholder="Inspect model UUID…"
            aria-label="Inspect model UUID"
            className="text-xs px-3 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
          />
          <button
            type="submit"
            disabled={loading || !lookupId.trim()}
            className="text-xs px-3 py-1.5 rounded font-medium bg-zinc-800 text-white hover:bg-zinc-700 dark:bg-zinc-700 dark:hover:bg-zinc-600 disabled:opacity-50"
          >
            Inspect
          </button>
        </form>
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

      {loading && models.length === 0 ? (
        <p
          role="status"
          className="text-xs text-zinc-500 dark:text-zinc-400 py-6 text-center"
        >
          Loading model registry…
        </p>
      ) : models.length === 0 ? (
        <div className="text-center py-10 px-4 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/50 dark:bg-zinc-900/50 space-y-2">
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            No models registered yet
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
            Once baseline models are trained in the History & Baselines lab,
            candidates can be registered here for promotion qualification.
          </p>
          <div className="pt-2">
            <a
              href="/ml"
              className="text-xs inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Go to History & baseline lab →
            </a>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800 shadow-sm">
          <table className="w-full text-left text-xs text-zinc-700 dark:text-zinc-300 divide-y divide-zinc-200 dark:divide-zinc-800">
            <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400 uppercase font-semibold">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Model ID
                </th>
                <th scope="col" className="px-4 py-3">
                  Slot
                </th>
                <th scope="col" className="px-4 py-3">
                  State
                </th>
                <th scope="col" className="px-4 py-3">
                  Revision
                </th>
                <th scope="col" className="px-4 py-3">
                  Created
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 bg-white dark:bg-zinc-900">
              {models.map((m) => {
                const isSelected = m.id === selectedId;
                const slotDisplay =
                  m.slot ||
                  (m.evidence?.target
                    ? `${m.evidence.target}:${m.evidence.entity ?? "all"}`
                    : "default");

                return (
                  <tr
                    key={m.id}
                    onClick={() => {
                      const next = isSelected ? null : m.id;
                      setSelectedId(next);
                      if (onSelectModel && next) onSelectModel(m);
                    }}
                    className={`cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors ${
                      isSelected ? "bg-blue-50/50 dark:bg-blue-950/20" : ""
                    }`}
                  >
                    <td className="px-4 py-3 font-mono font-medium text-zinc-900 dark:text-zinc-100">
                      <span title={m.id}>{m.id.slice(0, 8)}…</span>
                    </td>
                    <td className="px-4 py-3">{slotDisplay}</td>
                    <td className="px-4 py-3">
                      <StateBadge state={m.state} />
                    </td>
                    <td className="px-4 py-3 font-mono">r{m.revision}</td>
                    <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400">
                      {new Date(m.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={
                          actionBusy === m.id || account?.role === "Viewer"
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleEvaluate(m);
                        }}
                        className="text-xs px-2.5 py-1 rounded font-medium bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 transition-colors"
                      >
                        {actionBusy === m.id ? "Evaluating…" : "Evaluate"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedModel && (
        <EvaluationCard
          model={selectedModel}
          onClose={() => setSelectedId(null)}
        />
      )}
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

    setBusy(true);
    try {
      const payload: GroundTruthFeedbackRequest = {
        project_id: projectId.trim(),
        inference_id: inferenceId.trim() ? inferenceId.trim() : null,
        metric_name: metricName.trim(),
        actual_value: Number(actualValue),
      };

      const res = await executeFetch("/api/v1/ml/feedback", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errPayload = await res.json().catch(() => null);
        throw new Error(apiError(errPayload, res.status));
      }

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
      setBusy(false);
    }
  };

  return (
    <section
      role="region"
      aria-label="Ground truth feedback entry"
      className="p-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm mt-8 space-y-4"
    >
      <div>
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          Record Ground-Truth Feedback
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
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
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 space-y-1">
            <span>Project ID (UUID) *</span>
            <input
              type="text"
              required
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              placeholder="e.g. 00000000-0000-0000-0000-000000000000"
              className="w-full px-3 py-2 text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </label>

          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 space-y-1">
            <span>Inference ID (Optional UUID)</span>
            <input
              type="text"
              value={inferenceId}
              onChange={(e) => setInferenceId(e.target.value)}
              placeholder="Inference log UUID if linked to prediction"
              className="w-full px-3 py-2 text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </label>

          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 space-y-1">
            <span>Metric Name *</span>
            <input
              type="text"
              required
              maxLength={64}
              value={metricName}
              onChange={(e) => setMetricName(e.target.value)}
              placeholder="e.g. actual_delay_days, actual_cost_overrun"
              className="w-full px-3 py-2 text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </label>

          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 space-y-1">
            <span>Actual Value *</span>
            <input
              type="number"
              step="any"
              required
              value={actualValue}
              onChange={(e) => setActualValue(e.target.value)}
              placeholder="e.g. 14.5 or 0.85"
              className="w-full px-3 py-2 text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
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
