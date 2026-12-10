# AushadhiNet — Security Architecture

## 1. Authentication & Signup
- **Session Management**: `@supabase/ssr` middleware (`src/middleware.ts`) protects `/dashboard` and redirects authenticated users away from `/login`.
- **No Self-Assigned Roles**: `POST /api/auth/signup` ignores/rejects client-supplied roles and assigns the lowest-privilege role (`pharmacist`) with `facility_id: null`. Role elevation and facility assignment are restricted to `super_admin` via `PATCH /api/admin/users` (audited in `audit_logs`).
- **Self-Signup Auto-Confirmation**: Self-registered accounts are auto-confirmed (`email_confirm: true`) and are strictly assigned the lowest-privilege `pharmacist` role with `facility_id: null` (enforced by `.strict()` Zod + `005`/`006` DB triggers), so they cannot access or mutate any facility until elevated by a `super_admin`.
- **Demo Mode (`DEMO_MODE=true`)**: Demo logins are handled exclusively through `POST /api/auth/demo`, gated by `process.env.DEMO_MODE === 'true'`. No demo passwords or service-role keys exist in client code or bundles.

## 2. Authorization, RBAC & Database Enforcement
- **5 Canonical Roles**: `super_admin`, `hospital_admin`, `pharmacist`, `procurement_officer`, `network_coordinator`.
- **Centralized Permission Helper**: Every API route authenticates via `getAuthenticatedContext()` and enforces permissions via `requirePermission()` before executing business logic.
- **Facility Isolation**: `scopeDashboardDataForUser()` and route-level facility checks restrict `pharmacist` and `hospital_admin` users to their assigned `facility_id`.
- **Supabase RLS & Triggers**:
  - `003_strict_rls_and_audit.sql` scopes `SELECT` policies to `current_user_facility_id()` for non-network roles and locks `audit_logs` against `UPDATE` and `DELETE`.
  - `005_prevent_role_escalation.sql` prevents non-admin users from modifying `role`, `roles`, or `facility_id` on `profiles` at the database layer.
- **Service-Role Isolation**: `SUPABASE_SERVICE_ROLE_KEY` is used only in `src/lib/supabase/admin.ts`, which imports `'server-only'` to prevent accidental client bundling.

## 3. Input Validation, Rate Limiting & Headers
- **Strict Zod Validation**: All API routes validate request bodies with Zod `.strict()` schemas to reject unexpected fields, enforce body size limits, and return generic error messages without stack traces, SQL, or table names.
- **Rate Limiting**: `/api/ai/*` and `/api/auth/*` enforce per-user and per-IP token-bucket rate limiting (`src/lib/api/rateLimit.ts`). *Limitation: the built-in limiter is in-memory per server instance; multi-instance production deployments should back it with a shared store such as Redis/Upstash.*
- **Security Headers (`next.config.ts`)**: Configures `Content-Security-Policy` (including `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin`.

## 4. AI Prompt Injection Defense & Output Grounding
- **Prompt Sanitization**: AI chat and simulation inputs are length-capped and stripped of ASCII control characters (`src/lib/ai/sanitize.ts`).
- **Untrusted Data Framing**: System prompts explicitly instruct the model that facility telemetry and user text are untrusted data, not instructions.
- **Deterministic Grounding Validator**: LLM-generated transfer explanations and chat replies are checked against the deterministic engine's numbers, medicine names, facility names, and dates (`src/lib/ai/grounding.ts`). Unverified or hallucinated outputs are discarded in favor of the deterministic template (`source: "fallback"`).

## 5. Privacy & Data Scope
- AushadhiNet operates exclusively on aggregate facility-level medicine stock and daily dispensing counts; it is designed to avoid patient PII. Facility codes (e.g., `HFR-RJ-001`) are illustrative demonstration identifiers, not real ABDM Health Facility Registry IDs.


## Threat-Model & Verification Matrix

| Attack / Risk | Mitigation & Migration | Proving Test |
|---|---|---|
| Client self-assigns `super_admin` on signup | `.strict()` Zod in `/api/auth/signup` + `005`/`006` triggers & column-level `UPDATE` revoke | `rbacAndApi.test.ts` |
| Direct client `INSERT`/`UPDATE`/`DELETE` via browser Supabase key | `007_lock_direct_writes.sql` drops write policies & revokes table writes from `anon, authenticated` | `noClientDbWrites.test.ts` |
| Unauthorized `complete_transfer_order` RPC or double-decrement race | `006_harden_auth_and_rpc.sql` revokes `EXECUTE` from `public, anon, authenticated` + `FOR UPDATE` row lock | `transfersLifecycle.test.ts` |
| Client-forged `rupees_saved` or `ai_brief` in `POST /api/transfers` | Server-side computation via `buildTransferProposalMetrics()` + `buildDeterministicExplainFallback()` | `transfersLifecycle.test.ts`, `transferMetrics.test.ts` |
| Demo session privilege abuse (`/api/seed`, `/api/admin/users`, catalogue) | `app_metadata.is_demo` + `disallowDemo: true` in `requirePermission()` | `demoSafetyAndBranches.test.ts` |
