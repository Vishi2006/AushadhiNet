import { z } from 'zod';

export type CsvIngestionKind = 'inventory_batches' | 'consumption_logs';

export interface CsvRowError {
  row: number;
  message: string;
}

const batchCsvRowSchema = z
  .object({
    facility_code: z.string().trim().min(2).max(40),
    medicine_name: z.string().trim().min(2).max(120),
    batch_number: z.string().trim().min(2).max(64),
    quantity: z.coerce.number().int().positive().max(10_000_000),
    expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();

const consumptionCsvRowSchema = z
  .object({
    facility_code: z.string().trim().min(2).max(40),
    medicine_name: z.string().trim().min(2).max(120),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    units_consumed: z.coerce.number().int().min(0).max(1_000_000),
  })
  .strict();

export type ValidBatchCsvRow = z.infer<typeof batchCsvRowSchema>;
export type ValidConsumptionCsvRow = z.infer<typeof consumptionCsvRowSchema>;

function splitCsvLine(line: string): string[] {
  return line.split(',').map((cell) => cell.trim());
}

export function getSampleCsv(kind: CsvIngestionKind): string {
  if (kind === 'inventory_batches') {
    return [
      'facility_code,medicine_name,batch_number,quantity,expiry_date',
      'HFR-RJ-003,Paracetamol 500mg,PCM-CSV-101,250,2027-06-30',
      'HFR-RJ-003,ORS Oral Rehydration Salts,ORS-CSV-102,400,2027-03-15',
    ].join('\n');
  }

  return [
    'facility_code,medicine_name,date,units_consumed',
    'HFR-RJ-003,Paracetamol 500mg,2026-12-01,35',
    'HFR-RJ-003,ORS Oral Rehydration Salts,2026-12-01,42',
  ].join('\n');
}

export function parseIngestionCsv<K extends CsvIngestionKind>(
  kind: K,
  csvText: string
): {
  rows: Array<{
    rowNumber: number;
    data: K extends 'inventory_batches'
      ? ValidBatchCsvRow
      : ValidConsumptionCsvRow;
  }>;
  errors: CsvRowError[];
} {
  const lines = csvText
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      rows: [],
      errors: [
        { row: 1, message: 'CSV must include a header row and at least one data row' },
      ],
    };
  }

  const headers = splitCsvLine(lines[0] ?? '');
  const expectedHeaders =
    kind === 'inventory_batches'
      ? ['facility_code', 'medicine_name', 'batch_number', 'quantity', 'expiry_date']
      : ['facility_code', 'medicine_name', 'date', 'units_consumed'];

  const missing = expectedHeaders.filter((h) => !headers.includes(h));
  if (missing.length > 0) {
    return {
      rows: [],
      errors: [
        {
          row: 1,
          message: `Missing required columns: ${missing.join(', ')}`,
        },
      ],
    };
  }

  const schema =
    kind === 'inventory_batches' ? batchCsvRowSchema : consumptionCsvRowSchema;
  const rows: Array<{
    rowNumber: number;
    data: K extends 'inventory_batches'
      ? ValidBatchCsvRow
      : ValidConsumptionCsvRow;
  }> = [];
  const errors: CsvRowError[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const values = splitCsvLine(line);
    if (values.length !== headers.length) {
      errors.push({
        row: i + 1,
        message: `Expected ${headers.length} columns, found ${values.length}`,
      });
      continue;
    }

    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = values[idx] ?? '';
    });

    const parsed = schema.safeParse(record);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      errors.push({
        row: i + 1,
        message: issue
          ? `${issue.path.join('.') || 'row'}: ${issue.message}`
          : 'Invalid row format',
      });
      continue;
    }

    rows.push({
      rowNumber: i + 1,
      data: parsed.data as K extends 'inventory_batches'
        ? ValidBatchCsvRow
        : ValidConsumptionCsvRow,
    });
  }

  return { rows, errors };
}
