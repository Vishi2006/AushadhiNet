'use client';

import React from 'react';
import { Bell, ShieldCheck } from 'lucide-react';
import type { AuditLog, NotificationItem } from '@/lib/engine/types';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';

interface AuditNotificationsTabProps {
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
  unreadCount: number;
  onMarkAllRead: () => Promise<void>;
}

export function AuditNotificationsTab({
  notifications,
  auditLogs,
  unreadCount,
  onMarkAllRead,
}: AuditNotificationsTabProps) {
  return (
    <div className="space-y-5">
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              Alerts &amp; Notifications ({notifications.length})
            </h3>
          </div>
          {unreadCount > 0 && (
            <Button size="sm" variant="outline" onClick={onMarkAllRead}>
              Mark All Read
            </Button>
          )}
        </div>
        <div className="space-y-2">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`flex items-start justify-between rounded border px-3 py-2 text-xs ${
                n.is_read
                  ? 'border-slate-200 bg-white text-slate-600'
                  : 'border-teal-200 bg-teal-50/40 text-slate-900'
              }`}
            >
              <div>
                <p className="font-semibold">{n.title}</p>
                <p className="mt-0.5 text-[11px]">{n.message}</p>
              </div>
              <StatusBadge
                variant={
                  n.severity === 'critical'
                    ? 'critical'
                    : n.severity === 'warning'
                      ? 'warning'
                      : 'clinical'
                }
              >
                {n.severity.toUpperCase()}
              </StatusBadge>
            </div>
          ))}
          {notifications.length === 0 && (
            <p className="text-xs text-slate-600">
              No notifications for your facility.
            </p>
          )}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Immutable Audit Trail ({auditLogs.length})
            </h3>
            <p className="text-xs text-slate-600">
              Append-only activity log for inventory, transfers, procurement, and RBAC changes.
            </p>
          </div>
          <StatusBadge variant="healthy">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Zero Patient PII • Illustrative Facility Codes
          </StatusBadge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
                <th className="px-4 py-2.5 font-medium">Actor Role</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
                <th className="px-4 py-2.5 font-medium">Entity</th>
                <th className="px-4 py-2.5 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-600">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge variant="neutral">{log.actor_role}</StatusBadge>
                  </td>
                  <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                    {log.action}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">
                    {log.entity_type}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 max-w-xs truncate">
                    {JSON.stringify(log.metadata)}
                  </td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-600">
                    No audit entries recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
