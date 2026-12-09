'use client';

import React, { useId, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { Button, Card } from '@/components/ui/primitives';
import {
  getSampleCsv,
  type CsvIngestionKind,
  type CsvRowError,
} from '@/lib/ingestion/csv';

interface CsvIngestionCardProps {
  onSuccess: () => Promise<void>;
}

export function CsvIngestionCard({ onSuccess }: CsvIngestionCardProps) {
  const kindId = useId();
  const fileId = useId();
  const [kind, setKind] = useState<CsvIngestionKind>('inventory_batches');
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<CsvRowError[]>([]);

  function handleDownloadSample() {
    const sample = getSampleCsv(kind);
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aushadhinet-sample-${kind}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const content = await file.text();
    setCsvText(content);
    setStatusMessage(null);
    setRowErrors([]);
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!csvText.trim()) return;
    setUploading(true);
    setStatusMessage(null);
    setRowErrors([]);

    try {
      const res = await fetch('/api/ingestion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, csv: csvText }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        insertedCount?: number;
        errorCount?: number;
        errors?: CsvRowError[];
        error?: string;
      };

      if (!res.ok) {
        setStatusMessage(data.error ?? 'CSV upload failed');
        setRowErrors(data.errors ?? []);
        return;
      }

      setStatusMessage(
        `Ingested ${data.insertedCount ?? 0} row(s)${
          (data.errorCount ?? 0) > 0
            ? ` with ${data.errorCount} row error(s)`
            : ' successfully.'
        }`
      );
      setRowErrors(data.errors ?? []);
      if ((data.insertedCount ?? 0) > 0) {
        await onSuccess();
      }
    } catch {
      setStatusMessage('Network error during CSV ingestion.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card className="w-full p-4 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Upload className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">
            CSV Bulk Data Ingestion
          </h3>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0 whitespace-nowrap"
          onClick={handleDownloadSample}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download Sample CSV
        </Button>
      </div>

      <form onSubmit={handleUpload} className="grid grid-cols-1 gap-3 md:grid-cols-3 items-end">
        <div className="min-w-0">
          <label
            htmlFor={kindId}
            className="block text-[11px] font-medium text-slate-700 mb-1"
          >
            Dataset Type
          </label>
          <select
            id={kindId}
            value={kind}
            onChange={(e) => setKind(e.target.value as CsvIngestionKind)}
            className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          >
            <option value="inventory_batches">Inventory Batches</option>
            <option value="consumption_logs">Consumption Logs</option>
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor={fileId}
            className="block text-[11px] font-medium text-slate-700 mb-1"
          >
            CSV File {fileName ? `(${fileName})` : ''}
          </label>
          <input
            id={fileId}
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void handleFileChange(e)}
            className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 file:mr-2 file:rounded file:border-0 file:bg-slate-100 file:px-2 file:py-1 file:text-xs file:font-medium"
          />
        </div>

        <div>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={uploading || !csvText.trim()}
            className="w-full"
          >
            {uploading ? 'Uploading...' : 'Upload & Validate CSV'}
          </Button>
        </div>
      </form>

      <div aria-live="polite" className="text-xs">
        {statusMessage && (
          <p className="font-medium text-slate-800">{statusMessage}</p>
        )}
        {rowErrors.length > 0 && (
          <ul className="mt-2 max-h-32 overflow-y-auto rounded border border-red-200 bg-red-50 p-2 text-red-800 space-y-1">
            {rowErrors.slice(0, 20).map((err, idx) => (
              <li key={`${err.row}-${idx}`}>
                Row {err.row}: {err.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
