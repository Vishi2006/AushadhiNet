# Implementation Report — AushadhiNet

## Summary of Modifications
1. **Strict Supabase RLS & Audit Immutability (`supabase/migrations/003_strict_rls_and_audit.sql`):**
   - Replaced `USING (true)` `SELECT` policies on `inventory_batches`, `consumption_logs`, `transfer_orders`, `purchase_orders`, and `notifications` with facility-scoped policies.
   - Added explicit `DENY` policies for `UPDATE` and `DELETE` on `audit_logs`.
2. **Rolling-Origin Out-of-Sample ML Backtesting (`src/lib/engine/mlForecast.ts`):**
   - Replaced in-sample MAPE with 70/30 rolling-origin out-of-sample backtesting reporting `MAE`, `RMSE`, `WAPE`, `observationCount`, `evaluationWindowDays`, and `INSUFFICIENT_DATA` when `< 7` observations exist.
3. **Explainable Redistribution (`src/lib/engine/redistribution.ts`, `types.ts`):**
   - Added `selectionReason` and `rejectedAlternatives` to `TransferProposal` and labeled Haversine distance as estimated straight-line distance.
4. **Decision Impact Report & Before/After Simulator (`RedistributionTab.tsx`, `SupplyIntelligenceTab.tsx`, `AnalyticsHistoryTab.tsx`):**
   - Added 12-point Decision Impact Report modal distinguishing *Projected Impact* from *Approved* and *Completed* actions.
   - Added confirmation dialogs for consequential transfer transitions and Before/After simulation metrics.
5. **Adversarial Test Suite (`src/lib/engine/__tests__/adversarial.test.ts`):**
   - Added tests for competing recipients, expired batches, cold-chain mismatch, and insufficient history.
