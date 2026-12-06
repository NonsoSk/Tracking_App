# Ẹhugbo AI Research Planner: complete overview

A single file describing the whole app. Code is on branch `claude/python-ml-mentor-plan-k0q2kw` of NonsoSk/Tracking_App; the `main` branch is an unrelated project.

## 1. Purpose and owner

The planner belongs to **Emmanuel Hyacinth Ibe**:
- **Education:** BA Philosophy (2019); BSc Data Science at Miva Open University, Nigeria (in progress, expected 2027).
- **Experience:** data analysis, Excel, SQL, teaching and evaluating AI outputs.
- **Python level:** beginner.

**Focus:** multilingual LLMs for low-resource Nigerian languages. The flagship is a type-and-reply assistant in **Ẹhugbo (Afikpo)**. Glottolog lists Afikpo as a dialect of Igbo (`afik1238`). The plan works on text and evaluation first, speech later.

**Primary admissions target:** MBZUAI MSc in AI, NLP concentration, 2027 intake.

## 2. Plan clock

- **Plan ID:** `ehugbo-ai-2026`.
- **Week 1:** Monday 7 Dec 2026. **Week 52** ends Sunday 5 Dec 2027.
- **"Today"** is the calendar day in **Africa/Lagos**, computed with `Intl` for every device time zone.
- **Before 7 Dec**, Today shows "Starts Monday, 7 December" and a preparation checklist.
- **From 6 Dec 2027**, Today says the programme period has ended and reports completion separately.
- **One calculation everywhere:** the same `today()`, `weekNow()` and `weekStart()` serve Today, the Roadmap, Progress, the sidebar, review prompts, calendar links and the .ics file.
- **School deadlines** are absolute instants (ISO strings with an offset), always shown in the institution's zone and in Lagos time. The routine and rescheduling never change them.

## 3. Screens (11 tabs; the phone bar shows Today, Training, Roadmap and Admissions, plus More)

| Tab | What it does |
|---|---|
| Training | Today's lesson (resume card with the pending exercise and a time choice), course weeks, the materials workspace (search across titles, page text and your work), mastery with evidence, and overlap with the roadmap. A material shows its plan, what was read, and versions and notes; a lesson shows the 10-step player and the tutor. |
| Today | Study-session card: where you stopped, next action, time, what counts as done; **Resume learning**; Short/Full session; record a session with a "next time" note. At most 3 priorities: learning, research and one time-sensitive item. Weekly time check with a shortfall and your choice of what moves. Return session after 3 or more days away. Before-launch checklist. Sub-tabs: This week, Review (spaced, 1/2/4/8 weeks back), Backlog. |
| Roadmap | 6 phases, 52 weeks. Each week has Learn, Practice, Problem, Assess and Log. **Materials:** class documents as 3-day plans; blocks show the question first, reveal the reasoning on demand, take a self-judgement and a note, and track the resume position. You can add documents. |
| Projects | Flagship, Companion A (reproduce and extend a public multilingual-evaluation paper) and Companion B (LLM evaluators on short numeric explanations, chosen after comparing three options). Each project has stage, design fields, milestones with evidence, an experiment log (failures included) and links. The **Phrases** tab has diacritic-safe fields, permissions, variants and permission-aware export; the **Evidence** tab is shared with the CV. |
| Admissions | Overview: deadline in UAE and Lagos time with verification status, personal dates, your recorded events, facts that each need a URL and date, linked supervisors (optional). Sprint (editable dates and referees). Statement workspace. CV (HTML, Markdown, text). Profile. Programmes (secondary, plus the archived fintech pipeline). |
| Mentors | Contacts by role: mentor, peer, potential supervisor, language collaborator, admissions contact. Each has a source and date checked, overlap, paper, why, question, contact route and preferences. The fit score shows its calculation and can be overridden manually. Pipeline view; Archived. |
| Finder | A directory of verified people (listed for verified papers) and communities; a search builder across ACL Anthology, arXiv, Scholar, GitHub, Hugging Face, lab pages and LinkedIn, with no seniority filter. |
| Messages | Eight templates (paper comment, connection, one question, pilot feedback, short call, thank-you, follow-up, update). Drafts save as you type. Opening compose never changes the stage; **Mark as sent** is separate and can be undone. Responses: replied, declined, no further contact, mentor, peer, collaborator. One-email-only and no-follow-up are enforced. |
| Studies | Miva courses, timetable, semester dates, deadlines and calendar links. Exam-week mode halves the load. **Conflicts**: class vs study session, Miva vs application dates, deadline day, unmarked exam weeks, materials vs Miva. |
| Progress | Indicators kept separate: calendar week, study hours, essential items, quiz answers right, assessments passed, material exercises, research milestones with evidence, application tasks and contacts. Also a 52-week grid, activity heatmap, hours chart, phase bars, outreach funnel and the previous plan (archived). |
| Settings | Name, theme (System, Light, Dark), plan and Lagos zone, session lengths, research focus, routine, outreach preferences, Google Calendar links, .ics, backup export and import, restore point, erase (confirmed on the page). |

