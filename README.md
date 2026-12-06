# Tracking_App: Ẹhugbo AI Research Planner

A 52-week study, research, outreach and admissions planner for **multilingual NLP on Ẹhugbo (Afikpo), a dialect of Igbo**. The flagship goal is a type-and-reply assistant in Ẹhugbo: text and evaluation first, speech later. The main admissions target is the MBZUAI MSc in AI (NLP), 2027 intake.

- **Week 1 starts Monday 7 December 2026** and Week 52 ends on 5 December 2027. All plan dates follow **Africa/Lagos** time on every device.
- **[APP_OVERVIEW.md](APP_OVERVIEW.md)** describes the whole app in one file: features, data model, migration, design and status.
- **[GUIDE.md](GUIDE.md)** explains how to use the plan day to day.
- **[research/](research/)** holds the source-verification record of 6 Dec 2026: what was and wasn't confirmed, with URLs.

## Run the app

```bash
cd app && python3 -m http.server 8000   # then open http://localhost:8000
```

Data is saved in the browser. When the app is published as a Claude artifact, it saves privately to your Claude account instead. Use **Settings › Your data** to export or import a backup.

## Files

| File | Contents |
|---|---|
| `app/plan-a.js`, `plan-b.js`, `plan-c.js` | The 52 weeks (stable IDs `w01`–`w52`). Each week has an objective, hours, skills, resources, 6 drills (essential or extension), 4 quiz questions with answers and explanations, a practical problem, a cumulative challenge, a deliverable, an Ẹhugbo link and a network task. `plan-c.js` assembles `window.PLAN`. |
| `app/materials.js` | Class documents as separate 3-day plans (seed: *Supervised Learning with scikit-learn*, 71 pages), plus the recorded prior-learning context. |
| `app/research.js` | Topic taxonomy, the flagship and two companion projects (all *proposed*), the 3 seed phrases and the verified-sources register. |
| `app/network.js` | Help categories, regions, roles, verified people and communities, outreach stages, transparent fit criteria, message templates and search builders. |
| `app/admissions.js` | The programme record (MBZUAI; every fact *Needs verification*), the editable sprint from 7 Dec and the statement-of-purpose sections. |
| `app/app.js` | The app: Lagos clock, storage with migration and sync, and all 10 screens. |
| `app/index.html` | The page shell and styles. |
| `app/legacy/` | The archived Fintech ML Ledger content. It is not loaded, except a small index used to label old progress. |
| `app/tests/e2e.test.js` | End-to-end tests (Playwright). |

## Tests

```bash
cd app && python3 -m http.server 8765 &
node tests/e2e.test.js
```
