# Estate OS

Personal property and facility management for a private owner. The first use case is 11 apartments in Cluj-Napoca. The same model scales to more properties: every record belongs to an organization, and access is limited by role and property.

Without Supabase credentials the app runs in a clearly marked local demo. Failed production requests are never replaced with demo data.

## Demo login

- Email: `ana.pop@estateos.demo`
- Password: `ParolaDemo123`

Demo data stays in this browser (`localStorage` and IndexedDB). Reset it from Setări → Securitate.

## Scripts

```bash
npm install
npm run dev
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
```

## Supabase

1. Create a project and run `supabase/migrations/0001_estate_os.sql`.
2. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Deploy the Edge Functions in `supabase/functions`.
4. Set server secrets only in the Supabase dashboard: `OPENAI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`. Optional: `RESEND_API_KEY` for email. Do not expose these to Vite.
5. Set `VITE_INVOICE_SCAN_URL` to the `scan-invoice` function URL.
6. Enable `pg_cron` if you want the daily `generate_notifications()` job. The migration schedules it when the extension is already available.

Documents and property images use private Storage buckets and signed URLs.

## Money and dates

Amounts are integer minor units. RON and EUR are not added together unless an exchange rate and its date exist. The default reporting currency is RON. Dates use `Europe/Bucharest` and the `ro-RO` locale. Operating income is not after-tax profit.
