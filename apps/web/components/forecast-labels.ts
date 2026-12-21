import type { components } from "@ppm/contracts/schema";

export type ForecastAvailable = components["schemas"]["ForecastAvailable"];
export type ForecastUnavailable = components["schemas"]["ForecastUnavailable"];
export type MilestoneForecast = ForecastAvailable | ForecastUnavailable;

export const SYNTHETIC_TRAINING_BADGE = "Synthetic training data";
export const UNMEASURED_ACCURACY_COPY =
  "Accuracy on real projects is unmeasured.";

export type ForecastDisplayState =
  | {
      kind: "available";
      probability: number;
      percent: string;
      forecast: ForecastAvailable;
    }
  | {
      kind: "insufficient";
      title: "More project data needed.";
      reason: string;
    }
  | {
      kind: "unavailable";
      title: "Model unavailable.";
      reason: string;
    };

export function isValidProbability(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
  );
}

export function formatProbabilityPercent(value: unknown): string | null {
  if (!isValidProbability(value)) return null;
  return `${Math.round(value * 100)}%`;
}

export function describeForecastState(
  forecast: MilestoneForecast | null | undefined,
): ForecastDisplayState {
  if (!forecast) {
    return {
      kind: "unavailable",
      title: "Model unavailable.",
      reason: "No forecast response was returned for this project.",
    };
  }
  if (forecast.status === "available") {
    const percent = formatProbabilityPercent(forecast.probability);
    if (percent === null) {
      return {
        kind: "unavailable",
        title: "Model unavailable.",
        reason:
          "The returned forecast probability is invalid and cannot be displayed.",
      };
    }
    return {
      kind: "available",
      probability: forecast.probability,
      percent,
      forecast,
    };
  }
  if (forecast.status === "insufficient") {
    return {
      kind: "insufficient",
      title: "More project data needed.",
      reason: forecast.reason,
    };
  }
  return {
    kind: "unavailable",
    title: "Model unavailable.",
    reason: forecast.reason,
  };
}

export function formatGeneratedAtWithTimezone(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return date.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });
  } catch {
    return date.toISOString();
  }
}

export type ForecastFeatureItem = {
  key: string;
  label: string;
  value: string;
};

export function formatForecastFeatures(
  features: Record<string, number>,
): ForecastFeatureItem[] {
  const items: ForecastFeatureItem[] = [];
  if (Object.hasOwn(features, "days_remaining")) {
    const v = features.days_remaining;
    items.push({
      key: "days_remaining",
      label: "Days until due",
      value: Number.isFinite(v) ? `${v} ${v === 1 ? "day" : "days"}` : "—",
    });
  }
  if (Object.hasOwn(features, "overdue_work")) {
    const v = features.overdue_work;
    items.push({
      key: "overdue_work",
      label: "Overdue open work",
      value: Number.isFinite(v) ? `${v} ${v === 1 ? "item" : "items"}` : "—",
    });
  }
  if (Object.hasOwn(features, "blocked_work")) {
    const v = features.blocked_work;
    items.push({
      key: "blocked_work",
      label: "Blocked open work",
      value: Number.isFinite(v) ? `${v} ${v === 1 ? "item" : "items"}` : "—",
    });
  }
  if (Object.hasOwn(features, "completion_fraction")) {
    const v = features.completion_fraction;
    items.push({
      key: "completion_fraction",
      label: "Work completed",
      value:
        Number.isFinite(v) && v >= 0 && v <= 1
          ? `${Math.round(v * 100)}%`
          : "Unavailable",
    });
  }
  if (Object.hasOwn(features, "critical")) {
    const v = features.critical;
    items.push({
      key: "critical",
      label: "Critical milestone",
      value: Number.isFinite(v) ? (v ? "Yes" : "No") : "—",
    });
  }
  return items;
}

export function formatEvaluationSummary(forecast: ForecastAvailable): string {
  const parts: string[] = [];
  if (
    Number.isFinite(forecast.model_brier) &&
    Number.isFinite(forecast.baseline_brier)
  ) {
    parts.push(
      `Brier loss ${forecast.model_brier.toFixed(3)} versus ${forecast.baseline_brier.toFixed(3)} for the constant baseline.`,
    );
  }
  if (
    Number.isFinite(forecast.train_size) &&
    Number.isFinite(forecast.test_size)
  ) {
    parts.push(
      `Fit on ${forecast.train_size} fictional projects and evaluated on ${forecast.test_size} later fictional projects.`,
    );
  }
  parts.push(`Model ${forecast.model_version}.`);
  parts.push("Lower is better.");
  parts.push(UNMEASURED_ACCURACY_COPY);
  return parts.join(" ");
}
