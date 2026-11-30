# Keke Ledger

A phone app for keke (tricycle) owners and the people who remit to them.

- **The manager** opens the app after sending the weekly money and taps one big
  yellow button: **"I have sent ₦60,000"**. The amount, the date and the week are
  filled in already. They can also add a receipt photo, send a different amount,
  or report money spent on a repair.
- **The owner** checks OPay and taps **Confirm** (or **Not received**). The app
  keeps track of every week, what is owed, what was spent on the keke, and when
  the keke will have paid for itself.

It installs from the browser like a normal app (no app store needed), works on
cheap Android phones, and opens without internet.

## What's in it

| Screen | What it does |
|---|---|
| Manager home | This week's amount and due day, where to send it, the one-tap button, earlier weeks still owed, their payment history |
| Owner home | Payments and expenses waiting for confirmation, this week's status, payback progress, last 12 weeks at a glance, totals |
| Weeks | Every week since the first payment: paid, part paid, not paid, waiting, excused. Open a week to confirm, record a cash payment or excuse it (for example while the keke was being repaired) |
| Spending | Expenses by category (repairs, tyres, oil, papers, union levies, insurance), approvals for what the manager reported |
| Profit | How much of the keke's cost has come back, the expected break-even date at the current pace, the plan if every week were paid, month-by-month table, yearly return |
| Settings | Business details, kekes (weekly amount, pay day, grace days, cost), managers and their invite links, CSV export |

How the numbers work:

- A week is **paid** when confirmed payments, plus approved repairs the manager
  paid from that week's money, reach the weekly amount.
- A week is **not paid** once its due day and grace days (1 by default) pass with
  nothing received. **Owed** is the total still missing from past weeks, not
  counting payments waiting for confirmation.
- **Kept** is money received minus money spent on the keke. **Payback** compares
  it with what the keke cost, and projects the break-even date from the average of
  the last 12 weeks.
- Raising the weekly amount only changes weeks from the next due date on.

The manager never sees what the keke cost, the owner's own expenses, or the
profit. That is enforced by the database, not just hidden in the app.

## Two ways to run it

**On one phone (no setup).** Without a database the app keeps everything on the
phone it runs on. Good for trying it, or for an owner tracking alone. There is
a sample business to explore, and a switch to see the manager's view.

**Online, owner and manager on their own phones.** Needs a free
[Supabase](https://supabase.com) project, which stores the data and handles
sign-in. Both phones see changes within a second or two.

### Going online (about 15 minutes)

1. Create a free project at supabase.com.
2. In the project, open **SQL Editor**, paste all of
   [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
3. Open **Authentication → Sign In / Providers** and turn on **Allow anonymous
   sign-ins** (this is how the manager joins from a link without a password).
   Leave **Email** on for the owner. Turning off **Confirm email** makes the
   owner's first sign-in quicker.
4. Open **Project Settings → API** and copy the **Project URL** and the
   **anon / publishable key**.
5. Put the app online with [Vercel](https://vercel.com) or
   [Netlify](https://netlify.com): import this repository, set the root
   directory to `keke-ledger`, and add two environment variables:

   ```
   VITE_SUPABASE_URL=<your project URL>
   VITE_SUPABASE_ANON_KEY=<your anon or publishable key>
   ```

   Both services detect the Vite build on their own.
6. Open the site on your phone, create your account, and fill in the three setup
   steps. In **Settings → People who remit**, open your manager and tap
   **Make an invite link**, then **Send on WhatsApp**. They open it once and
   they're in.

On either phone, use the browser's **Add to Home screen** so it opens like any
other app.

## Getting payments in automatically

The manager currently sends money to a personal OPay account. Personal OPay
accounts don't offer a way for other apps to read your transactions, so for now
the manager taps the button and the owner confirms against the OPay history.
The data model is ready for automatic confirmation (`source: 'auto'` and a
unique bank `reference` per payment, so one transfer can never be counted
twice). The options, from most practical:

1. **A dedicated account number for each keke** (Paystack Dedicated Virtual
   Accounts, Monnify reserved accounts and similar). The manager keeps sending
   from his OPay app, just to a different account number. The provider notifies
   the app the moment money lands and the week is marked paid with nobody
   tapping anything. Needs a registered (CAC) business and a small fee per
   transfer.
2. **An OPay business account** with OPay's merchant API, which notifies the
   app of payments made through it.
3. **Open banking** (for example Mono) to read the owner's account directly.
   Coverage of OPay should be confirmed with the provider first.

Each of these needs a small server function to receive the notification; a
Supabase Edge Function is the natural place for it.

## Ideas for later

- More than one keke per manager and fleet-wide reports (the data model already
  supports many kekes and many managers per business)
- Reminders on the due day by WhatsApp or SMS, and push notifications
- Pidgin, Hausa, Yoruba and Igbo versions of the manager's screen
- Driver records: licence expiry, union ticket renewals, service schedule
- A monthly PDF statement to share
- Several owners each with their own business (sign-up already works this way),
  with subscriptions if it becomes a product

## Development

Needs Node 20 or newer.

```sh
npm install
npm run dev            # http://localhost:5173, on-device mode unless .env.local has Supabase keys
npm test               # money and week calculations
npm run build          # installable app in dist/
npm run build:preview  # one self-contained HTML file with sample data, in dist-preview/
supabase/tests/run.sh  # checks the database access rules on a throwaway local Postgres
```

Copy `.env.example` to `.env.local` to point a local copy at Supabase.

```
src/domain/   weeks, balances, payback and sample data (plain TypeScript, tested)
src/data/     on-device storage, Supabase storage, offline queue
src/screens/  manager and owner screens
src/ui/       shared pieces: sheets, charts, amount input, photos
supabase/     database tables, access rules and their tests
```

Rename the app in `src/config.ts`, `index.html` and `vite.config.ts`.
