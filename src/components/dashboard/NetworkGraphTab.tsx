'use client';

import React, { useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { Snowflake, X } from 'lucide-react';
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
  ConsumptionLog,
  Facility,
  FacilityMedicineForecast,
  InventoryBatch,
  Medicine,
  RiskStatus,
  TransferProposal,
} from '@/lib/engine/types';
import { Card, StatusBadge } from '@/components/ui/primitives';

interface FacilityNodeData extends Record<string, unknown> {
  facility: Facility;
  worstRisk: RiskStatus;
  criticalCount: number;
  warningCount: number;
  totalUnits: number;
  isOwnFacility: boolean;
  isPartnerOnly: boolean;
}

function FacilityNode({ data }: NodeProps<Node<FacilityNodeData>>) {
  const {
    facility,
    worstRisk,
    criticalCount,
    warningCount,
    totalUnits,
    isOwnFacility,
    isPartnerOnly,
  } = data;

  const badgeVariant = isPartnerOnly
    ? 'clinical'
    : worstRisk === 'CRITICAL'
      ? 'critical'
      : worstRisk === 'WARNING'
        ? 'warning'
        : 'healthy';

  return (
    <div
      className={`w-56 rounded-lg border bg-white p-3 shadow-xs transition-colors cursor-pointer ${
        isOwnFacility
          ? 'border-teal-600 ring-1 ring-teal-600/20'
          : 'border-slate-200 hover:border-slate-400'
      }`}
    >
      <Handle type="target" position={Position.Top} className="!bg-slate-400" />
      <Handle type="source" position={Position.Bottom} className="!bg-slate-400" />

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-slate-900">
            {facility.name}
          </p>
          <p className="text-[11px] font-mono text-slate-500">
            {facility.hfr_code}
            {isOwnFacility ? ' • YOU' : ''}
          </p>
        </div>
        <StatusBadge variant={badgeVariant}>
          {isPartnerOnly ? 'PARTNER' : worstRisk}
        </StatusBadge>
      </div>

      <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-600">
        <span>
          {isPartnerOnly
            ? 'Connected Transfer Node'
            : `${totalUnits.toLocaleString('en-IN')} units`}
        </span>
        <div className="flex items-center gap-2">
          {facility.has_cold_chain && (
            <span
              className="inline-flex items-center gap-0.5 text-slate-500"
              title="Cold-Chain Active"
            >
              <Snowflake className="h-3 w-3" />
            </span>
          )}
          {!isPartnerOnly && criticalCount > 0 && (
            <span className="font-medium text-red-600">{criticalCount} crit</span>
          )}
          {!isPartnerOnly && criticalCount === 0 && warningCount > 0 && (
            <span className="font-medium text-amber-700">{warningCount} warn</span>
          )}
        </div>
      </div>
    </div>
  );
}

const nodeTypes = { facilityNode: FacilityNode };

interface NetworkGraphTabProps {
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  consumptionLogs: ConsumptionLog[];
  forecasts: FacilityMedicineForecast[];
  transferProposals: TransferProposal[];
  ownFacilityId?: string | null;
  isFacilityScoped?: boolean;
}

