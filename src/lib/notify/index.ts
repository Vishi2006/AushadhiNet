import type {
  AlertEvent,
  NotificationChannel,
  NotificationDeliveryResult,
} from './types';
import { WebhookNotificationChannel } from './webhookChannel';

export * from './types';
export * from './webhookChannel';

export async function dispatchCriticalAlerts(
  events: AlertEvent[],
  channel: NotificationChannel = new WebhookNotificationChannel()
): Promise<NotificationDeliveryResult> {
  const criticalEvents = events.filter(
    (e) => e.type === 'CRITICAL_STOCKOUT' || e.type === 'WASTAGE_RISK'
  );

  if (criticalEvents.length === 0) {
    return { sent: 0, failed: 0, skipped: true };
  }

  return channel.send(criticalEvents);
}
