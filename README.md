# AushadhiNet

**Predictive Medicine Stockout, FEFO Expiry Intelligence & Cross-Facility Redistribution Platform**

---

## Chosen Vertical

Public-health medicine supply chains across district hospitals, community health centers (CHCs), primary health centers (PHCs), warehouses, and local pharmacies—where concurrent stockouts and batch expiries cause preventable care disruptions and inventory wastage.

- **Live URL**: [https://aushadhi-net.vercel.app](https://aushadhi-net.vercel.app)
- **One-Click Demo**: Visit `/login` and click any role card (`Super Admin`, `District CMO`, `Pharmacist`, `Network Coordinator`, or `Procurement Officer`) to launch a scoped demo session (when `DEMO_MODE=true`).

**Why This Matters:** In district public-health networks, a single delayed stock transfer can leave a Primary Health Centre (PHC) out of essential medicines like ORS, insulin, or antibiotics for 4–7 days of supplier lead time, while nearby facilities simultaneously hold expiring batches. AushadhiNet pairs deterministic FEFO + min-cost redistribution with server-grounded AI briefs so coordinators act before stockouts occur.

### Judge Quick Check (2 minutes)

| What to verify | Where / how |
|---|---|
| **Live demo** | [https://aushadhi-net.vercel.app](https://aushadhi-net.vercel.app), then click any demo role on `/login` |
| **Stockout prediction** | Dashboard → **Supply Intelligence** tab: days-left vs. lead time |
| **FEFO / expiry** | Dashboard → **Inventory & Batches** tab: earliest-expiry first, wastage risk |
| **Smart redistribution** | Dashboard → **Redistribution Center** tab: proposals with donor 14-day safety floor |
| **Grounded AI explanation** | Open any proposal → **AI Explanation**: numbers are recomputed on the server |
| **Security** | [docs/SECURITY.md](docs/SECURITY.md), `supabase/migrations/005`–`008`, `supabase/tests/` |
| **Tests** | `npm ci && npm run test:coverage` (97 tests across 21 files) |
| **Accessibility** | `npm run lint` (`jsx-a11y`) and `src/components/__tests__/a11y.test.tsx` (`axe-core`) |

### Criteria to Evidence

| Criterion | Implementation | Verification / Tests |
|---|---|---|
| **FEFO Expiry Intelligence** | [expiry.ts](src/lib/engine/expiry.ts) | [engineComprehensive.test.ts](src/lib/engine/__tests__/engineComprehensive.test.ts), [adversarial.test.ts](src/lib/engine/__tests__/adversarial.test.ts) |
| **Demand Forecasting (WMA + ML)** | [forecast.ts](src/lib/engine/forecast.ts), [mlForecast.ts](src/lib/engine/mlForecast.ts) | [engine.test.ts](src/lib/engine/__tests__/engine.test.ts), [mlForecast.test.ts](src/lib/engine/__tests__/mlForecast.test.ts) |
| **Min-Cost Redistribution** | [redistribution.ts](src/lib/engine/redistribution.ts), [transfers.ts](src/lib/engine/transfers.ts) | [transfersLifecycle.test.ts](src/lib/engine/__tests__/transfersLifecycle.test.ts), [engineComprehensive.test.ts](src/lib/engine/__tests__/engineComprehensive.test.ts) |
| **RBAC & DB Security** | [rbac.ts](src/lib/auth/rbac.ts), [006_harden_auth_and_rpc.sql](supabase/migrations/006_harden_auth_and_rpc.sql), [007_lock_direct_writes.sql](supabase/migrations/007_lock_direct_writes.sql) | [rbacComprehensive.test.ts](src/lib/auth/__tests__/rbacComprehensive.test.ts), [noClientDbWrites.test.ts](src/lib/api/__tests__/noClientDbWrites.test.ts) |
| **AI Grounding & Explainability** | [grounding.ts](src/lib/ai/grounding.ts), [explainFallback.ts](src/lib/ai/explainFallback.ts), [sanitize.ts](src/lib/ai/sanitize.ts) | [grounding.test.ts](src/lib/ai/__tests__/grounding.test.ts), [openrouter.test.ts](src/lib/ai/__tests__/openrouter.test.ts) |
| **Accessibility (WCAG AA)** | [CommandCenter.tsx](src/components/dashboard/CommandCenter.tsx), [AnalyticsHistoryTab.tsx](src/components/dashboard/AnalyticsHistoryTab.tsx) | [a11y.test.tsx](src/components/__tests__/a11y.test.tsx), [AnalyticsHistoryTab.test.tsx](src/components/__tests__/AnalyticsHistoryTab.test.tsx) |

### Platform Walkthrough & Screenshots

| View | What It Demonstrates | Screenshot |
|---|---|---|
| **1. Role-Based Demo Access & Login** | One-click role-isolated demo sessions (`Super Admin`, `District CMO`, `PHC/Local Pharmacist`, `Hospital Admin`, `Procurement Officer`, `Network Coordinator`) alongside standard credential login. | ![Role-Based Demo Access and Login](docs/screenshots/login.png) |
| **2. Network Overview & Supply Topology** | Live KPIs (7 critical stockouts, 6 FEFO expiry risks, ₹2,73,420 preserved), interactive React Flow facility topology, and per-facility medicine coverage & 14-day consumption breakdown. | ![Network Overview and Supply Topology](docs/screenshots/network-overview.jpg) |
| **3. Centralized Supply Intelligence** | Deterministic shortage alerts (`days left` vs lead time), FEFO expiry risk ranking, min-cost redistribution opportunities, and post-redistribution procurement recommendations. | ![Centralized Supply Intelligence Center](docs/screenshots/supply-intelligence.jpg) |
| **4. ML Demand Forecast & Stock Runway** | Rolling backtest accuracy (`94.4%`, `MAE 14.39`, `RMSE 17.24`), 14-day predicted demand with 95% confidence band, and facility-level stock runway comparison against the 14-day safety floor. | ![ML Demand Forecast and Stock Runway](docs/screenshots/ml-forecast.png) |
| **5. Smart Redistribution Proposals** | Human-in-the-loop FEFO rescue proposals with Haversine distance, donor safety-buffer verification, ₹ savings, Impact Report, and grounded AI Explanation. | ![Smart Redistribution Proposals](docs/screenshots/redistribution.jpg) |
| **6. Registered Facilities & Cold-Chain** | Facility directory with HFR/license codes, facility types (`District Hospital`, `CHC`, `PHC`, `Warehouse`, `Jan Aushadhi`, `Local Pharmacy`), and `2°C–8°C` cold-chain status. | ![Registered Facilities and Cold-Chain Directory](docs/screenshots/facilities.png) |

---

## Approach & Logic

AushadhiNet separates **deterministic quantitative computation** from **optional LLM explanation**:

- **Forecasting (`src/lib/engine/forecast.ts`)**: Computes daily burn rates using a 60/40 Weighted Moving Average (`ENGINE_CONFIG`: 60% weight on the recent 7-day window, 40% on the prior 23-day window), then classifies stock into `CRITICAL` (`<= leadTime + 4` days), `WARNING` (`<= leadTime + 10` days), or `HEALTHY`.
- **ML Demand Backtesting (`src/lib/engine/mlForecast.ts`)**: Combines OLS linear trend with Holt's exponential smoothing and evaluates out-of-sample accuracy via a 70/30 rolling-origin split reporting **WAPE**, **MAE**, and **RMSE** (returning `INSUFFICIENT_DATA` when fewer than 7 observation days exist).
- **FEFO Expiry Scanner (`src/lib/engine/expiry.ts`)**: Evaluates batches in First-Expired-First-Out order, flagging batches where `daysUntilExpiry < quantity / dailyBurnRate` (or already expired / expiring within 90 days at zero burn) as `WASTAGE_RISK`.
- **Redistribution Solver (`src/lib/engine/redistribution.ts`)**: Weighted min-cost matching that enforces a hard **14-day donor safety floor**, prioritizes FEFO expiring batches, enforces cold-chain compatibility, and ranks donors by estimated straight-line Haversine distance.
- **Procurement (`src/lib/engine/procurement.ts`)**: Computes non-negative Purchase Order drafts for net deficits remaining after incoming transfers.
- **Server-Side AI Grounding (`src/lib/ai/grounding.ts`)**: `/api/ai/chat` and `/api/ai/explain` recompute all telemetry and transfer proposals on the server (never trusting client-supplied numbers or context). Every number, date, medicine, and facility in an LLM response is programmatically validated against the deterministic engine output; unverified outputs are discarded in favor of deterministic templates (`source: "fallback"`).

---

## How It Works

1. **Telemetry & CSV Ingestion**: Facilities record batches and daily dispensing via the UI or bulk CSV upload (`/api/ingestion`, supporting downloadable sample CSVs and row-level Zod validation).
2. **Scoped Analysis (`/api/dashboard`)**: Server-side routes authenticate via Supabase SSR, enforce RBAC via `requirePermission()`, isolate facility-scoped users via `scopeDashboardDataForUser()`, and cache network datasets with `unstable_cache` (invalidated on writes via `revalidateTag`).
3. **Validated Transfer Lifecycle & Alerts**: `POST /api/transfers` validates batch ownership, quantity, expiry, cold-chain compatibility, and the 14-day donor safety floor server-side, computes `rupees_saved` on the server, enforces separation of duties (transfer creator cannot approve), and executes atomic inventory reconciliation via Postgres RPC `complete_transfer_order`. Critical stockouts and wastage risks trigger configurable webhook alerts (`src/lib/notify`).

---

## Assumptions

- Daily consumption is recorded at the facility-medicine level; AushadhiNet is **designed to avoid patient PII**, and facility codes (e.g., `HFR-RJ-001`) are **illustrative identifiers, not real ABDM HFR IDs**.
- Inter-facility transport distances use estimated straight-line Haversine kilometers rather than road-routing APIs.
- All engine constants (14-day safety floor, 60/40 WMA weights, lead-time buffers) live in `src/lib/engine/config.ts`.

---

## Problem to Code Map

| Problem Need | Feature | Files |
|---|---|---|
| **Pre-stockout prediction & days-left vs lead time** | 60/40 WMA burn rate, 14-day ML ridge forecast, lead-time + buffer alerts | [forecast.ts](src/lib/engine/forecast.ts), [mlForecast.ts](src/lib/engine/mlForecast.ts), [config.ts](src/lib/engine/config.ts) |
| **Essential medicine prioritization** | Facility-medicine criticality ranking (`CRITICAL` / `WARNING` / `HEALTHY`) | [forecast.ts](src/lib/engine/forecast.ts), [SupplyIntelligenceTab.tsx](src/components/dashboard/SupplyIntelligenceTab.tsx) |
| **FEFO & expiry wastage prevention** | Earliest-expiry batch sorting, 30-day wastage risk & INR value at risk | [expiry.ts](src/lib/engine/expiry.ts), [InventoryBatchesTab.tsx](src/components/dashboard/InventoryBatchesTab.tsx) |
| **Smart redistribution (14-day donor floor & cold chain)** | Min-cost Haversine solver with 14-day donor safety floor & `2°C–8°C` compatibility | [redistribution.ts](src/lib/engine/redistribution.ts), [transferMetrics.ts](src/lib/engine/transferMetrics.ts), [transfers/route.ts](src/app/api/transfers/route.ts) |
| **Procurement drafts** | Post-redistribution deficit aggregation & `OrderQty >= 0` PO drafts | [procurement.ts](src/lib/engine/procurement.ts), [procurement/route.ts](src/app/api/procurement/route.ts) |
| **Grounded AI explanations** | Numeric/entity grounding validator with deterministic template fallback | [grounding.ts](src/lib/ai/grounding.ts), [explainFallback.ts](src/lib/ai/explainFallback.ts), [ai/explain/route.ts](src/app/api/ai/explain/route.ts) |

---

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `OPENROUTER_API_KEY` (optional; falls back to deterministic templates when unset)
   - `DEMO_MODE=false` (set `DEMO_MODE=true` only in controlled demo environments to enable `/api/auth/demo`; demo sessions are blocked from destructive endpoints)
   - `ALERT_WEBHOOK_URL` (optional webhook for `CRITICAL_STOCKOUT` and `WASTAGE_RISK` alerts)
   - `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (optional distributed rate-limit store)
3. Initialize the database using **either** [`supabase/schema.sql`](supabase/schema.sql) alone (consolidated schema) **or** [`supabase/migrations/001_initial_schema.sql`](supabase/migrations) through `008_audit_is_demo.sql` in order (or `supabase db push` / `supabase start`) — **never both**. Verify with: `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'audit_logs' and column_name = 'is_demo';`
4. Run locally:
   ```bash
   npm run dev
   ```

---

## Testing

- **Lint**: `npm run lint` (includes `eslint-plugin-jsx-a11y` and `@typescript-eslint/no-explicit-any: error`)
- **Typecheck**: `npm run typecheck` (`strict` + `noUncheckedIndexedAccess`)
- **Dead-code check**: `npm run deadcode` (`knip`)
- **Unit, RBAC, API Trust-Boundary & jsdom Axe Tests** (writes coverage summary to `coverage/coverage-summary.json`):
  ```bash
  npm run test:coverage
  ```
- **Database pgTAP Security & Concurrency Tests** (role escalation, direct-write lockdown, RPC lockdown, `dblink` parallel completion):
  ```bash
  supabase start && supabase test db
  ```
- **WCAG AA Accessibility & Keyboard E2E Tests** (Playwright + `@axe-core/playwright` including `color-contrast` against built app; dashboard E2E requires a Supabase backend with `DEMO_MODE=true`):
  ```bash
  npm run build && npm run test:e2e
  ```

### Verification Status

| Check | Command | Execution |
|---|---|---|
| ESLint (`--max-warnings 0`) | `npm run lint` | Automated in CI |
| TypeScript (`strict`) | `npm run typecheck` | Automated in CI |
| Dead-code (`knip`) | `npm run deadcode` | Automated in CI |
| Unit, RBAC, API & jsdom A11y | `npm run test:coverage` | Automated in CI |
| Production build | `npm run build` | Automated in CI |
| Database pgTAP security & concurrency | `supabase start && supabase test db` | Manual / local Supabase |
| Playwright WCAG AA E2E | `npm run test:e2e` | Manual / local Supabase + `DEMO_MODE=true` |

---

## Security

See [docs/SECURITY.md](docs/SECURITY.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full details.

- **Database & Signup Privilege-Escalation Prevention**: `POST /api/auth/signup` rejects client-supplied roles via `.strict()` Zod and assigns `pharmacist` with `facility_id: null`. `005_prevent_role_escalation.sql`, `006_harden_auth_and_rpc.sql`, and `007_lock_direct_writes.sql` enforce lowest-privilege defaults via `auth.users` and `profiles` triggers, restrict `profiles` `UPDATE` to `grant update (full_name) on public.profiles to authenticated`, revoke direct client table writes (`anon`, `authenticated`), restrict `profiles`/`audit_logs` `SELECT` policies, and lock down `SECURITY DEFINER` RPCs to `service_role` only.
- **Self-Signup & Demo Isolation**: Self-signup accounts are auto-confirmed for frictionless onboarding and are strictly assigned the lowest-privilege `pharmacist` role with `facility_id: null` (enforced by `.strict()` Zod + `005`/`006` DB triggers), so unverified users cannot access any facility data until a `super_admin` assigns them. Demo login has no hardcoded passwords or service-role keys in client bundles, flags demo users with `app_metadata.is_demo`, and blocks demo sessions from `/api/seed`, `PATCH /api/admin/users`, and `POST /api/medicines`.
- **API Hardening & CSP**: Central `requirePermission()`, `.strict()` Zod schemas, 64 KB / 2 MB body-size caps, PII-free structured error logging (`src/lib/log.ts`), per-request nonce CSP (no `'unsafe-inline'`/`'unsafe-eval'` in production `script-src` or `style-src`), `Strict-Transport-Security`, `Permissions-Policy`, prompt sanitization, and bounded rate limiting on `/api/ai/*` and `/api/auth/*` (deriving IP from `x-vercel-forwarded-for`, honoring `x-real-ip`/`x-forwarded-for` only when `TRUSTED_PROXY=true`).

---

## Limitations

- **Self-Signup Auto-Confirmation**: Self-registered accounts are auto-confirmed without email verification; residual risk is mitigated because new accounts receive `pharmacist` with `facility_id: null` and cannot view or mutate any facility until elevated by a `super_admin`.
- **Demo Mode**: `DEMO_MODE` must remain off (`false` or unset) in production; in dedicated disposable demo environments (`DEMO_MODE=true`), a persistent `Demo session` banner is shown and destructive admin endpoints (`/api/seed`, `PATCH /api/admin/users`, `POST /api/medicines`) remain blocked.
- **Rate Limiter Default**: When `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` are unset, the rate limiter falls back to a bounded in-memory token bucket per server instance.
- **Distance Estimation**: Straight-line Haversine distance does not account for road network conditions or mountain/rural terrain travel times.
- **Single-District Seed**: Built-in seed data models an illustrative Jaipur district network for demonstration.

---

## Project Structure

```text
src/
├── app/
│   ├── api/                # Hardened Route Handlers (auth, dashboard, transfers, procurement, inventory, ingestion, ai/*, admin, seed)
│   ├── dashboard/          # Authenticated Command Center page
│   └── login/              # Login, self-registration, and gated demo access
├── components/
│   ├── dashboard/          # Modular role-scoped UI tabs, CSV upload card, lazy-loaded Recharts & React Flow views
│   └── ui/                 # Accessible UI primitives (Button, Card, StatusBadge)
├── lib/
│   ├── ai/                 # OpenRouter client, prompt sanitizer, server-grounded output validator, null-aware fallback
│   ├── api/                # Trusted-IP parser, body-size limits, structured error handler, bounded/Upstash rate limiter
│   ├── auth/               # RBAC permissions, facility scoping, requirePermission() with demo-session guard
│   ├── dashboard/          # Cached server-side scoped dashboard loader shared across routes
│   ├── engine/             # Pure deterministic engines (config, forecast, mlForecast, expiry, redistribution, transferMetrics, procurement, transfers)
│   ├── ingestion/          # CSV parser and Zod row-level validator
│   ├── notify/             # Alert channel abstraction & webhook implementation
│   ├── seed/               # Server-only Jaipur network seeder
│   ├── supabase/           # SSR, browser, and server-only admin Supabase clients
│   └── log.ts              # PII-free structured server error logger
└── proxy.ts                # Next.js 16 proxy with per-request nonce CSP & auth redirects
supabase/
├── migrations/             # 001_initial_schema.sql through 007_lock_direct_writes.sql
├── tests/                  # 01_security_and_concurrency.sql, 02_direct_writes.sql pgTAP suites
└── schema.sql              # Consolidated idempotent schema
tests/
└── e2e/                    # Playwright + @axe-core/playwright WCAG AA & keyboard navigation tests
```
