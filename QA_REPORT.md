# QA report

Run on 15 December 2026 against the local demo (no Supabase project configured). Commands were executed in this workspace. A result below is included only if that command finished in this session.

## Commands

| Check | Result |
| --- | --- |
| `npx eslint . --max-warnings 0` | Passed, no warnings |
| `npx vitest run` | 5 files, 16 tests passed (Vitest 5.1.2, about 513 ms) |
| `npx playwright test` | 6 passed, 6 skipped, 0 failed (about 6.7 s) |
| `npm run build` (`tsc -b` then Vite 8.4.3) | Passed in about 433 ms |

Playwright projects: desktop 1440×900 and mobile Pixel 5, Chromium 160. The six skips are intentional. Desktop tests skip on the mobile project, and the overflow test skips on desktop. The mobile overflow test itself passed: `scrollWidth - clientWidth <= 1` on Acasă and Calendar.

## Unit coverage

The 16 tests cover money conversion, the December 2026 calendar grid (1 December is a Tuesday, Monday is the first weekday), leap years and day clamping (29, 30, 31), recurring occurrence generation, net operating income exclusions (deposits, tax, capex, financing, tenant-paid and reimbursable utilities), missing exchange rates, partial and overdue status, occupancy, yield, demo December totals, a new organization seeing zero properties, idempotent 2027 estimates, duplicate maintenance expenses, partial payments, and a viewer with no assigned properties.

## End-to-end coverage

Passed on desktop, each starting from a cleared demo database:

- Dashboard shows calculated portfolio figures, including Apartament 01.
- Filtering to one apartment and saving a 125 RON expense.
- Calendar opens on 2026 with the month bill summary.
- Creating an apartment and a maintenance ticket.
- A newly registered account does not see the demo organization.

## Fixes found by these runs

- The new-apartment form used a stale state object, so a fast second field update dropped the name and left Continuă disabled. Updates now merge the previous state.
- The calendar test clicked FullCalendar’s Azi button, which is disabled when the visible month already contains today. The test now asserts the year and the month summary.
- Register’s Nume locator also matched Prenume. It now uses an exact textbox name.
- Clearing storage on every navigation logged the new account out before the isolation check. Storage is cleared once, before login.

## Production build

The client build completed. Vite reported chunks above 500 kB after minification (`index`, calendar, charts, and PDF export). Route pages are already split; the large shared chunk is the app shell plus charts and export libraries.

## Browser flows checked earlier in this session

On the running demo at `http://127.0.0.1:5173`, signed in as Ana Pop:

- December 2026 dashboard totals came from seed records (venituri 16.074,25 RON, then cheltuieli and NOI moved by exactly 125 RON after a new gas bill).
- Occupied apartments showed 7 / 11.
- Marking that bill paid removed it from upcoming payments and showed Plătită on the calendar day.
- Finanțe → Rapoarte showed the same totals and the CSV, Excel, and PDF actions.

## Not verified

- The SQL migration has not been applied to a live Supabase project.
- Invoice scanning, member invites, and email delivery were not exercised against real credentials. Without those secrets the app shows a configuration state and does not invent extracted invoice fields.
- Document upload, the settings language switch, and a full mobile click-through were not repeated in the IDE browser after the last form fix. The mobile Playwright check covers overflow only.
