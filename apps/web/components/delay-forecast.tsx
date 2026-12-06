"use client";

import { useState, type FormEvent } from "react";
import { Button, Field } from "./ui";

export type DelayCase = {
  entity_id: string;
  forecast_date: string;
  label_available_at: string;
  evidence_ref: string;
  features: Record<string, number | null>;
  predicted_delay_days: number;
  baseline_delay_days: number;
  actual_delay_days: number;
  absolute_error_days: number;
};

export type DelayArtifacts = {
  run_id: string;
  model_card: { target: string; lineage: string; held_out_case: DelayCase };
  artifacts: {
    coefficients: { ridge: { coef: number[]; intercept: number } };
    preprocessing: {
      ridge: {
        statistics: number[];
        indicator_features: number[];
        scale: number[];
        mean: number[];
      };
    };
  };
};

// Order defined by FEATURES in the ML observation schema.
const featureOrder = [
  "velocity",
  "bugs",
  "scope_change",
  "spend_ratio",
  "dependencies",
  "allocation_percent",
] as const;

function predict(bundle: DelayArtifacts, bugs: number): number {
  const fit = bundle.artifacts.coefficients.ridge;
  const prep = bundle.artifacts.preprocessing.ridge;
  const source = bundle.model_card.held_out_case.features;
  const estimate = (values: DelayCase["features"]) => {
    const raw = featureOrder.map((name) => values[name]);
    const imputed = raw.map((value, index) => value ?? prep.statistics[index]);
    const transformed = [
      ...imputed,
      ...prep.indicator_features.map((index) => Number(raw[index] == null)),
    ];
    if (transformed.length !== fit.coef.length) {
      throw new Error("This saved run has an incompatible feature layout.");
    }
    return transformed.reduce(
      (sum, value, index) =>
        sum +
        ((value - prep.mean[index]) / prep.scale[index]) * fit.coef[index],
      fit.intercept,
    );
  };
  const reference = estimate(source);
  const result = estimate({ ...source, bugs });
  if (
    !Number.isFinite(reference) ||
    !Number.isFinite(result) ||
    Math.abs(reference - bundle.model_card.held_out_case.predicted_delay_days) >
      1e-8
  ) {
    throw new Error(
      "The fitted model could not reproduce the saved prediction.",
    );
  }
  return result;
}

export function DelayForecast({
  runId,
  example,
  horizonDays,
  loadArtifacts,
}: {
  runId: string;
  example: DelayCase;
  horizonDays: number;
  loadArtifacts: () => Promise<DelayArtifacts>;
}) {
  const [bugs, setBugs] = useState(String(example.features.bugs ?? ""));
  const [result, setResult] = useState<{ bugs: number; delay: number } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const values = [
    {
      name: "Ridge predicted",
      days: example.predicted_delay_days,
      color: "var(--accent)",
    },
    {
      name: "Training mean",
      days: example.baseline_delay_days,
      color: "var(--dashboard-unknown)",
    },
    {
      name: "Eventual actual",
      days: example.actual_delay_days,
      color: "var(--dashboard-amber)",
    },
  ];
  const chartMax = Math.max(1, ...values.map((value) => value.days));

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const count = Number(bugs);
    if (!bugs || !Number.isInteger(count) || count < 0 || count > 20) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const bundle = await loadArtifacts();
      if (
        bundle.run_id !== runId ||
        bundle.model_card.target !== "delay" ||
        bundle.model_card.lineage !== "synthetic"
      ) {
        throw new Error(
          "This run is unavailable for the synthetic delay demo.",
        );
      }
      setResult({ bugs: count, delay: predict(bundle, count) });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The saved model is unavailable.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="forecast-grid">
      <section
        className="panel dashboard-card forecast-case"
        aria-label="Held-out delay example"
      >
        <h2>Separate synthetic historical case</h2>
        <p className="muted">
          {example.entity_id} · Forecast date{" "}
          {example.forecast_date.slice(0, 10)} · Outcome available{" "}
          {example.label_available_at.slice(0, 10)}
        </p>
        <dl className="forecast-bars">
          {values.map(({ name, days, color }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                <span aria-hidden="true">
                  <i
                    style={{
                      width: `${(Math.max(0, days) / chartMax) * 100}%`,
                      background: color,
                    }}
                  />
                </span>
                <strong>
                  {days.toFixed(name === "Eventual actual" ? 0 : 2)} days
                </strong>
              </dd>
            </div>
          ))}
        </dl>
        <p>
          Ridge predicted {example.predicted_delay_days.toFixed(2)} days.
          Eventual actual {example.actual_delay_days} days. Absolute error{" "}
          {example.absolute_error_days.toFixed(2)} days.
        </p>
        <p className="muted">
          Outcome reference <code>{example.evidence_ref}</code>
        </p>
      </section>
      <section
        className="panel dashboard-card forecast-scenario"
        aria-labelledby="forecast-scenario-title"
      >
        <h2 id="forecast-scenario-title">Try the trained model</h2>
        <p>
          Change the bug count for a practice scenario. The other inputs stay at
          their historical values.
        </p>
        <form onSubmit={(event) => void run(event)}>
          <Field label="Open bugs">
            <input
              type="number"
              min={0}
              max={20}
              step={1}
              required
              value={bugs}
              disabled={busy}
              onChange={(event) => {
                setBugs(event.target.value);
                setResult(null);
              }}
            />
          </Field>
          <Button type="submit" disabled={busy}>
            {busy ? "Calculating…" : "Predict delay"}
          </Button>
        </form>
        {error && <p role="alert">{error}</p>}
        {result && (
          <p className="forecast-result" role="status">
            <strong>{Math.max(0, result.delay).toFixed(2)} days</strong>
            <span>
              Estimated delay for {result.bugs} open{" "}
              {result.bugs === 1 ? "bug" : "bugs"}.
            </span>
            {result.delay < 0 && (
              <small>
                The raw Ridge estimate was negative and is shown as zero days
                late.
              </small>
            )}
          </p>
        )}
        <p className="muted">
          Synthetic inputs · {horizonDays}-day horizon · Runs locally from the
          saved Ridge fit.
        </p>
      </section>
    </div>
  );
}