export function NetworkGraphTab({
  facilities,
  medicines,
  batches,
  consumptionLogs,
  forecasts,
  transferProposals,
  ownFacilityId = null,
  isFacilityScoped = false,
}: NetworkGraphTabProps) {
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(
    ownFacilityId ?? facilities[0]?.id ?? null
  );

  const medicineMap = useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines]
  );

  const nodes: Node<FacilityNodeData>[] = useMemo(() => {
    const presetCoords: Record<string, { x: number; y: number }> = {
      'HFR-RJ-005': { x: 240, y: 20 },
      'HFR-RJ-001': { x: 540, y: 20 },
      'HFR-RJ-003': { x: 60, y: 185 },
      'HFR-RJ-002': { x: 340, y: 185 },
      'HFR-RJ-004': { x: 620, y: 185 },
      'HFR-RJ-006': { x: 200, y: 345 },
      'HFR-RJ-007': { x: 500, y: 345 },
    };

    let overflowIdx = 0;

    return facilities.map((facility) => {
      const isOwnFacility = Boolean(ownFacilityId && facility.id === ownFacilityId);
      const isPartnerOnly = Boolean(isFacilityScoped && !isOwnFacility);

      const facForecasts = forecasts.filter((f) => f.facilityId === facility.id);
      const criticalCount = facForecasts.filter((f) => f.riskStatus === 'CRITICAL').length;
      const warningCount = facForecasts.filter((f) => f.riskStatus === 'WARNING').length;
      const worstRisk: RiskStatus =
        criticalCount > 0 ? 'CRITICAL' : warningCount > 0 ? 'WARNING' : 'HEALTHY';
      const totalUnits = batches
        .filter((b) => b.facility_id === facility.id)
        .reduce((sum, b) => sum + b.quantity, 0);

      let pos = presetCoords[facility.hfr_code];
      if (!pos) {
        pos = {
          x: 60 + (overflowIdx % 3) * 280,
          y: 515 + Math.floor(overflowIdx / 3) * 155,
        };
        overflowIdx++;
      }

      return {
        id: facility.id,
        type: 'facilityNode',
        position: pos,
        data: {
          facility,
          worstRisk,
          criticalCount,
          warningCount,
          totalUnits,
          isOwnFacility,
          isPartnerOnly,
        },
      };
    });
  }, [facilities, forecasts, batches, ownFacilityId, isFacilityScoped]);

  const edges: Edge[] = useMemo(() => {
    return transferProposals.map((proposal) => ({
      id: proposal.id,
      source: proposal.donorFacilityId,
      target: proposal.recipientFacilityId,
      animated: true,
      label: `${proposal.medicineName.split(' ')[0]} (${proposal.quantity})`,
      labelStyle: { fontSize: 10, fill: '#0f172a', fontWeight: 600 },
      labelBgStyle: { fill: '#ffffff', fillOpacity: 0.9 },
      style: {
        stroke: proposal.isExpiringBatch ? '#d97706' : '#0f766e',
        strokeWidth: 1.75,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: proposal.isExpiringBatch ? '#d97706' : '#0f766e',
      },
    }));
  }, [transferProposals]);

  const selectedFacility =
    facilities.find((f) => f.id === selectedFacilityId) ?? null;

  const isSelectedPartnerOnly = Boolean(
    isFacilityScoped && selectedFacility && selectedFacility.id !== ownFacilityId
  );

  const selectedForecasts = useMemo(
    () =>
      isSelectedPartnerOnly
        ? []
        : forecasts.filter((f) => f.facilityId === selectedFacilityId),
    [forecasts, selectedFacilityId, isSelectedPartnerOnly]
  );

  const selectedBatches = useMemo(
    () =>
      isSelectedPartnerOnly
        ? []
        : batches
            .filter((b) => b.facility_id === selectedFacilityId && b.quantity > 0)
            .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date)),
    [batches, selectedFacilityId, isSelectedPartnerOnly]
  );

  const burnChartData = useMemo(() => {
    if (!selectedFacilityId || isSelectedPartnerOnly) return [];
    const byDate = new Map<string, number>();
    for (const log of consumptionLogs) {
      if (log.facility_id !== selectedFacilityId) continue;
      byDate.set(log.date, (byDate.get(log.date) ?? 0) + log.units_consumed);
    }
    return [...byDate.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-14)
      .map(([date, units]) => ({
        date: date.slice(5),
        units,
      }));
  }, [consumptionLogs, selectedFacilityId, isSelectedPartnerOnly]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* React Flow Network Topology */}
      <Card className="lg:col-span-7 overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {isFacilityScoped
                ? 'My Store & Connected Transfer Partners'
                : 'District Supply Network Topology'}
            </h3>
            <p className="text-xs text-slate-500">
              Click any node to inspect authorized stock &amp; transfer links
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-red-600" />
              Critical
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Warning / FEFO
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-600" />
              Healthy
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-teal-700" />
              Transfer
            </span>
          </div>
        </div>

        <div
          role="img"
          aria-label={`Supply network topology showing ${facilities.length} facilities and ${edges.length} transfer connections`}
          className="h-[460px] w-full bg-slate-50/60"
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            onNodeClick={(_, node) => setSelectedFacilityId(node.id)}
          >
            <Background color="#cbd5e1" gap={20} size={1} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        <details className="border-t border-slate-200 px-4 py-2 text-xs text-slate-700">
          <summary className="cursor-pointer font-medium text-slate-800">
            Accessible Topology Summary ({facilities.length} facilities, {edges.length} transfer links)
          </summary>
          <ul className="mt-2 space-y-1 list-disc pl-5">
            {transferProposals.slice(0, 10).map((p) => (
              <li key={p.id}>
                {p.donorFacilityName} → {p.recipientFacilityName}: {p.quantity} units of {p.medicineName} ({p.distanceKm} km)
              </li>
            ))}
            {transferProposals.length === 0 && (
              <li>No active transfer links between facilities.</li>
            )}
          </ul>
        </details>
      </Card>

      {/* Facility Inspector Drawer */}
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
                <p className="mt-0.5 text-xs text-slate-500">
                  {selectedFacility.type.replace('_', ' ').toUpperCase()} •{' '}
                  {selectedFacility.has_cold_chain
                    ? 'Cold-Chain Certified'
                    : 'Ambient Storage Only'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close facility inspector"
                onClick={() => setSelectedFacilityId(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer focus-visible:outline-2 focus-visible:outline-teal-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isSelectedPartnerOnly ? (
              <div className="p-5 space-y-3 text-xs text-slate-600">
                <StatusBadge variant="clinical">
                  Connected Supply Partner
                </StatusBadge>
                <p>
                  This organization is connected to your facility via an active or proposed stock redistribution link.
                </p>
                <p className="text-slate-500">
                  Per facility-level data isolation, internal batch quantities and consumption histories of external facilities are restricted to authorized network coordinators.
                </p>
              </div>
            ) : (
              <div className="flex-1 space-y-4 p-4 overflow-y-auto max-h-[460px]">
                {/* Forecast Summary Table */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Medicine Coverage Forecast
                  </h4>
                  <div className="overflow-x-auto rounded border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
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
                            <td className="px-2.5 py-2 font-mono">
                              {f.currentStock}
                            </td>
                            <td className="px-2.5 py-2 font-mono">
                              {f.dailyBurnRate}
                            </td>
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

                {/* Recharts 14-day Burn Rate */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    14-Day Aggregate Consumption (Units/Day)
                  </h4>
                  <div
                    role="img"
                    aria-label={`14-day aggregate consumption chart for ${selectedFacility.name}`}
                    className="h-36 w-full rounded border border-slate-200 p-2"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={burnChartData}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="#e2e8f0"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="date"
                          tick={{ fontSize: 10, fill: '#64748b' }}
                        />
                        <YAxis
                          tick={{ fontSize: 10, fill: '#64748b' }}
                          width={32}
                        />
                        <Tooltip
                          contentStyle={{
                            fontSize: '12px',
                            borderRadius: '6px',
                            border: '1px solid #e2e8f0',
                          }}
                        />
                        <Bar
                          dataKey="units"
                          fill="#0f766e"
                          radius={[2, 2, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Batch-Level Inventory */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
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
                          <p className="font-mono text-[11px] text-slate-500">
                            {b.batch_number} • Exp: {b.expiry_date}
                          </p>
                        </div>
                        <span className="font-mono font-semibold text-slate-900">
                          {b.quantity} units
                        </span>
                      </div>
                    ))}
                    {selectedBatches.length === 0 && (
                      <p className="text-xs text-slate-500">
                        No active stock batches.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="flex h-[460px] items-center justify-center p-6 text-center text-xs text-slate-500">
            Select a node on the network graph to inspect details.
          </div>
        )}
      </Card>
    </div>
  );
}
