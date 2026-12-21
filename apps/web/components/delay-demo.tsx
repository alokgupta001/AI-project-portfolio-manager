"use client";

import { DelayForecast, type DelayArtifacts } from "./delay-forecast";
import model from "./delay-demo-model.json";
import { StatePanel } from "./ui";

const fixture: DelayArtifacts = model;

export function DelayDemo({ canInspect }: { canInspect: boolean }) {
  if (!canInspect) {
    return (
      <StatePanel title="Delay prediction demo" kind="forbidden">
        Open this page as an Admin in your active organization.
      </StatePanel>
    );
  }
  return (
    <div className="delivery-workspace ml-workspace">
      <section className="panel forecast-heading">
        <h1>Project delay prediction</h1>
        <p>
          Try Ridge regression trained on a separate collection of fictional
          projects.
        </p>
        <p className="muted">
          This practice scenario uses synthetic data. It does not score the
          projects or people in your workspace.
        </p>
      </section>
      <DelayForecast
        runId={fixture.run_id}
        example={fixture.model_card.held_out_case}
        horizonDays={model.horizon_days}
        loadArtifacts={() => Promise.resolve(fixture)}
      />
      <section className="panel" aria-labelledby="delay-evaluation">
        <h2 id="delay-evaluation">How the model performed</h2>
        <p>
          The dataset contains {model.counts.train} training projects,{" "}
          {model.counts.validation} validation projects and {model.counts.test}{" "}
          held-out projects. The simple training average had the lower held-out
          error.
        </p>
        <div
          className="table-scroll"
          role="region"
          aria-label="Model comparison table"
          tabIndex={0}
        >
          <table>
            <caption>Average absolute error in days · lower is better</caption>
            <thead>
              <tr>
                <th scope="col">Method</th>
                <th scope="col">Validation</th>
                <th scope="col">Held-out test</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(model.scores).map(([name, scores]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{scores.validation.toFixed(2)}</td>
                  <td>{scores.test.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">
          Dataset: seeded synthetic fixture · {model.license}
        </p>
        <a className="button secondary" href="/ml">
          Open history & baselines
        </a>
      </section>
    </div>
  );
}
