# Database

The migration is `supabase/migrations/0001_estate_os.sql`. Every business table uses a UUID primary key, `created_at`, and `updated_at`. Organization-owned rows also store `organization_id`.

## Entities

Profiles, organizations, members, settings, properties, images, tenants, leases, utility accounts, meter readings, categories, recurring rules, expenses, expense payments, incomes, income payments, contractors, maintenance tickets, attachments, inventory, documents, notifications, notification preferences, exchange rates, and audit logs.

Properties, expenses, incomes, documents, and tenants can be archived instead of removed when the record still explains a balance. Recurring occurrences are unique on `(recurring_rule_id, occurrence_date)` while they are active.

## Access

Row Level Security is enabled on every application table. Helper functions `member_org()`, `member_role()`, `can_read_property()`, and `can_write_property()` read membership with definer rights so policies do not recurse. A manager or viewer with a null property list cannot read properties. Owners can.

Storage buckets `documents` and `property-images` are private. Object paths start with the organization id. The app requests signed URLs.

## Functions

- `handle_new_user` creates a profile, an organization, owner membership, categories, and notification preferences. An invited user joins the existing organization and does not receive a second one.
- `complete_maintenance` finishes a ticket and, when asked, inserts one linked expense and its payment. A second expense for the same ticket is rejected.
- `generate_notifications` inserts overdue bills, upcoming bills, and unpaid rent. Schedule it with `pg_cron` after enabling the extension. The migration attempts the schedule and skips it when the extension is unavailable.

## Secrets

`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are public. `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `RESEND_API_KEY`, and `CRON_SECRET` stay on the server. Invoice scanning returns nothing invented: missing fields stay null, and a missing API key returns HTTP 503 so the screen offers manual entry.
