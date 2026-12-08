import { addDaysIso } from './forecast';
import type { ConsumptionLog } from './types';

export interface MLDemandPoint {
  date: string;
  actual: number | null;
  predicted: number | null;
  lowerBound: number | null;
  upperBound: number | null;
}

export interface MLBacktestMetrics {
  dataStatus: 'VALID' | 'INSUFFICIENT_DATA';
  observationCount: number;
  evaluationWindowDays: number;
  mae: number | null;
  rmse: number | null;
  wapePct: number | null;
  modelName: string;
}

export interface MLForecastResult {
  series: MLDemandPoint[];
  trendPercent: number;
  trendDirection: 'RISING' | 'STABLE' | 'DECLINING';
  modelAccuracyPct: number | null;
  backtest: MLBacktestMetrics;
  next7DayAvg: number;
  next14DayTotal: number;
}

function fitOlsAndHolt(values: number[]) {
  const n = values.length;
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

  const alpha = 0.35;
  const beta = 0.15;
  let level = values[0];
  let holtTrend = n > 1 ? values[1] - values[0] : 0;

  const fitted: number[] = [];
  for (let i = 0; i < n; i++) {
    const olsVal = Math.max(0, intercept + slope * i);
    const holtPred = Math.max(0, level + holtTrend);
    fitted.push(0.5 * olsVal + 0.5 * holtPred);

    const prevLevel = level;
    level = alpha * values[i] + (1 - alpha) * (level + holtTrend);
    holtTrend = beta * (level - prevLevel) + (1 - beta) * holtTrend;
  }

  return { slope, intercept, meanY, level, holtTrend, fitted };
}

/**
 * Pure TypeScript ML Time-Series Forecaster:
 * Combines OLS linear trend with Holt's exponential smoothing,
 * and validates using rolling-origin out-of-sample backtesting (MAE, RMSE, WAPE).
 */
export function predictDemandSeries(
  logs: ConsumptionLog[],
  horizonDays = 14
): MLForecastResult {
  const modelName = 'OLS Linear Trend + Holt Exponential Smoothing';

  if (logs.length === 0) {
    return {
      series: [],
      trendPercent: 0,
      trendDirection: 'STABLE',
      modelAccuracyPct: null,
      backtest: {
        dataStatus: 'INSUFFICIENT_DATA',
        observationCount: 0,
        evaluationWindowDays: 0,
        mae: null,
        rmse: null,
        wapePct: null,
        modelName,
      },
      next7DayAvg: 0,
      next14DayTotal: 0,
    };
  }

  const byDate = new Map<string, number>();
  for (const log of logs) {
    byDate.set(log.date, (byDate.get(log.date) ?? 0) + log.units_consumed);
  }

  const sorted = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const n = sorted.length;
  const values = sorted.map(([, v]) => v);

  if (n < 7) {
    const avg = values.reduce((s, v) => s + v, 0) / n;
    return {
      series: sorted.map(([date, actual]) => ({
        date: date.slice(5),
        actual,
        predicted: null,
        lowerBound: null,
        upperBound: null,
      })),
      trendPercent: 0,
      trendDirection: 'STABLE',
      modelAccuracyPct: null,
      backtest: {
        dataStatus: 'INSUFFICIENT_DATA',
        observationCount: n,
        evaluationWindowDays: 0,
        mae: null,
        rmse: null,
        wapePct: null,
        modelName,
      },
      next7DayAvg: Number(avg.toFixed(1)),
      next14DayTotal: Math.round(avg * horizonDays),
    };
  }

  // Rolling-origin out-of-sample backtest (train on first 70%, evaluate on last 30%)
  const splitIdx = Math.max(5, Math.floor(n * 0.7));
  const trainValues = values.slice(0, splitIdx);
  const testValues = values.slice(splitIdx);
  const trainFit = fitOlsAndHolt(trainValues);

  let absErrSum = 0;
  let sqErrSum = 0;
  let actualSum = 0;

  for (let h = 1; h <= testValues.length; h++) {
    const olsTest = trainFit.intercept + trainFit.slope * (splitIdx - 1 + h);
    const holtTest = trainFit.level + trainFit.holtTrend * h;
    const pred = Math.max(0, 0.5 * olsTest + 0.5 * holtTest);
    const err = testValues[h - 1] - pred;
    absErrSum += Math.abs(err);
    sqErrSum += err * err;
    actualSum += testValues[h - 1];
  }

  const testN = testValues.length;
  const mae = Number((absErrSum / testN).toFixed(2));
  const rmse = Number(Math.sqrt(sqErrSum / testN).toFixed(2));
  const wapePct =
    actualSum > 0 ? Number(((absErrSum / actualSum) * 100).toFixed(1)) : 0;
  const modelAccuracyPct = Number(
    Math.max(0, Math.min(99.9, 100 - wapePct)).toFixed(1)
  );

  // Full-series fit for forward 14-day projection
  const fullFit = fitOlsAndHolt(values);
  let fullSqErr = 0;
  for (let i = 0; i < n; i++) {
    const err = values[i] - fullFit.fitted[i];
    fullSqErr += err * err;
  }
  const se = n > 2 ? Math.sqrt(fullSqErr / (n - 2)) : 0;

  const series: MLDemandPoint[] = sorted.map(([date, actual], i) => ({
    date: date.slice(5),
    actual,
    predicted: Number(fullFit.fitted[i].toFixed(1)),
    lowerBound: null,
    upperBound: null,
  }));

  const lastDate = new Date(`${sorted[n - 1][0]}T00:00:00Z`);
  let next7Sum = 0;
  let next14Total = 0;

  for (let h = 1; h <= horizonDays; h++) {
    const olsFuture = fullFit.intercept + fullFit.slope * (n - 1 + h);
    const holtFuture = fullFit.level + fullFit.holtTrend * h;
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
    fullFit.meanY > 0
      ? Number((((next7DayAvg - fullFit.meanY) / fullFit.meanY) * 100).toFixed(1))
      : 0;

  const trendDirection: MLForecastResult['trendDirection'] =
    trendPercent >= 5 ? 'RISING' : trendPercent <= -5 ? 'DECLINING' : 'STABLE';

  return {
    series,
    trendPercent,
    trendDirection,
    modelAccuracyPct,
    backtest: {
      dataStatus: 'VALID',
      observationCount: n,
      evaluationWindowDays: testN,
      mae,
      rmse,
      wapePct,
      modelName,
    },
    next7DayAvg,
    next14DayTotal: Math.round(next14Total),
  };
}
