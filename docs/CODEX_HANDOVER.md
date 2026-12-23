# IEFCL Recruitment Portal: handover brief for Codex

You are taking over an internal recruitment portal for **Indorama Eleme Fertilizer & Chemicals Ltd (IEFCL)**, Eleme,
Rivers State, Nigeria. It was built over about three months (September to November 2026) in conversation with the
owner, an HR/recruitment professional who is **not a software developer**. Read this whole brief before you change
anything. It tells you what exists, why it was built that way, what is unfinished, what is risky, and what the owner
wants next. The most important part for the next phase is section 9: why matching and scoring have been hard, and how
to rebuild them on structured job descriptions.

---

## 1. Ground rules (non-negotiable)

1. **Real personal data.** The owner's live database holds real recruitment data (candidates, staff, interview
   results). Never run `python manage.py seed_demo` on it. Never put databases, workbooks (`*.xlsx`), CVs, `media/`,
   backups, import reports, `.env` files or logs into version control, chat, tickets or test reports. Tests and
   experiments use fictional data only, in a separate database (`SQLITE_PATH`, `MEDIA_DIR`, `SQLITE_TEST_PATH`).
2. **The code must not live on GitHub any more.** It is a company application. The owner wants it in a company-controlled
   place that is not tied to one laptop and that the team and IEFCL IT can access (see section 10). Do not create
   GitHub repositories, gists or public links. The repository was public for a while in the past: assume its code (not
   its data, which was never committed) has been seen.
3. **Ask before anything irreversible or outward-facing:** moving real records to a new server, switching the team to a
   new deployment, buying or provisioning paid services, deleting data, sending e-mails to real people, enabling AI on
   real CVs. The owner approves each one explicitly.
4. **AI stays off for real CVs** until IEFCL's data-protection / IT / legal owner approves the provider and the data use.
   In code: real CVs reach an external AI only when `ANTHROPIC_API_KEY` is set **and** `AI_CV_PROCESSING_AUTHORISED=true`.
   Keep this two-key gate for any AI provider you add. Prefer on-premise models for anything that reads CVs.
5. **The owner is not a developer.** Explain in plain language, give Windows step-by-step instructions (Command Prompt,
   File Explorer), one action per step, and say what they should see. Keep the UI copy plain, specific and kind
   (British spelling is used throughout).
6. **Excel stays in use during the transition.** The team still records recruitment in Excel workbooks. The portal
   builds on that system; it must never make the team's existing workflow break or lose data.
7. **Every change is tested.** There are about 500 automated tests. Run them, add tests for what you change, and keep
   them passing. Fictional data only.

---

## 2. The organisation, the existing system, and why the portal exists

IEFCL's recruitment team (HR) runs hiring for many departments (production, maintenance, HSE, finance, ICT, sales and
marketing, procurement, HR and others) across company units (e.g. IFZ, IEPL, IPL, IFL in the workbooks). Hiring is
for **experienced hires** and **graduate trainees**. Community relations matter: candidates from the **host
community**, **pipeline community**, **jetty community** and **indirect** communities are tracked separately, as are
Niger Delta, other Nigerian states and outside Nigeria.

### What the team already uses (the "existing system" the portal builds on)

| Existing tool | What it holds | How the portal uses it |
|---|---|---|
| **Recruitment Master workbook** (Excel; recently a "Recruitment Master Weekly Report", possibly a new dated file each week; to be confirmed) | Manpower requisition tracker; interview records; CBT (computer-based test) results; staff list with retirement forecast | Linked; every save imported (only changed rows) |
| **CV dump workbook** | One row per CV received: name, phone, email, degree, discipline, source, state, LGA, NYSC, years, institution, class | Linked; becomes candidate profiles |
| **Website applications dump** ("Application Query Application Dump") | Applications from IEFCL's careers website with links to résumés | Linked; applicants matched to existing profiles carefully; résumés downloaded and stored as PDFs |
| **Folders of CVs** (emailed, scanned hard copies, agency CVs) | Files | Linked folders read automatically, or one-off uploads |
| **Recruitment mailbox** (Microsoft 365) | Emailed CVs | Read over IMAP every 15 minutes (`fetch_cv_emails`) when configured |
| **Microsoft Teams / Outlook** | Interviews, email | Portal generates calendar invites (.ics) and accepts a pasted Teams link (or creates a free Jitsi room); e-mail via SMTP when configured |

Recognised workbook sheets are found by their **column headings**, not sheet names (`core/workbook_import.py:
SHEET_SIGNATURES`):

* CV list: `name, phone number, email, degree, discipline, source`
* Requisition tracker: `req_ref, manpower required, department of requisitor, status`
* Interview records: `ref_id, name, panel category, remarks_query`
* CBT results: `surname, firstname, exam score, category`
* Staff list: `emp no, emp name, birth date, department`
* Website applications: `full name, email id, phone #, profile_link`

Requisition references look like `Req_901` (tracker) or `REQ-2026-0004` (portal-created).

### Why a portal

