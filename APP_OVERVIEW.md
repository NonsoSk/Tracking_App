# Fintech ML Ledger: complete app overview

> **Read this first.** This file describes the whole app: its purpose, every screen and feature, how the code is organised, how data is stored, the design system, the content it ships with, the full change history and its current status. It was written to give another assistant or a developer everything needed to suggest or make changes. It reflects the code as of commit `bcbca5d` (29 Sep 2026), and the status notes are as of 6 Dec 2026.

---

## 1. What the app is

**Fintech ML Ledger** is a personal, single-user web app for one person's 12-month plan to:

1. Learn **Python and machine learning from scratch**, applied to **fintech** (credit risk, fraud, payments, markets), over **52 weeks** (22 Sep 2026 → 20 Sep 2027).
2. Build a network of **5+ mentors** (mid-career fintech data scientists in the US, Luxembourg, Denmark and other fintech hubs) through LinkedIn engagement and well-timed outreach.
3. Ship **2+ real-world portfolio projects** (a credit risk scoring system and a real-time fraud detection platform).
4. Secure a **research/graduate place with a fintech supervisor** (PhD, MSc or Master by Research) for **January or September 2027** in Luxembourg, Canada, Australia or the US, as part of a relocation plan.
5. Fit all of this **around university studies** (classes, assignments, exams).

**The user:** holds a **BA in Philosophy** and has strong **professional data-analysis experience**. They want to move into fintech data science and research.

**Where it lives**
- **Live version (private):** a Claude artifact at `https://claude.ai/artifact/KDBRANG1XTYPyA7eutEhVs`, which saves data privately to the user's Claude account.
- **Code:** GitHub `NonsoSk/Tracking_App`, branch **`claude/python-ml-mentor-plan-k0q2kw`**, not `main`. `main` holds a separate, unrelated project (an automated job-search tool).
- **Run locally:** download the branch and open `app/index.html` in any browser. There's no build step and no server; locally, data is saved in the browser's localStorage.

---

## 2. Tech stack and architecture

- **Plain HTML, CSS and vanilla JavaScript.** No framework, no build tools, no npm dependencies, no external libraries.
- **One page, many views.** `app.js` is a single IIFE that renders views as HTML strings into `<main id="view">` and handles all events through **event delegation** on `document`, using `data-*` attributes (e.g. `data-tab`, `data-act`, `data-check`, `data-sub`).
- **Data files** (`curriculum.js`, `practice.js`, `network.js`, `admissions.js`) set globals on `window` (`CURRICULUM`, `PRACTICE`, `NETWORK`, `ADMISSIONS`) and are loaded before `app.js`.
- **Fonts:** Nunito Sans from Google Fonts (the only external resource), with system-font fallbacks.
- **Artifact constraints** (when hosted as a Claude artifact):
  - `index.html` has **no `<!doctype>`, `<html>`, `<head>` or `<body>` tags**; the host wraps the page.
  - External scripts may come only from cdnjs or jsdelivr.
  - `alert`, `confirm`, `prompt` and `window.print` don't work, so confirmations are built into the page.
  - Downloads work only through the platform's `downloads` capability (allowed: html, md, json, txt, csv, pdf, docx…; **not .ics**).
  - `mailto:` links are unreliable, so email uses Gmail/Outlook compose URLs plus copy buttons.
