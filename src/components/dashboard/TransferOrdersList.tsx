'use client';

import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import type {
  Facility,
  Medicine,
  TransferOrder,
  TransferStatus,
} from '@/lib/engine/types';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';

interface TransferOrdersListProps {
  transferOrders: TransferOrder[];
  facilityMap: Map<string, Facility>;
  medicineMap: Map<string, Medicine>;
  canApproveTransfers: boolean;
  busyId: string | null;
  onUpdateOrderStatus: (id: string, status: TransferStatus) => void;
}

export function TransferOrdersList({
  transferOrders,
  facilityMap,
  medicineMap,
  canApproveTransfers,
  busyId,
  onUpdateOrderStatus,
}: TransferOrdersListProps) {
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-slate-200 px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-900">
          Transfer Orders Lifecycle ({transferOrders.length})
        </h3>
        <p className="text-xs text-slate-600">
          Proposed → Pending Approval → Approved → In Transit → Completed (atomic inventory reconciliation)
        </p>
      </div>

      {transferOrders.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-600">
          No transfer orders submitted yet. Click &ldquo;Submit for Approval&rdquo; on any proposal above.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                <th className="px-4 py-2.5 font-medium">Route</th>
                <th className="px-4 py-2.5 font-medium">Medicine &amp; Qty</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transferOrders.map((order) => (
                <tr key={order.id}>
                  <td className="px-4 py-2.5">
                    <span className="font-medium text-slate-900">
                      {facilityMap.get(order.donor_facility_id)?.name ?? 'Donor'}
                    </span>{' '}
                    →{' '}
                    <span className="font-medium text-slate-900">
                      {facilityMap.get(order.recipient_facility_id)?.name ?? 'Recipient'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    {medicineMap.get(order.medicine_id)?.name ?? 'Medicine'} •{' '}
                    <span className="font-mono font-semibold">{order.quantity}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge
                      variant={
                        order.status === 'completed'
                          ? 'healthy'
                          : order.status === 'rejected' || order.status === 'cancelled'
                            ? 'critical'
                            : order.status === 'pending_approval' || order.status === 'proposed'
                              ? 'warning'
                              : 'clinical'
                      }
                    >
                      {order.status.replace('_', ' ').toUpperCase()}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-2.5 text-right space-x-1.5">
                    {(order.status === 'proposed' ||
                      order.status === 'pending_approval') &&
                      canApproveTransfers && (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busyId === order.id}
                            onClick={() =>
                              onUpdateOrderStatus(order.id, 'approved')
                            }
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === order.id}
                            onClick={() =>
                              onUpdateOrderStatus(order.id, 'rejected')
                            }
                          >
                            Reject
                          </Button>
                        </>
                      )}
                    {order.status === 'approved' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === order.id}
                        onClick={() =>
                          onUpdateOrderStatus(order.id, 'in_transit')
                        }
                      >
                        Dispatch (In Transit)
                      </Button>
                    )}
                    {order.status === 'in_transit' && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={busyId === order.id}
                        onClick={() =>
                          onUpdateOrderStatus(order.id, 'completed')
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Confirm Receipt
                      </Button>
                    )}
                    {order.status !== 'completed' &&
                      order.status !== 'rejected' &&
                      order.status !== 'cancelled' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busyId === order.id}
                          onClick={() =>
                            onUpdateOrderStatus(order.id, 'cancelled')
                          }
                        >
                          Cancel
                        </Button>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
