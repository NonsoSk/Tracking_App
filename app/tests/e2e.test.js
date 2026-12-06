/* End-to-end tests for the Ẹhugbo AI Research Planner (§11).
 * Run: cd app && python3 -m http.server 8765 & node tests/e2e.test.js
 * Uses the globally installed Playwright and headless Chromium. */
const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");
const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));
const BASE = process.env.BASE || "http://localhost:8765/index.html";
const OUT = process.env.OUT || path.join(__dirname, "out");
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const results = [];
function ok(cond, name, extra) {
  if (cond) { pass++; results.push("PASS " + name); } else { fail++; results.push("FAIL " + name + (extra ? " :: " + extra : "")); }
}

// A stand-in for the Claude artifact runtime: db + user, backed by localStorage so it survives reloads.
const MOCK_CLOUD = `
  (() => {
    const K = "__mockcloud";
    const load = () => JSON.parse(localStorage.getItem(K) || "{}");
    const save = (o) => localStorage.setItem(K, JSON.stringify(o));
    const db = {
      doc(p) { return {
        async get() { const o = load(); return { exists: p in o, data: () => JSON.parse(JSON.stringify(o[p])) }; },
        async set(v) { const o = load(); o[p] = JSON.parse(JSON.stringify(v)); save(o); window.__writes = (window.__writes || 0) + 1; },
        async delete() { const o = load(); delete o[p]; save(o); },
      }; },
      collection(p) { return { async get() { const o = load(); const docs = Object.keys(o).filter((k) => k.startsWith(p + "/") && !k.slice(p.length + 1).includes("/")).map((k) => ({ id: k.slice(p.length + 1), data: () => JSON.parse(JSON.stringify(o[k])) })); return { empty: !docs.length, docs }; } }; },
    };
    window.claude = { use: async (name) => {
      if (name === "db") return db;
      if (name === "user") return { id: async () => "u1" };
      throw Object.assign(new Error("not granted"), { code: "not_granted" });
    } };
  })();`;

const V1 = {
  settings: { name: "Emmanuel", startDate: "2026-09-22", oneLiner: "x", routine: [
    { day: 1, start: "19:00", mins: 60, label: "a" }, { day: 2, start: "19:00", mins: 60, label: "b" }, { day: 3, start: "19:00", mins: 60, label: "c" },
    { day: 4, start: "19:00", mins: 60, label: "d" }, { day: 6, start: "10:00", mins: 180, label: "e" }, { day: 0, start: "16:00", mins: 120, label: "f" }] },
  progress: { checks: { w1s0: true, w1s1: true, w2d0: true, p1shipped: true }, hours: { 1: 9, 2: 8 }, notes: { 1: "old note" }, activity: { "2026-09-23": 3 }, exam: {}, projects: {} },
  studies: { semesterEnd: "2027-01-30", courses: [{ id: "c1", name: "Statistics" }], classes: [{ id: "k1", course: "c1", day: 2, start: "10:00", end: "12:00" }], deadlines: [{ id: "d1", title: "Stats assignment", course: "c1", type: "Assignment", due: "2026-12-08", done: false }] },
  admissions: { profile: { fullName: "Emmanuel Hyacinth Ibe", email: "me@example.com", interests: "fintech credit risk", headline: "Fintech", targetDegree: "PhD", experience: [{ role: "Data Analyst", org: "Org", dates: "2020–", bullets: "Excel" }] }, recs: { s1: { status: "emailed", idea: "fraud" } }, custom: [], sprint: {} },
  prospects: { pA: { id: "pA", name: "Old Fintech Mentor", stage: "messaged", engagements: [], history: [{ stage: "identified", d: "2026-09-25" }] } },
};

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ timezoneId: opts.tz || "Africa/Lagos", viewport: opts.viewport || { width: 1280, height: 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, colorScheme: opts.scheme || "light", acceptDownloads: true });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") page.errors.push("console: " + m.text()); });
  if (opts.at) await page.clock.setFixedTime(new Date(opts.at));
  if (opts.cloud) await ctx.addInitScript(MOCK_CLOUD);
  if (opts.seed) await ctx.addInitScript((seed) => { if (!sessionStorage.getItem("__seeded")) { Object.entries(seed).forEach(([k, v]) => localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v))); sessionStorage.setItem("__seeded", "1"); } }, opts.seed);
  await page.goto(BASE);
  await page.waitForTimeout(opts.cloud ? 1600 : 500);
  return { ctx, page };
}
const click = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error("missing " + s); el.click(); }, sel);
const text = (page) => page.evaluate(() => document.querySelector("#view").textContent.replace(/\s+/g, " "));
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("ehugbo-planner-v2")));
const cloud = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("__mockcloud") || "{}"));