- **Claude runtime capabilities** declared by the artifact: `db` (private per-user document store), `user` (viewer id), `downloads` (file saves) and `sample` (lets the page ask Claude to polish text, using the viewer's own Claude usage with consent).

### File map (branch `claude/python-ml-mentor-plan-k0q2kw`)

| File | Lines | What it contains |
|---|---|---|
| `app/index.html` | ~710 | Page shell: `<title>`, Google Fonts link, the **entire stylesheet** (design tokens, light/dark themes, every component), the shell markup (sidebar, nav, bottom nav, More sheet, overlay/drawer container, toast) and script tags |
| `app/app.js` | ~2150 | All logic: storage layer, date helpers, derived progress, every view, the theme switch, 3D SVG art, the calendar (.ics) builder, the Admissions module (supervisors, resume builder, emails, eligibility, Claude polishing), event handlers |
| `app/curriculum.js` | ~630 | 6 phases, 52 weeks (skills, resources, fintech problem with tasks and "builds on" weeks, weekly mentor task) and 3 portfolio projects with milestones |
| `app/practice.js` | ~1010 | For each of the 52 weeks: 6 practice drills, a 4-question quiz with answers, and a carry-over challenge combining the previous week's and this week's skills |
| `app/network.js` | ~110 | 18 target markets with time zones and fintech companies, mentor communities, 8 LinkedIn message templates, comment formula and examples, call questions, mentor-fit criteria |
| `app/admissions.js` | ~690 | 32 fintech supervisors/programmes imported from the user's spreadsheet `Fintech_Supervisors_Tracker_2027.xlsx`, plus key dates and outreach tips |
| `GUIDE.md` | ~260 | The written 12-month guide: phases, weekly rhythm, learning method, projects, mentorship playbook and admissions |
| `README.md` | ~30 | How to run the app and the file list |

---

## 3. Data storage and data model

### Where data is saved
- **Inside Claude (artifact):** the `db` capability, under the viewer's **private** path `data/users/<viewerId>/…`. Nobody else, not even the artifact's owner, can read another viewer's data.
  - Documents: `settings`, `progress`, `studies`, `admissions`.
  - Prospects: one document each under `crm/prospects/<id>`.
  - Writes are debounced (about 0.6–0.7 s) and queued one at a time per document.
- **Everywhere (cache and offline):** browser `localStorage` key **`fintech-ml-ledger-v1`** holds the whole state as JSON. Other keys: `fml-ui-tab` (last tab), `fml-theme` (light, dark or system).
- **On first load in Claude**, if the cloud has nothing yet, the local data is uploaded. After that the cloud copy wins.
- **Backup:** Settings → Your data → Export backup (.json) and Import backup.

### State shape (simplified)
```js
{
  settings: { name, startDate: "2026-09-22", oneLiner, project, projectLink, ask, win,
              linkedinTime: "08:30", linkedinMins: 15, weeklyGoalHours: 10,
              routine: [{ day: 0-6, start: "19:00", mins: 60, label }] },
  progress: { checks: { [key]: "YYYY-MM-DD" },   // every checkbox in the app
              hours: { [week]: number }, notes: { [week]: text },
              activity: { [date]: count },        // drives the streak
              exam: { [week]: true },             // exam-week light load
              projects: { p1: { repo, demo }, ... } },
  studies:  { semesterEnd, courses: [{id,name}],
              classes: [{id,course,day,start,end,place}],
              deadlines: [{id,title,course,type,due,done}] },
  prospects: { [id]: { name, role, company, domain, market, tier, linkedin, email, emailVerified,
                        identifiedOn, postTopic, notes, bell, fit: {...}, stage, history: [],
                        engagements: [{ d }], followUp } },
  admissions: {
    profile: { fullName, email, phone, location, citizenship, linkedin, github, website,
               targetDegree, intake, background, highestDegree, degreeField, headline, interests,
               education: [], research: [], experience: [], publications: [], referees: [],
               skillsProg, skillsMl, skillsFin, skillsTools, languages, tests, awards },
    recs: { [supervisorId]: { status, contacted, followUp, email, appId, notes, idea,
                               papers: [{ t, u, n }], checks: {}, history: [], drafts: {}, cvStatement } },
    custom: [ /* supervisors the user added */ ],
    sprint: { [taskKey]: date }
  }
}
```

### Checkbox key formats (in `progress.checks`)
| Key | Meaning |
|---|---|
| `w{n}s{i}` | Week n, skill i |
| `w{n}t{i}` | Week n, fintech-problem task i |
| `w{n}p` / `w{n}g` | Problem solved / pushed to GitHub |
| `w{n}m` | Weekly mentor-network task |
| `w{n}d{i}` | Practice drill i |
| `w{n}q{i}` | Quiz question i answered correctly |
| `w{n}c{i}` | Carry-over challenge task i |
| `w{n}a` | Weekly assessment passed |
| `p1m{i}`, `p1shipped` … | Project milestones / shipped |

Checks are keyed by **position**, so reordering items inside a week moves the ticks with them. **Every checkbox can be unticked** (a core requirement).

---

## 4. Navigation and layout

- **Desktop (≥ 980px):**
  - A solid royal-blue **sidebar** with icons and the 10 tabs; the active tab becomes a white pill with blue text.
  - At the bottom: a **Dark mode** switch and a progress card with a ring ("Week N of 52, X% of the curriculum done").
- **Phones:**
  - A blue **top app bar** with the logo, the page name and the sun/moon theme switch.
  - A white **bottom tab bar**: Today · Roadmap · Mentors · Admissions · **More**.
  - **More** opens a bottom sheet with Finder, Messages, Studies, Projects, Progress and Settings.
- **Every page** has a header: a small floating 3D illustration, an uppercase eyebrow label, the title, a one-line description, and a **sub-tab switcher** on the right (full width on phones).
- **Short pages by design:**
  - Each page uses sub-tabs so only one section shows at a time.
  - Weeks open as a 5-tab panel; the Roadmap shows one phase at a time with one week open.
  - Forms open in a **side drawer**; less-used actions sit in **More** menus.
  - On phones, stat tiles and the Today panels **swipe sideways**.
- **Tabs (10):** Today, Roadmap, Mentors, Admissions, Finder, Messages, Studies, Projects, Progress, Settings.

---

## 5. Screens and features, tab by tab

### 5.1 Today
- **Header:** the date, "Good morning/afternoon/evening, {first name}", and sub-tabs **Overview · This week (x%) · Spaced review (n)**.
- **Overview:**
  - **Learning card:** a bank-card-style card. It has a blue gradient, a gold chip, a contactless icon and a moving sheen. The "card number" shows `W08 /52 07% 03D` (week, overall progress %, streak days). Below that: the learner's name, "valid thru" (the month the year ends) and a progress ring for the week. On desktop it tilts in 3D towards the mouse with a glare effect.
  - **Focus panel:** this week's topic, dates and fintech problem, a progress bar, an exam-week notice, and the buttons **Open this week** and **Log hours**. A floating 3D coin stack sits in the corner.
  - **Quick actions:** 5 round raised icon buttons (This week, Add prospect, Find mentors, Messages, Supervisors).
  - **KPI tiles:** Week, Curriculum %, Streak, Mentors x/5+, Projects shipped x/2+, Hours this week, Supervisors contacted x/32.
  - **Panels:**
    - Today's schedule: the LinkedIn slot, study sessions and classes, sorted by time.
    - Mentor actions: Ready to connect, Follow-ups due and Engage today, 3 each.
    - Admissions: the urgent supervisor, follow-ups due and key-date countdowns.
    - School deadlines due within 14 days.
- **This week:** the tabbed week panel (see Roadmap).
- **Spaced review:** one quiz question each from 1, 2, 4 and 8 weeks ago, rotating daily, each with a "Show answer" button.

### 5.2 Roadmap
- A **phase picker** with 6 buttons, each with a progress ring; the current phase is marked "now".
- The selected phase shows its header, % progress and **its weeks as an accordion** (one open at a time).
  - Each row shows: week number, title, "this week" or "exam" pills, dates and a progress bar.
  - Status colour: current, done or behind.
- **Inside a week:** 5 tabs, each with an x/y count:
  - **Learn:** skills checklist, resources (links), and the mentor-network task for the week.
  - **Practice:** 6 drills.
  - **Problem:** the real-world fintech problem: context, data, "uses skills from" chips linking to earlier weeks, task checklist, then "Problem solved" and "Pushed to GitHub".
  - **Assess:** the 4-question quiz (tick only what you got right; "Show answer") and a **carry-over challenge** that combines Week n−1 with Week n. Then "Assessment passed" (pass = 3/4 and the challenge done without notes).
  - **Log:** hours studied, the exam-week toggle (lighter load) and notes.

### 5.3 Mentors (a lightweight CRM)
- **Pipeline stages:** Identified → Engaging → Connection sent → Connected → Messaged → Replied → Call held → **Mentor**, plus Parked. They appear as clickable count tiles joined by arrows.
- **Filters:** In progress / Mentors / Parked / All, plus a search box.
- **Prospect cards:**
  - Initials avatar, name (linked to LinkedIn), role, company, market, and **their local time** ("good time to message" on Tue–Thu, 8–10am their time).
  - Pills: day X of 30, comment count, fit score, email verified.
  - A "Bell on" toggle (for LinkedIn post notifications).
  - A **next-action box** with a due date.
  - Buttons: Log comment / Done → next reminder / Messages. A **More** menu holds: add a calendar reminder, undo the last comment, edit, delete (with an on-page confirmation).
- **Readiness rule:** a prospect becomes **Ready to connect** after **30+ days** since being identified **and 4+ logged comments**. Each stage sets an automatic follow-up date (e.g. Messaged +7 days, Mentor +30 days for the monthly update).
- **Add/Edit** opens a **side drawer** with:
  - Name, role, company, domain, market, company size, LinkedIn, email, date identified, the post topic they admired, notes.
  - Bell on and email verified.
  - 6 mentor-fit criteria.
  - An **email helper**: likely address patterns (first.last@…) plus Hunter, Apollo and RocketReach links (unverified, used only as a backup to LinkedIn).
- **Goal:** about 60 prospects leading to 5+ mentors.

### 5.4 Admissions (supervisors for Jan/Sept 2027)
Sub-tabs: **Supervisors · Deadlines · Emails · Resume builder · My profile · Profile sprint**.

- **Supervisors:**
  - KPI strip: contacted x/32, replies, follow-ups due, profile %.
  - Filters: priority (A = current open invitation, B = generally recruiting, C = cold email), country, status, search, and **"Hide ones I don't meet yet"**.
  - A **"Your routes with a bachelor's degree"** guidance panel.
  - Cards show: priority badge, name, university, country, interests, recruiting and intake pills, deadline countdown, "urgent", "one email only", and **eligibility pills** ("Needs a Master's", "Needs a CS degree", "Check entry route"). Each card has a status dropdown and the buttons Draft email / Tailor CV / Details.
  - **Statuses:** Not contacted, Reading their work, Draft ready, Emailed, Followed up, Replied, Meeting/interview, Applied, Offer, Closed.
  - **Details drawer:**
    - Every field from the research spreadsheet, the official source link ("checked 28 Sep 2026") and the entry requirement word for word.
    - Your tracking: status, date contacted, next follow-up, email to use, application ID, notes.
    - **3 "papers you read"** slots (title, link, one-line takeaway) and your research idea.
    - An 11-item application checklist and a history log.
  - Users can **add their own supervisors**.
- **Deadlines:**
  - A timeline of key dates with countdowns and Google Calendar links.
  - Supervisor deadlines, and scheduled follow-ups.
- **Emails:**
  - 9 templates:
    1. First email
    2. Application for an open position
    3. Follow-up (10 days)
    4. Final follow-up (3 weeks)
    5. Reply after a positive response
    6. Thank-you after a meeting
    7. Request a supervisor support statement
    8. "I have applied"
    9. Ask whether a funded call will repeat
  - The **recommended next template** is marked from the supervisor's status.
  - The draft auto-fills the salutation (e.g. "Dr Rouhani", "Professor Molla and Dr Biru"), their research themes, your papers and idea, your best-matching project, the intake and your signature.
  - Editable subject and body (edits saved per supervisor and template), a **word count** (warns over 200 for first emails) and the professor's own **contact instructions**.
  - Buttons: Copy email, **Open in Gmail**, **Open in Outlook**, **Polish with Claude**, Reset to template.
  - **Mark as sent** logs it and schedules a follow-up 10 days later. It never schedules one for people who ask for one email only; for them the follow-up is blocked.
- **Resume builder:**
  - Pick a supervisor to get a **topic-fit score** (ring), the themes you show, and **gaps to close** with concrete suggestions (often pointing to Roadmap weeks).
  - An editable **research-interests paragraph** tailored to that professor (auto-generated, or **Polish with Claude**).
  - A live **CV preview** on a white "paper" sheet: most relevant projects first with a "RELEVANT" tag, and matching skills highlighted.
  - **Download (.html)**, which prints to PDF; **Download (.md)**; **Copy as text**.
  - It never invents content; it only selects, orders and emphasises what's in the profile.
  - **Topic matching** uses 15 themes with keyword lists: Blockchain & DLT; DeFi & crypto markets; Crypto assets & tokenisation; Payments, CBDC & digital money; AI & ML; Security, privacy & cryptography; Credit, lending & risk; Markets, trading & asset pricing; Regulation, law & governance; Economics & mechanism design; Ethics, fairness & trust; Inclusive & sustainable finance; Quantitative & computational methods; Banking & financial services; Software & systems engineering.
- **My profile:**
  - The master CV: about you, highest degree and subject, education, research & projects (with keyword tags), experience, publications, skills by category, tests, awards and referees.
  - A **"Fill my starter profile"** button (BA Philosophy + data analysis). It fills only empty fields and uses [bracket] placeholders.
  - **"Import projects from this tracker"**, which turns shipped or in-progress portfolio projects into CV entries.
- **Profile sprint:** 22 dated tasks in 5 groups (by 5 Oct, 15 Oct, 31 Oct, 6 Nov and 15 Dec 2026) covering transcripts, referees, English test, proposal, uni.lu, Australia, the WPI deadline, Priority B/C outreach, GRE, statements of purpose and visa research. Each group has a calendar link. The page also lists the outreach tips from the research.
- **Eligibility logic:** it uses only requirements recorded in the spreadsheet.
  - `master` → flagged if the highest degree is Bachelor's.
  - `cs` → flagged unless the degree subject is computing.
  - `check` → "Check entry route".

### 5.5 Finder (find mentors on LinkedIn)
- Sub-tabs **Search · Companies · How to pick · Communities**.
- **Search:**
  - Choose a market (18, with the US East/Central/West, Luxembourg and Denmark starred), a role focus and a company type.
  - It generates **3 numbered search cards**: a LinkedIn people search (boolean query excluding Director/Head/VP/etc.), a LinkedIn **recent posts** search, and a **Google X-ray** query. Each has a copy button.
- **Companies:** fintech companies per market, each linking to a "data scientist + company" LinkedIn search.
- **How to pick:** a 6-step guide, plus a note on why the app doesn't scrape LinkedIn (no API; scraping gets accounts banned; the bell icon does the watching).
- **Communities:** ADPList, DataTalks.Club, MentorCruise, Kaggle, LHoFT (Luxembourg), Copenhagen FinTech.

### 5.6 Messages (LinkedIn mentor outreach)
- Sub-tabs **Templates · Comment formula · Call questions**.
- **Templates:** a master-detail layout with a numbered list of 8 stages on the left and one template on the right.
  - The stages are: Connection request, Connection request (alt.), After they accept, Follow-up (7 days), Thank-you after a call, The mentorship ask, Monthly mentor update, Email.
  - Templates are filled with the chosen prospect and the user's details from Settings. Connection notes show a character count (limit 200).
- **Comment formula:** Anchor → Add → Ask, with example comments.
- **Call questions:** 6 questions for a 15-minute call.

### 5.7 Studies (university life)
- Sub-tabs **Timetable · Deadlines · Courses**.
- **Timetable:** a weekly grid (today highlighted), "Add a class" in a collapsible form, and Google Calendar links for classes.
- **Deadlines:** assignments, tests and exams with due countdowns and "Remind me" links.
- **Courses:** a course list and the semester end date.
- Classes appear in Today's schedule.

### 5.8 Projects
- One sub-tab per project:
  - **Credit Risk Scoring System** (Weeks 30–32): 7 milestones.
  - **Real-Time Fraud Detection Platform** (Weeks 45–48): 7 milestones.
  - **Neobank Churn Sprint** (bonus, Week 51): 4 milestones.
- Each has a progress ring, a milestone checklist, GitHub repo and live demo links, and a **Shipped** checkbox. The Projects KPI counts shipped projects.

### 5.9 Progress
- **Overview:** the KPI tiles and a **52-week heatmap** (13 × 4 grid; darker = more done; click a week to open it).
- **Phases & mentors:** a progress bar per phase and a mentor funnel (people who reached each stage).
- **Hours:** an SVG bar chart of hours per week, with a dashed goal line and the current week in gold.

### 5.10 Settings
- **About you:**
  - The **Appearance** switch (System / Light / Dark).
  - Name, one-liner, latest project and link, latest win, and "your one specific question" (all used in messages).
- **Plan & routine:**
  - Start date, weekly hours goal, daily LinkedIn time and minutes.
  - An editable **weekly study routine** (default about 9 hours a week, plus 15 minutes of LinkedIn a day).
- **Reminders:**
  - One-tap **Google Calendar** links for recurring events (daily LinkedIn slot, each study session, a 4-weekly mentor review).
  - A **.ics download** with everything: 52 week starts, routine, prospect follow-ups, school deadlines, classes and admissions dates. The .ics only works when the app is opened as a local file.
- **Your data:** sync status, Export/Import backup (.json), and Reset (with an on-page confirmation).

### Cross-cutting behaviour
- **Streak:** consecutive days with any activity.
- **Toasts** confirm actions; the **Escape** key closes drawers.
- If the page stays open past midnight, it refreshes the "today" views.
- The **theme toggle** is remembered per device. Animations respect **reduced-motion** settings.

---

## 6. Design system (look and feel)

**Concept:** a **mobile-banking app aesthetic** (royal blue and white, inspired by Stanbic IBTC / Standard Bank apps, but without their name, logo or proprietary font). There's one bold "hero" per screen (the bank-card learning card on Today); everything else is calm.

### Colours (CSS custom properties on `:root`)
| Token | Light | Dark | Use |
|---|---|---|---|
| `--accent` | `#0033A1` | `#5B8CFF` | Primary blue: buttons, active tabs, links |
| `--accent-2` | `#00257A` | `#86AAFF` | Hover, gradient ends |
| `--banner` / `--banner-2` | `#0033A1` / `#0A4FD1` | `#0A2A82` / `#1149C4` | Sidebar, app bar, learning card |
| `--sky` | `#1E9BE9` | `#4FB6F5` | Glows, focus |
| `--accent-soft` | `#E6ECF8` | `#172A57` | Selected backgrounds, icon circles |
| `--ground` | `#F2F4F8` | `#0B1224` | Page background |
| `--surface` | `#FFFFFF` | `#121B33` | Cards |
| `--sunk` | `#EEF1F7` | `#17223F` | Inputs, inner boxes, empty bars |
| `--ink` / `--ink-2` / `--muted` | `#1A1F36` / `#3C4462` / `#6B7390` | `#EEF2FB` / `#C7D0E6` / `#8E99B8` | Text |
| `--rule` / `--rule-strong` | `#E3E7F0` / `#C9D0DE` | `#22304F` / `#33456D` | Lines |
| `--gold` / `--gold-soft` | `#B0700E` / `#FDF3DF` | `#E9B65C` / `#2C2415` | Achievements: mentors, shipped, classes, card chip |
| `--good` / `--warn` / `--bad` | `#0F8A4A` / `#B25C07` / `#C8312B` | `#45D38A` / `#F2A64D` / `#F58A80` | Status |

Dark mode uses its own **navy** palette. The theme is set by `data-theme="light|dark"` on `<html>`, or follows the system when it's not set.

### Typography
- **Nunito Sans** for everything: 800 for headings and numbers, 700 for buttons and tabs, 400 for body text.
- Body text is 15px with a line height of 1.55.
- Eyebrow labels are UPPERCASE with wide letter-spacing. Numbers use tabular figures.
- The learning card's number uses a monospace font, like embossed card digits.

### Shapes, depth and motion
| Element | Treatment |
|---|---|
| Corners | 16px cards, 10px inputs, fully rounded (pill) buttons, tabs and chips, 22px card and sheets |
| Separation | Borderless cards with soft navy shadows; selected items get a 3–4px soft blue or gold ring |
| 3D illustrations | Inline SVGs lit with gradients (top-left light, shine spot, soft floor shadow) that float 5px every 6–7 seconds: coins (Today/Projects), rising blocks (Roadmap/Progress), glossy orbs (Mentors/Finder/Settings), chat bubble (Messages), books (Studies), gift box (Admissions) |
| Raised elements | Quick-action icons and avatars have an inner highlight and drop shadow; primary buttons have a subtle gradient |
| Checkboxes | Custom rounded squares that fill blue with an animated tick; done items are struck through and greyed |
| Motion | Pages fade and rise 6px on tab change; drawers slide in from the right; sheets rise; the theme knob bounces |

---

## 7. Content shipped with the app

### 7.1 The 52-week curriculum (starts 22 Sep 2026)
Each week also has a list of skills, resources, a mentor-network task, 6 drills and a 4-question quiz. The fintech problems use real public datasets: UCI Credit Default, Give Me Some Credit, Home Credit, Lending Club, ULB Credit Card Fraud, PaySim, IEEE-CIS, UCI Online Retail II, UCI Bank Marketing, CFPB complaints, Financial PhraseBank, FRED and Yahoo Finance.

**Phase 1: Python Foundations (Weeks 1–8)** — Write real programs: logic, data structures, functions, files, classes, Git and APIs.

| Week | Topic | Fintech problem | Carry-over challenge |
|---|---|---|---|
| 1 | Setup & your first programs | Loan repayment calculator | Savings goal vs borrowing |
| 2 | Decisions & loops | Amortization schedule + eligibility rules | Credit card payoff advisor |
| 3 | Lists, dictionaries, tuples & sets | Transaction ledger for a neobank | Fraud rules on a transaction list |
| 4 | Functions, modules & errors | Payments validation service | Reusable transaction toolkit |
| 5 | Files, CSV, JSON & dates | Bank statement parser & subscription detector | Late-fee engine |
| 6 | Object-oriented programming | Model a mini bank | Persist your bank |
| 7 | Git, environments & APIs | Live multi-currency wallet | Multi-currency account, online |
| 8 | Consolidation: personal finance CLI + testing | Personal finance tracker (mini-project) | Tested FX wrapper |

**Phase 2: Data Analysis & SQL (Weeks 9–16)** — NumPy, pandas, charts and SQL on real financial datasets. Your first public portfolio piece.

| Week | Topic | Fintech problem | Carry-over challenge |
|---|---|---|---|
| 9 | NumPy & vectorised thinking | Loan-portfolio loss simulation | Tested risk functions |
| 10 | pandas I: DataFrames | Who defaults on credit cards? | Simulate from real data |
| 11 | pandas II: cleaning, groupby & merges | Customer value (RFM) for an e-commerce payments provider | Bill growth and default |
| 12 | Data visualisation | Credit-risk EDA report for a lending manager | RFM dashboard page |
| 13 | SQL I: querying | Mobile-money fraud queries | SQL-powered fraud charts |
| 14 | SQL II: window functions & CTEs | Velocity rules for real-time fraud | Account-drained alert |
| 15 | Financial time data | Robo-advisor portfolio analytics | Rolling risk in SQL |
| 16 | Portfolio piece: consumer complaints analysis | What are US consumers complaining about in fintech? | Complaints vs stock performance |

**Phase 3: Math & Statistics for ML (Weeks 17–20)** — Probability, hypothesis testing, linear algebra and gradient descent, all applied to money problems.

| Week | Topic | Fintech problem | Carry-over challenge |
|---|---|---|---|
| 17 | Probability & descriptive statistics | Why most fraud alerts are false alarms | Complaint probabilities |
| 18 | Inference & A/B testing | Neobank onboarding A/B test + fair-lending check | Is the new fraud rule better? |
| 19 | Linear algebra for ML | Minimum-variance portfolio & PCA of returns | Is diversification real? |
| 20 | Calculus & gradient descent | Credit-limit model from scratch | Closed form vs gradient descent |

**Phase 4: Machine Learning (Weeks 21–32)** — scikit-learn, boosting, imbalance, explainability, clustering and anomaly detection. Ends with Project 1.

| Week | Topic | Fintech problem | Carry-over challenge |
|---|---|---|---|
| 21 | The ML workflow & regression | Pricing loans: predict the interest rate | Your gradient descent vs scikit-learn |
| 22 | Classification & business thresholds | Approve or decline? Cost-based credit decisions | Rate and decision together |
| 23 | Feature engineering & pipelines | Home Credit: a production-style feature pipeline | Cost-optimal pipeline |
| 24 | Decision trees & random forests | Explain a credit decision to a loan officer | Pipeline + forest |
| 25 | Gradient boosting & tuning | Beat the credit baseline with LightGBM | Forest vs boosting head-to-head |
| 26 | Imbalanced data & calibration | Card fraud at 0.17% | Tuned and calibrated fraud model |
| 27 | Explainability & fair lending | Reason codes for declined applicants | Explain the fraud alerts |
| 28 | Unsupervised learning: clustering | Customer segments for a new credit card offer | Explain the segments |
| 29 | Anomaly detection | Hybrid fraud detection for mobile money | Anomalies within segments |
| 30 | PROJECT 1 (part 1): scope, data, scorecard | Credit Risk Scoring System: brief and scorecard | Anomaly flag in the scorecard? |
| 31 | PROJECT 1 (part 2): ML challenger & business case | Credit Risk Scoring System: challenger model | Blend scorecard and ML |
| 32 | PROJECT 1 (part 3): app & launch | Credit Risk Scoring System: loan-officer app | Business mode |

**Phase 5: Advanced ML (Weeks 33–40)** — Time series, deep learning, NLP/LLMs and graph analytics for fraud.

| Week | Topic | Fintech problem | Carry-over challenge |
|---|---|---|---|
| 33 | Time series I: classical forecasting | Forecast consumer credit demand | Forecast page in your app |
| 34 | Time series II: ML forecasting | Cash-flow forecasting for small-business lending | Ensemble forecast |
| 35 | Deep learning I: neural networks | Neural net vs gradient boosting on credit data | Neural forecaster |
| 36 | Deep learning II: autoencoders & sequences | Autoencoder fraud detector | Sequence fraud model |
| 37 | NLP I: text classification | Automatic complaint routing | Neural vs TF-IDF |
| 38 | NLP II: transformers & LLMs | Market sentiment + a fee-schedule assistant | Complaint routing v2 |
| 39 | Graph analytics for fraud rings | Find money-mule networks | Investigator case summary |
| 40 | Propensity & marketing ROI | Who should the bank call? | Network-aware targeting |

**Phase 6: Production & Career (Weeks 41–52)** — Testing, APIs, Docker, deployment, monitoring. Project 2, interview prep and portfolio polish.

| Week | Topic | Fintech problem | Carry-over challenge |
|---|---|---|---|
| 41 | Software engineering for data scientists | Refactor Project 1 into a package | Package the campaign model |
| 42 | APIs & Docker | Real-time transaction scoring API | Serve the package |
| 43 | Deployment & experiment tracking | Deploy and track the fraud service | Versioned API |
| 44 | Monitoring & drift | Is the credit model still valid? | Monitoring job |
| 45 | PROJECT 2 (part 1): design & features | Real-Time Fraud Detection Platform: design | Drift-aware features |
| 46 | PROJECT 2 (part 2): modelling | Real-Time Fraud Detection Platform: model | Feature ablation |
| 47 | PROJECT 2 (part 3): serving & monitoring | Real-Time Fraud Detection Platform: live system | Live threshold control |
| 48 | PROJECT 2 (part 4): launch | Real-Time Fraud Detection Platform: case study | Demo under load |
| 49 | Interview prep: technical | Case: BNPL defaults jumped from 3% to 5% | Present your project as an interview answer |
| 50 | Interview prep: product & business | Case: launching instant payouts | Full-loop mock |
| 51 | Portfolio polish + speed sprint | Bonus Project 3: 5-day neobank churn sprint | Churn product sense |
| 52 | Review & the next year | Your fintech data science story | Capstone talk |

### 7.2 Mentor outreach content
- **18 target markets** with time zones and fintech companies: US East/Central/West, Luxembourg, Denmark, UK, Netherlands, Germany, Ireland, Sweden, Estonia, Singapore, UAE, Nigeria, Kenya, Brazil, Canada, India.
- **Mentor timeline:**
  1. Identify and turn on the bell.
  2. Engage for 30+ days with 4+ real comments.
  3. Send a connection request (Tue–Thu, 8–10am their time).
  4. Send the "After they accept" message (admire → value → small ask, never "will you be my mentor").
  5. One follow-up after 7 days.
  6. A 15-minute call, then a thank-you within 24 hours.
  7. The mentorship ask, then monthly updates.
- **Weekly targets in the curriculum:** about 60 prospects by Week 37; first mentor by Week 19–20; 5 mentors by Week 39.

### 7.3 Admissions data (from the user's spreadsheet, checked 28 Sep 2026)
32 entries: 4 Luxembourg, 14 Canada, 8 Australia, 6 US. Priority A = current open invitation (11), B = generally recruiting (9), C = cold email (12). Each entry has: university, title and department, programmes, research interests, the verified "accepting students?" statement, session, funding, how to contact, key date and the official source URL.

**All 32 supervisors** (entry rule = requirement recorded in the spreadsheet; — = none recorded):

| # | Priority | Country | Supervisor | University | Intake (as recorded) | Entry rule |
|---|---|---|---|---|---|---|
| 1 | A | Luxembourg | Prof. Gilbert Fridgen | University of Luxembourg (SnT) | Rolling - any start date (Jan 2027 or Sept 2027 both possible) | Requires a Master's degree (per the posting). |
| 2 | A | Luxembourg | Asst. Prof. Martina Fraschini | University of Luxembourg (Department of Finance) | Academic-year start (programme year 1 is the MQEF) - realistic target Sept 2027; confirm | Programme year 1 is the Master in Quantitative Economics & Finance (MQEF): ask whether a bachelor's holder can enter this route. |
| 3 | C | Luxembourg | Prof. Dirk Andreas Zetzsche | University of Luxembourg (Faculty of Law, Economics & Finance) | Not stated | — |
| 4 | C | Luxembourg | Prof. Radu State | University of Luxembourg (SnT) | Not stated | — |
| 5 | A | Canada | Prof. Fan Long | University of Toronto | Sept 2027 (Fall) is the realistic target; confirm deadline on U of T CS admissions | — |
| 6 | B | Canada | Prof. Andreas Veneris | University of Toronto | Not stated (Fall intake typical) | — |
| 7 | A | Canada | Prof. Justin Wan | University of Waterloo | Any term - Jan 2027 or Sept 2027 | Wants calculus, linear algebra, numerical computation, ML and Python. |
| 8 | B | Canada | Dr. Jeremy Clark | Concordia University (CIISE) | Not stated | PhD needs a crypto/security background and at least one publication; the MASc is open to other backgrounds. |
| 9 | B | Canada | Dr. Chen Feng | University of British Columbia (Okanagan) | Not stated | — |
| 10 | A | Canada | Prof. Kaiwen Zhang | ETS Montreal (Universite du Quebec) | Not stated | — |
| 11 | A | Canada | Dr. Sara Rouhani | University of Calgary | January 2027 (Winter 2027) | Needs a CS degree and GPA 3.3/4.0. |
| 12 | B | Canada | Asst. Prof. Lili Wei | McGill University | Not stated | — |
| 13 | B | Canada | Assoc. Prof. Juliane Proelss | Concordia University (John Molson School of Business) | Ask about Sept 2027 | Needs a 2-year Master's and GPA 3.5 (past call). |
| 14 | B | Canada | Prof. Denis Schweizer | Concordia University (John Molson School of Business) | Ask about Sept 2027 | Same advert as Prof. Proelss: 2-year Master's and GPA 3.5 (past call). |
| 15 | C | Canada | Prof. Thomas J. Rivera | McGill University (Desautels) | Not stated | — |
| 16 | C | Canada | Prof. Andreas Park | University of Toronto (UTM / Rotman) | Not stated | — |
| 17 | C | Canada | Prof. Henry Kim | York University (Schulich) | Not stated | — |
| 18 | C | Canada | Dr. Zissis Poulos | York University | Not stated | — |
| 19 | C | Canada | Dr. Majid Khabbazian | University of Alberta | Not stated | — |
| 20 | A | Australia | Prof. Alem Molla & Dr. Ashenafi Biru | RMIT University (Melbourne) | 2027 (RMIT has monthly intakes) | Wants a Master's with thesis (IS/management/entrepreneurship) and mixed-methods skills. |
| 21 | A | Australia | Prof. Ellie Rennie (RMIT lead, ARC 'Shadow Money') | RMIT University | 2027 | Needs a Master's degree. |
| 22 | B | Australia | Prof. Chris Berg | RMIT University | 2027 (RMIT central scholarship round: commencement March 2027) | — |
| 23 | C | Australia | A/Prof. Xiaolu Hu | RMIT University | Not stated | — |
| 24 | A | Australia | Prof. Jian Yang (contact) | Macquarie University (+ other Digital Finance CRC universities e.g. UWA) | Rolling | Entry via PhD, or MRes Year 2 + PhD: ask which route fits your degree. |
| 25 | A | Australia | Prof. Joseph Liu & Prof. Andreas Deppeler | Monash University | Rolling | — |
| 26 | C | Australia | Dr. Angelo Aspris | University of Sydney | Not stated | — |
| 27 | C | Australia | Dr. Ivy Zhou | University of Wollongong | Not stated | — |
| 28 | A | USA | Prof. Kwamie Dunbar | Worcester Polytechnic Institute (WPI) | Spring (Jan) 2027 or Fall 2027 | — |
| 29 | B | USA | Asst. Prof. Fan Zhang | Yale University | Fall 2027 (confirm Yale CS deadline) | — |
| 30 | B | USA | Assoc. Prof. Kartik Nayak | Duke University | Fall 2027 (confirm Duke CS deadline) | — |
| 31 | C | USA | Assoc. Prof. Wenpin Tang | Columbia University | Fall 2027 | — |
| 32 | C | USA | Prof. Will Cong | Cornell University | Fall 2027 | — |

**Key dates recorded in the app:**
- 30 Sep 2026: RMIT 2027 international full-application deadline (needs a signed supervisor statement).
- "Now": Calgary, Dr Sara Rouhani, funded PhD/MSc for January 2027 (needs a CS degree; asks for **one email only**).
- 6 Nov 2026: WPI Spring (January) 2027 international deadline.
- Rolling: Univ. of Luxembourg FINATRAX and Finance postings, Macquarie/Digital Finance CRC, Monash FinTech Lab, Waterloo (Prof. Justin Wan).
- Dec 2026 – Jan 2027: typical US/Canadian Fall 2027 PhD deadlines.

---

## 8. Change history (every commit on the app branch)

| # | Commit | Date | What changed |
|---|---|---|---|
| 0 | `606a0be` | 22 Sep 2026 | Initial empty repository |
| 1 | `5b1dc5f` | 22 Sep 2026 | **First version:** GUIDE.md (12-month plan, mentorship playbook) and the tracker app with the 52-week roadmap of cumulative fintech problems, mentor CRM with the 30-day engagement clock, LinkedIn/Google search builder, message templates, studies planner, projects, progress charts, calendar reminders and backups. Original look: green "ledger" palette, Schibsted Grotesk/IBM Plex Mono. |
| 2 | `87b318d` | 22 Sep 2026 | **Practice and assessment:** 6 drills, a 4-question quiz with answers and a carry-over challenge (previous week + this week) for all 52 weeks; daily spaced review from 1, 2, 4 and 8 weeks back. |
| 3 | `cf61663` | 22 Sep 2026 | **Blue redesign:** sidebar navigation with icons and a progress ring; blue ledger banner on Today; blue tokens for light and dark; custom checkboxes; Onest font. |
| 4 | `a5803ce` | 22 Sep 2026 | **Mobile-banking look:** royal-blue sidebar and app bar, bottom tab bar with a More sheet, account-card banner, round quick actions, Nunito Sans, pill buttons, borderless cards. |
| 5 | `45bd467` | 22 Sep 2026 | **Less scrolling:** sub-tabs on every page; weeks split into Learn/Practice/Problem/Assess/Log; Roadmap phase picker with one phase shown; prospect form in a side drawer; card actions in a menu; Messages as master-detail; bank-card "learning card"; swipeable phone panels; view transitions. |
| 6 | `92e6e2e` | 23 Sep 2026 | **Theme switch and 3D:** sun/moon toggle plus System/Light/Dark in Settings; gradient-lit SVG 3D illustrations in headers; tilt and glare on the learning card; raised buttons and avatars. |
| 7 | `b52a7b0` | 29 Sep 2026 | **Admissions module:** 32 supervisors imported from the spreadsheet; per-supervisor tracking (status, papers, idea, checklist, history, follow-ups); resume builder with topic fit, gap tips and HTML/MD export; 9 email templates with Gmail/Outlook drafts and mark-as-sent; deadlines; profile sprint; Today panel; calendar export; "Polish with Claude" (the `sample` capability). |
| 8 | `bcbca5d` | 29 Sep 2026 | **Eligibility:** entry requirements from the spreadsheet flag supervisors the user doesn't meet yet, with a filter to hide them; a "routes with a bachelor's degree" panel; highest degree and subject in the profile; a BA Philosophy + data-analysis starter profile; a new "Ethics, fairness & trust" topic. |

The live Claude artifact has been republished after each change (version 8 is current).

---

## 9. Current status (as of 6 Dec 2026)

**Working and tested** (in headless Chromium at desktop and phone widths, with no console errors and no sideways scrolling on phones):
- All 10 tabs and their sub-tabs.
- Ticking and unticking checkboxes.
- Prospect add, edit, delete and stage changes.
- Theme switching and persistence.
- Admissions: profile, starter, tailored CV, HTML download, email drafts, mark-as-sent and follow-up scheduling, the one-email-only block, custom supervisors and eligibility flags.

**Known limitations and things to be aware of**
- **The user's real profile isn't filled in yet.** LinkedIn couldn't be read automatically (it blocks automated access), so CVs and emails stay generic until the user fills My profile (or uses the starter and replaces the [bracket] placeholders).
- **Admissions data is a snapshot from 28 Sep 2026.** Several dates have now **passed**: RMIT (30 Sep) and WPI Spring (6 Nov). December–January Fall 2027 deadlines are now current. Every recruiting statement should be rechecked on the official page before applying.
- **With a BA in Philosophy**, 6 entries state requirements the user doesn't meet yet: FINATRAX, Proelss/Schweizer and the two RMIT entries need a Master's; Calgary needs a CS degree. 4 need the entry route checked: uni.lu Finance via the MQEF, Macquarie MRes + PhD, Concordia MASc, Waterloo's maths background.
- The app **can't send email or LinkedIn messages**, and **doesn't scrape LinkedIn**. It drafts, times and tracks; the user sends.
- **"Polish with Claude"** works only inside the Claude artifact and uses the viewer's own Claude usage (with a consent prompt).
- **Calendar:** inside Claude, reminders are Google Calendar links; the full .ics download works only when the app is opened as a local file.
- **Data in different places doesn't sync:** the Claude artifact (cloud) and a local copy of `index.html` (browser storage) are separate. Use Export/Import backup to move data.
- The GitHub `main` branch contains a **different project** (an automated job search). This app is only on branch `claude/python-ml-mentor-plan-k0q2kw`.

---

## 10. Notes for anyone changing the app

- **Content-only changes** go in the data files: weeks in `curriculum.js`, drills/quizzes/challenges in `practice.js`, markets/templates in `network.js`, supervisors in `admissions.js`. The UI picks them up automatically. Reordering items within a week shifts which items are ticked.
- **Styling** lives entirely in `app/index.html` (`<style>`). Change the tokens in `:root` and the two dark-theme blocks; components use the tokens, not literal colours.
- **New screens:**
  1. Add the tab to `TABS` and an icon to `ICONS`.
  2. Add a `vName()` view function and register it in `views` inside `render()`.
  3. Use the `pageHead()`, `segtabs()` and `sub()` helpers for the header and sub-tabs.
  4. Add event handling through `data-*` attributes in the delegated `click`, `change`, `input` and `submit` listeners at the bottom of `app.js`.
- **New saved data:**
  1. Extend `DEFAULTS`.
  2. If it's a new top-level document, add it to the `docs` list in `Store.init`, to `hydrate()` and to `saveAll()`.
  3. Call `Store.save("<doc>")` after changes.
- **Keep the artifact constraints** listed in section 2.
- **Keep the product principles:**
  - Every checkbox can be unticked.
  - Never invent the user's experience (tailoring only reorders and emphasises).
  - Keep pages short (sub-tabs, drawers, one open item).
  - Phone-first, with no sideways scroll.
  - Light and dark themes both designed.
  - Honest about limits (no scraping, no auto-sending).
