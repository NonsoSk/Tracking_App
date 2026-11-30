# How Keke Ledger protects the books

No app can promise it can never be hacked. What Keke Ledger does is make the
likely problems hard: a manager inflating what he paid, records quietly
changed or deleted, a stranger reading your business, or a lost phone.

## Built in

**People only see what they should.** Every table in the database has
row-level security rules. The database itself checks each request, so even
someone who skips the app and calls the database directly gets nothing they
shouldn't.

- Owners see and change everything in their own business, and nothing in anyone else's.
- Managers see only the kekes assigned to them, their own payments and the expenses they reported. They never see what a keke cost, the owner's other spending, or profit.
- Strangers see nothing.

**Managers can't mark their own money as received.** A manager's payment is
always saved as "waiting". Only the owner can confirm it. The database refuses
anything else, including attempts to relabel a payment as the owner's.

**Receipts are required.** Every payment a manager records must carry a
receipt photo stored under that business. The database refuses a manager's
payment without one, and also refuses repair claims without a photo. The app
then makes the manager send the photo and message to the owner on WhatsApp
before the payment counts as finished, and the owner sees which ones were sent.
(The app can tell that WhatsApp was opened with the photo; it can't see inside
WhatsApp to prove the message was finally sent.)

**A history nobody can edit.** Every time a payment, expense, excused week,
keke or person is added, changed or deleted, the database writes who did it,
when, and what it looked like before and after. Nobody, the owner included,
can edit or delete these entries through the app or the API. Owners read it in
**Settings → History of changes**.

**Invite links are single-use.** A manager's link is a long random code that
works once and expires after 14 days. Opening it on the owner's own phone is
refused, so an owner can't lock themselves out by accident.

**Lost phones.** The owner can sign a manager's phone out in one tap
(Settings → People who remit). Owners use an email and password (at least 8
characters) with a reset link sent to their email.

**Receipt photos are private.** They're stored in a private bucket, limited to
images under 5 MB, readable only by people in that business, and shown through
links that expire after an hour.

**Safe in transit and on the server.** All traffic is HTTPS. The hosting
settings (`vercel.json`, `public/_headers`) add a strict Content Security
Policy and other headers that block common browser attacks, such as loading
the app inside another site or running scripts from elsewhere.

**Duplicates are blocked.** A bank or wallet reference can only be recorded
once per business, ready for automatic payment confirmation later.

These rules are tested: `supabase/tests/run.sh` tries each forbidden action
as a manager and as a stranger, and fails if any gets through.

## Worth switching on as you grow

| Setting | Where | Why |
|---|---|---|
| Pro plan with daily backups | Supabase → Billing | Recover from mistakes or outages |
| CAPTCHA on sign-up | Supabase → Authentication → Attack protection (the app needs a small change) | Stops automated sign-ups |
| Leaked-password protection | Supabase → Authentication → Passwords | Blocks passwords known from other breaches |
| Two-step sign-in for owners | Supabase supports it; the app needs a screen for it | A stolen password alone isn't enough |
| Your own email sender | Supabase → Authentication → SMTP | Reliable sign-up and reset emails |
| Download a copy monthly | App → Settings → Records | Your own backup |

Keep the Supabase dashboard password, the Play Store signing key and the
Vercel account protected with two-step sign-in. Those accounts matter more
than the app itself.
