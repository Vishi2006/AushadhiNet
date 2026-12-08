# AushadhiNet — AI-Powered Healthcare Medicine Supply Intelligence Platform

> **Hackathon Theme:** Last-Mile Healthcare Crisis: Preventing Essential Medicine Stockouts Before They Happen  
> **Chosen Vertical:** Healthcare & Last-Mile Medicine Supply Chain Intelligence  
> **Architecture:** Neuro-Symbolic Supply Intelligence on Next.js 16 (App Router, TypeScript) + Supabase + OpenRouter

---

## 1. The Problem Statement & Why It Matters

Across India's last-mile healthcare ecosystem, essential medicine availability suffers from a **dual crisis** happening simultaneously in the same district:

1. **Preventable Stockouts at the Last Mile:** Primary Health Centres (PHCs), Community Health Centres (CHCs), Jan Aushadhi Kendras, and local neighborhood pharmacies run out of life-saving medicines (e.g., *Insulin Glargine*, *ORS Packets*, *Amoxicillin 500mg*, *Ceftriaxone Injection*) because demand spikes are detected too late and supplier lead times take 4–8+ days.
2. **Avoidable Expiry Wastage Upstream:** Simultaneously, district warehouses and larger hospitals often hold surplus batches that expire unused on shelves because there is no real-time, batch-level FEFO (First-Expired, First-Out) visibility across facilities.

**AushadhiNet** solves both problems together—turning disconnected hospitals, PHCs, Jan Aushadhi Kendras, and local pharmacies into a single, predictive, privacy-preserving supply intelligence network.

---

## 2. How Each Hub Connects (Network Topology)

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

### Neuro-Symbolic System Architecture

```mermaid
flowchart LR
    UI["Clinical SaaS Dashboard<br/>(Sidebar + React Flow + Recharts)"] --> API["Next.js App Router APIs<br/>(/api/dashboard, /api/transfers, /api/procurement)"]
    API --> RBAC["5-Role RBAC & Facility Isolation<br/>(src/lib/auth/rbac.ts)"]
    RBAC --> Engine["Deterministic Symbolic & ML Engine<br/>(WMA, OLS+Holt ML, FEFO, Min-Cost Solver, PO)"]
    Engine -->|"Verified Telemetry"| AI["Neural Engine (/api/ai/*)<br/>(OpenRouter free + Deterministic Fallback)"]
    API --> DB[("Supabase Postgres + RLS<br/>(7 Tables + Immutable Audit Logs)")]
```

---

## 3. What Makes AushadhiNet Unique (Approach & Logic)

### 1. Neuro-Symbolic Architecture (Zero LLM Hallucinations in Inventory Math)
Many AI prototypes ask an LLM to guess stockout dates or transfer quantities—which is unsafe for clinical supply chains. AushadhiNet strictly separates **deterministic computation** from **neural explainability**:
- **Symbolic & ML Engine (`src/lib/engine/`):** 100% deterministic TypeScript math handles 60/40 Weighted Moving Average (WMA) burn rates, OLS + Holt Exponential Smoothing ML forecasts, FEFO expiry scanning, constrained min-cost redistribution, and Purchase Order sizing.
- **Neural Engine (`src/app/api/ai/`):** Powered by the Vercel AI SDK (`ai`) + `@openrouter/ai-sdk-provider` (`openrouter/free`), the LLM is strictly used to translate verified engine outputs into clinical **Root-Cause Briefs**, **Formal Transfer Orders**, **Natural-Language Crisis Simulations**, and **Role-Scoped AI Assistant** answers—with an automatic **deterministic template fallback** if rate-limited or offline so the platform never crashes.

### 2. Inclusive Last-Mile Network (Hospitals + PHCs + Jan Aushadhi + Local Pharmacies)
Medicine access in India does not stop at government hospitals. AushadhiNet models and connects:
- **District Hospitals & CHCs** (e.g., *SMS District Hospital*, *Sanganer CHC*)
- **Rural PHCs** (e.g., *Bagru PHC*, *Chomu PHC*)
- **Central Drug Warehouses**
- **Jan Aushadhi Kendras** (e.g., *Bapu Nagar Jan Aushadhi Kendra*)
- **Local Retail Pharmacies** (e.g., *Malviya Nagar Local Pharmacy*)

