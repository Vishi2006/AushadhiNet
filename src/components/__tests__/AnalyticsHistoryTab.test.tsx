// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalyticsHistoryTab } from '@/components/dashboard/AnalyticsHistoryTab';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  ComposedChart: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Area: () => null,
  Bar: () => null,
  Line: () => null,
  Cell: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  ReferenceLine: () => null,
}));

describe('AnalyticsHistoryTab dispensing form', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('submits dispensing via POST /api/inventory without direct Supabase writes', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const onRefresh = vi.fn().mockResolvedValue(undefined);

    render(
      <AnalyticsHistoryTab
        facilities={[
          {
            id: 'fac-1',
            hfr_code: 'HFR-01',
            name: 'Jaipur DH',
            type: 'district_hospital',
            district: 'Jaipur',
            lat: 26.9,
            lng: 75.8,
            has_cold_chain: true,
          },
        ]}
        medicines={[
          {
            id: 'med-1',
            name: 'Amoxicillin 500mg',
            category: 'Antibiotic',
            requires_cold_chain: false,
            unit_cost_inr: 12,
            supplier_lead_time_days: 4,
          },
        ]}
        batches={[]}
        consumptionLogs={[]}
        forecasts={[]}
        actorId="user-1"
        actorRole="pharmacist"
        onRefresh={onRefresh}
      />
    );

    const unitsInput = screen.getByLabelText(/Units Dispensed/i);
    fireEvent.change(unitsInput, { target: { value: '25' } });

    const submitButton = screen.getByRole('button');
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/inventory',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'log_consumption',
            facility_id: 'fac-1',
            medicine_id: 'med-1',
            units_consumed: 25,
          }),
        })
      );
    });
    expect(onRefresh).toHaveBeenCalled();
  });
});
