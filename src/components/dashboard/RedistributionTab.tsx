'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  Send,
  Sparkles,
  Truck,
} from 'lucide-react';
import type {
  AIBrief,
  Facility,
  FacilityMedicineForecast,
  Medicine,
  TransferOrder,
  TransferProposal,
  TransferStatus,
} from '@/lib/engine/types';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';
import { formatInr } from '@/lib/utils';

interface RedistributionTabProps {
  proposals: TransferProposal[];
  forecasts: FacilityMedicineForecast[];
  transferOrders: TransferOrder[];
  facilities: Facility[];
  medicines: Medicine[];
  canApproveTransfers: boolean;
  isSimulationActive: boolean;
  onRefresh: () => Promise<void>;
}

export function RedistributionTab({
  proposals,
  forecasts,
  transferOrders,
  facilities,
  medicines,
  canApproveTransfers,
  isSimulationActive,
  onRefresh,
}: RedistributionTabProps) {
  const [briefs, setBriefs] = useState<Record<string, AIBrief>>({});
  const [loadingBriefId, setLoadingBriefId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [impactProposal, setImpactProposal] = useState<TransferProposal | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const facilityMap = useMemo(
    () => new Map(facilities.map((f) => [f.id, f])),
    [facilities]
  );
  const medicineMap = useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines]
  );

  async function handleGenerateBrief(proposal: TransferProposal) {
    setLoadingBriefId(proposal.id);
    setFeedback(null);
    try {
      const recipientForecast = forecasts.find(
        (f) =>
          f.facilityId === proposal.recipientFacilityId &&
          f.medicineId === proposal.medicineId
      );

      const res = await fetch('/api/ai/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proposal,
          recipientDaysBefore: recipientForecast?.daysOfStock,
          recipientDailyBurnRate: recipientForecast?.dailyBurnRate,
        }),
      });

      const data = (await res.json()) as AIBrief & { error?: string };
      if (!res.ok) {
        setFeedback({
          type: 'error',
          message: data.error ?? 'Failed to generate AI brief',
        });
        return;
      }

      setBriefs((prev) => ({ ...prev, [proposal.id]: data }));
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error generating AI brief.',
      });
    } finally {
      setLoadingBriefId(null);
    }
  }

  async function handleProposeTransfer(proposal: TransferProposal) {
    if (isSimulationActive) return;
    setBusyId(proposal.id);
    setFeedback(null);

    try {
      const res = await fetch('/api/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          donor_facility_id: proposal.donorFacilityId,
          recipient_facility_id: proposal.recipientFacilityId,
          medicine_id: proposal.medicineId,
          batch_id: proposal.batchId,
          quantity: proposal.quantity,
          rupees_saved: proposal.rupeesSaved,
          ai_brief: briefs[proposal.id] ?? null,
          status: 'pending_approval',
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFeedback({
          type: 'error',
          message: data.error ?? 'Failed to submit transfer proposal',
        });
        return;
      }
      setFeedback({
        type: 'success',
        message: `Transfer request submitted for approval (${proposal.quantity} units of ${proposal.medicineName}).`,
      });
      await onRefresh();
    } catch {
      setFeedback({ type: 'error', message: 'Network error proposing transfer.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdateOrderStatus(id: string, status: TransferStatus) {
    if (
      (status === 'approved' || status === 'completed' || status === 'cancelled') &&
      !window.confirm(`Confirm transition of transfer order to ${status.replace('_', ' ').toUpperCase()}?`)
    ) {
      return;
    }
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch('/api/transfers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFeedback({
          type: 'error',
          message: data.error ?? 'Failed to update transfer status',
        });
        return;
      }
      setFeedback({
        type: 'success',
        message: `Transfer order updated to ${status.replace('_', ' ').toUpperCase()}.`,
      });
      await onRefresh();
    } catch {
      setFeedback({ type: 'error', message: 'Network error updating transfer.' });
    } finally {
      setBusyId(null);
    }
  }

  function handleExportOrder(proposal: TransferProposal) {
    const brief = briefs[proposal.id];
    const text =
      brief?.formalTransferOrderText ??
      `AUSHADHINET INTER-FACILITY TRANSFER ORDER\nRef: TRF-${proposal.batchNumber}\nDonor: ${proposal.donorFacilityName} (${proposal.donorHfrCode})\nRecipient: ${proposal.recipientFacilityName} (${proposal.recipientHfrCode})\nMedicine: ${proposal.medicineName}\nBatch: ${proposal.batchNumber} (Exp: ${proposal.batchExpiryDate})\nQuantity: ${proposal.quantity} units\nDistance: ${proposal.distanceKm} km\nEstimated Value Preserved: ${formatInr(proposal.rupeesSaved)}\nStockout Days Prevented: +${proposal.stockoutDaysPrevented} days\n`;

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transfer-order-${proposal.batchNumber}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`rounded-md border px-4 py-2.5 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {isSimulationActive && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Simulation Mode active: Submitting live transfer requests is paused until you reset the simulation.
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Smart Redistribution Proposals ({proposals.length})
          </h3>
          <p className="text-xs text-slate-500">
            Human-in-the-loop workflow: Proposals require formal authorization &amp; completion before inventory is reconciled.
          </p>
        </div>
        {!canApproveTransfers && (
          <StatusBadge variant="warning">
            Proposal Mode (Coordinator Approval Required)
          </StatusBadge>
        )}
      </div>

      {proposals.length === 0 ? (
        <Card className="p-8 text-center text-xs text-slate-500">
          No eligible transfer proposals for your authorized scope.
        </Card>
      ) : (
        <div className="space-y-3">
          {proposals.map((proposal) => {
            const brief = briefs[proposal.id];
            return (
              <Card key={proposal.id} className="p-4 space-y-3">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {proposal.medicineName}
                      </span>
                      <StatusBadge variant="dark">
                        {proposal.quantity} units
                      </StatusBadge>
                      {proposal.isExpiringBatch && (
                        <StatusBadge variant="warning">
                          FEFO Rescue ({proposal.daysUntilExpiry}d left)
                        </StatusBadge>
                      )}
                      <StatusBadge variant="healthy">
                        {formatInr(proposal.rupeesSaved)} saved
                      </StatusBadge>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                      <span className="font-medium text-slate-900">
                        {proposal.donorFacilityName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        ({proposal.donorHfrCode})
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      <span className="font-medium text-slate-900">
                        {proposal.recipientFacilityName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        ({proposal.recipientHfrCode})
                      </span>
                      <span className="text-slate-300">•</span>
                      <span>{proposal.distanceKm} km</span>
                      <span className="text-slate-300">•</span>
                      <span className="font-mono text-[11px]">
                        Batch {proposal.batchNumber}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-500">
                      Projected coverage:{' '}
                      <span className="font-medium text-slate-800">
                        +{proposal.stockoutDaysPrevented} days
                      </span>{' '}
                      • Donor retains{' '}
                      <span className="font-medium text-slate-800">
                        {proposal.donorDaysRemainingAfter}d
                      </span>{' '}
                      safety buffer • {proposal.distanceKm} km straight-line
                    </p>
                    {proposal.selectionReason && (
                      <p className="text-[11px] text-teal-800">
                        {proposal.selectionReason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setImpactProposal(proposal)}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Impact Report
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      disabled={loadingBriefId === proposal.id}
                      onClick={() => handleGenerateBrief(proposal)}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {loadingBriefId === proposal.id
                        ? 'Analyzing...'
                        : brief
                          ? 'Refresh AI Brief'
                          : 'AI Explanation'}
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleExportOrder(proposal)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export
                    </Button>

                    <Button
                      size="sm"
                      variant="primary"
                      disabled={isSimulationActive || busyId === proposal.id}
                      onClick={() => handleProposeTransfer(proposal)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      {busyId === proposal.id
                        ? 'Submitting...'
                        : 'Submit for Approval'}
                    </Button>
                  </div>
                </div>

                {brief && (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                        <FileText className="h-3.5 w-3.5" />
                        Clinical Decision Explanation
                      </span>
                      <StatusBadge
                        variant={
                          brief.source === 'verified' ? 'clinical' : 'neutral'
                        }
                      >
                        {brief.source === 'verified'
                          ? 'AI-generated, verified against engine'
                          : 'template fallback'}
                      </StatusBadge>
                    </div>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                      <div>
                        <p className="font-semibold text-slate-700">Root Cause</p>
                        <p className="mt-0.5 text-slate-600">{brief.rootCause}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-700">Donor Selection</p>
                        <p className="mt-0.5 text-slate-600">{brief.whyThisDonor}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-700">Risk If Delayed</p>
                        <p className="mt-0.5 text-slate-600">{brief.riskIfDelayed}</p>
                      </div>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Transfer Workflow Pipeline */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-teal-700" />
            <h4 className="text-sm font-semibold text-slate-900">
              Transfer Approval &amp; Transit Pipeline ({transferOrders.length})
            </h4>
          </div>
          <span className="text-xs text-slate-500">
            Inventory reconciles upon Completed status
          </span>
        </div>

        {transferOrders.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No transfer orders submitted yet. Click &ldquo;Submit for Approval&rdquo; on any proposal above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Route</th>
                  <th className="px-4 py-2.5 font-medium">Medicine &amp; Qty</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transferOrders.map((order) => (
                  <tr key={order.id}>
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-slate-900">
                        {facilityMap.get(order.donor_facility_id)?.name ?? 'Donor'}
                      </span>{' '}
                      →{' '}
                      <span className="font-medium text-slate-900">
                        {facilityMap.get(order.recipient_facility_id)?.name ?? 'Recipient'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {medicineMap.get(order.medicine_id)?.name ?? 'Medicine'} •{' '}
                      <span className="font-mono font-semibold">{order.quantity}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge
                        variant={
                          order.status === 'completed'
                            ? 'healthy'
                            : order.status === 'rejected' || order.status === 'cancelled'
                              ? 'critical'
                              : order.status === 'pending_approval' || order.status === 'proposed'
                                ? 'warning'
                                : 'clinical'
                        }
                      >
                        {order.status.replace('_', ' ').toUpperCase()}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-2.5 text-right space-x-1.5">
                      {(order.status === 'proposed' ||
                        order.status === 'pending_approval') &&
                        canApproveTransfers && (
                          <>
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={busyId === order.id}
                              onClick={() =>
                                handleUpdateOrderStatus(order.id, 'approved')
                              }
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === order.id}
                              onClick={() =>
                                handleUpdateOrderStatus(order.id, 'rejected')
                              }
                            >
                              Reject
                            </Button>
                          </>
                        )}
                      {order.status === 'approved' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === order.id}
                          onClick={() =>
                            handleUpdateOrderStatus(order.id, 'in_transit')
                          }
                        >
                          Dispatch (In Transit)
                        </Button>
                      )}
                      {order.status === 'in_transit' && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busyId === order.id}
                          onClick={() =>
                            handleUpdateOrderStatus(order.id, 'completed')
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirm Receipt
                        </Button>
                      )}
                      {order.status !== 'completed' &&
                        order.status !== 'rejected' &&
                        order.status !== 'cancelled' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyId === order.id}
                            onClick={() =>
                              handleUpdateOrderStatus(order.id, 'cancelled')
                            }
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

      {/* Decision Impact Report Modal */}
      {impactProposal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-5 shadow-lg space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Decision Impact Report (Projected)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Distinguishes projected impact from approved/completed actions.
                </p>
              </div>
              <StatusBadge variant="warning">PROPOSED</StatusBadge>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div><strong>Medicine:</strong> {impactProposal.medicineName}</div>
              <div><strong>Proposed Qty:</strong> {impactProposal.quantity} units</div>
              <div><strong>Donor:</strong> {impactProposal.donorFacilityName}</div>
              <div><strong>Recipient:</strong> {impactProposal.recipientFacilityName}</div>
              <div><strong>Donor Stock Remaining:</strong> {impactProposal.donorDaysRemainingAfter} days</div>
              <div><strong>Recipient Stock After:</strong> {impactProposal.recipientDaysAfter} days</div>
              <div><strong>Projected Coverage:</strong> +{impactProposal.stockoutDaysPrevented} days</div>
              <div><strong>Projected Wastage Saved:</strong> {formatInr(impactProposal.rupeesSaved)}</div>
              <div><strong>Batch &amp; Expiry:</strong> {impactProposal.batchNumber} ({impactProposal.daysUntilExpiry}d)</div>
              <div><strong>Transport:</strong> {impactProposal.distanceKm} km (est. straight-line)</div>
            </div>
            {impactProposal.selectionReason && (
              <div className="rounded border border-teal-200 bg-teal-50 p-2.5 text-teal-900">
                <strong>Selection Reason:</strong> {impactProposal.selectionReason}
              </div>
            )}
            {impactProposal.rejectedAlternatives && impactProposal.rejectedAlternatives.length > 0 && (
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5 text-slate-700">
                <strong>Rejected Alternatives:</strong>
                <ul className="list-disc pl-4 mt-1">
                  {impactProposal.rejectedAlternatives.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end pt-2 border-t border-slate-100">
              <Button size="sm" variant="primary" onClick={() => setImpactProposal(null)}>
                Close Report
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
