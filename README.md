# AushadhiNet — AI-Powered Healthcare Medicine Supply Intelligence Platform

AushadhiNet is a **Neuro-Symbolic Last-Mile Healthcare Supply Chain Intelligence Platform** built with **Next.js 16 (App Router, TypeScript)**, **Supabase (Postgres + SSR Auth + RLS)**, a **100% deterministic TypeScript Symbolic & ML Engine**, and an **OpenRouter (`openrouter/free`) Neural Engine**.

It connects **District Hospitals, CHCs, PHCs, Central Drug Warehouses, Jan Aushadhi Kendras, and Local Retail Pharmacies** to prevent essential medicine stockouts and eliminate FEFO expiry wastage before they happen.

---

## How Each Hub Connects (Network Topology)

AushadhiNet models a multi-tier district supply network where upstream hubs with near-expiry surpluses are matched with downstream clinics and local pharmacies facing predicted shortages—while strictly enforcing **14-day donor safety stock**, **cold-chain (2°C–8°C) compatibility**, and **minimum Haversine distance**:

```mermaid
flowchart TB
    CDW["Central Drug Warehouse (HFR-RJ-005)<br/>Cold-Chain: YES • FEFO Surplus Hub"]
    SMS["SMS District Hospital (HFR-RJ-001)<br/>Cold-Chain: YES • Near-Expiry Paracetamol"]
    JAK["Bapu Nagar Jan Aushadhi Kendra (HFR-RJ-006)<br/>Cold-Chain: NO • Generic Surplus"]

    BAG["Bagru PHC (HFR-RJ-003)<br/>Cold-Chain: NO • Critical ORS & Amoxicillin"]
    SNG["Sanganer CHC (HFR-RJ-002)<br/>Cold-Chain: YES • Critical Insulin & Ceftriaxone"]
    CHM["Chomu PHC (HFR-RJ-004)<br/>Cold-Chain: YES • Warning ORS"]
    MLP["Malviya Nagar Local Pharmacy (HFR-RJ-007)<br/>Cold-Chain: YES • Critical Insulin & Amoxicillin"]

    CDW -->|"Insulin Glargine & Ceftriaxone (Cold-Chain)"| SNG
    CDW -->|"Insulin Glargine (Cold-Chain)"| MLP
    CDW -->|"ORS Packets (FEFO Rescue)"| BAG
    CDW -->|"ORS Packets (FEFO Rescue)"| CHM
    JAK -->|"Amoxicillin 500mg (FEFO Rescue)"| BAG
    SMS -->|"Paracetamol 500mg (FEFO Rescue)"| BAG
```

---

## Neuro-Symbolic Architecture

```mermaid
flowchart LR
    UI["Clinical SaaS Dashboard<br/>(Sidebar + React Flow + Recharts)"] --> API["Next.js App Router APIs<br/>(/api/dashboard, /api/transfers, /api/procurement)"]
    API --> RBAC["5-Role RBAC & Facility Isolation<br/>(src/lib/auth/rbac.ts)"]
    RBAC --> Engine["Deterministic Symbolic & ML Engine<br/>(WMA, OLS+Holt ML, FEFO, Min-Cost Solver, PO)"]
    Engine -->|"Verified Telemetry"| AI["Neural Engine (/api/ai/*)<br/>(OpenRouter free + Deterministic Fallback)"]
    API --> DB[("Supabase Postgres + RLS<br/>(7 Tables + Immutable Audit Logs)")]
```

---

## Core Features

1. **Backend-Enforced 5-Role RBAC & Facility Isolation**
   - Roles: `super_admin`, `network_coordinator`, `hospital_admin`, `pharmacist`, `procurement_officer` (multi-role `roles[]` supported).
   - **Facility-Scoped Isolation:** Pharmacists and Hospital Admins receive *only* their own facility's batches, consumption logs, ML forecasts, and expiry risks—plus anonymized `PARTNER` nodes linked to their transfers. KPIs (`Critical Stockouts`, `Wastage Saved`) are computed strictly per user scope.
2. **Predictive Stockout & ML Demand Forecasting**
   - **60/40 Weighted Moving Average (WMA):** Weights last 7 days at 60% and prior 23 days at 40% to catch demand spikes early.
   - **OLS + Holt Exponential Smoothing ML Forecaster:** Projects 14-day future demand with 95% confidence bounds, trend velocity (`RISING` / `STABLE` / `DECLINING`), backtest accuracy (`100 - MAPE`), and plain-English insights.
3. **FEFO Expiry Radar & Smart Redistribution**
   - Flags batches where `daysUntilExpiry < (quantity / dailyBurnRate)` as `WASTAGE_RISK`.
   - Weighted min-cost solver prioritizes FEFO expiring batches, enforces a 14-day donor safety floor, and respects cold-chain constraints.
4. **Human-in-the-Loop Approval & Report Download**
   - **7-Status Transfer Lifecycle:** `Proposed` → `Pending Approval` → `Approved` → `In Transit` → `Completed` (or `Rejected` / `Cancelled`). Inventory reconciles *only* upon authorized completion.
   - **Downloadable Transfer Order Reports:** Export formal `.txt` transfer orders (with AI root-cause brief, HFR codes, batch numbers, and ₹ value preserved) from the Redistribution Center.
5. **Intelligent Procurement Center**
   - Computes net-deficit Purchase Orders post-redistribution and tracks full PO lifecycle (`Draft` → `Pending Approval` → `Approved` → `Ordered` → `In Transit` → `Received`).
6. **Supply Intelligence Center & Role-Scoped AI Chatbot**
   - **AI Root-Cause Briefs** (`POST /api/ai/explain`)
   - **Natural-Language Crisis Simulator** (`POST /api/ai/simulate`) with 1-click presets (*Monsoon Dengue Spike*, *Cold-Chain Failure*, *Supplier Delay +10 Days*)
   - **Role-Scoped AI Supply Assistant** (`POST /api/ai/chat`) grounded in verified facility telemetry.
7. **Notifications, Audit Trail & DPDP Compliance**
   - Persistent risk notifications, immutable `audit_logs`, zero patient PII, and ABDM HFR alignment.

---

## Quick Start & Testing

1. **Database Setup:** Run `supabase/schema.sql` and `supabase/migrations/002_rbac_and_workflows.sql` in your Supabase **SQL Editor**.
2. **Environment:** Configure `.env.local` using `.env.example` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, optional `OPENROUTER_API_KEY`).
3. **Run:**
   ```bash
   npm install
   npm run dev
   ```
4. **Login:** Open `http://localhost:3000/login` and use any of the **6 one-click role demo logins** or click **Create account** to register a new user.
5. **Verify Tests & Build:**
   ```bash
   npx tsx --test src/lib/engine/__tests__/engine.test.ts src/lib/engine/__tests__/mlForecast.test.ts src/lib/auth/__tests__/rbac.test.ts
   npm run build
   ```
