import type { TransferStatus } from './types';

const VALID_TRANSITIONS: Record<TransferStatus, readonly TransferStatus[]> = {
  proposed: ['pending_approval', 'approved', 'rejected', 'cancelled'],
  pending_approval: ['approved', 'rejected', 'cancelled'],
  approved: ['in_transit', 'completed', 'cancelled'],
  in_transit: ['completed', 'cancelled'],
  completed: [],
  rejected: [],
  cancelled: [],
};

/** Validates whether a transfer order can transition from `from` to `to`. */
export function isValidTransferTransition(
  from: TransferStatus,
  to: TransferStatus
): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}
