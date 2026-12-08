'use client';

import React, { useState } from 'react';
import {
  Flame,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AuditLog,
  Facility,
  Medicine,
  SimulationOverrides,
} from '@/lib/engine/types';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';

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

interface SimulatorAuditTabProps {
  facilities: Facility[];
  medicines: Medicine[];
  auditLogs: AuditLog[];
  simulation: SimulationOverrides | null;
  onApplySimulation: (sim: SimulationOverrides | null) => void;
}

export function SimulatorAuditTab({
  facilities,
  medicines,
  auditLogs,
  simulation,
  onApplySimulation,
}: SimulatorAuditTabProps) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runSimulation(targetPrompt: string) {
    if (!targetPrompt.trim()) return;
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

      const data = (await res.json()) as SimulationOverrides & {
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? 'Simulation failed');
        return;
      }

      onApplySimulation(data);
    } catch {
      setError('Network error running crisis simulation.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* AI Crisis Simulator */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-red-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Natural-Language AI Crisis Simulator
              </h3>
              <p className="text-xs text-slate-500">
                Translates crisis prompts into in-memory demand/lead-time overrides and re-runs the deterministic Symbolic Engine without altering Supabase data.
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

        {/* Preset Chips */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-slate-500">
            Quick Presets:
          </span>
          {PRESET_SCENARIOS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={loading}
              onClick={() => {
                setPrompt(preset.prompt);
                void runSimulation(preset.prompt);
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:border-slate-300 transition-colors cursor-pointer"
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
            placeholder="e.g., Dengue outbreak in Bagru and Sanganer, triple ORS and Paracetamol demand"
            className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          <Button type="submit" variant="primary" disabled={loading || !prompt.trim()}>
            <Sparkles className="h-3.5 w-3.5" />
            {loading ? 'Simulating...' : 'Run Crisis Simulation'}
          </Button>
        </form>

        {error && (
          <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {simulation && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Active Simulation Overlay</span>
              <StatusBadge variant="warning">In-Memory Only</StatusBadge>
            </div>
            <p>{simulation.scenarioSummary}</p>
          </div>
        )}
      </Card>

      {/* Immutable Audit Trail & Compliance */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Immutable Audit Trail ({auditLogs.length})
            </h3>
            <p className="text-xs text-slate-500">
              Append-only Supabase Postgres log with RLS enforcement for every transfer, onboarding, and seed event.
            </p>
          </div>
          <StatusBadge variant="healthy">
            <ShieldCheck className="h-3.5 w-3.5" />
            DPDP Act 2023 • Zero Patient PII • ABDM HFR Aligned
          </StatusBadge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
                <th className="px-4 py-2.5 font-medium">Actor Role</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
                <th className="px-4 py-2.5 font-medium">Entity</th>
                <th className="px-4 py-2.5 font-medium">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.slice(0, 20).map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge variant="neutral">
                      {log.actor_role.toUpperCase()}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] font-medium text-slate-900">
                    {log.action}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">
                    {log.entity_type}:{log.entity_id.slice(0, 12)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 max-w-md truncate">
                    {JSON.stringify(log.metadata)}
                  </td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No audit entries recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