Excel cannot: score hundreds of CVs against a job, stop duplicate CVs, show the whole pipeline per vacancy, let a
department head approve a shortlist, schedule interviews with invites, collect panel scores, run offer approval,
track onboarding, or let several people work at once. The portal adds those, while the team keeps Excel until they
are ready to stop. The portal writes **"Portal updates.xlsx"** back next to the workbooks so Excel users see the
portal's latest state.

---

## 3. History (what was built, in order)

| Period | What was built |
|---|---|
| Late Sep 2026 | Django portal: requisitions with approvals, careers page, applications, CV reading, matching, interviews, evaluations, offers, medicals, onboarding, roles and permissions, demo data |
| Early Oct | Design system and living style guide (`/styleguide`); every screen restyled; drag-and-drop pipeline board; Windows launchers (`start-portal.bat`, `update-portal.bat`; the updater downloads the branch from GitHub through the signed-in browser) |
| Mid Oct | Import of the real recruitment workbooks (`import_workbooks`, `load-my-data.bat`); recruitment mailbox reader |
| Late Oct | Compulsory requisition details, job description review and publishing, candidate summaries emailed to departments, the **Excel link** (portal follows any number of workbooks) |
| Early Nov | Website applicants and résumés; host / pipeline / jetty communities and regional groups; applicants, current staff and former staff in one talent list; **Summary** wall dashboard where every figure matches the workbooks |
| 9–16 Nov | Hiring timeline; strict ATS-style matching with its working shown; reading job descriptions into requisitions; matching a batch of CVs to several vacancies; whole-folder upload; watched CV folder; exports (CVs as .zip, Excel/CSV, e-mail); years of experience from job dates; strict JD-based matching; CV intake that filters non-CVs and duplicates by itself; matches judged in stages with a "why" note; match page filters by date range, community and source |
| 26 Nov | **The upgrade** (branch `claude/portal-upgrade`): diagnosis, receipts and a background worker, workbook saves on screen within 2 s, live screens, linked folders from the CV intake page, a connector for PC folders, "Needs review" matching with version stamps and reviewer judgements, recruiter's Home, weekly workbooks, pilot deployment files, checked backups, handover documents |

The owner's requests along the way shaped the design. Recurring themes: **no manual checking of CVs**, **no
duplicates**, **understand the job description properly**, **explain every score**, **only real matches**, **filters
by date, community and source**, **Excel must keep working**, **share with the team without one PC**.

---

## 4. Where things stand

### Branches and installations

| Branch | Status |
|---|---|
| `claude/quirky-lovelace-sv5emz` | **Live.** Runs on the HR PC (Windows) with SQLite. `update-portal.bat` downloads this branch's zip from GitHub. |
| `claude/portal-upgrade` | **The upgrade, awaiting the owner's approval.** All tests pass. The owner was trying it on a copy of the data (trial folder with `PORTAL_REHEARSAL=true`). |
| `main` | An unrelated earlier application; ignore it. |

