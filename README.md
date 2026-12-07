# My Housing

Modular, multi-tenant housing association platform (Next.js PWA + Supabase). Phase 1: core platform + Water Tanker Billing.

## Setup
1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in your Supabase URL and publishable key.
3. In the Supabase SQL editor, run `supabase/migrations/0001_core_schema.sql`, then `0002_billing_engine.sql`.
4. `npm run dev`

Never commit `.env*` files or database credentials.

## Billing rules (server-side, `lock_week`)
- `adjusted = gross tanker cost - prev_balance` (+ surplus / - shortfall)
- `net = ceil(adjusted)`; `cost_per_head = ceil(net / headcount * 100) / 100`
- `carry_forward = headcount * cost_per_head - adjusted`
