# Confirming payments automatically

The goal: when the manager's money lands, the app sees it, checks who sent it
and what the description says, and marks the week as paid without the owner
opening a bank app.

## The short answer

- **Reading your bank or OPay app directly isn't possible** for an outside app,
  and logging in on your behalf with your banking password (sometimes called
  screen scraping) breaks your bank's terms and puts your money at risk.
  Keke Ledger will never ask for a banking password.
- **There are lawful ways to get there.** In order of how well they work:
  1. a dedicated account number for each keke, from a licensed payment company;
  2. open banking, once your bank or wallet is covered;
  3. reading SMS credit alerts in a native Android app (allowed only with
     Google's approval, and SMS can be faked);
  4. reading OPay's app notifications (fragile; not recommended).
- **Already in the app today:** *Check alert*. Share or paste any credit alert
  (SMS, email or OPay notification) and the app reads the amount, sender,
  description, reference and date, finds the remittance it belongs to and
  confirms it in one tap. The same alert can't be used twice.

## Why "just read the SMS" isn't enough on its own

Fake credit alerts are a common fraud in Nigeria. Apps that generate
convincing fake bank SMS and fake transfer receipts circulate widely, and banks
now tell customers not to rely on SMS or email notifications alone. So an SMS,
an email or a receipt photo can never by itself prove that money arrived. Only
the bank's own records can. That's why options 1 and 2 are better: the
confirmation comes from the money's side, not from a message.

## Option 1: a dedicated account number per keke (recommended)

**How it works.** A CBN-licensed payment company (for example Paystack,
Monnify or Flutterwave) gives each keke its own permanent bank account number.
The manager keeps using OPay, but sends to that number. Within seconds the
company sends Keke Ledger a signed message with the amount, the sender's name,
the description and a reference. The app checks the signature, asks the company
to confirm the transaction, and marks the week as paid. No name guessing is
needed, because the account number tells it which keke the money is for.

**Why it's best:** instant, can't be faked, works for transfers from any bank,
and fully within the rules because the licensed company holds and settles the
money.

**What it needs:**
- a CAC-registered business and an account with the provider (they will check
  your identity before going live);
- a small fee per transfer (Paystack's help centre has listed 1% capped at ₦300;
  check current prices);
- a small server function to receive the provider's messages (a Supabase Edge
  Function). It can be built and tested as soon as there are provider test keys.

**Money flow:** the provider pays the money into your bank account, usually by
the next working day. Check whether they can pay out to an OPay account if
you want it there.

**When other owners use the app:** each owner's money must go straight to their
own bank account (Paystack calls these subaccounts or split settlement), so your
company never holds other people's money. Holding customers' money would need a
payments licence. Agree this setup with the provider before launch.

## Option 2: open banking (read your existing account)

**How it works.** You give the app permission, through a licensed aggregator,
to read your account. The app then sees new credits and matches them, without
the manager changing anything.

**Where it stands:** the CBN approved its open banking framework in 2025 and
is rolling it out in phases (reports point to mid-2026; I couldn't confirm it is
fully live). Apps that use bank data must register with the Open Banking
Registry or go through a registered aggregator, and follow its consent rules.
Aggregators such as Mono already connect some banks; a third-party list shows
OPay among them, but that isn't confirmed by Mono itself. Ownership of Mono was
also reported differently by different outlets in early 2026. Data may refresh
every few hours rather than instantly.

**Good for:** keeping things exactly as they are, with the manager paying into
OPay. Confirm OPay coverage, refresh speed and price with the provider first.

## Option 3: reading SMS alerts on the owner's phone

**How it works.** A native Android version of the app, with permission to read
SMS, sees each credit alert as it arrives and matches it.

**The rules:**
- Google Play treats SMS access as a restricted permission. "SMS-based money
  management" is a listed use, but Google approves it case by case after a
  declaration form, and can change its rules.
- It needs a native Android app, not the current web-based one. iPhones don't
  allow it at all.
- It only works if alerts come by SMS to that phone. OPay mostly uses app
  notifications, so check your alert settings.
- The Nigeria Data Protection Act 2023 requires clear consent and reading only
  what's needed.

**The catch:** SMS can be faked, so it can only ever *suggest* a match for the
owner to confirm.

## Option 4: reading OPay's app notifications

Also needs a native Android app, breaks whenever OPay changes its wording, and
can only suggest matches. Not a good foundation.

## What to do

| When | What | Result |
|---|---|---|
| Now | Use **Check alert**: on Android, open the alert (SMS, email or OPay notification), tap **Share**, choose Keke Ledger, then **Confirm** | Two taps. The app checks amount, sender, description and date, and refuses an alert that was already used |
| Now | Add the names he sometimes sends from (Settings → People who remit) | Transfers from a spouse's or friend's account still match |
| Next | Register the business (CAC), open a Paystack or Monnify account, then build Option 1 | Payments confirm themselves within seconds and can't be faked |
| For other owners | Option 1 with each owner's own payout account; Option 2 as a "connect your account" choice once OPay coverage is confirmed | Hands-off confirmation for every customer |

The matching logic behind Check alert (`src/domain/alerts.ts`) is the same
one an automatic feed from options 1–3 would use.
