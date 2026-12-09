'use client';

import React, { useEffect, useId, useRef } from 'react';
import type { TransferProposal } from '@/lib/engine/types';
import { formatInr } from '@/lib/utils';
import { Button, StatusBadge } from '@/components/ui/primitives';

interface DecisionImpactModalProps {
  proposal: TransferProposal | null;
  onClose: () => void;
}

export function DecisionImpactModal({
  proposal,
  onClose,
}: DecisionImpactModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!proposal) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    const firstBtn = dialog?.querySelector<HTMLElement>('button');
    firstBtn?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialog) {
        const focusables = dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      prevFocused?.focus();
    };
  }, [proposal, onClose]);

  if (!proposal) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-5 shadow-lg space-y-3 text-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <div>
            <h3 id={titleId} className="text-sm font-semibold text-slate-900">
              Decision Impact Report (Projected)
            </h3>
            <p className="text-[11px] text-slate-600">
              Distinguishes projected impact from approved/completed actions.
            </p>
          </div>
          <StatusBadge variant="warning">PROPOSED</StatusBadge>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div><strong>Medicine:</strong> {proposal.medicineName}</div>
          <div><strong>Proposed Qty:</strong> {proposal.quantity} units</div>
          <div><strong>Donor:</strong> {proposal.donorFacilityName}</div>
          <div><strong>Recipient:</strong> {proposal.recipientFacilityName}</div>
          <div><strong>Donor Stock Remaining:</strong> {proposal.donorDaysRemainingAfter} days</div>
          <div><strong>Recipient Stock After:</strong> {proposal.recipientDaysAfter} days</div>
          <div><strong>Projected Coverage:</strong> +{proposal.stockoutDaysPrevented} days</div>
          <div><strong>Projected Wastage Saved:</strong> {formatInr(proposal.rupeesSaved)}</div>
          <div><strong>Batch &amp; Expiry:</strong> {proposal.batchNumber} ({proposal.daysUntilExpiry}d)</div>
          <div><strong>Transport:</strong> {proposal.distanceKm} km (est. straight-line)</div>
        </div>
        {proposal.selectionReason && (
          <div className="rounded border border-teal-200 bg-teal-50 p-2.5 text-teal-900">
            <strong>Selection Reason:</strong> {proposal.selectionReason}
          </div>
        )}
        {proposal.rejectedAlternatives && proposal.rejectedAlternatives.length > 0 && (
          <div className="rounded border border-slate-200 bg-slate-50 p-2.5 text-slate-700">
            <strong>Rejected Alternatives:</strong>
            <ul className="list-disc pl-4 mt-1">
              {proposal.rejectedAlternatives.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex justify-end pt-2 border-t border-slate-100">
          <Button size="sm" variant="primary" onClick={onClose}>
            Close Report
          </Button>
        </div>
      </div>
    </div>
  );
}
