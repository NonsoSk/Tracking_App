# Launching Keke Ledger

The route: put the app online, test it with 5 businesses on their own phones, then publish
it on Google Play and the App Store. The pilot doesn't wait for the stores. While it runs,
the store accounts get approved, which is the slowest part.

| Stage | When | What happens |
|---|---|---|
| [1. Paperwork](#1-start-the-paperwork-today) | Start today | Company, D-U-N-S number, web address. Approvals take 1–4 weeks, so start them first |
| [2. Go online](#2-put-it-online) | Days 1–3 | The app is live at your own address; you and your manager use it for one weekend |
| [3. Pilot](#3-the-pilot-5-businesses-at-least-3-weekends) | Weeks 1–4 | 5 owners and their managers use it for real. You collect feedback and the fixes go out |
| [4. Store versions](#4-the-store-versions) | Weeks 3–6 | The Play Store and App Store apps go to the same testers first, then for review |
| [5. Launch](#5-launch-and-after) | About week 6 | Public on both stores |

Six weeks is a realistic total. Most of it is waiting for approvals, not work.

## What it costs

| Item | Cost | When |
|---|---|---|
| Google Play developer account | US$25, once | Stage 1 |
| Apple Developer Program | US$99 a year | Stage 1 |
| Web address (for example `kekeledger.com.ng`) | A small yearly fee | Stage 1 |
| Company registration with CAC | CAC's fees | Stage 1, if you don't have a company yet |
| Email sender (Brevo or Resend) | Free at your size | Stage 2 |
| Database (Supabase) | Free for the pilot, then US$25 a month | Pro plan from launch |
| Website hosting (Vercel) | Free for the pilot, then US$20 a month | Pro plan before you charge anyone |
| Building the iPhone app in the cloud | Free at your size | Stage 4 |

You don't need a Mac. The iPhone app is built on a rented Mac in the cloud.

---

## 1. Start the paperwork today

### a. Decide whose name goes on the store

The store page shows a seller name under the app. For a professional app it should be a
company, not your personal name.

- **Company (recommended).** Register a private limited company (LTD) with the CAC if you
  don't have one. Apple doesn't accept a business name or sole proprietorship as an
  organisation; it must be a legal entity. Google also lets organisation accounts skip its
  12-tester rule (below).
- **Personal name.** Quicker, but:
  - the store shows your own name;
  - Google makes new personal accounts run a closed test with **at least 12 testers for 14
    days in a row** before the app can go public. Your 5 owners, 5 managers, you and your
    manager make exactly 12, but only if every one of them uses an Android phone and none
    drops out.

  An account can be converted to a company later, but it's a support request, so it's
  easier to start as a company.

### b. Get a D-U-N-S number (free)

Both stores use it to check that your company is real.

1. Search for "Apple D-U-N-S lookup" and open Apple's tool. Enter your company exactly as it
   appears on your CAC certificate.
2. If it isn't listed, submit the request there. It's free.
3. Allow about a week, sometimes longer.

The name and address must match your CAC documents letter for letter.

### c. Buy your web address and make a support email

- Buy a domain, for example `kekeledger.com.ng` or `kekeledger.ng`, from any `.ng`
  registrar.
- Do this **before the pilot**. The installed app, the invite links and the store apps are
  all tied to this address. Changing it later means everyone reinstalls and signs in again.
- Make an email on it, for example `support@kekeledger.com.ng` (Zoho Mail has a free plan).
  Both stores ask for one, and it looks professional.

### d. Open the two developer accounts (once you have the D-U-N-S number)

**Google Play Console.** Go to play.google.com/console and choose **Organization**.

- You'll need: the D-U-N-S number, your company's website (your new address), a phone
  number, your ID, and an Android phone to verify with.
- Pay US$25.
- Verification takes a few days.

**Apple Developer Program.** Use the Apple Developer app on an iPhone or
developer.apple.com/programs/enroll, and enroll as an **organisation**.

- You'll need:
  - an Apple Account with two-factor authentication;
  - the D-U-N-S number;
  - your company website;
  - the authority to sign for the company.
- Pay US$99. Apple may phone you to confirm.

### e. Housekeeping

- **Make this GitHub repository private.** In GitHub: Settings → General → Danger Zone →
  Change visibility. It's public today, so anyone could copy the app.
- **Fill in the legal pages.** Replace every `[...]` in
  [`public/privacy.html`](../public/privacy.html) and [`public/terms.html`](../public/terms.html)
  with your company name, address and support email. Both stores link to them.
- **Check the name is free.** Search both stores for "Keke Ledger". If it's taken, rename now
  (see [STORE_LISTING.md](STORE_LISTING.md)). App Store names must be unique.

---

## 2. Put it online

You need a laptop (or phone) with Chrome, this GitHub repository, and your domain's login.

### a. The database (Supabase)

1. Go to **supabase.com**, sign up, and create a **New project**.
   - Pick a strong database password and save it.
   - Pick a European region (London or Frankfurt), the closest to Nigeria.
2. When it's ready, open **SQL Editor → New query**. Paste everything in
   [`supabase/schema.sql`](../supabase/schema.sql) and press **Run**. You should see "Success".
3. Open **Authentication → Multi-Factor** and check that **TOTP (App Authenticator)** is on,
   so owners can turn on two-step sign-in.
4. Open **Authentication → Sign In / Providers**:
   - turn on **Allow anonymous sign-ins**. This is how managers join from a WhatsApp link,
     without a password;
   - keep **Email** on, and keep **Confirm email** on.
5. Open **Project Settings → API Keys** and copy the **Project URL** and the **anon /
   publishable key**. Neither is a secret.

If you run `schema.sql` again after an update, it only adds what's new.

### b. Your own email sender (needed before anyone else signs up)

Supabase's built-in email only sends to members of your Supabase team. Your pilot owners
would never get their "confirm your email" or "reset password" messages. So:

1. Sign up at **Brevo** or **Resend** (both have free plans) and add your domain.
2. They show a few DNS records. Add those at your domain registrar so emails come from your
   address and don't land in spam.
3. In Supabase, open **Authentication → Emails → SMTP Settings** and turn on custom SMTP:
   - paste the host, port, username and password the provider gives you;
   - sender email: `no-reply@your-domain`;
   - sender name: `Keke Ledger`.
4. Under **Authentication → Rate Limits**, raise the email limit to about 100 an hour.

### c. The website (Vercel)

1. The app is on the branch `ccr-301cb22a-93xm46`. On GitHub, open a pull request into
   `main` and merge it.
2. Go to **vercel.com**, sign up with GitHub, click **Add New → Project** and import this
   repository.
3. Set **Root Directory** to `keke-ledger`. Vercel detects the rest.
4. Under **Environment Variables** add:
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_ANON_KEY` = the anon / publishable key
5. Press **Deploy**.
6. In **Settings → Domains**, add your domain and follow Vercel's DNS instructions. Use
   `app.your-domain` if you want the plain domain for a marketing page later.
7. Back in Supabase, open **Authentication → URL Configuration**:
   - set **Site URL** to your address, for example `https://app.kekeledger.com.ng`;
   - add the same address under **Redirect URLs**.

   This makes sign-up and password-reset emails open your app.

Vercel's free plan is for non-commercial use. It's fine while you test for free. Move to
Pro before you charge anyone.

### d. Your phone, then your manager's

1. On your phone, open the address in **Chrome**. Tap **I own the keke** and create your
   account.
2. Fill in the three setup steps: your WhatsApp number, the keke, your manager.
3. If the keke has been running a while, set **First payment** to the first weekend he paid.
   The next screen lists every week since then, all marked **Paid**.
   - Change the few that weren't.
   - Add one total for past repairs if you like, and save.
   - Past weeks need no receipts.
4. In Chrome's menu (⋮), tap **Install app** or **Add to Home screen**.
   - On an iPhone, use Safari: tap Share, then **Add to Home Screen**.
5. **Settings → People who remit → (his name) → Make an invite link → Send on WhatsApp.**
   He opens it, taps **Join**, then installs the app the same way.

### e. Run one full weekend yourselves

Before you invite anyone, let one real remittance go through, end to end:

- [ ] He records the payment, adds the receipt and taps **Send on WhatsApp**.
- [ ] You receive the photo and the message **together** in WhatsApp.
- [ ] You confirm it, from the app or by sharing the OPay alert into it.
- [ ] Your PIN and fingerprint lock work.
- [ ] Forgot password sends you an email.
- [ ] Two-step sign-in turns on.

If any box fails, tell me exactly what happened, with a screenshot, and I'll fix it before
the pilot.

---

## 3. The pilot: 5 businesses, at least 3 weekends

Remittance happens once a week, so a few days only shows one payment. Three weekends show
the full pattern:

- a normal week;
- a late or part payment;
- an expense;
- you confirming from an alert.

### Choose the five

Aim for a mix:

- at least one owner on an **iPhone** and one manager on a **cheap Android** phone;
- at least one business that has been running for months, to test filling in past weeks;
- one owner with **two kekes or two managers**, if you can;
- owners who will actually tell you what's wrong, not just that it's nice.

### Before you invite them

- [ ] Section 2 is done and your own weekend went through.
- [ ] Legal pages filled in.
- [ ] A WhatsApp group made: **Keke Ledger pilot**, with you and the five owners.
- [ ] Each owner knows it's a trial: keep their usual records too, just in case.

### The welcome message (copy, edit, send)

```
Hello [name], thanks for testing Keke Ledger with me.

It keeps the weekly remittance for your keke: your manager records each payment with the
receipt, it comes to you on WhatsApp, and you confirm it. It also tracks repairs and tells
you when the keke has paid for itself.

1. Open https://app.kekeledger.com.ng in Chrome (Safari on iPhone)
2. Tap "I own the keke", create your account and fill in the 3 steps
3. If the keke has been running, put the first weekend he paid. You'll see all the weeks
   since then, marked paid. Change only the ones that weren't
4. Chrome menu (⋮) → "Install app" (iPhone: Share → "Add to Home Screen")
5. Settings → People who remit → your manager → Make an invite link → Send on WhatsApp

From then on, your manager taps the yellow button after he sends the money each week.

It's a trial for 3 weekends, so please keep your usual records too. If anything is
confusing or looks wrong, screenshot it and send it in the group. That's the most useful
thing you can do.
```

### Every Monday, check in (10 minutes per owner)

Ask each owner:

1. Did your manager record this weekend's payment without calling you for help?
2. Did the receipt photo and message arrive together on WhatsApp?
3. Did you confirm it? Did the alert check find the right payment?
4. Is any figure wrong: amount owed, spending, profit, the payback date?
5. Did anything confuse you or take more than a few taps?

Write the answers down. Forward screenshots and problems to me as they come in. Fixes go out
through the website, and everyone's app updates by itself the next time they open it.

### What to watch for

| Watch | Why it matters |
|---|---|
| Managers asking the owner for help after week 1 | The manager screen must work with no training |
| Photo missing from the WhatsApp message on any phone | Compulsory receipts only work if the photo arrives |
| Owners not confirming payments | The record is only trusted once confirmed |
| Owners stuck at sign-in or two-step sign-in | The most common reason people give up |
| Wrong week or wrong amount suggested | The one-tap entry must guess right almost every time |
| Phones with little storage or a bad signal | Most managers' phones |

### The pilot is done when

- [ ] Every manager records each weekend alone after the first week.
- [ ] The photo and message arrive together on every phone type tried, both Android and
      iPhone.
- [ ] No owner has found a wrong figure in the last weekend.
- [ ] Nobody lost records or got locked out without a way back in.
- [ ] At least 3 of the 5 owners say they'd keep using it, and you know what they'd pay.

---

## 4. The store versions

### What gets built

- **Android (Google Play).** Your website inside an Android shell (Google calls it a
  *Trusted Web Activity*).
  - It runs on the phone's Chrome, so photo sharing to WhatsApp works exactly as in the pilot.
  - When the website updates, the Play Store app updates too.
- **iPhone (App Store).** A native iPhone app built from the same code.
  - It adds the iPhone's own share sheet for the receipt photo, the camera, and Face ID.
  - Apple rejects apps that are only a website, which is why the iPhone version needs this
    work.
  - Updates to the iPhone app go through Apple's review. That usually takes about a day.

I build both. You don't need a Mac or any coding: the iPhone app is built and sent to
Apple from GitHub. You give it access with a key from your Apple account (step 4 under
"Apple App Store" below).

The pilot testers' records carry over. They sign in to the store app with the same email
and everything is there. Managers get a fresh invite link from their owner.

### Google Play

1. **Make the Android package** (no coding). After the pilot, this uses your final address:
   1. Go to **pwabuilder.com**, enter your web address and press **Start**. It finds the
      icon, name and screenshots on its own.
   2. Choose **Package for stores → Android → Google Play**.
   3. Set **Package ID** to `ng.kekeledger.app`. This is permanent.
   4. Under signing key, choose **Create new**, then **Download**.
   5. The zip has the app bundle (`.aab`), a **signing key** and its passwords. **Back these
      up in two places.** Every future update needs them.
2. **Link the app to the website.**
   1. The zip also has `assetlinks.json`. After your first upload to Play Console, open
      **Test and release → App integrity → App signing** and copy the **SHA-256**
      fingerprint shown.
   2. Send me the file and the fingerprint. I'll add them to the website at
      `/.well-known/assetlinks.json`.

   If this step goes wrong, the app still works but shows an address bar at the top.
3. **Fill in Play Console.** Everything to paste is in [STORE_LISTING.md](STORE_LISTING.md):
   - store listing, icon, feature graphic and screenshots;
   - privacy policy URL;
   - Data safety;
   - content rating;
   - target audience 18+;
   - no ads;
   - **App access**: a test owner account for Google's reviewer.
4. **Internal testing first.**
   1. Upload the `.aab` to **Internal testing** and add the Gmail addresses of your pilot
      testers who use Android.
   2. They get a link, install from the Play Store and sign in.
   3. Check one more weekend on the store version.
5. **Production.** Go to **Production → Create release**, upload the same `.aab` and send it
   for review. First reviews usually take a few days.

### Apple App Store

1. **In App Store Connect**:
   - open **Apps → + → New App**;
   - name **Keke Ledger**;
   - bundle ID `ng.kekeledger.app`;
   - primary language English.

   Do this early: it holds the name for you.
2. **Fill in the listing and App Privacy** from the Apple section of
   [STORE_LISTING.md](STORE_LISTING.md): subtitle, keywords, description, support URL,
   privacy policy URL, age rating and the privacy answers.
3. **Make a reviewer account.**
   - Create a test owner account with a pretend keke and a few weeks of records.
   - Leave two-step sign-in **off** on it.
   - Put the email and password in **App Review Information**.
4. **Give the cloud build access.** In **Users and Access → Integrations → App Store Connect
   API → Team Keys**, create a key with the **App Manager** role. Download the `.p8` file
   (you can only download it once) and note the **Key ID** and **Issuer ID**.

   Don't paste the key into chat. I'll tell you where to add the three values in GitHub
   (Settings → Secrets) so the build can sign the app and send it to Apple.
5. **TestFlight.**
   - Each build appears in TestFlight. Add your iPhone pilot testers by email.
   - The first build for outside testers gets a quick Apple check, usually within a day.
   - Testers install Apple's **TestFlight** app, then Keke Ledger from it.
6. **Submit for review.** Choose the build, answer the export question ("uses only standard
   encryption": yes, exempt), and submit. Reviews usually finish within a day or two.

### What the stores most often reject, and where we stand

| Reason | Keke Ledger |
|---|---|
| "Just a website" (Apple 4.2) | iPhone version uses the native share sheet, camera and Face ID, and works offline |
| Reviewer couldn't sign in | Reviewer account with two-step sign-in off, filled with sample records |
| No way to delete an account | Settings → Account → Delete my account |
| Missing privacy policy | `/privacy.html`, once the `[...]` are filled in |
| Selling inside the app without the store's payment system | Nothing is sold in the app at launch |

---

## 5. Launch and after

### Before you press publish

| Do this | Why |
|---|---|
| Move Supabase to **Pro** (US$25 a month) | Daily backups, and free projects pause after a week without use |
| Move Vercel to **Pro** (US$20 a month) | The free plan is for non-commercial use |
| Turn on **CAPTCHA** in Supabase (Authentication → Attack protection) | Stops bots creating accounts. The app needs a small change to show it; ask for it then |
| A support WhatsApp number on the store pages | Owners will need help setting up |
| Check Nigeria's data protection rules | The Nigeria Data Protection Act applies to apps holding people's names and numbers. Ask a lawyer or the NDPC whether you must register once you pass a few hundred users |

### Updates after launch

- **Website and Android.** I change the code, it goes live on the website, and the Play
  Store app picks it up the next time it opens. No store review.
- **iPhone.** The same change is sent to Apple as a new version. Users get it after Apple's
  review.
- **Android shell changes.** You only upload a new `.aab` to change the app's name, icon or
  Android settings.

### Charging for it

Decide after the pilot, once you know what owners would pay. A simple model: free for one
keke, then a monthly fee per extra keke.

The stores have rules here. Subscriptions bought **inside** the apps must use Apple's and
Google's own payment systems, and they keep 15% for small developers. Payments taken on your
website (for example with Paystack) can't be advertised or linked from inside the store
apps. When you've chosen a price, I'll set up the route both stores accept.

### Where to find customers

- Keke parks and unions, and transport cooperatives.
- Owners who already hire out kekes, okadas or minibuses on weekly remittance. The app works
  for any vehicle paid for weekly.
- Your 5 pilot owners. Ask each one to introduce two others.