(async () => {
  const browser = await chromium.launch();

  // ---- 1. Date boundaries at Lagos midnight, across device time zones ----
  const cases = [
    ["2026-12-06T23:59:00+01:00", 0, "2026-12-06"], ["2026-12-07T00:00:00+01:00", 1, "2026-12-07"], ["2026-12-13T23:59:00+01:00", 1, "2026-12-13"],
    ["2026-12-14T00:00:00+01:00", 2, "2026-12-14"], ["2027-11-29T00:00:00+01:00", 52, "2027-11-29"], ["2027-12-05T23:59:00+01:00", 52, "2027-12-05"], ["2027-12-06T00:00:00+01:00", 53, "2027-12-06"],
  ];
  for (const tz of ["Africa/Lagos", "America/Los_Angeles", "Pacific/Kiritimati", "Asia/Dubai"]) {
    for (const [at, wk, day] of cases) {
      const { ctx, page } = await newPage(browser, { tz, at });
      const r = await page.evaluate(() => ({ w: window.__planner.weekNow(), t: window.__planner.today() }));
      ok(r.w === wk && r.t === day, `clock ${tz} ${at} -> week ${wk}, ${day}`, JSON.stringify(r));
      if (tz === "Pacific/Kiritimati" && wk === 0) { const tx = await text(page); ok(tx.includes("Starts Monday, 7 December"), "pre-launch banner shows 'Starts Monday, 7 December'"); }
      if (tz === "America/Los_Angeles" && wk === 53) { const tx = await text(page); ok(/programme period ended on 5 December 2027/.test(tx) && /Completion is what you finished/.test(tx), "post-plan state separates period end from completion"); }
      if (tz === "Africa/Lagos" && wk === 2) { const tx = await page.evaluate(() => document.querySelector("#sidefoot").innerText); ok(tx.includes("Week 2 of 52"), "sidebar label agrees with Today (week 2)"); }
      await ctx.close();
    }
  }

  // ---- 2. Returning user: v1 data migrates once; double reload is stable; old start date ignored ----
  {
    const { ctx, page } = await newPage(browser, { at: "2026-12-07T09:00:00+01:00", seed: { "fintech-ml-ledger-v1": V1 } });
    const d1 = await stored(page);
    ok(d1.settings.schema === 2 && d1.settings.planId === "ehugbo-ai-2026", "migrated to schema 2 with stable plan id");
    ok(await page.evaluate(() => window.__planner.weekNow()) === 1, "old September start date does not override the plan (week 1 on 7 Dec)");
    ok(Object.keys(d1.progress.plans["ehugbo-ai-2026"].checks).length === 0, "old ticks do not count in the new plan");
    ok(d1.prospects.pA && d1.prospects.pA.archived === true && d1.prospects.pA.legacyStage === "messaged", "old contact archived with its history");
    ok(d1.admissions.profile.email === "me@example.com" && d1.admissions.profile.experience.length === 1, "personal info and experience preserved");
    ok(d1.admissions.profile.interests !== "fintech credit risk" && d1.admissions.archive.profileDirection.interests === "fintech credit risk", "fintech interests archived, not active");
    ok(d1.studies.courses.length === 1 && d1.studies.deadlines.length === 1, "Miva studies preserved");
    ok(d1.settings.routineCustom === false && d1.settings.routine.reduce((a, r) => a + r.mins, 0) === 405, "unchanged old 9-hour routine replaced by the recommended one");
    const leg = await page.evaluate(() => JSON.parse(localStorage.getItem("ehugbo-planner-legacy")));
    ok(leg && leg.data.progress.hours[1] === 9 && leg.data.settings.startDate === "2026-09-22", "legacy snapshot kept and exportable");
    ok(await page.evaluate(() => !!localStorage.getItem("fintech-ml-ledger-v1")), "original v1 copy left untouched for recovery");
    await page.reload(); await page.waitForTimeout(400);
    await page.reload(); await page.waitForTimeout(400);
    const d3 = await stored(page);
    const strip = (d) => JSON.stringify(d);
    ok(strip(d1) === strip(d3), "double reload leaves the migrated data identical");
    ok(Object.keys(d3.prospects).length === 1, "no duplicated contacts after reloads");
    await ctx.close();
  }

  // ---- 2b. Cloud: old cloud data migrates, legacy doc first, double reload stable ----
  {
    const cloudSeed = {}; const base = "data/users/u1/";
    ["settings", "progress", "studies", "admissions"].forEach((k) => { cloudSeed[base + k] = V1[k]; });
    cloudSeed[base + "crm/prospects/pA"] = V1.prospects.pA;
    const { ctx, page } = await newPage(browser, { at: "2026-12-07T09:00:00+01:00", cloud: true, seed: { "__mockcloud": cloudSeed } });
    await page.waitForTimeout(1200);
    const c1 = await cloud(page);
    ok(c1[base + "legacy"] && c1[base + "legacy"].data.progress.hours[1] === 9, "cloud legacy snapshot written");
    ok(c1[base + "settings"].schema === 2, "cloud settings upgraded to schema 2");
    ok(c1[base + "crm/prospects/pA"].archived === true, "cloud contact archived");
    ok(c1[base + "research"] && Object.keys(c1[base + "research"].phrases).length === 3, "research doc pushed with the 3 seed phrases");
    await page.reload(); await page.waitForTimeout(1600);
    await page.reload(); await page.waitForTimeout(1600);
    const c3 = await cloud(page);
    ok(JSON.stringify(c3[base + "legacy"]) === JSON.stringify(c1[base + "legacy"]), "legacy snapshot not rewritten by reloads");
    ok(Object.keys(c3).filter((k) => k.includes("crm/prospects/")).length === 1, "no duplicate cloud contacts after double reload");
    ok(Object.keys((await stored(page)).progress.plans["ehugbo-ai-2026"].checks).length === 0, "plan progress not overwritten by stale cloud");
    // newer local edit survives a stale cloud copy
    await click(page, '[data-tab="roadmap"]');
    await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelector('[data-tab="today"]').click());
    await page.evaluate(() => { const s = window.__planner.store(); s.data.settings.name = "Emmanuel (edited offline)"; s.data.settings._updated = Date.now(); s.cacheLocal(); });
    await page.evaluate(() => { const o = JSON.parse(localStorage.getItem("__mockcloud")); o["data/users/u1/settings"]._updated = 5; localStorage.setItem("__mockcloud", JSON.stringify(o)); });
    await page.reload(); await page.waitForTimeout(1800);
    const c4 = await cloud(page);
    ok(c4[base + "settings"].name === "Emmanuel (edited offline)", "newer local edit wins over an older cloud copy and is uploaded");
    // a newer cloud edit wins over an older local copy
    await page.evaluate(() => { const o = JSON.parse(localStorage.getItem("__mockcloud")); o["data/users/u1/settings"].name = "From other device"; o["data/users/u1/settings"]._updated = Date.now() + 60000; localStorage.setItem("__mockcloud", JSON.stringify(o)); });
    await page.reload(); await page.waitForTimeout(1800);
    ok((await stored(page)).settings.name === "From other device", "newer cloud edit wins over an older local copy");
    // empty cloud never wipes local
    await page.evaluate(() => localStorage.setItem("__mockcloud", "{}"));
    await page.reload(); await page.waitForTimeout(1800);
    const c5 = await cloud(page);
    ok((await stored(page)).settings.name === "From other device" && c5[base + "settings"] && c5[base + "settings"].name === "From other device", "empty cloud does not overwrite local; local is re-uploaded");
    ok(page.errors.length === 0, "no errors during cloud sync", page.errors.join(" | "));
    await ctx.close();
  }

  // ---- 3. Monday: resume KNN, reveal on demand, note, reopen; nothing auto-passed ----
  {
    const { ctx, page } = await newPage(browser, { at: "2026-12-07T09:00:00+01:00" });
    const tx = await text(page);
    ok(/KNN challenge/.test(tx) && /Enter or review the 3 Ẹhugbo expressions/.test(tx) && /Open the official MBZUAI pages/.test(tx), "first Monday priorities: KNN, phrases, MBZUAI application work");
    ok((await page.$$eval(".prio-item", (x) => x.length)) <= 3, "at most three priorities");
    await click(page, '[data-act="resume"]');
    await page.waitForTimeout(300);
    let bt = await page.evaluate(() => document.querySelector("#block-d1b2").innerText);
    ok(/5\.2 seconds/.test(bt) && !/C \(1\.2\)/.test(bt), "KNN question shown first, reasoning hidden");
    await page.fill('[data-mat-answer="skl-supervised:d1b2"]', "C, D, E nearest -> asking_price");
    await click(page, '[data-act="mat-reveal"]');
    await page.waitForTimeout(200);
    bt = await page.evaluate(() => document.querySelector("#block-d1b2").innerText);
    ok(/C \(1\.2\), D \(1\.8\) and E \(2\.8\)/.test(bt) && /B is fourth/.test(bt), "reasoning revealed on demand");
    ok(!(await page.isChecked('[data-mat-done="skl-supervised:d1b2"]')), "block not marked done automatically");
    await page.fill('[data-mat-note="skl-supervised:d1b2"]', "Try k = 5 next");
    await page.waitForTimeout(700);
    await page.reload(); await page.waitForTimeout(500);
    await click(page, '[data-tab="today"]'); await page.waitForTimeout(150);
    await click(page, '[data-act="resume"]'); await page.waitForTimeout(300);
    ok((await page.inputValue('[data-mat-answer="skl-supervised:d1b2"]')).includes("asking_price") && (await page.inputValue('[data-mat-note="skl-supervised:d1b2"]')) === "Try k = 5 next", "answer and note persist after reopening");
    const d = await stored(page);
    ok(d.progress.resume.block === "d1b2" && d.progress.materials["skl-supervised:d1b1"].feedback.length === 3, "resume stays at Block 2; Block 1 feedback recorded");
    ok(Object.keys(d.progress.plans["ehugbo-ai-2026"].checks).length === 0 && d.progress.sessions.length === 0, "no fictitious ticks, hours or sessions");
    // record a session with a 'next time' note
    await page.evaluate(() => document.querySelector('[data-tab="today"]').click());
    await click(page, '[data-act="toggle-session"]'); await page.waitForTimeout(100);
    await page.fill('#session-form input[name=did]', "KNN distances");
    await page.fill('#session-form input[name=next]', "Measuring performance");
    await page.evaluate(() => document.querySelector("#session-form button[type=submit]").click());
    await page.waitForTimeout(200);
    ok((await text(page)).includes("Note to self: Measuring performance"), "Today shows where you stopped from the recorded session");
    // reversible checkbox
    await page.evaluate(() => document.querySelector('[data-sub="today:week"]').click()); await page.waitForTimeout(150);
    const k = "ehugbo-ai-2026:w01:s0";
    await page.check(`[data-check="${k}"]`); await page.waitForTimeout(100);
    ok(!!(await stored(page)).progress.plans["ehugbo-ai-2026"].checks[k], "week item ticks");
    await page.uncheck(`[data-check="${k}"]`); await page.waitForTimeout(100);
    ok(!(await stored(page)).progress.plans["ehugbo-ai-2026"].checks[k], "week item unticks");
    // capacity shortfall in week 1 (application sprint + study)
    await page.evaluate(() => document.querySelector('[data-sub="today:now"]').click()); await page.waitForTimeout(100);
    ok(/Shortfall:/.test(await text(page)), "week 1 shows a time shortfall instead of an impossible timetable");
    await click(page, '[data-act="cap-choice"][data-v="sprint"]'); await page.waitForTimeout(100);
    ok(/You chose Application first/.test(await text(page)), "user chooses what moves");
    await ctx.close();
  }

  // ---- 4. All 52 weeks valid ----
  {
    const { ctx, page } = await newPage(browser, { at: "2026-12-07T09:00:00+01:00" });
    const r = await page.evaluate(() => {
      const P = window.PLAN; const errs = []; const keys = new Set(); const ids = new Set();
      if (P.weeks.length !== 52) errs.push("weeks " + P.weeks.length);
      P.weeks.forEach((w, i) => {
        if (w.n !== i + 1) errs.push("order " + w.n);
        if (ids.has(w.id)) errs.push("dup " + w.id); ids.add(w.id);
        if (w.drills.length !== 6) errs.push(w.id + " drills");
        if (!w.drills.some((d) => d[1] === "x") || w.drills.filter((d) => d[1] !== "x").length < 4) errs.push(w.id + " essential/extension marking");
        if (w.quiz.length !== 4 || w.quiz.some((q) => q.length !== 3 || q.some((x) => !x))) errs.push(w.id + " quiz");
        if (!w.objective || !w.deliverable || !w.hours || !w.resources.length || w.resources.some((x) => !x || !x.u || !/^https:\/\//.test(x.u))) errs.push(w.id + " fields/resources");
        if (!w.problem || !w.problem.tasks.length || !w.carry || !w.carry.tasks.length) errs.push(w.id + " problem/carry");
        (w.problem.builds || []).forEach((b) => { if (b >= w.n || b < 1) errs.push(w.id + " builds " + b); });
        const all = JSON.stringify(w);
        if (/TODO|TBD|lorem|FIXME|\?\?\?/i.test(all)) errs.push(w.id + " placeholder");
      });
      return { errs, phases: P.phases.reduce((a, p) => a + p.to - p.from + 1, 0) };
    });
    ok(r.errs.length === 0, "52 weeks: counts, IDs, references, no placeholders", r.errs.join(", "));
    ok(r.phases === 52, "phases cover 52 weeks");
    await ctx.close();
  }

  // ---- 5. Diacritic phrase through edit, evidence, export and import ----
  {
    const PH = "Ọ̀nwa bụ ẹ̀gọ́lẹ́";
    const { ctx, page } = await newPage(browser, { at: "2026-12-07T09:00:00+01:00" });
    await page.evaluate(() => { window.__ui = true; document.querySelector('[data-tab="projects"]').click(); });
    await page.evaluate(() => document.querySelector('[data-sub="projects:phrases"]').click()); await page.waitForTimeout(150);
    await click(page, '[data-act="new-phrase"]'); await page.waitForTimeout(150);
    await page.fill('#phrase-form [name=original]', PH);
    await page.fill('#phrase-form [name=meaning]', "Test meaning");
    await page.evaluate(() => document.querySelector("#phrase-form button[type=submit]").click()); await page.waitForTimeout(200);
    const id = await page.evaluate((ph) => Object.values(window.__planner.store().data.research.phrases).find((p) => p.original === ph).id, PH);
    await click(page, `[data-act="edit-phrase"][data-id="${id}"]`); await page.waitForTimeout(150);
    await page.fill('#phrase-form [name=variant]', "Onwa bu egole");
    await page.evaluate(() => document.querySelector("#phrase-form button[type=submit]").click()); await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelector('[data-sub="projects:evidence"]').click()); await page.waitForTimeout(150);
    await page.fill('#evidence-form [name=claim]', "Phrase list: " + PH);
    await page.fill('#evidence-form [name=url]', "https://example.org/x");
    await page.evaluate(() => document.querySelector("#evidence-form button[type=submit]").click()); await page.waitForTimeout(200);
    const s = await stored(page);
    ok(s.research.phrases[id].original === PH && s.research.phrases[id].variants[0].text === "Onwa bu egole", "diacritics preserved through edit; variant kept separate from the original");
    await page.evaluate(() => document.querySelector('[data-tab="settings"]').click());
    await page.evaluate(() => document.querySelector('[data-sub="settings:data"]').click()); await page.waitForTimeout(150);
    const [download] = await Promise.all([page.waitForEvent("download"), click(page, '[data-act="export"]')]);
    const file = path.join(OUT, "backup.json");
    await download.saveAs(file);
    const raw = fs.readFileSync(file, "utf8");
    ok(raw.includes(PH) && raw.includes("Phrase list: " + PH), "diacritics preserved in the exported backup");
    await ctx.close();
    const fresh = await newPage(browser, { at: "2026-12-07T09:00:00+01:00" });
    await fresh.page.evaluate(() => document.querySelector('[data-tab="settings"]').click());
    await fresh.page.evaluate(() => document.querySelector('[data-sub="settings:data"]').click()); await fresh.page.waitForTimeout(150);
    await fresh.page.setInputFiles("#import-file", file); await fresh.page.waitForTimeout(500);
    const s2 = await stored(fresh.page);
    ok(s2.research.phrases[id] && s2.research.phrases[id].original === PH && s2.research.phrases[id].original.normalize("NFC") === PH.normalize("NFC"), "diacritics preserved through import");
    ok(await fresh.page.evaluate(() => !!localStorage.getItem("ehugbo-planner-restore")), "import keeps a restore point");
    // invalid file is rejected without changes
    const bad = path.join(OUT, "bad.json"); fs.writeFileSync(bad, JSON.stringify({ hello: 1 }));
    await fresh.page.setInputFiles("#import-file", bad); await fresh.page.waitForTimeout(300);
    ok((await stored(fresh.page)).research.phrases[id], "invalid backup rejected; data unchanged");
    // old v1 backup still importable
    const v1f = path.join(OUT, "v1.json"); fs.writeFileSync(v1f, JSON.stringify(V1));
    await fresh.page.setInputFiles("#import-file", v1f); await fresh.page.waitForTimeout(400);
    const s3 = await stored(fresh.page);
    ok(s3.settings.schema === 2 && s3.prospects.pA && s3.prospects.pA.archived, "old Fintech ML Ledger backup imports and migrates");
    await fresh.ctx.close();
  }

  // ---- 6. Finder -> contact -> draft -> reply -> one-email-only and no-follow-up respected ----
  {
    const { ctx, page } = await newPage(browser, { at: "2026-12-08T09:00:00+01:00" });
    await page.evaluate(() => document.querySelector('[data-tab="finder"]').click()); await page.waitForTimeout(150);
    ok(/Professors and PIs are never hidden|No seniority filter/.test(await page.evaluate(() => { document.querySelector('[data-sub="finder:search"]').click(); return new Promise((r) => setTimeout(() => r(document.querySelector("#view").innerText), 100)); })), "search builder applies no seniority filter");
    await page.evaluate(() => document.querySelector('[data-sub="finder:directory"]').click()); await page.waitForTimeout(150);
    await click(page, '[data-act="add-from-dir"][data-id="adelani"]'); await page.waitForTimeout(200);
    ok((await page.inputValue('#contact-form [name=sourceUrl]')) === "https://dadelani.github.io/" && (await page.inputValue('#contact-form [name=checkedOn]')) === "2026-12-06", "contact prefilled with verified source and date checked");
    await page.fill('#contact-form [name=email]', "test@example.org");
    await page.check('#contact-form [name=oneEmailOnly]');
    await page.evaluate(() => document.querySelector("#contact-form button[type=submit]").click()); await page.waitForTimeout(200);
    const pid = await page.evaluate(() => Object.values(window.__planner.store().data.prospects).find((p) => p.name.startsWith("David")).id);
    await click(page, '[data-tab="mentors"]'); await page.waitForTimeout(150);
    await click(page, `[data-act="msg-for"][data-id="${pid}"]`); await page.waitForTimeout(200);
    await click(page, '[data-msg-template="question"]'); await page.waitForTimeout(150);
    await page.fill("#msg-body", "Dear Prof. Adelani, one question about Ẹhugbo …");
    await page.waitForTimeout(700);
    const before = (await stored(page)).prospects[pid];
    // opening Gmail must not advance the pipeline
    await page.evaluate(() => { document.querySelectorAll('a[target=_blank]').forEach((a) => a.removeAttribute("target")); });
    const gmailHref = await page.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.textContent.includes("Open in Gmail")).href);
    ok(gmailHref.includes("mail.google.com") && decodeURIComponent(gmailHref).includes("Ẹhugbo"), "compose link carries the edited draft");
    const afterOpen = (await stored(page)).prospects[pid];
    ok(afterOpen.stage === before.stage && sentList(afterOpen) === 0, "drafting and opening compose do not change the stage");
    await click(page, `[data-act="mark-sent"][data-id="${pid}"]`); await page.waitForTimeout(200);
    const sent = (await stored(page)).prospects[pid];
    ok(sent.stage === "question" && !sent.followUp, "mark as sent moves the stage; one-email-only sets no follow-up");
    ok(await page.isDisabled(`[data-act="mark-sent"][data-id="${pid}"]`), "a second email is blocked for a one-email-only contact");
    await click(page, `[data-act="set-relation"][data-id="${pid}"][data-v="replied"]`); await page.waitForTimeout(200);
    ok(/Thank-you ★/.test(await text(page)) && !(await page.isDisabled(`[data-act="mark-sent"][data-id="${pid}"]`)), "after a reply, the thank-you is recommended and allowed");
    await click(page, `[data-act="set-relation"][data-id="${pid}"][data-v="stop"]`); await page.waitForTimeout(200);
    ok(/asked for no further contact/i.test(await text(page)) || (await stored(page)).prospects[pid].relation === "stop", "no-further-contact recorded");
    await page.evaluate(() => document.querySelector('[data-tab="mentors"]').click()); await page.waitForTimeout(150);
    ok(/Fit \d\/8/.test(await text(page)), "fit score shown with its calculation");
    await ctx.close();
  }
  function sentList(p) { return (p.history || []).filter((h) => h.sent).length; }

  // ---- 7. Referee task and deadline in UAE and Nigeria time stay fixed when the routine changes ----
  for (const tz of ["Africa/Lagos", "America/New_York"]) {
    const { ctx, page } = await newPage(browser, { tz, at: "2026-12-08T09:00:00+01:00" });
    await page.evaluate(() => document.querySelector('[data-tab="admissions"]').click()); await page.waitForTimeout(200);
    let tx = await text(page);
    ok(/Tue, 15 Dec 2026, 5:00 pm/i.test(tx) && /Tue, 15 Dec 2026, 2:00 pm/i.test(tx), `deadline shown as 5:00 pm UAE and 2:00 pm Lagos (device ${tz})`, tx.match(/15 Dec[^\n]*/g));
    ok(/Needs verification/.test(tx), "unverified deadline labelled 'Needs verification'");
    await page.evaluate(() => document.querySelector('[data-sub="admissions:sprint"]').click()); await page.waitForTimeout(150);
    await page.fill('#ref-form [name=name]', "Dr Test Referee"); await page.evaluate(() => document.querySelector("#ref-form button[type=submit]").click()); await page.waitForTimeout(150);
    await page.selectOption('[data-ref="mbzuai-msc-nlp-2027:0:consent"]', "agreed"); await page.waitForTimeout(150);
    const due0 = await page.inputValue('[data-task-due="mbzuai-msc-nlp-2027:ref-request"]');
    await page.evaluate(() => document.querySelector('[data-tab="settings"]').click());
    await page.evaluate(() => document.querySelector('[data-sub="settings:schedule"]').click()); await page.waitForTimeout(150);
    await page.fill("#r-start-0", "06:00"); await page.dispatchEvent("#r-start-0", "change"); await page.waitForTimeout(150);
    await page.evaluate(() => document.querySelector('[data-tab="admissions"]').click()); await page.waitForTimeout(150);
    tx = await text(page);
    const due1 = await page.inputValue('[data-task-due="mbzuai-msc-nlp-2027:ref-request"]');
    ok(/5:00 pm/i.test(tx) && /2:00 pm/i.test(tx) && due0 === due1 && due0 === "2026-12-09", `deadline and referee task unchanged after routine change (device ${tz})`);
    ok((await stored(page)).admissions.apps["mbzuai-msc-nlp-2027"].referees[0].consent === "agreed", "referee consent recorded");
    // a confirmed deadline needs URL + date to count as verified
    await page.evaluate(() => document.querySelector('[data-sub="admissions:overview"]').click()); await page.waitForTimeout(150);
    await page.evaluate(() => document.querySelector("#deadline-confirm").closest("details").open = true);
    await page.fill('#deadline-confirm [name=url]', "https://mbzuai.ac.ae/academics/msc-programs");
    await page.evaluate(() => document.querySelector("#deadline-confirm button[type=submit]").click()); await page.waitForTimeout(200);
    ok((await stored(page)).admissions.apps["mbzuai-msc-nlp-2027"].deadline.status === "needs-verification", "deadline with a URL but no check date stays unverified");
    await ctx.close();
  }

  // ---- 8. Proposed project -> CV wording; export and copy ----
  {
    const { ctx, page } = await newPage(browser, { at: "2026-12-08T09:00:00+01:00" });
    await page.evaluate(() => document.querySelector('[data-tab="admissions"]').click());
    await page.evaluate(() => document.querySelector('[data-sub="admissions:cv"]').click()); await page.waitForTimeout(150);
    let cv = await page.evaluate(() => document.querySelector(".cv-paper").innerText);
    ok(/Proposed project; not yet carried out\./.test(cv) && !/Evaluated\./.test(cv), "CV labels the flagship as proposed");
    ok(/BSc Data Science \(in progress\)/.test(cv) && /BA Philosophy/.test(cv), "BA and BSc listed as separate qualifications");
    await page.evaluate(() => document.querySelector('[data-tab="projects"]').click()); await page.waitForTimeout(150);
    await page.selectOption('[data-stage="flagship"]', "evaluated"); await page.waitForTimeout(150);
    ok(/still shown as Proposed/.test(await text(page)), "setting 'evaluated' without evidence keeps it proposed, with a warning");
    await page.evaluate(() => document.querySelector('[data-tab="admissions"]').click()); await page.waitForTimeout(150);
    cv = await page.evaluate(() => document.querySelector(".cv-paper").innerText);
    ok(/Proposed project; not yet carried out\./.test(cv), "CV still says proposed without a result");
    await page.evaluate(() => document.querySelector('[data-tab="projects"]').click());
    await page.evaluate(() => document.querySelector('[data-sub="projects:evidence"]').click()); await page.waitForTimeout(150);
    await page.fill('#evidence-form [name=claim]', "Rule baseline 9/12 on reviewed phrases"); await page.fill('#evidence-form [name=url]', "https://github.com/x/y");
    await page.selectOption('#evidence-form [name=kind]', "result"); await page.selectOption('#evidence-form [name=project]', "flagship");
    await page.evaluate(() => document.querySelector("#evidence-form button[type=submit]").click()); await page.waitForTimeout(150);
    await page.evaluate(() => document.querySelector('[data-tab="admissions"]').click()); await page.waitForTimeout(150);
    cv = await page.evaluate(() => document.querySelector(".cv-paper").innerText);
    ok(/Evaluated\./.test(cv) && /Rule baseline 9\/12/.test(cv), "with a linked result, the CV shows the stage and the evidence");
    const [download] = await Promise.all([page.waitForEvent("download"), click(page, '[data-act="cv-md"]')]);
    const f = path.join(OUT, "cv.md"); await download.saveAs(f);
    const md = fs.readFileSync(f, "utf8");
    ok(md.includes("# Emmanuel Hyacinth Ibe") && md.includes("Rule baseline 9/12") && md.includes("Proposed project; not yet carried out."), "Markdown CV export has accurate wording (companions still proposed)");
    const [dl2] = await Promise.all([page.waitForEvent("download"), click(page, '[data-act="cv-html"]')]);
    const fh = path.join(OUT, "cv.html"); await dl2.saveAs(fh);
    ok(fs.readFileSync(fh, "utf8").includes("<!doctype html>"), "HTML CV export works");
    await ctx.close();
  }

  // ---- 9. 10 tabs x desktop/phone x light/dark: no errors, no sideways scroll; keyboard; capability messages ----
  {
    const TABS = ["today", "roadmap", "projects", "admissions", "mentors", "finder", "messages", "studies", "progress", "settings"];
    for (const [vpName, vp, mobile] of [["desktop", { width: 1280, height: 900 }, false], ["phone", { width: 375, height: 812 }, true]]) {
      for (const scheme of ["light", "dark"]) {
        const { ctx, page } = await newPage(browser, { at: "2026-12-07T09:00:00+01:00", viewport: vp, mobile, scheme });
        if (scheme === "dark") await page.evaluate(() => document.querySelector('[data-act="theme"]') && document.documentElement.setAttribute("data-theme", "dark"));
        let worst = 0, worstTab = "";
        for (const t of TABS) {
          await page.evaluate((tab) => document.querySelector(`[data-tab="${tab}"]`).click(), t);
          await page.waitForTimeout(120);
          // open every sub-tab once
          const subs = await page.$$eval(".phead [data-sub]", (els) => els.map((e) => e.dataset.sub));
          for (const s of subs) {
            await page.evaluate((x) => { const el = document.querySelector(`[data-sub="${x}"]`); if (el) el.click(); }, s);
            await page.waitForTimeout(60);
            const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
            if (over > worst) { worst = over; worstTab = s; }
          }
          const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          if (over > worst) { worst = over; worstTab = t; }
          if (t === "today" || t === "admissions") await page.screenshot({ path: path.join(OUT, `${t}-${vpName}-${scheme}.png`), fullPage: false });
        }
        ok(worst <= 0, `no sideways scroll (${vpName}, ${scheme})`, `overflow ${worst}px at ${worstTab}`);
        ok(page.errors.length === 0, `no console errors (${vpName}, ${scheme})`, page.errors.slice(0, 3).join(" | "));
        await ctx.close();
      }
    }
    // keyboard: Tab reaches the Resume button and Enter opens the material
    const { ctx, page } = await newPage(browser, { at: "2026-12-07T09:00:00+01:00" });
    let reached = false;
    let outline = "";
    for (let i = 0; i < 40 && !reached; i++) { await page.keyboard.press("Tab"); reached = await page.evaluate(() => document.activeElement && document.activeElement.dataset.act === "resume"); }
    if (reached) outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
    ok(reached, "keyboard Tab reaches 'Resume learning'");
    ok(outline && outline !== "none", "visible focus outline on keyboard focus", outline);
    await page.keyboard.press("Enter"); await page.waitForTimeout(300);
    ok(await page.evaluate(() => !!document.querySelector("#block-d1b2")), "Enter opens the KNN block");
    // capability-unavailable: polishing outside Claude
    await page.evaluate(() => document.querySelector('[data-tab="admissions"]').click());
    await page.evaluate(() => document.querySelector('[data-sub="admissions:statement"]').click()); await page.waitForTimeout(100);
    await click(page, '[data-act="polish-ask"]'); await page.waitForTimeout(100);
    ok(/Before anything is sent/.test(await text(page)), "polishing shows exactly what would be sent before sending");
    await click(page, '[data-act="polish-go"]'); await page.waitForTimeout(300);
    ok(/works only inside the Claude app/.test(await page.evaluate(() => document.querySelector("#polish-status").textContent)), "polishing explains it is unavailable outside Claude");
    await ctx.close();
    // downloads unavailable inside Claude (no downloads capability granted)
    const c2 = await newPage(browser, { at: "2026-12-07T09:00:00+01:00", cloud: true });
    await c2.page.evaluate(() => document.querySelector('[data-tab="settings"]').click());
    await c2.page.evaluate(() => document.querySelector('[data-sub="settings:data"]').click()); await c2.page.waitForTimeout(100);
    await click(c2.page, '[data-act="export"]'); await c2.page.waitForTimeout(400);
    ok(/Downloads aren't available here/.test(await c2.page.evaluate(() => document.querySelector("#toast").textContent)), "download-unavailable message inside Claude");
    ok(/Saved privately to your Claude account/.test(await c2.page.evaluate(() => document.querySelector("#sync").textContent)), "sync badge shows cloud storage");
    await c2.ctx.close();
  }

  await browser.close();
  console.log(results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); console.log(results.join("\n")); process.exit(2); });
