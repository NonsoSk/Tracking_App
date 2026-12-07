# Indorama Grievance Portal

Offline-first PWA for the Community Relations Department of Indorama Eleme Petrochemicals Limited.
**Submit → Track → Resolve → Acknowledge.**

## Documents

| Doc | Contents |
|---|---|
| [docs/01-data-audit.md](docs/01-data-audit.md) | Audit of the 2018–2026 workbooks: columns, counts, duplicates, overlap, naming/category/status inconsistencies, migration mapping |
| [docs/02-architecture.md](docs/02-architecture.md) | Platform, schema, roles and permissions, offline sync, screens, migration pipeline, **confirmed decisions (§8)** |
| [docs/03-import-report.md](docs/03-import-report.md) | Historical import dry run: 608 source rows → 504 grievances, review queue |
| [docs/04-deployment.md](docs/04-deployment.md) | Supabase setup, WhatsApp templates and secrets, scheduling, hosting, operations, local development |

## Build status

| Phase | Status |
|---|---|
| 1–4 Audit, architecture, design system | ✅ approved |
| 5 Auth & roles: phone + PIN (members), email + password (staff), configurable permissions, RLS | ✅ |
| 6 Community master data: 48 communities, Akpajo in two groups, 31 pipeline communities (32nd pending) | ✅ |
| 7 Submission codes + 5-step submit wizard, paper/assisted entry | ✅ |
| 8 Officer workspace: status, remarks, actions, resolve, assign, triage, acknowledgement, archive | ✅ |
| 9 Dashboards (drill-down), search, filters | ✅ |
| 10 Offline: installable PWA, on-device drafts/outbox, idempotent sync | ✅ |
| 11 Notifications: in-app + WhatsApp (Meta Cloud API) outbox, delivery receipts, overdue alerts | ✅ code · ⏳ needs Meta account + template approval |
| 12 Historical import: 608 rows → 504 grievances, verbatim source rows, review queue | ✅ |
| 13 Reports & exports: Excel, CSV, print/PDF | ✅ |
| 14 Tests: 225 pgTAP · 38 unit · 10 browser end-to-end (incl. offline, sign-up, code entry, staff invitations, community leaders) | ✅ |
| Visual design: royal blue / white with #C00000 accents, separate navy dark theme | ✅ |

Not yet done: Super Admin MFA enrolment screens (Supabase TOTP is enabled; the app UI for enrolment is next), evidence file uploads (the table and permission exist; the upload UI is not built), and an in-browser import wizard (the import runs from the command line with a dry-run report).

## Design

