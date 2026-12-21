"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { RecordSelect } from "./record-select";
import styles from "./models.module.css";
import { apiError } from "./api-error";
type S = components["schemas"];
type History = S["MLHistoryView"];
type Dataset = S["DatasetView"];
type Run = S["RunView"];

export function ModelsNavigation({
  current,
}: {
  current: "history" | "registry";
}) {
  return (
    <nav aria-label="History and model registry" className={styles.navigation}>
      <a
        href="/ml"
        className="button secondary"
        aria-current={current === "history" ? "page" : undefined}
      >
        History
      </a>
      <a
        href="/ml/registry"
        className="button secondary"
        aria-current={current === "registry" ? "page" : undefined}
      >
        Model registry
      </a>
    </nav>
  );
}

function fields(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
const measure = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const printed = (value: unknown) => measure(value)?.toFixed(4) ?? "Unavailable";
const words = (value: unknown) =>
  typeof value === "string" && value ? value : "Unavailable";
const candidateName = (name: string) => name.replaceAll("_", " ");

export function RunEvaluation({ run }: { run: Run }) {
  const card = run.card;
  const target = words(card.target);
  const regression = target === "delay" || target === "overrun";
  const classification = ["risk", "failure", "sentiment"].includes(target);
  const key = regression ? "mae" : classification ? "brier" : "";
  const metric =
    target === "delay"
      ? "MAE (days)"
      : target === "overrun"
        ? "MAE (percentage points)"
        : classification
          ? "Brier score"
          : "Metric unavailable";
  const rows = Object.entries(fields(card.candidates)).map(([name, entry]) => ({
    name,
    validation: fields(fields(entry).validation),
    test: fields(fields(entry).test),
  }));
  // The pipeline uses constant_mean or constant_prior and records the actual
  // held-out baseline value. Require both sources to agree before labeling it.
  const reference = fields(card.baseline_comparison);
  const baseline = rows.find(
    (row) => row.name === (regression ? "constant_mean" : "constant_prior"),
  );
  const baselineLoss = measure(baseline?.test[key]);
  const boundBaseline =
    reference.metric === key &&
    baselineLoss !== null &&
    baselineLoss === measure(reference.baseline)
      ? baseline
      : undefined;
  const selected = rows.find((row) => row.name === card.selected);
  const baselineValidation = measure(boundBaseline?.validation[key]);
  const selectedValidation = measure(selected?.validation[key]);
  const comparison =
    boundBaseline &&
    selected &&
    boundBaseline !== selected &&
    baselineValidation !== null &&
    selectedValidation !== null &&
    baselineValidation >= 0 &&
    selectedValidation >= 0
      ? [
          {
            label: "Baseline · " + candidateName(boundBaseline.name),
            value: baselineValidation,
          },
          {
            label: "Validation-selected · " + candidateName(selected.name),
            value: selectedValidation,
          },
        ]
      : null;
  const scale =
    Math.max(0, ...(comparison?.map((entry) => entry.value) ?? [])) || 1;
  const counts = fields(card.counts);
  const reasons = Array.isArray(card.reasons)
    ? card.reasons.filter((item): item is string => typeof item === "string")
    : [];
  const limits = Array.isArray(card.limitations)
    ? card.limitations.filter(
        (item): item is string => typeof item === "string",
      )
    : [];
  return (
    <div className={styles.evidence}>
      <dl className={styles.facts}>
        <div>
          <dt>Target</dt>
          <dd>{target}</dd>
        </div>
        <div>
          <dt>Data lineage</dt>
          <dd>{words(card.lineage)}</dd>
        </div>
        <div>
          <dt>Project</dt>
          <dd>
            <code>{run.project_id}</code>
          </dd>
        </div>
        <div>
          <dt>Dataset</dt>
          <dd>
            <code>{run.dataset_id}</code>
          </dd>
        </div>
      </dl>
      <p>
        Samples · Training {measure(counts.train) ?? "Unavailable"} · Validation{" "}
        {measure(counts.validation) ?? "Unavailable"} · Held-out{" "}
        {measure(counts.test) ?? "Unavailable"}
      </p>
      {reasons.length > 0 && (
        <ul>
          {reasons.map((reason, index) => (
            <li key={index}>{reason}</li>
          ))}
        </ul>
      )}
      {comparison ? (
        <section
          className={styles.comparison}
          aria-label="Validation comparison"
        >
          <h4>Validation comparison</h4>
          <p>{metric} · Lower is better</p>
          {comparison.map((entry) => (
            <div className={styles.barRow} key={entry.label}>
              <p>
                <span>{entry.label}</span>
                <strong>{entry.value.toFixed(4)}</strong>
              </p>
              <div className={styles.track} aria-hidden="true">
                <span style={{ width: (entry.value / scale) * 100 + "%" }} />
              </div>
            </div>
          ))}
        </section>
      ) : rows.length > 0 ? (
        <p>
          Comparable baseline and selected candidate evidence is unavailable.
          The table shows the reported candidates.
        </p>
      ) : null}
      {rows.length > 0 && (
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Model comparison table"
        >
          <table>
            <caption>
              Model comparison · {metric} · Selection uses validation. Held-out
              test results are evaluation only.
            </caption>
            <thead>
              <tr>
                <th scope="col">Candidate</th>
                <th scope="col">Validation</th>
                <th scope="col">Held-out test</th>
                <th scope="col">Test PR-AUC</th>
                <th scope="col">Test recall at .5</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.name}>
                  <th scope="row">
                    {candidateName(row.name)}
                    {row === selected ? " (selected on validation)" : ""}
                  </th>
                  <td>{printed(row.validation[key])}</td>
                  <td>{printed(row.test[key])}</td>
                  <td>{printed(row.test.pr_auc)}</td>
                  <td>{printed(row.test.recall)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {limits.length > 0 && (
        <details>
          <summary>Training and release limits</summary>
          <ul>
            {limits.map((limit, index) => (
              <li key={index}>{limit}</li>
            ))}
          </ul>
        </details>
      )}
      {run.project_id && (
        <a
          className="button secondary"
          href={
            "/projects/" + encodeURIComponent(run.project_id) + "/forecasts"
          }
        >
          Project forecasts
        </a>
      )}
    </div>
  );
}

export function ML({
  account,
  transport,
}: {
  account: S["AccountView"];
  transport: typeof fetch;
}) {
  const [histories, setHistories] = useState<History[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [project, setProject] = useState("");
  const [history, setHistory] = useState("");
  const [dataset, setDataset] = useState("");
  const [target, setTarget] = useState<S["DatasetInput"]["target"]>("delay");
  const [source, setSource] = useState("");
  const [trainEnd, setTrainEnd] = useState("2025-03-01");
  const [validationEnd, setValidationEnd] = useState("2025-07-01");
  const [cutoff, setCutoff] = useState("2025-12-31");
  const [horizon, setHorizon] = useState(30);
  const [active, setActive] = useState<Run | null>(null);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [readingRun, setReadingRun] = useState(false);
  const [registryEntity, setRegistryEntity] = useState<
    "project" | "milestone" | "sprint" | "team"
  >("project");
  const runRequest = useRef(0);
  const [runStatusError, setRunStatusError] = useState("");
  const acting = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const admin = account.role === "Admin";
  const api = useCallback(
    async <T,>(path: string, method = "GET", body?: unknown): Promise<T> => {
      const result = await transport(
        new Request(window.location.origin + "/api/v1/ml" + path, {
          method,
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      if (!result.ok)
        throw new Error(
          apiError(await result.json().catch(() => null), result.status),
        );
      return result.json();
    },
    [transport],
  );
  const refresh = useCallback(async () => {
    const [h, d, r] = await Promise.all([
      api<History[]>("/histories"),
      api<Dataset[]>("/datasets"),
      api<Run[]>("/runs"),
    ]);
    setHistories(h);
    setDatasets(d);
    setRuns(r);
  }, [api]);
  useEffect(() => {
    if (!admin) {
      setLoading(false);
      return;
    }
    void refresh()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [admin, refresh]);
  useEffect(() => {
    if (!active || !["queued", "running"].includes(active.status)) return;
    let current = true;
    const request = runRequest.current;
    const id = setTimeout(() => {
      void api<Run>(`/runs/${active.id}`)
        .then((run) => {
          if (!current || request !== runRequest.current) return;
          if (run.id !== active.id)
            throw new Error("The server returned a different evaluation run.");
          setActive(run);
        })
        .catch((problem: unknown) => {
          if (current && request === runRequest.current)
            setRunStatusError(
              problem instanceof Error
                ? problem.message
                : "The run status is unavailable.",
            );
        });
    }, 1500);
    return () => {
      current = false;
      clearTimeout(id);
    };
  }, [active, api]);
  async function action(work: () => Promise<void>, reload = true) {
    if (acting.current) return;
    acting.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
      if (reload) await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      acting.current = false;
      setBusy(false);
    }
  }
  const selected = datasets.find((d) => d.id === dataset);
  useEffect(
    () => () => {
      runRequest.current += 1;
    },
    [],
  );
  async function inspectRun(id: string) {
    const request = ++runRequest.current;
    setSelectedRunId(id);
    setActive(null);
    setError("");
    setRunStatusError("");
    setReadingRun(Boolean(id));
    if (!id) return;
    try {
      const run = await api<Run>("/runs/" + encodeURIComponent(id));
      if (request !== runRequest.current) return;
      if (run.id !== id)
        throw new Error("The server returned a different evaluation run.");
      setActive(run);
    } catch (problem) {
      if (request === runRequest.current)
        setError(
          problem instanceof Error
            ? problem.message
            : "The evaluation is unavailable.",
        );
    } finally {
      if (request === runRequest.current) setReadingRun(false);
    }
  }
  return (
    <div className={"delivery-workspace ml-workspace " + styles.workspace}>
      <section className="panel">
        <h1>History & baseline lab</h1>
        <ModelsNavigation current="history" />
        <p>
          Import dated evidence, freeze a dataset, and inspect a reproducible
          CPU baseline. Forecast serving belongs to Sprint 13.
        </p>
        <p className="muted">
          Synthetic metrics are demonstration only. Genuine labels and live
          connector acceptance are unavailable until supplied and verified.
          Broad AI accuracy AT17 remains BLOCKED.
        </p>
        <div className="actions">
          <a className="button secondary" href="/integrations">
            Review connections, source history & conflicts →
          </a>
          {admin && (
            <a className="button secondary" href="/ml/delay">
              Try delay prediction
            </a>
          )}
        </div>
        {admin && (
          <p className="muted">
            The separate delay demo uses synthetic data and has independent
            evaluation results.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {loading && <p role="status">Loading local research…</p>}
        {!admin && (
          <p role="alert">
            History and baseline research requires Admin in the active
            organization.
          </p>
        )}
        {admin && (
          <button disabled={busy} onClick={() => void action(refresh, false)}>
            Refresh lab
          </button>
        )}
      </section>
      {admin && (
        <>
          <section className="panel">
            <h2>1. Import history</h2>
            <p>
              Use aggregate numeric observations and genuine outcome facts from
              an authorized project. No raw notes or AI outputs. Each import
              creates an immutable version. Public real datasets require a
              separate license and target review.
            </p>
            <RecordSelect
              transport={transport}
              kind="projects"
              label="History project"
              name="history-project"
              value={project}
              onChange={setProject}
            />
            <label>
              Outcome target
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value as typeof target)}
              >
                {["delay", "overrun", "risk", "failure", "sentiment"].map(
                  (t) => (
                    <option key={t}>{t}</option>
                  ),
                )}
              </select>
            </label>
            <button
              disabled={busy || !project}
              onClick={() =>
                void action(async () => {
                  const template = await api<{ history: unknown }>(
                    `/template?project_id=${project}&target=${target}`,
                  );
                  setSource(JSON.stringify(template.history, null, 2));
                  setNotice(
                    "Loaded 90 synthetic fixture records. Inspect or replace the JSON before importing.",
                  );
                })
              }
            >
              Load synthetic example
            </button>
            <label>
              History import JSON
              <textarea
                aria-label="History import JSON"
                rows={9}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Load the example for the schema, or paste authorized numeric history."
              />
            </label>
            <button
              disabled={busy || !source}
              onClick={() =>
                void action(async () => {
                  const imported = await api<History>(
                    "/histories",
                    "POST",
                    JSON.parse(source),
                  );
                  setHistory(imported.id);
                  setNotice(
                    `Imported version ${imported.version}; ${imported.manifest.lineage} lineage.`,
                  );
                })
              }
            >
              Import history version
            </button>
            <h3>History versions</h3>
            {!histories.length && (
              <p>
                No historical outcomes imported. Real model evaluation is
                unavailable.
              </p>
            )}
            <div
              className="table-scroll"
              tabIndex={0}
              role="region"
              aria-label="History versions table"
            >
              <table>
                <caption>History provenance and permission status</caption>
                <thead>
                  <tr>
                    <th>Name/version</th>
                    <th>Lineage</th>
                    <th>Labels</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {histories.map((h) => (
                    <tr key={h.id}>
                      <td>
                        {h.name} v{h.version}
                      </td>
                      <td>{String(h.manifest.lineage)}</td>
                      <td>{String(h.manifest.label_verification)}</td>
                      <td>{h.withdrawn ? "Withdrawn" : "Active"}</td>
                      <td>
                        <button
                          disabled={busy || h.withdrawn}
                          onClick={() =>
                            void action(async () => {
                              await api(
                                `/histories/${h.id}/withdraw`,
                                "POST",
                                {},
                              );
                              runRequest.current += 1;
                              setSelectedRunId("");
                              setReadingRun(false);
                              setActive(null);
                              setNotice(
                                "History withdrawn. Dataset builds, runs and artifact access now reject its descendants.",
                              );
                            })
                          }
                        >
                          Withdraw {h.name} v{h.version}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel">
            <h2>2. Freeze an as-of dataset</h2>
            <label>
              History version
              <select
                value={history}
                onChange={(e) => setHistory(e.target.value)}
              >
                <option value="">Select history</option>
                {histories
                  .filter((h) => !h.withdrawn)
                  .map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} v{h.version} · {String(h.manifest.lineage)}
                    </option>
                  ))}
              </select>
            </label>
            <div className="form-grid">
              <label>
                Train boundary
                <input
                  type="date"
                  value={trainEnd}
                  onChange={(e) => setTrainEnd(e.target.value)}
                />
              </label>
              <label>
                Validation boundary
                <input
                  type="date"
                  value={validationEnd}
                  onChange={(e) => setValidationEnd(e.target.value)}
                />
              </label>
              <label>
                As-of cutoff
                <input
                  type="date"
                  value={cutoff}
                  onChange={(e) => setCutoff(e.target.value)}
                />
              </label>
              <label>
                Horizon (days)
                <input
                  type="number"
                  min={1}
                  max={366}
                  value={horizon}
                  onChange={(e) => setHorizon(Number(e.target.value))}
                />
              </label>
            </div>
            <p>
              Labels must be known by each boundary and outcomes must fall
              inside the horizon. Entities spanning splits are purged. Missing
              outcomes produce an explicit insufficient-data state.
            </p>
            <button
              disabled={busy || !history}
              onClick={() =>
                void action(async () => {
                  const d = await api<Dataset>("/datasets", "POST", {
                    history_id: history,
                    target,
                    horizon_days: horizon,
                    train_end: `${trainEnd}T00:00:00Z`,
                    validation_end: `${validationEnd}T00:00:00Z`,
                    cutoff: `${cutoff}T00:00:00Z`,
                  });
                  setDataset(d.id);
                  setNotice(`Dataset frozen: ${d.manifest.eligibility}.`);
                })
              }
            >
              Build dataset version
            </button>
            <label>
              Dataset version
              <select
                value={dataset}
                onChange={(e) => setDataset(e.target.value)}
              >
                <option value="">Select dataset</option>
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {String(d.manifest.target)} · {String(d.manifest.lineage)} ·{" "}
                    {d.digest.slice(0, 10)} · {String(d.manifest.eligibility)}
                  </option>
                ))}
              </select>
            </label>
            {selected && (
              <>
                <p>
                  Eligibility:{" "}
                  <strong>{String(selected.manifest.eligibility)}</strong> ·
                  Entity overlap: {String(selected.manifest.entity_overlap)}
                </p>
                <details>
                  <summary>Dataset manifest, splits & provenance</summary>
                  <pre
                    style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                  >
                    {JSON.stringify(selected.manifest, null, 2)}
                  </pre>
                </details>
              </>
            )}
          </section>
          <section className="panel">
            <h2>3. Run & review a baseline</h2>
            <p>
              Constant baseline, regularized linear model and 32-tree Random
              Forest. One CPU thread, fixed seed, training-only imputation. No
              AI API calls or model downloads.
            </p>
            <button
              disabled={busy || !dataset}
              onClick={() =>
                void action(async () => {
                  const request = runRequest.current;
                  const run = await api<Run>("/runs", "POST", {
                    dataset_id: dataset,
                  });
                  if (request === runRequest.current) {
                    runRequest.current += 1;
                    setSelectedRunId(run.id);
                    setReadingRun(false);
                    setRunStatusError("");
                    setActive(run);
                  }
                  setNotice("Baseline queued in the existing worker.");
                })
              }
            >
              Run CPU baseline
            </button>
            <div className={styles.split}>
              <div className={styles.picker}>
                <h3>Evaluation runs</h3>
                {!runs.length && <p>No baseline runs yet.</p>}
                <label>
                  Saved model card
                  <select
                    value={selectedRunId}
                    onChange={(event) => void inspectRun(event.target.value)}
                  >
                    <option value="">Select run</option>
                    {runs.map((run) => (
                      <option key={run.id} value={run.id}>
                        {run.id.slice(0, 8)} · {run.status} ·{" "}
                        {words(run.card.target)} · {words(run.card.lineage)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {readingRun && <p role="status">Loading evaluation run…</p>}
              {(runStatusError || (!active && error)) &&
                selectedRunId &&
                !readingRun && (
                  <button
                    type="button"
                    onClick={() => void inspectRun(selectedRunId)}
                  >
                    Retry run status
                  </button>
                )}
              {!readingRun && !active && (
                <p>Select an evaluation run to inspect its evidence.</p>
              )}
              {active && (
                <div
                  role="region"
                  aria-label="Model card"
                  className={styles.evidence + " " + styles.runDetail}
                >
                  <h3>Model card · {active.status}</h3>
                  <p role="status">
                    {runStatusError
                      ? "Run status could not be refreshed."
                      : ["queued", "running"].includes(active.status)
                        ? "Waiting for local worker evaluation…"
                        : `Eligibility: ${active.card.eligibility}`}
                  </p>
                  {runStatusError && <p role="alert">{runStatusError}</p>}
                  {active.card.lineage === "synthetic" && (
                    <p>
                      <strong>
                        SYNTHETIC DEMO ONLY — these metrics are not real-world
                        evidence.
                      </strong>
                    </p>
                  )}
                  <p>
                    {String(
                      active.card.promotion ||
                        "Promotion blocked pending evaluation and Sprint 13",
                    )}
                  </p>
                  {active.card.repeat_matches_previous != null && (
                    <p>
                      Reproduction matches previous result:{" "}
                      {String(active.card.repeat_matches_previous)}
                    </p>
                  )}
                  <RunEvaluation run={active} />
                  <details>
                    <summary>Metrics, lineage & limitations</summary>
                    <pre
                      style={{
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {JSON.stringify(active.card, null, 2)}
                    </pre>
                  </details>
                  <div className="actions">
                    <button
                      disabled={busy || active.status === "queued"}
                      onClick={() =>
                        void action(async () => {
                          const output = await api(
                            `/runs/${active.id}/artifacts`,
                          );
                          const url = URL.createObjectURL(
                            new Blob([JSON.stringify(output, null, 2)], {
                              type: "application/json",
                            }),
                          );
                          const link = document.createElement("a");
                          link.href = url;
                          link.download = `baseline-${active.id}.json`;
                          link.click();
                          URL.revokeObjectURL(url);
                        })
                      }
                    >
                      Download model card & artifacts
                    </button>
                    {!["queued", "running"].includes(active.status) && (
                      <>
                        <label>
                          Registry entity{" "}
                          <select
                            value={registryEntity}
                            disabled={busy}
                            onChange={(e) =>
                              setRegistryEntity(
                                e.target.value as
                                  "project" | "milestone" | "sprint" | "team",
                              )
                            }
                          >
                            <option value="project">project</option>
                            <option value="milestone">milestone</option>
                            <option value="sprint">sprint</option>
                            <option value="team">team</option>
                          </select>
                        </label>
                        <button
                          disabled={busy}
                          onClick={() =>
                            void action(async () => {
                              const entity = registryEntity;
                              const registered = await api<{
                                id: string;
                                state: string;
                              }>("/registry", "POST", {
                                run_id: active.id,
                                entity,
                              });
                              setNotice(
                                `Registered candidate ${registered.id.slice(0, 8)} (${registered.state}). Open Model registry to inspect.`,
                              );
                            })
                          }
                        >
                          Register in Model Registry
                        </button>
                      </>
                    )}
                    <a className="button secondary" href="/ml/registry">
                      Open Model Registry
                    </a>
                  </div>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
