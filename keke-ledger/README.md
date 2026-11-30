# Keke Ledger

A phone app for keke (tricycle) owners and the people who remit to them.

- **The manager** sends the weekly money in OPay, opens the app and taps one big
  yellow button: **"I have sent ₦60,000"**. The amount, date and week are filled
  in already. He adds the receipt (a screenshot or a photo, required), then taps
  **Send on WhatsApp**: the receipt photo and a ready-made message go to the
  owner together. The payment isn't finished until he does.
- **The owner** sees the payment with its receipt, checks OPay and taps
  **Confirm** (or **Not received**). The app tracks every week, what is owed,
  what was spent on the keke, and when the keke will have paid for itself.

It installs from the browser like a normal app, can be published on Google
Play, works on cheap Android phones and opens without internet.

**Start here:** [docs/LAUNCH.md](docs/LAUNCH.md) walks through going online,
the Play Store and opening it to other owners.

## What's in it

| Screen | What it does |
|---|---|
| Manager home | This week's amount and due day, where to send it, the one-tap button, earlier weeks still owed, payment history with receipts |
| Record a payment (manager) | Two steps that can't be skipped: add the receipt, then send it on WhatsApp with the photo attached. A payment left unsent shows a "Not finished" reminder |
| Owner home | Payments and expenses waiting for you with their receipts and WhatsApp status, this week, payback progress, last 12 weeks, totals |
| Weeks | Every week since the first payment: paid, part paid, not paid, waiting, excused. Open one to confirm, record cash, or excuse it |
| Past weeks | For businesses that ran before the app: every past week on one screen, all starting as "Paid". Change the few that weren't; no receipts needed |
| Spending | Expenses by category, approvals for what the manager reported (photo required from the manager) |
| Profit | How much of the keke's cost has come back, the expected break-even date, the plan if every week were paid, month by month, yearly return |
| Settings | Business, your WhatsApp number, kekes, managers (invite links, sign out a lost phone), past weeks, history of changes, CSV download, delete account |

How the numbers work:

- A week is **paid** when confirmed payments, plus approved repairs the manager
  paid from that week's money, reach the weekly amount.
- A week is **not paid** once its due day and grace days (1 by default) pass with
  nothing received. **Owed** is what's still missing from past weeks, not
  counting payments waiting for confirmation.
- **Kept** is money received minus money spent on the keke. **Payback** compares
  it with what the keke cost and projects the break-even date from the last 12
  weeks.
- Raising the weekly amount only changes weeks from the next due date on.

## Security

Managers can't confirm their own payments, can't record a payment without a
receipt, and never see the keke's cost or the profit. Every change is written
to a history nobody can edit. The database enforces all of this, and
`supabase/tests/run.sh` checks it. Details in [docs/SECURITY.md](docs/SECURITY.md).

## Two ways to run it

**On one phone (no setup).** Without a database the app keeps everything on the
phone it runs on, good for trying it. There is a sample business to explore and
a switch to see the manager's view.

**Online, owner and manager on their own phones.** Needs a free
[Supabase](https://supabase.com) project and a host such as Vercel. Steps in
[docs/LAUNCH.md](docs/LAUNCH.md).

## Google Play

The Play Store app is this web app in an Android shell (a Trusted Web Activity),
made with PWABuilder. The manifest, icons, screenshots (`public/screenshots/`),
feature graphic (`store/`), privacy policy and terms (`public/privacy.html`,
`public/terms.html`) and listing text ([docs/STORE_LISTING.md](docs/STORE_LISTING.md))
are ready. Fill in the `[...]` placeholders in the two legal pages first.

## Getting payments in automatically

Personal OPay accounts don't let other apps read your transactions, so the
manager records each payment and the owner confirms it. The data model is ready
for automatic confirmation (`source: 'auto'` and a unique bank `reference` per
payment). The options, from most practical:

1. **A dedicated account number per keke** (Paystack Dedicated Virtual
   Accounts, Monnify reserved accounts). The manager still sends from OPay, just
   to that number; the provider tells the app and the week is marked paid by
   itself. Needs a registered (CAC) business and a small fee per transfer.
2. **An OPay business account** with OPay's merchant API.
3. **Open banking** (for example Mono) to read the owner's account. Check OPay
   coverage with the provider first.

## Ideas for later

- Plans and payment with Paystack, for selling to other owners
- Reminders on the due day by WhatsApp or SMS, and push notifications
- Pidgin, Hausa, Yoruba and Igbo versions of the manager's screen
- Two-step sign-in for owners, CAPTCHA on sign-up
- Driver records: licence expiry, union ticket renewals, service schedule
- A monthly PDF statement

## Development

Needs Node 20 or newer.

```sh
npm install
npm run dev            # http://localhost:5173, on-device mode unless .env.local has Supabase keys
npm test               # money, week, catch-up and history calculations
npm run build          # installable app in dist/
npm run build:preview  # one self-contained HTML file with sample data, in dist-preview/
supabase/tests/run.sh  # checks the database access rules on a throwaway local Postgres
```

Copy `.env.example` to `.env.local` to point a local copy at Supabase.

```
src/domain/   weeks, balances, payback, history wording and sample data (plain TypeScript, tested)
src/data/     on-device storage, Supabase storage, offline queue
src/screens/  manager and owner screens
src/ui/       shared pieces: sheets, charts, amount input, photos, WhatsApp sharing
supabase/     database tables, access rules, history, and their tests
docs/         launch guide, Play Store listing, security notes
store/        Play Store feature graphic
```

Rename the app in `src/config.ts`, `index.html`, `vite.config.ts` and the legal pages.
