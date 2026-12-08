# My Housing – End-to-end test plan

Run with `npm run test:e2e` (starts the app locally and talks to the Supabase project in `.env.local`).
Tests use a throw-away society named `ZZ E2E <timestamp>` and users `e2e-<role>-<timestamp>@example.com`.
Everything runs in one serial file (`e2e/housing.spec.ts`) because later scenarios depend on earlier data.

Rule for development: **a feature is not done until its scenarios are added here and pass.**

| ID | Area | Scenario | Expected |
|----|------|----------|----------|
| A1 | Access | Logged-out user opens /dashboard and /admin | Sent to /login |
| A2 | Access | Login with wrong password | Error shown, stays on /login |
| A3 | Access | Invite link with a bogus token | "not valid" message, no signup form |
| B1 | Admin | Register new society (signup -> onboarding) | Admin lands on /admin/flats |
| B2 | Admin | Bulk-generate flats (2 floors x 2) | 101,102,201,202 listed |
| B3 | Admin | Edit flat number / block / floor | New values shown |
| B4 | Admin | Edit society name + address in Settings | Saved, visible after reload |
| B5 | Admin | Admin logout and login again | Returns to /admin |
| C1 | Invites | Create owner invite for flat 101 | Link shown, listed under Approvals > Open invites |
| C2 | Invites | Resident opens link, sees society + flat, signs up | Lands on resident dashboard for flat 101, no approval wait |
| C3 | Invites | Re-open the used link | "already been used" |
| C4 | Invites | Create then cancel an invite, open it | "cancelled" |
| C5 | Invites | Tenant invite for flat 102, join | Joined as tenant |
| C6 | Invites | Caretaker invite, join | Lands on /admin with limited nav |
| D1 | Roles | Resident opens /admin | Redirected to resident app |
| D2 | Roles | Caretaker nav has no Approvals/Flats/Settings; direct URL shows "Admins only" | Enforced |
| D3 | Roles | Admin changes a member's role, revokes a member | Role/status updated; revoked user loses access |
| E1 | Water | Admin adds a week | Week listed as Open, headcounts seeded blank |
| E2 | Water | Resident sets headcount with stepper | Saved, persists after reload |
| E3 | Water | Caretaker adds tanker, fills headcounts | Live preview updates |
| E4 | Water | Lock with heads=0 and cost>0 is blocked | Error shown |
| E5 | Water | Lock with unreported flat (confirm) | Locked; per-head = ceil(net/heads*100)/100 |
| E6 | Water | Caretaker cannot lock/unlock | No Lock button |
| E7 | Water | Locked week rejects headcount edit by resident | Not editable |
| F1 | Billing | Admin publishes statement from locked week | Week becomes Billed, statement listed |
| F2 | Billing | Resident sees only own flat's bill | Correct amount, other flats not visible |
| F3 | Billing | Admin marks invoice Paid | Resident sees Paid |
| F4 | Billing | Statement sheet shows CSV export | Button present |
| G1 | Profile | Resident edits name/phone | Saved, shown after reload |

## How to run
```
npm run test:e2e
```
Builds the app, starts it on port 3100 and runs every scenario above against the Supabase project in `.env.local`.
After the run, `scripts/cleanup-e2e.mjs` deletes only societies named `ZZ E2E ...` and users `e2e-*@example.com` (needs `DATABASE_URL` in `.env.local`).

## Last result
27 of 27 scenarios pass. Bugs the suite found and that were fixed:
- Logged-in users had no table permissions at all (every read returned 403) -> `0004_table_grants.sql`.
- Approvals page failed because `memberships` has two links to `profiles`; now names the right one.
- Settings form could be overwritten by a late duplicate load while typing.
