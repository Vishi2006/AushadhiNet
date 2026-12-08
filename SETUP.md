# AushadhiNet Setup & Deployment Guide

## 1. Environment Variables (`.env.local`)
Create a `.env.local` file in the project root with these 4 variables:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
OPENROUTER_API_KEY=your-openrouter-api-key
```

> **Note:** `OPENROUTER_API_KEY` is optional for local/demo resilience — if missing or rate-limited, the Neural Engine automatically falls back to deterministic clinical templates.

## 2. One-Step Supabase SQL Setup
1. Open your Supabase project -> **SQL Editor**.
2. Paste the entire contents of `supabase/schema.sql` and click **Run**.
   This creates all 7 tables, Row Level Security (RLS) policies, and the atomic `execute_transfer_order` RPC.

## 3. Run Locally or Deploy to Vercel
```bash
npm install
npm run dev
```
Then open `http://localhost:3000/login` and click **Instant Login: District Officer (CMO)** or **Instant Login: PHC Pharmacist**. The app will auto-seed the Jaipur District Health Network on first login if empty.

To deploy to production:
```bash
vercel --prod
```
Add the same 4 environment variables in your Vercel project settings.
