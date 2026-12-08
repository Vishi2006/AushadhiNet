'use client';

import React, { useMemo, useState } from 'react';
import { PackageCheck, PackagePlus, Snowflake } from 'lucide-react';
import type {
  Medicine,
  PurchaseOrderDraft,
  PurchaseOrderRecord,
  PurchaseOrderStatus,
} from '@/lib/engine/types';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';
import { formatInr } from '@/lib/utils';

interface ProcurementCenterTabProps {
  purchaseOrderDrafts: PurchaseOrderDraft[];
  purchaseOrderRecords: PurchaseOrderRecord[];
  medicines: Medicine[];
  canManageProcurement: boolean;
  canApproveOrders: boolean;
  onRefresh: () => Promise<void>;
}

export function ProcurementCenterTab({
  purchaseOrderDrafts,
  purchaseOrderRecords,
  medicines,
  canManageProcurement,
  canApproveOrders,
  onRefresh,
}: ProcurementCenterTabProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const medicineMap = useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines]
  );

  async function handleCreatePoFromDraft(draft: PurchaseOrderDraft) {
    setBusyId(draft.id);
    setFeedback(null);
    try {
      const res = await fetch('/api/procurement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          medicine_id: draft.medicineId,
          quantity: draft.recommendedOrderQty,
          estimated_cost_inr: draft.estimatedCostInr,
          lead_time_days: draft.leadTimeDays,
          status: 'pending_approval',
          notes: `Auto-generated for: ${draft.criticalFacilities.join(', ')}`,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFeedback({
          type: 'error',
          text: data.error ?? 'Failed to create Purchase Order',
        });
        return;
      }
      setFeedback({
        type: 'success',
        text: `Purchase Order submitted for ${draft.medicineName} (${draft.recommendedOrderQty} units).`,
      });
      await onRefresh();
    } catch {
      setFeedback({ type: 'error', text: 'Network error creating PO.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdatePoStatus(id: string, status: PurchaseOrderStatus) {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch('/api/procurement', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFeedback({ type: 'error', text: data.error ?? 'Update failed' });
        return;
      }
      setFeedback({
        type: 'success',
        text: `Purchase Order updated to ${status.replace('_', ' ')}.`,
      });
      await onRefresh();
    } catch {
      setFeedback({ type: 'error', text: 'Network error updating PO.' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-md border px-4 py-2.5 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Recommended Purchase Orders */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-teal-700" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Intelligent Procurement Recommendations ({purchaseOrderDrafts.length})
              </h3>
              <p className="text-xs text-slate-500">
                Prevents redundant ordering by subtracting feasible internal transfers first.
              </p>
            </div>
          </div>
          <StatusBadge variant="clinical">Net-Deficit Engine</StatusBadge>
        </div>

        {purchaseOrderDrafts.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No external purchase orders needed — internal transfers cover current safety stock.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Medicine</th>
                  <th className="px-4 py-2.5 font-medium">Lead Time</th>
                  <th className="px-4 py-2.5 font-medium">Stock + Incoming</th>
                  <th className="px-4 py-2.5 font-medium">Recommended Qty</th>
                  <th className="px-4 py-2.5 font-medium">Est. Cost</th>
                  <th className="px-4 py-2.5 font-medium">Shortage Facilities</th>
                  <th className="px-4 py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {purchaseOrderDrafts.map((po) => (
                  <tr key={po.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      <div className="flex items-center gap-1.5">
                        {po.medicineName}
                        {po.requiresColdChain && (
                          <Snowflake className="h-3 w-3 text-slate-500" />
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono">{po.leadTimeDays}d</td>
                    <td className="px-4 py-2.5 font-mono">
                      {po.totalCurrentStock} + {po.totalIncomingTransfers}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge variant="critical">
                        {po.recommendedOrderQty.toLocaleString('en-IN')} units
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold">
                      {formatInr(po.estimatedCostInr)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {po.criticalFacilities.join(', ')}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {canManageProcurement && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busyId === po.id}
                          onClick={() => handleCreatePoFromDraft(po)}
                        >
                          {busyId === po.id ? 'Creating...' : 'Prepare PO'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Active Purchase Orders Lifecycle */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Purchase Order Pipeline ({purchaseOrderRecords.length})
            </h3>
          </div>
          <span className="text-xs text-slate-500">
            Delivery &amp; reconciliation tracking
          </span>
        </div>

        {purchaseOrderRecords.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No formal purchase orders prepared yet. Click &ldquo;Prepare PO&rdquo; above to initiate a procurement workflow.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">PO ID</th>
                  <th className="px-4 py-2.5 font-medium">Medicine</th>
                  <th className="px-4 py-2.5 font-medium">Supplier</th>
                  <th className="px-4 py-2.5 font-medium">Qty / Cost</th>
                  <th className="px-4 py-2.5 font-medium">Expected</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Workflow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {purchaseOrderRecords.map((po) => (
                  <tr key={po.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                      {po.id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {medicineMap.get(po.medicine_id)?.name ?? po.medicine_id}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {po.supplier_name}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {po.quantity} • {formatInr(Number(po.estimated_cost_inr))}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">
                      {po.expected_delivery_date ?? '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge
                        variant={
                          po.status === 'received'
                            ? 'healthy'
                            : po.status === 'cancelled'
                              ? 'critical'
                              : po.status === 'pending_approval'
                                ? 'warning'
                                : 'clinical'
                        }
                      >
                        {po.status.replace('_', ' ').toUpperCase()}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-2.5 text-right space-x-1.5">
                      {po.status === 'pending_approval' && canApproveOrders && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busyId === po.id}
                          onClick={() => handleUpdatePoStatus(po.id, 'approved')}
                        >
                          Approve
                        </Button>
                      )}
                      {po.status === 'approved' && canManageProcurement && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === po.id}
                          onClick={() => handleUpdatePoStatus(po.id, 'ordered')}
                        >
                          Mark Ordered
                        </Button>
                      )}
                      {(po.status === 'ordered' || po.status === 'in_transit') &&
                        canManageProcurement && (
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busyId === po.id}
                            onClick={() => handleUpdatePoStatus(po.id, 'received')}
                          >
                            Confirm Received
                          </Button>
                        )}
                      {po.status !== 'received' &&
                        po.status !== 'cancelled' &&
                        canManageProcurement && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyId === po.id}
                            onClick={() => handleUpdatePoStatus(po.id, 'cancelled')}
                          >
                            Cancel
                          </Button>
                        )}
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
