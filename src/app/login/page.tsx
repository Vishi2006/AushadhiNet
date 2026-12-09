'use client';

import React, { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  Building2,
  Lock,
  Network,
  PackageCheck,
  ShieldCheck,
  Store,
  UserCheck,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';

type DemoRoleKey =
  | 'super_admin'
  | 'network_coordinator'
  | 'hospital_admin'
  | 'pharmacist'
  | 'local_pharmacist'
  | 'procurement_officer';

export default function LoginPage() {
  const router = useRouter();
  const fullNameId = useId();
  const emailId = useId();
  const passwordId = useId();

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleDemoLogin(demoRole: DemoRoleKey) {
    setError(null);
    setNotice(null);
    setLoading(`demo-${demoRole}`);
    try {
      const res = await fetch('/api/auth/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: demoRole }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(
          data.error ??
            'Demo login failed. Ensure DEMO_MODE=true and Supabase env are configured.'
        );
        return;
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('Network error during demo login.');
    } finally {
      setLoading(null);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading('form');

    try {
      const supabase = createClient();

      if (mode === 'login') {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInErr) {
          setError(signInErr.message);
          return;
        }
        router.push('/dashboard');
        router.refresh();
      } else {
        const res = await fetch('/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            password,
            fullName: fullName || email,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          requiresEmailConfirmation?: boolean;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          setError(data.error ?? 'Failed to create account');
          return;
        }
        if (data.requiresEmailConfirmation) {
          setNotice(
            'Account created as Pharmacist (pending facility assignment). Please confirm your email before signing in.'
          );
          setMode('login');
          return;
        }
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInErr) {
          setNotice('Account created. Please sign in with your credentials.');
          setMode('login');
          return;
        }
        router.push('/dashboard');
        router.refresh();
      }
    } catch {
      setError('Authentication failed. Check Supabase environment configuration.');
    } finally {
      setLoading(null);
    }
  }

  const demoRoles: Array<{
    key: DemoRoleKey;
    title: string;
    scope: string;
    icon: React.ReactNode;
    primary?: boolean;
  }> = [
    {
      key: 'super_admin',
      title: 'Super Admin & District CMO',
      scope: 'Full Network + User RBAC',
      icon: <UserCheck className="h-4 w-4" aria-hidden="true" />,
      primary: true,
    },
    {
      key: 'local_pharmacist',
      title: 'Local Pharmacist (Malviya Nagar)',
      scope: 'Store-Isolated View',
      icon: <Store className="h-4 w-4 text-teal-700" aria-hidden="true" />,
    },
    {
      key: 'pharmacist',
      title: 'PHC Pharmacist (Bagru PHC)',
      scope: 'Facility-Isolated View',
      icon: <Building2 className="h-4 w-4 text-teal-700" aria-hidden="true" />,
    },
    {
      key: 'hospital_admin',
      title: 'Hospital Admin (SMS Hospital)',
      scope: 'Hospital-Scoped Ops',
      icon: <Building2 className="h-4 w-4 text-slate-600" aria-hidden="true" />,
    },
    {
      key: 'procurement_officer',
      title: 'Procurement Officer',
      scope: 'POs & Master Catalogue',
      icon: <PackageCheck className="h-4 w-4 text-slate-600" aria-hidden="true" />,
    },
    {
      key: 'network_coordinator',
      title: 'Network Coordinator',
      scope: 'Cross-Facility Transfers',
      icon: <Network className="h-4 w-4 text-slate-600" aria-hidden="true" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#f4f7f9] flex flex-col justify-center px-4 py-10">
      <a
        href="#login-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-teal-700 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <div className="mx-auto w-full max-w-lg space-y-5">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-teal-700 text-white">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-slate-900">
                AushadhiNet
              </h1>
              <p className="text-xs text-slate-600">
                Healthcare Medicine Supply Intelligence Platform
              </p>
            </div>
          </div>
          <StatusBadge variant="clinical">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            RBAC + Audit
          </StatusBadge>
        </header>

        <main id="login-main" className="space-y-5">
          {/* 1-Click Role-Based Demo Access */}
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Demo Role Access
              </h2>
              <span className="text-[11px] text-slate-600 font-mono">
                Backend-Isolated Views
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {demoRoles.map((item) => (
                <Button
                  key={item.key}
                  type="button"
                  variant={item.primary ? 'primary' : 'outline'}
                  className="w-full justify-between h-auto py-2.5 px-3 text-left"
                  disabled={loading !== null}
                  onClick={() => handleDemoLogin(item.key)}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {item.icon}
                    <span className="truncate">
                      <span className="block text-xs font-semibold">
                        {loading === `demo-${item.key}`
                          ? 'Signing in...'
                          : item.title}
                      </span>
                      <span
                        className={`block text-[10px] ${
                          item.primary ? 'text-teal-50' : 'text-slate-600'
                        }`}
                      >
                        {item.scope}
                      </span>
                    </span>
                  </span>
                </Button>
              ))}
            </div>
          </Card>

          {/* Standard Email / Password Auth */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-semibold text-slate-900">
                {mode === 'login'
                  ? 'Sign in with Credentials'
                  : 'Register Healthcare Officer'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'login' ? 'signup' : 'login');
                  setError(null);
                  setNotice(null);
                }}
                className="text-xs font-medium text-teal-800 hover:text-teal-950 underline underline-offset-2 cursor-pointer"
              >
                {mode === 'login' ? 'Create account' : 'Back to sign in'}
              </button>
            </div>

            <div aria-live="polite">
              {error && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  {error}
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
                >
                  {notice}
                </div>
              )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === 'signup' && (
                <>
                  <div className="space-y-1">
                    <label
                      htmlFor={fullNameId}
                      className="block text-xs font-medium text-slate-700"
                    >
                      Full Name
                    </label>
                    <input
                      id={fullNameId}
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Dr. Priya Verma"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                    Self-registered accounts start with the Pharmacist role and
                    pending facility assignment until elevated by a Super Admin.
                  </p>
                </>
              )}

              <div className="space-y-1">
                <label
                  htmlFor={emailId}
                  className="block text-xs font-medium text-slate-700"
                >
                  Official Email
                </label>
                <input
                  id={emailId}
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="officer@jaipurhealth.in"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={passwordId}
                  className="block text-xs font-medium text-slate-700"
                >
                  Password
                </label>
                <input
                  id={passwordId}
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <Button
                type="submit"
                variant="secondary"
                className="w-full h-9"
                disabled={loading !== null}
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                {loading === 'form'
                  ? 'Authenticating...'
                  : mode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
              </Button>
            </form>
          </Card>
        </main>
      </div>
    </div>
  );
}
