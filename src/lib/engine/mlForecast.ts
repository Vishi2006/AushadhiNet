import { addDaysIso } from './forecast';
import type { ConsumptionLog } from './types';

export interface MLDemandPoint {
  date: string;
  actual: number | null;
  predicted: number | null;
  lowerBound: number | null;
  upperBound: number | null;
}

export interface MLForecastResult {
  series: MLDemandPoint[];
  trendPercent: number;
  trendDirection: 'RISING' | 'STABLE' | 'DECLINING';
  modelAccuracyPct: number;
  next7DayAvg: number;
  next14DayTotal: number;
}

/**
 * Pure TypeScript ML Time-Series Forecaster:
 * Combines Ordinary Least Squares (OLS) linear trend with Holt's exponential
 * smoothing and computes a 95% prediction confidence interval.
 */
export function predictDemandSeries(
  logs: ConsumptionLog[],
  horizonDays = 14
): MLForecastResult {
  if (logs.length === 0) {
    return {
      series: [],
      trendPercent: 0,
      trendDirection: 'STABLE',
      modelAccuracyPct: 100,
      next7DayAvg: 0,
      next14DayTotal: 0,
    };
  }

  // Aggregate by date ascending
  const byDate = new Map<string, number>();
  for (const log of logs) {
    byDate.set(log.date, (byDate.get(log.date) ?? 0) + log.units_consumed);
  }

  const sorted = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const n = sorted.length;
  const values = sorted.map(([, v]) => v);

  // 1. OLS Linear Regression (x = 0..n-1)
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }

  const meanX = sumX / n;
  const meanY = sumY / n;
  const denom = sumXX - n * meanX * meanX;
  const slope = denom !== 0 ? (sumXY - n * meanX * meanY) / denom : 0;
  const intercept = meanY - slope * meanX;

  // 2. Holt's Double Exponential Smoothing (alpha = 0.35, beta = 0.15)
  const alpha = 0.35;
  const beta = 0.15;
  let level = values[0];
  let holtTrend = n > 1 ? values[1] - values[0] : 0;

  const fitted: number[] = [];
  for (let i = 0; i < n; i++) {
    const olsVal = Math.max(0, intercept + slope * i);
    const holtPrediction = Math.max(0, level + holtTrend);
    const blendedFit = 0.5 * olsVal + 0.5 * holtPrediction;
    fitted.push(blendedFit);

    const prevLevel = level;
    level = alpha * values[i] + (1 - alpha) * (level + holtTrend);
    holtTrend = beta * (level - prevLevel) + (1 - beta) * holtTrend;
  }

  // 3. Residual Standard Error & Backtest MAPE
  let sqErrSum = 0;
  let apeSum = 0;
  let apeCount = 0;

  for (let i = 0; i < n; i++) {
    const err = values[i] - fitted[i];
    sqErrSum += err * err;
    if (values[i] > 0) {
      apeSum += Math.abs(err) / values[i];
      apeCount++;
    }
  }

  const se = n > 2 ? Math.sqrt(sqErrSum / (n - 2)) : 0;
  const mape = apeCount > 0 ? (apeSum / apeCount) * 100 : 0;
  const modelAccuracyPct = Number(Math.max(0, Math.min(99.9, 100 - mape)).toFixed(1));

  // 4. Build Historical + 14-Day Predicted Series
  const series: MLDemandPoint[] = sorted.map(([date, actual], i) => ({
    date: date.slice(5), // MM-DD
    actual,
    predicted: Number(fitted[i].toFixed(1)),
    lowerBound: null,
    upperBound: null,
  }));

  const lastDate = new Date(`${sorted[n - 1][0]}T00:00:00Z`);
  let next7Sum = 0;
  let next14Total = 0;

  for (let h = 1; h <= horizonDays; h++) {
    const olsFuture = intercept + slope * (n - 1 + h);
    const holtFuture = level + holtTrend * h;
    const pred = Math.max(0, 0.5 * olsFuture + 0.5 * holtFuture);
    const margin = 1.96 * se * Math.sqrt(1 + h / Math.max(1, n));

    const roundedPred = Number(pred.toFixed(1));
    const lower = Number(Math.max(0, pred - margin).toFixed(1));
    const upper = Number((pred + margin).toFixed(1));

    if (h <= 7) next7Sum += roundedPred;
    next14Total += roundedPred;

    series.push({
      date: addDaysIso(lastDate, h).slice(5),
      actual: null,
      predicted: roundedPred,
      lowerBound: lower,
      upperBound: upper,
    });
  }

  const next7DayAvg = Number((next7Sum / Math.min(7, horizonDays)).toFixed(1));
  const trendPercent =
    meanY > 0 ? Number((((next7DayAvg - meanY) / meanY) * 100).toFixed(1)) : 0;

  const trendDirection: MLForecastResult['trendDirection'] =
    trendPercent >= 5 ? 'RISING' : trendPercent <= -5 ? 'DECLINING' : 'STABLE';

  return {
    series,
    trendPercent,
    trendDirection,
    modelAccuracyPct,
    next7DayAvg,
    next14DayTotal: Math.round(next14Total),
  };
}
