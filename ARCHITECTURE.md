# Architecture

Estate OS is a React 19, TypeScript, and Vite application. Business rules live in `src/lib` and are shared by the interface and both data backends.

## Backends

`EstateRepository` in `src/lib/data/types.ts` is the only data API the screens use.

- `DemoRepository` persists one local database. It is used only when Supabase environment variables are missing or still placeholders.
- `SupabaseRepository` talks to Postgres through the anon key and Row Level Security. It does not fall back to demo data.

`src/app/repository.tsx` chooses the backend once at startup.

## State

- Zustand stores the session token, theme, language, sidebar, and the global property selection.
- TanStack Query loads a workspace for the signed-in organization and the visible date window.
- React Hook Form and Zod validate the expense form.

## Money

`src/lib/finance.ts` calculates income, operating expenses, net operating income, financing, tax, capital expenditure, deposits, and pass-through amounts. Tenant-paid and reimbursable costs are not counted as the owner's operating expense. Status is derived in `src/lib/status.ts` from payments and the due date, except for the stored overrides `estimated` and `cancelled`.

## Recurring bills

`src/lib/recurring.ts` builds occurrence dates and clamps month-end days, including 29, 30, and 31, and leap years. Generation is idempotent: an occurrence is unique per rule and date. Future utility occurrences are estimates. Rent occurrences stay contracted amounts.

## Calendar

The calendar does not store a second copy of bills. It reads expenses, rent income, and scheduled maintenance, then filters them by the global property selection.

## Security

Frontend route guards are not the authorization boundary. Supabase policies use the signed-in user, organization membership, and property scope. Owners see every property. Managers and viewers only see the properties listed on their membership; an empty list means none. Viewers cannot write. Payments and completed maintenance that creates an expense run in the `complete_maintenance` database function so the ticket and the ledger row commit together.

## Notifications

Opening the workspace reconciles in-app notifications for the current user. `generate_notifications()` does the same on a schedule so reminders do not depend on the app being open. Duplicate keys are rejected. Email is sent only when an email provider is configured.