How the live install runs (Windows): `start-portal.bat` runs `migrate`, starts Django's development server on
`127.0.0.1:8000` (only that PC can open it), and in a minimised window the watcher (`sync_workbooks --watch`; on the
upgrade branch this starts the background worker). Data: `db.sqlite3` and `media/` in the portal folder, settings in
`.env` (the owner's live folder may have **no `.env`**, so defaults apply: DEBUG on, console e-mail, no AI).

### Feature inventory

* **Requisitions (vacancies):** raise (department), HR review, optional management approval, return for changes,
  publish to the careers page, job description reading ("Read the job description" fills fields), department
  candidate summaries (daily/weekly e-mail), notes thread, statuses `draft → submitted → (returned) →
  pending_management → approved → open → on_hold/filled/closed/cancelled`, hiring manager confirms requirements.
* **Candidates (talent database):** profiles from CVs, workbooks, website applications, referrals, careers page;
  sources `portal, referral, email, hard_copy, agency, internal, import`; community groups `host, pipeline, jetty,
  indirect, niger_delta, other_states, outside`; staff and former staff joined to profiles; documents (CV kept as
  received and as PDF), CBT results, interview records from Excel.
* **CV intake:** "Link a folder" (watched, every browser closed) and "Upload files once"; only CVs become profiles;
  duplicates recognised (same file, renamed copy, Word and PDF of one CV, same text); a newer CV updates the profile;
  "same person?" questions to HR; every file has a receipt and an outcome.
* **Matching:** per vacancy (all applicants, ranked, with "why"), and a match grid of many CVs × several vacancies
  with filters (dates, community, source, top N, score range, key requirements), batches so no CV is skipped,
  coverage counts, verdicts **Match / Needs review / Not a match**, reviewer judgements, optional AI check.
* **Pipeline:** stages `applied → shortlisted → interview → decision → documents → offer → medical → onboarding →
  hired`, drag-and-drop board, bulk shortlist/reject, eligibility decisions on a missed key requirement, hiring
  timeline per application.
* **Interviews and evaluation:** scheduling with .ics invites and Teams/Jitsi links, panel selection reports (paper-form
  rating legend), decisions; interview records imported from Excel.
* **Offers:** salary, management review when a candidate counters, offer letters; **medicals**; **onboarding**
  checklists; **document requirements**.
* **People views:** Summary (wall dashboard; every figure checked against the workbooks), My tasks, notifications,
  command palette search (Ctrl K), retirement forecast and alerts (staff list), referrals by employees.
* **Exports:** CVs (one or a .zip named after each candidate), basic list as Excel/CSV, e-mail from the portal.
* **Admin:** Django admin for departments, users and roles, job roles, skill tags and aliases.

### Roles (`accounts/models.py: User.Role`)

`hr_admin`, `recruiter` (hiring team), `hod` (head of department), `manager`, `interviewer`, `management`,
`onboarding`, `employee` (referrals). Permission helpers in `core/permissions.py` (`hr_required`, `role_required`,
`can_view_requisition`, `can_view_application`, `ensure`, `safe_next`). Departments see only their own vacancies.

---

## 5. Architecture

### Stack

Python 3.10+ (owner's PC runs 3.13), **Django 5.2**, SQLite on the PC (WAL mode and `transaction_mode=IMMEDIATE` on
the upgrade branch) or **PostgreSQL 16** on a server, server-rendered templates with a home-made design system
(`static/ds/ds.css`, `ds.js`, `app.js`, `live.js`, Lucide icons vendored), WhiteNoise for static files, gunicorn on a
server. Libraries: openpyxl and python-calamine (Excel), pypdfium2 (PDF text and rendering), python-docx (Word),
Pillow, pytesseract (OCR, optional), watchdog (folder events, optional), anthropic (optional AI), psycopg. LibreOffice
or Word converts old `.doc` files when present. No JavaScript framework; no build step.

### Django apps (about 26,000 lines of Python)

| App | Responsibility | Key files |
|---|---|---|
| `accounts` | User with role and department; sign-in | `models.py` |
| `careers` | Public careers pages and online applications | `views.py` |
| `requisitions` | Vacancies, approvals, JD reading, adverts, department summaries, rubric confirmation | `models.py` (`Requisition`, `JobRole`, `SkillTag`, `RequisitionNote`), `services.py`, `summary.py` |
| `candidates` | Profiles, CV parsing, intake, duplicates, regions, dates, experience, exports, match grid | `cv_parser.py`, `cv_details.py`, `cv_filter.py`, `intake.py`, `experience.py`, `regions.py`, `people.py`, `resumes.py`, `exports.py`, `views.py` |
| `pipeline` | Applications and stages, matching, JD criteria, interviews, evaluations, offers, onboarding, timeline, evaluation of the matcher | `matching.py`, `criteria.py`, `concepts.py`, `ranking.py`, `ai_assess.py`, `evaluation.py`, `services.py`, `models.py` |
| `core` | Departments, staff (`Employee`), notifications, summary, Excel link and import, CV folders, Portal updates.xlsx, backups, design system tags, AI client, Home's day view, edit-conflict helper | `workbook_import.py`, `excel_link.py`, `excel_updates.py`, `cv_folder.py`, `backup.py`, `ai.py`, `today.py`, `concurrency.py`, `templatetags/ds.py` |
| `intake` (upgrade) | Receipts, job queue, background worker, folder and workbook watching, live screens, connector API | `models.py`, `receive.py`, `process.py`, `queue.py`, `watch.py`, `worker.py`, `live.py`, `sync.py`, `views.py` |

### Main data model

`Requisition` (vacancy, requirements, JD, status, rubric confirmation) → `Application` (candidate × requisition: stage,
status, `match_score`, `match_grade`, `match_breakdown` JSON with verdict, evidence, versions; eligibility; AI
assessment) → `Interview`, `Evaluation`/`EvaluationScore`, `Offer`, `MedicalCheck`, `Onboarding`/`OnboardingTask`,
`Activity` (audit trail), `MatchReview` (a person's judgement with reason). `Candidate` (profile, parsed CV text,
`cv_digest`, work and education history, skills, region, source, `source_records` from Excel) → `CandidateDocument`,
`CBTResult`, `InterviewRecord`. `Employee` (staff list) linked to `Candidate`. `LinkedWorkbook`, `WatchedFolder`,
`FolderFile`, `PortalUpdatesFile`. Upgrade: `Receipt` (every file received, stored privately, with outcome),
`Job` (leased queue, fast and slow lanes), `Worker` (heartbeat, single input holder), `LiveTopic` (change counters),
`Connector` (PC sending folders; token stored hashed).

### Processes (upgrade branch)

* **web**: Django (runserver on the PC, gunicorn on a server).
* **worker** (`python manage.py run_worker`): threads for workbooks (stat poll every 0.25 s), folders (every 30 s and
  on change events), fast lane (CVs, workbook saves), slow lane (OCR, AI, re-assessment), upkeep (heartbeat, job
  recovery, Portal updates.xlsx, résumé downloads, tidying stored copies, queueing out-of-date assessments). Only one
  worker reads the live inputs. `sync_workbooks --watch` is an alias.
* **scheduler** (server): reminders, department summaries, mailbox, retirement alerts, nightly checked backup.

### Key flows

1. **Workbook save:** watcher sees a complete .xlsx → stores a copy + `Receipt` + `Job` → importer reads with calamine,
   compares row fingerprints, imports only changed rows (`WorkbookImporter(incremental=True)`), keeps portal-owned
   fields, holds uncertain identities → commit raises live counters → open screens refetch and swap. Measured on
   fictional 5,000-row workbooks: 120/120 under 2 s, median 0.84 s.
2. **CV file (folder, upload, connector, mailbox):** receipt first → text extraction (PDF/Word/text; OCR deferred to the
   slow lane) → CV filter (not a CV: cover letter, certificate, NYSC, WAEC, ID, JD…) → duplicates (sha256, `cv_digest`,
   similar text) → identity (email/phone; differing names go to "same person?") → profile created or updated →
   application created if the source has a vacancy → scored.
3. **Match:** `compute_match(requisition, candidate)` → requirement screens → JD criteria judged job by job →
   weighted score → staged verdict → "why" note; stored on the application with version stamps.
4. **Live screens:** pages mark `<main data-live="topics">`; `static/ds/live.js` polls `/intake/live/` (counters only, staff
   only) and swaps the region, keeping unsaved edits.

### Configuration (`config/settings.py`, read from `.env`)

Django: `DJANGO_DEBUG` (default true!), `DJANGO_SECRET_KEY` (placeholder refused when DEBUG is off),
`DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS`, `SITE_URL`, `TIME_ZONE` (Africa/Lagos), `SECURE_COOKIES`,
`SECURE_HSTS_SECONDS`. Database: `POSTGRES_DB/USER/PASSWORD/HOST/PORT` (else SQLite at `SQLITE_PATH`), `MEDIA_DIR`,
`SQLITE_TEST_PATH`. Mail: `EMAIL_*`, `DEFAULT_FROM_EMAIL`, `CV_INBOX_*`. AI: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`,
`AI_ENABLED`, `AI_SERVER_FALLBACK`, `AI_MATCH_ASSESSMENT`, `AI_CV_PROCESSING_AUTHORISED`. OCR/conversion:
`TESSERACT_CMD`, `LIBREOFFICE_PATH`. Worker: `WORKBOOK_POLL_SECONDS`, `WORKBOOK_STABLE_SECONDS`,
`WORKBOOK_RECHECK_SECONDS`, `CV_FOLDER_SECONDS`, `CV_STABLE_SECONDS`, `WORKER_NAME`, `WORKER_OFFLINE_SECONDS`,
`CONNECTOR_OFFLINE_SECONDS`, `PORTAL_INPUTS_ENABLED`, `PORTAL_INPUT_ROOTS`, `LIVE_POLL_MS`, `RECEIPT_KEEP_DAYS`,
`PORTAL_UPDATES_PATH`, `PORTAL_REHEARSAL` (copy for trying things: no e-mail, no AI, no live inputs). Rules:
`RETIREMENT_AGE`, `RETIREMENT_MAX_SERVICE_YEARS`, `RETIREMENT_ALERT_MONTHS`, `MATCH_MIN_SCORE` (70),
`MATCH_MIN_REQUIRED_SKILLS_PERCENT` (50), `AUTO_SHORTLIST_THRESHOLD`, `HND_EQUIVALENT_TO_BSC`,
`EXPERIENCE_COUNTS_NYSC`, `TRAINEE_REQUIRES_MEDICALS`, `OFFER_VALIDITY_DAYS`, `MEETING_ROOM_BASE_URL`,
`SUMMARY_EMAIL_HOUR`, `MAX_UPLOAD_MB`. Branding: `COMPANY_*`, `PORTAL_NAME`.

### Management commands

`import_workbooks` (first full load), `sync_workbooks` (one pass; `--link`, `--list`, `--unlink`, `--now`, `--watch`),
`run_worker`, `fetch_cv_emails`, `fetch_resumes`, `send_reminders`, `send_department_summaries`,
`send_retirement_alerts`, `recalculate_experience`, `tidy_duplicate_cvs`, `reset_password`, `portal_backup [--verify]`,
`portal_restore`, `match_evaluation blind|evidence|report`, `seed_demo` (fictional demo only).

### Windows scripts (owner's PC)

`start-portal.bat`, `update-portal.bat` (downloads from GitHub: **must be changed when the code moves**),
`link-excel.bat`, `load-my-data.bat`, `load-resumes.bat`, `reset-password.bat`, `portal-connector.bat`.

### Documents already in the repository

`README.md` (features, setup, configuration), `docs/upgrade/DIAGNOSIS.md` (how the portal worked before the upgrade),
`docs/upgrade/STATUS.md` (what the upgrade built and tested), `docs/upgrade/HANDOVER.md` (sources, field ownership,
worker, backups, moving to a server, rollback, hosting), `CLAUDE.md` (owner's open items), `deploy/pilot/`
(production compose, Caddyfile, env example).

---

## 6. Field ownership between Excel and the portal

| Field | Owner | On a workbook save |
|---|---|---|
| Requisition reference, title, department, positions, coordinator, requester, dates | Excel | follows Excel |
| Requisition status | both | follows Excel only when the tracker's Status cell changes (closing or re-opening) |
| Minimum qualification | portal once set | kept |
| JD, required/preferred skills, courses, tools, certifications | portal (hiring manager confirms) | not touched |
| Candidate names and contacts | first source | filled when empty; hand corrections kept |
| Interview records, CBT results | Excel | added or updated by event (person + date + panel/test) |
| Stages, statuses, notes, eligibility, match judgements | portal | never changed by a save |
| Rows deleted in Excel | — | stay in the portal |

Uncertain identities (same email, different date of birth or name) are **held**, never merged on a guess. A save that
lost a sheet or changed headings is refused; the last good data stays.

---

## 7. Security and privacy

### In place

* Role-based access everywhere; departments see their own vacancies; CV and document downloads go through
  permission-checked views; `media/` is never served publicly (not by Django, not by Caddy).
* CSRF on all forms; `safe_next` prevents open redirects; the connector API uses a bearer token stored only as a
  SHA-256 hash; the live endpoint returns counters only and only to signed-in staff.
* With DEBUG off: secure, HttpOnly cookies, HSTS, nosniff, `X-Frame-Options: DENY`, placeholder secret key refused.
* AI gated by two settings; rehearsal mode disables e-mail, AI and live inputs.
* Backups (`portal_backup`) contain everything, are checked by restoring them, and must be kept in private storage.
* Edit conflicts: a record saved by someone else meanwhile is not silently overwritten.
* `.gitignore` excludes databases, workbooks, media, backups, import reports, `.env`.

### Gaps to address

* The live install runs Django's **development server** with **DEBUG on by default**, on one PC. Not acceptable for
  team use; the pilot (`deploy/pilot`) fixes this once IT hosts it.
* No Microsoft 365 / Entra ID single sign-on and no MFA; staff have portal passwords. No login rate limiting or
  lockout. The Django admin is reachable by any superuser at `/admin/`.
* No data-retention or deletion policy implemented (Nigeria Data Protection Act 2023: purpose, minimisation,
  retention, data-subject requests). Needed before scale: retention periods for unsuccessful candidates, a way to
  export or erase one person's data, a record of processing.
* Uploaded files are parsed by PDF/Word/image libraries: keep them patched; consider parsing in a sandboxed worker.
* `Activity` is an audit trail of business events, not a security log (no record of who viewed which CV).
* The repository was public at one point (no secrets or data were committed; run a secret scan before moving it anyway).

---

## 8. Constraints and known limitations

* Owner's machine is Windows; Python virtual environment in the portal folder; long OneDrive paths break `pip install`.
* Not yet hosted: only the HR PC can open the live portal. IEFCL IT has not yet been engaged.
* SMTP not configured: e-mails print in the console. Mailbox (IMAP) not configured.
* AI: tested only with mocked responses; not authorised for real CVs.
* OCR: without Tesseract (or AI), scanned CVs and photos are left out as "could not be read".
* Excel-loaded profiles often have **no CV text** (only tracker fields), so their role cannot be judged (Needs review).
* The authoritative workbook is unconfirmed (one file vs a new dated file each week; who saves it; where it lives).
* The 2-second update target was measured on fictional data and runserver/gunicorn in a container, not on the real
  share or the real file sizes.
* The connector program was tested on Linux only. The pilot Docker setup was written but not started (no Docker
  where it was built). Usability with two real recruiters has not been tested.
* Not built: Microsoft Teams meeting creation (Graph), Microsoft 365 sign-in, retirement policy confirmation
  (`RETIREMENT_AGE`, `RETIREMENT_MAX_SERVICE_YEARS` assumptions: 60 years of age or 35 of service for rows without
  the sheet's own figures).

---

## 9. Matching and scoring: why it has been a problem, and how to fix it

The owner wants **almost perfect matching that needs very little manual checking**. Be honest with them: no matcher
is perfect, but a well-structured job description, a well-structured CV profile, and a staged, evidence-based
judgement can make the portal right most of the time, explain itself every time, and send only genuinely uncertain
cases to a person. That is the target.

### 9.1 How it works today (matcher version 7, `pipeline/matching.py`, `pipeline/criteria.py`, `pipeline/concepts.py`)

1. **Requirement screens** from the requisition's structured fields: minimum qualification, class of degree, accepted
   courses (with related-course credit 0.6), NYSC, minimum years, required skills (at least 50 % found). Each is met,
   not met, or unknown (not stated in the CV).
2. **JD criteria**: `criteria.py` parses the free-text job description into criteria (`Criterion`: kind experience /
   knowledge / duty, subject, functions, settings, keywords, years, preferred, core) using headings, bullets and
   regular expressions (`EXPERIENCE_RE`, `YEARS_RE`, `PREFERRED_RE`, `SOFT_RE`, `PERSONAL_RE`, …).
3. **CV jobs**: the CV is split into jobs (title, employer, dates, duties); each job gets a **function** (kind of work:
   sales, accounting, HR, maintenance…) and a **setting** (kind of business: industrial/B2B, manufacturing, chemicals,
   fertilizer, oil and gas, FMCG/retail, banking…) from hand-maintained lists in `concepts.py`.
4. Each JD criterion is judged **job by job** (function × setting × keywords × years in relevant jobs only); duties are
   matched through concept groups (synonyms such as client/customer/key account).
5. **Weighted score** (experienced: JD 25, skills 20, experience 15, relevance 10, tools 8, course 8, education 7,
   certifications 7; trainee weights favour education and course). Grades A ≥ 85, B ≥ 70, C ≥ 55, D.
6. **Staged verdict**: Requirements → The role (at least half of what the JD asks shown; duties shown) → Overall
   (score ≥ `MATCH_MIN_SCORE`, 70). Never a Match while a stage is unjudged or evidence missing (Needs review).
7. Optional **AI assessment** (`ai_assess.py`) judges each JD requirement with evidence, replacing the rules' verdicts
   while the JD and CV are unchanged.
8. Each result stores versions (matcher, CV, JD, rubric); reviewers' judgements (`MatchReview`) stand over it.

### 9.2 Why it has been hard (root causes, in order of impact)

1. **Job descriptions are free text with no consistent structure.** Some are a title only; others mix purpose,
   duties, requirements, personal attributes and company boilerplate. Must-haves and nice-to-haves are not labelled
   ("preferably", "an advantage", "is a plus" appear mid-sentence). Years are written many ways ("3–5 years",
   "minimum of 5 years' cognate experience"). The parser has to *guess* which line is a must-have, a duty, a soft
   skill or noise, and every guess that is wrong flows straight into the score. This is the single biggest cause of
   bad matches.
2. **The structured requirement fields are often empty or thin.** Vacancies loaded from the Excel tracker have
   references, titles and departments but no skills, courses or JD; some had no requirements at all and everyone
   scored the same (now "not scored"). A score built on one or two fields is noise.
3. **Vocabulary mismatch.** The same work is written differently in JDs and CVs ("industrial sales" vs "sold urea to
   blenders and distributors"; "reconciled the ledger" vs "account reconciliation"). Pure keyword matching gives false
   negatives (different words) and false positives (a word appears in a skills list but no job used it). The
   concept, function and setting lists in `concepts.py` help but are hand-made and incomplete; every new role
   family needs new entries.
4. **Context changes meaning.** Sales in a supermarket is not industrial B2B sales; accounting work transfers across
   industries; maintenance in a fertilizer plant transfers to petrochemicals but not to a bank. The matcher must judge
   *transferability*, not just presence, and the rules for that live only in people's heads.
5. **CVs are messy.** Two-column PDFs, tables, text boxes, scans and phone photos; dates in many formats, "till date",
   overlapping jobs, NYSC and SIWES; names in different orders. Years of experience are computed from job dates
   (earliest start to latest end, gaps left out, NYSC counted by default) and are wrong when dates are missing.
6. **Missing information was treated as failure.** A CV that does not mention the class of degree or NYSC is not the
   same as one that shows the wrong degree. Earlier versions mixed the two, and a single number hid why. (Fixed in
   v7 with three verdicts, but the underlying data gaps remain.)
7. **Profiles with no CV text.** Thousands of profiles came from the Excel CV list (fields, no CV). Their role cannot be
   judged; they land in Needs review until a CV arrives.
8. **No ground truth and no feedback loop.** The thresholds (70, 50 %, 0.5) and weights were set by judgement, never
   calibrated against real hiring outcomes. Reviewers' overrides are recorded but not yet used to improve the rules.
9. **Earlier defects (fixed):** a Match was awarded when the role was "not judged"; one missing requirement zeroed
   the score; the match page silently considered only the newest day of CVs and at most 1,000 of them; Excel-loaded
   people were excluded by default.
10. **AI is off.** The semantic judgement that would close most of the vocabulary and context gaps is not authorised
    for real CVs yet, and has never been tested live.

### 9.3 The fix: structure the job description as a rubric, then judge evidence against it

**Principle:** do not ask the matcher to *understand* a free-text JD at match time. Capture the hiring manager's intent
once, as structured, confirmed requirements, and judge every CV against that, requirement by requirement, with
evidence. Free text stays for the advert; the rubric drives matching.

#### A. The structured job description (what HR fills in per vacancy, with help from a template per role family)

| Section | What it holds | Example (Industrial Sales Officer) |
|---|---|---|
| **Role identity** | Function, level, track (experienced / trainee), role family | Function: sales; level: officer; track: experienced; family: Sales & Marketing |
| **Setting** | The kind of business experience must come from, and what counts as equivalent or does not count | Industrial / B2B selling of chemicals, fertilizer, cement, petrochemicals, building materials to manufacturers, distributors or corporate buyers. **Does not count:** retail, supermarket, FMCG shop-floor, bank sales, insurance agency |
| **Knock-out requirements** (all must be met or the candidate is Not a match) | Measurable, few (2–5) | B.Sc/HND in Marketing, Business Admin, Economics or Chemistry/Chemical Engineering; NYSC completed or exempted |
| **Essential experience** | Function + setting + minimum years, counted from dated jobs only | 3+ years in industrial/B2B sales (as defined above) |
| **Essential duties** (5–8 short verb + object lines, each a thing the CV must show done in a job) | Concrete, observable | Managed distributor or key accounts; met monthly or quarterly sales targets; negotiated prices or contracts with business customers; prepared sales reports and forecasts; developed new territories or customers |
| **Preferred** (ranking only, never exclusion) | Nice-to-haves | Fertilizer or agro-chemicals market knowledge; South-South territory; CRM/SAP SD; MBA |
| **Skills and tools** | Each with accepted equivalents | Microsoft Excel (= MS Excel, spreadsheets); SAP SD (= SAP Sales & Distribution) |
| **Certifications / licences** | Exact, with equivalents | NIMN or CIM (preferred) |
| **Equivalents table** | Courses, titles and terms the hiring manager accepts as the same | "Key account officer", "business development executive (B2B)", "territory sales manager" = sales roles |
| **Evidence rule** | Where evidence must come from | Experience and duties only from jobs with dates; a skills list alone is weak evidence |
| **Not judged** (kept out of matching on purpose) | Fairness and policy | Age, sex, religion, ethnicity, state of origin, marital status, photos, community category, source. Community preference is applied **after** matching, as an HR filter, never in the score |
| **Sign-off** | Hiring manager confirms; any change re-opens confirmation and re-queues assessment | Already built (`rubric_confirmed_*`) |

Build this as data, not text: e.g. `RoleProfile` (function, level, track, settings_in, settings_out) and `Requirement`
rows (`kind`: qualification / discipline / experience / duty / skill / tool / certification / licence / other;
`importance`: knock-out / essential / preferred; `threshold` (years, level, class); `equivalents` (list);
`evidence` (from dated jobs / anywhere / document); `weight`; `confirmed_by`). Provide **role-family templates**
(sales, engineering/maintenance, production/operations, HSE, finance/accounts, HR, procurement/supply chain, ICT,
quality/laboratory, graduate trainee) with suggested requirements, duties and equivalents, so HR edits rather than
writes from scratch. Let HR paste an existing JD and have the portal **propose** the rubric (rules today, a local or
authorised AI model later) for the hiring manager to correct and confirm. Keep the current free-text fields as the
source for the advert.

#### B. The structured CV profile (built once per CV, reused for every vacancy)

Jobs (title, employer, start, end, duties as separate lines, inferred function and setting with confidence),
education (qualification, discipline, institution, class, year), certifications, NYSC, skills and tools (and whether
each appears in a job or only in a list), total and relevant years, parse quality (text-based, OCR, AI; fields
missing). Show the profile on the candidate page so HR can correct it once (corrections are kept and re-used).

#### C. The matching logic (staged, evidence first)

1. **Knock-outs**: each is met / not met / unknown, with the CV line as evidence. Any *not met* → **Not a match**.
   Any *unknown* → **Needs review** (with what to ask the candidate), unless policy says unknown counts as not met.
2. **Essential experience**: sum the months of jobs whose function and setting satisfy the requirement (equivalents
   included, exclusions applied, overlaps merged, NYSC per policy). Below threshold → Not a match, with the jobs listed.
3. **Essential duties**: for each duty line, find the best matching job bullet. Use **semantic similarity** so
   different wording still matches, with a minimum similarity and a requirement that the bullet belongs to a relevant
   job. Store the bullet as evidence. Fewer than, say, 60 % of essential duties shown → Not a match; ambiguous →
   Needs review.
4. **Preferred items** add to a **ranking score among the matches only**; they never exclude.
5. **Verdict**: Match (all knock-outs and essentials met with evidence), Needs review (only unknowns or low-confidence
   evidence), Not a match (a shown failure). Every judgement cites the requirement and the CV evidence (job, dates,
   line).
6. **Ranking within Match**: years of relevant experience beyond the minimum, duties coverage, preferred items,
   recency of relevant work.

For the semantic step, prefer an **on-premise** option first so CVs never leave IEFCL: a small sentence-embedding
model (for example from the sentence-transformers family) running in the worker on the server, with the
concept/synonym lists kept as a fallback and as explanations. An external LLM can then be added for the hardest
judgements (transferability, ambiguous duties), with a strict JSON schema, citations to CV lines, and the existing
two-key gate, only after IEFCL's approval.

#### D. Calibrate against reality

* **Ground truth already exists**: the interview records and outcomes in the Excel workbooks (selected, rejected, on
  hold, onboarded) say which applicants the panels judged good. Use past vacancies to check: do selected candidates
  come out as Match and near the top? Which rejected ones would the matcher have called Match, and why?
* Use the built-in blind review (`match_evaluation blind|evidence|report`) on 3–5 real vacancies with hiring managers.
* Track, per vacancy and overall: share of interview-worthy candidates in the top 10, approved candidates missed,
  evidence lines judged wrong, the share of Needs review (should fall as rubrics and profiles improve), time to
  shortlist. Set targets with the owner before tuning.
* Feed every reviewer override back: a duty wrongly judged becomes a new equivalent or concept; a setting wrongly
  excluded becomes an explicit inclusion. Version the rubric and the matcher; re-assess automatically (already built).

---

## 10. Where the code and the app should live (not GitHub)

The owner wants: not GitHub; not tied to one laptop; easy to show progress to the team during the project; easy to
hand to IEFCL IT at the end.

### Recommendation

1. **Code: a private repository in IEFCL's own Microsoft tenant, e.g. Azure DevOps Repos** (IEFCL already uses
   Microsoft 365, so access uses company accounts, IT can take ownership, and Boards can track progress). If IEFCL IT
   prefers, a company-hosted GitLab or Gitea server is an equally good choice. Ask IT which they want; do not decide
   for them.
2. **Moving the code** (owner and IT do this, with your step-by-step help): create the empty private repository;
   from a clone of the current one run `git clone --mirror <current-url>` and `git push --mirror <new-url>` so all
   branches and history move; check both branches are there; then the owner decides what to do with the GitHub
   copy (make it private or delete it; deletion is irreversible, so only after the new one is checked).
   **Update `update-portal.bat`**, which downloads from GitHub today.
3. **Working with Codex:** work on a local clone (Codex CLI or the IDE extension work in a local folder, with any Git
   host). If a cloud feature asks for a GitHub connection, do not use it for this project.
4. **Environments:**
   * *Development*: a developer's machine with fictional data (`seed_demo` in its own database).
   * *Demo / staging*: a shared server URL (company network or company cloud subscription) with **fictional data**,
     updated as work progresses, so the owner can show the team progress any time, from any device.
   * *Pilot / production*: the IT-hosted server (`deploy/pilot`: Caddy HTTPS, gunicorn, worker, scheduler,
     PostgreSQL, private media, nightly checked backups) with real data, after the owner's approval and a rehearsed,
     checked move (`portal_backup --verify`, `portal_restore`, `docs/upgrade/HANDOVER.md` section 5).
5. **Sharing progress:** a short status page or board (Azure Boards, or a page on the team's SharePoint/Teams) kept
   current with what changed, what to try on the demo URL, and what needs a decision.

---

## 11. Decisions and inputs still needed (and from whom)

| Item | Owner of the decision |
|---|---|
| Approve the upgrade branch for the HR PC; approve moving records to a server; approve switching the team | Portal owner |
| Where the code repository lives (Azure DevOps, company GitLab) and who administers it | IEFCL IT with the owner |
| Hosting: server, intranet address, certificate, shared folders, SMTP, mailbox, backups storage | IEFCL IT |
| The authoritative workbook: location, one file or weekly files, who saves it | Recruitment team |
| AI for real CVs: provider and data use | IEFCL data-protection / IT / legal |
| Retirement policy for staff rows without age or years to retirement | HR |
| Rubrics per vacancy; blind review of matching | Hiring managers |
| Microsoft 365 sign-in and Teams meeting creation | IEFCL IT (app registration in Entra ID) |
| Data retention periods and erasure process | Data-protection owner |

---

## 12. Suggested roadmap

1. Move the code to the company repository; fix `update-portal.bat`; add CI (tests on every push) there.
2. Help IT stand up the demo server (fictional data) and then the pilot (`deploy/pilot`); rehearse and check the move.
3. **Structured JD rubric** (section 9.3 A): data model, role-family templates, "propose from pasted JD", hiring
   manager confirmation; migrate existing requisitions (suggest rubrics, HR confirms).
4. **Structured CV profile** review and correction screen (9.3 B).
5. **Matcher v8** on rubrics with evidence-first staged logic and on-premise semantic similarity (9.3 C); keep v7 for
   comparison; calibrate on historical interview outcomes and blind reviews (9.3 D).
6. Security: Microsoft 365 sign-in (Entra ID) with MFA, login throttling, view audit for CVs, retention and erasure.
7. Teams meeting creation through Microsoft Graph; SMTP and mailbox go-live.
8. Usability test with two recruiters; tune Home and the CV intake page from what they find.

---

## 13. How to work in this repository

```bash
python -m venv .venv && .venv/bin/pip install -r requirements.txt      # Windows: .venv\Scripts\...
export SQLITE_PATH=/tmp/dev.sqlite3 MEDIA_DIR=/tmp/dev-media           # never the owner's database
python manage.py migrate && python manage.py seed_demo                 # fictional demo data
python manage.py runserver                                             # and, in another shell: python manage.py run_worker
python manage.py test                                                  # about 500 tests; SQLITE_TEST_PATH picks the test DB file
python tools/live_benchmark.py --saves 30                              # save-to-screen latency on fictional data
```

Conventions: server-rendered Django templates on the design system (`templates/ds/`, `static/ds/`, `/styleguide`);
plain-language copy that says what happened and what to do next; every background step leaves a visible outcome;
nothing that HR typed is overwritten by an import; migrations must be reversible or additive; tests for every
behaviour change; demo and test data are fictional.

## 14. Glossary

* **Requisition / vacancy / role**: a request to hire for a position. **Req_901**: tracker reference.
* **CBT**: computer-based test taken by applicants. **NYSC**: Nigeria's one-year National Youth Service (completed or
  exempted is often required). **SIWES**: student industrial attachment (not work experience). **HND / B.Sc / OND**:
  Nigerian qualifications (HND may or may not equal a B.Sc: `HND_EQUIVALENT_TO_BSC`). **Class of degree**: first
  class, second class upper/lower, third.
* **Host / pipeline / jetty / indirect communities**: communities around IEFCL's plant, pipeline and jetty, given
  attention in recruitment. Used as a filter, never in the merit score.
* **Receipt**: the portal's record of a file it received, with its outcome. **Worker**: the background process.
  **Needs review**: the matcher cannot decide without a person (evidence missing or unclear).
