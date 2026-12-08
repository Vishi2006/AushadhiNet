# Security Audit — AushadhiNet

## 1. Authentication & Session Management
- `@supabase/ssr` middleware (`src/middleware.ts`) protects `/dashboard` and redirects authenticated users from `/login`.
- Every API route (`/api/dashboard`, `/api/transfers`, `/api/procurement`, `/api/inventory`, `/api/facilities`, `/api/medicines`, `/api/admin/users`, `/api/ai/chat`) calls `getAuthenticatedContext()` on the server before processing requests.

## 2. Role-Based Access Control (RBAC) & Facility Isolation
- 5 canonical roles (`super_admin`, `hospital_admin`, `pharmacist`, `procurement_officer`, `network_coordinator`) enforced in `src/lib/auth/rbac.ts`.
- `scopeDashboardDataForUser()` filters `inventory_batches`, `consumption_logs`, `forecasts`, `expiryRisks`, and `kpis` on the backend for facility-scoped users.

## 3. Supabase RLS Validation
- `supabase/migrations/003_strict_rls_and_audit.sql` scopes `SELECT` on `inventory_batches`, `consumption_logs`, `transfer_orders`, `purchase_orders`, and `notifications` to `current_user_facility_id()` for non-network roles.
- `audit_logs` has explicit `USING (false)` policies on `UPDATE` and `DELETE`.

## 4. Remaining Risks & Mitigations
- **Service-Role Key:** `SUPABASE_SERVICE_ROLE_KEY` is strictly isolated to server-side routes (`src/lib/supabase/admin.ts`) and never exposed to client bundles.
- **Live DB Policy Execution:** `003_strict_rls_and_audit.sql` must be executed in Supabase SQL Editor to activate the tightened RLS policies on the live instance.