## 3b. Training and the in-app tutor (learn.js)

- **Three separate clocks:**
  - the Unicorn course week (manual Week 4 until the instructor's dates are entered)
  - the personal 52-week week
  - mastery evidence per concept

  Today shows them side by side: "Personal programme: Week 1 of 52", "Unicorn training: currently Week 4 of 12", and the next Miva class.
- **Materials:**
  - Formats: PDF (pdf.js, bundled), text/Markdown, pasted notes, .ipynb, CSV (supporting), and images (stored; read only by Claude with consent). Word and PowerPoint are stored but not read; the app asks for a PDF export.
  - Each material has: a course week (or unknown), an instructor deadline, study days, supporting files and corrections, versions and notes.
  - Duplicate files are recognised by SHA-256.
  - A revised copy becomes a new version. Changed pages are found by comparing page text. Lessons on changed pages are flagged, while notes and attempts are kept.
- **Page-quality checks:** image-only/scanned pages, unreadable pages, lost symbols, tables and code that lost its indentation. Recovery options: paste the text, upload a clearer image, or read the page with Claude.
- **Page numbering:** tutor citations use PDF page numbers. A consistent offset from the printed numbers is detected and stated.
- **3-day plan:**
  - Days split at the heading closest to a third of the essential work.
  - Blocks are capped at about 40 minutes of reading.
  - Estimates: about 100 words a minute, at least 2 minutes a page, +6 minutes for each page with code or an example, 15 minutes of practice per block, 10 minutes of assessment per day.
  - Reference sections are marked optional.
  - Dates follow your routine.
  - Each day is checked against free time across all materials, and against fixed Miva and application dates. Every change is proposed first and applied only on confirmation.
- **Lessons:** authored (the seeded Day 1), generated by Claude from only that block's pages (cached per version), or a reader lesson built from the extracted pages. Research references are limited to the verified register; anything else is dropped.
- **Checking answers:** built-in rubrics (KNN neighbours and vote, numbers, key parts, and target vs translation) work offline. With the live tutor allowed, Claude marks the answer, with the built-in result as a hint; if Claude fails, the built-in checker marks it, or the attempt is kept as "saved, not marked" and a retry reuses it.
- **Concept map:** links course lessons to roadmap weeks as *same outcome* (a shared session), *introduction* (the roadmap week goes deeper) or *prerequisite* (a preparation activity). Keyword-only matches stay "suggested" until you approve them. Roadmap weeks show linked course evidence but are never ticked automatically.
- **Sessions:** one record per study session, linked to the material block, the programmes, the shared roadmap weeks and an optional flagship contribution. Totals count each session once. Saving twice in the same visit updates the same record.
- **Flagship contributions:** phrase table, label definitions, data-quality check, baseline, held-out set and error analysis. Each traces lesson → attempt → feedback → later version, and stays "Proposed" until there is an attempt or evidence.
- **Phrases** keep a correction history (spelling, meaning, usage), marked as your own notes awaiting speaker review.

### Where learning data lives

| Item | This device | Claude artifact (private to you) | In backups |
|---|---|---|---|
| Original file | IndexedDB | Artifact file store (`assets`) when you tick the option; it opens on your other devices | No (listed by name) |
| Extracted text | IndexedDB | `learn/pages/<file>-<chunk>` (chunks under 180 KB) | Yes |
| Generated lessons | IndexedDB | `learn/lessons/<id>` | Yes |
| Material records, tutor history, attempts | localStorage | `learn/mats/<id>`, `learn/tutor/<material>__<block>` | Yes |
| Course weeks | localStorage | `course` | Yes |

Pending writes are sent when the page is hidden or closed.

## 4. Data model (schema 2)

Documents: `settings`, `progress`, `studies`, `admissions` and `research`, plus one cloud document per contact (`crm/prospects/<id>`) and a `legacy` document. Every document carries `_updated`.

- **Plan item IDs** are stable: `ehugbo-ai-2026:w07:d3` (kinds: `s` skill, `d` drill, `t` task, `p` problem, `q` quiz, `c` challenge, `a` assessment, `v` deliverable, `n` network). Progress for a plan lives in `progress.plans[planId]`.
- **Materials** are stored as `progress.materials["<materialId>:<blockId>"]` with `state`, `answer`, `revealed`, `self`, `note`, `pages` and `feedback`, plus `progress.resume`.
- **Sessions** are stored in `progress.sessions[]` as `{date, mins, did, next, block}`.
- **Research** holds `projects`, `phrases` (the original is never overwritten; variants are kept separately), `evidence` and `compBChoice`.
- **Admissions** holds `apps[programmeId]` with `facts`, `deadline`, `tasks`, `due`, `referees`, `events`, `supervisors` and `sop`; plus `custom` programmes and the fintech `archive`.

## 5. Migration and sync

- **Versioned and repeatable.** The v1 (Fintech ML Ledger) data is copied to a `legacy` snapshot first: localStorage `ehugbo-planner-legacy` and the cloud `legacy` document. The original v1 key is never modified.
- **What is kept:** name, personal and profile data (direction-specific headline and interests are archived), Miva studies, and a customised routine. The old ~9-hour default routine is replaced by the recommended 6.75 hours.
- **What is not carried over:** old ticks, hours, streaks and shipped projects stay with the old plan. Old contacts are archived with their history, and the fintech supervisor pipeline is archived.
- **Sync rule:** for each document, the newest `_updated` wins, and ties go to the cloud. Migrated-but-unedited documents carry the stamp `1`, so any real edit wins.
- **Edge cases:**
  - An empty cloud never overwrites local data; local data is uploaded.
  - Edits made while loading or offline are kept and re-sent.
  - Deleted contacts become tombstones, so an older copy can't bring them back.
- **Import:**
  - The file is validated before anything changes.
  - Both v2 backups and old v1 backups are accepted; v1 files are migrated.
  - A restore point is kept before an import or an erase.

## 6. Privacy and Claude features

- **Artifact capabilities:** `db` (private per viewer), `user`, `downloads` and `sample`.
- **Polishing** (statement or message) first shows exactly what would be sent. It never includes email addresses, phone numbers, private phrases or recordings.
- **Exports:**
  - The backup and "export all phrases" exports are labelled private.
  - The public phrase export includes only phrases approved for public sharing.
- **Calendar:** Google Calendar links work everywhere. The .ics download (with Africa/Lagos `VTIMEZONE` and UTC deadline instants) needs the downloads capability or a local file.

## 7. Verified facts (6 Dec 2026)

See `research/verified_sources.md` and `.json`.
- **Verified:** 13 papers on arXiv, Masakhane, Deep Learning Indaba, Lanfrica, IgboAPI, Lelapa AI, Intron, David Adelani's McGill and Mila pages, and the Glottolog and Wikipedia entries for Afikpo and Ehugbo.
- **Not verified:** every mbzuai.ac.ae page returned HTTP 403 to automated access. As a result:
  - every MBZUAI admissions fact is unconfirmed, including the deadline lead
  - no MBZUAI faculty profile was checked

  These are marked *Needs verification* with official links.

## 8. Design

- Blue palette, Nunito Sans, a light theme and a full dark theme, rounded panels, sub-tabs and drawers that keep pages short.
- A bottom bar and More sheet on phones; visible focus outlines; reduced-motion support.
- The bank-card styling (chip, card number, "valid thru", coins) is replaced by a **study-session card** and research-themed SVG illustrations (book, waveform, nodes, document).

## 9. Tests

`app/tests/e2e.test.js` (Playwright, headless Chromium) covers:
- Lagos-midnight boundaries in four device time zones, before launch and after the plan ends.
- v1 migration with a double reload, locally and against a mocked cloud database: stale, newer and empty cloud cases.
- The Monday KNN flow.
- Validation of all 52 weeks.
- A diacritic phrase through edit, evidence, export and import, plus invalid and old backups.
- Finder → contact → draft → sent → reply → no further contact.
- Deadline display in UAE and Lagos time staying fixed after routine changes, in two device zones.
- CV wording for proposed vs evidenced projects, and exports.
- All 10 tabs and their sub-tabs on desktop and phone, in light and dark: no sideways scroll and no console errors.
- Keyboard focus, and the messages shown when a capability is unavailable.

## 10. Change history

Earlier commits built the Fintech ML Ledger (see git log). The commit "Transform into the Ẹhugbo AI Research Planner" introduced everything described above; the previous app's content files are kept in `app/legacy/`.
