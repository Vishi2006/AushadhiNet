# Algorithm Documentation — AushadhiNet

## 1. Demand Forecasting (`forecast.ts` & `mlForecast.ts`)
- **60/40 Weighted Moving Average (WMA):** `0.60 * avg(last 7 days) + 0.40 * avg(prior 23 days)`.
- **ML Time-Series Forecaster:** Blends Ordinary Least Squares (OLS) linear trend with Holt's double exponential smoothing (`alpha = 0.35`, `beta = 0.15`) and 95% widening prediction intervals (`1.96 * se * sqrt(1 + h/n)`).
- **Rolling-Origin Validation:** Trains on the first 70% of observations and evaluates out-of-sample on the remaining 30%, reporting `MAE`, `RMSE`, `WAPE`, and `INSUFFICIENT_DATA` when `< 7` observations exist.

## 2. FEFO Expiry Intelligence (`expiry.ts`)
- Flags batches where `daysUntilExpiry < (batch.quantity / dailyBurnRate)` as `WASTAGE_RISK`, calculating `atRiskUnits` and `atRiskValueINR`. Expired batches (`daysUntilExpiry <= 0`) are excluded from redistribution.

## 3. Constrained Greedy Redistribution Heuristic (`redistribution.ts`)
- **Note:** Uses a deterministic constrained greedy FEFO heuristic (not global linear programming).
- **Hard Constraints:**
  1. Donor retains $\ge 14$ days of safety stock (`safetyStock14Days`).
  2. Cold-chain medicines (`requires_cold_chain`) require `has_cold_chain === true` on both donor and recipient.
  3. Prioritizes expiring FEFO batches first, then shortest estimated straight-line Haversine distance (`km`).
- Outputs `selectionReason` and `rejectedAlternatives` for every proposal.

## 4. Net-Deficit Procurement (`procurement.ts`)
- `OrderQty = ceil((DailyBurnRate * LeadTime + SafetyStock14Days) - (CurrentStock + IncomingTransfers))`.
