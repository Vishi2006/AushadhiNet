import assert from 'node:assert/strict';
import { test } from 'vitest';
import { predictDemandSeries } from '../mlForecast';
import type { ConsumptionLog } from '../types';

test('predictDemandSeries detects rising trend and produces bounded 14-day ML forecast', () => {
  const start = new Date('2026-05-01T00:00:00Z');
  const logs: ConsumptionLog[] = [];

  // Steady upward trend: 20 -> 49 units/day over 30 days
  for (let i = 0; i < 30; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    logs.push({
      facility_id: 'fac-1',
      medicine_id: 'med-1',
      date: d.toISOString().slice(0, 10),
      units_consumed: 20 + i,
    });
  }

  const result = predictDemandSeries(logs, 14);
  assert.equal(result.series.length, 44);
  assert.equal(result.trendDirection, 'RISING');
  assert.ok(result.trendPercent > 10);
  assert.ok(result.modelAccuracyPct !== null && result.modelAccuracyPct > 85);

  const futurePoints = result.series.filter((p) => p.actual === null);
  assert.equal(futurePoints.length, 14);
  for (const pt of futurePoints) {
    assert.ok(pt.predicted !== null && pt.lowerBound !== null && pt.upperBound !== null);
    assert.ok(pt.lowerBound <= pt.predicted);
    assert.ok(pt.predicted <= pt.upperBound);
  }
});
