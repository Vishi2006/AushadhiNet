import { describe, expect, it } from 'vitest';
import { getSampleCsv, parseIngestionCsv } from '@/lib/ingestion/csv';
import {
  dispatchCriticalAlerts,
  WebhookNotificationChannel,
} from '@/lib/notify';

describe('CSV Ingestion & Alert Notifications', () => {
  it('parses valid sample CSVs for inventory_batches and consumption_logs', () => {
    const batchResult = parseIngestionCsv(
      'inventory_batches',
      getSampleCsv('inventory_batches')
    );
    expect(batchResult.errors).toHaveLength(0);
    expect(batchResult.rows).toHaveLength(2);

    const logResult = parseIngestionCsv(
      'consumption_logs',
      getSampleCsv('consumption_logs')
    );
    expect(logResult.errors).toHaveLength(0);
    expect(logResult.rows).toHaveLength(2);
  });

  it('reports row-level Zod errors for invalid dates and negative quantities', () => {
    const badCsv = [
      'facility_code,medicine_name,batch_number,quantity,expiry_date',
      'HFR-RJ-003,Paracetamol 500mg,B1,-10,2027-01-01',
      'HFR-RJ-003,Paracetamol 500mg,B2,100,not-a-date',
    ].join('\n');

    const res = parseIngestionCsv('inventory_batches', badCsv);
    expect(res.rows).toHaveLength(0);
    expect(res.errors).toHaveLength(2);
    expect(res.errors[0]?.row).toBe(2);
    expect(res.errors[1]?.row).toBe(3);
  });

  it('dispatches CRITICAL_STOCKOUT and WASTAGE_RISK alerts via mockable webhook channel', async () => {
    const calls: string[] = [];
    const channel = new WebhookNotificationChannel(
      'https://hooks.example.test/alert',
      async (url) => {
        calls.push(url);
        return { ok: true, status: 200 };
      }
    );

    const result = await dispatchCriticalAlerts(
      [
        {
          type: 'CRITICAL_STOCKOUT',
          facilityId: 'fac-1',
          facilityName: 'Bagru PHC',
          medicineName: 'ORS',
          severity: 'critical',
          message: 'Critical stockout imminent',
        },
      ],
      channel
    );

    expect(calls).toHaveLength(1);
    expect(result).toEqual({ sent: 1, failed: 0, skipped: false });
  });

  it('skips webhook delivery cleanly when ALERT_WEBHOOK_URL is unset', async () => {
    const channel = new WebhookNotificationChannel('');
    const result = await dispatchCriticalAlerts(
      [
        {
          type: 'WASTAGE_RISK',
          facilityId: 'fac-1',
          facilityName: 'Bagru PHC',
          medicineName: 'ORS',
          severity: 'warning',
          message: 'Expiring batch',
        },
      ],
      channel
    );
    expect(result).toEqual({ sent: 0, failed: 0, skipped: true });
  });

  it('handles non-200 or thrown fetch errors gracefully in WebhookNotificationChannel', async () => {
    const failStatus = new WebhookNotificationChannel(
      'https://hooks.example.test/fail',
      async () => ({ ok: false, status: 500 })
    );
    const res1 = await dispatchCriticalAlerts(
      [
        {
          type: 'CRITICAL_STOCKOUT',
          facilityId: 'fac-1',
          facilityName: 'Bagru PHC',
          medicineName: 'ORS',
          severity: 'critical',
          message: 'Low stock',
        },
      ],
      failStatus
    );
    expect(res1).toEqual({ sent: 0, failed: 1, skipped: false });

    const throwChannel = new WebhookNotificationChannel(
      'https://hooks.example.test/err',
      async () => {
        throw new Error('ECONNREFUSED');
      }
    );
    const res2 = await dispatchCriticalAlerts(
      [
        {
          type: 'WASTAGE_RISK',
          facilityId: 'fac-1',
          facilityName: 'Bagru PHC',
          medicineName: 'ORS',
          severity: 'warning',
          message: 'Expiring',
        },
      ],
      throwChannel
    );
    expect(res2).toEqual({ sent: 0, failed: 1, skipped: false });
  });

  it('rejects CSV missing required headers', () => {
    const badHeader = 'wrong_col,another_col\n1,2';
    const res = parseIngestionCsv('inventory_batches', badHeader);
    expect(res.rows).toHaveLength(0);
    expect(res.errors[0]?.message).toContain('Missing required columns');

    // Empty CSV & mismatched column count
    expect(parseIngestionCsv('inventory_batches', 'facility_code').errors).toHaveLength(1);
    const colMismatch = parseIngestionCsv(
      'inventory_batches',
      'facility_code,medicine_name,batch_number,quantity,expiry_date\nHFR-RJ-003,Paracetamol'
    );
    expect(colMismatch.errors[0]?.message).toContain('Expected 5 columns');

    // Empty alerts array returns skipped
    return dispatchCriticalAlerts([]).then((r) => {
      expect(r.skipped).toBe(true);
    });
  });
});
