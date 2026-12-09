'use client';

import React from 'react';
import {
  AlertOctagon,
  ArrowLeftRight,
  Clock,
  IndianRupee,
} from 'lucide-react';
import type { NetworkAnalysisResult } from '@/lib/engine/types';
import { formatInr } from '@/lib/utils';
import { Card, StatusBadge } from '@/components/ui/primitives';

interface DashboardKpiStripProps {
  kpis: NetworkAnalysisResult['kpis'];
  isFacilityScoped: boolean;
}

export function DashboardKpiStrip({
  kpis,
  isFacilityScoped,
}: DashboardKpiStripProps) {
  return (
    <section
      aria-label="Key Performance Indicators"
      aria-live="polite"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      <Card className="p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-600">
            Critical Stockouts Predicted
          </p>
          <AlertOctagon className="h-4 w-4 text-red-600" aria-hidden="true" />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <p className="text-2xl font-semibold tracking-tight font-mono">
            {kpis.criticalStockoutsCount}
          </p>
          <StatusBadge
            variant={kpis.criticalStockoutsCount > 0 ? 'critical' : 'healthy'}
          >
            {kpis.criticalStockoutsCount > 0 ? 'CRITICAL' : 'HEALTHY'}
          </StatusBadge>
        </div>
      </Card>

      <Card className="p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-600">
            Batches at Expiry Risk
          </p>
          <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <p className="text-2xl font-semibold tracking-tight font-mono">
            {kpis.expiryRiskBatchesCount}
          </p>
          <StatusBadge
            variant={kpis.expiryRiskBatchesCount > 0 ? 'warning' : 'healthy'}
          >
            {kpis.expiryRiskBatchesCount > 0 ? 'FEFO ALERT' : 'SAFE'}
          </StatusBadge>
        </div>
      </Card>

      <Card className="p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-600">
            {isFacilityScoped
              ? 'My Connected Transfers'
              : 'Active Transfer Proposals'}
          </p>
          <ArrowLeftRight className="h-4 w-4 text-teal-700" aria-hidden="true" />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <p className="text-2xl font-semibold tracking-tight font-mono">
            {kpis.activeProposalsCount}
          </p>
          <StatusBadge variant="clinical">Min-Cost Solver</StatusBadge>
        </div>
      </Card>

      <Card className="p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-600">
            Wastage &amp; Stockout Value Saved
          </p>
          <IndianRupee className="h-4 w-4 text-emerald-600" aria-hidden="true" />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <p className="text-2xl font-semibold tracking-tight font-mono">
            {formatInr(kpis.totalWastagePreventedInr)}
          </p>
          <StatusBadge variant="healthy">Preserved</StatusBadge>
        </div>
      </Card>
    </section>
  );
}
