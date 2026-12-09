'use client';

import React, { useEffect, useState } from 'react';
import { Building2, Pill, Shield, Users } from 'lucide-react';
import { ROLE_LABELS } from '@/lib/auth/rbac';
import type {
  CanonicalRole,
  Facility,
  Medicine,
  Profile,
} from '@/lib/engine/types';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';

interface AdminDirectoryTabProps {
  facilities: Facility[];
  medicines: Medicine[];
  canManageFacilities: boolean;
  canManageCatalogue: boolean;
  canManageUsers: boolean;
  onOpenOnboardModal: () => void;
  onRefresh: () => Promise<void>;
}

const ALL_ROLES: CanonicalRole[] = [
  'super_admin',
  'network_coordinator',
  'hospital_admin',
  'pharmacist',
  'procurement_officer',
];

export function AdminDirectoryTab({
  facilities,
  medicines,
  canManageFacilities,
  canManageCatalogue,
  canManageUsers,
  onOpenOnboardModal,
  onRefresh,
}: AdminDirectoryTabProps) {
  const [medName, setMedName] = useState('');
  const [medCategory, setMedCategory] = useState('');
  const [medCost, setMedCost] = useState('25');
  const [medLeadTime, setMedLeadTime] = useState('5');
  const [medColdChain, setMedColdChain] = useState(false);
  const [savingMed, setSavingMed] = useState(false);

  const [users, setUsers] = useState<Profile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(canManageUsers);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!canManageUsers) return;
    let active = true;
    fetch('/api/admin/users')
      .then((r) => r.json())
      .then((data: { users?: Profile[] }) => {
        if (active && data.users) setUsers(data.users);
      })
      .finally(() => {
        if (active) setLoadingUsers(false);
      });
    return () => {
      active = false;
    };
  }, [canManageUsers]);

  async function handleAddMedicine(e: React.FormEvent) {
    e.preventDefault();
    setSavingMed(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/medicines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: medName,
          category: medCategory,
          unit_cost_inr: Number(medCost),
          supplier_lead_time_days: Number(medLeadTime),
          requires_cold_chain: medColdChain,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFeedback({
          type: 'error',
          text: data.error ?? 'Failed to add medicine',
        });
        return;
      }
      setMedName('');
      setMedCategory('');
      setFeedback({ type: 'success', text: 'Medicine added to Master Catalogue.' });
      await onRefresh();
    } catch {
      setFeedback({ type: 'error', text: 'Network error saving medicine.' });
    } finally {
      setSavingMed(false);
    }
  }

  async function handleUpdateUserRbac(
    userId: string,
    roles: CanonicalRole[],
    facilityId: string | null
  ) {
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, roles, facility_id: facilityId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        user?: Profile;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.user) {
        setFeedback({
          type: 'error',
          text: data.error ?? 'Failed to update user roles',
        });
        return;
      }
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? data.user! : u))
      );
      setFeedback({ type: 'success', text: 'User roles & facility binding updated.' });
    } catch {
      setFeedback({ type: 'error', text: 'Network error updating user.' });
    }
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-md border px-4 py-2.5 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Facilities Directory */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Registered Facilities &amp; Pharmacies ({facilities.length})
            </h3>
          </div>
          {canManageFacilities && (
            <Button size="sm" variant="primary" onClick={onOpenOnboardModal}>
              Register Facility
            </Button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">HFR / License</th>
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">District</th>
                <th className="px-4 py-2.5 font-medium">Cold-Chain</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {facilities.map((f) => (
                <tr key={f.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-600">
                    {f.hfr_code}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {f.name}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge variant="neutral">
                      {f.type.replace('_', ' ').toUpperCase()}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{f.district}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge
                      variant={f.has_cold_chain ? 'clinical' : 'neutral'}
                    >
                      {f.has_cold_chain ? '2°C–8°C Active' : 'Ambient'}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Medicine Master Catalogue */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card
          className={`${
            canManageCatalogue ? 'lg:col-span-8' : 'lg:col-span-12'
          } overflow-hidden`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <Pill className="h-4 w-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Centralized Medicine Master Catalogue ({medicines.length})
              </h3>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Medicine</th>
                  <th className="px-4 py-2.5 font-medium">Category</th>
                  <th className="px-4 py-2.5 font-medium">Unit Cost</th>
                  <th className="px-4 py-2.5 font-medium">Lead Time</th>
                  <th className="px-4 py-2.5 font-medium">Storage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {medicines.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {m.name}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{m.category}</td>
                    <td className="px-4 py-2.5 font-mono">₹{m.unit_cost_inr}</td>
                    <td className="px-4 py-2.5 font-mono">
                      {m.supplier_lead_time_days}d
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge
                        variant={m.requires_cold_chain ? 'clinical' : 'neutral'}
                      >
                        {m.requires_cold_chain ? 'Cold-Chain' : 'Ambient'}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {canManageCatalogue && (
          <Card className="lg:col-span-4 p-4 space-y-3 h-fit">
            <h4 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
              Add Essential Medicine
            </h4>
            <form onSubmit={handleAddMedicine} className="space-y-3">
              <input
                type="text"
                required
                value={medName}
                onChange={(e) => setMedName(e.target.value)}
                placeholder="Medicine Name (e.g. Azithromycin 500mg)"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
              />
              <input
                type="text"
                required
                value={medCategory}
                onChange={(e) => setMedCategory(e.target.value)}
                placeholder="Category (e.g. Antibiotic)"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  required
                  value={medCost}
                  onChange={(e) => setMedCost(e.target.value)}
                  placeholder="Unit Cost (INR)"
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs font-mono focus:border-teal-700 focus:outline-none"
                />
                <input
                  type="number"
                  min={1}
                  required
                  value={medLeadTime}
                  onChange={(e) => setMedLeadTime(e.target.value)}
                  placeholder="Lead Time (Days)"
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs font-mono focus:border-teal-700 focus:outline-none"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={medColdChain}
                  onChange={(e) => setMedColdChain(e.target.checked)}
                  className="h-4 w-4 accent-teal-700"
                />
                Requires Cold-Chain (2°C–8°C)
              </label>
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={savingMed}
              >
                {savingMed ? 'Saving...' : 'Add to Catalogue'}
              </Button>
            </form>
          </Card>
        )}
      </div>

      {/* User & Multi-Role Permission Management */}
      {canManageUsers && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-teal-700" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  User &amp; Role Permission Management ({users.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Assign multi-roles and bind facility-scoped users to their store or hospital.
                </p>
              </div>
            </div>
            <StatusBadge variant="clinical">
              <Shield className="h-3 w-3" />
              Backend RBAC
            </StatusBadge>
          </div>

          {loadingUsers ? (
            <div className="p-6 text-xs text-slate-500">Loading users...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">User</th>
                    <th className="px-4 py-2.5 font-medium">Assigned Roles</th>
                    <th className="px-4 py-2.5 font-medium">Assigned Facility</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const currentRoles = (
                      u.roles && u.roles.length > 0
                        ? u.roles
                        : [u.role === 'cmo' ? 'super_admin' : u.role]
                    ) as CanonicalRole[];

                    return (
                      <tr key={u.id}>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-slate-900">
                            {u.full_name}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {u.email}
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {ALL_ROLES.map((r) => {
                              const active = currentRoles.includes(r);
                              return (
                                <button
                                  key={r}
                                  type="button"
                                  onClick={() => {
                                    const next = active
                                      ? currentRoles.filter((x) => x !== r)
                                      : [...currentRoles, r];
                                    if (next.length > 0) {
                                      void handleUpdateUserRbac(
                                        u.id,
                                        next,
                                        u.facility_id
                                      );
                                    }
                                  }}
                                  className={`rounded border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                                    active
                                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                                      : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                                  }`}
                                >
                                  {ROLE_LABELS[r].split(' ')[0]}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <select
                            value={u.facility_id ?? ''}
                            onChange={(e) =>
                              void handleUpdateUserRbac(
                                u.id,
                                currentRoles,
                                e.target.value || null
                              )
                            }
                            className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs focus:border-teal-700 focus:outline-none"
                          >
                            <option value="">Network-Wide (Unbound)</option>
                            {facilities.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
