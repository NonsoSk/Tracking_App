# Launching Keke Ledger

Three parts, in the order to do them:

1. [Start using it this week](#1-start-using-it-this-week): online, you and your manager on your own phones (about 30 minutes, free).
2. [Put it on the Google Play Store](#2-put-it-on-the-google-play-store) (a few hours of work, then Google's review; budget 2–4 weeks).
3. [Open it to other keke owners](#3-open-it-to-other-owners).

---

## 1. Start using it this week

You need: a laptop or phone with Chrome, this GitHub repository, and an email address.

### a. The database (Supabase)

1. Go to **supabase.com**, sign up, and create a **New project**. Pick a strong database password (save it somewhere) and the region closest to Nigeria.
2. When it's ready, open **SQL Editor → New query**. Paste everything in [`supabase/schema.sql`](../supabase/schema.sql) and press **Run**. You should see "Success".
3. Open **Authentication → Multi-Factor** and check that **TOTP (App Authenticator)** is enabled, so owners can turn on two-step sign-in.
4. Open **Authentication → Sign In / Providers**:
   - turn on **Allow anonymous sign-ins** (this is how your manager joins from a WhatsApp link, without a password);
   - keep **Email** on. To get going faster, you can turn off **Confirm email**.
5. Open **Project Settings → API Keys** (or **Data API**) and copy two things: the **Project URL** and the **anon / publishable key**. Neither is a secret, so it's fine for them to be in the app.

If you set up the database before, run `schema.sql` again after updating the app: it only adds what's new.

### b. The website (Vercel)

1. The app is on the branch `ccr-301cb22a-93xm46`. Merge it into `main` on GitHub (open a pull request and merge it).
2. Go to **vercel.com**, sign up with GitHub, click **Add New → Project** and import this repository.
3. Set **Root Directory** to `keke-ledger`. Vercel detects the rest.
4. Under **Environment Variables** add:
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_ANON_KEY` = the anon / publishable key
5. Press **Deploy**. You get an address like `https://keke-ledger.vercel.app`.
6. Back in Supabase, open **Authentication → URL Configuration** and set **Site URL** to that address. Add the same address under **Redirect URLs**. This makes sign-up and password-reset emails open your app.

### c. Your phone

1. Open the address in **Chrome**, tap **I own the keke** and create your account.
2. Fill in the three setup steps (your WhatsApp number, the keke, your manager).
3. If the keke has been running for a while, set **First payment** to the first weekend he paid. The next screen lists every week since then, all marked **Paid**. Change the few that weren't, add one total for past repairs if you like, and save. No receipts needed for past weeks.
4. In Chrome's menu (⋮) tap **Install app** or **Add to Home screen**. It now opens like any other app.

### Test the receipt on WhatsApp first

The preview link inside Claude can't hand photos to WhatsApp; the installed app
can. Before involving your manager, record a test payment as the manager on your
own phone (in the on-device version, use the switch at the top) and share it to
yourself on WhatsApp. The receipt should arrive as a photo, with the message as
its caption.

### d. Your manager's phone

1. In the app: **Settings → People who remit → (his name) → Make an invite link → Send on WhatsApp**.
2. He opens the link in Chrome on his phone, taps **Join**, then **Install app** from Chrome's menu.
3. From then on, every weekend: he sends the money in OPay → opens Keke Ledger → taps the yellow button → adds the receipt → taps **Send on WhatsApp** and picks your chat. You get the photo and message on WhatsApp, and the payment waits in the app for you to confirm.

If he changes or loses his phone: **Settings → People who remit → (his name) → Sign out his phone**, then make a new link.

---

## 2. Put it on the Google Play Store

The Play Store version is the same app inside an Android shell (Google calls this a *Trusted Web Activity*). You don't maintain two apps: when you update the website, the Play Store app updates too.

### Before you start

- **Get your own web address** (for example `kekeledger.com.ng` or `kekeledger.app`) and connect it in Vercel under **Settings → Domains**. The Play Store app is tied to this address for good, so don't use the free `vercel.app` one. Update Supabase's **Site URL** and **Redirect URLs** to the new address.
- **Fill in the legal pages.** Replace every `[...]` in [`public/privacy.html`](../public/privacy.html) and [`public/terms.html`](../public/terms.html) with your business name, address and support email.
- **Decide what kind of developer account to open** (Google charges a one-time US$25):
  - **Organization**: the right choice for a business you plan to sell. Needs your CAC registration and a free D-U-N-S number from Dun & Bradstreet (allow 1–2 weeks to get one).
  - **Personal**: quicker to open, but Google makes new personal accounts run a closed test with at least 12 testers for 14 days before the app can go public.

### Make the Android package (no coding)

1. Go to **pwabuilder.com**, enter your web address and press **Start**. It should find the app's icon, name and screenshots on its own.
2. Choose **Package for stores → Android → Google Play**.
3. Set **Package ID** to something like `ng.kekeledger.app`. This is permanent.
4. Under signing key choose **Create new**, then **Download**.
5. The zip contains the app bundle (`.aab`), a **signing key** and its passwords. **Keep the signing key and passwords safe**, backed up in two places. They're needed for every future update.

### Prove the app and the website belong together

1. The zip also contains `assetlinks.json`. After the first upload to Play Console (below), open **Test and release → App integrity → App signing** and copy the **SHA-256** fingerprint Google shows. Add it to `assetlinks.json` next to the one already there.
2. Save the file as `keke-ledger/public/.well-known/assetlinks.json`, commit and push.
3. Check that `https://your-address/.well-known/assetlinks.json` opens in a browser.

If this step is wrong, the app still works but shows a browser address bar at the top. That's the sign to recheck the fingerprints.

### Fill in Play Console

Everything to paste is in [`STORE_LISTING.md`](STORE_LISTING.md):

1. **Create app** → name, default language English, App, Free.
2. **Store listing**: short and full description, the icon (`public/icon-512.png`), the feature graphic (`store/feature-graphic.png`) and the phone screenshots (`public/screenshots/`).
3. **App content**: privacy policy URL (`https://your-address/privacy.html`), **Data safety** (answers in STORE_LISTING.md), content rating questionnaire, target audience 18+, no ads, **App access**: give Google a test owner email and password with sample records in it, so the reviewer can get past sign-in.
4. **Testing**: upload the `.aab` to **Internal testing** first and install it on your own phone. Personal accounts then run the 12-tester closed test for 14 days.
5. **Production → Create release** → upload the `.aab` → send for review. First reviews usually take a few days.

After that, ordinary changes go live by updating the website. You only upload a new `.aab` to change the app's name, icon or Android settings.

---

## 3. Open it to other owners

The app is already built for many businesses. Anyone can create an account and gets their own private business, kekes and managers. Nobody can see anyone else's records; the database enforces that. Before you invite the public:

| Do this | Why |
|---|---|
| Make this GitHub repository **private** (or move the app into its own private repository) | It's public today, so anyone can copy your code |
| Move Supabase to the **Pro plan** (about US$25 a month) | Daily backups, and free projects pause after a week without use |
| Set up your own email sender (Supabase → Authentication → **SMTP**; for example Resend or Zoho) | Supabase's built-in email only sends a few messages an hour |
| Turn on **CAPTCHA** in Supabase (Authentication → Attack protection) | Stops bots creating accounts. The app needs a small change to show it; ask for this when you're ready |
| Fill in the `[...]` in the privacy policy and terms | Legal requirement, and Google checks |
| A support WhatsApp number and email | Owners will need help setting up |

**Charging for it.** A simple model: free for one keke, then a monthly fee per extra keke, collected with Paystack subscriptions. Adding plans, a Paystack payment page and automatic limits is the next build step when you're ready.

**Where to find customers.** Keke parks and unions, transport cooperatives, and owners who already hire out kekes, okadas or minibuses on weekly remittance. The same app works for any vehicle paid for weekly.
