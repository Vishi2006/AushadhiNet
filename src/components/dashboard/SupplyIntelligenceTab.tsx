'use client';

import React, { useState } from 'react';
import {
  AlertOctagon,
  ArrowLeftRight,
  Clock,
  Flame,
  PackagePlus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type {
  ExpiryRiskItem,
  Facility,
  FacilityMedicineForecast,
  Medicine,
  PurchaseOrderDraft,
  SimulationOverrides,
  TransferProposal,
} from '@/lib/engine/types';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';
import { formatInr } from '@/lib/utils';
import { SupplyChatbot } from './SupplyChatbot';

const PRESET_SCENARIOS = [
  {
    label: 'Monsoon Dengue Spike',
    prompt:
      'Monsoon dengue outbreak in Bagru PHC and Sanganer CHC: triple ORS Packets and Paracetamol 500mg demand.',
  },
  {
    label: 'Cold-Chain Failure at Warehouse',
    prompt:
      'Power outage and cold-chain failure at Central Drug Warehouse: disable cold-chain transfers from warehouse.',
  },
  {
    label: 'Supplier Delay +10 Days',
    prompt:
      'Regional highway disruption causing supplier lead-time delay of +10 days across all medicines.',
  },
];

interface SupplyIntelligenceTabProps {
  scopeLabel: string;
  facilities: Facility[];
  medicines: Medicine[];
  forecasts: FacilityMedicineForecast[];
  expiryRisks: ExpiryRiskItem[];
  transferProposals: TransferProposal[];
  purchaseOrders: PurchaseOrderDraft[];
  canRunSimulation: boolean;
  simulation: SimulationOverrides | null;
  onApplySimulation: (sim: SimulationOverrides | null) => void;
}

export function SupplyIntelligenceTab({
  scopeLabel,
  facilities,
  medicines,
  forecasts,
  expiryRisks,
  transferProposals,
  purchaseOrders,
  canRunSimulation,
  simulation,
  onApplySimulation,
}: SupplyIntelligenceTabProps) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const criticalForecasts = forecasts
    .filter((f) => f.riskStatus === 'CRITICAL' || f.riskStatus === 'WARNING')
    .sort((a, b) => a.daysOfStock - b.daysOfStock);

  const wastageRisks = expiryRisks.filter((e) => e.status === 'WASTAGE_RISK');

  async function runSimulation(targetPrompt: string) {
    if (!targetPrompt.trim() || !canRunSimulation) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/ai/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: targetPrompt,
          facilities: facilities.map((f) => ({
            id: f.id,
            name: f.name,
            hfr_code: f.hfr_code,
            type: f.type,
          })),
          medicines: medicines.map((m) => ({
            id: m.id,
            name: m.name,
            requires_cold_chain: m.requires_cold_chain,
          })),
        }),
      });
      const data = (await res.json()) as SimulationOverrides & { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Simulation failed');
        return;
      }
      onApplySimulation(data);
    } catch {
      setError('Network error running simulation.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Intelligence Engine Summary Banner */}
      <Card className="p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Centralized Supply Intelligence Center
            </h2>
            <p className="text-xs text-slate-500">
              Deterministic risk detection, FEFO expiry scanning, redistribution matching, and evidence-backed recommendations.
            </p>
          </div>
          <StatusBadge variant="clinical">
            Updated {new Date().toLocaleTimeString()}
          </StatusBadge>
        </div>
      </Card>

      {/* 4-Quadrant Intelligence Overview */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 1. Predicted Shortage Risks */}
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2">
              <AlertOctagon className="h-4 w-4 text-red-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                Predicted Shortage Risks ({criticalForecasts.length})
              </h3>
            </div>
            <StatusBadge variant={criticalForecasts.length > 0 ? 'critical' : 'healthy'}>
              {criticalForecasts.length > 0 ? 'Attention Needed' : 'No Shortages'}
            </StatusBadge>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {criticalForecasts.slice(0, 8).map((f) => (
              <div
                key={`${f.facilityId}-${f.medicineId}`}
                className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-medium text-slate-900">
                    {f.medicineName} — {f.facilityName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Stock: {f.currentStock} • Burn: {f.dailyBurnRate}/day • Lead Time: {f.leadTimeDays}d
                    {f.projectedStockoutDate ? ` • Stockout: ${f.projectedStockoutDate}` : ''}
                  </p>
                </div>
                <StatusBadge variant={f.riskStatus === 'CRITICAL' ? 'critical' : 'warning'}>
                  {f.daysOfStock}d left
                </StatusBadge>
              </div>
            ))}
            {criticalForecasts.length === 0 && (
              <p className="text-xs text-slate-500">
                All authorized medicines are above lead-time safety thresholds.
              </p>
            )}
          </div>
        </Card>

        {/* 2. Expiry Wastage Risks */}
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                FEFO Expiry Risks ({wastageRisks.length})
              </h3>
            </div>
            <StatusBadge variant={wastageRisks.length > 0 ? 'warning' : 'healthy'}>
              {formatInr(wastageRisks.reduce((s, e) => s + e.atRiskValueINR, 0))} at risk
            </StatusBadge>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {wastageRisks.slice(0, 8).map((e) => (
              <div
                key={e.batchId}
                className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-medium text-slate-900">
                    {e.medicineName} ({e.batchNumber})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {e.facilityName} • Expires in {e.daysUntilExpiry}d • {e.atRiskUnits} at-risk units
                  </p>
                </div>
                <StatusBadge variant="warning">
                  {formatInr(e.atRiskValueINR)}
                </StatusBadge>
              </div>
            ))}
            {wastageRisks.length === 0 && (
              <p className="text-xs text-slate-500">
                No near-expiry wastage detected in authorized inventory.
              </p>
            )}
          </div>
        </Card>

        {/* 3. Redistribution Opportunities */}
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Redistribution Opportunities ({transferProposals.length})
              </h3>
            </div>
            <StatusBadge variant="clinical">Min-Cost FEFO</StatusBadge>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {transferProposals.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="rounded border border-slate-200 px-3 py-2 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    {p.medicineName} ({p.quantity} units)
                  </span>
                  <StatusBadge variant="healthy">
                    +{p.stockoutDaysPrevented}d coverage
                  </StatusBadge>
                </div>
                <p className="text-[11px] text-slate-600">
                  {p.donorFacilityName} → {p.recipientFacilityName} ({p.distanceKm} km) • Saves {formatInr(p.rupeesSaved)}
                </p>
              </div>
            ))}
            {transferProposals.length === 0 && (
              <p className="text-xs text-slate-500">
                No cross-facility redistribution proposals currently required.
              </p>
            )}
          </div>
        </Card>

        {/* 4. Procurement Recommendations */}
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2">
              <PackagePlus className="h-4 w-4 text-slate-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Procurement Recommendations ({purchaseOrders.length})
              </h3>
            </div>
            <StatusBadge variant="neutral">Post-Redistribution</StatusBadge>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {purchaseOrders.map((po) => (
              <div
                key={po.id}
                className="rounded border border-slate-200 px-3 py-2 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    {po.medicineName}
                  </span>
                  <StatusBadge variant="critical">
                    Order {po.recommendedOrderQty.toLocaleString('en-IN')} units
                  </StatusBadge>
                </div>
                <p className="text-[11px] text-slate-600">
                  Est. {formatInr(po.estimatedCostInr)} • Lead Time: {po.leadTimeDays}d • {po.criticalFacilities.join(', ')}
                </p>
              </div>
            ))}
            {purchaseOrders.length === 0 && (
              <p className="text-xs text-slate-500">
                No external procurement needed after internal transfers.
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* Crisis Simulator (Network-Wide Roles Only) */}
      {canRunSimulation && (
        <Card className="p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-red-600" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  AI Crisis &amp; What-If Supply Simulator
                </h3>
                <p className="text-xs text-slate-500">
                  Test outbreak surges, cold-chain outages, or supplier delays in memory without altering Supabase records.
                </p>
              </div>
            </div>
            {simulation && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onApplySimulation(null)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Simulation
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {PRESET_SCENARIOS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={loading}
                onClick={() => {
                  setPrompt(preset.prompt);
                  void runSimulation(preset.prompt);
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSimulation(prompt);
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe a supply chain disruption or demand spike..."
              className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            />
            <Button
              type="submit"
              variant="primary"
              disabled={loading || !prompt.trim()}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {loading ? 'Simulating...' : 'Run Simulation'}
            </Button>
          </form>

          {error && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          {simulation && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
              <div className="flex items-center justify-between">
                <strong>Active Simulation (In-Memory — Production Inventory Unchanged):</strong>
                <StatusBadge variant="warning">SIMULATED</StatusBadge>
              </div>
              <p>{simulation.scenarioSummary}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 pt-1 border-t border-amber-200/70">
                <div>
                  <span className="block text-[10px] text-amber-700">After: Critical Stockouts</span>
                  <span className="font-mono font-semibold">{criticalForecasts.filter((f) => f.riskStatus === 'CRITICAL').length}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-amber-700">After: Expiry Risks</span>
                  <span className="font-mono font-semibold">{wastageRisks.length}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-amber-700">After: Transfer Proposals</span>
                  <span className="font-mono font-semibold">{transferProposals.length}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-amber-700">After: POs Needed</span>
                  <span className="font-mono font-semibold">{purchaseOrders.length}</span>
                </div>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Role-Scoped AI Supply Assistant */}
      <SupplyChatbot
        scopeLabel={scopeLabel}
        forecasts={forecasts}
        expiryRisks={expiryRisks}
        transferProposals={transferProposals}
      />
    </div>
  );
}
