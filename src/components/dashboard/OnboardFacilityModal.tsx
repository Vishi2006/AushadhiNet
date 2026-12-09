'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Building2, Plus, Snowflake, X } from 'lucide-react';
import type { FacilityType } from '@/lib/engine/types';
import { Button } from '@/components/ui/primitives';

interface OnboardFacilityModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

export function OnboardFacilityModal({
  open,
  onClose,
  onSuccess,
}: OnboardFacilityModalProps) {
  const titleId = useId();
  const nameId = useId();
  const hfrId = useId();
  const typeId = useId();
  const coldChainId = useId();
  const sampleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  const [name, setName] = useState('');
  const [hfrCode, setHfrCode] = useState('');
  const [type, setType] = useState<FacilityType>('phc');
  const [hasColdChain, setHasColdChain] = useState(true);
  const [loadSampleInventory, setLoadSampleInventory] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    const firstInput = dialog?.querySelector<HTMLElement>(
      'input, select, button, [tabindex]:not([tabindex="-1"])'
    );
    firstInput?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialog) {
        const focusables = dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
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
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/facilities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          hfr_code: hfrCode.trim().toUpperCase(),
          type,
          has_cold_chain: hasColdChain,
          load_sample_inventory: loadSampleInventory,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Failed to onboard facility');
        return;
      }
      setName('');
      setHfrCode('');
      await onSuccess();
      onClose();
    } catch {
      setError('Network error while onboarding facility.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h3 id={titleId} className="text-sm font-semibold text-slate-900">
              Quick Onboard Facility
            </h3>
          </div>
          <button
            type="button"
            aria-label="Close facility onboarding modal"
            onClick={onClose}
            className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div aria-live="polite">
            {error && (
              <div
                role="alert"
                className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              >
                {error}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label
              htmlFor={nameId}
              className="block text-xs font-medium text-slate-700"
            >
              Facility Name
            </label>
            <input
              id={nameId}
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Amer Rural PHC"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor={hfrId}
                className="block text-xs font-medium text-slate-700"
              >
                ABDM HFR / Store License
              </label>
              <input
                id={hfrId}
                type="text"
                required
                value={hfrCode}
                onChange={(e) => setHfrCode(e.target.value)}
                placeholder="HFR-RJ-008"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor={typeId}
                className="block text-xs font-medium text-slate-700"
              >
                Facility / Store Type
              </label>
              <select
                id={typeId}
                value={type}
                onChange={(e) => setType(e.target.value as FacilityType)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              >
                <option value="local_pharmacy">Local Pharmacy</option>
                <option value="jan_aushadhi">Jan Aushadhi Kendra</option>
                <option value="phc">PHC</option>
                <option value="chc">CHC</option>
                <option value="district_hospital">District Hospital</option>
                <option value="warehouse">Warehouse</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
            <label htmlFor={coldChainId} className="flex items-center gap-2 cursor-pointer">
              <Snowflake className="h-4 w-4 text-slate-600" aria-hidden="true" />
              <span>
                <span className="block text-xs font-medium text-slate-900">
                  Cold-Chain Storage
                </span>
                <span className="block text-[11px] text-slate-600">
                  Supports 2°C–8°C biologics &amp; injectables
                </span>
              </span>
            </label>
            <input
              id={coldChainId}
              type="checkbox"
              checked={hasColdChain}
              onChange={(e) => setHasColdChain(e.target.checked)}
              className="h-4 w-4 accent-teal-700 cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-2.5 rounded-md border border-slate-200 px-3 py-2.5 hover:bg-slate-50">
            <input
              id={sampleId}
              type="checkbox"
              checked={loadSampleInventory}
              onChange={(e) => setLoadSampleInventory(e.target.checked)}
              className="h-4 w-4 accent-teal-700 cursor-pointer"
            />
            <label htmlFor={sampleId} className="cursor-pointer">
              <span className="block text-xs font-medium text-slate-900">
                Load Sample Inventory &amp; 30-Day Consumption
              </span>
              <span className="block text-[11px] text-slate-600">
                1-click populates initial batches for immediate forecasting
              </span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting ? 'Onboarding...' : 'Onboard Facility'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