### 3. Backend-Enforced 5-Role RBAC & Facility-Level Data Isolation
Unlike basic dashboards where every user sees the entire database, AushadhiNet enforces strict **backend data isolation** (`src/lib/auth/rbac.ts` + `/api/dashboard`):
- **Pharmacist / Inventory Manager** & **Hospital Administrator**: Receive *only* their own facility's batch inventory, consumption logs, ML forecasts, and expiry alerts—plus anonymized `PARTNER` nodes directly connected to their transfer proposals. KPIs (`Critical Stockouts`, `Wastage Saved`) are computed strictly per user scope.
- **Network Coordinator**: Evaluates cross-facility shortages/surpluses and authorizes redistribution transfers.
- **Procurement Officer**: Reviews net-deficit Purchase Order recommendations, manages the Master Medicine Catalogue, and tracks supplier deliveries.
- **Super Administrator**: Manages facilities, multi-role user permissions, network-wide analytics, and audit trails.

### 4. Human-in-the-Loop Approval & Report Download
Every transfer and procurement action follows an auditable, multi-stage lifecycle (`Proposed` → `Pending Approval` → `Approved` → `In Transit` → `Completed` / `Rejected` / `Cancelled`). Inventory batches are reconciled **only** upon authorized completion, with every state change recorded in an immutable Supabase `audit_logs` table. Users can also **download formal `.txt` Transfer Order Reports** directly from the Redistribution Center.

### 5. DPDP Act 2023 & ABDM HFR Compliant
Zero patient PII is stored anywhere in the database. Facilities are indexed using **ABDM Health Facility Registry (HFR)** codes (`HFR-RJ-001` through `HFR-RJ-007`).

---

## 4. How the Intelligence Engine Works (With Concrete Examples)

### A. Predictive Stockout & ML Demand Forecasting (`forecast.ts` & `mlForecast.ts`)
- **60/40 Weighted Moving Average (WMA):** Weights the last 7 days at **60%** and prior 23 days at **40%** to catch sudden local outbreaks faster than a flat 30-day average.
  - *Example:* At **Bagru PHC**, ORS Packets consumption rises to ~43 units/day against 75 units in stock (~1.7 days left). Since supplier lead time is 4 days (`daysOfStock <= leadTime + 4`), Bagru PHC is immediately flagged **`CRITICAL`**.
- **ML Time-Series Forecast:** Combines **Ordinary Least Squares (OLS) Linear Trend** with **Holt's Double Exponential Smoothing** to project 14-day future demand, 95% confidence bounds, trend velocity (`RISING` / `STABLE` / `DECLINING`), backtest accuracy (`100 - MAPE`), and plain-English insights.

### B. Batch-Level FEFO Expiry Radar (`expiry.ts`)
- Scans every batch and flags `WASTAGE_RISK` whenever `daysUntilExpiry < (batch.quantity / dailyBurnRate)`.
  - *Example:* **Central Drug Warehouse** holds 2,400 units of *ORS Packets* (`ORS-CDW-EXP`) expiring in **18 days**, while its own burn rate is 25 units/day (consuming only ~450 units before expiry). The engine flags **1,950 at-risk units** (`₹35,100` potential wastage).

### C. Weighted Min-Cost Redistribution Solver (`redistribution.ts`)
Matches deficit facilities with surplus facilities under **3 hard constraints**:
1. **14-Day Donor Safety Floor:** Never drops any donor below 14 days of its own safety stock.
2. **FEFO Priority:** Rescues near-expiry batches before touching fresh stock.
3. **Cold-Chain & Haversine Distance:** Enforces `requires_cold_chain` compatibility (both donor and recipient must have `has_cold_chain = true`) and minimizes geographic distance.
   - *Example:* *Insulin Glargine* (2°C–8°C cold-chain) is transferred from **Central Drug Warehouse** to **Sanganer CHC** and **Malviya Nagar Local Pharmacy** (both cold-chain certified), while **Bagru PHC** (ambient only) is strictly excluded from cold-chain transfers.

