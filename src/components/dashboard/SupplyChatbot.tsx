'use client';

import React, { useState } from 'react';
import { Bot, Send, User } from 'lucide-react';
import type {
  ExpiryRiskItem,
  FacilityMedicineForecast,
  TransferProposal,
} from '@/lib/engine/types';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  source?: string;
}

interface SupplyChatbotProps {
  scopeLabel: string;
  forecasts: FacilityMedicineForecast[];
  expiryRisks: ExpiryRiskItem[];
  transferProposals: TransferProposal[];
}

const STARTER_PROMPTS = [
  'Which medicines are at critical stockout risk?',
  'Which batches are expiring soonest?',
  'Explain the recommended transfers',
];

export function SupplyChatbot({
  scopeLabel,
  forecasts,
  expiryRisks,
  transferProposals,
}: SupplyChatbotProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: `Hello! I am your AushadhiNet Supply Assistant for ${scopeLabel}. Ask me about stockout risks, FEFO expiry batches, or recommended transfers.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setLoading(true);

    try {
      const critical = forecasts
        .filter((f) => f.riskStatus === 'CRITICAL')
        .sort((a, b) => a.daysOfStock - b.daysOfStock);
      const wastage = expiryRisks.filter((e) => e.status === 'WASTAGE_RISK');

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          context: {
            scopeLabel,
            criticalCount: critical.length,
            expiryRiskCount: wastage.length,
            topCritical: critical.slice(0, 5).map((c) => ({
              facilityName: c.facilityName,
              medicineName: c.medicineName,
              currentStock: c.currentStock,
              dailyBurnRate: c.dailyBurnRate,
              daysOfStock: c.daysOfStock,
            })),
            topExpiry: wastage.slice(0, 5).map((e) => ({
              facilityName: e.facilityName,
              medicineName: e.medicineName,
              batchNumber: e.batchNumber,
              daysUntilExpiry: e.daysUntilExpiry,
              atRiskUnits: e.atRiskUnits,
              atRiskValueINR: e.atRiskValueINR,
            })),
            topTransfers: transferProposals.slice(0, 5).map((t) => ({
              donorFacilityName: t.donorFacilityName,
              recipientFacilityName: t.recipientFacilityName,
              medicineName: t.medicineName,
              quantity: t.quantity,
              rupeesSaved: t.rupeesSaved,
            })),
          },
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        source?: string;
        error?: string;
      };
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text:
            data.reply ??
            data.error ??
            'Unable to process your question right now.',
          source: data.source,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: 'Network error contacting AI Supply Assistant.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-teal-700" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              AI Supply Assistant (Grounded in Verified Telemetry)
            </h3>
            <p className="text-[11px] text-slate-500">
              Scoped to {scopeLabel} • Powered by OpenRouter (`openrouter/free`) with deterministic fallback
            </p>
          </div>
        </div>
        <StatusBadge variant="clinical">Role-Scoped AI</StatusBadge>
      </div>

      {/* Starter Chips */}
      <div className="flex flex-wrap gap-1.5">
        {STARTER_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => void sendMessage(q)}
            className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="space-y-2.5 max-h-60 overflow-y-auto rounded-md border border-slate-200 bg-slate-50/50 p-3">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex gap-2.5 text-xs ${
              m.role === 'user' ? 'justify-end' : 'justify-start'
            }`}
          >
            {m.role === 'assistant' && (
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white">
                <Bot className="h-3.5 w-3.5" />
              </div>
            )}
            <div
              className={`max-w-[85%] rounded-lg px-3 py-2 whitespace-pre-line ${
                m.role === 'user'
                  ? 'bg-teal-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-800'
              }`}
            >
              {m.text}
              {m.source && (
                <span className="mt-1.5 inline-block">
                  <StatusBadge
                    variant={m.source === 'verified' ? 'clinical' : 'neutral'}
                  >
                    {m.source === 'verified'
                      ? 'AI-generated, verified against engine'
                      : 'template fallback'}
                  </StatusBadge>
                </span>
              )}
            </div>
            {m.role === 'user' && (
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700">
                <User className="h-3.5 w-3.5" />
              </div>
            )}
          </div>
        ))}
        {loading && (
          <p className="text-[11px] text-slate-500 italic">
            Analyzing your facility telemetry...
          </p>
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about stockouts, expiry risks, or transfers..."
          className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
        />
        <Button type="submit" variant="primary" size="sm" disabled={loading || !input.trim()}>
          <Send className="h-3.5 w-3.5" />
          Ask AI
        </Button>
      </form>
    </Card>
  );
}
