'use client';

import React, { useMemo, useState } from 'react';
import { Boxes, PlusCircle } from 'lucide-react';
import type {
  ExpiryRiskItem,
  Facility,
  InventoryBatch,
  Medicine,
} from '@/lib/engine/types';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';
import { CsvIngestionCard } from '@/components/dashboard/CsvIngestionCard';
import { formatInr } from '@/lib/utils';

interface InventoryBatchesTabProps {
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  expiryRisks: ExpiryRiskItem[];
  ownFacilityId: string | null;
  isFacilityScoped: boolean;
  canManageInventory: boolean;
  onRefresh: () => Promise<void>;
}

export function InventoryBatchesTab({
  facilities,
  medicines,
  batches,
  expiryRisks,
  ownFacilityId,
  isFacilityScoped,
  canManageInventory,
  onRefresh,
}: InventoryBatchesTabProps) {
  const defaultFacId =
    ownFacilityId ?? facilities[0]?.id ?? '';
  const [filterFacilityId, setFilterFacilityId] = useState<string>(
    isFacilityScoped ? defaultFacId : 'ALL'
  );
  const [batchFacilityId, setBatchFacilityId] = useState<string>(defaultFacId);
  const [batchMedicineId, setBatchMedicineId] = useState<string>(
    medicines[0]?.id ?? ''
  );
  const [batchNumber, setBatchNumber] = useState('');
  const [quantity, setQuantity] = useState('100');
  const [expiryDate, setExpiryDate] = useState('2027-03-01');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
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
  const expiryMap = useMemo(
    () => new Map(expiryRisks.map((e) => [e.batchId, e])),
    [expiryRisks]
  );

  const visibleBatches = useMemo(() => {
    return batches
      .filter((b) =>
        filterFacilityId === 'ALL' ? true : b.facility_id === filterFacilityId
      )
      .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
  }, [batches, filterFacilityId]);

  async function handleAddBatch(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_batch',
          facility_id: batchFacilityId,
          medicine_id: batchMedicineId,
          batch_number: batchNumber,
          quantity: Number(quantity),
          expiry_date: expiryDate,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFeedback({
          type: 'error',
          text: data.error ?? 'Failed to add batch',
        });
        return;
      }
      setBatchNumber('');
      setFeedback({ type: 'success', text: 'Inventory batch saved.' });
      await onRefresh();
    } catch {
      setFeedback({ type: 'error', text: 'Network error saving batch.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Add / Restock Batch Form */}
      {canManageInventory && (
        <Card className="lg:col-span-4 p-4 space-y-3 h-fit">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <PlusCircle className="h-4 w-4 text-teal-700" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Add / Restock Batch
              </h3>
              <p className="text-[11px] text-slate-500">
                Batch-wise FEFO inventory registration
              </p>
            </div>
          </div>

          {feedback && (
            <div
              className={`rounded border px-3 py-2 text-xs ${
                feedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <form onSubmit={handleAddBatch} className="space-y-3">
            {!isFacilityScoped && (
              <div className="space-y-1">
                <label
                  htmlFor="batch-facility-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Facility
                </label>
                <select
                  id="batch-facility-select"
                  value={batchFacilityId}
                  onChange={(e) => setBatchFacilityId(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
                >
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="batch-medicine-select"
                className="block text-xs font-medium text-slate-700"
              >
                Medicine
              </label>
              <select
                id="batch-medicine-select"
                value={batchMedicineId}
                onChange={(e) => setBatchMedicineId(e.target.value)}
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
                htmlFor="batch-number-input"
                className="block text-xs font-medium text-slate-700"
              >
                Batch Number
              </label>
              <input
                id="batch-number-input"
                type="text"
                required
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder="e.g. ORS-2026-B9"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs font-mono uppercase focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label
                  htmlFor="batch-quantity-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Quantity
                </label>
                <input
                  id="batch-quantity-input"
                  type="number"
                  min={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs font-mono focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="batch-expiry-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Expiry Date
                </label>
                <input
                  id="batch-expiry-input"
                  type="date"
                  required
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs font-mono focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>

            <Button type="submit" variant="primary" className="w-full" disabled={saving}>
              {saving ? 'Saving...' : 'Save Inventory Batch'}
            </Button>
          </form>
        </Card>
      )}

      {/* Batch Table */}
      <Card
        className={`${
          canManageInventory ? 'lg:col-span-8' : 'lg:col-span-12'
        } overflow-hidden`}
      >
        <div className="flex flex-col gap-2 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Boxes className="h-4 w-4 text-teal-700" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Batch-Wise Inventory &amp; Expiry Monitor ({visibleBatches.length})
              </h3>
              <p className="text-xs text-slate-500">
                Sorted by earliest expiry date (FEFO)
              </p>
            </div>
          </div>

          {!isFacilityScoped && (
            <select
              value={filterFacilityId}
              onChange={(e) => setFilterFacilityId(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium focus:border-teal-700 focus:outline-none"
            >
              <option value="ALL">All Facilities</option>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="overflow-x-auto max-h-[520px]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 sticky top-0">
              <tr>
                {!isFacilityScoped && (
                  <th className="px-4 py-2.5 font-medium">Facility</th>
                )}
                <th className="px-4 py-2.5 font-medium">Medicine</th>
                <th className="px-4 py-2.5 font-medium">Batch</th>
                <th className="px-4 py-2.5 font-medium">Qty</th>
                <th className="px-4 py-2.5 font-medium">Expiry</th>
                <th className="px-4 py-2.5 font-medium">At-Risk Value</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleBatches.map((b) => {
                const exp = expiryMap.get(b.id);
                const isRisk = exp?.status === 'WASTAGE_RISK';
                return (
                  <tr key={b.id} className={isRisk ? 'bg-amber-50/40' : ''}>
                    {!isFacilityScoped && (
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {facilityMap.get(b.facility_id)?.name ?? b.facility_id}
                      </td>
                    )}
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {medicineMap.get(b.medicine_id)?.name ?? b.medicine_id}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">
                      {b.batch_number}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold">
                      {b.quantity}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">
                      {b.expiry_date}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {exp && exp.atRiskValueINR > 0
                        ? formatInr(exp.atRiskValueINR)
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge variant={isRisk ? 'warning' : 'healthy'}>
                        {isRisk ? 'EXPIRY RISK' : 'SAFE'}
                      </StatusBadge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {canManageInventory && (
        <div className="lg:col-span-12">
          <CsvIngestionCard onSuccess={onRefresh} />
        </div>
      )}
    </div>
  );
}
