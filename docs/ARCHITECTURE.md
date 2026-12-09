# AushadhiNet — System Architecture

## 1. Overview
AushadhiNet is a public-health medicine supply intelligence and redistribution platform built with Next.js 16 (App Router), TypeScript, Supabase (PostgreSQL + Auth + RLS), Tailwind CSS, Recharts, React Flow (`@xyflow/react`), and the Vercel AI SDK with OpenRouter.

All quantitative forecasts, stockout dates, expiry risks, redistribution matches, and procurement quantities are computed deterministically in `src/lib/engine/`. LLMs are used only for natural-language explanation and scenario parameter extraction, and all generated outputs are validated against deterministic engine outputs before display.

## 2. Core Layers

### Frontend (`src/app/`, `src/components/`)
- **Authentication (`src/app/login/page.tsx`)**: Email/password login, self-registration (lowest-privilege `pharmacist` role with `facility_id: null`), and gated demo-mode role sign-in (`DEMO_MODE=true`).
- **Command Center (`src/app/dashboard/page.tsx`, `src/components/dashboard/CommandCenter.tsx`)**: Role-scoped operational workspace with semantic landmarks, keyboard navigation, and lazy-loaded visualization tabs (Recharts and React Flow loaded via `next/dynamic` with `ssr: false`).

### API & Authorization (`src/app/api/`, `src/lib/auth/`, `src/lib/api/`)
- **Session & RBAC (`src/lib/auth/serverAuth.ts`, `src/lib/auth/rbac.ts`)**: Server-side session resolution via `@supabase/ssr`, centralized `requirePermission()` authorization checks, and `scopeDashboardDataForUser()` backend facility isolation.
- **API Hardening (`src/lib/api/`)**: Zod `.strict()` request validation, request body size limits, per-user/per-IP rate limiting on `/api/ai/*` and `/api/auth/*`, and generic error handling.
- **Data Ingestion (`/api/ingestion`)**: CSV upload endpoint for consumption logs and inventory batches, scoped to `super_admin` and `pharmacist` (own facility) with row-level Zod validation.
- **Alert Notifications (`src/lib/notify/`)**: Channel abstraction (`EmailNotificationChannel`, `WebhookNotificationChannel`) triggered when new `CRITICAL` stockouts or `WASTAGE_RISK` alerts appear.

### Deterministic Engine (`src/lib/engine/`)
- **Configuration (`src/lib/engine/config.ts`)**: Typed constants for WMA weights (60% recent 7 days / 40% prior 23 days), 14-day donor safety floor, lead-time warning/critical buffers, and expiry thresholds.
- **Forecasting (`forecast.ts`)**: 60/40 WMA burn rate, days-of-stock, and `CRITICAL` / `WARNING` / `HEALTHY` classification.
- **ML Demand Backtesting (`mlForecast.ts`)**: OLS linear trend + Holt exponential smoothing with 70/30 rolling-origin out-of-sample backtesting (`MAE`, `RMSE`, `WAPE`, and `INSUFFICIENT_DATA` when `< 7` observations).
- **FEFO Expiry Scanner (`expiry.ts`)**: Flags batches where `daysUntilExpiry < (quantity / dailyBurnRate)` or already expired/expiring today as `WASTAGE_RISK`.
- **Redistribution Solver (`redistribution.ts`)**: Weighted min-cost matching enforcing the 14-day donor safety floor, FEFO priority, cold-chain compatibility, and Haversine straight-line distance estimation.
- **Procurement (`procurement.ts`)**: Net-deficit Purchase Order drafts (`max(0, ceil((burn * leadTime + safety14) - (stock + incoming)))`).

### Database (`supabase/`)
- **Schema & Migrations (`supabase/schema.sql`, `supabase/migrations/`)**: PostgreSQL tables for `facilities`, `medicines`, `inventory_batches`, `consumption_logs`, `transfer_orders`, `purchase_orders`, `profiles`, `notifications`, and `audit_logs`, including atomic transfer completion (`complete_transfer_order` RPC) and strict RLS + role-escalation protection.
