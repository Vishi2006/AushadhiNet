import { haversineDistanceKm } from './redistribution';

export interface TransferProposalMetricsInput {
  donorTotalStock: number;
  donorBurnRate: number;
  recipientTotalStock: number;
  recipientBurnRate: number;
  quantity: number;
  donorLat: number | null | undefined;
  donorLng: number | null | undefined;
  recipientLat: number | null | undefined;
  recipientLng: number | null | undefined;
  donorHfrCode: string | null | undefined;
  recipientHfrCode: string | null | undefined;
}

export interface TransferProposalMetrics {
  distanceKm: number | null;
  donorDaysRemainingAfter: number | null;
  recipientDaysBefore: number | null;
  recipientDaysAfter: number | null;
  stockoutDaysPrevented: number | null;
  recipientDailyBurnRate: number | null;
  donorHfrCode: string | null;
  recipientHfrCode: string | null;
}

/**
 * Computes deterministic transfer metrics from facility stock, burn rates, and coordinates.
 * Returns null for any metric whose underlying inputs are missing or zero (no sentinel fallbacks).
 */
export function buildTransferProposalMetrics(
  input: TransferProposalMetricsInput
): TransferProposalMetrics {
  const distanceKm =
    typeof input.donorLat === 'number' &&
    typeof input.donorLng === 'number' &&
    typeof input.recipientLat === 'number' &&
    typeof input.recipientLng === 'number'
      ? Number(
          haversineDistanceKm(
            input.donorLat,
            input.donorLng,
            input.recipientLat,
            input.recipientLng
          ).toFixed(1)
        )
      : null;

  const donorDaysRemainingAfter =
    input.donorBurnRate > 0
      ? Math.max(
          0,
          Math.round(
            (input.donorTotalStock - input.quantity) / input.donorBurnRate
          )
        )
      : null;

  const hasRecipientBurn = input.recipientBurnRate > 0;
  const recipientDaysBefore = hasRecipientBurn
    ? Number((input.recipientTotalStock / input.recipientBurnRate).toFixed(1))
    : null;
  const recipientDaysAfter = hasRecipientBurn
    ? Number(
        (
          (input.recipientTotalStock + input.quantity) /
          input.recipientBurnRate
        ).toFixed(1)
      )
    : null;
  const stockoutDaysPrevented = hasRecipientBurn
    ? Math.max(0, Math.round(input.quantity / input.recipientBurnRate))
    : null;

  return {
    distanceKm,
    donorDaysRemainingAfter,
    recipientDaysBefore,
    recipientDaysAfter,
    stockoutDaysPrevented,
    recipientDailyBurnRate: hasRecipientBurn
      ? Number(input.recipientBurnRate.toFixed(1))
      : null,
    donorHfrCode: input.donorHfrCode?.trim() || null,
    recipientHfrCode: input.recipientHfrCode?.trim() || null,
  };
}
