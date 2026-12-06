/*
 * Ẹhugbo AI Research Planner: daily study, research, outreach and admissions planner.
 * Storage: the Claude artifact database (private per viewer) when available, otherwise this
 * browser's localStorage. Every document carries an _updated stamp; the newest copy wins.
 * All plan dates are calendar days in Africa/Lagos. School deadlines are absolute instants.
 */
(function () {
  "use strict";
  const PLAN = window.PLAN;
  const RS = window.RESEARCH;
  const NW = window.NETWORK;
  const AD = window.ADMISSIONS;
  const MAT = window.MATERIALS || [];
  const PRIOR = window.PRIOR_LEARNING || null;
  const LEG = window.LEGACY_FINTECH || { weeks: [], projects: [], supervisors: [] };
  const PID = PLAN.id;
  const TZ = PLAN.tz;
  const TOTAL = PLAN.totalWeeks;
  const SCHEMA = 2;
  const APP_NAME = "Ẹhugbo AI Research Planner";

  // ---------- small helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const pad = (n) => String(n).padStart(2, "0");
  const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* unavailable */ } },
  };
  const readJson = (k) => { try { return JSON.parse(ls.get(k) || "null"); } catch (e) { return null; } };

  // ---------- dates: one calculation everywhere ----------
  // Date-only strings ("2026-12-07") are calendar days, handled in UTC so the device zone never shifts them.
  const utc = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(Date.UTC(y, (m || 1) - 1, d || 1)); };
  const isoU = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const addDays = (s, n) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return isoU(d); };
  const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
  const dowOf = (s) => utc(s).getUTCDay();
  const fmt = (s, o) => utc(s).toLocaleDateString("en-GB", Object.assign({ timeZone: "UTC" }, o || { day: "numeric", month: "short" }));
  const fmtLong = (s) => fmt(s, { weekday: "long", day: "numeric", month: "long" });
  const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function zoned(date, tz) {
    const p = {};
    new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(date).forEach((x) => { p[x.type] = x.value; });
    return p;
  }
  // "Today" is the calendar day in Lagos, whatever the device's own time zone.
  const today = () => { const p = zoned(new Date(), TZ); return `${p.year}-${p.month}-${p.day}`; };
  const lagosHour = () => Number(zoned(new Date(), TZ).hour);
  // Offset of a zone at an instant, in minutes east of UTC.
  function tzOffset(tz, at) {
    const d = at || new Date();
    const p = zoned(d, tz);
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
    return Math.round((asUtc - Math.floor(d.getTime() / 60000) * 60000) / 60000);
  }
  const offStr = (mins) => `${mins >= 0 ? "+" : "-"}${pad(Math.floor(Math.abs(mins) / 60))}:${pad(Math.abs(mins) % 60)}`;
  // A wall-clock time in a zone -> absolute ISO string with offset.
  function wallToIso(date, hm, tz) {
    const guess = new Date(`${date}T${hm || "00:00"}:00Z`);
    const off = tzOffset(tz, new Date(guess.getTime() - tzOffset(tz, guess) * 60000));
    return `${date}T${hm || "00:00"}:00${offStr(off)}`;
  }
  const fmtAt = (isoStr, tz, o) => new Date(isoStr).toLocaleString("en-GB", Object.assign({ timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }, o || {}));
  const hoursUntil = (isoStr) => (new Date(isoStr).getTime() - Date.now()) / 3600000;
  function untilLabel(isoStr) {
    const h = hoursUntil(isoStr);
    if (h < 0) return "passed";
    if (h < 24) return `in ${Math.max(1, Math.round(h))} h`;
    return `in ${Math.floor(h / 24)} d ${Math.round(h % 24)} h`;
  }

  // Plan clock: Week 1 starts on the plan's fixed launch date (Monday 7 Dec 2026, Lagos).
  function weekNow() {
    const d = daysBetween(PLAN.start, today());
    if (d < 0) return 0;
    if (d >= TOTAL * 7) return TOTAL + 1;
    return Math.floor(d / 7) + 1;
  }
  const weekStart = (n) => addDays(PLAN.start, 7 * (n - 1));
  const weekEnd = (n) => addDays(weekStart(n), 6);
  const weekRange = (n) => `${fmt(weekStart(n))} – ${fmt(weekEnd(n))}`;
  const weekOf = (n) => PLAN.weeks[n - 1];
  const phaseOf = (n) => PLAN.phases.find((p) => n >= p.from && n <= p.to) || PLAN.phases[0];
  const planEnded = () => weekNow() > TOTAL;
  const preLaunch = () => weekNow() === 0;

  // ---------- defaults ----------
  const DEFAULT_ROUTINE = [
    { day: 1, start: "19:00", mins: 60, label: "Learn: this week's material" },
    { day: 2, start: "19:00", mins: 60, label: "Practice drills" },
    { day: 3, start: "19:00", mins: 45, label: "Research: Ẹhugbo project" },
    { day: 4, start: "19:00", mins: 60, label: "Learn and practise" },
    { day: 6, start: "10:00", mins: 120, label: "Problem of the week" },
    { day: 0, start: "16:00", mins: 60, label: "Assess, log and plan next week" },
  ];
  // The previous plan's default (about 9 hours a week). Replaced only if the user never changed it.
  const OLD_DEFAULT_ROUTINE = [
    [1, "19:00", 60], [2, "19:00", 60], [3, "19:00", 60], [4, "19:00", 60], [6, "10:00", 180], [0, "16:00", 120],
  ];
  const DEFAULT_PROFILE = {
    fullName: "Emmanuel Hyacinth Ibe", email: "", phone: "", location: "Nigeria", citizenship: "", linkedin: "https://www.linkedin.com/in/emmanuelibehyacinth/", github: "", website: "",
    targetDegree: "MSc in Artificial Intelligence (Natural Language Processing)", intake: "2027",
    background: "BA Philosophy (completed 2019); BSc Data Science at Miva Open University (in progress, expected 2027)",
    highestDegree: "Bachelor's", degreeField: "Philosophy",
    headline: "Data analyst and AI-output evaluator moving into multilingual NLP",
    interests: "Multilingual language models for low-resource Nigerian languages; intent classification and human evaluation for Ẹhugbo (Afikpo), a dialect of Igbo.",
    education: [
      { degree: "BSc Data Science (in progress)", school: "Miva Open University", location: "Nigeria", start: "", end: "Expected 2027", grade: "", thesis: "", courses: "" },
      { degree: "BA Philosophy", school: "[University name]", location: "Nigeria", start: "", end: "2019", grade: "", thesis: "", courses: "" },
    ],
    research: [], experience: [], publications: [], referees: [],
    skillsProg: "Python (beginner), SQL", skillsMl: "Data analysis, evaluating AI model outputs", skillsTools: "Excel, Google Colab, Git (learning)", languages: "English", tests: "", awards: "",
  };
  const freshPlanProgress = () => ({ checks: {}, hours: {}, notes: {}, exam: {}, choices: {} });
  const DEFAULTS = {
    settings: {
      schema: SCHEMA, planId: PID, name: "Emmanuel Hyacinth Ibe",
      focus: "Multilingual LLMs for low-resource Nigerian languages, starting with an Ẹhugbo (Afikpo) text assistant",
      sessionShort: 30, sessionFull: 90, sessionMode: "full",
      routine: clone(DEFAULT_ROUTINE), routineCustom: false,
      outreach: { followUpDays: 10, maxFollowUps: 1, engagementRule: false, engagementDays: 30, engagementComments: 4 },
      pilotLink: "", slots: "", _updated: 0,
    },
    progress: { plans: { [PID]: freshPlanProgress() }, sessions: [], materials: {}, resume: null, priorNote: "", activity: {}, _updated: 0 },
    studies: { semesterStart: "", semesterEnd: "", courses: [], classes: [], deadlines: [], materials: [], _updated: 0 },
    admissions: { profile: clone(DEFAULT_PROFILE), apps: {}, custom: [], archive: null, _updated: 0 },
    research: { projects: {}, custom: [], phrases: {}, phrasesSeeded: false, evidence: {}, compBChoice: "", _updated: 0 },
  };
  const DOCS = ["settings", "progress", "studies", "admissions", "research"];

  function seedPrior(progress) {
    if (!PRIOR || progress.priorSeeded) return;
    Object.entries(PRIOR.blocks).forEach(([k, v]) => {
      if (!progress.materials[k]) progress.materials[k] = Object.assign({ source: "prior", recordedOn: PRIOR.recordedOn }, clone(v));
    });
    if (!progress.resume) progress.resume = clone(PRIOR.resume);
    progress.priorNote = PRIOR.summary;
    progress.priorSeeded = true;
  }
  function seedResearch(r) {
    RS.PROJECTS.forEach((p) => {
      if (!r.projects[p.id]) r.projects[p.id] = { stage: p.stage, fields: clone(p.fields), milestones: p.milestones.map(([t, d], i) => ({ id: "m" + i, t, due: d, done: false, evidence: "" })), experiments: [], links: { repo: "", report: "", demo: "" }, closest: p.closest || "", newQuestion: p.newQuestion || "" };
    });
    if (!r.phrasesSeeded) {
      RS.PHRASES.forEach((ph) => { if (!r.phrases[ph.id]) r.phrases[ph.id] = Object.assign(clone(ph), { variants: [], confirmedOn: "", created: today() }); });
      r.phrasesSeeded = true;
    }
  }
  function seedApps(a) {
    AD.PROGRAMMES.forEach((pg) => {
      if (!a.apps[pg.id]) a.apps[pg.id] = { facts: {}, deadline: null, tasks: {}, due: {}, taskNotes: {}, referees: [], events: [], supervisors: [], notes: "", sop: { prompt: "", limit: "", draft: "", versions: [], feedback: [], sections: {} } };
    });
  }
  function hydrate(obj) {
    const d = clone(DEFAULTS);
    const o = obj || {};
    for (const k of DOCS) if (isObj(o[k])) Object.assign(d[k], o[k]);
    d.settings.outreach = Object.assign(clone(DEFAULTS.settings.outreach), (o.settings || {}).outreach || {});
    d.admissions.profile = Object.assign(clone(DEFAULT_PROFILE), (o.admissions || {}).profile || {});
    d.progress.plans = Object.assign({}, (o.progress || {}).plans || {});
    if (!d.progress.plans[PID]) d.progress.plans[PID] = freshPlanProgress();
    d.progress.plans[PID] = Object.assign(freshPlanProgress(), d.progress.plans[PID]);
    d.prospects = isObj(o.prospects) ? o.prospects : {};
    seedPrior(d.progress);
    seedResearch(d.research);
    seedApps(d.admissions);
    d.settings.schema = SCHEMA;
    d.settings.planId = PID;
    return d;
  }

  // ---------- migration: v1 (Fintech ML Ledger) -> v2 ----------
  // Versioned and repeatable: running it twice on the same input gives the same output.
  const isV1 = (o) => !!o && isObj(o.settings) && !o.settings.schema && (isObj(o.progress) || isObj(o.prospects));
  function routineIsOldDefault(r) {
    return Array.isArray(r) && r.length === OLD_DEFAULT_ROUTINE.length && r.every((x, i) => Number(x.day) === OLD_DEFAULT_ROUTINE[i][0] && x.start === OLD_DEFAULT_ROUTINE[i][1] && Number(x.mins) === OLD_DEFAULT_ROUTINE[i][2]);
  }
  const DIRECTION_FIELDS = ["headline", "interests", "targetDegree", "intake", "skillsFin"];
  function migrateV1(old, stamp) {
    const src = clone(old);
    const legacy = { app: "Fintech ML Ledger", planId: LEG.id || "fintech-ml-2026", schema: 1, snapshotAt: new Date().toISOString(), data: clone(old) };
    const s1 = src.settings || {};
    const settings = clone(DEFAULTS.settings);
    if (s1.name) settings.name = s1.name;
    if (Array.isArray(s1.routine) && s1.routine.length && !routineIsOldDefault(s1.routine)) { settings.routine = s1.routine; settings.routineCustom = true; }
    const ad1 = src.admissions || {};
    const pf1 = ad1.profile || {};
    const profile = clone(DEFAULT_PROFILE);
    Object.keys(pf1).forEach((k) => {
      if (DIRECTION_FIELDS.includes(k)) return;
      const v = pf1[k];
      if (Array.isArray(v) ? v.length : v && String(v).trim()) profile[k] = v;
    });
    const out = {
      settings,
      progress: clone(DEFAULTS.progress),
      studies: Object.assign(clone(DEFAULTS.studies), src.studies || {}),
      admissions: { profile, apps: {}, custom: [], archive: { from: "Fintech ML Ledger", recs: ad1.recs || {}, custom: ad1.custom || [], sprint: ad1.sprint || {}, profileDirection: DIRECTION_FIELDS.reduce((a, k) => { if (pf1[k]) a[k] = pf1[k]; return a; }, {}) } },
      research: clone(DEFAULTS.research),
      prospects: {},
    };
    // Old ticks, hours, streaks and shipped projects belong to the old plan: they stay in the legacy snapshot only.
    Object.values(src.prospects || {}).forEach((p) => {
      if (!p || !p.id) return;
      out.prospects[p.id] = Object.assign({}, p, { archived: true, archivedReason: "Fintech direction (before Dec 2026)", legacyStage: p.stage, stage: "identified", relation: "none", _updated: stamp });
      out.prospects[p.id].history = [...(p.history || []), { stage: "archived", d: today(), note: "Archived when the plan changed to the Ẹhugbo research direction" }];
    });
    DOCS.forEach((k) => { out[k]._updated = stamp; });
    out.settings.migratedFrom = 1;
    return { data: hydrate(out), legacy };
  }

  // ---------- storage ----------
  const LS_KEY = "ehugbo-planner-v2";
  const LS_OLD = "fintech-ml-ledger-v1"; // never modified: kept as a recovery copy
  const LS_LEGACY = "ehugbo-planner-legacy";
  const LS_RESTORE = "ehugbo-planner-restore";
  const MIGRATED_STAMP = 1; // "migrated, not yet edited": any real edit is newer
  const stampOf = (x) => (x && Number(x._updated)) || 0;
  let downloadsP = Promise.resolve(null);
  const Store = {
    data: null, legacy: null, db: null, base: null, status: "local", timers: {}, chains: {}, dirty: new Set(), migratedThisLoad: false,
    cacheLocal() {
      if (!ls.set(LS_KEY, JSON.stringify(this.data))) this.status = this.db ? this.status : "nostore";
      if (this.legacy && !ls.get(LS_LEGACY)) ls.set(LS_LEGACY, JSON.stringify(this.legacy));
    },
    loadLocal() {
      const v2 = readJson(LS_KEY);
      this.legacy = readJson(LS_LEGACY);
      if (v2 && v2.settings && v2.settings.schema === SCHEMA) return hydrate(v2);
      const old = readJson(LS_OLD);
      if (isV1(old)) {
        const m = migrateV1(old, MIGRATED_STAMP);
        if (!this.legacy) this.legacy = m.legacy;
        this.migratedThisLoad = true;
        return m.data;
      }
      return hydrate(null);
    },
    async init(render) {
      this.data = this.loadLocal();
      this.cacheLocal();
      render();
      const c = window.claude;
      if (!c || typeof c.use !== "function") return;
      downloadsP = c.use("downloads").catch(() => null);
      try {
        const [db, user] = await Promise.all([c.use("db"), c.use("user")]);
        const id = user ? await user.id() : null;
        if (!db || !id) return;
        this.db = db;
        this.base = `data/users/${id}`;
        await this.syncFromCloud();
        this.status = "cloud";
        render();
      } catch (e) {
        this.status = this.db ? "error" : "local";
        renderSyncBadge();
      }
    },
    async syncFromCloud() {
      const db = this.db;
      const snaps = await Promise.all(DOCS.map((k) => db.doc(`${this.base}/${k}`).get()));
      const legacySnap = await db.doc(`${this.base}/legacy`).get();
      const pros = await db.collection(`${this.base}/crm/prospects`).get();
      let remote = {};
      snaps.forEach((s, i) => { if (s.exists) remote[DOCS[i]] = s.data(); });
      remote.prospects = {};
      if (!pros.empty) pros.docs.forEach((d) => { remote.prospects[d.id] = clone(d.data()); });
      let remoteLegacy = legacySnap.exists ? legacySnap.data() : null;
      // A cloud still on the old schema is migrated here; the old copy goes to the legacy doc first.
      const remoteIsV1 = !!remote.settings && !remote.settings.schema;
      if (remoteIsV1) {
        const m = migrateV1(remote, MIGRATED_STAMP);
        if (!remoteLegacy) { remoteLegacy = m.legacy; await db.doc(`${this.base}/legacy`).set(clone(m.legacy)); }
        remote = Object.assign({}, m.data, { prospects: m.data.prospects });
        DOCS.forEach((k) => { remote[k]._updated = MIGRATED_STAMP; });
      }
      if (remoteLegacy) { this.legacy = remoteLegacy; ls.set(LS_LEGACY, JSON.stringify(remoteLegacy)); }
      else if (this.legacy) this.queue("legacy", () => db.doc(`${this.base}/legacy`).set(clone(this.legacy)));
      // Newest copy of each document wins (ties go to the cloud). Read this.data now, so edits made while loading count.
      const merged = {};
      const push = [];
      DOCS.forEach((k) => {
        const loc = this.data[k];
        const rem = remote[k];
        if (!rem) { merged[k] = loc; push.push(k); return; }
        if (stampOf(loc) > stampOf(rem)) { merged[k] = loc; push.push(k); }
        else { merged[k] = rem; if (remoteIsV1) push.push(k); }
      });
      merged.prospects = {};
      const pushP = [];
      const ids = new Set([...Object.keys(this.data.prospects || {}), ...Object.keys(remote.prospects || {})]);
      ids.forEach((pid) => {
        const loc = (this.data.prospects || {})[pid];
        const rem = (remote.prospects || {})[pid];
        if (loc && (!rem || stampOf(loc) > stampOf(rem))) { merged.prospects[pid] = loc; pushP.push(pid); }
        else { merged.prospects[pid] = rem; if (remoteIsV1) pushP.push(pid); }
      });
      this.data = hydrate(merged);
      this.cacheLocal();
      push.forEach((k) => this.write(k));
      pushP.forEach((pid) => this.writeProspect(pid));
    },
    queue(key, fn) {
      this.dirty.add(key);
      this.chains[key] = (this.chains[key] || Promise.resolve()).then(fn).then(() => {
        this.dirty.delete(key);
        if (this.status === "error" && !this.dirty.size) { this.status = "cloud"; renderSyncBadge(); }
      }).catch(() => { this.status = "error"; renderSyncBadge(); });
    },
    debounce(key, fn) {
      this.dirty.add(key);
      clearTimeout(this.timers[key]);
      this.timers[key] = setTimeout(() => this.queue(key, fn), 700);
    },
    write(docName) {
      if (!this.db) return;
      this.debounce(docName, () => this.db.doc(`${this.base}/${docName}`).set(clone(this.data[docName])));
    },
    writeProspect(pid) {
      if (!this.db) return;
      this.debounce("p:" + pid, () => {
        const p = this.data.prospects[pid];
        return p ? this.db.doc(`${this.base}/crm/prospects/${pid}`).set(clone(p)) : null;
      });
    },
    save(docName) {
      this.data[docName]._updated = Date.now();
      this.cacheLocal();
      this.write(docName);
    },
    saveProspect(pid) {
      const p = this.data.prospects[pid];
      if (!p) return;
      p._updated = Date.now();
      this.cacheLocal();
      this.writeProspect(pid);
    },
    // Deletion is a tombstone so an older copy elsewhere cannot bring the contact back.
    deleteProspect(pid) {
      this.data.prospects[pid] = { id: pid, deleted: true, _updated: Date.now() };
      this.cacheLocal();
      this.writeProspect(pid);
    },
    saveAll() {
      DOCS.forEach((k) => this.save(k));
      Object.keys(this.data.prospects).forEach((pid) => this.saveProspect(pid));
    },
    retry() { DOCS.forEach((k) => this.write(k)); Object.keys(this.data.prospects).forEach((pid) => this.writeProspect(pid)); },
    // Keep a restore point before anything replaces the data (import or reset).
    keepRestorePoint(reason) {
      ls.set(LS_RESTORE, JSON.stringify({ at: new Date().toISOString(), reason, data: this.data, legacy: this.legacy }));
    },
  };
  window.addEventListener("online", () => { if (Store.db && Store.dirty.size) Store.retry(); });
  const S = () => Store.data.settings;
  const P = () => Store.data.progress;
  const PP = () => Store.data.progress.plans[PID];
  const ST = () => Store.data.studies;
  const A = () => Store.data.admissions;
  const R = () => Store.data.research;
  const PR = () => Store.data.prospects;

  // ---------- UI state (per-viewer conveniences) ----------
  const TABS = [
    ["today", "Today"], ["roadmap", "Roadmap"], ["projects", "Projects"], ["admissions", "Admissions"], ["mentors", "Mentors"],
    ["finder", "Finder"], ["messages", "Messages"], ["studies", "Studies"], ["progress", "Progress"], ["settings", "Settings"],
  ];
  const UI_TAB = "ehugbo-ui-tab";
  const ui = {
    tab: "today", openWeeks: new Set(), edit: null, drawer: null, confirm: null, more: false, sub: {}, phase: null, toast: "",
    mat: null, block: null, msgContact: "", msgTemplate: "", mentorFilter: { role: "all", help: "all", archived: false, q: "" },
    finder: { help: "lowres", region: "ng" }, polish: null, sessionOpen: false,
  };
  (function restoreUi() {
    const h = (location.hash || "").slice(1);
    const saved = ls.get(UI_TAB);
    if (TABS.some((t) => t[0] === h)) ui.tab = h;
    else if (saved && TABS.some((t) => t[0] === saved)) ui.tab = saved;
  })();

  // ---------- plan items: stable IDs ----------
  // <planId>:<weekId>:<kind><index>. Reordering items needs a new plan version, never a silent shift.
  const key = (w, k) => `${PID}:${w.id}:${k}`;
  const isExt = (d) => Array.isArray(d) && d[1] === "x";
  function weekGroups(n) {
    const w = weekOf(n);
    return {
      learn: [...w.skills.map((_, i) => key(w, "s" + i)), key(w, "n")],
      practice: w.drills.map((_, i) => key(w, "d" + i)),
      practiceEssential: w.drills.map((d, i) => (isExt(d) ? null : key(w, "d" + i))).filter(Boolean),
      problem: [...w.problem.tasks.map((_, i) => key(w, "t" + i)), key(w, "p")],
      assess: [...w.quiz.map((_, i) => key(w, "q" + i)), ...w.carry.tasks.map((_, i) => key(w, "c" + i)), key(w, "a")],
      log: [key(w, "v")],
    };
  }
  // Essential items only: extension drills never count against you.
  function essentialKeys(n) { const g = weekGroups(n); return [...g.learn, ...g.practiceEssential, ...g.problem, ...g.assess, ...g.log]; }
  const isChecked = (k) => !!PP().checks[k];
  const doneOf = (keys) => keys.filter(isChecked).length;
  const weekPct = (n) => { const k = essentialKeys(n); return k.length ? doneOf(k) / k.length : 0; };
  function rangePct(from, to) { let d = 0, t = 0; for (let n = from; n <= to; n++) { const k = essentialKeys(n); t += k.length; d += doneOf(k); } return t ? d / t : 0; }
  const overallPct = () => rangePct(1, TOTAL);
  function markActivity() { const t = today(); P().activity[t] = (P().activity[t] || 0) + 1; }
  const prospects = (all) => Object.values(PR()).filter((p) => p && !p.deleted && (all || !p.archived)).sort((a, b) => (a.name || "").localeCompare(b.name || ""));

  // ---------- rendering primitives ----------
  const pct = (x) => `${Math.round(x * 100)}%`;
  function chk(k, text, extra) {
    return `<label class="chk${isChecked(k) ? " is-done" : ""}"><input type="checkbox" data-check="${esc(k)}"${isChecked(k) ? " checked" : ""}><span>${text}</span>${extra || ""}</label>`;
  }
  const bar = (x, cls) => `<span class="bar${cls ? " " + cls : ""}"><span style="width:${Math.round(Math.max(0, Math.min(1, x)) * 100)}%"></span></span>`;
  const link = (u, t) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : "";
  const pill = (t, cls) => `<span class="pill${cls ? " " + cls : ""}">${t}</span>`;
  const verifyPill = (status) => status === "verified" ? pill("Verified", "good") : status === "paper-verified" ? pill("Paper verified · role unverified", "") : status === "n/a" ? pill("Not applicable", "") : pill("Needs verification", "warn");
  const words = (x) => (String(x || "").trim().match(/\S+/g) || []).length;
  // Google Calendar link. Timed events are Lagos wall-clock times; absolute instants use UTC.
  function gcal({ title, date, start, mins, details, recur, allDay, at }) {
    const q = new URLSearchParams({ action: "TEMPLATE", text: title, details: details || "" });
    const d8 = (x) => x.replace(/-/g, "");
    if (at) {
      const s = new Date(at);
      const e = new Date(s.getTime() + (mins || 30) * 60000);
      const z = (x) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
      q.set("dates", `${z(s)}/${z(e)}`);
    } else if (allDay) q.set("dates", `${d8(date)}/${d8(addDays(date, 1))}`);
    else {
      const [h, m] = start.split(":").map(Number);
      const endMin = h * 60 + m + (mins || 60);
      const endDate = addDays(date, Math.floor(endMin / 1440));
      q.set("dates", `${d8(date)}T${pad(h)}${pad(m)}00/${d8(endDate)}T${pad(Math.floor(endMin % 1440 / 60))}${pad(endMin % 60)}00`);
      q.set("ctz", TZ);
    }
    if (recur) q.set("recur", "RRULE:" + recur);
    return "https://calendar.google.com/calendar/render?" + q.toString();
  }

  function renderSyncBadge() {
    const el = $("#sync");
    if (!el) return;
    const map = {
      cloud: ["ok", "Saved privately to your Claude account"],
      local: ["warn", "Saved on this device only"],
      nostore: ["bad", "This browser is blocking storage: export a backup before closing"],
      error: ["bad", "Couldn't reach your Claude storage: changes are kept on this device and will retry"],
    };
    const [cls, text] = map[Store.status] || map.local;
    el.className = "sync " + cls;
    el.textContent = text;
  }

  const ICONS = {
    today: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    roadmap: '<path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
    mentors: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
    finder: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5"/>',
    messages: '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
    studies: '<path d="M2 8.5 12 4l10 4.5-10 4.5z"/><path d="M6 10.5V16c3 2.5 9 2.5 12 0v-5.5"/>',
    projects: '<path d="M4 12h2l2-6 3 12 3-9 2 3h4"/>',
    progress: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    admissions: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    hours: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    add: '<path d="M12 5v14M5 12h14"/>',
    play: '<path d="M8 5v14l11-7z"/>',
    book: '<path d="M4 5.5C7 4 9.5 4 12 6c2.5-2 5-2 8-.5V19c-3-1.5-5.5-1.5-8 .5-2.5-2-5-2-8-.5z"/><path d="M12 6v13.5"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  };
  const icon = (id) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[id] || ""}</svg>`;
  function ring(p, size, stroke, cls) {
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const v = Math.max(0, Math.min(1, p));
    return `<svg class="ring ${cls || ""}" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle class="ring-bg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"/>
      <circle class="ring-fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" stroke-dasharray="${(c * v).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>`;
  }

  // ---------- theme ----------
  const THEME_KEY = "ehugbo-theme";
  function effectiveTheme() {
    const t = document.documentElement.getAttribute("data-theme");
    if (t === "dark" || t === "light") return t;
    try { return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; } catch (e) { return "light"; }
  }
  function setTheme(mode) {
    if (mode === "light" || mode === "dark") { document.documentElement.setAttribute("data-theme", mode); ls.set(THEME_KEY, mode); }
    else { document.documentElement.removeAttribute("data-theme"); ls.set(THEME_KEY, "system"); }
  }
  (function restoreTheme() {
    const saved = ls.get(THEME_KEY) || ls.get("fml-theme");
    if (saved === "light" || saved === "dark") document.documentElement.setAttribute("data-theme", saved);
  })();
  function themeToggle() {
    const dark = effectiveTheme() === "dark";
    return `<button type="button" class="theme-toggle${dark ? " is-dark" : ""}" data-act="theme" role="switch" aria-checked="${dark}" aria-label="Dark theme">
      <span class="tt-sun" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></span>
      <span class="tt-moon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg></span>
      <span class="tt-knob" aria-hidden="true"></span>
    </button>`;
  }

  // ---------- illustrations (pure SVG, lit with gradients; study and research motifs) ----------
  let artSeq = 0;
  function art(kind) {
    const id = "g" + (++artSeq);
    const shadow = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${id}sh)"/>`;
    const shDef = `<radialGradient id="${id}sh"><stop offset="0" stop-color="#001a55" stop-opacity=".3"/><stop offset="1" stop-color="#001a55" stop-opacity="0"/></radialGradient>`;
    const blueDefs = `<linearGradient id="${id}bf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4d86ff"/><stop offset="1" stop-color="#1340c4"/></linearGradient>
      <linearGradient id="${id}bs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a45b8"/><stop offset="1" stop-color="#0a2677"/></linearGradient>
      <linearGradient id="${id}bt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cfe0ff"/><stop offset="1" stop-color="#86a9ff"/></linearGradient>
      <linearGradient id="${id}lf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fd0ff"/><stop offset="1" stop-color="#1e8fd8"/></linearGradient>
      <linearGradient id="${id}ls" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1878b8"/><stop offset="1" stop-color="#0c4f80"/></linearGradient>
      <linearGradient id="${id}lt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e3f5ff"/><stop offset="1" stop-color="#a6dcff"/></linearGradient>`;
    const block = (x, base, w, h, d, c) => `<path d="M${x} ${base - h}h${w}v${h}h-${w}z" fill="url(#${id}${c}f)"/>
      <path d="M${x + w} ${base - h}l${d} -${d * 0.6}v${h}l-${d} ${d * 0.6}z" fill="url(#${id}${c}s)"/>
      <path d="M${x} ${base - h}l${d} -${d * 0.6}h${w}l-${d} ${d * 0.6}z" fill="url(#${id}${c}t)"/>`;
    let body = "";
    let vb = "0 0 120 110";
    if (kind === "wave") {
      vb = "0 0 130 110";
      const hs = [16, 30, 52, 38, 64, 44, 26, 40, 20];
      body = `<defs>${shDef}${blueDefs}</defs>${shadow(64, 98, 56, 7)}${hs.map((h, i) => block(10 + i * 12, 92, 7, h, 4, i % 3 === 1 ? "l" : "b")).join("")}`;
    } else if (kind === "bars") {
      vb = "0 0 130 110";
      body = `<defs>${shDef}${blueDefs}</defs>${shadow(64, 98, 56, 7)}${block(18, 94, 22, 30, 10, "b")}${block(48, 94, 22, 50, 10, "b")}${block(78, 94, 22, 72, 10, "l")}`;
    } else if (kind === "books") {
      vb = "0 0 130 110";
      body = `<defs>${shDef}${blueDefs}</defs>${shadow(62, 98, 54, 7)}${block(22, 94, 70, 14, 16, "b")}${block(28, 80, 62, 13, 16, "l")}${block(20, 67, 70, 14, 16, "b")}`;
    } else if (kind === "doc") {
      body = `<defs>${shDef}${blueDefs}<linearGradient id="${id}pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe7fb"/></linearGradient></defs>${shadow(60, 100, 42, 7)}
        <path d="M36 14h36l16 16v62H36z" fill="url(#${id}bs)" transform="translate(5 3)"/>
        <path d="M36 14h36l16 16v62H36z" fill="url(#${id}pg)"/><path d="M72 14v16h16" fill="#c4d3f6"/>
        <path d="M45 44h34M45 54h34M45 64h22" stroke="#86a9ff" stroke-width="4" stroke-linecap="round"/>
        <circle cx="80" cy="80" r="14" fill="url(#${id}bf)"/><path d="m73 80 5 5 9-10" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    } else if (kind === "chat") {
      body = `<defs>${shDef}<linearGradient id="${id}ch" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5c93ff"/><stop offset="1" stop-color="#0f3bb5"/></linearGradient>
        <linearGradient id="${id}ch2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9e4fb"/></linearGradient></defs>
        ${shadow(60, 100, 44, 7)}
        <path d="M30 30h52a14 14 0 0 1 14 14v22a14 14 0 0 1 -14 14h-30l-16 12v-12h-6a14 14 0 0 1 -14 -14v-22a14 14 0 0 1 14 -14z" fill="url(#${id}ch)"/>
        <path d="M32 33h46a12 12 0 0 1 12 12v3h-70v-3a12 12 0 0 1 12 -12z" fill="#fff" opacity=".18"/>
        <circle cx="42" cy="56" r="5" fill="url(#${id}ch2)"/><circle cx="58" cy="56" r="5" fill="url(#${id}ch2)"/><circle cx="74" cy="56" r="5" fill="url(#${id}ch2)"/>`;
    } else if (kind === "nodes") {
      const orb = (n, a, b, c) => `<radialGradient id="${id}o${n}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`;
      body = `<defs>${shDef}${orb(1, "#b9d1ff", "#3570ff", "#0a2a8a")}${orb(2, "#d9f2ff", "#3aa9ee", "#0c5a92")}</defs>${shadow(60, 100, 46, 7)}
        <path d="M34 66 60 34l28 30-26 18z" stroke="#86a9ff" stroke-width="3" fill="none"/>
        <circle cx="34" cy="66" r="14" fill="url(#${id}o1)"/><circle cx="60" cy="34" r="12" fill="url(#${id}o2)"/><circle cx="88" cy="64" r="13" fill="url(#${id}o1)"/><circle cx="62" cy="82" r="9" fill="url(#${id}o2)"/>
        <ellipse cx="29" cy="60" rx="5" ry="3" fill="#fff" opacity=".45"/><ellipse cx="56" cy="29" rx="4" ry="2.4" fill="#fff" opacity=".5"/>`;
    } else {
      // open book (study session)
      body = `<defs>${shDef}${blueDefs}<linearGradient id="${id}pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dbe5fb"/></linearGradient></defs>${shadow(60, 100, 50, 7)}
        <path d="M14 34c16-6 30-6 46 4v52c-16-9-30-9-46-4z" fill="url(#${id}bs)" transform="translate(0 4)"/><path d="M106 34c-16-6-30-6-46 4v52c16-9 30-9 46-4z" fill="url(#${id}bs)" transform="translate(0 4)"/>
        <path d="M16 32c15-5 29-5 44 4v52c-15-8-29-8-44-4z" fill="url(#${id}pg)"/><path d="M104 32c-15-5-29-5-44 4v52c15-8 29-8 44-4z" fill="url(#${id}pg)"/>
        <path d="M24 46c9-2 18-2 28 2M24 56c9-2 18-2 28 2M68 48c9-4 18-4 28-2M68 58c9-4 18-4 28-2" stroke="#86a9ff" stroke-width="3" stroke-linecap="round" fill="none"/>
        <path d="M60 36v52" stroke="#1340c4" stroke-width="2"/>`;
    }
    return `<svg class="art art-${kind}" viewBox="${vb}" aria-hidden="true">${body}</svg>`;
  }

  function renderTabs() {
    $("#tabs").innerHTML = TABS.map(([id, t]) => `<button type="button" role="tab" class="tab${ui.tab === id ? " on" : ""}" data-tab="${id}" aria-selected="${ui.tab === id}">${icon(id)}<span>${t}</span></button>`).join("");
    const n = weekNow();
    const wk = Math.min(Math.max(n, 0), TOTAL);
    const BOTTOM = ["today", "roadmap", "projects", "admissions"];
    const inMore = !BOTTOM.includes(ui.tab);
    const bn = $("#bottomnav");
    if (bn) bn.innerHTML = BOTTOM.map((id) => `<button type="button" class="bn${ui.tab === id && !ui.more ? " on" : ""}" data-tab="${id}">${icon(id)}<span>${TABS.find((t) => t[0] === id)[1]}</span></button>`).join("")
      + `<button type="button" class="bn${inMore || ui.more ? " on" : ""}" data-act="toggle-more" aria-expanded="${ui.more}">${icon("more")}<span>More</span></button>`;
    const sheet = $("#moresheet");
    if (sheet) {
      sheet.hidden = !ui.more;
      sheet.innerHTML = `<div class="sheet-scrim" data-act="toggle-more"></div><div class="sheet" role="dialog" aria-label="More sections"><span class="grab"></span><div class="sheet-grid">${TABS.filter(([id]) => !BOTTOM.includes(id)).map(([id, t]) => `<button type="button" class="qa${ui.tab === id ? " on" : ""}" data-tab="${id}"><span class="qa-ico">${icon(id)}</span><span>${t}</span></button>`).join("")}</div></div>`;
    }
    const th = $("#themeslot");
    if (th) th.innerHTML = themeToggle();
    const tt = $("#toptitle");
    if (tt) tt.textContent = (TABS.find((t) => t[0] === ui.tab) || [0, ""])[1];
    const foot = $("#sidefoot");
    if (foot) foot.innerHTML = `<div class="sf-ring">${ring(wk / TOTAL, 52, 5)}<span class="mono">${n === 0 ? "–" : wk}</span></div>
      <div><p class="sf-k">${n === 0 ? `Starts ${fmt(PLAN.start, { weekday: "short", day: "numeric", month: "short" })}` : n > TOTAL ? "Programme period ended" : `Week ${wk} of 52`}</p><p class="sf-v">${pct(overallPct())} of essential items done</p></div>`;
  }

  function render() {
    renderTabs();
    const views = { today: vToday, roadmap: vRoadmap, projects: vProjects, admissions: vAdmissions, mentors: vMentors, finder: vFinder, messages: vMessages, studies: vStudies, progress: vProgress, settings: vSettings };
    $("#view").innerHTML = `<div class="view-in">${(views[ui.tab] || vToday)()}</div>`;
    renderOverlay();
    renderSyncBadge();
    if (ui.toast) { showToast(ui.toast); ui.toast = ""; }
  }
  let overlayKey = null;
  function renderOverlay(force) {
    const o = $("#overlay");
    if (!o) return;
    const k = ui.drawer ? ui.drawer.kind + ":" + (ui.drawer.id || "") : null;
    if (k === overlayKey && !force) return;
    if (k === overlayKey && force && k === null) return;
    overlayKey = k;
    if (k === null) { o.innerHTML = ""; o.hidden = true; document.body.classList.remove("locked"); return; }
    const keepScroll = o.querySelector(".drawer") ? o.querySelector(".drawer").scrollTop : 0;
    o.hidden = false;
    document.body.classList.add("locked");
    const label = { contact: "Contact details", phrase: "Phrase", material: "Study block", programme: "Programme" }[ui.drawer.kind] || "Details";
    o.innerHTML = `<div class="drawer-scrim" data-act="close-drawer"></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="${label}">
        <button type="button" class="x drawer-x" data-act="close-drawer" aria-label="Close">×</button>
        ${drawerBody()}
      </aside>`;
    const d = o.querySelector(".drawer");
    if (force && keepScroll) d.scrollTop = keepScroll;
    else { const first = o.querySelector("input:not([type=hidden]),textarea,select,.drawer-x"); if (first && !force) first.focus(); }
  }
  function drawerBody() {
    const d = ui.drawer;
    if (d.kind === "contact") return contactForm(d.id === "new" ? (d.prefill || {}) : PR()[d.id] || {});
    if (d.kind === "phrase") return phraseForm(d.id === "new" ? {} : R().phrases[d.id] || {});
    if (d.kind === "material") return materialAddForm();
    if (d.kind === "programme") return programmeForm();
    return "";
  }
  let toastTimer;
  function showToast(text) {
    const el = $("#toast");
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
  }

  // ---------- layout helpers ----------
  const sub = (scope, def) => ui.sub[scope] || def;
  function segtabs(scope, options, current, cls) {
    return `<div class="segtabs${cls ? " " + cls : ""}" role="tablist">${options.map(([k, t, badge]) => `<button type="button" role="tab" class="st${current === k ? " on" : ""}" data-sub="${scope}:${k}" aria-selected="${current === k}"><span>${t}</span>${badge != null && badge !== "" ? `<span class="st-b">${badge}</span>` : ""}</button>`).join("")}</div>`;
  }
  const PAGE_ART = { roadmap: "bars", projects: "wave", admissions: "doc", mentors: "nodes", finder: "nodes", messages: "chat", studies: "books", progress: "bars", settings: "nodes" };
  function pageHead(eyebrow, title, lede, right) {
    const a = PAGE_ART[ui.tab];
    return `<header class="phead">${a ? `<div class="ph-art">${art(a)}</div>` : ""}<div class="ph-text"><p class="eyebrow">${eyebrow}</p><h1>${title}</h1>${lede ? `<p class="lede">${lede}</p>` : ""}</div>${right ? `<div class="ph-right">${right}</div>` : ""}</header>`;
  }
  const countKeys = (keys) => `${doneOf(keys)}/${keys.length}`;
  const initials = (name) => (name || "?").trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();

  // ---------- materials: separate 3-day plans per class document ----------
  const allMaterials = () => [...MAT, ...(ST().materials || [])];
  const matOf = (id) => allMaterials().find((m) => m.id === id);
  const bkey = (m, b) => `${m.id}:${b.id}`;
  const mst = (k) => P().materials[k] || {};
  const blocksOf = (m) => m.days.flatMap((d) => d.blocks.map((b) => Object.assign({ day: d.d }, b)));
  const blockPages = (m, b) => mst(bkey(m, b)).pages || b.pages;
  const blockDone = (m, b) => mst(bkey(m, b)).state === "done";
  function resumeTarget() {
    const r = P().resume;
    const firstOpen = (m) => blocksOf(m).find((x) => !blockDone(m, x));
    if (r) {
      const m = matOf(r.material);
      if (m) {
        const b = blocksOf(m).find((x) => x.id === r.block);
        if (b && !blockDone(m, b)) return { m, b };
        const nx = firstOpen(m);
        if (nx) return { m, b: nx };
      }
    }
    for (const m of allMaterials()) { const nx = firstOpen(m); if (nx) return { m, b: nx }; }
    return null;
  }
  const blockLabel = (m, b) => `Day ${b.day}, Block ${blocksOf(m).filter((x) => x.day === b.day).findIndex((x) => x.id === b.id) + 1}`;
  function setResume(m, b) { P().resume = { material: m.id, block: b.id }; }

  function blockView(m, b) {
    const k = bkey(m, b);
    const s = mst(k);
    const fb = (s.feedback || []).map((f) => `<li class="${f.ok ? "ok" : "fix"}">${f.ok ? "✓" : "↻"} ${esc(f.text)}</li>`).join("");
    const dataTable = b.data ? `<table class="mini"><caption class="muted small">${esc(b.dataNote || "")}</caption><thead><tr><th>Recording</th><th>Seconds</th><th>Label</th></tr></thead><tbody>${b.data.map((r) => `<tr><td>${esc(r[0])}</td><td class="mono">${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("")}</tbody></table>` : "";
    const isResume = P().resume && P().resume.material === m.id && P().resume.block === b.id;
    return `<article class="panel block-view" id="block-${esc(b.id)}">
      <div class="bv-head"><div><p class="eyebrow">${esc(m.title)} · ${blockLabel(m, b)} · pp. <span class="mono">${esc(blockPages(m, b))}</span>${b.pagesEstimated && !s.pages ? ` <span class="muted">(estimate; edit below)</span>` : ""}</p>
        <h3>${esc(b.title)}</h3><p class="muted small">About ${b.mins} min${s.source === "prior" ? " · recorded from your earlier session" : ""}</p></div>
        <div class="bv-state">${isResume ? pill("Resume here", "accent") : ""}${blockDone(m, b) ? pill("Done", "good") : s.answer || s.revealed ? pill("In progress", "") : pill("Not started", "")}</div></div>
      <details class="worked"${s.revealed || blockDone(m, b) ? "" : " open"}><summary>Worked example</summary><p>${esc(b.worked)}</p></details>
      ${dataTable}
      <div class="exercise"><p class="eyebrow">Your turn: question first</p><p class="q">${esc(b.exercise.q)}</p>
        <label class="field"><span>Your answer (saved as you type)</span><textarea rows="3" data-mat-answer="${esc(k)}" placeholder="Write your working here before revealing">${esc(s.answer || "")}</textarea></label>
        ${s.revealed ? `<div class="reveal"><p class="eyebrow">Reasoning</p><p>${esc(b.exercise.reveal)}</p>
            ${b.code ? `<pre class="code"><code>${esc(b.code)}</code></pre><button type="button" class="btn sm" data-copy="${esc(b.code)}">Copy code</button>` : ""}
            <p class="eyebrow">How did you do? (your judgement; nothing is marked for you)</p>
            <div class="seg">${[["right", "I got it right"], ["partly", "Partly"], ["not", "Not yet"]].map(([v, t]) => `<button type="button" class="${s.self === v ? "on" : ""}" data-act="mat-self" data-k="${esc(k)}" data-v="${v}">${t}</button>`).join("")}</div></div>`
          : `<button type="button" class="btn" data-act="mat-reveal" data-k="${esc(k)}">Reveal the reasoning</button>`}
      </div>
      ${fb ? `<div class="feedback"><p class="eyebrow">Feedback recorded</p><ul class="fb">${fb}</ul></div>` : ""}
      <p class="small"><b>Check yourself:</b> ${esc(b.assess)}</p>
      <div class="fields">
        <label class="field"><span>Pages for this block</span><input data-mat-pages="${esc(k)}" value="${esc(blockPages(m, b))}"></label>
        <label class="field wide"><span>Next time, start here</span><input data-mat-note="${esc(k)}" value="${esc(s.note || "")}" placeholder="e.g. Redo the distances with k = 5"></label>
      </div>
      <div class="actions">
        <label class="chk inline"><input type="checkbox" data-mat-done="${esc(k)}"${blockDone(m, b) ? " checked" : ""}><span>Block done (untick any time)</span></label>
        ${isResume ? "" : `<button type="button" class="btn sm" data-act="mat-resume" data-k="${esc(k)}">Resume from here next time</button>`}
      </div>
    </article>`;
  }

  function materialHtml(m) {
    const blocks = blocksOf(m);
    const done = blocks.filter((b) => blockDone(m, b)).length;
    const sel = ui.mat === m.id && ui.block ? blocks.find((b) => b.id === ui.block) : null;
    const r = resumeTarget();
    return `<section class="panel material">
      <div class="proj-head"><div class="pp-ring big">${ring(done / blocks.length, 64, 6)}<span>${done}/${blocks.length}</span></div>
        <div><p class="eyebrow">${esc(m.kind || "Material")} · ${m.pages} pages · needed ${esc(m.needed || "now")}</p><h2>${esc(m.title)}</h2>
        <p class="small"><b>For the flagship:</b> ${esc(m.flagship || "")}</p><p class="small"><b>One small action:</b> ${esc(m.action || "")}</p></div></div>
      <div class="days">${m.days.map((d) => `<div class="day"><p class="eyebrow">Day ${d.d} · pp. ${esc(d.pages)}</p><p class="small muted">${esc(d.title || "")}</p>
        <ol class="blocks">${d.blocks.map((b) => { const bb = Object.assign({ day: d.d }, b); const st = blockDone(m, bb) ? "done" : r && r.m.id === m.id && r.b.id === b.id ? "resume" : ""; return `<li class="${st}"><button type="button" class="linkish" data-act="open-block" data-m="${esc(m.id)}" data-b="${esc(b.id)}">${esc(b.title)}</button><span class="muted small"> · ${b.mins} min${st === "done" ? " · done" : st === "resume" ? " · resume here" : ""}</span></li>`; }).join("")}</ol></div>`).join("")}</div>
      ${m.prior ? `<details class="optional"><summary>Optional reading: prior research</summary><p class="small"><b>Source:</b> ${m.prior.url ? link(m.prior.url, m.prior.source) : esc(m.prior.source)}</p><p class="small"><b>What it did well:</b> ${esc(m.prior.didWell)}</p><p class="small"><b>A documented limitation:</b> ${esc(m.prior.limitation)}</p></details>` : ""}
    </section>${sel ? blockView(m, sel) : ""}`;
  }
  function materialAddForm() {
    return `<form class="panel form" id="material-form"><h3>Add a class document</h3>
      <p class="muted small">Each document gets its own 3-day plan, separate from the weekly roadmap.</p>
      <div class="fields">
        <label class="field wide"><span>Title *</span><input name="title" required></label>
        <label class="field"><span>Pages</span><input name="pages" type="number" min="1" inputmode="numeric"></label>
        <label class="field"><span>Needed</span><select name="needed"><option value="now">Now</option><option value="later">Later</option></select></label>
        <label class="field"><span>Day 1 pages</span><input name="d1" placeholder="1–20"></label>
        <label class="field"><span>Day 2 pages</span><input name="d2" placeholder="21–40"></label>
        <label class="field"><span>Day 3 pages</span><input name="d3" placeholder="41–60"></label>
        <label class="field wide"><span>How it applies to the flagship</span><input name="flagship"></label>
        <label class="field wide"><span>One small action</span><input name="action"></label>
      </div>
      <div class="actions"><button type="submit" class="btn primary">Add material</button><button type="button" class="btn" data-act="close-drawer">Cancel</button></div></form>`;
  }

  // ---------- sessions, priorities and capacity ----------
  const sessions = () => P().sessions || [];
  const lastSession = () => sessions()[sessions().length - 1] || null;
  function nextWeekItem(n) {
    const w = weekOf(n);
    const order = [
      ...w.skills.map((s, i) => [key(w, "s" + i), "Learn: " + s]),
      ...w.drills.map((d, i) => (isExt(d) ? null : [key(w, "d" + i), "Drill: " + d[0]])).filter(Boolean),
      ...w.problem.tasks.map((t, i) => [key(w, "t" + i), "Problem: " + t]), [key(w, "p"), "Write up the problem"],
      ...w.quiz.map((q, i) => [key(w, "q" + i), "Quiz: " + q[0]]), ...w.carry.tasks.map((t, i) => [key(w, "c" + i), "Carry-over: " + t]),
      [key(w, "a"), "Assessment"], [key(w, "v"), "Deliverable: " + w.deliverable], [key(w, "n"), "Network: " + w.net],
    ];
    return order.find((x) => !isChecked(x[0])) || null;
  }
  function researchNext() {
    const ph = Object.values(R().phrases).filter((p) => p && !p.deleted);
    const unconf = ph.filter((p) => !p.confirmedOn);
    if (unconf.length) return { title: `Enter or review the ${ph.length} Ẹhugbo expressions`, mins: 15, done: "You have checked each phrase's original, meaning, label and context, and pressed “Confirm as entered”.", go: "projects:phrases" };
    const fl = R().projects.flagship;
    if (fl && (fl.stage === "idea")) return { title: "Scope the flagship: confirm the research question and the first experiment", mins: 30, done: "Both fields read as your own words; then set the stage to Scoped.", go: "projects:flagship" };
    const m = fl && fl.milestones.find((x) => !x.done);
    if (m) return { title: m.t, mins: 45, done: "Tick it when there is evidence (a file, link or note) attached.", go: "projects:flagship" };
    return { title: "Add one piece of evidence to a project", mins: 20, done: "Evidence saved with a link.", go: "projects:evidence" };
  }
  // Personal sprint tasks for the primary application, with the user's own due dates.
  const primaryProg = () => AD.PROGRAMMES.find((p) => p.primary) || AD.PROGRAMMES[0];
  const appRec = (id) => A().apps[id || primaryProg().id];
  const taskDue = (t, id) => appRec(id).due[t.id] || t.due;
  const taskDone = (t, id) => !!appRec(id).tasks[t.id];
  function schoolDeadline(pg) {
    const rec = appRec(pg.id);
    if (rec.deadline && rec.deadline.at) return Object.assign({ tz: pg.tz }, rec.deadline);
    return Object.assign({ tz: pg.tz }, pg.deadline);
  }
  function urgentItems() {
    const t = today();
    const items = [];
    AD.SPRINT.forEach((task, i) => {
      if (taskDone(task)) return;
      const due = taskDue(task);
      const d = daysBetween(t, due);
      if (d <= 1) items.push({ kind: "Application", title: task.title, due, d, mins: task.mins, go: "admissions:sprint", order: i });
    });
    const dl = schoolDeadline(primaryProg());
    if (dl.at && hoursUntil(dl.at) > 0 && hoursUntil(dl.at) < 24 * 21) items.push({ kind: "School deadline", title: `MBZUAI application deadline${dl.status === "verified" ? "" : " (lead, not yet verified)"}`, at: dl.at, d: Math.floor(hoursUntil(dl.at) / 24), go: "admissions:overview", order: 99 });
    ST().deadlines.forEach((x) => {
      if (x.done || !x.due) return;
      const d = daysBetween(t, x.due);
      if (d <= 7) items.push({ kind: "Miva", title: `${x.type}: ${x.title}`, due: x.due, d, go: "studies:deadlines", order: 50 });
    });
    return items.sort((a, b) => a.d - b.d || a.order - b.order);
  }
  function capacity(n) {
    const w = weekOf(n);
    const avail = S().routine.reduce((a, r) => a + Number(r.mins || 0), 0);
    let learn = Math.round(w.hours[0] * 60);
    if (PP().exam[w.id]) learn = Math.round(learn / 2);
    const ws = weekStart(n), we = weekEnd(n);
    const adm = AD.SPRINT.filter((t) => !taskDone(t) && taskDue(t) <= we).reduce((a, t) => a + t.mins, 0);
    const choice = PP().choices[w.id] || "";
    const adjLearn = choice === "sprint" ? Math.min(learn, 120) : choice === "spread" ? Math.round(learn * 0.6) : learn;
    return { w, avail, learn, adm, need: learn + adm, adjNeed: adjLearn + adm, choice };
  }
  const hrs = (mins) => `${Math.round(mins / 6) / 10} h`;
  function returnMode() {
    const n = weekNow();
    if (n < 1 || n > TOTAL) return false;
    const last = lastSession();
    const since = last ? daysBetween(last.date, today()) : daysBetween(PLAN.start, today());
    return since >= 3;
  }
  function backlog(n) {
    const out = [];
    for (let i = 1; i < Math.min(n, TOTAL + 1); i++) { const k = essentialKeys(i); const left = k.length - doneOf(k); if (left) out.push({ n: i, left, total: k.length }); }
    return out;
  }

  // The study-session card: where you stopped, the next concrete action, time, and what counts as done.
  function sessionCard() {
    const n = weekNow();
    const r = resumeTarget();
    const last = lastSession();
    const mode = S().sessionMode === "short" ? "short" : "full";
    const budget = mode === "short" ? Number(S().sessionShort) || 30 : Number(S().sessionFull) || 90;
    const stopped = last ? `${fmt(last.date, { weekday: "short", day: "numeric", month: "short" })}: ${esc(last.did || "session recorded")}${last.next ? `<br><b>Note to self:</b> ${esc(last.next)}` : ""}`
      : P().priorNote ? esc(P().priorNote) : "Nothing recorded yet.";
    const wk = n >= 1 && n <= TOTAL ? n : 1;
    const then = n <= TOTAL ? nextWeekItem(wk) : null;
    const nextHtml = r ? `<b>${esc(r.m.title)}, ${blockLabel(r.m, r.b)}:</b> ${esc(r.b.title)}`
      : then ? esc(then[1]) : "Choose your next material in Roadmap › Materials.";
    const mins = r ? Math.min(r.b.mins, budget) : budget;
    const fullExtra = mode === "full" && then ? `<p class="small muted">Then, if time remains: ${esc(then[1])}${n === 0 ? " (Week 1 preview)" : ""}</p>` : "";
    return `<section class="session" aria-label="Study session">
      <div class="ss-top"><span class="ss-brand">${art("book")}<span><b>Study session</b><small>${n === 0 ? "Preparation · Week 1 starts " + fmt(PLAN.start, { weekday: "short", day: "numeric", month: "short" }) : n > TOTAL ? "After the programme period" : `Week ${n} of 52 · ${esc(phaseOf(n).name)}`}</small></span></span>
        <div class="seg sm" role="group" aria-label="Session length">${[["short", `Short · ${S().sessionShort} min`], ["full", `Full · ${S().sessionFull} min`]].map(([k, t]) => `<button type="button" class="${mode === k ? "on" : ""}" data-act="session-mode" data-mode="${k}" aria-pressed="${mode === k}">${t}</button>`).join("")}</div></div>
      <dl class="ss-grid">
        <div><dt>Where you stopped</dt><dd>${stopped}</dd></div>
        <div><dt>Next action</dt><dd>${nextHtml}</dd></div>
        <div><dt>Time</dt><dd>About ${mins} min</dd></div>
        <div><dt>Done when</dt><dd>${r ? "You have answered the question, revealed the reasoning, recorded how you did, and ticked the block." : then ? "The item is ticked (you can untick it)." : "—"}</dd></div>
      </dl>${fullExtra}
      <div class="actions"><button type="button" class="btn primary big" data-act="resume">${icon("play")} Resume learning</button>
        <button type="button" class="btn" data-act="toggle-session" aria-expanded="${ui.sessionOpen}">Record this session</button></div>
      ${ui.sessionOpen ? `<form class="fields session-form" id="session-form">
        <label class="field"><span>Minutes</span><input name="mins" type="number" min="5" max="600" step="5" value="${mins}" inputmode="numeric"></label>
        <label class="field wide"><span>What I did</span><input name="did" required placeholder="e.g. Worked out the KNN distances for 5.2 s"></label>
        <label class="field wide"><span>Next time, start here</span><input name="next" placeholder="e.g. Measuring performance, page 13"></label>
        <div class="actions"><button type="submit" class="btn primary">Save session</button></div></form>` : ""}
    </section>`;
  }

  function priorityList() {
    const r = resumeTarget();
    const n = weekNow();
    const wk = n >= 1 && n <= TOTAL ? n : 1;
    const wi = nextWeekItem(wk);
    const learning = r ? { title: `${r.m.title}: ${r.b.title}`, mins: r.b.mins, done: "Block ticked after you've revealed the reasoning and judged your answer.", act: 'data-act="resume"' }
      : wi ? { title: wi[1], mins: 30, done: "Ticked in the week checklist.", act: `data-goto-week="${wk}"` } : null;
    const rs = researchNext();
    const urg = urgentItems();
    const u = urg[0];
    const li = (k, it, cls) => `<li class="prio-item ${cls || ""}"><span class="pi-k">${k}</span><div class="pi-body"><b>${esc(it.title)}</b>
      <span class="muted small">${it.mins ? `About ${it.mins} min · ` : ""}${it.done ? "Done when: " + esc(it.done) : ""}${it.when || ""}</span></div>${it.btn || ""}</li>`;
    const urgHtml = u ? li(u.kind === "School deadline" ? "Deadline" : u.kind, {
      title: u.title, mins: u.mins,
      when: u.at ? `${fmtAt(u.at, "Asia/Dubai")} UAE · ${fmtAt(u.at, TZ, { weekday: undefined, year: undefined })} Lagos · ${untilLabel(u.at)}` : u.d < 0 ? `<span class="bad-text">${-u.d} d overdue (your own date)</span>` : u.d === 0 ? "Due today (your own date)" : `Due ${fmt(u.due, { weekday: "short", day: "numeric", month: "short" })}`,
      btn: `<button type="button" class="btn sm" data-sub-go="${u.go}">Open</button>`,
    }, u.d < 0 ? "late" : "") : li("Time-sensitive", { title: "Nothing urgent today or tomorrow", when: "" });
    return `<section class="panel priorities"><h3>${icon("flag")} Today's priorities <span class="muted small">at most three</span></h3>
      <ol class="prio-list">
        ${learning ? li("Learning", Object.assign({}, learning, { btn: `<button type="button" class="btn sm" ${learning.act}>Start</button>` })) : ""}
        ${li("Research", Object.assign({}, rs, { btn: `<button type="button" class="btn sm" data-sub-go="${rs.go}">Open</button>` }))}
        ${urgHtml}
      </ol>
      ${urg.length > 1 ? `<details class="more-urgent"><summary class="linkish">${urg.length - 1} more time-sensitive item${urg.length > 2 ? "s" : ""}</summary><ul class="plist">${urg.slice(1).map((x) => `<li><span><b>${esc(x.title)}</b> <span class="muted small">· ${esc(x.kind)} · ${x.at ? untilLabel(x.at) : x.d < 0 ? `${-x.d} d overdue` : x.d === 0 ? "today" : fmt(x.due)}</span></span><button type="button" class="btn sm" data-sub-go="${x.go}">Open</button></li>`).join("")}</ul></details>` : ""}
    </section>`;
  }

  function capacityPanel(n) {
    if (n < 1 || n > TOTAL) return "";
    const c = capacity(n);
    const short = c.need > c.avail;
    const opts = [
      ["sprint", "Application first", "This week, study only the resume block and the Learn items. The rest waits."],
      ["spread", "Spread the week", "Move the Problem and Assess parts into next week."],
      ["more", "Add study time", "Add or lengthen sessions in Settings."],
    ];
    const chosen = opts.find((o) => o[0] === c.choice);
    return `<section class="panel capacity${short && !chosen ? " warn-note" : ""}"><h3>${icon("hours")} This week's time</h3>
      <p>Learning ≈ <b>${hrs(c.learn)}</b>${PP().exam[c.w.id] ? " (exam week: halved)" : ""} + application tasks ≈ <b>${hrs(c.adm)}</b> = <b>${hrs(c.need)}</b>. Your routine gives <b>${hrs(c.avail)}</b>.</p>
      ${short ? `<p class="small">${chosen ? `You chose <b>${esc(chosen[1])}</b>: about ${hrs(c.adjNeed)} needed.` : `<b>Shortfall: ${hrs(c.need - c.avail)}.</b> Choose what moves. School deadlines never move; only your own study items do.`}</p>
        <div class="choice-row">${opts.map(([k, t, d]) => `<button type="button" class="choice${c.choice === k ? " on" : ""}" data-act="cap-choice" data-v="${k}" aria-pressed="${c.choice === k}"><b>${t}</b><small>${d}</small></button>`).join("")}</div>`
        : `<p class="small muted">That fits. Extension drills are optional.</p>`}
    </section>`;
  }

  function todayPlanList() {
    const dow = dowOf(today());
    const items = [
      ...S().routine.filter((r) => Number(r.day) === dow).map((r) => ({ start: r.start, html: `${esc(r.label)} <em>(${r.mins} min)</em>` })),
      ...todaysClasses().map((c) => ({ start: c.start, cls: "school", html: `Class: ${esc(courseName(c.course))}${c.place ? " · " + esc(c.place) : ""}` })),
    ].sort((a, b) => a.start.localeCompare(b.start));
    return items.length ? `<ul class="plan">${items.map((x) => `<li${x.cls ? ` class="${x.cls}"` : ""}><span class="mono">${esc(x.start)}</span><span>${x.html}</span></li>`).join("")}</ul>` : `<p class="muted small">No sessions or classes scheduled today.</p>`;
  }

  function vToday() {
    const n = weekNow();
    const t = today();
    const h = lagosHour();
    const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    const first = (S().name || "").split(" ")[0];
    const tab = sub("today", "now");
    const bl = n >= 2 ? backlog(Math.min(n, TOTAL + 1)) : [];
    const tabs = [["now", "Today"], ["week", n === 0 ? "Week 1 preview" : "This week"], ["review", "Review"], ["backlog", "Backlog", bl.length || null]];
    const head = pageHead(`${fmtLong(t)} · Lagos time`, `${greet}${first ? ", " + esc(first) : ""}`, "", segtabs("today", tabs, tab));
    const wk = n >= 1 && n <= TOTAL ? n : n === 0 ? 1 : TOTAL;
    if (tab === "week") return head + weekBody(wk, true);
    if (tab === "review") { const items = spacedReview(wk); return head + (items.length ? reviewHtml(wk) : `<section class="panel empty-state"><h3>Nothing to review yet</h3><p class="muted">From Week 2, this shows one question each from 1, 2, 4 and 8 weeks back, changing daily.</p></section>`); }
    if (tab === "backlog") return head + `<section class="panel"><h3>Backlog</h3><p class="muted small">Unticked essential items from earlier weeks. It never blocks this week; pick one item only if you have spare time.</p>
      ${bl.length ? `<ul class="plist">${bl.map((b) => `<li><span><b>Week ${b.n}</b> · ${esc(weekOf(b.n).title)} <span class="muted small">${b.left} of ${b.total} left</span></span><button type="button" class="btn sm" data-goto-week="${b.n}">Open</button></li>`).join("")}</ul>` : `<p class="muted">Nothing outstanding.</p>`}</section>`;

    let banner = "";
    if (n === 0) banner = `<section class="notice"><p class="eyebrow">Starts Monday, 7 December</p><h2>Week 1: ${esc(weekOf(1).title)}</h2><p class="muted">You can prepare now: resume your KNN block, check the three phrases, and verify the MBZUAI facts on the official pages.</p></section>`;
    else if (n > TOTAL) banner = `<section class="notice"><p class="eyebrow">The 52-week programme period ended on ${fmt(weekEnd(TOTAL), { day: "numeric", month: "long", year: "numeric" })}</p><h2>Completion is what you finished, not the calendar</h2><p class="muted">${pct(overallPct())} of essential items are ticked. Unticked work stays available in the Roadmap and Backlog.</p></section>`;
    const back = returnMode() ? `<section class="panel return"><h3>Welcome back</h3><p>A 30-minute return session: <b>1.</b> reread your last note (2 min) · <b>2.</b> answer one review question (5 min) · <b>3.</b> resume where you stopped (about 20 min).</p>
      <div class="actions"><button type="button" class="btn sm" data-sub="today:review">Review question</button>${bl.length ? `<button type="button" class="btn sm ghost" data-sub="today:backlog">See backlog (${bl.length} weeks)</button>` : ""}</div></section>` : "";
    const prep = n === 0 ? `<section class="panel"><h3>Before Monday</h3><div class="checks">
        ${chk(`${PID}:prep:colab`, "Open Google Colab and run one cell (5 min)")}
        ${chk(`${PID}:prep:week1`, "Read the Week 1 overview (5 min)")}
        ${chk(`${PID}:prep:verify`, "Open the MBZUAI programme page and note the deadline you see (10 min)")}
        ${chk(`${PID}:prep:routine`, "Check your study times in Settings › Plan & routine (5 min)")}</div></section>` : "";
    return `${head}${banner}${back}
      <div class="today-top">${sessionCard()}${priorityList()}</div>
      ${capacityPanel(n)}${prep}
      <details class="panel today-plan"><summary><b>${icon("hours")} Today's timetable · ${DAY_NAMES[dowOf(t)]}</b></summary>${todayPlanList()}
        <p class="muted small">Times are Lagos time. Change them in Settings, or add them to your calendar from Settings › Reminders.</p></details>`;
  }

  // ---------- week body ----------
  function problemHtml(n) {
    const w = weekOf(n);
    const pr = w.problem;
    const builds = pr.builds.length
      ? `<p class="builds">Uses skills from ${pr.builds.map((b) => `<button type="button" class="chip" data-goto-week="${b}">W${b} ${esc(weekOf(b).title)}</button>`).join(" ")} + this week</p>`
      : `<p class="builds">Uses this week's skills only</p>`;
    return `<div class="problem">
      <p class="eyebrow">Practical problem${PP().exam[w.id] ? " · optional in exam week" : ""}</p>
      <h4>${esc(pr.title)}</h4><p>${esc(pr.context)}</p><p class="small"><b>Data:</b> ${esc(pr.data)}</p>${builds}
      <div class="checks">${pr.tasks.map((t, i) => chk(key(w, "t" + i), esc(t))).join("")}</div>
      <div class="checks tight">${chk(key(w, "p"), "<b>Problem solved</b> and written up in your notebook")}</div>
      <p class="small ehugbo"><b>Ẹhugbo link:</b> ${esc(w.ehugbo)}</p>
    </div>`;
  }
  function drillsHtml(n) {
    const w = weekOf(n);
    return `<div class="drills"><p class="pane-note">${icon("hours")} Essential drills first; extension drills are optional.</p>
      <div class="checks cols">${w.drills.map((d, i) => chk(key(w, "d" + i), `<span class="dn">${i + 1}</span> ${esc(d[0])}${isExt(d) ? ' <span class="pill">extension</span>' : ""}`)).join("")}</div></div>`;
  }
  function assessHtml(n) {
    const w = weekOf(n);
    const carryLabel = n === 1 ? "Cumulative challenge · this week" : `Cumulative challenge · Week ${n - 1} + Week ${n}`;
    return `<div class="grid2 assess-grid">
      <div class="assess"><p class="pane-note">No notes. Answer out loud or on paper, then reveal. Tick only the ones you got right; nothing is ticked for you.</p>
        <div class="quiz">${w.quiz.map((x, i) => `<div class="quiz-item">${chk(key(w, "q" + i), esc(x[0]))}<details class="answer"><summary>Show answer and why</summary><p><b>${esc(x[1])}</b></p><p class="small muted">${esc(x[2])}</p></details></div>`).join("")}</div></div>
      <div class="assess"><div class="carry"><p class="eyebrow">${esc(carryLabel)}</p><h4>${esc(w.carry.title)}</h4><p class="small">${esc(w.carry.scenario)}</p>
        <div class="checks">${w.carry.tasks.map((t, i) => chk(key(w, "c" + i), esc(t))).join("")}</div></div>
        <div class="checks tight">${chk(key(w, "a"), "<b>Assessment passed</b>: at least 3 of 4 quiz answers right and the challenge done without notes. If not, redo the first two drills and try again another day.")}</div></div>
    </div>`;
  }
  function spacedReview(n) {
    const dayIdx = Math.max(0, daysBetween(PLAN.start, today()));
    const items = [];
    [1, 2, 4, 8].forEach((back) => {
      const wn = n - back;
      if (wn < 1) return;
      const w = weekOf(wn);
      const q = w.quiz[dayIdx % w.quiz.length];
      items.push({ w: wn, q: q[0], a: q[1] });
    });
    return items;
  }
  function reviewHtml(n) {
    const items = spacedReview(n);
    return `<section class="panel"><h3>Spaced review <span class="muted small">5 minutes · 1, 2, 4 and 8 weeks back</span></h3>
      <div class="quiz review-grid">${items.map((x) => `<div class="quiz-item"><p><button type="button" class="chip" data-goto-week="${x.w}">W${x.w}</button> ${esc(x.q)}</p><details class="answer"><summary>Show answer</summary><p>${esc(x.a)}</p></details></div>`).join("")}</div>
      <p class="muted small">Got one wrong? Open that week and redo its first two drills.</p></section>`;
  }
  function weekBody(n, compact) {
    const w = weekOf(n);
    const g = weekGroups(n);
    const scope = "week-" + w.id;
    const tab = sub(scope, "learn");
    const tabs = [["learn", "Learn", countKeys(g.learn)], ["practice", "Practice", countKeys(g.practiceEssential)], ["problem", "Problem", countKeys(g.problem)], ["assess", "Assess", countKeys(g.assess)], ["log", "Log", PP().hours[w.id] ? `${PP().hours[w.id]}h` : null]];
    let pane;
    if (tab === "practice") pane = drillsHtml(n);
    else if (tab === "problem") pane = problemHtml(n);
    else if (tab === "assess") pane = assessHtml(n);
    else if (tab === "log") pane = `<div class="week-foot">
        <div class="checks tight">${chk(key(w, "v"), `<b>Deliverable:</b> ${esc(w.deliverable)}`)}</div>
        <label class="field sm"><span>Extra hours (not already in sessions)</span><input id="hours-${w.id}" type="number" min="0" max="80" step="0.5" inputmode="decimal" data-hours="${w.id}" value="${esc(PP().hours[w.id] || "")}" placeholder="0"></label>
        <label class="chk inline"><input type="checkbox" data-exam="${w.id}"${PP().exam[w.id] ? " checked" : ""}><span>Exam week (lighter load)</span></label>
        <label class="field grow"><span>Notes</span><textarea id="note-${w.id}" rows="4" data-note="${w.id}" placeholder="What clicked, what didn't, questions for mentors">${esc(PP().notes[w.id] || "")}</textarea></label></div>`;
    else pane = `<div class="grid2">
        <div class="stack"><p class="small"><b>Objective:</b> ${esc(w.objective)}</p><p class="small muted">About ${w.hours[0]} h essential + ${w.hours[1]} h extension</p>
          <p class="eyebrow">Skills</p><div class="checks">${w.skills.map((s, i) => chk(key(w, "s" + i), esc(s))).join("")}</div></div>
        <div class="stack"><p class="eyebrow">Resources</p><ul class="res">${w.resources.map((r) => `<li>${link(r.u, r.t)}</li>`).join("")}</ul>
          <div class="mtask"><p class="eyebrow">Network task</p><div class="checks">${chk(key(w, "n"), esc(w.net))}</div></div></div></div>`;
    return `<section class="panel week-body">
      <div class="wb-head">${compact ? `<div><p class="eyebrow">Week ${n} · ${weekRange(n)}</p><h3>${esc(w.title)} <span class="muted small">${pct(weekPct(n))} of essentials</span></h3></div>` : ""}${segtabs(scope, tabs, tab, "wb-tabs")}</div>
      <div class="wb-pane">${pane}</div></section>`;
  }

  function vRoadmap() {
    const now = weekNow();
    const tab = sub("roadmap", "weeks");
    const head = pageHead(`52 weeks · from ${fmt(PLAN.start, { day: "numeric", month: "long", year: "numeric" })} (Lagos)`, "Roadmap", "Each week: learn, practise, solve a problem that reuses earlier weeks, then assess yourself. Class documents have their own 3-day plans under Materials.",
      segtabs("roadmap", [["weeks", "Weeks"], ["materials", "Materials", allMaterials().length]], tab));
    if (tab === "materials") {
      const sel = matOf(ui.mat) || allMaterials()[0];
      return head + `<div class="toolbar">${allMaterials().map((m) => `<button type="button" class="chip${sel && sel.id === m.id ? " on" : ""}" data-act="pick-mat" data-m="${esc(m.id)}">${esc(m.title)}</button>`).join("")}<button type="button" class="btn sm" data-act="add-material">${icon("add")} Add material</button></div>
        ${sel ? materialHtml(sel) : `<section class="panel empty-state"><p class="muted">No materials yet.</p></section>`}`;
    }
    const curPhase = now >= 1 && now <= TOTAL ? phaseOf(now).id : 1;
    if (ui.phase == null) ui.phase = curPhase;
    if (!ui.openWeeks.size && now >= 1 && now <= TOTAL) ui.openWeeks.add(now);
    const ph = PLAN.phases.find((x) => x.id === ui.phase) || PLAN.phases[0];
    const picker = `<div class="phase-picker" role="tablist">${PLAN.phases.map((x) => `<button type="button" role="tab" class="pp${x.id === ph.id ? " on" : ""}${x.id === curPhase ? " cur" : ""}" data-phase="${x.id}" aria-selected="${x.id === ph.id}">
        <span class="pp-ring">${ring(rangePct(x.from, x.to), 38, 4)}<span>${x.id}</span></span><span class="pp-text"><b>${esc(x.name)}</b><small>Weeks ${x.from}–${x.to}</small></span></button>`).join("")}</div>`;
    return `${head}${picker}
      <section class="phase">
        <div class="phase-head"><div><p class="eyebrow">Phase ${ph.id} · Weeks ${ph.from}–${ph.to} · ${fmt(weekStart(ph.from), { day: "numeric", month: "short" })} – ${fmt(weekEnd(ph.to), { day: "numeric", month: "short", year: "numeric" })}</p><h2>${esc(ph.name)}</h2><p class="muted">${esc(ph.summary)}</p></div>
        <div class="phase-pct"><span class="mono">${pct(rangePct(ph.from, ph.to))}</span>${bar(rangePct(ph.from, ph.to))}</div></div>
        ${Array.from({ length: ph.to - ph.from + 1 }, (_, i) => ph.from + i).map((n) => {
          const p = weekPct(n);
          const w = weekOf(n);
          const state = n === now ? "current" : p === 1 ? "done" : n < now ? "behind" : "";
          return `<details class="week ${state}" data-week="${n}" id="week-${n}"${ui.openWeeks.has(n) ? " open" : ""}>
            <summary><span class="wn mono">W${n}</span><span class="wt">${esc(w.title)}${n === now ? ' <span class="pill accent">this week</span>' : ""}${PP().exam[w.id] ? ' <span class="pill warn">exam</span>' : ""}</span><span class="wd muted">${weekRange(n)}</span><span class="wp">${bar(p)}<span class="mono small">${pct(p)}</span></span></summary>
            ${ui.openWeeks.has(n) ? weekBody(n, false) : ""}
          </details>`;
        }).join("")}
      </section>`;
  }

  // ---------- projects: research workspace ----------
  const STAGE_NAMES = Object.fromEntries(RS.STAGES);
  const projSeed = (id) => RS.PROJECTS.find((p) => p.id === id);
  const projList = () => [...RS.PROJECTS.map((p) => Object.assign({ id: p.id, kind: p.kind, title: p.title }, R().projects[p.id])), ...(R().custom || []).filter((p) => !p.deleted)];
  const projOf = (id) => R().projects[id] || (R().custom || []).find((p) => p.id === id);
  const projTitle = (id) => { const s = projSeed(id); if (s) return s.title; const c = (R().custom || []).find((p) => p.id === id); return c ? c.title : id; };
  const evidenceFor = (pid) => Object.values(R().evidence).filter((e) => e && !e.deleted && e.project === pid);
  const hasResult = (pid) => evidenceFor(pid).some((e) => e.kind === "result" && e.url);
  // Status shown everywhere (Today, Projects, Admissions, CV): "Proposed" until a real result with evidence exists.
  function projStatus(pid) {
    const p = projOf(pid);
    if (!p) return "Proposed";
    if (!hasResult(pid)) return ["pilot"].includes(p.stage) ? "Proposed · pilot under way" : "Proposed";
    return STAGE_NAMES[p.stage] || "Proposed";
  }
  function stageWarning(pid) {
    const p = projOf(pid);
    if (p && ["evaluated", "documented", "released"].includes(p.stage) && !hasResult(pid)) return `<p class="warn-note small">Stage is “${esc(STAGE_NAMES[p.stage])}”, but no result with a link is recorded under Evidence, so it is still shown as <b>Proposed</b> everywhere (including the CV).</p>`;
    return "";
  }

  function projectPane(pid) {
    const seed = projSeed(pid);
    const p = projOf(pid);
    const ev = evidenceFor(pid);
    const fields = RS.FIELDS.map(([k, label]) => `<label class="field wide"><span>${esc(label)}</span><textarea rows="${k === "findings" ? 3 : 2}" data-proj="${esc(pid)}:${k}" placeholder="${k === "findings" ? "Only real results, with denominators and a link under Evidence" : ""}">${esc((p.fields || {})[k] || "")}</textarea></label>`).join("");
    const companion = seed && seed.id !== "flagship" ? `<div class="fields">
        <label class="field wide"><span>Closest prior work</span><input data-projx="${esc(pid)}:closest" value="${esc(p.closest || "")}"></label>
        <label class="field wide"><span>The new question</span><input data-projx="${esc(pid)}:newQuestion" value="${esc(p.newQuestion || "")}"></label></div>` : "";
    const compB = pid === "compB" ? `<div class="compare"><p class="eyebrow">Compared before recommending</p>
        <table class="mini"><thead><tr><th>Option</th><th>Fit</th><th>Risk</th><th>Cost</th><th></th></tr></thead><tbody>${RS.COMPANION_B_OPTIONS.map((o) => `<tr><td><b>${esc(o.title)}</b></td><td>${esc(o.fit)}</td><td>${esc(o.risk)}</td><td>${esc(o.cost)}</td><td><button type="button" class="btn sm${R().compBChoice === o.id ? " primary" : ""}" data-act="compb" data-v="${o.id}" aria-pressed="${R().compBChoice === o.id}">${R().compBChoice === o.id ? "Chosen" : "Choose"}</button></td></tr>`).join("")}</tbody></table>
        <p class="small muted">Keep every public example independent of confidential employer work: use public tables only and record their source and licence.</p></div>` : "";
    const ms = (p.milestones || []).map((m, i) => `<li class="${m.done ? "is-done" : ""}"><label class="chk inline"><input type="checkbox" data-ms="${esc(pid)}:${i}"${m.done ? " checked" : ""}><span>${esc(m.t)}</span></label>
        <input type="date" class="sm-input" data-ms-due="${esc(pid)}:${i}" value="${esc(m.due || "")}" aria-label="Milestone date">
        <select class="sm-input" data-ms-ev="${esc(pid)}:${i}" aria-label="Evidence"><option value="">No evidence linked</option>${ev.map((e) => `<option value="${esc(e.id)}"${m.evidence === e.id ? " selected" : ""}>${esc(e.claim.slice(0, 50))}</option>`).join("")}</select></li>`).join("");
    const exps = (p.experiments || []).map((x, i) => `<li><span><b>${esc(x.what)}</b> <span class="muted small">${esc(fmt(x.date))} · ${x.outcome === "failed" ? "failed / negative" : x.outcome === "ok" ? "worked" : "inconclusive"}</span><br><span class="small">${esc(x.result || "")}</span></span><button type="button" class="x" data-act="del-exp" data-p="${esc(pid)}" data-i="${i}" aria-label="Remove experiment">×</button></li>`).join("");
    return `<article class="panel project">
      <div class="proj-head"><div><p class="eyebrow">${esc(seed ? seed.kind : "Project")} · ${pill(esc(projStatus(pid)), hasResult(pid) ? "good" : "")}</p><h2>${esc(projTitle(pid))}</h2></div>
        <label class="field sm"><span>Stage</span><select data-stage="${esc(pid)}">${RS.STAGES.map(([k, t]) => `<option value="${k}"${p.stage === k ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>
      ${stageWarning(pid)}
      <div class="stage-track">${RS.STAGES.map(([k, t], i) => `<span class="${RS.STAGES.findIndex((s) => s[0] === p.stage) >= i ? "on" : ""}">${t}</span>`).join("")}</div>
      ${companion}${compB}
      <details class="fold" open><summary><b>Design</b></summary><div class="fields">${fields}</div></details>
      <details class="fold"><summary><b>Milestones</b> <span class="muted small">${(p.milestones || []).filter((m) => m.done).length}/${(p.milestones || []).length}</span></summary><ul class="plist ms">${ms}</ul></details>
      <details class="fold"><summary><b>Experiment log</b> <span class="muted small">including failed ones</span></summary>
        <ul class="plist">${exps || `<li class="muted small">No experiments recorded yet.</li>`}</ul>
        <form class="fields" id="exp-form" data-p="${esc(pid)}">
          <label class="field wide"><span>What you tried</span><input name="what" required></label>
          <label class="field"><span>Date</span><input name="date" type="date" value="${today()}"></label>
          <label class="field"><span>Outcome</span><select name="outcome"><option value="inconclusive">Inconclusive</option><option value="ok">Worked</option><option value="failed">Failed / negative</option></select></label>
          <label class="field wide"><span>Result (with denominators)</span><input name="result" placeholder="e.g. 7/12 correct; failed because…"></label>
          <div class="actions"><button type="submit" class="btn sm">Add to log</button></div></form></details>
      <details class="fold"><summary><b>Repository, report, demo</b></summary><div class="fields">${["repo", "report", "demo"].map((k) => `<label class="field"><span>${k[0].toUpperCase() + k.slice(1)}</span><input type="url" data-plink="${esc(pid)}:${k}" value="${esc((p.links || {})[k] || "")}" placeholder="https://…"></label>`).join("")}</div></details>
      <p class="small muted">Evidence for this project: ${ev.length ? ev.map((e) => link(e.url, e.claim) || esc(e.claim)).join(" · ") : "none yet"} · <button type="button" class="linkish" data-sub="projects:evidence">Add evidence</button></p>
    </article>`;
  }

  const PERMS = [["private", "Private (only you)"], ["research", "Research use (not public)"], ["public", "Approved for public sharing"]];
  const REVIEWS = [["unreviewed", "Not yet reviewed by a speaker"], ["reviewed", "Reviewed by a speaker"], ["disputed", "Speakers disagree"]];
  const KINDS = [["teaching", "Teaching example"], ["reviewed-data", "Speaker-reviewed data"]];
  const label = (arr, k) => (arr.find((x) => x[0] === k) || arr[0])[1];
  function phraseCard(ph) {
    return `<article class="pcard phrase">
      <header><div class="pc-id"><p class="phrase-text" lang="ig">${esc(ph.original)}</p><p class="muted small">“${esc(ph.meaning)}” · <span class="mono">${esc(ph.label)}</span></p></div>
        <div class="row-actions"><button type="button" class="btn sm" data-act="edit-phrase" data-id="${esc(ph.id)}">Edit</button></div></header>
      <p class="small">${esc(ph.context)}</p>
      <p class="small">${pill(esc(label(KINDS, ph.kind)), ph.kind === "reviewed-data" ? "good" : "")} ${pill(esc(label(REVIEWS, ph.review)), ph.review === "reviewed" ? "good" : ph.review === "disputed" ? "warn" : "")} ${pill(esc(label(PERMS, ph.permission)), ph.permission === "public" ? "good" : "")}</p>
      <p class="small muted">Provenance: ${esc(ph.provenance || "not recorded")}${ph.notes ? " · " + esc(ph.notes) : ""}</p>
      ${(ph.variants || []).length ? `<p class="small"><b>Suggested variants</b> (the original stays as entered): ${ph.variants.map((v) => `<span lang="ig">${esc(v.text)}</span> <span class="muted">(${esc(v.by || "unknown")}${v.note ? ": " + esc(v.note) : ""})</span>`).join("; ")}</p>` : ""}
      <div class="actions">${ph.confirmedOn ? `<span class="pill good">Checked by you on ${esc(fmt(ph.confirmedOn))}</span> <button type="button" class="linkish" data-act="unconfirm-phrase" data-id="${esc(ph.id)}">Undo</button>` : `<button type="button" class="btn sm primary" data-act="confirm-phrase" data-id="${esc(ph.id)}">Confirm as entered</button>`}</div>
    </article>`;
  }
  function phraseForm(ph) {
    const isNew = !ph.id;
    const v = (k) => esc(ph[k] || "");
    const sel = (name, arr, cur) => `<select name="${name}">${arr.map(([k, t]) => `<option value="${k}"${cur === k ? " selected" : ""}>${t}</option>`).join("")}</select>`;
    return `<form class="panel form" id="phrase-form" data-id="${esc(ph.id || "")}"><h3>${isNew ? "Add a phrase" : "Edit phrase"}</h3>
      <p class="muted small">Keep the original exactly as given. Suggested spellings go in “variants”, never over the original.</p>
      <div class="fields">
        <label class="field wide"><span>Original (Ẹhugbo) *</span><input name="original" lang="ig" required value="${v("original")}"${isNew ? "" : " readonly"}></label>
        <label class="field wide"><span>Meaning (English gloss)</span><input name="meaning" value="${v("meaning")}"></label>
        <label class="field"><span>Label / task</span><input name="label" value="${v("label")}" placeholder="asking_price"></label>
        <label class="field"><span>Kind</span>${sel("kind", KINDS, ph.kind || "teaching")}</label>
        <label class="field wide"><span>Context</span><input name="context" value="${v("context")}"></label>
        <label class="field wide"><span>Provenance (who gave it, when)</span><input name="provenance" value="${v("provenance")}"></label>
        <label class="field"><span>Review status</span>${sel("review", REVIEWS, ph.review || "unreviewed")}</label>
        <label class="field"><span>Reuse permission</span>${sel("permission", PERMS, ph.permission || "private")}</label>
        <label class="field wide"><span>Notes</span><input name="notes" value="${v("notes")}"></label>
        ${isNew ? "" : `<label class="field wide"><span>Add a suggested variant (optional)</span><input name="variant" lang="ig" placeholder="Variant spelling or form"></label>
        <label class="field"><span>Suggested by</span><input name="variantBy"></label><label class="field"><span>Variant note</span><input name="variantNote"></label>`}
      </div>
      <div class="actions"><button type="submit" class="btn primary">${isNew ? "Add phrase" : "Save"}</button><button type="button" class="btn" data-act="close-drawer">Cancel</button>
        ${isNew ? "" : ui.confirm === "phrase:" + ph.id ? `<span class="confirm">Delete this phrase? <button type="button" class="btn danger sm" data-act="del-phrase" data-id="${esc(ph.id)}">Delete</button><button type="button" class="btn ghost sm" data-act="cancel-confirm">Keep</button></span>` : `<button type="button" class="btn ghost" data-act="ask-del-phrase" data-id="${esc(ph.id)}">Delete…</button>`}</div></form>`;
  }
  function phrasesPane() {
    const list = Object.values(R().phrases).filter((p) => p && !p.deleted);
    const pub = list.filter((p) => p.permission === "public").length;
    return `<section class="panel"><h3>Ẹhugbo phrases <span class="muted small">${list.length} total · ${list.filter((p) => p.review === "reviewed").length} speaker-reviewed · ${pub} approved for public sharing</span></h3>
      <p class="small muted">Teaching examples are kept apart from speaker-reviewed data. Private recordings and contact details never go into a public export.</p>
      <div class="actions"><button type="button" class="btn sm primary" data-act="new-phrase">${icon("add")} Add phrase</button>
        <button type="button" class="btn sm" data-act="export-phrases" data-scope="public">Export public phrases (JSON)</button>
        ${ui.confirm === "export-all-phrases" ? `<span class="confirm small">This export includes private and research-only phrases. Keep the file private. <button type="button" class="btn sm danger" data-act="export-phrases" data-scope="all">Export all</button><button type="button" class="btn sm ghost" data-act="cancel-confirm">Cancel</button></span>` : `<button type="button" class="btn sm ghost" data-act="ask-export-all-phrases">Export all (private)…</button>`}</div>
      <div class="pgrid">${list.map(phraseCard).join("") || `<p class="muted">No phrases yet.</p>`}</div></section>`;
  }
  const EV_KINDS = [["result", "Result"], ["code", "Code"], ["report", "Report / write-up"], ["demo", "Demo"], ["dataset", "Dataset / datasheet"], ["note", "Note"]];
  function evidencePane() {
    const list = Object.values(R().evidence).filter((e) => e && !e.deleted).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    return `<section class="panel"><h3>Evidence <span class="muted small">one record per claim, shared by Today, Projects, Admissions and the CV</span></h3>
      <form class="fields" id="evidence-form">
        <label class="field wide"><span>Claim it supports *</span><input name="claim" required placeholder="e.g. Rule baseline: 9/12 correct on reviewed phrases"></label>
        <label class="field wide"><span>Link</span><input name="url" type="url" placeholder="https://github.com/…"></label>
        <label class="field"><span>Kind</span><select name="kind">${EV_KINDS.map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label>
        <label class="field"><span>Project</span><select name="project">${projList().map((p) => `<option value="${esc(p.id)}">${esc(p.kind || "Project")}</option>`).join("")}</select></label>
        <label class="field"><span>Date</span><input name="date" type="date" value="${today()}"></label>
        <div class="actions"><button type="submit" class="btn sm primary">Add evidence</button></div></form>
      <ul class="plist">${list.map((e) => `<li><span><b>${esc(e.claim)}</b> <span class="muted small">· ${esc(label(EV_KINDS, e.kind))} · ${esc(projSeed(e.project) ? projSeed(e.project).kind : e.project)} · ${esc(fmt(e.date || today()))}</span>${e.url ? `<br>${link(e.url, e.url)}` : `<br><span class="small warn-text">No link: not usable as proof yet</span>`}</span>
        ${ui.confirm === "ev:" + e.id ? `<span class="confirm small"><button type="button" class="btn sm danger" data-act="del-ev" data-id="${esc(e.id)}">Delete</button><button type="button" class="btn sm ghost" data-act="cancel-confirm">Keep</button></span>` : `<button type="button" class="x" data-act="ask-del-ev" data-id="${esc(e.id)}" aria-label="Delete evidence">×</button>`}</li>`).join("") || `<li class="muted">No evidence yet. Projects stay “Proposed” until a result with a link is recorded here.</li>`}</ul></section>`;
  }
  function vProjects() {
    const tab = sub("projects", "flagship");
    const tabs = [["flagship", "Flagship", projStatus("flagship")], ["compA", "Companion A"], ["compB", "Companion B"], ["phrases", "Phrases", Object.values(R().phrases).filter((p) => p && !p.deleted).length], ["evidence", "Evidence", Object.values(R().evidence).filter((e) => e && !e.deleted).length || null]];
    const head = pageHead("Research workspace", "Projects", "Idea → scoped → pilot → evaluated → documented → released. Completed and proposed work are always shown separately.", segtabs("projects", tabs, tab));
    if (tab === "phrases") return head + phrasesPane();
    if (tab === "evidence") return head + evidencePane();
    return head + projectPane(projOf(tab) ? tab : "flagship");
  }

  // ---------- contacts: mentors, peers, supervisors, language collaborators, admissions contacts ----------
  const FOCUS_HELP = ["mnlp", "lowres", "llmeval", "dataset", "asr", "pyml"];
  const roleName = (k) => (NW.ROLES.find((r) => r[0] === k) || NW.ROLES[0])[1];
  const helpName = (k) => (NW.HELP.find((h) => h.id === k) || { t: k }).t;
  const regionOf = (k) => NW.REGIONS.find((r) => r.id === k) || NW.REGIONS[NW.REGIONS.length - 1];
  const stageIdx = (id) => NW.STAGES.findIndex((s) => s.id === id);
  const stageName = (id) => (NW.STAGES.find((s) => s.id === id) || { t: id }).t;
  const relName = (k) => (NW.RELATION.find((r) => r[0] === k) || NW.RELATION[0])[1];
  const sentList = (p) => (p.history || []).filter((h) => h.sent);
  function fitCalc(p) {
    const topic = Math.min(3, (p.help || []).filter((h) => FOCUS_HELP.includes(h)).length);
    let tz = 0;
    try { if (p.tz) tz = Math.abs(tzOffset(p.tz) - tzOffset(TZ)) <= 180 ? 1 : 0; } catch (e) { tz = 0; }
    const parts = [["topic", topic], ["verified", p.sourceUrl && p.checkedOn ? 1 : 0], ["tz", tz], ["route", p.fit && p.fit.route ? 1 : 0], ["recent", p.fit && p.fit.recent ? 1 : 0], ["role", p.fit && p.fit.role ? 1 : 0]];
    const total = parts.reduce((a, x) => a + x[1], 0);
    const ov = p.fitOverride === "" || p.fitOverride == null ? null : Number(p.fitOverride);
    return { parts, total, max: 8, override: Number.isFinite(ov) ? ov : null };
  }
  function fitHtml(p) {
    const f = fitCalc(p);
    const shown = f.override != null ? f.override : f.total;
    return `<details class="fit"><summary>Fit <b>${shown}/${f.max}</b>${f.override != null ? " (manual)" : ""}</summary>
      <ul class="small">${NW.FIT.map((c) => { const v = (f.parts.find((x) => x[0] === c.id) || [0, 0])[1]; return `<li>${v ? "✓" : "–"} ${esc(c.t)}: <b>${v}</b></li>`; }).join("")}</ul>
      <p class="small muted">Calculated ${f.total}/${f.max}${f.override != null ? `; you set ${f.override}` : ""}. Professors and PIs are never filtered out by seniority.</p></details>`;
  }
  function nextAction(p) {
    const o = S().outreach;
    if (p.archived) return null;
    if (p.relation === "stop") return { text: "They asked for no further contact. Don't contact them again.", stop: true };
    if (p.relation === "declined") return { text: "They declined. Don't contact them again unless they invite it.", stop: true };
    if (p.relation === "replied") return { text: "They replied: send a thank-you within 24 hours; ask for a short call only if it fits.", due: today() };
    if (p.stage === "identified") {
      if (o.engagementRule) {
        const days = daysBetween(p.created || today(), today());
        const c = (p.history || []).filter((h) => h.stage === "paper" && h.sent).length;
        if (days < o.engagementDays || c < o.engagementComments) return { text: `Optional engagement rule: ${days}/${o.engagementDays} days, ${c}/${o.engagementComments} comments. Skip it if they publish a contact route, you meet at a conference, they invite contact, or a deadline requires it.` };
      }
      return { text: "Draft one paper comment or one focused question (Messages).", due: today() };
    }
    const sent = sentList(p).length;
    if (p.oneEmailOnly && sent > 0) return { text: "One email only: wait for their reply. Don't follow up." };
    if (p.noFollowUp) return { text: "No follow-ups: wait for their reply." };
    if (p.followUp && (p.followUps || 0) < o.maxFollowUps) return { text: p.followUp <= today() ? "One polite follow-up is due, if you still want to send it." : `Waiting for a reply. A follow-up is allowed from ${fmt(p.followUp)}.`, due: p.followUp };
    return { text: "Waiting for a reply." };
  }
  function localTime(p) {
    if (!p.tz) return "";
    try { return new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: p.tz }).format(new Date()) + " their time"; } catch (e) { return ""; }
  }
  function contactCard(p) {
    const na = nextAction(p);
    const verified = p.sourceUrl && p.checkedOn;
    return `<article class="pcard${p.archived ? " archived" : ""}">
      <header><span class="avatar">${esc(initials(p.name))}</span><div class="pc-id"><b>${esc(p.name)}</b><span class="muted small">${esc(roleName(p.role))}${p.affiliation ? " · " + esc(p.affiliation) : ""}</span></div>
        <div class="row-actions">${verified ? pill("Source checked " + esc(fmt(p.checkedOn)), "good") : pill("Not verified", "warn")}</div></header>
      <p class="small">${(p.help || []).map((h) => `<span class="chip">${esc(helpName(h))}</span>`).join(" ")}</p>
      ${p.paper ? `<p class="small"><b>Their work:</b> ${esc(p.paper)}</p>` : ""}${p.why ? `<p class="small"><b>Why:</b> ${esc(p.why)}</p>` : ""}
      <p class="small muted">${esc(stageName(p.stage || "identified"))} · ${esc(relName(p.relation))}${localTime(p) ? " · " + esc(localTime(p)) : ""}${p.oneEmailOnly ? " · one email only" : ""}${p.noFollowUp ? " · no follow-ups" : ""}</p>
      ${p.archived ? `<p class="small muted">Archived: ${esc(p.archivedReason || "")}${p.legacyStage ? ` (old stage: ${esc(p.legacyStage)})` : ""}</p>` : na ? `<p class="next small${na.stop ? " bad-text" : ""}">${esc(na.text)}</p>` : ""}
      ${fitHtml(p)}
      <div class="pc-actions">${p.archived ? `<button type="button" class="btn sm" data-act="restore-contact" data-id="${esc(p.id)}">Restore</button>` : `<button type="button" class="btn sm" data-act="msg-for" data-id="${esc(p.id)}">Messages</button>`}
        <button type="button" class="btn sm ghost" data-act="edit-contact" data-id="${esc(p.id)}">Edit</button>
        ${p.sourceUrl ? link(p.sourceUrl, "Source") : ""}${p.linkedin ? " " + link(p.linkedin, "LinkedIn") : ""}</div>
    </article>`;
  }
  function contactForm(p) {
    const isNew = !p.id;
    const v = (k) => esc(p[k] || "");
    const TZS = ["Africa/Lagos", "Africa/Johannesburg", "Africa/Nairobi", "Asia/Dubai", "Europe/London", "Europe/Berlin", "America/Toronto", "America/New_York", "America/Los_Angeles", "Asia/Kolkata", "Asia/Singapore", "UTC"];
    return `<form class="panel form" id="contact-form" data-id="${esc(p.id || "")}"><h3>${isNew ? "Add a contact" : "Edit " + esc(p.name)}</h3>
      <p class="muted small">Verify the person on a lab page, paper or official profile before contacting them, and record the source and date.</p>
      <div class="fields">
        <label class="field"><span>Full name *</span><input id="cf-name" name="name" required value="${v("name")}"></label>
        <label class="field"><span>Role for you</span><select name="role">${NW.ROLES.map(([k, t]) => `<option value="${k}"${(p.role || "mentor") === k ? " selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="field wide"><span>Affiliation (as verified)</span><input name="affiliation" value="${v("affiliation")}"></label>
        <label class="field"><span>Region</span><select name="region">${NW.REGIONS.map((r) => `<option value="${r.id}"${(p.region || "intl") === r.id ? " selected" : ""}>${r.t}</option>`).join("")}</select></label>
        <label class="field"><span>Time zone</span><input name="tz" list="tz-list" value="${v("tz")}" placeholder="Africa/Lagos"><datalist id="tz-list">${TZS.map((z) => `<option value="${z}">`).join("")}</datalist></label>
        <label class="field wide"><span>Source URL (lab page, paper, profile)</span><input name="sourceUrl" type="url" value="${v("sourceUrl")}"></label>
        <label class="field"><span>Date checked</span><input name="checkedOn" type="date" value="${v("checkedOn")}"></label>
        <label class="field wide"><span>One paper or project of theirs</span><input name="paper" value="${v("paper")}"></label>
        <label class="field wide"><span>Overlap with your work</span><input name="overlap" value="${v("overlap")}"></label>
        <label class="field wide"><span>Why they're relevant</span><input name="why" value="${v("why")}"></label>
        <label class="field wide"><span>One question for them</span><input name="question" value="${v("question")}"></label>
        <label class="field wide"><span>Published contact route or instruction</span><input name="route" value="${v("route")}" placeholder="e.g. “email with subject PhD 2027”, a form URL, or “via conference”"></label>
        <label class="field"><span>Email (if published)</span><input name="email" type="email" value="${v("email")}"></label>
        <label class="field"><span>LinkedIn</span><input name="linkedin" type="url" value="${v("linkedin")}"></label>
        <label class="field"><span>Preferred channel</span><select name="channel">${[["email", "Email"], ["linkedin", "LinkedIn"], ["form", "Form / portal"], ["event", "In person / event"]].map(([k, t]) => `<option value="${k}"${p.channel === k ? " selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="field"><span>Manual fit score (optional)</span><input name="fitOverride" type="number" min="0" max="8" value="${p.fitOverride == null ? "" : esc(p.fitOverride)}"></label>
        <label class="field wide"><span>Notes</span><textarea name="notes" rows="2">${v("notes")}</textarea></label>
      </div>
      <p class="eyebrow">Help they could give</p>
      <div class="checks cols">${NW.HELP.map((h) => `<label class="chk"><input type="checkbox" name="help-${h.id}"${(p.help || []).includes(h.id) ? " checked" : ""}><span>${esc(h.t)}</span></label>`).join("")}</div>
      <p class="eyebrow">Contact preferences (respected by Messages)</p>
      <div class="checks cols">
        <label class="chk"><input type="checkbox" name="oneEmailOnly"${p.oneEmailOnly ? " checked" : ""}><span>They ask for <b>one email only</b></span></label>
        <label class="chk"><input type="checkbox" name="noFollowUp"${p.noFollowUp ? " checked" : ""}><span>No follow-ups</span></label></div>
      <p class="eyebrow">Fit (checked by you)</p>
      <div class="checks cols">${NW.FIT.filter((c) => !c.auto).map((c) => `<label class="chk"><input type="checkbox" name="fit-${c.id}"${p.fit && p.fit[c.id] ? " checked" : ""}><span>${esc(c.t)}</span></label>`).join("")}</div>
      <div class="actions"><button type="submit" class="btn primary">${isNew ? "Add contact" : "Save"}</button><button type="button" class="btn" data-act="close-drawer">Cancel</button>
        ${isNew ? "" : p.archived ? "" : `<button type="button" class="btn ghost" data-act="archive-contact" data-id="${esc(p.id)}">Archive</button>`}
        ${isNew ? "" : ui.confirm === "contact:" + p.id ? `<span class="confirm">Delete permanently? <button type="button" class="btn sm danger" data-act="del-contact" data-id="${esc(p.id)}">Delete</button><button type="button" class="btn sm ghost" data-act="cancel-confirm">Keep</button></span>` : `<button type="button" class="btn ghost" data-act="ask-del-contact" data-id="${esc(p.id)}">Delete…</button>`}</div>
    </form>`;
  }
  function vMentors() {
    const f = ui.mentorFilter;
    const tab = sub("mentors", "contacts");
    const all = prospects(true);
    const active = all.filter((p) => !p.archived);
    const archived = all.filter((p) => p.archived);
    const tabs = [["contacts", "Contacts", active.length], ["pipeline", "Pipeline"], ["archived", "Archived", archived.length || null]];
    const head = pageHead("Mentors, peers, potential supervisors, language collaborators", "Mentors", "Keep each contact's source, date checked, overlap and one question. Professors and PIs are never hidden.", segtabs("mentors", tabs, tab) + `<button type="button" class="btn primary" data-act="new-contact">${icon("add")} Add contact</button>`);
    if (tab === "pipeline") {
      const counts = NW.STAGES.map((s) => [s.t, active.filter((p) => (p.stage || "identified") === s.id).length]);
      const rel = NW.RELATION.map(([k, t]) => [t, active.filter((p) => (p.relation || "none") === k).length]);
      const fmax = Math.max(1, ...counts.map((c) => c[1]));
      return head + `<div class="grid2"><section class="panel"><h3>By last step sent</h3>${counts.map(([t, n]) => `<div class="prow"><span class="plabel">${esc(t)}</span>${bar(n / fmax)}<span class="mono small">${n}</span></div>`).join("")}</section>
        <section class="panel"><h3>By relationship</h3>${rel.map(([t, n]) => `<div class="prow"><span class="plabel">${esc(t)}</span>${bar(n / Math.max(1, active.length))}<span class="mono small">${n}</span></div>`).join("")}</section></div>`;
    }
    if (tab === "archived") return head + `<section class="panel"><h3>Archived contacts</h3><p class="muted small">Contacts from the earlier fintech direction were archived with their notes and history. Restore any that are still relevant.</p>
      <div class="pgrid">${archived.map(contactCard).join("") || `<p class="muted">Nothing archived.</p>`}</div></section>`;
    const q = f.q.trim().toLowerCase();
    const list = active.filter((p) => (f.role === "all" || p.role === f.role) && (f.help === "all" || (p.help || []).includes(f.help))
      && (!q || [p.name, p.affiliation, p.paper, p.notes].join(" ").toLowerCase().includes(q)));
    return head + `<div class="toolbar">
        <select id="mf-role" data-mf="role" aria-label="Role"><option value="all">All roles</option>${NW.ROLES.map(([k, t]) => `<option value="${k}"${f.role === k ? " selected" : ""}>${t}</option>`).join("")}</select>
        <select id="mf-help" data-mf="help" aria-label="Help needed"><option value="all">Any help</option>${NW.HELP.map((h) => `<option value="${h.id}"${f.help === h.id ? " selected" : ""}>${esc(h.t)}</option>`).join("")}</select>
        <input id="mentor-search" type="search" data-search="1" value="${esc(f.q)}" placeholder="Search names, work, notes" aria-label="Search contacts"></div>
      <div class="pgrid">${list.map(contactCard).join("") || `<section class="panel empty-state"><h3>No contacts yet</h3><p class="muted">Start from <button type="button" class="linkish" data-tab="finder">Finder</button>: its directory lists people and communities verified from their papers or pages.</p></section>`}</div>`;
  }

  // ---------- finder ----------
  function vFinder() {
    const tab = sub("finder", "directory");
    const head = pageHead(`Search by the help you need · directory checked ${fmt(NW.checked, { day: "numeric", month: "short", year: "numeric" })}`, "Finder", "Search beyond LinkedIn: lab pages, publications, the ACL Anthology, GitHub and community directories. Verify every person before you contact them.", segtabs("finder", [["directory", "Directory"], ["search", "Search builder"]], tab));
    const inContacts = (name) => prospects(true).some((p) => (p.name || "").toLowerCase() === name.toLowerCase());
    if (tab === "search") {
      const h = NW.HELP.find((x) => x.id === ui.finder.help) || NW.HELP[0];
      const r = NW.REGIONS.find((x) => x.id === ui.finder.region) || NW.REGIONS[0];
      const q = [h.q, r.q].filter(Boolean).join(" ");
      return head + `<section class="panel"><h3>1. Help needed</h3><div class="toolbar">${NW.HELP.map((x) => `<button type="button" class="chip${x.id === h.id ? " on" : ""}" data-finder="help:${x.id}">${esc(x.t)}</button>`).join("")}</div>
        <h3>2. Where</h3><div class="toolbar">${NW.REGIONS.map((x) => `<button type="button" class="chip${x.id === r.id ? " on" : ""}" data-finder="region:${x.id}">${esc(x.t)}</button>`).join("")}</div>
        <h3>3. Search</h3><p class="small muted">Query: <span class="mono">${esc(q)}</span>. No seniority filter is applied.</p>
        <div class="linkcol">${NW.SOURCES.map((s) => `<a href="${esc(s.url(q))}" target="_blank" rel="noopener">${esc(s.t)} ↗</a>`).join("")}</div>
        <p class="small muted">Before adding someone: open their lab page or paper, record the URL and today's date, and note one paper and one question.</p></section>`;
    }
    return head + `<section class="panel"><h3>People, from verified work</h3><p class="small muted">Each person is listed for a paper or page that was verified. “Role unverified” means their current position still needs checking.</p>
      <div class="pgrid">${NW.PEOPLE.map((p) => `<article class="pcard"><header><span class="avatar">${esc(initials(p.name))}</span><div class="pc-id"><b>${esc(p.name)}</b><span class="muted small">${esc(roleName(p.role))} · ${esc(regionOf(p.region).t)}</span></div><div class="row-actions">${verifyPill(p.status)}</div></header>
          <p class="small"><b>Affiliation:</b> ${esc(p.affiliation)}</p><p class="small"><b>Work:</b> ${esc(p.paper)}</p><p class="small"><b>Why:</b> ${esc(p.why)}</p>${p.route ? `<p class="small"><b>Contact route:</b> ${esc(p.route)}</p>` : ""}<p class="small"><b>A question:</b> ${esc(p.question)}</p>
          <div class="pc-actions">${link(p.source, "Source")} ${inContacts(p.name) ? pill("In contacts", "good") : `<button type="button" class="btn sm" data-act="add-from-dir" data-id="${esc(p.id)}">Add to contacts</button>`}</div></article>`).join("")}</div></section>
      <section class="panel"><h3>Communities and directories</h3><ul class="plist">${NW.COMMUNITIES.map((c) => `<li><span><b>${link(c.url, c.t)}</b> ${verifyPill(c.status)}<br><span class="small">${esc(c.note)}</span><br><span class="small muted">${c.help.map(helpName).map(esc).join(" · ")}</span></span></li>`).join("")}</ul></section>`;
  }

  // ---------- messages ----------
  const tmplOf = (id) => NW.TEMPLATES.find((t) => t.id === id) || NW.TEMPLATES[0];
  function recommendedTemplate(p) {
    if (p.relation === "replied") return "thanks";
    const last = sentList(p).slice(-1)[0];
    if (!last) return p.channel === "linkedin" ? "connect" : "paper";
    const order = ["paper", "connect", "question", "pilot"];
    const i = order.indexOf(last.stage);
    if (p.followUp && p.followUp <= today() && !p.noFollowUp && !p.oneEmailOnly && (p.followUps || 0) < S().outreach.maxFollowUps) return "followup";
    return i >= 0 && i < order.length - 1 ? order[i + 1] : "update";
  }
  function fillT(str, p) {
    const me = S().name || A().profile.fullName || "[your name]";
    const last = sentList(p).slice(-1)[0];
    const vars = { first: (p.name || "").split(" ")[0], salutation: p.salutation || p.name || "[name]", name: p.name, paper: p.paper || "[their paper]", question: p.question || "[your one question]", me, pilot: S().pilotLink || "[link to your one-page pilot note]", topic: p.overlap || "[topic]", slots: S().slots || "[2–3 time slots]", tz: p.tz ? `your time, ${p.tz}` : "your time zone", lastSubject: (last && last.subject) || "my earlier note", lastDate: last ? fmt(last.d) : "[date]" };
    return String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  }
  function draftOf(p, tid) {
    const d = (p.drafts || {})[tid];
    const t = tmplOf(tid);
    return d ? d : { subject: fillT(t.subject, p), body: fillT(t.body, p) };
  }
  function vMessages() {
    const list = prospects().filter((p) => p.relation !== "stop");
    const p = PR()[ui.msgContact] && !PR()[ui.msgContact].deleted ? PR()[ui.msgContact] : list[0];
    const head = pageHead("Draft → open → mark as sent: three separate steps", "Messages", "Opening Gmail, Outlook or LinkedIn never changes a contact's stage. Only “Mark as sent” does.");
    if (!p) return head + `<section class="panel empty-state"><h3>No contacts yet</h3><p class="muted">Add someone from the <button type="button" class="linkish" data-tab="finder">Finder</button> first.</p></section>`;
    const tid = ui.msgTemplate && NW.TEMPLATES.some((t) => t.id === ui.msgTemplate) ? ui.msgTemplate : recommendedTemplate(p);
    const t = tmplOf(tid);
    const d = draftOf(p, tid);
    const blockedOne = p.oneEmailOnly && sentList(p).length > 0 && p.relation !== "replied";
    const blocked = p.relation === "stop" || p.relation === "declined" || blockedOne;
    const blockedFollow = tid === "followup" && (p.noFollowUp || p.oneEmailOnly || (p.followUps || 0) >= S().outreach.maxFollowUps);
    const to = p.email || "";
    const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`;
    const outlook = `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(to)}&subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`;
    const hist = (p.history || []).slice().reverse();
    return head + `<div class="md">
      <aside class="panel md-list"><h3>Contacts</h3><ul class="plist">${list.map((x) => `<li class="${x.id === p.id ? "on" : ""}"><button type="button" class="linkish strong" data-act="msg-for" data-id="${esc(x.id)}">${esc(x.name)}</button><span class="muted small">${esc(stageName(x.stage || "identified"))}${x.relation && x.relation !== "none" ? " · " + esc(relName(x.relation)) : ""}</span></li>`).join("")}</ul></aside>
      <section class="panel"><h3>${esc(p.name)} <span class="muted small">${esc(roleName(p.role))}${localTime(p) ? " · " + esc(localTime(p)) : ""}</span></h3>
        ${p.route ? `<p class="small"><b>Their contact instruction:</b> ${esc(p.route)}</p>` : ""}
        ${blocked ? `<p class="warn-note small">${p.relation === "stop" ? "They asked for no further contact." : p.relation === "declined" ? "They declined." : "They asked for one email only, and you have sent it. Wait for their reply."} Sending is disabled.</p>` : ""}
        <div class="toolbar">${NW.TEMPLATES.map((x) => `<button type="button" class="chip${x.id === tid ? " on" : ""}${x.id === recommendedTemplate(p) ? " rec" : ""}" data-msg-template="${x.id}">${esc(x.label)}${x.id === recommendedTemplate(p) ? " ★" : ""}</button>`).join("")}</div>
        <p class="small muted">${esc((NW.STAGES.find((s) => s.id === t.stage) || {}).tip || "")}</p>
        ${t.subject ? `<label class="field"><span>Subject</span><input id="msg-subject" data-draft="${esc(p.id)}:${tid}:subject" value="${esc(d.subject)}"></label>` : ""}
        <label class="field"><span>Draft (saved as you type)</span><textarea id="msg-body" class="msg-edit" rows="10" data-draft="${esc(p.id)}:${tid}:body">${esc(d.body)}</textarea></label>
        <p class="small muted"><span id="msg-words">${words(d.body)}</span> words${tid === "connect" ? ` · ${d.body.length}/300 characters` : ""} · <button type="button" class="linkish" data-act="reset-draft" data-id="${esc(p.id)}" data-t="${tid}">Reset to template</button></p>
        <div class="actions"><button type="button" class="btn" data-copy-el="msg-body">Copy</button>
          ${to ? `<a class="btn" href="${esc(gmail)}" target="_blank" rel="noopener">Open in Gmail ↗</a><a class="btn" href="${esc(outlook)}" target="_blank" rel="noopener">Open in Outlook ↗</a>` : `<span class="muted small">No email recorded.</span>`}
          ${p.linkedin ? `<a class="btn" href="${esc(p.linkedin)}" target="_blank" rel="noopener">Open LinkedIn ↗</a>` : ""}
          <button type="button" class="btn ghost" data-act="polish-ask" data-kind="msg" data-id="${esc(p.id)}" data-t="${tid}">Polish with Claude…</button></div>
        ${polishPanel("msg")}
        <div class="sent-bar"><span class="small">Sent it yourself? Record it here. This is the only thing that moves the stage.</span>
          <span class="row-actions"><button type="button" class="btn primary" data-act="mark-sent" data-id="${esc(p.id)}" data-t="${tid}"${blocked || blockedFollow ? " disabled" : ""}>Mark as sent</button>
          ${sentList(p).length ? `<button type="button" class="btn ghost sm" data-act="undo-sent" data-id="${esc(p.id)}">Undo last “sent”</button>` : ""}</span></div>
        ${blockedFollow && !blocked ? `<p class="small muted">Follow-up not allowed for this contact (their preference or your limit of ${S().outreach.maxFollowUps}).</p>` : ""}
        <div class="actions"><span class="small"><b>Their response:</b></span>${[["replied", "They replied"], ["declined", "Declined"], ["stop", "Asked for no further contact"], ["mentor", "Agreed to mentor"], ["peer", "Peer"], ["collaborator", "Collaborator"]].map(([k, l]) => `<button type="button" class="btn sm${p.relation === k ? " primary" : ""}" data-act="set-relation" data-id="${esc(p.id)}" data-v="${k}">${l}</button>`).join("")}</div>
        <details class="fold"><summary><b>History</b> <span class="muted small">${hist.length}</span></summary><ul class="timeline">${hist.map((h) => `<li><span class="tl-date">${esc(fmt(h.d, { day: "numeric", month: "short", year: "numeric" }))}</span><span>${h.sent ? "Sent: " : ""}${esc(stageName(h.stage) || h.stage)}${h.note ? " · " + esc(h.note) : ""}</span></li>`).join("")}</ul></details>
      </section></div>`;
  }

  // ---------- Claude polishing: only inside the Claude viewer, and only after you see exactly what is sent ----------
  let samplerP = null;
  function getSampler() {
    if (!window.claude || typeof window.claude.use !== "function") return Promise.resolve(null);
    if (!samplerP) samplerP = window.claude.use("sample").catch(() => null);
    return samplerP;
  }
  function polishPayload(kind) {
    const pz = ui.polish;
    if (!pz) return null;
    if (kind === "msg") {
      const p = PR()[pz.id];
      if (!p) return null;
      const d = draftOf(p, pz.t);
      return { label: "your draft message, plus their name, their paper and your question", text: `Recipient: ${p.name}\nTheir work: ${p.paper || ""}\nYour question: ${p.question || ""}\n\nDRAFT\nSubject: ${d.subject}\n\n${d.body}` };
    }
    const sop = appRec().sop;
    return { label: "the statement prompt, the word limit, your section notes and the current draft (no contact details)", text: `Prompt: ${sop.prompt}\nWord limit: ${sop.limit}\n\nNotes:\n${AD.SOP_SECTIONS.map(([k, t]) => `${t}: ${sop.sections[k] || ""}`).join("\n")}\n\nDRAFT\n${sop.draft}` };
  }
  function polishPanel(kind) {
    if (!ui.polish || ui.polish.kind !== kind) return "";
    const pl = polishPayload(kind);
    if (!pl) return "";
    return `<div class="consent panel"><p><b>Before anything is sent:</b> this will send ${esc(pl.label)} to Claude, using your own Claude usage. Nothing else (no email addresses, phone numbers, private phrases or recordings) is included.</p>
      <details><summary class="small">See exactly what will be sent</summary><pre class="code">${esc(pl.text)}</pre></details>
      <div class="actions"><button type="button" class="btn primary sm" data-act="polish-go">Send to Claude</button><button type="button" class="btn ghost sm" data-act="polish-cancel">Cancel</button><span id="polish-status" class="small muted"></span></div></div>`;
  }
  let polishCtl = null;
  async function polishGo() {
    const pz = ui.polish;
    if (!pz) return;
    const pl = polishPayload(pz.kind);
    const sample = await getSampler();
    const status = $("#polish-status");
    if (!sample) { if (status) status.textContent = "Polishing works only inside the Claude app. Your draft is unchanged."; return; }
    if (polishCtl) polishCtl.abort();
    polishCtl = new AbortController();
    if (status) status.textContent = "Claude is working…";
    const rules = "Rules: never invent facts, grades, publications, results, relationships or experience. Keep [square-bracket] placeholders where information is missing. Plain text only.";
    const prompt = pz.kind === "msg"
      ? `Improve this short outreach message from a student to a researcher. Keep it brief, specific and polite, with one clear small request, and follow any contact instruction. ${rules}\nReturn only the message: first line "Subject: ..." (or "Subject:" if none), a blank line, then the body.\n\n${pl.text}`
      : `Edit this statement of purpose draft for clarity and structure within the word limit. Keep the writer's facts and voice. ${rules}\nReturn only the revised draft.\n\n${pl.text}`;
    try {
      const { text } = await sample(prompt, { signal: polishCtl.signal, modelTier: "default" });
      if (pz.kind === "msg") {
        const p = PR()[pz.id];
        const m = text.match(/^\s*Subject:\s*(.*)\n+([\s\S]*)$/i);
        p.drafts = p.drafts || {};
        p.drafts[pz.t] = { subject: m ? m[1].trim() : draftOf(p, pz.t).subject, body: (m ? m[2] : text).trim() };
        Store.saveProspect(p.id);
      } else {
        const sop = appRec().sop;
        sop.versions.push({ d: today(), text: sop.draft, words: words(sop.draft), note: "Before Claude edit" });
        sop.draft = text.trim();
        Store.save("admissions");
      }
      ui.polish = null;
      ui.toast = "Polished. Check every sentence is true before using it.";
      rerender();
    } catch (e) {
      if (status) status.textContent = e && e.code === "not_granted" ? "Claude access was declined for this page." : "Couldn't polish right now. Your draft is unchanged.";
    }
  }

  // ---------- admissions ----------
  const progAll = () => [...AD.PROGRAMMES, ...(A().custom || []).filter((p) => !p.deleted)];
  function factOf(pg, f) {
    const o = (appRec(pg.id).facts || {})[f.k] || {};
    const url = o.url || "";
    const checked = o.checked || "";
    const wants = o.status || f.status;
    const status = wants === "verified" && !(url && checked) ? "needs-verification" : wants;
    return { value: o.value || "", url, checked, status, wantsVerified: wants === "verified" && status !== "verified" };
  }
  function deadlineBlock(pg) {
    const dl = schoolDeadline(pg);
    if (!dl.at) return `<p class="muted small">No deadline recorded.</p>`;
    const rec = appRec(pg.id);
    return `<div class="deadline${dl.status === "verified" ? "" : " unverified"}">
      <p class="eyebrow">School deadline (fixed: your routine and rescheduling never move it) ${verifyPill(dl.status)}</p>
      <p class="dl-main"><b>${esc(fmtAt(dl.at, pg.tz))}</b> <span class="muted">${esc(pg.tzLabel || pg.tz)}</span></p>
      <p class="small">= <b>${esc(fmtAt(dl.at, TZ))}</b> in Lagos · ${untilLabel(dl.at)}</p>
      ${dl.status !== "verified" ? `<p class="small">${esc(dl.note || "Confirm this on the official page.")} ${link(dl.url || pg.officialUrl, "Open the official page ↗")}</p>` : `<p class="small muted">Verified ${esc(fmt(dl.checked))} · ${link(dl.url, "source")}</p>`}
      <details class="fold"><summary class="small">Record the confirmed deadline</summary>
        <form class="fields" id="deadline-confirm" data-pg="${esc(pg.id)}">
          <label class="field"><span>Date (${esc(pg.tzLabel || pg.tz)})</span><input name="date" type="date" required value="${esc((rec.deadline && rec.deadline.date) || dl.at.slice(0, 10))}"></label>
          <label class="field"><span>Time (${esc(pg.tzLabel || pg.tz)})</span><input name="time" type="time" required value="${esc((rec.deadline && rec.deadline.time) || dl.at.slice(11, 16))}"></label>
          <label class="field wide"><span>Official URL</span><input name="url" type="url" value="${esc(dl.url || "")}"></label>
          <label class="field"><span>Date checked</span><input name="checked" type="date" value="${esc(dl.checked || "")}"></label>
          <div class="actions"><button type="submit" class="btn sm primary">Save deadline</button></div></form>
        <p class="small muted">It counts as verified only with both an official URL and the date you checked it.</p></details>
    </div>`;
  }
  function eventsBlock(pg) {
    const rec = appRec(pg.id);
    const EV = [["submitted", "Application submitted"], ["confirmation", "Confirmation received"], ["screening", "Screening / test"], ["interview", "Interview"], ["decision", "Decision"], ["other", "Other"]];
    return `<div><p class="eyebrow">Your recorded events <span class="muted">(only what you enter; nothing is assumed)</span></p>
      <ul class="timeline">${(rec.events || []).slice().sort((a, b) => a.d.localeCompare(b.d)).map((e, i) => `<li><span class="tl-date">${esc(fmt(e.d, { day: "numeric", month: "short", year: "numeric" }))}</span><span>${esc(label(EV, e.type))}${e.note ? " · " + esc(e.note) : ""} <button type="button" class="x" data-act="del-event" data-pg="${esc(pg.id)}" data-i="${(rec.events || []).indexOf(e)}" aria-label="Remove event">×</button></span></li>`).join("") || `<li class="muted small">Nothing recorded yet.</li>`}</ul>
      <form class="inline-form" id="event-form" data-pg="${esc(pg.id)}"><select name="type" aria-label="Event">${EV.map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select><input name="d" type="date" value="${today()}" aria-label="Date"><input name="note" placeholder="Note (e.g. reference number)" aria-label="Note"><button type="submit" class="btn sm">Record</button></form></div>`;
  }
  function overviewPane(pg) {
    const rec = appRec(pg.id);
    const facts = (pg.facts || []).map((f) => factOf(pg, f));
    const verified = facts.filter((f) => f.status === "verified").length;
    const sups = prospects().filter((p) => p.role === "supervisor");
    const next = AD.SPRINT.filter((t) => !taskDone(t, pg.id)).sort((a, b) => taskDue(a, pg.id).localeCompare(taskDue(b, pg.id))).slice(0, 3);
    return `<section class="panel"><div class="proj-head"><div><p class="eyebrow">${esc(pg.institution)} · ${esc(pg.intake || "")}</p><h2>${esc(pg.name)}</h2>
        <p class="small">${link(pg.officialUrl, "Official programme page ↗")} · ${verified}/${facts.length} facts verified</p></div></div>
      ${pg.primary ? `<p class="warn-note small">${esc(AD.checkedNote)}</p>` : ""}
      <div class="grid2">${deadlineBlock(pg)}
        <div><p class="eyebrow">Your personal dates (Lagos; you can change these)</p><ul class="plist">${next.map((t) => `<li><span><b>${esc(t.title)}</b><br><span class="muted small">${esc(fmt(taskDue(t, pg.id), { weekday: "short", day: "numeric", month: "short" }))} · about ${t.mins} min</span></span></li>`).join("") || `<li class="muted">All sprint tasks ticked.</li>`}</ul>
          <button type="button" class="btn sm" data-sub="admissions:sprint">Open the sprint</button></div></div>
      ${eventsBlock(pg)}</section>
      <section class="panel"><h3>Facts to confirm <span class="muted small">each needs an official URL and the date you checked</span></h3>
        <div class="facts">${(pg.facts || []).map((f) => { const v = factOf(pg, f); return `<div class="fact"><p><b>${esc(f.label)}</b> ${verifyPill(v.status)}${v.wantsVerified ? ` <span class="small warn-text">add the URL and date to verify</span>` : ""}</p>${f.lead ? `<p class="small muted">Lead: ${esc(f.lead)}</p>` : ""}
          <div class="fields"><label class="field wide"><span>What the official page says</span><input data-fact="${esc(pg.id)}:${f.k}:value" value="${esc(v.value)}"></label>
            <label class="field"><span>Official URL</span><input type="url" data-fact="${esc(pg.id)}:${f.k}:url" value="${esc(v.url)}" placeholder="${esc(f.url)}"></label>
            <label class="field"><span>Checked on</span><input type="date" data-fact="${esc(pg.id)}:${f.k}:checked" value="${esc(v.checked)}"></label>
            <label class="field"><span>Status</span><select data-fact="${esc(pg.id)}:${f.k}:status">${[["needs-verification", "Needs verification"], ["verified", "Verified"], ["n/a", "Not applicable"]].map(([k, t]) => `<option value="${k}"${((rec.facts || {})[f.k] || {}).status === k ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>
          <p class="small">${link(v.url || f.url, "Open to check ↗")}</p></div>`; }).join("")}</div></section>
      <section class="panel"><h3>Linked potential supervisors <span class="muted small">optional: an application can exist without one</span></h3>
        ${sups.length ? `<div class="checks cols">${sups.map((p) => `<label class="chk"><input type="checkbox" data-link-sup="${esc(pg.id)}:${esc(p.id)}"${(rec.supervisors || []).includes(p.id) ? " checked" : ""}><span>${esc(p.name)} <span class="muted small">${esc(p.affiliation || "")}</span></span></label>`).join("")}</div>` : `<p class="muted small">No contacts with the role “Potential supervisor” yet.</p>`}</section>`;
  }
  function sprintPane(pg) {
    const rec = appRec(pg.id);
    const groups = [...new Set(AD.SPRINT.map((t) => t.group))];
    const done = AD.SPRINT.filter((t) => taskDone(t, pg.id)).length;
    const dl = schoolDeadline(pg);
    const CONSENT = [["ask", "Not asked yet"], ["asked", "Asked"], ["agreed", "Agreed"], ["declined", "Declined"]];
    return `<section class="panel"><h3>Application sprint <span class="muted small">${done}/${AD.SPRINT.length} done · personal dates in Lagos time, subject to the confirmed requirements</span></h3>
      ${dl.at ? `<p class="small">School deadline: <b>${esc(fmtAt(dl.at, pg.tz))}</b> ${esc(pg.tzLabel || "")} = <b>${esc(fmtAt(dl.at, TZ))}</b> Lagos ${verifyPill(dl.status)}</p>` : ""}
      <div class="sprint">${groups.map((g) => `<div class="sprint-group"><p class="eyebrow">${esc(g)}</p>${AD.SPRINT.filter((t) => t.group === g).map((t) => { const due = taskDue(t, pg.id); const d = daysBetween(today(), due); const late = !taskDone(t, pg.id) && d < 0;
          return `<div class="task${taskDone(t, pg.id) ? " is-done" : ""}${late ? " late" : ""}"><label class="chk"><input type="checkbox" data-task="${esc(pg.id)}:${t.id}"${taskDone(t, pg.id) ? " checked" : ""}><span><b>${esc(t.title)}</b>${t.detail ? `<br><span class="small muted">${esc(t.detail)}</span>` : ""}</span></label>
            <div class="task-meta"><label class="small">Due <input type="date" class="sm-input" data-task-due="${esc(pg.id)}:${t.id}" value="${esc(due)}"></label><span class="small muted">~${t.mins} min</span>${late ? `<span class="pill bad">${-d} d late</span>` : ""}
              <input class="sm-input grow" data-task-note="${esc(pg.id)}:${t.id}" value="${esc((rec.taskNotes || {})[t.id] || "")}" placeholder="Note" aria-label="Note for ${esc(t.title)}"></div></div>`; }).join("")}</div>`).join("")}</div></section>
      <section class="panel"><h3>Referees <span class="muted small">consent first; never list someone who hasn't agreed</span></h3>
        <ul class="plist">${(rec.referees || []).map((r, i) => `<li><span><b>${esc(r.name)}</b> <span class="muted small">${esc(r.relation || "")}</span></span>
          <span class="row-actions"><select class="sm-input" data-ref="${esc(pg.id)}:${i}:consent" aria-label="Consent">${CONSENT.map(([k, t]) => `<option value="${k}"${r.consent === k ? " selected" : ""}>${t}</option>`).join("")}</select>
          <label class="small">Request sent <input type="date" class="sm-input" data-ref="${esc(pg.id)}:${i}:sent" value="${esc(r.sent || "")}"></label>
          <label class="chk inline"><input type="checkbox" data-ref="${esc(pg.id)}:${i}:submitted"${r.submitted ? " checked" : ""}><span>Submitted</span></label>
          <button type="button" class="x" data-act="del-ref" data-pg="${esc(pg.id)}" data-i="${i}" aria-label="Remove referee">×</button></span></li>`).join("") || `<li class="muted small">No referees yet.</li>`}</ul>
        <form class="inline-form" id="ref-form" data-pg="${esc(pg.id)}"><input name="name" required placeholder="Referee name" aria-label="Referee name"><input name="relation" placeholder="How they know you" aria-label="Relation"><button type="submit" class="btn sm">Add referee</button></form>
        <p class="small muted">Pending: ${(rec.referees || []).filter((r) => r.consent === "agreed" && !r.submitted).length} agreed but not yet submitted.</p></section>`;
  }
  function statementPane(pg) {
    const sop = appRec(pg.id).sop;
    const lim = Number(sop.limit) || 0;
    const w = words(sop.draft);
    return `<section class="panel"><h3>Statement of purpose</h3>
      <div class="fields"><label class="field wide"><span>Exact prompt (from the official page)</span><textarea rows="2" data-sop="${esc(pg.id)}:prompt" placeholder="Paste it here once verified">${esc(sop.prompt)}</textarea></label>
        <label class="field"><span>Word limit</span><input type="number" min="0" data-sop="${esc(pg.id)}:limit" value="${esc(sop.limit)}"></label></div>
      <details class="fold" open><summary><b>Notes by section</b></summary><div class="fields">${AD.SOP_SECTIONS.map(([k, t, hint]) => `<label class="field wide"><span>${esc(t)}</span><textarea rows="2" data-sops="${esc(pg.id)}:${k}" placeholder="${esc(hint)}">${esc(sop.sections[k] || "")}</textarea></label>`).join("")}</div></details>
      <label class="field"><span>Draft</span><textarea class="msg-edit" rows="14" data-sop="${esc(pg.id)}:draft">${esc(sop.draft)}</textarea></label>
      <p class="small"><span id="sop-words" class="${lim && w > lim ? "bad-text" : ""}">${w}${lim ? "/" + lim : ""} words</span></p>
      <div class="actions"><button type="button" class="btn" data-act="sop-version" data-pg="${esc(pg.id)}">Save as version</button><button type="button" class="btn" data-copy-el="sop-copy">Copy draft</button>
        <button type="button" class="btn ghost" data-act="polish-ask" data-kind="sop">Polish with Claude…</button></div>
      <pre id="sop-copy" class="visually-hidden">${esc(sop.draft)}</pre>
      ${polishPanel("sop")}
      <details class="fold"><summary><b>Versions</b> <span class="muted small">${sop.versions.length}</span></summary><ul class="plist">${sop.versions.slice().reverse().map((v, ri) => { const i = sop.versions.length - 1 - ri; return `<li><span><b>${esc(fmt(v.d, { day: "numeric", month: "short", year: "numeric" }))}</b> · ${v.words} words${v.note ? " · " + esc(v.note) : ""}</span><button type="button" class="btn sm ghost" data-act="sop-restore" data-pg="${esc(pg.id)}" data-i="${i}">Restore</button></li>`; }).join("") || `<li class="muted small">No saved versions.</li>`}</ul></details>
      <details class="fold"><summary><b>Reviewer feedback</b> <span class="muted small">${sop.feedback.length}</span></summary><ul class="plist">${sop.feedback.map((f) => `<li><span><b>${esc(f.who || "Reviewer")}</b> <span class="muted small">${esc(fmt(f.d))}</span><br>${esc(f.text)}</span></li>`).join("")}</ul>
        <form class="fields" id="sop-fb-form" data-pg="${esc(pg.id)}"><label class="field"><span>Who</span><input name="who"></label><label class="field wide"><span>Feedback</span><textarea name="text" rows="2" required></textarea></label><div class="actions"><button type="submit" class="btn sm">Add feedback</button></div></form></details>
    </section>`;
  }

  // ----- CV built from the profile and the shared project evidence -----
  const pfLines = (x) => String(x || "").split(/\n+/).map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
  function cvProjects() {
    return projList().map((p) => {
      const st = projStatus(p.id);
      const q = ((p.fields || {}).question || "").split(/(?<=[.?])\s/)[0];
      const ev = evidenceFor(p.id).filter((e) => e.url);
      const wording = st.startsWith("Proposed") ? (st.includes("pilot") ? "Proposed project; pilot under way, no results yet." : "Proposed project; not yet carried out.") : `${st}.`;
      return { title: projTitle(p.id), status: st, wording, q, ev };
    });
  }
  function cvHtml() {
    const pf = A().profile;
    const contact = [pf.email, pf.phone, pf.location, pf.linkedin, pf.github, pf.website].filter(Boolean).map(esc).join(" · ");
    const sec = (t, inner) => inner ? `<section><h2>${t}</h2>${inner}</section>` : "";
    const item = (head, subl, dates, bullets, extra) => `<div class="cv-item"><div class="cv-row"><b>${head}</b><span>${dates || ""}</span></div>${subl ? `<div class="cv-sub">${subl}</div>` : ""}${bullets.length ? `<ul>${bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}${extra || ""}</div>`;
    const refs = (appRec().referees || []).filter((r) => r.consent === "agreed");
    return `<header><h1>${esc(pf.fullName || S().name || "Your Name")}</h1>${pf.headline ? `<p class="cv-head">${esc(pf.headline)}</p>` : ""}<p class="cv-contact">${contact || "email · location · LinkedIn · GitHub"}</p></header>
      ${sec("Research interests", pf.interests ? `<p>${esc(pf.interests)}</p>` : "")}
      ${sec("Education", (pf.education || []).map((e) => item(esc(e.degree || ""), esc([e.school, e.location].filter(Boolean).join(", ")), esc([e.start, e.end].filter(Boolean).join(" – ")), [e.grade ? "Grade: " + e.grade : "", e.thesis ? "Final project: " + e.thesis : "", e.courses ? "Relevant courses: " + e.courses : ""].filter(Boolean))).join(""))}
      ${sec("Research projects", cvProjects().map((p) => item(esc(p.title), esc(p.wording), "", p.q ? [p.q] : [], p.ev.length ? `<div class="cv-link">${p.ev.map((e) => `${esc(e.claim)}: ${esc(e.url)}`).join("<br>")}</div>` : "")).join(""))}
      ${sec("Other projects", (pf.research || []).map((x) => item(esc(x.title || ""), esc(x.org || ""), esc(x.dates || ""), pfLines(x.bullets), x.link ? `<div class="cv-link">${esc(x.link)}</div>` : "")).join(""))}
      ${sec("Publications", (pf.publications || []).map((p) => `<p class="cv-pub">${esc(p.cite || "")}${p.link ? ` <span class="cv-link">${esc(p.link)}</span>` : ""}</p>`).join(""))}
      ${sec("Experience", (pf.experience || []).map((x) => item(esc(x.role || ""), esc(x.org || ""), esc(x.dates || ""), pfLines(x.bullets))).join(""))}
      ${sec("Skills", [["Programming", pf.skillsProg], ["Data and ML", pf.skillsMl], ["Tools", pf.skillsTools], ["Languages", pf.languages]].filter(([, v]) => v && v.trim()).map(([k, v]) => `<p><b>${k}:</b> ${esc(v)}</p>`).join(""))}
      ${sec("Tests", pf.tests ? `<p>${esc(pf.tests)}</p>` : "")}
      ${sec("Awards and activities", pfLines(pf.awards).length ? `<ul>${pfLines(pf.awards).map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : "")}
      ${sec("Referees", refs.length ? refs.map((r) => `<p>${esc(r.name)}${r.relation ? ", " + esc(r.relation) : ""}</p>`).join("") : "")}`;
  }
  const CV_CSS = `body{margin:0;background:#eef1f7;font:10.5pt/1.45 "Nunito Sans","Segoe UI",Arial,sans-serif;color:#1a1f36}
    .cv{max-width:800px;margin:24px auto;background:#fff;padding:44px 52px;box-shadow:0 4px 24px rgba(0,0,0,.08)}
    header{border-bottom:3px solid #0033a1;padding-bottom:10px;margin-bottom:6px}h1{margin:0;font-size:22pt;color:#0033a1}
    .cv-head{margin:2px 0 4px;font-weight:700}.cv-contact{margin:0;color:#555;font-size:9.5pt}
    h2{font-size:10pt;text-transform:uppercase;letter-spacing:.08em;color:#0033a1;border-bottom:1px solid #d9dfeb;padding-bottom:3px;margin:16px 0 8px}
    p{margin:0 0 4px}.cv-item{margin-bottom:9px}.cv-row{display:flex;justify-content:space-between;gap:12px}.cv-row span{color:#555;white-space:nowrap}
    .cv-sub{font-style:italic;color:#444}ul{margin:3px 0 0 18px;padding:0}.cv-link{color:#0033a1;font-size:9pt}
    @media print{body{background:#fff}.cv{box-shadow:none;margin:0;padding:0}}`;
  const cvDocument = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>CV - ${esc(A().profile.fullName || S().name || "")}</title><style>${CV_CSS}</style></head><body><div class="cv">${cvHtml()}</div></body></html>`;
  function cvText() {
    const tmp = document.createElement("div");
    tmp.innerHTML = cvHtml().replace(/<br>/g, "\n").replace(/<\/(h1|h2|p|li|div|section)>/g, "</$1>\n").replace(/<li>/g, "<li>• ");
    return tmp.textContent.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  function cvMarkdown() {
    const tmp = document.createElement("div");
    tmp.innerHTML = cvHtml().replace(/<br>/g, "\n").replace(/<h1>/g, "\n# ").replace(/<h2>/g, "\n## ").replace(/<li>/g, "\n- ").replace(/<b>/g, "**").replace(/<\/b>/g, "**").replace(/<\/(p|div|section|ul)>/g, "</$1>\n");
    return tmp.textContent.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }
  function cvPane() {
    return `<section class="panel"><h3>CV <span class="muted small">built from your profile and the shared project evidence; proposed work is labelled as proposed</span></h3>
      <p class="small muted">Exports include the contact details in your profile. Share them only where you choose to.</p>
      <div class="actions"><button type="button" class="btn" data-act="cv-html">Download HTML</button><button type="button" class="btn" data-act="cv-md">Download Markdown</button><button type="button" class="btn" data-act="cv-copy">Copy as text</button><button type="button" class="btn ghost" data-sub="admissions:profile">Edit profile</button></div>
      <div class="cv-paper"><div class="cv">${cvHtml()}</div></div></section>`;
  }
  const PF_LISTS = {
    education: [["degree", "Degree"], ["school", "Institution"], ["location", "Location"], ["start", "Start"], ["end", "End / expected"], ["grade", "Grade (only if real)"], ["thesis", "Final project"], ["courses", "Relevant courses"]],
    experience: [["role", "Role"], ["org", "Organisation"], ["dates", "Dates"], ["bullets", "What you did (one per line)"]],
    research: [["title", "Title"], ["org", "Where"], ["dates", "Dates"], ["bullets", "What you did"], ["link", "Link"]],
    publications: [["cite", "Citation"], ["link", "Link"]],
  };
  function profilePane() {
    const pf = A().profile;
    const f = (k, l, wide) => `<label class="field${wide ? " wide" : ""}"><span>${l}</span><input data-pfv="${k}" value="${esc(pf[k] || "")}"></label>`;
    const list = (sec, title) => `<details class="fold"><summary><b>${title}</b> <span class="muted small">${(pf[sec] || []).length}</span></summary>
      ${(pf[sec] || []).map((it, i) => `<div class="pf-item fields">${PF_LISTS[sec].map(([k, l]) => `<label class="field${k === "bullets" || k === "cite" ? " wide" : ""}"><span>${l}</span>${k === "bullets" ? `<textarea rows="3" data-pfl="${sec}:${i}:${k}">${esc(it[k] || "")}</textarea>` : `<input data-pfl="${sec}:${i}:${k}" value="${esc(it[k] || "")}">`}</label>`).join("")}<button type="button" class="x pf-x" data-act="pf-del" data-sec="${sec}" data-i="${i}" aria-label="Remove">×</button></div>`).join("")}
      <button type="button" class="btn sm" data-act="pf-add" data-sec="${sec}">${icon("add")} Add</button></details>`;
    return `<section class="panel"><h3>Your profile <span class="muted small">used by the CV and the statement; enter only what is true</span></h3>
      <div class="fields">${f("fullName", "Full name")}${f("headline", "Headline", true)}${f("email", "Email")}${f("phone", "Phone")}${f("location", "Location")}${f("linkedin", "LinkedIn")}${f("github", "GitHub")}${f("website", "Website")}
        ${f("targetDegree", "Target degree", true)}${f("intake", "Intake")}${f("interests", "Research interests", true)}${f("background", "Background", true)}
        ${f("skillsProg", "Programming", true)}${f("skillsMl", "Data and ML", true)}${f("skillsTools", "Tools", true)}${f("languages", "Languages")}${f("tests", "Test scores (only real ones)")}</div>
      <label class="field wide"><span>Awards and activities (one per line)</span><textarea rows="2" data-pfv="awards">${esc(pf.awards || "")}</textarea></label>
      ${list("education", "Education (the BA and the BSc stay separate)")}${list("experience", "Experience")}${list("research", "Other projects (finished work only)")}${list("publications", "Publications (only real ones)")}
      ${A().archive && A().archive.profileDirection && Object.keys(A().archive.profileDirection).length ? `<details class="fold"><summary class="small muted">Previous direction's headline and interests (archived)</summary><pre class="code">${esc(JSON.stringify(A().archive.profileDirection, null, 2))}</pre></details>` : ""}</section>`;
  }
  function programmeForm() {
    return `<form class="panel form" id="programme-form"><h3>Add a secondary programme</h3>
      <div class="fields"><label class="field wide"><span>Programme *</span><input name="name" required></label><label class="field wide"><span>Institution *</span><input name="institution" required></label>
        <label class="field wide"><span>Official URL</span><input name="url" type="url"></label>
        <label class="field"><span>Institution time zone</span><input name="tz" list="tz-list2" value="Europe/London"><datalist id="tz-list2">${["Asia/Dubai", "Europe/London", "Europe/Berlin", "America/Toronto", "America/New_York", "Africa/Johannesburg", "Africa/Lagos", "Asia/Singapore"].map((z) => `<option value="${z}">`).join("")}</datalist></label>
        <label class="field"><span>Deadline date (their time)</span><input name="date" type="date"></label><label class="field"><span>Deadline time (their time)</span><input name="time" type="time" value="23:59"></label>
        <label class="field"><span>Deadline checked on</span><input name="checked" type="date"></label>
        <label class="field wide"><span>Notes</span><input name="notes"></label></div>
      <div class="actions"><button type="submit" class="btn primary">Add programme</button><button type="button" class="btn" data-act="close-drawer">Cancel</button></div></form>`;
  }
  function programmesPane() {
    const custom = (A().custom || []).filter((p) => !p.deleted);
    const arc = A().archive;
    const supName = (id) => { const s = LEG.supervisors.find((x) => x[0] === id); return s ? `${s[1]} (${s[2]})` : id; };
    const recs = arc ? Object.entries(arc.recs || {}) : [];
    return `<section class="panel"><h3>Secondary programmes <span class="muted small">keep this list small</span></h3>
      <ul class="plist">${custom.map((p) => `<li><span><b>${esc(p.name)}</b> · ${esc(p.institution)}${p.deadlineAt ? `<br><span class="small">Deadline ${esc(fmtAt(p.deadlineAt, p.tz))} (${esc(p.tz)}) = ${esc(fmtAt(p.deadlineAt, TZ))} Lagos · ${untilLabel(p.deadlineAt)} ${verifyPill(p.checked && p.url ? "verified" : "needs")}</span>` : ""}${p.notes ? `<br><span class="small muted">${esc(p.notes)}</span>` : ""}</span>
        <span class="row-actions">${link(p.url, "Official page")}${ui.confirm === "prog:" + p.id ? `<button type="button" class="btn sm danger" data-act="del-prog" data-id="${esc(p.id)}">Remove</button><button type="button" class="btn sm ghost" data-act="cancel-confirm">Keep</button>` : `<button type="button" class="x" data-act="ask-del-prog" data-id="${esc(p.id)}" aria-label="Remove programme">×</button>`}</span></li>`).join("") || `<li class="muted small">None yet.</li>`}</ul>
      <button type="button" class="btn sm" data-act="add-programme">${icon("add")} Add programme</button></section>
      ${arc ? `<section class="panel"><h3>Archived: fintech supervisor pipeline <span class="muted small">not active; kept so nothing is lost</span></h3>
        <p class="small muted">${recs.length} supervisor records with your notes, ${(arc.custom || []).length} supervisors you added. They no longer count in any total.</p>
        <details><summary class="small">Show the archived records</summary><ul class="plist">${recs.map(([id, r]) => `<li><span><b>${esc(supName(id))}</b> <span class="muted small">${esc(r.status || "new")}${r.idea ? " · idea: " + esc(String(r.idea).slice(0, 80)) : ""}</span></span></li>`).join("")}${(arc.custom || []).map((s) => `<li><span><b>${esc(s.name)}</b> <span class="muted small">${esc(s.university || "")} (added by you)</span></span></li>`).join("")}</ul></details>
        <div class="actions"><button type="button" class="btn sm" data-act="export-archive">Export the archive (.json)</button></div></section>` : ""}`;
  }
  function vAdmissions() {
    const pg = primaryProg();
    const tab = sub("admissions", "overview");
    const done = AD.SPRINT.filter((t) => taskDone(t)).length;
    const tabs = [["overview", "Overview"], ["sprint", "Sprint", `${done}/${AD.SPRINT.length}`], ["statement", "Statement"], ["cv", "CV"], ["profile", "Profile"], ["programmes", "Programmes", (A().custom || []).filter((p) => !p.deleted).length || null]];
    const head = pageHead("Programme-level applications", "Admissions", "School deadlines, your personal dates and what you record yourself are kept separate. Every fact needs an official URL and the date you checked it.", segtabs("admissions", tabs, tab));
    if (tab === "sprint") return head + sprintPane(pg);
    if (tab === "statement") return head + statementPane(pg);
    if (tab === "cv") return head + cvPane();
    if (tab === "profile") return head + profilePane();
    if (tab === "programmes") return head + programmesPane();
    return head + overviewPane(pg);
  }

  // ---------- studies (Miva) ----------
  const courseName = (id) => (ST().courses.find((c) => c.id === id) || {}).name || "General";
  const toMin = (hm) => { const [h, m] = String(hm || "0:0").split(":").map(Number); return h * 60 + (m || 0); };
  function inSemester(date) { const s = ST(); return (!s.semesterStart || date >= s.semesterStart) && (!s.semesterEnd || date <= s.semesterEnd); }
  function todaysClasses() {
    const t = today();
    if (!inSemester(t)) return [];
    return ST().classes.filter((c) => Number(c.day) === dowOf(t)).sort((a, b) => a.start.localeCompare(b.start));
  }
  function nextDow(dow, from) { const t = from || today(); return addDays(t, (dow - dowOf(t) + 7) % 7); }
  function conflicts() {
    const out = [];
    S().routine.forEach((r) => ST().classes.forEach((c) => {
      if (Number(r.day) !== Number(c.day)) return;
      const a1 = toMin(r.start), a2 = a1 + Number(r.mins || 0), b1 = toMin(c.start), b2 = toMin(c.end);
      if (a1 < b2 && b1 < a2) out.push({ kind: "Class vs study session", text: `${DAY_NAMES[r.day]}: “${r.label}” (${r.start}, ${r.mins} min) overlaps ${courseName(c.course)} (${c.start}–${c.end}).`, fix: "settings:schedule" });
    }));
    const dl = schoolDeadline(primaryProg());
    const dlDay = dl.at ? (() => { const p = zoned(new Date(dl.at), TZ); return `${p.year}-${p.month}-${p.day}`; })() : "";
    ST().deadlines.filter((d) => !d.done && d.due).forEach((d) => {
      const tasks = AD.SPRINT.filter((t) => !taskDone(t) && taskDue(t) === d.due);
      if (tasks.length) out.push({ kind: "Miva vs application", text: `${fmt(d.due, { weekday: "short", day: "numeric", month: "short" })}: ${d.type} “${d.title}” and ${tasks.length} application task${tasks.length > 1 ? "s" : ""} (${tasks.map((t) => t.title).slice(0, 2).join("; ")}).`, fix: "admissions:sprint" });
      if (d.due === dlDay) out.push({ kind: "Miva vs school deadline", text: `${fmt(d.due)}: ${d.type} “${d.title}” falls on the school deadline day.`, fix: "studies:deadlines" });
      const wn = Math.floor(daysBetween(PLAN.start, d.due) / 7) + 1;
      if ((d.type === "Exam" || d.type === "Test") && wn >= 1 && wn <= TOTAL && !PP().exam[weekOf(wn).id]) out.push({ kind: "Exam week not marked", text: `${d.type} “${d.title}” is in Week ${wn}. Mark it as an exam week to halve the study load.`, fix: "exam:" + wn });
    });
    const r = resumeTarget();
    if (r && ST().deadlines.some((d) => !d.done && d.due && daysBetween(today(), d.due) >= 0 && daysBetween(today(), d.due) <= 3 && d.type !== "Reading")) out.push({ kind: "Materials vs Miva", text: `A Miva deadline is within 3 days while your 3-day material plan (${r.m.title}) is in progress. Consider a short session.`, fix: "studies:deadlines" });
    return out;
  }
  function vStudies() {
    const st = ST();
    const t = today();
    const courseOpts = st.courses.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
    const byDay = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ d, items: st.classes.filter((c) => Number(c.day) === d).sort((a, b) => a.start.localeCompare(b.start)) }));
    const dls = [...st.deadlines].sort((a, b) => (a.done - b.done) || (a.due || "").localeCompare(b.due || ""));
    const open = st.deadlines.filter((d) => !d.done).length;
    const cf = conflicts();
    const n = weekNow();
    const tab = sub("studies", "timetable");
    const tabs = [["timetable", "Timetable", st.classes.length || null], ["deadlines", "Deadlines", open || null], ["conflicts", "Conflicts", cf.length || null], ["courses", "Courses", st.courses.length || null]];
    const examToggle = n >= 1 && n <= TOTAL ? `<label class="chk inline"><input type="checkbox" data-exam="${weekOf(n).id}"${PP().exam[weekOf(n).id] ? " checked" : ""}><span>Exam-week mode for this week (halves the study load)</span></label>` : "";
    const head = pageHead("Miva Open University: your degree comes first", "Studies", "Classes, tests, assignments and semester dates sit beside your study plan, research and application work, with conflicts flagged.", segtabs("studies", tabs, tab));
    if (tab === "courses") return head + `<section class="panel narrow"><h3>Courses</h3>
        <form class="inline-form" id="course-form"><input id="course-name" name="name" required placeholder="e.g. Introduction to Statistics" aria-label="Course name"><button class="btn primary" type="submit">Add course</button></form>
        <ul class="plist">${st.courses.map((c) => `<li><span>${esc(c.name)}</span><span class="row-actions">${ui.confirm === "course:" + c.id ? `<button type="button" class="btn sm danger" data-act="del-course" data-id="${esc(c.id)}">Remove</button><button type="button" class="btn sm ghost" data-act="cancel-confirm">Keep</button>` : `<button type="button" class="x" data-act="ask-del-course" data-id="${esc(c.id)}" aria-label="Remove ${esc(c.name)}">×</button>`}</span></li>`).join("")}</ul>
        <div class="fields"><label class="field"><span>Semester starts</span><input id="semester-start" type="date" data-semester="semesterStart" value="${esc(st.semesterStart || "")}"></label>
          <label class="field"><span>Semester ends</span><input id="semester-end" type="date" data-semester="semesterEnd" value="${esc(st.semesterEnd || "")}"></label></div></section>`;
    if (tab === "conflicts") return head + `<section class="panel"><h3>Conflicts</h3>${examToggle}
        <ul class="plist">${cf.map((c) => `<li><span><b>${esc(c.kind)}</b><br><span class="small">${esc(c.text)}</span></span>${c.fix.startsWith("exam:") ? `<button type="button" class="btn sm" data-act="mark-exam" data-n="${c.fix.slice(5)}">Mark exam week</button>` : `<button type="button" class="btn sm" data-sub-go="${c.fix}">Fix</button>`}</li>`).join("") || `<li class="muted">No conflicts found between classes, study sessions, application tasks and deadlines.</li>`}</ul></section>`;
    if (tab === "deadlines") return head + `<section class="panel"><h3>Assignments, tests and exams</h3>
        <form class="fields" id="deadline-form">
          <label class="field wide"><span>What</span><input id="dl-title" name="title" required placeholder="Statistics assignment 2"></label>
          <label class="field"><span>Course</span><select id="dl-course" name="course"><option value="">General</option>${courseOpts}</select></label>
          <label class="field"><span>Type</span><select id="dl-type" name="type">${["Assignment", "Test", "Exam", "Project", "Reading"].map((x) => `<option>${x}</option>`).join("")}</select></label>
          <label class="field"><span>Due (Lagos)</span><input id="dl-due" name="due" type="date" required value="${addDays(t, 7)}"></label>
          <div class="actions"><button class="btn primary" type="submit">Add</button></div></form>
        <ul class="plist">${dls.map((d) => { const k = daysBetween(t, d.due); return `<li class="${d.done ? "is-done" : ""}"><label class="chk inline"><input type="checkbox" data-dl-done="${esc(d.id)}"${d.done ? " checked" : ""}><span><b>${esc(d.title)}</b> · ${esc(d.type)} · ${esc(courseName(d.course))} · ${esc(fmt(d.due, { weekday: "short", day: "numeric", month: "short" }))}</span></label>
          <span class="row-actions">${!d.done ? `<span class="pill ${k < 0 ? "bad" : k <= 3 ? "warn" : ""}">${k < 0 ? `${-k} d overdue` : k === 0 ? "today" : `in ${k} d`}</span>${link(gcal({ title: `${d.type}: ${d.title}`, date: d.due, allDay: true, details: courseName(d.course) }), "Add reminder")}` : ""}
          ${ui.confirm === "dl:" + d.id ? `<button type="button" class="btn sm danger" data-act="del-dl" data-id="${esc(d.id)}">Delete</button><button type="button" class="btn sm ghost" data-act="cancel-confirm">Keep</button>` : `<button type="button" class="x" data-act="ask-del-dl" data-id="${esc(d.id)}" aria-label="Delete deadline">×</button>`}</span></li>`; }).join("") || `<li class="muted">No deadlines yet.</li>`}</ul></section>`;
    return head + `<section class="panel"><h3>Weekly timetable <span class="muted small">Lagos time</span></h3>${examToggle}
        <div class="timetable">${byDay.map(({ d, items }) => `<div class="tday${d === dowOf(t) ? " today" : ""}"><p class="eyebrow">${DAY_NAMES[d].slice(0, 3)}</p>${items.map((c) => `<div class="tclass"><span class="small">${esc(c.start)}–${esc(c.end)}</span><b>${esc(courseName(c.course))}</b>${c.place ? `<span class="small muted">${esc(c.place)}</span>` : ""}${ui.confirm === "class:" + c.id ? `<span><button type="button" class="btn sm danger" data-act="del-class" data-id="${esc(c.id)}">Remove</button><button type="button" class="btn sm ghost" data-act="cancel-confirm">Keep</button></span>` : `<button type="button" class="x" data-act="ask-del-class" data-id="${esc(c.id)}" aria-label="Remove class">×</button>`}</div>`).join("")}</div>`).join("")}</div>
        ${st.classes.length ? `<p class="small muted">Add to Google Calendar: ${st.classes.map((c) => link(gcal({ title: courseName(c.course), date: nextDow(Number(c.day), st.semesterStart && st.semesterStart > t ? st.semesterStart : t), start: c.start, mins: Math.max(15, toMin(c.end) - toMin(c.start)), recur: `FREQ=WEEKLY${st.semesterEnd ? ";UNTIL=" + st.semesterEnd.replace(/-/g, "") + "T235959Z" : ";COUNT=16"}` }), `${courseName(c.course)} (${DAY_NAMES[c.day].slice(0, 3)})`)).join(" · ")}</p>` : ""}
        <details class="adder"${st.classes.length ? "" : " open"}><summary class="btn sm">${icon("add")} Add a class</summary>
          <form class="fields" id="class-form">
            <label class="field"><span>Course</span><select id="class-course" name="course" required>${courseOpts || `<option value="">Add a course first</option>`}</select></label>
            <label class="field"><span>Day</span><select id="class-day" name="day">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<option value="${d}">${DAY_NAMES[d]}</option>`).join("")}</select></label>
            <label class="field"><span>Start</span><input id="class-start" name="start" type="time" value="09:00" required></label>
            <label class="field"><span>End</span><input id="class-end" name="end" type="time" value="11:00" required></label>
            <label class="field"><span>Where / link (optional)</span><input id="class-place" name="place" placeholder="Online"></label>
            <div class="actions"><button class="btn primary" type="submit"${st.courses.length ? "" : " disabled"}>Add class</button>${st.courses.length ? "" : `<button type="button" class="linkish" data-sub="studies:courses">Add a course first</button>`}</div>
          </form></details></section>`;
  }

  // ---------- progress: honest indicators from active records ----------
  function hoursByWeek() {
    const h = Array.from({ length: TOTAL + 1 }, () => 0);
    sessions().forEach((s) => { const d = daysBetween(PLAN.start, s.date); const wn = d < 0 ? 0 : Math.floor(d / 7) + 1; if (wn <= TOTAL) h[wn] += Number(s.mins || 0) / 60; });
    PLAN.weeks.forEach((w) => { h[w.n] += Number(PP().hours[w.id] || 0); });
    return h.map((x) => Math.round(x * 10) / 10);
  }
  function vProgress() {
    const now = weekNow();
    const elapsed = Math.min(Math.max(now, 0), TOTAL);
    const hw = hoursByWeek();
    const totalH = Math.round(hw.reduce((a, b) => a + b, 0) * 10) / 10;
    const quizKeys = PLAN.weeks.flatMap((w) => w.quiz.map((_, i) => key(w, "q" + i)));
    const assessKeys = PLAN.weeks.map((w) => key(w, "a"));
    const blocks = allMaterials().flatMap((m) => blocksOf(m).map((b) => ({ m, b, s: mst(bkey(m, b)) })));
    const selfRight = blocks.filter((x) => x.s.self === "right").length;
    const attempted = blocks.filter((x) => x.s.self).length;
    const ms = projList().flatMap((p) => (p.milestones || []).map((m) => ({ m, ev: m.evidence && R().evidence[m.evidence] && R().evidence[m.evidence].url })));
    const msEv = ms.filter((x) => x.m.done && x.ev).length;
    const appDone = AD.SPRINT.filter((t) => taskDone(t)).length;
    const contacts = prospects();
    const tab = sub("progress", "overview");
    const head = pageHead("Time passing is not progress: these are kept apart", "Progress", "", segtabs("progress", [["overview", "Overview"], ["breakdown", "Phases & contacts"], ["hours", "Hours", `${totalH}h`], ["previous", "Previous plan"]], tab));
    if (tab === "previous") {
      const L = Store.legacy;
      if (!L) return head + `<section class="panel"><p class="muted">No previous plan on record.</p></section>`;
      const d = L.data || {};
      const pr = d.progress || {};
      const checks = Object.keys(pr.checks || {}).filter((k) => pr.checks[k]).length;
      const hours = Object.values(pr.hours || {}).reduce((a, b) => a + Number(b || 0), 0);
      return head + `<section class="panel"><h3>${esc(L.app || "Previous plan")} <span class="muted small">archived ${esc(String(L.snapshotAt || "").slice(0, 10))}</span></h3>
        <p class="small">These belong to the previous plan and do not count in any current total: <b>${checks}</b> items ticked, <b>${hours}</b> hours logged, <b>${Object.keys(d.prospects || {}).length}</b> contacts (now archived in Mentors).</p>
        <details><summary class="small">Week titles of the previous plan</summary><ol class="small muted">${(LEG.weeks || []).map((w) => `<li>${esc(w[1])}</li>`).join("")}</ol></details>
        <div class="actions"><button type="button" class="btn sm" data-act="export-legacy">Export the previous plan's data (.json)</button></div></section>`;
    }
    if (tab === "hours") {
      const goal = S().routine.reduce((a, r) => a + Number(r.mins || 0), 0) / 60;
      const maxH = Math.max(goal * 1.5, ...hw, 1);
      const W = 780, H = 190, L = 34, B = 24, T = 10, bw = (W - L - 8) / TOTAL;
      const y = (v) => T + (H - T - B) * (1 - v / maxH);
      const svg = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Hours studied per week">
        ${[0, Math.round(maxH / 2), Math.round(maxH)].map((v) => `<line x1="${L}" x2="${W - 4}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" class="tick" text-anchor="end">${v}</text>`).join("")}
        <line x1="${L}" x2="${W - 4}" y1="${y(goal)}" y2="${y(goal)}" class="goal"/><text x="${W - 6}" y="${y(goal) - 5}" class="tick" text-anchor="end">routine ${Math.round(goal * 10) / 10}h</text>
        ${hw.slice(1).map((h, i) => h > 0 ? `<rect x="${L + i * bw + 1.5}" y="${y(h)}" width="${Math.max(1, bw - 3)}" height="${y(0) - y(h)}" rx="1.5" class="${i + 1 === now ? "cur" : "hb"}"><title>Week ${i + 1}: ${h}h</title></rect>` : "").join("")}
        ${[1, 9, 17, 25, 33, 41, 52].map((w) => `<text x="${L + (w - 0.5) * bw}" y="${H - 6}" class="tick" text-anchor="middle">W${w}</text>`).join("")}</svg>`;
      return head + `<section class="panel"><h3>Hours per week <span class="muted">${totalH} h total${hw[0] ? ` (incl. ${hw[0]} h of preparation before Week 1)` : ""}</span></h3><div class="chart-wrap">${svg}</div><p class="small muted">From recorded sessions plus any extra hours you logged in a week.</p></section>`;
    }
    if (tab === "breakdown") {
      const counts = NW.STAGES.map((s) => [s.t, contacts.filter((p) => stageIdx(p.stage || "identified") >= stageIdx(s.id)).length]);
      const fmax = Math.max(1, ...counts.map((c) => c[1]));
      return head + `<div class="grid2"><section class="panel"><h3>Phases <span class="muted small">essential items ticked</span></h3>${PLAN.phases.map((ph) => `<div class="prow"><span class="plabel">${ph.id}. ${esc(ph.name)}</span>${bar(rangePct(ph.from, ph.to))}<span class="mono small">${pct(rangePct(ph.from, ph.to))}</span></div>`).join("")}</section>
        <section class="panel"><h3>Outreach funnel</h3><p class="muted small">Active contacts who reached each step or beyond. Archived contacts are excluded.</p>${counts.map(([t, c]) => `<div class="prow"><span class="plabel">${esc(t)}</span>${bar(c / fmax, "gold")}<span class="mono small">${c}</span></div>`).join("")}</section></div>`;
    }
    const ind = [
      ["Calendar", now === 0 ? "Not started" : now > TOTAL ? "Period ended" : `Week ${elapsed}<small>/52</small>`, "time elapsed only", bar(elapsed / TOTAL)],
      ["Study hours", `${totalH}<small> h</small>`, "recorded sessions + logged hours", ""],
      ["Essential items", pct(overallPct()), "ticked by you", bar(overallPct())],
      ["Quiz answers right", `${doneOf(quizKeys)}<small>/${quizKeys.length}</small>`, "ticked only when right", bar(doneOf(quizKeys) / quizKeys.length)],
      ["Assessments passed", `${doneOf(assessKeys)}<small>/52</small>`, "weekly, self-assessed", bar(doneOf(assessKeys) / 52)],
      ["Material exercises", `${selfRight}<small>/${attempted} attempted</small>`, `“I got it right” · ${blocks.length} blocks in all`, ""],
      ["Research milestones", `${msEv}<small>/${ms.length}</small>`, "done with linked evidence", bar(ms.length ? msEv / ms.length : 0, "gold")],
      ["Application tasks", `${appDone}<small>/${AD.SPRINT.length}</small>`, "MBZUAI sprint", bar(appDone / AD.SPRINT.length, "gold")],
      ["Contacts", `${contacts.length}`, `${contacts.filter((p) => ["mentor", "peer", "collaborator"].includes(p.relation)).length} mentors, peers or collaborators`, ""],
    ];
    return head + `<div class="kpis">${ind.map(([k, v, note, extra]) => `<div class="kpi"><span class="kpi-k">${k}</span><span class="kpi-v">${v}</span><span class="kpi-note">${note}</span>${extra}</div>`).join("")}</div>
      <section class="panel"><h3>52 weeks at a glance</h3><p class="muted small">Each square is a week; darker means more of its essential items are ticked. Select one to open it.</p>
        <div class="weekgrid">${PLAN.weeks.map((w) => { const p = weekPct(w.n); return `<button type="button" class="wcell${w.n === now ? " now" : ""}" style="--p:${p.toFixed(2)}" data-goto-week="${w.n}" title="Week ${w.n}: ${esc(w.title)} (${pct(p)})" aria-label="Week ${w.n}, ${pct(p)} done"><span>${w.n}</span></button>`; }).join("")}</div></section>
      <section class="panel"><h3>Activity <span class="muted small">days with a recorded session or tick, last 12 weeks</span></h3>${heatmap()}</section>`;
  }
  function heatmap() {
    const end = today();
    const start = addDays(end, -83 - ((dowOf(end) + 6) % 7));
    const cells = [];
    for (let d = start; d <= end; d = addDays(d, 1)) cells.push(d);
    const act = P().activity || {};
    const max = Math.max(1, ...cells.map((d) => act[d] || 0));
    return `<div class="heat">${cells.map((d) => `<span class="hc" style="--p:${((act[d] || 0) / max).toFixed(2)}" title="${esc(fmt(d))}: ${act[d] || 0}"></span>`).join("")}</div>`;
  }

  // ---------- settings ----------
  function vSettings() {
    const s = S();
    const tab = sub("settings", "profile");
    const tabs = [["profile", "About you"], ["schedule", "Plan & routine"], ["outreach", "Outreach"], ["reminders", "Reminders"], ["data", "Your data"]];
    const head = pageHead("Your details, plan, reminders and data", "Settings", "", segtabs("settings", tabs, tab));
    const field = (k, l, ph, wide) => `<label class="field${wide ? " wide" : ""}"><span>${l}</span><input id="set-${k}" data-setting="${k}" value="${esc(s[k] || "")}" placeholder="${esc(ph || "")}"></label>`;
    if (tab === "schedule") {
      const total = s.routine.reduce((a, r) => a + Number(r.mins || 0), 0);
      return head + `<section class="panel"><h3>Plan</h3>
        <dl class="info"><dt>Active plan</dt><dd>${esc(APP_NAME)}: 52 weeks (<span class="mono">${esc(PID)}</span>)</dd>
          <dt>Week 1</dt><dd>${esc(fmtLong(PLAN.start))} ${fmt(PLAN.start, { year: "numeric" })} → Week 52 ends ${esc(fmt(weekEnd(TOTAL), { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</dd>
          <dt>Planning time zone</dt><dd>Africa/Lagos (West Africa Time, UTC+1). Weeks and “today” follow Lagos time on every device.</dd>
          <dt>Previous plan</dt><dd>${Store.legacy ? `Archived (see Progress › Previous plan)` : "None"}</dd></dl>
        <div class="fields"><label class="field wide"><span>Research focus</span><input data-setting="focus" value="${esc(s.focus)}"></label>
          <label class="field"><span>Short session (minutes)</span><input type="number" min="10" max="120" data-setting="sessionShort" value="${esc(s.sessionShort)}"></label>
          <label class="field"><span>Full session (minutes)</span><input type="number" min="20" max="240" data-setting="sessionFull" value="${esc(s.sessionFull)}"></label></div></section>
      <section class="panel"><h3>Weekly routine <span class="muted small">${Math.round(total / 6) / 10} h a week, Lagos time</span></h3>
        <div class="routine">${s.routine.map((r, i) => `<div class="rrow">
          <select id="r-day-${i}" data-routine="${i}" data-field="day" aria-label="Day">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<option value="${d}"${Number(r.day) === d ? " selected" : ""}>${DAY_NAMES[d]}</option>`).join("")}</select>
          <input id="r-start-${i}" type="time" data-routine="${i}" data-field="start" value="${esc(r.start)}" aria-label="Start">
          <input id="r-mins-${i}" type="number" min="15" step="15" data-routine="${i}" data-field="mins" value="${esc(r.mins)}" aria-label="Minutes">
          <input id="r-label-${i}" data-routine="${i}" data-field="label" value="${esc(r.label)}" aria-label="What">
          <button type="button" class="x" aria-label="Remove session" data-act="del-routine" data-i="${i}">×</button></div>`).join("")}</div>
        <div class="actions"><button type="button" class="btn sm" data-act="add-routine">${icon("add")} Add session</button>${s.routineCustom ? `<button type="button" class="btn sm ghost" data-act="reset-routine">Use the recommended routine</button>` : ""}</div>
        <p class="muted small">Today compares this routine with each week's estimate and shows any shortfall. Changing it never moves a school deadline.</p></section>`;
    }
    if (tab === "outreach") {
      const o = s.outreach;
      return head + `<section class="panel"><h3>Outreach preferences</h3><div class="fields">
        <label class="field"><span>Days before a follow-up is allowed</span><input type="number" min="3" max="60" data-outreach="followUpDays" value="${esc(o.followUpDays)}"></label>
        <label class="field"><span>Most follow-ups per contact</span><input type="number" min="0" max="3" data-outreach="maxFollowUps" value="${esc(o.maxFollowUps)}"></label>
        <label class="field wide"><span>Link to your one-page pilot note</span><input type="url" data-setting="pilotLink" value="${esc(s.pilotLink)}"></label>
        <label class="field wide"><span>Your usual call slots</span><input data-setting="slots" value="${esc(s.slots)}" placeholder="Tue or Thu, 2–4 p.m. Lagos"></label></div>
        <label class="chk"><input type="checkbox" data-outreach-rule="1"${o.engagementRule ? " checked" : ""}><span>Use the optional engagement rule (engage for ${o.engagementDays} days and ${o.engagementComments} comments before a first message). Off by default: a published contact instruction, a conference, an invitation or a deadline are all valid reasons to write.</span></label>
        <p class="small muted">“One email only” and “no follow-ups” are set per contact and always respected.</p></section>`;
    }
    if (tab === "reminders") {
      const end = weekEnd(TOTAL).replace(/-/g, "") + "T235959Z";
      const byday = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
      const first = (dow) => { const d = nextDow(dow, PLAN.start > today() ? PLAN.start : today()); return d; };
      const gl = s.routine.map((r) => link(gcal({ title: `Study: ${r.label}`, date: first(Number(r.day)), start: r.start, mins: Number(r.mins) || 60, recur: `FREQ=WEEKLY;BYDAY=${byday[r.day]};UNTIL=${end}`, details: `${APP_NAME}: open Today and press Resume learning.` }), `${DAY_NAMES[r.day]} ${r.start}: ${r.label}`));
      const dl = schoolDeadline(primaryProg());
      if (dl.at) gl.push(link(gcal({ title: `MBZUAI deadline${dl.status === "verified" ? "" : " (lead, verify)"}`, at: dl.at, mins: 30, details: `${fmtAt(dl.at, "Asia/Dubai")} UAE = ${fmtAt(dl.at, TZ)} Lagos` }), "MBZUAI deadline (exact time)"));
      return head + `<section class="panel" id="reminders"><h3>Reminders</h3>
        <p>Tap each link once to add a repeating event to Google Calendar. Study times are set in Lagos time; the school deadline is the exact instant, so your calendar shows it correctly in any zone.</p>
        <div class="linkcol">${gl.join("")}</div>
        <p class="muted small">Apple Calendar or Outlook: download an .ics file with the 52 weeks, your routine, sprint dates, the school deadline, Miva deadlines, classes and contact follow-ups. Inside Claude, use the links above if the download is unavailable.</p>
        <div class="actions"><button type="button" class="btn" data-act="ics">Download calendar file (.ics)</button></div></section>`;
    }
    if (tab === "data") {
      const rp = readJson(LS_RESTORE);
      return head + `<section class="panel narrow"><h3>Your data</h3><p><span id="sync" class="sync"></span></p>
        <p class="small muted">A backup contains everything, including private phrases, contact details and notes. Keep the file private.</p>
        <div class="actions"><button type="button" class="btn" data-act="export">Export backup (.json)</button>
          <label class="btn file-btn">Import backup<input id="import-file" type="file" accept="application/json,.json" data-import="1"></label></div>
        <p class="small muted">Import accepts backups from this app and from the earlier Fintech ML Ledger (they are converted, and the old data is kept as the previous plan). The file is checked before anything changes, and a restore point is kept.</p>
        ${rp ? `<p class="small">Restore point from ${esc(String(rp.at).slice(0, 16).replace("T", " "))} (${esc(rp.reason)}). ${ui.confirm === "restore" ? `<span class="confirm">Replace current data with it? <button type="button" class="btn sm danger" data-act="restore">Restore</button><button type="button" class="btn sm ghost" data-act="cancel-confirm">Cancel</button></span>` : `<button type="button" class="btn sm" data-act="ask-restore">Restore…</button>`}</p>` : ""}
        <div class="actions">${ui.confirm === "reset" ? `<span class="confirm">Erase everything in this planner (a restore point is kept)? <button type="button" class="btn danger" data-act="reset">Erase</button><button type="button" class="btn ghost" data-act="cancel-confirm">Cancel</button></span>` : `<button type="button" class="btn ghost" data-act="ask-reset">Erase all data…</button>`}</div></section>`;
    }
    const mode = ls.get(THEME_KEY) || "system";
    return head + `<section class="panel"><h3>Appearance</h3>
        <div class="seg">${[["system", "System"], ["light", "Light"], ["dark", "Dark"]].map(([k, t]) => `<button type="button" class="${mode === k ? "on" : ""}" data-act="theme-mode" data-mode="${k}" aria-pressed="${mode === k}">${t}</button>`).join("")}</div>
        <p class="muted small">Saved on this device.</p></section>
      <section class="panel"><h3>About you</h3><div class="fields">${field("name", "Your name", "")}</div>
        <p class="small muted">Your education, experience and contact details for the CV live in Admissions › Profile.</p></section>`;
  }

  // ---------- calendar (.ics) ----------
  function buildIcs() {
    const s = S();
    const e2 = (x) => String(x).replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
    const d8 = (x) => x.replace(/-/g, "");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const until = d8(weekEnd(TOTAL)) + "T225959Z";
    const byday = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
    const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Ehugbo AI Research Planner//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${e2(APP_NAME)}`,
      "BEGIN:VTIMEZONE", "TZID:Africa/Lagos", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0100", "TZNAME:WAT", "END:STANDARD", "END:VTIMEZONE"];
    const ev = (uid, lines, alarm) => {
      out.push("BEGIN:VEVENT", `UID:${uid}@ehugbo-planner`, `DTSTAMP:${stamp}`, ...lines);
      if (alarm) out.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Reminder", `TRIGGER:${alarm}`, "END:VALARM");
      out.push("END:VEVENT");
    };
    const timed = (date, hm, mins) => { const end = toMin(hm) + mins; const ed = addDays(date, Math.floor(end / 1440)); return [`DTSTART;TZID=Africa/Lagos:${d8(date)}T${hm.replace(":", "")}00`, `DTEND;TZID=Africa/Lagos:${d8(ed)}T${pad(Math.floor(end % 1440 / 60))}${pad(end % 60)}00`]; };
    const allDay = (date) => [`DTSTART;VALUE=DATE:${d8(date)}`, `DTEND;VALUE=DATE:${d8(addDays(date, 1))}`];
    const startFrom = PLAN.start > today() ? PLAN.start : today();
    s.routine.forEach((r, i) => ev(`routine-${i}`, [...timed(nextDow(Number(r.day), startFrom), r.start, Number(r.mins) || 60), `RRULE:FREQ=WEEKLY;BYDAY=${byday[r.day]};UNTIL=${until}`, `SUMMARY:${e2("Study: " + r.label)}`], "-PT10M"));
    PLAN.weeks.forEach((w) => ev(`${PID}-${w.id}`, [...allDay(weekStart(w.n)), `SUMMARY:${e2(`Week ${w.n}: ${w.title}`)}`, `DESCRIPTION:${e2(`${w.objective}\n\nProblem: ${w.problem.title}\nDeliverable: ${w.deliverable}`)}`], "PT8H"));
    AD.SPRINT.filter((t) => !taskDone(t)).forEach((t) => ev(`sprint-${t.id}`, [...allDay(taskDue(t)), `SUMMARY:${e2("Application: " + t.title)}`, `DESCRIPTION:${e2("Personal date (Lagos). About " + t.mins + " min.")}`], "PT8H"));
    progAll().forEach((pg) => {
      const at = pg.deadline ? schoolDeadline(pg).at : pg.deadlineAt;
      if (!at) return;
      const z = new Date(at).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
      const verified = pg.deadline ? schoolDeadline(pg).status === "verified" : !!(pg.url && pg.checked);
      ev(`deadline-${pg.id}`, [`DTSTART:${z}`, `DTEND:${z}`, `SUMMARY:${e2(`${pg.institution || ""} deadline${verified ? "" : " (lead, verify)"}`)}`, `DESCRIPTION:${e2(pg.name)}`], "-P2D");
    });
    ST().deadlines.filter((d) => !d.done && d.due).forEach((d) => ev(`dl-${d.id}`, [...allDay(d.due), `SUMMARY:${e2(`${d.type}: ${d.title}`)}`, `DESCRIPTION:${e2(courseName(d.course))}`], "-PT15H"));
    ST().classes.forEach((c) => ev(`class-${c.id}`, [...timed(nextDow(Number(c.day), ST().semesterStart && ST().semesterStart > today() ? ST().semesterStart : today()), c.start, Math.max(15, toMin(c.end) - toMin(c.start))), `RRULE:FREQ=WEEKLY;BYDAY=${byday[c.day]}${ST().semesterEnd ? `;UNTIL=${d8(ST().semesterEnd)}T225959Z` : ";COUNT=16"}`, `SUMMARY:${e2(courseName(c.course))}`].concat(c.place ? [`LOCATION:${e2(c.place)}`] : []), "-PT30M"));
    prospects().forEach((p) => { const na = nextAction(p); if (na && na.due && p.followUp) ev(`p-${p.id}-${p.followUp}`, [...allDay(p.followUp), `SUMMARY:${e2("Contact: " + p.name)}`, `DESCRIPTION:${e2(na.text)}`], "PT9H"); });
    out.push("END:VCALENDAR");
    const folded = [];
    const enc = new TextEncoder();
    out.forEach((line) => { let l = line; while (enc.encode(l).length > 74) { let cut = 73; while (enc.encode(l.slice(0, cut)).length > 73) cut--; folded.push(l.slice(0, cut)); l = " " + l.slice(cut); } folded.push(l); });
    return folded.join("\r\n") + "\r\n";
  }

  async function offerFile(filename, text, mime) {
    const dl = await downloadsP;
    if (dl) {
      try { await dl.save({ filename, data: text }); return true; } catch (e) { return !!(e && e.code === "declined"); }
    }
    if (window.claude) return false;
    try {
      const url = URL.createObjectURL(new Blob([text], { type: mime }));
      const a = document.createElement("a");
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return true;
    } catch (e) { return false; }
  }
  async function copyText(text, fallbackEl) {
    try { await navigator.clipboard.writeText(text); showToast("Copied"); } catch (e) {
      if (fallbackEl) { const r = document.createRange(); r.selectNodeContents(fallbackEl); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
      showToast("Select the text and copy it manually");
    }
  }
  const fileOk = (ok) => { if (!ok) showToast("Downloads aren't available here. Use Copy instead, or open the app as a local file."); };

  // ---------- events ----------
  const saveProgress = () => Store.save("progress");
  function rerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }
  function setTab(id) {
    ui.tab = id; ui.confirm = null; ui.more = false; ui.polish = null;
    ls.set(UI_TAB, id);
    try { history.replaceState(null, "", "#" + id); } catch (e) { /* sandboxed */ }
    render();
    window.scrollTo(0, 0);
  }
  function openDrawer(kind, id, prefill) { ui.drawer = { kind, id, prefill }; ui.confirm = null; renderOverlay(); }
  function closeDrawer() { ui.drawer = null; ui.confirm = null; renderOverlay(); }
  function gotoBlock(m, b) {
    ui.mat = m.id; ui.block = b.id; ui.sub.roadmap = "materials";
    if (ui.tab !== "roadmap") { ui.tab = "roadmap"; ls.set(UI_TAB, "roadmap"); }
    render();
    const el = document.getElementById("block-" + b.id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function matFromKey(k) { const i = k.lastIndexOf(":"); const m = matOf(k.slice(0, i)); return m ? { m, b: blocksOf(m).find((x) => x.id === k.slice(i + 1)) } : {}; }
  function setMat(k, patch) {
    P().materials[k] = Object.assign({}, P().materials[k] || {}, patch);
    saveProgress();
  }
  function tombstoneMissing(newData) {
    Object.keys(Store.data.prospects || {}).forEach((pid) => { if (!newData.prospects[pid]) newData.prospects[pid] = { id: pid, deleted: true, _updated: Date.now() }; });
  }
  function replaceData(newData, legacy) {
    tombstoneMissing(newData);
    Store.data = newData;
    if (legacy && !Store.legacy) { Store.legacy = legacy; ls.set(LS_LEGACY, JSON.stringify(legacy)); if (Store.db) Store.queue("legacy", () => Store.db.doc(`${Store.base}/legacy`).set(clone(legacy))); }
    Store.saveAll();
  }
  function validateBackup(obj) {
    if (!isObj(obj)) return "The file is not a JSON object.";
    if (obj.app === "ehugbo-planner") {
      if (obj.schema !== SCHEMA || !isObj(obj.data) || !isObj(obj.data.settings) || !isObj(obj.data.progress)) return "This planner backup is incomplete or from an unknown version.";
      if (obj.data.prospects && !isObj(obj.data.prospects)) return "The contacts in this backup are malformed.";
      return null;
    }
    if (isV1(obj)) return null;
    return "This file isn't a backup from this planner or the earlier Fintech ML Ledger.";
  }
  const dl = (name) => name.replace(/[^\w .-]/g, "").trim() || "export";

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tab],[data-act],[data-goto-week],[data-copy],[data-copy-el],[data-sub],[data-sub-go],[data-phase],[data-finder],[data-msg-template]");
    if (!t || t.disabled) return;
    const ds = t.dataset;
    if (ds.tab) { setTab(ds.tab); return; }
    if (ds.sub) { const [scope, val] = ds.sub.split(":"); ui.sub[scope] = val; ui.confirm = null; ui.polish = null; rerender(); return; }
    if (ds.subGo) { const [tab, val] = ds.subGo.split(":"); ui.sub[tab] = val; ui.drawer = null; setTab(tab); return; }
    if (ds.phase) { ui.phase = Number(ds.phase); rerender(); return; }
    if (ds.finder) { const [k, v] = ds.finder.split(":"); ui.finder[k] = v; rerender(); return; }
    if (ds.msgTemplate) { ui.msgTemplate = ds.msgTemplate; ui.polish = null; rerender(); return; }
    if (ds.copy) { copyText(ds.copy); return; }
    if (ds.copyEl) { const el = document.getElementById(ds.copyEl); copyText(el.value != null && el.tagName === "TEXTAREA" ? el.value : el.textContent, el); return; }
    if (ds.gotoWeek) {
      const n = Number(ds.gotoWeek);
      ui.openWeeks = new Set([n]); ui.phase = phaseOf(n).id; ui.sub.roadmap = "weeks";
      if (ui.tab !== "roadmap") { ui.tab = "roadmap"; ls.set(UI_TAB, "roadmap"); }
      render();
      const el = document.getElementById("week-" + n);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const id = ds.id;
    switch (ds.act) {
      case "theme": setTheme(effectiveTheme() === "dark" ? "light" : "dark"); renderTabs(); if (ui.tab === "settings") rerender(); break;
      case "theme-mode": setTheme(ds.mode); rerender(); break;
      case "toggle-more": ui.more = !ui.more; renderTabs(); break;
      case "close-drawer": closeDrawer(); break;
      case "cancel-confirm": ui.confirm = null; if (ui.drawer) renderOverlay(true); else rerender(); break;
      // Today
      case "resume": { const r = resumeTarget(); if (r) { setResume(r.m, r.b); saveProgress(); gotoBlock(r.m, r.b); } else { const n = Math.min(Math.max(weekNow(), 1), TOTAL); ui.sub.today = "week"; rerender(); void n; } break; }
      case "toggle-session": ui.sessionOpen = !ui.sessionOpen; rerender(); if (ui.sessionOpen) { const f = $("#session-form input[name=did]"); if (f) f.focus(); } break;
      case "session-mode": S().sessionMode = ds.mode; Store.save("settings"); rerender(); break;
      case "cap-choice": { const w = weekOf(Math.min(Math.max(weekNow(), 1), TOTAL)); const cur = PP().choices[w.id]; if (cur === ds.v) delete PP().choices[w.id]; else PP().choices[w.id] = ds.v; saveProgress(); if (ds.v === "more" && cur !== "more") { ui.sub.settings = "schedule"; setTab("settings"); } else rerender(); break; }
      // Materials
      case "open-block": { const m = matOf(ds.m); const b = m && blocksOf(m).find((x) => x.id === ds.b); if (b) gotoBlock(m, b); break; }
      case "pick-mat": ui.mat = ds.m; ui.block = null; rerender(); break;
      case "add-material": openDrawer("material", "new"); break;
      case "mat-reveal": setMat(ds.k, { revealed: true, state: mst(ds.k).state === "done" ? "done" : "in-progress" }); markActivity(); rerender(); break;
      case "mat-self": { const cur = mst(ds.k).self; setMat(ds.k, { self: cur === ds.v ? "" : ds.v }); rerender(); break; }
      case "mat-resume": { const { m, b } = matFromKey(ds.k); if (m && b) { setResume(m, b); saveProgress(); ui.toast = "You'll resume here next time"; rerender(); } break; }
      // Projects
      case "compb": R().compBChoice = R().compBChoice === ds.v ? "" : ds.v; Store.save("research"); rerender(); break;
      case "del-exp": { const p = projOf(ds.p); p.experiments.splice(Number(ds.i), 1); Store.save("research"); rerender(); break; }
      case "new-phrase": openDrawer("phrase", "new"); break;
      case "edit-phrase": openDrawer("phrase", id); break;
      case "confirm-phrase": R().phrases[id].confirmedOn = today(); Store.save("research"); markActivity(); saveProgress(); rerender(); break;
      case "unconfirm-phrase": R().phrases[id].confirmedOn = ""; Store.save("research"); rerender(); break;
      case "ask-del-phrase": ui.confirm = "phrase:" + id; renderOverlay(true); break;
      case "del-phrase": R().phrases[id] = { id, deleted: true }; Store.save("research"); ui.drawer = null; ui.confirm = null; ui.toast = "Phrase deleted"; rerender(); break;
      case "ask-export-all-phrases": ui.confirm = "export-all-phrases"; rerender(); break;
      case "export-phrases": {
        const all = ds.scope === "all";
        const list = Object.values(R().phrases).filter((p) => p && !p.deleted && (all || p.permission === "public"));
        if (!list.length) { showToast(all ? "No phrases to export" : "No phrases are approved for public sharing yet"); ui.confirm = null; break; }
        offerFile(all ? "ehugbo-phrases-PRIVATE.json" : "ehugbo-phrases-public.json", JSON.stringify({ exported: today(), scope: all ? "all (private)" : "public-approved only", phrases: list }, null, 2), "application/json").then(fileOk);
        ui.confirm = null; rerender(); break;
      }
      case "ask-del-ev": ui.confirm = "ev:" + id; rerender(); break;
      case "del-ev": R().evidence[id] = { id, deleted: true }; Store.save("research"); ui.confirm = null; rerender(); break;
      // Contacts and messages
      case "new-contact": openDrawer("contact", "new"); break;
      case "edit-contact": openDrawer("contact", id); break;
      case "add-from-dir": { const d = NW.PEOPLE.find((x) => x.id === id); if (d) openDrawer("contact", "new", { name: d.name, role: d.role, affiliation: d.affiliation, region: d.region, tz: d.tz, help: d.help, sourceUrl: d.source, checkedOn: d.status === "verified" ? NW.checked : "", paper: d.paper, why: d.why, question: d.question, route: d.route || "" }); break; }
      case "archive-contact": { const p = PR()[id]; p.archived = true; p.archivedReason = "Archived by you"; (p.history = p.history || []).push({ stage: "archived", d: today() }); Store.saveProspect(id); closeDrawer(); rerender(); break; }
      case "restore-contact": { const p = PR()[id]; p.archived = false; (p.history = p.history || []).push({ stage: "restored", d: today() }); Store.saveProspect(id); ui.toast = `${p.name} restored`; rerender(); break; }
      case "ask-del-contact": ui.confirm = "contact:" + id; renderOverlay(true); break;
      case "del-contact": Store.deleteProspect(id); ui.drawer = null; ui.confirm = null; ui.toast = "Contact deleted"; rerender(); break;
      case "msg-for": ui.msgContact = id; ui.msgTemplate = ""; ui.polish = null; if (ui.tab !== "messages") setTab("messages"); else rerender(); break;
      case "reset-draft": { const p = PR()[id]; if (p.drafts) delete p.drafts[ds.t]; Store.saveProspect(id); rerender(); break; }
      case "mark-sent": {
        const p = PR()[id];
        const tpl = tmplOf(ds.t);
        const st = NW.STAGES.find((s) => s.id === tpl.stage) || {};
        const d = draftOf(p, ds.t);
        (p.history = p.history || []).push({ stage: tpl.stage, d: today(), tid: tpl.id, subject: d.subject, sent: true, prevStage: p.stage || "identified", prevFollowUp: p.followUp || "" });
        if (tpl.stage === "followup") p.followUps = (p.followUps || 0) + 1;
        if (stageIdx(tpl.stage) > stageIdx(p.stage || "identified") || !["thanks", "followup", "update"].includes(tpl.stage)) p.stage = tpl.stage;
        p.followUp = st.follow && !p.noFollowUp && !p.oneEmailOnly && p.relation !== "replied" ? addDays(today(), Number(S().outreach.followUpDays) || 10) : "";
        markActivity(); saveProgress(); Store.saveProspect(id);
        ui.toast = `Recorded: ${tpl.label} sent to ${p.name}`; rerender(); break;
      }
      case "undo-sent": {
        const p = PR()[id];
        const h = p.history || [];
        for (let i = h.length - 1; i >= 0; i--) if (h[i].sent) { const x = h.splice(i, 1)[0]; p.stage = x.prevStage || "identified"; p.followUp = x.prevFollowUp || ""; if (x.stage === "followup") p.followUps = Math.max(0, (p.followUps || 0) - 1); break; }
        Store.saveProspect(id); rerender(); break;
      }
      case "set-relation": {
        const p = PR()[id];
        const v = p.relation === ds.v ? "none" : ds.v;
        p.relation = v;
        if (["replied", "declined", "stop"].includes(v)) p.followUp = "";
        if (v === "stop") p.noFollowUp = true;
        (p.history = p.history || []).push({ stage: "relation", d: today(), note: relName(v) });
        Store.saveProspect(id); rerender(); break;
      }
      case "polish-ask": ui.polish = { kind: ds.kind, id, t: ds.t }; rerender(); break;
      case "polish-cancel": ui.polish = null; if (polishCtl) polishCtl.abort(); rerender(); break;
      case "polish-go": polishGo(); break;
      // Admissions
      case "del-event": appRec(ds.pg).events.splice(Number(ds.i), 1); Store.save("admissions"); rerender(); break;
      case "del-ref": appRec(ds.pg).referees.splice(Number(ds.i), 1); Store.save("admissions"); rerender(); break;
      case "sop-version": { const sop = appRec(ds.pg).sop; sop.versions.push({ d: today(), text: sop.draft, words: words(sop.draft) }); Store.save("admissions"); ui.toast = "Version saved"; rerender(); break; }
      case "sop-restore": { const sop = appRec(ds.pg).sop; const v = sop.versions[Number(ds.i)]; if (v) { sop.versions.push({ d: today(), text: sop.draft, words: words(sop.draft), note: "Before restoring an older version" }); sop.draft = v.text; Store.save("admissions"); rerender(); } break; }
      case "cv-html": offerFile(`CV - ${dl(A().profile.fullName || S().name)}.html`, cvDocument(), "text/html").then(fileOk); break;
      case "cv-md": offerFile(`CV - ${dl(A().profile.fullName || S().name)}.md`, cvMarkdown(), "text/markdown").then(fileOk); break;
      case "cv-copy": copyText(cvText()); break;
      case "pf-add": { const pf = A().profile; pf[ds.sec] = [...(pf[ds.sec] || []), {}]; Store.save("admissions"); rerender(); break; }
      case "pf-del": A().profile[ds.sec].splice(Number(ds.i), 1); Store.save("admissions"); rerender(); break;
      case "add-programme": openDrawer("programme", "new"); break;
      case "ask-del-prog": ui.confirm = "prog:" + id; rerender(); break;
      case "del-prog": { const p = (A().custom || []).find((x) => x.id === id); if (p) p.deleted = true; Store.save("admissions"); ui.confirm = null; rerender(); break; }
      case "export-archive": offerFile("fintech-supervisors-archive.json", JSON.stringify(A().archive, null, 2), "application/json").then(fileOk); break;
      // Studies
      case "ask-del-course": case "ask-del-class": case "ask-del-dl": ui.confirm = ds.act.replace("ask-del-", "") + ":" + id; rerender(); break;
      case "del-course": ST().courses = ST().courses.filter((c) => c.id !== id); ST().classes = ST().classes.filter((c) => c.course !== id); Store.save("studies"); ui.confirm = null; rerender(); break;
      case "del-class": ST().classes = ST().classes.filter((c) => c.id !== id); Store.save("studies"); ui.confirm = null; rerender(); break;
      case "del-dl": ST().deadlines = ST().deadlines.filter((d) => d.id !== id); Store.save("studies"); ui.confirm = null; rerender(); break;
      case "mark-exam": PP().exam[weekOf(Number(ds.n)).id] = true; saveProgress(); rerender(); break;
      // Progress and settings
      case "export-legacy": offerFile("fintech-ml-ledger-previous-plan.json", JSON.stringify(Store.legacy, null, 2), "application/json").then(fileOk); break;
      case "add-routine": S().routine.push({ day: 6, start: "10:00", mins: 60, label: "Study session" }); S().routineCustom = true; Store.save("settings"); rerender(); break;
      case "del-routine": S().routine.splice(Number(ds.i), 1); S().routineCustom = true; Store.save("settings"); rerender(); break;
      case "reset-routine": S().routine = clone(DEFAULT_ROUTINE); S().routineCustom = false; Store.save("settings"); rerender(); break;
      case "ics": offerFile("ehugbo-ai-research-planner.ics", buildIcs(), "text/calendar").then((ok) => { if (!ok) showToast("Calendar downloads aren't available here. Use the Google Calendar links."); }); break;
      case "export": offerFile(`ehugbo-planner-backup-${today()}.json`, JSON.stringify({ app: "ehugbo-planner", schema: SCHEMA, exportedAt: new Date().toISOString(), data: Store.data, legacy: Store.legacy }, null, 2), "application/json").then(fileOk); break;
      case "ask-restore": ui.confirm = "restore"; rerender(); break;
      case "restore": { const rp = readJson(LS_RESTORE); if (rp && rp.data) { Store.keepRestorePoint("before restoring an earlier copy"); replaceData(hydrate(rp.data), rp.legacy); ui.confirm = null; ui.toast = "Restored"; render(); } break; }
      case "ask-reset": ui.confirm = "reset"; rerender(); break;
      case "reset": Store.keepRestorePoint("before erasing"); replaceData(hydrate(null), null); ui.confirm = null; ui.toast = "Erased. A restore point was kept."; render(); break;
      default: break;
    }
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    const ds = t.dataset;
    if (ds.check) {
      if (t.checked) { PP().checks[ds.check] = today(); markActivity(); } else delete PP().checks[ds.check];
      saveProgress(); rerender(); return;
    }
    if (ds.matDone) {
      const { m, b } = matFromKey(ds.matDone);
      setMat(ds.matDone, { state: t.checked ? "done" : "in-progress", doneOn: t.checked ? today() : "" });
      if (t.checked) { markActivity(); const nx = m && blocksOf(m).find((x) => !blockDone(m, x)); if (nx) setResume(m, nx); saveProgress(); }
      else if (m && b) { setResume(m, b); saveProgress(); }
      rerender(); return;
    }
    if (ds.hours) { const v = Number(t.value); if (v > 0) PP().hours[ds.hours] = v; else delete PP().hours[ds.hours]; saveProgress(); return; }
    if (ds.exam) { if (t.checked) PP().exam[ds.exam] = true; else delete PP().exam[ds.exam]; saveProgress(); rerender(); return; }
    if (ds.dlDone) { const d = ST().deadlines.find((x) => x.id === ds.dlDone); if (d) { d.done = t.checked; Store.save("studies"); rerender(); } return; }
    if (ds.semester) { ST()[ds.semester] = t.value; Store.save("studies"); return; }
    if (ds.setting) { const num = ["sessionShort", "sessionFull"].includes(ds.setting); S()[ds.setting] = num ? Math.max(5, Number(t.value) || 30) : t.value; Store.save("settings"); if (num) rerender(); return; }
    if (ds.routine != null) { const r = S().routine[Number(ds.routine)]; if (r) { r[ds.field] = ds.field === "day" || ds.field === "mins" ? Number(t.value) : t.value; S().routineCustom = true; Store.save("settings"); rerender(); } return; }
    if (ds.outreach) { S().outreach[ds.outreach] = Number(t.value); Store.save("settings"); return; }
    if (ds.outreachRule) { S().outreach.engagementRule = t.checked; Store.save("settings"); return; }
    if (ds.stage) { projOf(ds.stage).stage = t.value; Store.save("research"); rerender(); return; }
    if (ds.ms) { const [pid, i] = ds.ms.split(":"); const m = projOf(pid).milestones[Number(i)]; m.done = t.checked; if (t.checked) markActivity(); Store.save("research"); saveProgress(); rerender(); return; }
    if (ds.msDue) { const [pid, i] = ds.msDue.split(":"); projOf(pid).milestones[Number(i)].due = t.value; Store.save("research"); return; }
    if (ds.msEv) { const [pid, i] = ds.msEv.split(":"); projOf(pid).milestones[Number(i)].evidence = t.value; Store.save("research"); return; }
    if (ds.task) { const [pg, tid] = ds.task.split(":"); if (t.checked) { appRec(pg).tasks[tid] = today(); markActivity(); saveProgress(); } else delete appRec(pg).tasks[tid]; Store.save("admissions"); rerender(); return; }
    if (ds.taskDue) { const [pg, tid] = ds.taskDue.split(":"); if (t.value) appRec(pg).due[tid] = t.value; else delete appRec(pg).due[tid]; Store.save("admissions"); rerender(); return; }
    if (ds.ref) { const [pg, i, k] = ds.ref.split(":"); const r = appRec(pg).referees[Number(i)]; r[k] = t.type === "checkbox" ? t.checked : t.value; Store.save("admissions"); rerender(); return; }
    if (ds.linkSup) { const [pg, pid] = ds.linkSup.split(":"); const rec = appRec(pg); rec.supervisors = (rec.supervisors || []).filter((x) => x !== pid); if (t.checked) rec.supervisors.push(pid); Store.save("admissions"); return; }
    if (ds.fact) { setFact(ds.fact, t.value); rerender(); return; }
    if (ds.mf) { ui.mentorFilter[ds.mf] = t.value; rerender(); return; }
    if (ds.import) {
      const file = t.files && t.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        let obj;
        try { obj = JSON.parse(reader.result); } catch (err) { showToast("That file isn't valid JSON. Nothing was changed."); return; }
        const problem = validateBackup(obj);
        if (problem) { showToast(problem + " Nothing was changed."); return; }
        Store.keepRestorePoint("before import");
        if (obj.app === "ehugbo-planner") replaceData(hydrate(obj.data), obj.legacy || null);
        else { const m = migrateV1(obj, Date.now()); replaceData(m.data, m.legacy); }
        ui.toast = "Backup imported. A restore point was kept."; render();
      };
      reader.readAsText(file);
      t.value = "";
    }
  });
  function setFact(spec, value) {
    const [pg, k, field] = spec.split(":");
    const rec = appRec(pg);
    rec.facts[k] = Object.assign({}, rec.facts[k] || {}, { [field]: value });
    Store.save("admissions");
  }

  let typeTimer;
  const soon = (doc) => { clearTimeout(typeTimer); typeTimer = setTimeout(() => Store.save(doc), 500); };
  document.addEventListener("input", (e) => {
    const t = e.target;
    const ds = t.dataset;
    if (ds.matAnswer) { P().materials[ds.matAnswer] = Object.assign({}, P().materials[ds.matAnswer] || {}, { answer: t.value }); if (!mst(ds.matAnswer).state) P().materials[ds.matAnswer].state = "in-progress"; soon("progress"); return; }
    if (ds.matNote) { P().materials[ds.matNote] = Object.assign({}, P().materials[ds.matNote] || {}, { note: t.value }); soon("progress"); return; }
    if (ds.matPages) { P().materials[ds.matPages] = Object.assign({}, P().materials[ds.matPages] || {}, { pages: t.value.trim() }); soon("progress"); return; }
    if (ds.note) { if (t.value.trim()) PP().notes[ds.note] = t.value; else delete PP().notes[ds.note]; soon("progress"); return; }
    if (ds.proj) { const [pid, k] = ds.proj.split(":"); const p = projOf(pid); p.fields = p.fields || {}; p.fields[k] = t.value; soon("research"); return; }
    if (ds.projx) { const [pid, k] = ds.projx.split(":"); projOf(pid)[k] = t.value; soon("research"); return; }
    if (ds.plink) { const [pid, k] = ds.plink.split(":"); const p = projOf(pid); p.links = p.links || {}; p.links[k] = t.value; soon("research"); return; }
    if (ds.draft) {
      const [pid, tid, field] = ds.draft.split(":");
      const p = PR()[pid];
      const cur = draftOf(p, tid);
      p.drafts = Object.assign({}, p.drafts || {}, { [tid]: Object.assign({}, cur, { [field]: t.value }) });
      if (field === "body") { const w = $("#msg-words"); if (w) w.textContent = words(t.value); }
      clearTimeout(typeTimer); typeTimer = setTimeout(() => Store.saveProspect(pid), 500); return;
    }
    if (ds.sop) { const [pg, k] = ds.sop.split(":"); appRec(pg).sop[k] = t.value; if (k === "draft") { const w = $("#sop-words"); const lim = Number(appRec(pg).sop.limit) || 0; if (w) { w.textContent = words(t.value) + (lim ? "/" + lim : "") + " words"; w.className = lim && words(t.value) > lim ? "bad-text" : ""; } const c = $("#sop-copy"); if (c) c.textContent = t.value; } soon("admissions"); return; }
    if (ds.sops) { const [pg, k] = ds.sops.split(":"); appRec(pg).sop.sections[k] = t.value; soon("admissions"); return; }
    if (ds.pfv) { A().profile[ds.pfv] = t.value; soon("admissions"); return; }
    if (ds.pfl) { const [sec, i, k] = ds.pfl.split(":"); const arr = A().profile[sec]; if (arr && arr[i]) { arr[i][k] = t.value; soon("admissions"); } return; }
    if (ds.fact && t.tagName === "INPUT" && t.type !== "date") { const [pg, k, field] = ds.fact.split(":"); const rec = appRec(pg); rec.facts[k] = Object.assign({}, rec.facts[k] || {}, { [field]: t.value }); soon("admissions"); return; }
    if (ds.taskNote) { const [pg, tid] = ds.taskNote.split(":"); appRec(pg).taskNotes[tid] = t.value; soon("admissions"); return; }
    if (ds.setting && !["sessionShort", "sessionFull"].includes(ds.setting)) { S()[ds.setting] = t.value; soon("settings"); return; }
    if (ds.search) {
      ui.mentorFilter.q = t.value;
      const pos = t.selectionStart;
      rerender();
      const s = $("#mentor-search"); if (s) { s.focus(); s.setSelectionRange(pos, pos); }
    }
  });

  document.addEventListener("submit", (e) => {
    const f = e.target;
    e.preventDefault();
    const val = (k) => (f.elements[k] ? String(f.elements[k].value || "").trim() : "");
    switch (f.id) {
      case "session-form": {
        const r = resumeTarget();
        P().sessions.push({ id: newId(), date: today(), mins: Math.max(5, Number(val("mins")) || 30), did: val("did"), next: val("next"), block: r ? bkey(r.m, r.b) : "" });
        if (r && val("next")) P().materials[bkey(r.m, r.b)] = Object.assign({}, P().materials[bkey(r.m, r.b)] || {}, { note: val("next") });
        markActivity(); saveProgress(); ui.sessionOpen = false; ui.toast = "Session saved. Next time starts from your note."; rerender(); return;
      }
      case "material-form": {
        const days = [["d1", 1], ["d2", 2], ["d3", 3]].filter(([k]) => val(k)).map(([k, d]) => ({ d, pages: val(k), title: "", blocks: [{ id: `d${d}b1`, title: `Pages ${val(k)}`, pages: val(k), mins: 45, worked: "Read the pages and work through one example.", exercise: { q: "Write the main idea of these pages in three sentences, then one question you still have.", reveal: "Compare with the document's own summary or exercises. Note anything you got wrong." }, assess: "Explain one idea from these pages without notes." }] }));
        if (!days.length) { showToast("Add at least one day's page range"); return; }
        ST().materials = [...(ST().materials || []), { id: "m" + newId(), title: val("title"), kind: "Class document", pages: Number(val("pages")) || 0, needed: val("needed"), flagship: val("flagship"), action: val("action"), days }];
        Store.save("studies"); ui.mat = ST().materials[ST().materials.length - 1].id; ui.block = null; closeDrawer(); ui.sub.roadmap = "materials"; rerender(); return;
      }
      case "exp-form": { const p = projOf(f.dataset.p); p.experiments = [...(p.experiments || []), { what: val("what"), date: val("date") || today(), outcome: val("outcome"), result: val("result") }]; Store.save("research"); markActivity(); saveProgress(); rerender(); return; }
      case "phrase-form": {
        const pid = f.dataset.id;
        const ph = pid ? R().phrases[pid] : { id: "ph-" + newId(), variants: [], confirmedOn: "", created: today() };
        if (!pid) ph.original = val("original");
        ["meaning", "label", "context", "provenance", "review", "permission", "kind", "notes"].forEach((k) => { ph[k] = val(k); });
        if (pid && val("variant") && val("variant") !== ph.original) ph.variants = [...(ph.variants || []), { text: val("variant"), by: val("variantBy"), note: val("variantNote"), d: today() }];
        R().phrases[ph.id] = ph; Store.save("research"); closeDrawer(); ui.toast = pid ? "Saved" : "Phrase added"; rerender(); return;
      }
      case "evidence-form": { const id = "e" + newId(); R().evidence[id] = { id, claim: val("claim"), url: val("url"), kind: val("kind"), project: val("project"), date: val("date") || today() }; Store.save("research"); rerender(); return; }
      case "contact-form": {
        const existing = f.dataset.id ? PR()[f.dataset.id] : null;
        const p = existing || { id: newId(), stage: "identified", relation: "none", created: today(), history: [{ stage: "identified", d: today() }] };
        ["name", "role", "affiliation", "region", "tz", "sourceUrl", "checkedOn", "paper", "overlap", "why", "question", "route", "email", "linkedin", "channel", "notes"].forEach((k) => { p[k] = val(k); });
        p.fitOverride = val("fitOverride") === "" ? null : Number(val("fitOverride"));
        p.oneEmailOnly = f.elements.oneEmailOnly.checked;
        p.noFollowUp = f.elements.noFollowUp.checked;
        if (p.oneEmailOnly || p.noFollowUp) p.followUp = "";
        p.help = NW.HELP.filter((h) => f.elements["help-" + h.id].checked).map((h) => h.id);
        p.fit = {};
        NW.FIT.filter((c) => !c.auto).forEach((c) => { if (f.elements["fit-" + c.id].checked) p.fit[c.id] = true; });
        PR()[p.id] = p;
        if (!existing) markActivity();
        saveProgress(); Store.saveProspect(p.id); closeDrawer();
        ui.toast = existing ? "Saved" : `${p.name} added`; rerender(); return;
      }
      case "deadline-confirm": {
        const pg = progAll().find((x) => x.id === f.dataset.pg);
        const url = val("url"), checked = val("checked");
        appRec(pg.id).deadline = { at: wallToIso(val("date"), val("time"), pg.tz), date: val("date"), time: val("time"), url, checked, status: url && checked ? "verified" : "needs-verification", note: url && checked ? "" : "Saved, but not verified: add the official URL and the date you checked." };
        Store.save("admissions"); ui.toast = url && checked ? "Deadline verified and saved" : "Saved as unverified"; rerender(); return;
      }
      case "event-form": { const rec = appRec(f.dataset.pg); rec.events = [...(rec.events || []), { type: val("type"), d: val("d") || today(), note: val("note") }]; Store.save("admissions"); markActivity(); saveProgress(); rerender(); return; }
      case "ref-form": { const rec = appRec(f.dataset.pg); rec.referees = [...(rec.referees || []), { name: val("name"), relation: val("relation"), consent: "ask", sent: "", submitted: false }]; Store.save("admissions"); rerender(); return; }
      case "sop-fb-form": { const sop = appRec(f.dataset.pg).sop; sop.feedback.push({ who: val("who"), text: val("text"), d: today() }); Store.save("admissions"); rerender(); return; }
      case "programme-form": {
        const tz = val("tz") || "UTC";
        let ok = true; try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch (err) { ok = false; }
        if (!ok) { showToast("Unknown time zone. Use a name like Europe/London."); return; }
        const id = "pg" + newId();
        A().custom = [...(A().custom || []), { id, name: val("name"), institution: val("institution"), url: val("url"), tz, deadlineAt: val("date") ? wallToIso(val("date"), val("time") || "23:59", tz) : "", checked: val("checked"), notes: val("notes") }];
        seedApps(A()); A().apps[id] = A().apps[id] || { facts: {}, deadline: null, tasks: {}, due: {}, taskNotes: {}, referees: [], events: [], supervisors: [], notes: "", sop: { prompt: "", limit: "", draft: "", versions: [], feedback: [], sections: {} } };
        Store.save("admissions"); closeDrawer(); rerender(); return;
      }
      case "course-form": ST().courses.push({ id: newId(), name: val("name") }); Store.save("studies"); rerender(); return;
      case "class-form": {
        if (!val("course")) return;
        if (toMin(val("end")) <= toMin(val("start"))) { showToast("The class must end after it starts"); return; }
        ST().classes.push({ id: newId(), course: val("course"), day: Number(val("day")), start: val("start"), end: val("end"), place: val("place") });
        Store.save("studies"); ui.toast = "Class added"; rerender(); return;
      }
      case "deadline-form": ST().deadlines.push({ id: newId(), title: val("title"), course: val("course"), type: val("type"), due: val("due"), done: false }); Store.save("studies"); ui.toast = "Deadline added"; rerender(); return;
      default: return;
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (ui.drawer) closeDrawer();
    else if (ui.more) { ui.more = false; renderTabs(); }
    else if (ui.polish) { ui.polish = null; rerender(); }
  });

  // Refresh when the Lagos date changes while the page is open.
  let lastDay = today();
  setInterval(() => { if (today() !== lastDay) { lastDay = today(); if (!document.activeElement || !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) rerender(); } }, 60000);

  // Read-only hooks for automated tests.
  window.__planner = { today, weekNow, store: () => Store, migrateV1, hydrate, wallToIso, fmtAt };

  Store.init(render);
})();