Styled like a mobile banking app: royal blue does the work, gold rewards good outcomes, and red / orange / green
appear only when something needs attention (with #C00000 accents). Font: Nunito Sans, self-hosted (no Google request).

- **Tokens** live in `apps/web/src/index.css` as CSS variables: a light palette and a separately designed navy dark
  palette (`#0B1224` background, not black). The theme follows the phone until the person uses the switch; the choice
  is kept on that device (`public/theme-init.js` applies it before the first paint).
- **Layout**: desktop has a solid blue sidebar (white pill for the active page, progress ring card, dark-mode switch);
  phones get a blue top bar and a bottom tab bar with 4 tabs + **More**. Forms open as a drawer from the right on
  desktop and a bottom sheet on phones.
- **Components** (`src/design/ui.tsx`): pill buttons and sub-tabs with counts, stat tiles, progress rings, quick
  actions, people cards, "Next step" boxes, on-page delete confirmation (`InlineConfirm`) and toasts with **Undo**.
- **Illustrations** (`src/design/art.tsx`): small floating 3D objects in page headers, drawn in SVG (no images to
  download). All motion stops when the phone asks for reduced motion.
- Charts take their colours from the theme: received `#0A4FD1` / resolved `#B0700E` (dark: `#5B8CFF` / `#B7802A`).

## Database

`supabase/migrations/` holds versioned SQL for Supabase/PostgreSQL:

| Migration | What it adds |
|---|---|
| `…0100_foundation` | settings, append-only audit log, roles/permissions, profiles, permission helpers |
| `…0200_master_data` | community types, clusters, communities + affiliations (Akpajo: Host + Pipeline C1), aliases, 8 categories / 48 sub-categories, statuses, transitions, severities, holidays |
| `…0300_grievances` | grievances table, workflow history tables, officer scopes, tracking IDs, working-day SLA clock, text-protection trigger |
| `…0400_notifications` | in-app notifications + provider-agnostic delivery outbox (WhatsApp) |
| `…0500_submission` | sign-up hook, submission codes, `submit_grievance`, `submit_grievance_assisted`, auto-assignment |
| `…0600_workflow` | officer/admin actions and the complainant read API |
| `…0700_admin_and_jobs` | user/role/scope admin, staff list view, hourly overdue scan (pg_cron) |
| `…0800_legacy_import` | import batches, verbatim source rows, legacy value mappings |
| `…0900_security` | RLS policies and grants for every table and function |
| `…1000_legacy_import_fn` | `app.import_legacy_batch` / `app.rollback_legacy_batch`, batched overdue alerts |
| `…1100_app_api` | app read API: master data, staff list/detail (search, filters, paging), dashboards, officer home, export, admin lists |
| `…1200_ops` | audit hook for PIN resets |
| `20260924…community_officers` | put a person in charge of one community from the app |
| `20260925…shared_responsibility` | several people in charge; responsibility per community type / cluster; hand-over on removal |
| `20260926…code_entry_only` | only the Super Admin creates codes; members must type the exact code (never shown to them); wrong-guess limit |
| `20260927…staff_accounts` | create staff logins and reset member PINs from the app, inside the database; app name |
| `20260928…staff_invitations` | invite staff by email; the login gets the invited role; they must choose a password first |
| `20260929…scoped_access` | codes visible per community; Viewers/leaders and CR staff scoped to their communities; only Super Admin + Officers resolve; gender breakdown |

### Running the tests

The suite has 225 pgTAP assertions covering access control, classification, codes, idempotency, workflow, SLA, notifications and the historical import.

```bash
# needs PostgreSQL 15+ with pgtap + pg_trgm, and pg_prove
PGHOST=/tmp PGPORT=5432 scripts/db/test-local.sh
```

A small shim (`supabase/tests/_shim`) emulates Supabase's `auth` schema and roles, so the same migrations run locally and on Supabase.

### First deployment

1. `supabase db push` (or run the migrations in order).
2. Enable the `pg_cron` extension, then re-run `…0700_admin_and_jobs.sql` or schedule `select app.scan_overdue()` hourly.
3. Sign up the Super Admin account, then in the SQL editor run `select app.bootstrap_super_admin('you@example.com');`
4. Create the officer accounts and set their responsibility, e.g.
   `select admin_set_officer_scopes('<godpower-id>', '[{"community_type":"HOST"},{"community_type":"PIPELINE"}]');`

## Historical data audit

```bash
pip install -r scripts/migration/requirements.txt
python3 scripts/migration/audit_workbooks.py --complete "<Complete Grievance Tracker>.xlsx" \
                                             --tracker "<Indorama_Grievance Tracker_2026.1>.xlsx"
```

### Importing the history

```bash
cd scripts/migration
python3 import_workbooks.py --complete "<Complete…>.xlsx" --tracker "<…2026.1>.xlsx"           # dry run + report
PGHOST=… PGUSER=postgres python3 import_workbooks.py --complete … --tracker … --apply          # one transaction
```

Import after the officer accounts and scopes exist, so open items are assigned. To undo, run `select app.rollback_legacy_batch('<batch id>')`.

**One combined workbook** (sheets `2018`–`2025` plus the tracker as sheet `2026`):

```bash
python3 import_workbooks.py --total "<Total Grievance>.xlsx" \
    --previous-complete "<Complete…>.xlsx" --previous-tracker "<…2026.1>.xlsx"
```

Each row is matched to the same row of the files imported before. The run stops if any row is new, missing, or
classified differently, or if a field it cannot update has changed. The generated SQL
(`app.import_or_update_legacy`) updates the grievances already imported: status, resolution, name, sub-category
and complaint wording. A change is applied only if the grievance still has the value from the first import.
Anything changed in the app since then is left alone and flagged for review. On a project without the earlier
import, the same SQL does a normal import.

**Tracking IDs** show the community type: `HC-` Host, `PC-` Pipeline, `IC-` Indirectly impacted, `JC-` Jetty,
`GC-` no community recorded. They are numbered per type and year (e.g. `HC-2026-0001`, oldest first). Older IDs
(`IPL-GRV-…`) are kept as `former_tracking_id` and still find the grievance.

The source workbooks contain complainant names and phone numbers. **Do not commit them.** `.gitignore` blocks `*.xlsx`, `*.csv` and `audit-output/`.

## Quick setup on Supabase (no command line)

1. SQL Editor → run [`supabase/setup/all-in-one.sql`](supabase/setup/all-in-one.sql) once on the empty project.
   If you ran an earlier version, run only the update scripts dated after it, in order:
   [`03-update-2026-09-24.sql`](supabase/setup/03-update-2026-09-24.sql), then
   [`04-update-2026-09-25.sql`](supabase/setup/04-update-2026-09-25.sql), then
   [`06-update-2026-09-26.sql`](supabase/setup/06-update-2026-09-26.sql), then
   [`07-update-2026-09-27.sql`](supabase/setup/07-update-2026-09-27.sql), then
   [`08-update-2026-09-28.sql`](supabase/setup/08-update-2026-09-28.sql), then
   [`09-update-2026-09-29.sql`](supabase/setup/09-update-2026-09-29.sql), then
   [`10-update-2026-09-30.sql`](supabase/setup/10-update-2026-09-30.sql), then
   [`11-update-2026-10-01.sql`](supabase/setup/11-update-2026-10-01.sql), then
   [`12-update-2026-10-02.sql`](supabase/setup/12-update-2026-10-02.sql), then
   [`13-update-2026-10-03.sql`](supabase/setup/13-update-2026-10-03.sql), then
   [`14-update-2026-12-03.sql`](supabase/setup/14-update-2026-12-03.sql), then
   [`15-update-2026-12-07.sql`](supabase/setup/15-update-2026-12-07.sql), then
   [`16-update-2026-12-07-demo.sql`](supabase/setup/16-update-2026-12-07-demo.sql), then
   [`17-update-2026-12-07-unique.sql`](supabase/setup/17-update-2026-12-07-unique.sql).
2. Authentication → Users → Add user (Auto Confirm) **for yourself only**, then run
   [`01-make-me-super-admin.sql`](supabase/setup/01-make-me-super-admin.sql) with your email.
3. Deploy `apps/web` on Netlify from this repository ([`netlify.toml`](netlify.toml)) with `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` (the publishable key).
4. Everything else happens in the app: **Communities → People in charge** puts anyone in charge of a whole
   community type (Host, Pipeline, Indirectly Impacted, Jetty) or one pipeline cluster, and the **Communities** tab
   adds someone for a single community. Several people can share the same responsibility: they all see its
   grievances, and new ones go to whoever has the fewest open. Removing someone hands their open grievances to
   the others. **Users & officers** manages roles, **Add staff member** emails an invitation (or sets a temporary
   password), and **Manage →
   Reset PIN** gives a community member a new PIN (both run in the database; no server functions to deploy).

### Email invitations for staff

**Users & officers → Add staff member → Send invitation** emails the person a sign-in link; they open it and choose
their own password. Two Supabase settings are needed:

1. **Authentication → URL Configuration**: set **Site URL** to the app's address (e.g. `https://<site>.netlify.app`)
   and add `https://<site>.netlify.app/**` under **Redirect URLs**.
2. **Authentication → Emails → SMTP Settings**: turn on custom SMTP (e.g. Microsoft 365, Gmail/Google Workspace,
   Brevo, Resend). Supabase's built-in sender only delivers to members of your Supabase team and only a few emails
   per hour. Optionally edit the **Magic Link** email template text under **Authentication → Emails → Templates**.

### Confirming phone numbers at registration (text-message code)

New community members enter a 6-digit code texted to their phone before they can finish registering. Each number
can have only one account, and a made-up number cannot receive the code. Codes last 10 minutes and allow 5 tries;
a number can get one code a minute and five a day. The texts are sent by the Edge Function
`supabase/functions/phone-otp`, so the SMS key stays on the server:

1. Supabase → **Edge Functions → Deploy a new function → Via editor**, name it `phone-otp`, paste
   `supabase/functions/phone-otp/index.ts`, **Deploy**. Then open the function's **Details** and turn **off**
   **Enforce JWT verification** (people are not signed in yet while registering).
2. Supabase → **Edge Functions → Secrets**, for one SMS provider:
   - **Termii** (Nigeria): `TERMII_API_KEY` and `TERMII_SENDER_ID` (an approved sender ID from the Termii dashboard;
     if your account uses a different API address, also `TERMII_BASE_URL`).
   - **Twilio**: `SMS_PROVIDER` = `twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`.

Until a provider is set up, registration says text messages are not available yet. To let people register without
a code in the meantime, switch off **Settings → Confirm phone numbers by text-message code at registration** in the app (switch it back on
once texts work).

Officers see the complainant's full details on each grievance: full name, gender, phone (marked **confirmed** when
it was checked by code), community, email, address, member since and how many grievances they have raised.

