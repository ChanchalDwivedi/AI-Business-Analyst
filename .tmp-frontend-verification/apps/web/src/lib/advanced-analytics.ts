import type { Dataset } from "@ai-business-analyst/shared";
import { numericValue } from "./dashboards";

export type AnalyticsOptions = { measure: number; date?: number; compare?: number; group?: number; horizon: number };
export type AnalyticsEvidence = { id: string; label: string; detail: string };
export type AnalyticsResult = { evidence: AnalyticsEvidence[]; limitations: string[] };

const display = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 6 });
const fmt = (value: number) => !Number.isFinite(value) ? "unavailable"
  : Math.abs(value) >= 1e12 || (value !== 0 && Math.abs(value) < 0.00001) ? value.toExponential(4) : display.format(value);
const mean = (values: number[]) => values.reduce((total, value) => total + value / values.length, 0);
const magnitude = (values: number[]) => Math.max(1, ...values.map(Math.abs));
const sumSquares = (values: number[]) => values.reduce((total, value) => total + value * value, 0);

function cellNumber(value: string | undefined) {
  return value === undefined ? undefined : numericValue(value);
}

function quantile(sorted: number[], fraction: number) {
  const index = (sorted.length - 1) * fraction;
  const lower = Math.floor(index);
  const weight = index - lower;
  return sorted[lower] * (1 - weight) + (sorted[Math.ceil(index)] ?? sorted[lower]) * weight;
}

function monthIndex(value: string | undefined) {
  const text = value?.trim() ?? "";
  const date = text.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}(?:$|[T ]\d{2}:\d{2})/.test(text)) return undefined;
  const timestamp = Date.parse(text);
  if (!Number.isFinite(timestamp) || new Date(date).toISOString().slice(0, 10) !== date) return undefined;
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}

function monthLabel(index: number) {
  return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
}

function pearson(left: number[], right: number[]) {
  const magnitudeOfLeft = magnitude(left);
  const magnitudeOfRight = magnitude(right);
  const x = left.map((value) => value / magnitudeOfLeft);
  const y = right.map((value) => value / magnitudeOfRight);
  const cx = mean(x);
  const cy = mean(y);
  const dx = x.map((value) => value - cx);
  const dy = y.map((value) => value - cy);
  const denominator = Math.sqrt(sumSquares(dx) * sumSquares(dy));
  return denominator > 0
    ? Math.max(-1, Math.min(1, dx.reduce((total, value, index) => total + value * dy[index], 0) / denominator))
    : undefined;
}

function analyzeTime(
  observations: { value: number; month: number | undefined; group: string }[],
  options: AnalyticsOptions, add: (id: string, label: string, detail: string) => void, limitations: string[],
) {
  const buckets = new Map<number, typeof observations>();
  for (const entry of observations) {
    if (entry.month === undefined) continue;
    const entries = buckets.get(entry.month) ?? [];
    entries.push(entry);
    buckets.set(entry.month, entries);
  }
  const months = [...buckets.keys()].sort((a, b) => a - b);
  const dated = [...buckets.values()].reduce((total, bucket) => total + bucket.length, 0);
  if (dated < observations.length) limitations.push(`${observations.length - dated} numeric rows had missing or invalid ISO dates and were excluded from time analysis.`);
  if (months.length < 2) {
    limitations.push("Time comparisons and trends require at least two observed months.");
    return;
  }

  const first = months[0];
  const latest = months.at(-1)!;
  const monthly = months.map((month) => mean(buckets.get(month)!.map(({ value }) => value)));
  const current = monthly.at(-1)!;
  const priorRows = buckets.get(latest - 1);
  if (priorRows) {
    const previous = mean(priorRows.map(({ value }) => value));
    const relative = previous !== 0 ? 100 * ((current - previous) / previous) : NaN;
    add("period", "Month-over-month performance", `Mean ${fmt(current)} in ${monthLabel(latest)} versus ${fmt(previous)} in ${monthLabel(latest - 1)}. Change = current minus prior = ${fmt(current - previous)}; growth = change divided by prior × 100 = ${fmt(relative)}% (a zero base has no growth rate).`);
    if (options.group !== undefined) {
      const latestRows = buckets.get(latest)!;
      const changes = new Map<string, number>();
      for (const [rows, direction] of [[latestRows, 1], [priorRows, -1]] as const) {
        for (const entry of rows) changes.set(entry.group, (changes.get(entry.group) ?? 0) + direction * entry.value / rows.length);
      }
      const largest = [...changes].filter(([, change]) => Number.isFinite(change))
        .sort(([, a], [, b]) => Math.abs(b) - Math.abs(a)).slice(0, 3);
      if (largest.length) add("drivers", "Root-cause investigation candidates", `Largest contributors to the monthly mean change: ${largest.map(([name, change]) => `${name} (${fmt(change)})`).join(", ")}. Contribution = group sum divided by total numeric rows for each month, then latest minus prior. Inspect shifts in group mix and within-group values; contribution does not establish cause.`);
    }
  } else {
    limitations.push("The immediately preceding calendar month is missing, so period change and group contributions are unavailable.");
  }

  const x = months.map((month) => month - first);
  const mx = mean(x);
  const scale = magnitude(monthly);
  const y = monthly.map((value) => value / scale);
  const my = mean(y);
  const sxx = sumSquares(x.map((value) => value - mx));
  const slope = x.reduce((total, value, index) => total + (value - mx) * (y[index] - my), 0) / sxx;
  const predict = (index: number) => my + slope * (index - mx);
  add("trend", "Monthly trend", `Least-squares slope = ${fmt(slope * scale)} per calendar month across ${months.length} observed monthly means (${monthLabel(first)} to ${monthLabel(latest)}).`);

  if (months.length >= 6) {
    const residuals = x.map((value, index) => y[index] - predict(value));
    const error = Math.sqrt(sumSquares(residuals) / (months.length - 2));
    const flagged = months.filter((_, index) => error > 0 && Math.abs(residuals[index]) > 2 * error);
    add("anomalies", "Temporal anomalies", `${flagged.length} monthly means exceeded twice the regression residual standard error (${fmt(error * scale)}).${flagged.length ? ` First flagged months: ${flagged.slice(0, 5).map(monthLabel).join(", ")}.` : ""}`);
    const maxHorizon = Number.isFinite(options.horizon) ? Math.max(1, Math.min(12, Math.trunc(options.horizon))) : 1;
    const predictions = Array.from({ length: maxHorizon }, (_, index) => {
      const month = latest + index + 1;
      const offset = month - first;
      const predicted = predict(offset);
      // Two standard errors provide a heuristic interval, with leverage and observation noise included.
      const spread = 2 * error * Math.sqrt(1 + 1 / months.length + (offset - mx) ** 2 / sxx);
      return `${monthLabel(month)}: ${fmt(predicted * scale)} [${fmt((predicted - spread) * scale)}, ${fmt((predicted + spread) * scale)}]`;
    });
    add("forecast", "Linear forecast and approximate uncertainty", "Predicts future monthly means from the fitted trend. The following entries show the prediction and an approximate band using ±2 residual standard errors adjusted for forecast distance.");
    for (let start = 0; start < predictions.length; start += 3) {
      add(`forecast-${start / 3 + 1}`, "Monthly predictions and bands", `${predictions.slice(start, start + 3).join("; ")}.`);
    }
    limitations.push("Forecast intervals are heuristic, assume stable independent residuals and a linear trend, and can be unreliable with sparse data, structural shifts or seasonal effects.");
  } else {
    limitations.push("Forecasting and temporal anomaly detection require at least six observed months.");
  }

  const complete = latest - first + 1 === months.length;
  if (complete && months.length >= 24) {
    const detrended = x.map((value, index) => y[index] - predict(value));
    const lag = pearson(detrended.slice(12), detrended.slice(0, -12));
    if (lag !== undefined) add("seasonality", "Annual seasonality candidate", `Lag-12 Pearson r = ${fmt(lag)} for ${months.length - 12} paired detrended monthly means. Positive correlation suggests repeated timing and should be checked against the source process.`);
    else limitations.push("Annual seasonality is undefined for a constant detrended series.");
  } else {
    limitations.push("Annual seasonality requires at least 24 consecutive observed months.");
  }
}

