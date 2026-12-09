'use client';

import React, { useState } from 'react';
import { Building2, Plus, Snowflake, X } from 'lucide-react';
import type { FacilityType, Medicine, UserRole } from '@/lib/engine/types';
import { Button } from '@/components/ui/primitives';

interface OnboardFacilityModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
  medicines: Medicine[];
  actorId: string;
  actorRole: UserRole;
}

export function OnboardFacilityModal({
  open,
  onClose,
  onSuccess,
  medicines,
  actorId,
  actorRole,
}: OnboardFacilityModalProps) {
  const [name, setName] = useState('');
  const [hfrCode, setHfrCode] = useState('');
  const [type, setType] = useState<FacilityType>('phc');
  const [hasColdChain, setHasColdChain] = useState(true);
  const [loadSampleInventory, setLoadSampleInventory] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError('Unexpected error onboarding facility.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-slate-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Quick Onboard Facility
            </h3>
          </div>
          <button
            type="button"
            aria-label="Close facility onboarding modal"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer focus-visible:outline-2 focus-visible:outline-teal-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Facility Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Amer Rural PHC"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                ABDM HFR / Store License
              </label>
              <input
                type="text"
                required
                value={hfrCode}
                onChange={(e) => setHfrCode(e.target.value)}
                placeholder="HFR-RJ-008"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm font-mono uppercase focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Facility / Store Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as FacilityType)}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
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
            <div className="flex items-center gap-2">
              <Snowflake className="h-4 w-4 text-slate-600" />
              <div>
                <p className="text-xs font-medium text-slate-900">
                  Cold-Chain Storage
                </p>
                <p className="text-[11px] text-slate-500">
                  Supports 2°C–8°C biologics &amp; injectables
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={hasColdChain}
              onChange={(e) => setHasColdChain(e.target.checked)}
              className="h-4 w-4 accent-slate-900 cursor-pointer"
            />
          </div>

          <label className="flex items-center gap-2.5 rounded-md border border-slate-200 px-3 py-2.5 cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              checked={loadSampleInventory}
              onChange={(e) => setLoadSampleInventory(e.target.checked)}
              className="h-4 w-4 accent-slate-900"
            />
            <div>
              <p className="text-xs font-medium text-slate-900">
                Load Sample Inventory &amp; 30-Day Consumption
              </p>
              <p className="text-[11px] text-slate-500">
                1-click populates initial batches for immediate forecasting
              </p>
            </div>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              <Plus className="h-3.5 w-3.5" />
              {submitting ? 'Onboarding...' : 'Onboard Facility'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
