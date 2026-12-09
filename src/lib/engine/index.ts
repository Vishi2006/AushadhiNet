import { scanExpiryRisks } from './expiry';
import { computeFacilityForecasts } from './forecast';
import { generateProcurementDrafts } from './procurement';
import { solveRedistribution } from './redistribution';
import type {
  ConsumptionLog,
  Facility,
  InventoryBatch,
  Medicine,
  NetworkAnalysisResult,
  SimulationOverrides,
} from './types';

export * from './config';
export * from './types';
export * from './forecast';
export * from './expiry';
export * from './redistribution';
export * from './procurement';
export * from './mlForecast';
export * from './transfers';

/** Runs the full deterministic supply intelligence pipeline for a health facility network. */
export function analyzeNetwork(params: {
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  consumptionLogs: ConsumptionLog[];
  referenceDate?: Date;
  simulation?: SimulationOverrides | null;
}): NetworkAnalysisResult {
  const {
    facilities,
    medicines,
    batches,
    consumptionLogs,
    referenceDate = new Date(),
    simulation = null,
  } = params;

  const forecasts = computeFacilityForecasts({
    facilities,
    medicines,
    batches,
    consumptionLogs,
    referenceDate,
    simulation,
  });

  const expiryRisks = scanExpiryRisks({
    facilities,
    medicines,
    batches,
    forecasts,
    referenceDate,
  });

  const transferProposals = solveRedistribution({
    facilities,
    medicines,
    batches,
    forecasts,
    expiryRisks,
    referenceDate,
    simulation,
  });

  const purchaseOrders = generateProcurementDrafts({
    medicines,
    forecasts,
    transferProposals,
    simulation,
  });

  const criticalStockoutsCount = forecasts.filter(
    (f) => f.riskStatus === 'CRITICAL'
  ).length;
  const expiryRiskBatchesCount = expiryRisks.filter(
    (e) => e.status === 'WASTAGE_RISK'
  ).length;
  const activeProposalsCount = transferProposals.length;
  const totalWastagePreventedInr = Number(
    transferProposals
      .reduce((sum, p) => sum + p.rupeesSaved, 0)
      .toFixed(2)
  );

  return {
    forecasts,
    expiryRisks,
    transferProposals,
    purchaseOrders,
    kpis: {
      criticalStockoutsCount,
      expiryRiskBatchesCount,
      activeProposalsCount,
      totalWastagePreventedInr,
    },
  };
}
