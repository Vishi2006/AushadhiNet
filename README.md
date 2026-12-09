# AushadhiNet

[![CI](https://github.com/PranavAhuja07/AushadhiNet/actions/workflows/ci.yml/badge.svg)](https://github.com/PranavAhuja07/AushadhiNet/actions/workflows/ci.yml)

**Predictive Medicine Stockout, FEFO Expiry Intelligence & Cross-Facility Redistribution Platform**

---

## Chosen Vertical

Public-health medicine supply chains across district hospitals, community health centers (CHCs), primary health centers (PHCs), warehouses, and local pharmacies—where concurrent stockouts and batch expiries cause preventable care disruptions and inventory wastage.

---

## Approach & Logic

AushadhiNet separates **deterministic quantitative computation** from **optional LLM explanation**:

- **Forecasting (`src/lib/engine/forecast.ts`)**: Computes daily burn rates using a 60/40 Weighted Moving Average (`ENGINE_CONFIG`: 60% weight on the recent 7-day window, 40% on the prior 23-day window), then classifies stock into `CRITICAL` (`<= leadTime + 4` days), `WARNING` (`<= leadTime + 10` days), or `HEALTHY`.
- **ML Demand Backtesting (`src/lib/engine/mlForecast.ts`)**: Combines OLS linear trend with Holt's exponential smoothing and evaluates out-of-sample accuracy via a 70/30 rolling-origin split reporting **WAPE**, **MAE**, and **RMSE** (returning `INSUFFICIENT_DATA` when fewer than 7 observation days exist).
- **FEFO Expiry Scanner (`src/lib/engine/expiry.ts`)**: Evaluates batches in First-Expired-First-Out order, flagging batches where `daysUntilExpiry < quantity / dailyBurnRate` (or already expired / expiring within 90 days at zero burn) as `WASTAGE_RISK`.
- **Redistribution Solver (`src/lib/engine/redistribution.ts`)**: Weighted min-cost matching that enforces a hard **14-day donor safety floor**, prioritizes FEFO expiring batches, enforces cold-chain compatibility, and ranks donors by estimated straight-line Haversine distance.
- **Procurement (`src/lib/engine/procurement.ts`)**: Computes non-negative Purchase Order drafts for net deficits remaining after incoming transfers.
- **Grounding Guarantee**: All numbers, forecasts, dates, and transfer quantities are computed deterministically by the engine and programmatically validated against engine outputs before display (`src/lib/ai/grounding.ts`); unverified LLM responses are discarded in favor of deterministic templates (`source: "fallback"`).

---

## How It Works

1. **Telemetry & CSV Ingestion**: Facilities record batches and daily dispensing via the UI or bulk CSV upload (`/api/ingestion`, supporting downloadable sample CSVs and row-level Zod validation).
2. **Scoped Analysis (`/api/dashboard`)**: Server-side routes authenticate via Supabase SSR, enforce RBAC via `requirePermission()`, isolate facility-scoped users via `scopeDashboardDataForUser()`, and cache network datasets with `unstable_cache` (invalidated on writes via `revalidateTag`).
3. **Action & Audit**: Coordinators approve/reject/complete transfers (`/api/transfers` using atomic Postgres RPC `complete_transfer_order`), raise POs (`/api/procurement`), and trigger critical stockout/wastage alerts (`src/lib/notify`).

---

## Assumptions

- Daily consumption is recorded at the facility-medicine level; AushadhiNet is **designed to avoid patient PII**, and facility codes (e.g., `HFR-RJ-001`) are **illustrative identifiers, not real ABDM HFR IDs**.
- Inter-facility transport distances use estimated straight-line Haversine kilometers rather than road-routing APIs.
- All configuration constants (14-day safety floor, 60/40 WMA weights, lead-time buffers) live in `src/lib/engine/config.ts`.

---

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `OPENROUTER_API_KEY` (optional; falls back to deterministic templates when unset)
   - `DEMO_MODE=false` (set `DEMO_MODE=true` only in controlled demo environments to enable `/api/auth/demo`)
   - `ALERT_WEBHOOK_URL` (optional webhook for `CRITICAL_STOCKOUT` and `WASTAGE_RISK` alerts)
3. Apply `supabase/schema.sql` and `supabase/migrations/002_*.sql` through `005_*.sql` in Supabase.
4. Run locally:
   ```bash
   npm run dev
   ```

---

## Testing

- **Lint**: `npm run lint` (includes `eslint-plugin-jsx-a11y` and `@typescript-eslint/no-explicit-any: error`)
- **Typecheck**: `npx tsc --noEmit` (`strict` + `noUncheckedIndexedAccess`)
- **Unit, RBAC, Concurrency & Axe Accessibility Tests**:
  ```bash
  npm test -- --coverage
  ```
- **Production Build**: `npm run build`

---

## Security

See [docs/SECURITY.md](file:///d:/coding/AushadhiNet/docs/SECURITY.md) and [docs/ARCHITECTURE.md](file:///d:/coding/AushadhiNet/docs/ARCHITECTURE.md) for full details.

- **Privilege-Escalation Prevention**: `POST /api/auth/signup` ignores/rejects client-supplied roles and assigns `pharmacist` with `facility_id: null`; `005_prevent_role_escalation.sql` blocks non-admin role/facility changes at the database layer.
- **Email Confirmation & Demo Gate**: Production signups require email confirmation (`NODE_ENV !== 'development'`). Demo login is gated by `DEMO_MODE=true` with no hardcoded passwords or service-role keys in client bundles.
- **API Hardening**: Central `requirePermission()`, Zod `.strict()` schemas, body-size limits, generic error handling, CSP + security headers in `next.config.ts`, prompt sanitization, and per-user/per-IP token-bucket rate limiting on `/api/ai/*` and `/api/auth/*`.

---

## Limitations

- **Rate Limiter Scope**: The built-in rate limiter (`src/lib/api/rateLimit.ts`) uses an in-memory token bucket per server instance; multi-instance production deployments should back it with Redis/Upstash.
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
│   ├── dashboard/          # Role-scoped UI tabs, CSV upload card, lazy-loaded Recharts & React Flow views
│   └── ui/                 # Accessible UI primitives (Button, Card, StatusBadge)
└── lib/
    ├── ai/                 # OpenRouter client, prompt sanitizer, deterministic output grounding validator
    ├── api/                # Request body parser, generic error handler, token-bucket rate limiter
    ├── auth/               # RBAC permissions, facility scoping, requirePermission()
    ├── engine/             # Pure deterministic engines (config, forecast, mlForecast, expiry, redistribution, procurement, transfers)
    ├── ingestion/          # CSV parser and Zod row-level validator
    ├── notify/             # Alert channel abstraction & webhook implementation
    ├── seed/               # Server-only Jaipur network seeder
    └── supabase/           # SSR, browser, and server-only admin Supabase clients
```