### Company email for staff

**Settings → Company email domains for staff**: enter the company domain(s), e.g. `indorama.com` (several separated
by commas). From then on, staff accounts can only be created or invited with an address on those domains. Viewers
(community leaders) may use any address. Existing accounts on other addresses are marked in **Users & officers**
("Not a company email"); create a new account on the company address and disable the old one.

Every person has their own phone number and email address: the same phone number or email (in any letter case)
cannot be used by two accounts, whether or not the text-message code is switched on.

Community members sign in with their phone number and PIN. Their optional contact email must be a personal
address (e.g. Gmail): company addresses are refused for members, and staff cannot switch theirs to a personal one.

### Act as (Super Admin, for demonstrations and training)

**Administration → Act as (demo)**: pick a role (community member, officer, supervisor, CR staff, viewer, data entry)
and use the portal as that role with your own account. A bar at the bottom lets you **switch role** at any time and
**Exit demo**. It runs in a sandbox: only demonstration grievances (`DEMO-2026-0001` …) are visible, never real ones
or real complainants' names; anything sent, resolved or replied to stays in the demo, sends no emails and is not
counted in real reports, codes or monthly limits. Tick **Add 8 sample grievances** to give lists and dashboards
something to show, and use **Clear demo data** afterwards. Every switch is in the audit log. No server function is
needed (the earlier `act-as` Edge Function can be deleted).

