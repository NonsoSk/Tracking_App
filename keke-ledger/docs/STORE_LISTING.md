# Play Store listing

Paste these into Play Console. Change "Keke Ledger" everywhere if you rename the app.

## App name (max 30 characters)

```
Keke Ledger: Remittance Book
```

## Short description (max 80 characters)

```
Weekly keke remittances, receipts, repairs and profit for owners and managers.
```

## Full description

```
Keke Ledger keeps the books for your keke business, so you always know who paid, what was spent and when your keke will have paid for itself.

FOR THE MANAGER: ONE TAP
After sending the weekly money, your manager opens the app and taps one button: "I have sent ₦60,000". The amount, date and week are filled in already. He adds the receipt (a screenshot or a photo), then shares it to you on WhatsApp, photo and message together. No forms, no typing.

FOR THE OWNER: EVERYTHING IN VIEW
• See each payment with its receipt, and confirm it once you see the money in OPay
• Every week marked paid, part paid, not paid or excused
• What is still owed, at a glance
• Repairs, tyres, oil, papers and union levies, with photos
• When the keke will have paid for itself, and your profit after that
• Month-by-month income, spending and money kept

ALREADY RUNNING? CATCH UP IN MINUTES
Fill in all your past weeks on one screen. Every week starts as "Paid"; change only the ones that weren't. No receipts needed for past weeks.

CONFIRM IN TWO TAPS
Share a credit alert from your SMS or OPay notification into the app. It reads the amount, sender and description, finds the matching remittance and confirms it. The same alert can't be used twice.

HARD TO CHEAT, EASY TO TRUST
• App PIN and fingerprint unlock, and two-step sign-in for owners
• Your manager can't confirm his own payments, reuse an old receipt, or see your profit
• Every change is written to a history that nobody can edit or delete
• A lost phone can be signed out in one tap
• Works on cheap Android phones and without internet; it sends when the signal comes back

GROWS WITH YOU
Add more kekes and more managers whenever you're ready. Works for okadas, minibuses and any vehicle paid for weekly.
```

## Category and tags

- Category: **Business**
- Tags: Business, Finance, Productivity

## Graphics

| Asset | File |
|---|---|
| App icon 512×512 | `public/icon-512.png` |
| Feature graphic 1024×500 | `store/feature-graphic.png` |
| Phone screenshots 1170×2340 | `public/screenshots/1-manager-pay.png` … `6-past-weeks.png` |

## Data safety answers

**Does your app collect or share any of the required user data types?** Yes.

**Is all of the user data collected by your app encrypted in transit?** Yes.

**Do you provide a way for users to request that their data is deleted?** Yes (in the app: Settings → Account → Delete my account; and by email).

| Data type | Collected | Shared | Optional? | Why |
|---|---|---|---|---|
| Personal info → Name | Yes | No | Required | App functionality, account management |
| Personal info → Email address | Yes (owners) | No | Required | Account management |
| Personal info → Phone number | Yes | No | Optional | App functionality (WhatsApp) |
| Financial info → Other financial info (payment and expense records) | Yes | No | Required | App functionality |
| Photos and videos → Photos (receipts) | Yes | No | Required for manager payments | App functionality |

Not collected: location, contacts, messages, app activity for ads, device IDs for tracking. The app shows no ads.

"Shared" means given to another company for its own use. Hosting providers working on your behalf don't count as sharing under Google's rules.

## App access (for Google's reviewer)

Choose **All or some functionality is restricted**, and give:

```
Owner test account
Email: [a test email you create]
Password: [its password]
Open the app, tap "I own the keke", then "I already have an account".
```

Before submitting, sign in with that account and add a few sample payments and expenses so the reviewer sees the app in use.

## Content rating

Answer the questionnaire as a business/utility app: no violence, no user-to-user chat in the app, no gambling. It normally rates **Everyone** / **3+**. Set the **target audience** to 18 and over.

---

# App Store (Apple)

Paste these into App Store Connect. Apple rejects listings that mention other platforms, so
the iPhone description differs from the Play one in two lines.

| Field | Text | Limit |
|---|---|---|
| Name | `Keke Ledger` | 30 |
| Subtitle | `Remittance book for keke` | 30 |
| Keywords | `tricycle,remittance,okada,minibus,transport,owner,manager,receipt,expenses,payback,profit,weekly` | 100 |
| Promotional text | `Your manager records each weekly remittance with its receipt in one tap. It reaches you on WhatsApp, you confirm it, and you see when your keke has paid for itself.` | 170 |
| Primary category | Business | |
| Secondary category | Finance | |
| Support URL | your web address, or a support page on it | |
| Privacy policy URL | `https://your-address/privacy.html` | |
| Copyright | `2026 [your company name]` | |

Words in the name are already searched, so the keywords leave out "keke" and "ledger".

## Description

Use the Play Store full description above, with these two changes:

- replace `• App PIN and fingerprint unlock, and two-step sign-in for owners` with
  `• App PIN and Face ID unlock, and two-step sign-in for owners`
- replace `• Works on cheap Android phones and without internet; it sends when the signal comes back` with
  `• Works without internet; it sends when the signal comes back`

## App Privacy

**Do you or your third-party partners collect data from this app?** Yes.

| Data type | Used for | Linked to the user | Used for tracking |
|---|---|---|---|
| Contact Info → Name | App Functionality | Yes | No |
| Contact Info → Email Address | App Functionality | Yes | No |
| Contact Info → Phone Number | App Functionality | Yes | No |
| Financial Info → Other Financial Info | App Functionality | Yes | No |
| User Content → Photos or Videos | App Functionality | Yes | No |
| Identifiers → User ID | App Functionality | Yes | No |

Not collected: location, contacts, browsing or search history, usage data, diagnostics,
purchases. The app has no ads, no analytics and no tracking.

## Age rating

Answer **None** or **No** to every question. The app has no user-to-user chat, no web
browsing and no gambling. It rates **4+**.

## App Review Information

- **Sign-in required:** yes. Give the test owner email and password. Leave two-step sign-in
  off on that account.
- **Notes:**

```
Keke Ledger is a record book for keke (tricycle) owners and the managers who pay them a
weekly remittance. It records payments and receipts; it does not move money.

Sign in with the account above as the owner. To see the manager's side: Settings → People
who remit → choose a manager → Make an invite link, and open that link on a second device.
The manager records a payment with a receipt photo and shares it through the share sheet.
```

## Screenshots

Apple needs iPhone screenshots at 1320×2868 (6.9-inch display). They're made when the iPhone
build is ready. The Play Store screenshots are a different shape and won't be accepted.

## Export compliance

The app uses only standard encryption (HTTPS), so it's exempt. The iPhone build declares
this, so App Store Connect won't ask each time.
