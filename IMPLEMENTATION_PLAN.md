# Implementation plan

The product is implemented in the repository, not left as a proposal.

1. Architecture and design tokens: Vite, strict TypeScript, Tailwind tokens, the application shell, and authentication routes.
2. Dashboard, property list, the four-step property form, and the property passport.
3. Expenses, recurring rules, utilities, and the calendar with a selected-day panel.
4. Finances, income, charts, and CSV, Excel, and PDF export.
5. Maintenance, inventory, tenants, and private documents.
6. Invoice review, notifications, and settings. Scanning calls a server function and shows a review form. Without credentials it explains that scanning is not configured.
7. Responsive layout, Row Level Security, unit tests, end-to-end tests, and the production build.

Demo mode remains available for local use. Production mode requires the migration and the public Supabase keys. Email delivery and invoice scanning stay off until their server secrets exist.