### D. Intelligent Net-Deficit Procurement (`procurement.ts`)
Prevents wasteful over-ordering by subtracting incoming redistribution transfers first:
$$\text{OrderQty} = (\text{DailyBurnRate} \times \text{LeadTime} + \text{SafetyStock}_{14\text{d}}) - (\text{CurrentStock} + \text{IncomingTransfers})$$

### E. Natural-Language AI Crisis Simulator (`/api/ai/simulate`)
Judges can type scenarios like *"Monsoon dengue outbreak in Bagru PHC and Sanganer CHC: triple ORS and Paracetamol demand"* or click 1-click presets (*Monsoon Dengue Spike*, *Cold-Chain Failure at Warehouse*, *Supplier Delay +10 Days*) to see live network recalculations in memory without corrupting Supabase data.

---

## 5. Assumptions Made
- **Simulated District Dataset:** Because live hospital/pharmacy ERP APIs are not publicly accessible, the prototype uses a realistic simulated dataset for the **Jaipur District Health Network** (30-day consumption history, batch-level stock, and HFR codes).
- **14-Day Safety Stock Floor:** Donors retain at least 14 days of projected consumption before any surplus is eligible for redistribution.
- **Human-in-the-Loop Execution:** No inventory transfer or purchase order is ever executed autonomously by AI; all state transitions require authorized human sign-off.

---

## 6. Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Framework** | **Next.js 16 (App Router, TypeScript)** | Unified full-stack React Server Components + API routes |
| **Database & Auth** | **Supabase (Postgres + `@supabase/ssr` + RLS)** | Shared relational DB, SSR cookie auth, atomic RPCs, and audit logs |
| **Symbolic & ML Engine** | **Pure Strict TypeScript (`src/lib/engine/`)** | Zero-`any` deterministic forecasting, OLS+Holt ML, FEFO & min-cost solver |
| **Neural Engine** | **Vercel AI SDK (`ai`) + `@openrouter/ai-sdk-provider`** | Structured `generateObject` / `generateText` via `openrouter/free` + deterministic fallback |
| **Visualization** | **`@xyflow/react` + `Recharts`** | Interactive facility topology graph + ML forecast & stock runway charts |
| **Validation & UI** | **Zod + Tailwind CSS + Lucide React** | Runtime schema validation + crisp hospital teal/slate clinical UI |

---

## 7. Quick Start & Testing Guide (Seed Data + Custom Accounts)

1. **Database Setup:** Run `supabase/schema.sql` and `supabase/migrations/002_rbac_and_workflows.sql` in your Supabase **SQL Editor**.
2. **Environment:** Configure `.env.local` using `.env.example` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, optional `OPENROUTER_API_KEY`).
3. **Run Locally:**
   ```bash
   npm install
   npm run dev
   ```
4. **Option A — 1-Click Role-Based Demo Logins:** Open `http://localhost:3000/login` and click any of the **6 demo role buttons** (*Super Admin & District CMO*, *Local Pharmacist (Malviya Nagar)*, *PHC Pharmacist (Bagru PHC)*, *Hospital Admin (SMS Hospital)*, *Procurement Officer*, *Network Coordinator*).
5. **Option B — Create Your Own Account:** Click **Create account** on `/login` to register a brand-new user with email/password and choose a role (auto-confirmed for instant testing).
6. **Verify Tests & Build:**
   ```bash
   npx tsx --test src/lib/engine/__tests__/engine.test.ts src/lib/engine/__tests__/mlForecast.test.ts src/lib/auth/__tests__/rbac.test.ts
   npm run build
   ```
   - **Unit Tests:** 6/6 passing
   - **Production Build:** Clean pass across all 19 App Router pages and API routes (`0` TypeScript errors).
