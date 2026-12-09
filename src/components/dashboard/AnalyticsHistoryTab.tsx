'use client';

import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  PlusCircle,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { predictDemandSeries } from '@/lib/engine';
import type {
  ConsumptionLog,
  Facility,
  FacilityMedicineForecast,
  InventoryBatch,
  Medicine,
  UserRole,
} from '@/lib/engine/types';
import { createClient } from '@/lib/supabase/client';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';

interface AnalyticsHistoryTabProps {
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  consumptionLogs: ConsumptionLog[];
  forecasts: FacilityMedicineForecast[];
  actorId: string;
  actorRole: UserRole;
  onRefresh: () => Promise<void>;
}

const FACILITY_TYPE_LABELS: Record<Facility['type'], string> = {
  district_hospital: 'District Hospital',
  chc: 'CHC',
  phc: 'PHC',
  warehouse: 'Warehouse',
  jan_aushadhi: 'Jan Aushadhi',
  local_pharmacy: 'Local Pharmacy',
};

export function AnalyticsHistoryTab({
  facilities,
  medicines,
  batches,
  consumptionLogs,
  forecasts,
  actorId,
  actorRole,
  onRefresh,
}: AnalyticsHistoryTabProps) {
  const [selectedFacilityId, setSelectedFacilityId] = useState<string>('ALL');
  const [selectedMedicineId, setSelectedMedicineId] = useState<string>(
    medicines[0]?.id ?? ''
  );

  // Quick dispensing log form
  const [logFacilityId, setLogFacilityId] = useState<string>(
    facilities[0]?.id ?? ''
  );
  const [logMedicineId, setLogMedicineId] = useState<string>(
    medicines[0]?.id ?? ''
  );
  const [logUnits, setLogUnits] = useState<string>('15');
  const [submittingLog, setSubmittingLog] = useState(false);
  const [logMessage, setLogMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const facilityMap = useMemo(
    () => new Map(facilities.map((f) => [f.id, f])),
    [facilities]
  );
  const medicineMap = useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines]
  );

  const filteredLogs = useMemo(() => {
    return consumptionLogs.filter((l) => {
      const facMatch =
        selectedFacilityId === 'ALL' || l.facility_id === selectedFacilityId;
      const medMatch = !selectedMedicineId || l.medicine_id === selectedMedicineId;
      return facMatch && medMatch;
    });
  }, [consumptionLogs, selectedFacilityId, selectedMedicineId]);

  const mlResult = useMemo(
    () => predictDemandSeries(filteredLogs, 14),
    [filteredLogs]
  );

  const coverageChartData = useMemo(() => {
    return forecasts
      .filter((f) => f.medicineId === selectedMedicineId)
      .map((f) => ({
        name: f.facilityName.replace(' District Hospital', '').replace(' Local Pharmacy', ' Pharm.').replace(' Jan Aushadhi Kendra', ' JAK'),
        daysOfStock: f.daysOfStock >= 999 ? 60 : Math.min(60, f.daysOfStock),
        burnRate: f.dailyBurnRate,
        status: f.riskStatus,
      }));
  }, [forecasts, selectedMedicineId]);

  const recentHistoryRows = useMemo(() => {
    return [...filteredLogs]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 20);
  }, [filteredLogs]);

  async function handleLogDispensing(e: React.FormEvent) {
    e.preventDefault();
    const units = Number(logUnits);
    if (!logFacilityId || !logMedicineId || !Number.isFinite(units) || units <= 0) {
      return;
    }

    setSubmittingLog(true);
    setLogMessage(null);
    try {
      const supabase = createClient();
      const today = new Date().toISOString().slice(0, 10);

      const existing = consumptionLogs.find(
        (l) =>
          l.facility_id === logFacilityId &&
          l.medicine_id === logMedicineId &&
          l.date === today
      );

      if (existing) {
        const { error } = await supabase
          .from('consumption_logs')
          .update({ units_consumed: existing.units_consumed + units })
          .eq('facility_id', logFacilityId)
          .eq('medicine_id', logMedicineId)
          .eq('date', today);

        if (error) {
          setLogMessage({ type: 'error', text: error.message });
          return;
        }
      } else {
        const { error } = await supabase.from('consumption_logs').insert({
          facility_id: logFacilityId,
          medicine_id: logMedicineId,
          date: today,
          units_consumed: units,
        });

        if (error) {
          setLogMessage({ type: 'error', text: error.message });
          return;
        }
      }

      // Deduct from earliest-expiring batch (FEFO) if available
      const fefoBatch = batches
        .filter(
          (b) =>
            b.facility_id === logFacilityId &&
            b.medicine_id === logMedicineId &&
            b.quantity > 0
        )
        .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))[0];

      if (fefoBatch) {
        await supabase
          .from('inventory_batches')
          .update({
            quantity: Math.max(0, fefoBatch.quantity - units),
            updated_at: new Date().toISOString(),
          })
          .eq('id', fefoBatch.id);
      }

      await supabase.from('audit_logs').insert({
        actor_id: actorId,
        actor_role: actorRole,
        action: 'LOG_DISPENSING',
        entity_type: 'consumption_log',
        entity_id: `${logFacilityId}:${logMedicineId}`,
        metadata: { date: today, units_dispensed: units },
      });

      setLogMessage({
        type: 'success',
        text: `Logged ${units} dispensed units for ${facilityMap.get(logFacilityId)?.name ?? 'facility'}.`,
      });
      await onRefresh();
    } catch {
      setLogMessage({ type: 'error', text: 'Failed to record dispensing log.' });
    } finally {
      setSubmittingLog(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Filter & ML Telemetry Header */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label
                htmlFor="analytics-facility-select"
                className="block text-[11px] font-medium text-slate-600"
              >
                Facility / Local Pharmacy
              </label>
              <select
                id="analytics-facility-select"
                value={selectedFacilityId}
                onChange={(e) => setSelectedFacilityId(e.target.value)}
                className="mt-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="ALL">All Network Facilities ({facilities.length})</option>
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({FACILITY_TYPE_LABELS[f.type]})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="analytics-medicine-select"
                className="block text-[11px] font-medium text-slate-600"
              >
                Essential Medicine
              </label>
              <select
                id="analytics-medicine-select"
                value={selectedMedicineId}
                onChange={(e) => setSelectedMedicineId(e.target.value)}
                className="mt-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                {medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5">
              <span className="text-slate-500">ML Trend: </span>
              <span
                className={`inline-flex items-center gap-1 font-mono font-semibold ${
                  mlResult.trendDirection === 'RISING'
                    ? 'text-red-600'
                    : mlResult.trendDirection === 'DECLINING'
                      ? 'text-emerald-700'
                      : 'text-slate-800'
                }`}
              >
                {mlResult.trendDirection === 'RISING' && (
                  <TrendingUp className="h-3.5 w-3.5" />
                )}
                {mlResult.trendDirection === 'DECLINING' && (
                  <TrendingDown className="h-3.5 w-3.5" />
                )}
                {mlResult.trendPercent > 0 ? `+${mlResult.trendPercent}%` : `${mlResult.trendPercent}%`}
              </span>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5">
              <span className="text-slate-500">Rolling Backtest: </span>
              <span className="font-mono font-semibold text-teal-800">
                {mlResult.backtest.dataStatus === 'INSUFFICIENT_DATA'
                  ? 'INSUFFICIENT DATA'
                  : `${mlResult.modelAccuracyPct}% (MAE ${mlResult.backtest.mae}, RMSE ${mlResult.backtest.rmse})`}
              </span>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5">
              <span className="text-slate-500">14d Predicted Demand: </span>
              <span className="font-mono font-semibold text-slate-900">
                {mlResult.next14DayTotal.toLocaleString('en-IN')} units
              </span>
            </div>
          </div>
        </div>
      </Card>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 30-Day History + 14-Day ML Prediction Chart */}
        <Card className="lg:col-span-7 p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Past 30 Days Usage &amp; Next 14 Days ML Forecast
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-slate-900" />
                  Actual Past Usage
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3.5 border-t-2 border-dashed border-teal-700" />
                  ML Forecast (Next 14d)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-teal-100 border border-teal-300" />
                  95% Confidence Range
                </span>
              </div>
            </div>
            <StatusBadge variant="clinical">
              {mlResult.backtest.dataStatus === 'INSUFFICIENT_DATA'
                ? 'INSUFFICIENT DATA'
                : `Out-of-Sample ${mlResult.modelAccuracyPct}% (${mlResult.backtest.evaluationWindowDays}d test)`}
            </StatusBadge>
          </div>

          {/* Plain-English ML Insight */}
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <strong>Plain-English Forecast:</strong>{' '}
            Demand for{' '}
            <span className="font-semibold text-slate-900">
              {medicineMap.get(selectedMedicineId)?.name ?? 'this medicine'}
            </span>{' '}
            is{' '}
            <span
              className={`font-semibold ${
                mlResult.trendDirection === 'RISING'
                  ? 'text-red-700'
                  : mlResult.trendDirection === 'DECLINING'
                    ? 'text-emerald-700'
                    : 'text-slate-900'
              }`}
            >
              {mlResult.trendDirection} (
              {mlResult.trendPercent > 0
                ? `+${mlResult.trendPercent}%`
                : `${mlResult.trendPercent}%`}
              )
            </span>
            . Expect an average of{' '}
            <span className="font-mono font-semibold text-slate-900">
              {mlResult.next7DayAvg} units/day
            </span>{' '}
            over the next 7 days (
            <span className="font-mono font-semibold text-slate-900">
              ~{mlResult.next14DayTotal.toLocaleString('en-IN')} units
            </span>{' '}
            total over 14 days).
          </div>

          <div
            role="img"
            aria-label={`Demand forecast chart: ${mlResult.trendDirection} trend (${mlResult.trendPercent}%), next 7-day average ${mlResult.next7DayAvg} units per day`}
            className="h-64 w-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={mlResult.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  interval={4}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  width={36}
                  label={{
                    value: 'Units/day',
                    angle: -90,
                    position: 'insideLeft',
                    fontSize: 10,
                    fill: '#64748b',
                  }}
                />
                <Tooltip
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '6px',
                    border: '1px solid #e2e8f0',
                  }}
                />
                {mlResult.series.findLast((p) => p.actual !== null)?.date && (
                  <ReferenceLine
                    x={mlResult.series.findLast((p) => p.actual !== null)?.date}
                    stroke="#64748b"
                    strokeDasharray="3 3"
                    label={{
                      value: 'Today',
                      position: 'top',
                      fontSize: 10,
                      fill: '#475569',
                    }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="upperBound"
                  stroke="none"
                  fill="#ccfbf1"
                  fillOpacity={0.65}
                  name="95% Confidence Upper"
                />
                <Area
                  type="monotone"
                  dataKey="actual"
                  stroke="#0f172a"
                  strokeWidth={2}
                  fill="#e2e8f0"
                  fillOpacity={0.45}
                  name="Actual Units Dispensed"
                />
                <Line
                  type="monotone"
                  dataKey="predicted"
                  stroke="#0f766e"
                  strokeWidth={2.25}
                  strokeDasharray="5 4"
                  dot={false}
                  name="ML Predicted Units/day"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Network Days-of-Stock Comparison */}
        <Card className="lg:col-span-5 p-4 space-y-3">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Stock Runway (Days Remaining)
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-red-600" />
                  Critical
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-amber-600" />
                  Warning
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-teal-700" />
                  Healthy (&ge;14d)
                </span>
              </div>
            </div>
            <BarChart3 className="h-4 w-4 text-teal-700" />
          </div>

          <div
            role="img"
            aria-label={`Days-of-stock coverage bar chart across ${coverageChartData.length} medicines`}
            className="h-72 w-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={coverageChartData} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  label={{
                    value: 'Days of stock left',
                    position: 'insideBottom',
                    offset: -2,
                    fontSize: 10,
                    fill: '#64748b',
                  }}
                />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={115}
                  tick={{ fontSize: 10, fill: '#0f172a' }}
                />
                <Tooltip
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '6px',
                    border: '1px solid #e2e8f0',
                  }}
                />
                <ReferenceLine
                  x={14}
                  stroke="#d97706"
                  strokeDasharray="3 3"
                  label={{
                    value: '14d Safety',
                    position: 'top',
                    fontSize: 10,
                    fill: '#b45309',
                  }}
                />
                <Bar
                  dataKey="daysOfStock"
                  radius={[0, 3, 3, 0]}
                  name="Days of Stock"
                >
                  {coverageChartData.map((entry, idx) => (
                    <Cell
                      key={`cell-${idx}`}
                      fill={
                        entry.status === 'CRITICAL'
                          ? '#dc2626'
                          : entry.status === 'WARNING'
                            ? '#d97706'
                            : '#0f766e'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Log Daily Dispensing + Medicine History Table */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-4 p-4 space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <PlusCircle className="h-4 w-4 text-teal-700" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Log Daily Dispensing
              </h3>
              <p className="text-[11px] text-slate-500">
                For local pharmacists &amp; PHC stores (FEFO auto-deduct)
              </p>
            </div>
          </div>

          {logMessage && (
            <div
              className={`rounded border px-3 py-2 text-xs ${
                logMessage.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {logMessage.text}
            </div>
          )}

          <form onSubmit={handleLogDispensing} className="space-y-3">
            <div className="space-y-1">
              <label
                htmlFor="log-facility-select"
                className="block text-xs font-medium text-slate-700"
              >
                Store / Facility
              </label>
              <select
                id="log-facility-select"
                value={logFacilityId}
                onChange={(e) => setLogFacilityId(e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({FACILITY_TYPE_LABELS[f.type]})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="log-medicine-select"
                className="block text-xs font-medium text-slate-700"
              >
                Medicine
              </label>
              <select
                id="log-medicine-select"
                value={logMedicineId}
                onChange={(e) => setLogMedicineId(e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
              >
                {medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="log-units-input"
                className="block text-xs font-medium text-slate-700"
              >
                Units Dispensed Today
              </label>
              <input
                id="log-units-input"
                type="number"
                min={1}
                required
                value={logUnits}
                onChange={(e) => setLogUnits(e.target.value)}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs font-mono focus:border-teal-700 focus:outline-none"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={submittingLog}
            >
              {submittingLog ? 'Recording...' : 'Record Dispensing'}
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-8 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Medicine Consumption History
              </h3>
            </div>
            <span className="text-xs text-slate-500">
              Latest {recentHistoryRows.length} entries
            </span>
          </div>

          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-4 py-2 font-medium">Facility / Pharmacy</th>
                  <th className="px-4 py-2 font-medium">Type</th>
                  <th className="px-4 py-2 font-medium">Medicine</th>
                  <th className="px-4 py-2 font-medium">Units Dispensed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentHistoryRows.map((row, idx) => {
                  const fac = facilityMap.get(row.facility_id);
                  const med = medicineMap.get(row.medicine_id);
                  return (
                    <tr key={row.id ?? `${row.facility_id}-${row.date}-${idx}`}>
                      <td className="px-4 py-2 font-mono text-slate-600">
                        {row.date}
                      </td>
                      <td className="px-4 py-2 font-medium text-slate-900">
                        {fac?.name ?? row.facility_id}
                      </td>
                      <td className="px-4 py-2">
                        <StatusBadge variant="neutral">
                          {fac ? FACILITY_TYPE_LABELS[fac.type] : 'Facility'}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-2 text-slate-700">
                        {med?.name ?? row.medicine_id}
                      </td>
                      <td className="px-4 py-2 font-mono font-semibold text-slate-900">
                        {row.units_consumed}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