export function analyzeDataset(dataset: Dataset, rows: string[][], options: AnalyticsOptions): AnalyticsResult {
  const evidence: AnalyticsEvidence[] = [];
  const limitations: string[] = [];
  const add = (id: string, label: string, detail: string) => evidence.push({ id, label, detail });
  const observations = rows.flatMap((row, index) => {
    const value = cellNumber(row[options.measure]);
    return value === undefined ? [] : [{ value, index, compare: cellNumber(row[options.compare ?? -1]),
      month: monthIndex(row[options.date ?? -1]), group: row[options.group ?? -1]?.trim().slice(0, 35) || "(blank)" }];
  });
  if (!observations.length) return { evidence, limitations: ["The filtered rows contain no numeric values for this measure."] };

  const values = observations.map(({ value }) => value).sort((a, b) => a - b);
  const average = mean(values);
  const scale = magnitude(values);
  const deviation = values.length > 1
    ? scale * Math.sqrt(sumSquares(values.map((value) => value / scale - average / scale)) / (values.length - 1))
    : undefined;
  add("summary", `Summary · ${dataset.columns[options.measure]}`, `${values.length} numeric values from ${rows.length} filtered rows. Mean (sum/count) ${fmt(average)}; median ${fmt(quantile(values, 0.5))}; min ${fmt(values[0])}; max ${fmt(values.at(-1)!)}; sample standard deviation ${deviation === undefined ? "unavailable" : fmt(deviation)}.`);
  if (values.length >= 4) {
    const first = quantile(values, 0.25);
    const third = quantile(values, 0.75);
    const spread = third - first;
    const outliers = observations.filter(({ value }) => value < first - 1.5 * spread || value > third + 1.5 * spread);
    add("outliers", "Potential row outliers", `${outliers.length} values outside the Q1 − 1.5 × IQR and Q3 + 1.5 × IQR fences. Q1 ${fmt(first)}, Q3 ${fmt(third)}.${outliers.length ? ` First filtered row positions: ${outliers.slice(0, 5).map(({ index }) => index + 1).join(", ")}.` : ""}`);
  } else limitations.push("Interquartile outlier analysis requires at least four numeric observations.");
  if (options.compare !== undefined) {
    const pairs = observations.flatMap(({ value, compare }) => compare === undefined ? [] : [[value, compare]]);
    const correlation = pairs.length >= 3 && options.compare !== options.measure
      ? pearson(pairs.map(([value]) => value), pairs.map(([, compare]) => compare)) : undefined;
    if (correlation === undefined) limitations.push("Correlation requires two distinct columns with at least three numeric pairs and variation in both.");
    else add("correlation", `Correlation with ${dataset.columns[options.compare]}`, `Pearson r = ${fmt(correlation)} across ${pairs.length} complete numeric pairs. Pearson r measures linear association; it does not establish cause.`);
  }
  if (options.date !== undefined) analyzeTime(observations, options, add, limitations);
  else limitations.push("Choose an ISO date column for monthly trends, period comparisons, seasonality and forecasting.");
  return { evidence, limitations };
}
