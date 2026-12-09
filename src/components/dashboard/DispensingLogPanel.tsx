'use client';

import React from 'react';
import { ClipboardList, PlusCircle } from 'lucide-react';
import type {
  ConsumptionLog,
  Facility,
  FacilityType,
  Medicine,
} from '@/lib/engine/types';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';

interface DispensingLogPanelProps {
  facilities: Facility[];
  medicines: Medicine[];
  facilityMap: Map<string, Facility>;
  medicineMap: Map<string, Medicine>;
  recentHistoryRows: ConsumptionLog[];
  facilityTypeLabels: Record<FacilityType, string>;
  logFacilityId: string;
  logMedicineId: string;
  logUnits: string;
  submittingLog: boolean;
  logMessage: { type: 'success' | 'error'; text: string } | null;
  onChangeFacilityId: (id: string) => void;
  onChangeMedicineId: (id: string) => void;
  onChangeUnits: (units: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function DispensingLogPanel({
  facilities,
  medicines,
  facilityMap,
  medicineMap,
  recentHistoryRows,
  facilityTypeLabels,
  logFacilityId,
  logMedicineId,
  logUnits,
  submittingLog,
  logMessage,
  onChangeFacilityId,
  onChangeMedicineId,
  onChangeUnits,
  onSubmit,
}: DispensingLogPanelProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <Card className="lg:col-span-4 p-4 space-y-3">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
          <PlusCircle className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Log Daily Dispensing
            </h3>
            <p className="text-[11px] text-slate-600">
              For local pharmacists &amp; PHC stores (FEFO auto-deduct)
            </p>
          </div>
        </div>

        <div aria-live="polite">
          {logMessage && (
            <div
              role="status"
              className={`rounded border px-3 py-2 text-xs ${
                logMessage.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {logMessage.text}
            </div>
          )}
        </div>

        <form onSubmit={onSubmit} className="space-y-3">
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
              onChange={(e) => onChangeFacilityId(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
            >
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({facilityTypeLabels[f.type]})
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
              onChange={(e) => onChangeMedicineId(e.target.value)}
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
              onChange={(e) => onChangeUnits(e.target.value)}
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
            <ClipboardList className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              Medicine Consumption History
            </h3>
          </div>
          <span className="text-xs text-slate-600">
            Latest {recentHistoryRows.length} entries
          </span>
        </div>

        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700 sticky top-0">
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
                        {fac ? facilityTypeLabels[fac.type] : 'Facility'}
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
  );
}
