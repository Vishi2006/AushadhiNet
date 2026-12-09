import type {
  AlertEvent,
  NotificationChannel,
  NotificationDeliveryResult,
} from './types';

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<{ ok: boolean; status: number }>;

export class WebhookNotificationChannel implements NotificationChannel {
  readonly name = 'webhook';
  private readonly webhookUrl: string | undefined;
  private readonly fetchFn: FetchLike;

  constructor(webhookUrl = process.env.ALERT_WEBHOOK_URL, fetchFn?: FetchLike) {
    this.webhookUrl = webhookUrl?.trim() || undefined;
    this.fetchFn = fetchFn ?? ((url, init) => fetch(url, init));
  }

  async send(events: AlertEvent[]): Promise<NotificationDeliveryResult> {
    if (!this.webhookUrl || events.length === 0) {
      return { sent: 0, failed: 0, skipped: true };
    }

    try {
      const response = await this.fetchFn(this.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'aushadhinet',
          timestamp: new Date().toISOString(),
          alerts: events,
        }),
      });

      if (!response.ok) {
        return { sent: 0, failed: events.length, skipped: false };
      }

      return { sent: events.length, failed: 0, skipped: false };
    } catch {
      return { sent: 0, failed: events.length, skipped: false };
    }
  }
}
