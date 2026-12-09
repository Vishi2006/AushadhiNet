'use client';

import React from 'react';
import { X } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  Facility,
  FacilityMedicineForecast,
  InventoryBatch,
  Medicine,
} from '@/lib/engine/types';
import { Card, StatusBadge } from '@/components/ui/primitives';

interface FacilityInspectorDrawerProps {
  selectedFacility: Facility | null;
  isSelectedPartnerOnly: boolean;
  selectedForecasts: FacilityMedicineForecast[];
  selectedBatches: InventoryBatch[];
  burnChartData: Array<{ date: string; units: number }>;
  medicineMap: Map<string, Medicine>;
  onClose: () => void;
}

export function FacilityInspectorDrawer({
  selectedFacility,
  isSelectedPartnerOnly,
  selectedForecasts,
  selectedBatches,
  burnChartData,
  medicineMap,
  onClose,
}: FacilityInspectorDrawerProps) {
  return (
    <Card className="lg:col-span-5 flex flex-col">
      {selectedFacility ? (
        <>
          <div className="flex items-start justify-between border-b border-slate-200 px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  {selectedFacility.name}
                </h3>
                <StatusBadge variant="neutral">
                  {selectedFacility.hfr_code}
                </StatusBadge>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                {selectedFacility.type.replace('_', ' ').toUpperCase()} •{' '}
                {selectedFacility.has_cold_chain
                  ? 'Cold-Chain Certified'
                  : 'Ambient Storage Only'}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close facility inspector"
              onClick={onClose}
              className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {isSelectedPartnerOnly ? (
            <div className="p-5 space-y-3 text-xs text-slate-700">
              <StatusBadge variant="clinical">
                Connected Supply Partner
              </StatusBadge>
              <p>
                This organization is connected to your facility via an active or proposed stock redistribution link.
              </p>
              <p className="text-slate-600">
                Per facility-level data isolation, internal batch quantities and consumption histories of external facilities are restricted to authorized network coordinators.
              </p>
            </div>
          ) : (
            <div className="flex-1 space-y-4 p-4 overflow-y-auto max-h-[460px]">
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Medicine Coverage Forecast
                </h4>
                <div className="overflow-x-auto rounded border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
                      <tr>
                        <th className="px-2.5 py-2 font-medium">Medicine</th>
                        <th className="px-2.5 py-2 font-medium">Stock</th>
                        <th className="px-2.5 py-2 font-medium">Burn/d</th>
                        <th className="px-2.5 py-2 font-medium">Days</th>
                        <th className="px-2.5 py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedForecasts.map((f) => (
                        <tr key={f.medicineId}>
                          <td className="px-2.5 py-2 font-medium text-slate-900">
                            {f.medicineName}
                          </td>
                          <td className="px-2.5 py-2 font-mono">{f.currentStock}</td>
                          <td className="px-2.5 py-2 font-mono">{f.dailyBurnRate}</td>
                          <td className="px-2.5 py-2 font-mono">
                            {f.daysOfStock >= 999 ? '∞' : f.daysOfStock}
                          </td>
                          <td className="px-2.5 py-2">
                            <StatusBadge
                              variant={
                                f.riskStatus === 'CRITICAL'
                                  ? 'critical'
                                  : f.riskStatus === 'WARNING'
                                    ? 'warning'
                                    : 'healthy'
                              }
                            >
                              {f.riskStatus}
                            </StatusBadge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  14-Day Aggregate Consumption (Units/Day)
                </h4>
                <div
                  role="img"
                  aria-label={`14-day aggregate consumption chart for ${selectedFacility.name}`}
                  className="h-36 w-full rounded border border-slate-200 p-2"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={burnChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#475569' }} />
                      <YAxis tick={{ fontSize: 10, fill: '#475569' }} width={32} />
                      <Tooltip
                        contentStyle={{
                          fontSize: '12px',
                          borderRadius: '6px',
                          border: '1px solid #e2e8f0',
                        }}
                      />
                      <Bar dataKey="units" fill="#0f766e" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Active Batches (FEFO Order)
                </h4>
                <div className="space-y-1.5">
                  {selectedBatches.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium text-slate-900">
                          {medicineMap.get(b.medicine_id)?.name ?? 'Medicine'}
                        </p>
                        <p className="font-mono text-[11px] text-slate-600">
                          {b.batch_number} • Exp: {b.expiry_date}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-slate-900">
                        {b.quantity} units
                      </span>
                    </div>
                  ))}
                  {selectedBatches.length === 0 && (
                    <p className="text-xs text-slate-600">No active stock batches.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="flex h-[460px] items-center justify-center p-6 text-center text-xs text-slate-600">
          Select a node on the network graph to inspect details.
        </div>
      )}
    </Card>
  );
}
