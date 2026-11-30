# How Keke Ledger protects the books

No app can promise it can never be hacked. What Keke Ledger does is make the
likely problems hard: a manager inflating what he paid or reusing an old
receipt, records quietly changed or deleted, a stranger reading your business,
a lost or borrowed phone, or a stolen password.

## On the phone

**App PIN.** A 6-digit PIN locks the app when it opens and after it has been in
the background (30 seconds, 1 minute or 5 minutes; you choose). Easy PINs such
as 111111 or 123456 are refused. The PIN itself is never stored. Only a slow,
salted fingerprint of it is kept (PBKDF2-SHA-256 with 210,000 rounds), so
reading the phone's storage doesn't reveal it.

**Fingerprint or face unlock.** It can replace typing the PIN, using the
phone's own secure unlock.

**Wrong guesses.** After 5 wrong PINs the app makes you wait a minute. After
10, it signs out (online version) or erases its records from that phone
(on-device version).

**PIN for sensitive actions.** Deleting a payment or expense, changing a keke's
weekly amount, cost or dates, removing a keke, signing out a manager's phone,
turning off the app lock or two-step sign-in, and deleting the account all ask
for the PIN again.

**Hide amounts.** The eye button on the home screen hides figures when someone
is looking over your shoulder.

## Accounts

**Two-step sign-in for owners.** Turn it on in Settings → Security. Signing in
then needs the password *and* a 6-digit code from an authenticator app
(Google Authenticator, Microsoft Authenticator and similar). This is enforced
by the database itself: with a password alone, every table returns nothing and
the owner-only actions refuse to run.

**Managers join with a single-use link.** The link is a long random code that
works once and expires after 14 days. The owner can sign a manager's phone out
in one tap (Settings → People who remit).

**Password reset** goes by email, and **account deletion** removes the business,
its records and its receipt photos.

## The records

**Who sees what.** Every table has row-level security rules, checked by the
database on every request:
- Owners see and change everything in their own business, and nothing in anyone else's.
- Managers see only the kekes assigned to them, their own payments and the expenses they reported. They never see what a keke cost, the owner's other spending, or profit.
- Strangers see nothing.

**Managers can't confirm their own money.** A manager's payment is always saved
as "waiting". Only the owner can confirm it, and the database refuses any
attempt to relabel a payment as the owner's.

**Receipts are required and can't be reused.** Every payment a manager records,
and every expense he reports, must carry a photo stored under that business.
Each photo's fingerprint (SHA-256) is saved, and the database refuses the same
photo for a second payment. The manager must then share the receipt to the
owner on WhatsApp before the payment counts as finished, and the owner sees
which payments were shared.

**Bank alerts can't be reused either.** When the owner confirms from a credit
alert, its reference is stored, and the database refuses the same reference twice.

**A history nobody can edit.** Every time a payment, expense, excused week,
keke or person is added, changed or deleted, the database records who did it,
when, and what it looked like before and after. Nobody can edit or delete these
entries through the app or the API, the owner included.

**Receipt photos are private.** They're kept in a private store, limited to
images under 5 MB, readable only by people in that business, and shown through
links that expire. A link sent with a WhatsApp message lasts 30 days.

**Safe in transit.** All traffic is HTTPS. The hosting settings (`vercel.json`,
`public/_headers`) add a strict Content Security Policy and other headers that
block common browser attacks.

These rules are tested: `supabase/tests/run.sh` tries each forbidden action as a
manager, a stranger and an owner without the two-step code, and fails if any
gets through. `npm test` covers the PIN rules and the alert matching.

## Limits to be honest about

- **A receipt photo is not proof of payment.** Fake receipts and fake SMS alerts
  are common. That's why the owner still confirms each payment, and why an
  automatic feed from a licensed payment company is the strongest next step
  (see [BANK_CONNECTION.md](BANK_CONNECTION.md)).
- **The app can tell that WhatsApp opened with the photo, but not that the
  message was finally sent.**
- **The app lock protects against someone picking up the phone.** It doesn't
  protect against a phone that is already compromised.

## Worth doing as you grow

| Setting | Where | Why |
|---|---|---|
| Make the GitHub repository private | GitHub → Settings → General → Danger zone | It's public now: anyone can copy the code and read `config.json` |
| Pro plan with daily backups | Supabase → Billing | Recover from mistakes or outages |
| CAPTCHA on sign-up | Supabase → Authentication → Attack protection (the app needs a small change) | Stops automated sign-ups |
| Leaked-password protection | Supabase → Authentication → Passwords | Blocks passwords known from other breaches |
| Your own email sender | Supabase → Authentication → SMTP | Reliable sign-up and reset emails |
| Download a copy monthly | App → Settings → Records | Your own backup |
| Two-step sign-in on Supabase, Vercel, GitHub and Google Play | Each service's account settings | Those accounts control everything |
