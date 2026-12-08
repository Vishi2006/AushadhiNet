'use client';

import React from 'react';
import { AlertTriangle, PackagePlus, Snowflake } from 'lucide-react';
import type { ExpiryRiskItem, PurchaseOrderDraft } from '@/lib/engine/types';
import { Card, StatusBadge } from '@/components/ui/primitives';
import { formatInr } from '@/lib/utils';

interface ExpiryProcurementTabProps {
  expiryRisks: ExpiryRiskItem[];
  purchaseOrders: PurchaseOrderDraft[];
}

export function ExpiryProcurementTab({
  expiryRisks,
  purchaseOrders,
}: ExpiryProcurementTabProps) {
  const atRiskOnly = expiryRisks.filter((e) => e.status === 'WASTAGE_RISK');
  const totalAtRiskInr = atRiskOnly.reduce((s, e) => s + e.atRiskValueINR, 0);

  return (
    <div className="space-y-6">
      {/* FEFO Expiry Radar */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                FEFO Expiry Radar (Batch-Level Wastage Scanner)
              </h3>
              <p className="text-xs text-slate-500">
                Flags batches where Days Until Expiry &lt; Days to Consume at current burn rate.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge variant={atRiskOnly.length > 0 ? 'warning' : 'healthy'}>
              {atRiskOnly.length} Batches at Risk • {formatInr(totalAtRiskInr)}
            </StatusBadge>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Facility</th>
                <th className="px-4 py-2.5 font-medium">Medicine &amp; Batch</th>
                <th className="px-4 py-2.5 font-medium">Batch Qty</th>
                <th className="px-4 py-2.5 font-medium">Expires In</th>
                <th className="px-4 py-2.5 font-medium">Days to Consume</th>
                <th className="px-4 py-2.5 font-medium">At-Risk Units</th>
                <th className="px-4 py-2.5 font-medium">At-Risk Value</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expiryRisks.slice(0, 18).map((item) => (
                <tr
                  key={item.batchId}
                  className={item.status === 'WASTAGE_RISK' ? 'bg-amber-50/40' : ''}
                >
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-slate-900">{item.facilityName}</p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {item.hfrCode}
                    </p>
                  </td>
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-slate-900">{item.medicineName}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {item.batchNumber} ({item.expiryDate})
                    </p>
                  </td>
                  <td className="px-4 py-2.5 font-mono">{item.quantity}</td>
                  <td className="px-4 py-2.5 font-mono">{item.daysUntilExpiry}d</td>
                  <td className="px-4 py-2.5 font-mono">
                    {item.daysToConsumeBatch >= 999
                      ? '∞'
                      : `${item.daysToConsumeBatch}d`}
                  </td>
                  <td className="px-4 py-2.5 font-mono font-semibold">
                    {item.atRiskUnits}
                  </td>
                  <td className="px-4 py-2.5 font-mono">
                    {formatInr(item.atRiskValueINR)}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge
                      variant={
                        item.status === 'WASTAGE_RISK' ? 'warning' : 'healthy'
                      }
                    >
                      {item.status}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Auto-Generated Purchase Order Drafts */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-slate-700" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Net-Deficit Purchase Order Drafts (Post-Redistribution)
              </h3>
              <p className="text-xs text-slate-500">
                Formula: (DailyBurn × LeadTime + 14-Day Safety) − (CurrentStock + IncomingTransfers)
              </p>
            </div>
          </div>
          <StatusBadge variant="neutral">
            {purchaseOrders.length} PO Drafts
          </StatusBadge>
        </div>

        {purchaseOrders.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No external procurement required — internal network redistribution covers all 14-day safety buffers.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">PO Ref</th>
                  <th className="px-4 py-2.5 font-medium">Medicine</th>
                  <th className="px-4 py-2.5 font-medium">Lead Time</th>
                  <th className="px-4 py-2.5 font-medium">Net Burn/d</th>
                  <th className="px-4 py-2.5 font-medium">Stock + Incoming</th>
                  <th className="px-4 py-2.5 font-medium">Order Qty</th>
                  <th className="px-4 py-2.5 font-medium">Est. Cost</th>
                  <th className="px-4 py-2.5 font-medium">Deficit Facilities</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {purchaseOrders.map((po) => (
                  <tr key={po.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">
                      {po.id}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5 font-medium text-slate-900">
                        {po.medicineName}
                        {po.requiresColdChain && (
                          <Snowflake className="h-3 w-3 text-slate-500" />
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono">{po.leadTimeDays}d</td>
                    <td className="px-4 py-2.5 font-mono">
                      {po.totalDailyBurnRate}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {po.totalCurrentStock} + {po.totalIncomingTransfers}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge variant="critical">
                        {po.recommendedOrderQty.toLocaleString('en-IN')} units
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                      {formatInr(po.estimatedCostInr)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {po.criticalFacilities.join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
