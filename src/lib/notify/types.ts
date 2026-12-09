export type AlertEventType = 'CRITICAL_STOCKOUT' | 'WASTAGE_RISK';

export interface AlertEvent {
  type: AlertEventType;
  facilityId: string;
  facilityName: string;
  medicineName: string;
  severity: 'critical' | 'warning';
  message: string;
  batchNumber?: string;
  daysRemaining?: number;
}

export interface NotificationDeliveryResult {
  sent: number;
  failed: number;
  skipped: boolean;
}

export interface NotificationChannel {
  readonly name: string;
  send(events: AlertEvent[]): Promise<NotificationDeliveryResult>;
}