### Email to officers when a grievance is assigned

Every "assigned to you" alert also goes to the officer's email. The `notify-dispatch` Edge Function sends it:

1. **Brevo** (or Resend): create an account, verify the sender address (e.g. the Community Relations mailbox) or,
   better, the company domain with the DNS records the provider gives your IT team, and create an API key.
2. Supabase → **Edge Functions → Deploy a new function → Via editor**: name `notify-dispatch`, paste the whole of
   [`supabase/setup/notify-dispatch.single-file.ts`](supabase/setup/notify-dispatch.single-file.ts) (one file;
   regenerate it with `scripts/dev/bundle-notify-dispatch.sh` after changing the function), Deploy. In its
   **Details**, switch **off** "Verify JWT".
3. **Edge Functions → Secrets**: `BREVO_API_KEY` (or `RESEND_API_KEY`), `EMAIL_FROM`
   (e.g. `Indorama Grievance Portal <grievance@your-company.com>`, the verified sender) and `DISPATCH_SECRET`
   (a long random password you make up).
4. **Database → Extensions**: switch on `pg_cron` and `pg_net`. Then run
   [`schedule-notifications.sql`](supabase/setup/schedule-notifications.sql) once, with your `DISPATCH_SECRET` and
   project reference filled in. It sends queued emails every minute and also starts the overdue checks.
5. **Settings → Portal web address**: the app's address, so emails link straight to the grievance.

**Settings → Email officers when a grievance is assigned** switches the emails off. Emails that could not be sent
within 48 hours are dropped rather than sent late.

### Voice and "Correct wording" for officers

In **Resolve**, officers can tap **Speak** (voice typing through the browser's speech service; Chrome, Edge or Safari)
and then **Correct wording**, which suggests a clear, correct version of the note that keeps the meaning. The officer
chooses **Use this** or **Keep mine**; nothing is replaced silently. The rewording runs in the Edge Function
`supabase/functions/polish-resolution` (Claude, `claude-opus-5`), so the AI key stays on the server:

1. Supabase → **Edge Functions → Deploy a new function → Via editor**, name it `polish-resolution`, paste
   `supabase/functions/polish-resolution/index.ts`, **Deploy**.
2. Supabase → **Edge Functions → Secrets** → add `ANTHROPIC_API_KEY` (from console.anthropic.com → API keys).

Until then, **Correct wording** does a basic offline clean-up (fillers, repeated words, capitals, punctuation).

The site allows the microphone for itself (`Permissions-Policy` in [`netlify.toml`](netlify.toml)). After a deploy
that changes this, close the app fully and open it again (or reload) so the phone picks up the new setting.

### Accepting a resolution

Members read the full resolution and tick **"I have read management's resolution above and I accept it"**, then
**Confirm**. There is no reject option in the member app.

### Who sees what

| Role | Grievances, reports, codes | Resolve | Complainant name & phone |
|---|---|---|---|
| Super Administrator | everything; creates codes | yes | yes |
| Officer in Charge | their communities; sees codes | yes | yes |
| Supervisor | everything; sees codes | no | yes |
| Community Relations Staff | their communities; sees codes | no | yes |
| Viewer (e.g. community leader) | their communities; sees codes; read-only | no | hidden |
| Data Entry Officer | grievances they entered | no | yes |

Give a Viewer their community under **Users & officers → Add staff member / Manage → Communities they can see**.
Someone with a staff role **and** Community Member can switch between the staff workspace and the community app
(sidebar or **More**).
