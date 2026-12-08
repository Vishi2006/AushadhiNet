# AushadhiNet — Initial Project Audit & Gap Analysis

## 1. Current Architecture
- **Frontend:** Next.js 16.5 App Router (`src/app/login/page.tsx`, `src/app/dashboard/page.tsx`, `src/components/dashboard/*`) with React Flow (`@xyflow/react`) and Recharts.
- **Backend:** Next.js Route Handlers (`src/app/api/*`) using `@supabase/ssr` for session auth and `createAdminClient()` for privileged operations.
- **Database:** Supabase Postgres (`supabase/schema.sql` + `supabase/migrations/002_rbac_and_workflows.sql`).
- **Intelligence Engine:** Pure TypeScript (`src/lib/engine/`) + OpenRouter (`openrouter/free`) with deterministic fallback (`src/lib/ai/openrouter.ts`).

---

## 2. Module Classification

| Module | Classification | Notes |
|---|---|---|
| Authentication & Demo Login | **COMPLETE** | `@supabase/ssr` middleware, `/api/auth/demo`, `/api/auth/signup` |
| Backend RBAC & API Isolation | **COMPLETE** | 5 roles + `scopeDashboardDataForUser()` in `src/lib/auth/rbac.ts` |
| Supabase RLS Policies | **DEFECTIVE → FIXED** | `schema.sql` had `USING (true)` on `SELECT`; fixed in `003_strict_rls_and_audit.sql` |
| WMA Forecasting & Stockout | **COMPLETE** | 60/40 WMA in `src/lib/engine/forecast.ts` |
| ML Demand Backtesting | **PARTIAL → FIXED** | Was in-sample MAPE; upgraded to rolling-origin MAE/RMSE/WAPE |
| FEFO Expiry Intelligence | **COMPLETE** | Batch-level FEFO scanner in `src/lib/engine/expiry.ts` |
| Redistribution Solver | **PARTIAL → FIXED** | Added donor/recipient selection & rejection reasons + straight-line distance label |
| Procurement Planning | **COMPLETE** | Net-deficit PO drafts + 7-status PO lifecycle |
| Crisis Simulator | **PARTIAL → FIXED** | Added explicit Before vs. After comparison metrics |
| Decision Impact Report | **MISSING → IMPLEMENTED** | Added 12-point Impact Report distinguishing Projected vs. Completed |
| Adversarial Test Suite | **MISSING → IMPLEMENTED** | Added `adversarial.test.ts` covering competing donors, cold-chain, insufficient data |

---

## 3. Prioritized Issues & Remediation

1. **[CRITICAL] Broad `USING (true)` RLS `SELECT` Policies**
   - **Location:** `supabase/schema.sql` lines 135–175.
   - **Why it matters:** Direct Supabase client queries from a facility-scoped user could read other facilities' `inventory_batches` or `consumption_logs`.
   - **Solution:** Added `supabase/migrations/003_strict_rls_and_audit.sql` scoping `SELECT` to `facility_id` for non-network roles and locking `audit_logs` against `UPDATE`/`DELETE`.
   - **Status:** Implemented.

2. **[HIGH] In-Sample ML Accuracy Reporting**
   - **Location:** `src/lib/engine/mlForecast.ts` lines 78–86.
   - **Why it matters:** Evaluating accuracy on training records overstates predictive performance.
   - **Solution:** Implemented rolling-origin out-of-sample backtesting (first 21 days train, last 9 days test) with `MAE`, `RMSE`, `WAPE`, and `INSUFFICIENT DATA` when `< 7` observations exist.
   - **Status:** Implemented & unit-tested.

3. **[MEDIUM] Missing Donor Selection/Rejection Reasoning & Straight-Line Label**
   - **Location:** `src/lib/engine/redistribution.ts`.
   - **Why it matters:** Judges and coordinators need to know *why* a donor was chosen and *why* alternatives were excluded.
   - **Solution:** Added `selectionReason`, `rejectedAlternatives`, and explicit straight-line Haversine labeling.
   - **Status:** Implemented.

4. **[MEDIUM] Missing Before/After Simulator Comparison & Decision Impact Report**
   - **Location:** `src/components/dashboard/SupplyIntelligenceTab.tsx`, `RedistributionTab.tsx`.
   - **Why it matters:** Evaluators need to see exact Before vs. After delta and distinguish *Projected Impact* from *Completed Action*.
   - **Solution:** Added Before/After comparison cards and a 12-point Decision Impact Report modal.
   - **Status:** Implemented.
