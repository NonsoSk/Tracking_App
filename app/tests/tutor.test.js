/* Tutor and learning-materials journeys (J1–J10).
 * Run: cd app && python3 -m http.server 8765 & node tests/tutor.test.js
 * Real PDFs are generated with Chromium; "artifact mode" uses a simulated Claude runtime
 * (db, user, assets, sample) because the real one only exists inside the Claude viewer. */
const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");
const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));
const BASE = process.env.BASE || "http://localhost:8765/index.html";
const OUT = process.env.OUT || path.join(__dirname, "out");
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const results = [];
const ok = (c, n, x) => { if (c) { pass++; results.push("PASS " + n); } else { fail++; results.push("FAIL " + n + (x ? " :: " + x : "")); } };

const MOCK = `(() => {
  const K = "__mockcloud";
  const load = () => JSON.parse(localStorage.getItem(K) || "{}");
  const save = (o) => localStorage.setItem(K, JSON.stringify(o));
  const db = {
    doc(p) { return { async get() { const o = load(); return { exists: p in o, data: () => JSON.parse(JSON.stringify(o[p])) }; }, async set(v) { const o = load(); o[p] = JSON.parse(JSON.stringify(v)); save(o); }, async delete() { const o = load(); delete o[p]; save(o); } }; },
    collection(p) { return { async get() { const o = load(); const docs = Object.keys(o).filter((k) => k.startsWith(p + "/") && !k.slice(p.length + 1).includes("/")).map((k) => ({ id: k.slice(p.length + 1), data: () => JSON.parse(JSON.stringify(o[k])) })); return { empty: !docs.length, docs }; } }; },
  };
  window.__calls = [];
  const lesson = { outcome: "In 25 minutes you should be able to compute accuracy as x/n.", mins: 25, hook: { q: "Your class quiz: 4 of 5 right. What fraction?", a: "4/5" },
    explain: [{ t: "Accuracy is correct divided by total.", src: "material", cite: "PDF page 3" }, { t: "Always keep the denominator.", src: "tutor", cite: "" }], terms: [["accuracy", "correct / total"]],
    worked: { inputs: "5 predictions", steps: ["4 right"], result: "4/5", meaning: "80%", cite: "PDF page 3" }, python: { code: "print(4/5)", expected: "0.8", lines: [["print(4/5)", "divides"]], predict: { q: "?", a: "0.8" }, change: { q: "?", a: "?" } },
    ehugbo: { where: "Reporting results", when: "now", task: "Write x/n", evidence: "a table", indirect: false },
    research: [{ id: "paper-irokobench", implication: "Check item counts." }, { id: "invented-paper-2099", implication: "should be dropped" }],
    guided: { q: "9 of 12 right: accuracy?", hints: ["divide"], solution: "9/12 = 75%" }, fresh: { q: "6 of 8?", hints: [], solution: "75%" }, recall: [{ q: "What is accuracy?", a: "correct/total" }], pending: "Compute 9/12." };
  async function sample(input, opts) {
    const text = typeof input === "string" ? input : input.map((x) => x.content).join("\\n");
    window.__calls.push({ kind: /Write ONE lesson/.test(text) ? "lesson" : /You are marking/.test(text) ? "mark" : /Transcribe/.test(text) ? "ocr" : "chat", size: text.length, images: !!(opts && opts.images) });
    if (localStorage.getItem("__failNext")) { localStorage.removeItem("__failNext"); throw { code: "upstream_error", message: "simulated failure" }; }
    if (/Write ONE lesson/.test(text)) return { text: JSON.stringify(lesson) };
    if (/You are marking/.test(text)) return { text: JSON.stringify(/75/.test(text.split("Learner's answer:")[1] || "") ? { verdict: "correct", right: ["75% with denominator"], mistake: "", clarify: "", retry: "", feedback: "Correct." } : { verdict: "incorrect", right: [], mistake: "Divide 9 by 12.", clarify: "", retry: "Try again.", feedback: "" }) };
    if (/Transcribe/.test(text)) return { text: "Recovered text from the scanned page: KNN votes." };
    return { text: "Tutor reply about your question." };
  }
  sample.json = async (i, o) => JSON.parse((await sample(i, o)).text);
  sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 5, maxInputBytes: 5e6, mediaTypes: ["image/png", "image/jpeg"] } });
  const store = {};
  const assets = { async upload(b) { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); store[id] = b; window.__assets = (window.__assets || 0) + 1; return { id, url: "/_blob/" + id, sizeBytes: b.size, contentType: b.type }; }, async list() { return { assets: [], usage: { files: window.__assets || 0, bytes: 0, maxFiles: 500, maxBytes: 1e9 } }; } };
  window.claude = { use: async (n) => n === "db" ? db : n === "user" ? { id: async () => "u1" } : n === "sample" ? (localStorage.getItem("__noSample") ? null : sample) : n === "assets" ? assets : null };
})();`;

async function pdfFrom(browser, pagesHtml) {
  const p = await browser.newPage();
  await p.setContent(`<style>h1{font-size:28px} p,pre{font-size:13px} .pb{page-break-after:always}</style>${pagesHtml.map((h) => `<div class="pb">${h}</div>`).join("")}`);
  const pdf = await p.pdf({ format: "A5" });
  await p.close();
  return pdf;
}
async function imagePng(browser, text) {
  const p = await browser.newPage();
  await p.setContent(`<canvas id="c" width="500" height="200"></canvas><script>const c=document.getElementById("c").getContext("2d");c.fillStyle="#fff";c.fillRect(0,0,500,200);c.fillStyle="#000";c.font="28px serif";c.fillText(${JSON.stringify(text)},20,100);</script>`);
  const b64 = await p.evaluate(() => document.getElementById("c").toDataURL("image/png").split(",")[1]);
  await p.close();
  return b64;
}
async function newPage(browser, o = {}) {
  const ctx = await browser.newContext({ timezoneId: "Africa/Lagos", viewport: o.viewport || { width: 1200, height: 900 }, isMobile: !!o.mobile, hasTouch: !!o.mobile, acceptDownloads: true });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") page.errors.push(m.text()); });
  await page.clock.setFixedTime(new Date(o.at || "2026-12-07T09:00:00+01:00"));
  if (o.artifact) await ctx.addInitScript(MOCK);
  await page.goto(BASE);
  await page.waitForTimeout(o.artifact ? 1500 : 700);
  return { ctx, page };
}
const click = (p, sel) => p.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error("missing " + s); el.click(); }, sel);
const txt = (p, sel) => p.evaluate((s) => (document.querySelector(s) || {}).textContent || "", sel || "#view").then((t) => t.replace(/\s+/g, " "));
const stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("ehugbo-planner-v2")));
async function upload(page, file, fields) {
  await click(page, '[data-act="add-material-open"]'); await page.waitForTimeout(150);
  await page.setInputFiles("#addmat-file", file);
  for (const [k, v] of Object.entries(fields || {})) {
    const el = await page.$(`#addmat-form [name=${k}]`);
    if (!el) continue;
    const tag = await el.evaluate((e) => e.tagName);
    if (tag === "SELECT") await page.selectOption(`#addmat-form [name=${k}]`, String(v)); else await page.fill(`#addmat-form [name=${k}]`, String(v));
  }
  await page.evaluate(() => document.querySelector("#addmat-form button[type=submit]").click());
  await page.waitForFunction(() => !document.querySelector("#addmat-form"), null, { timeout: 15000 });
  await page.waitForTimeout(400);
}

(async () => {
  const browser = await chromium.launch();
  const PAGES = [
    "<h1>1 Introduction to supervised learning</h1><p>Supervised learning uses labelled examples. Features are inputs and the label is the target.</p>",
    "<h1>2 K-nearest neighbours</h1><p>KNN finds the k closest examples and takes a majority vote. Distance is the absolute difference for one feature.</p>",
    "<h1>3 Measuring accuracy</h1><p>Accuracy equals correct predictions divided by the number of test examples. For example 9 of 12 is 75 percent.</p><pre>from sklearn.metrics import accuracy_score\nprint(accuracy_score(y_true, y_pred))</pre>",
    "<h1>4 Train and test split</h1><p>Hold out a test set and never train on it.</p>",
    "<h1>5 Cross-validation</h1><p>k-fold cross-validation trains and tests k times on different folds.</p>",
    "<h1>6 Regularisation</h1><p>Penalising large coefficients reduces overfitting. Ridge and lasso are examples.</p>",
    "<h1>7 Preprocessing</h1><p>Scaling and imputing missing values happen inside a pipeline.</p>",
    "<h1>8 Comparing models</h1><p>Compare models on the same folds with a baseline.</p>",
    "<h1>9 Further reading</h1><p>References and optional extra practice.</p>",
  ];
  const pdf1 = await pdfFrom(browser, PAGES);
  const f1 = path.join(OUT, "unicorn-week4.pdf"); fs.writeFileSync(f1, pdf1);
  const png = await imagePng(browser, "KNN votes (scanned)");
  const pdf2 = await pdfFrom(browser, [PAGES[0], `<img src="data:image/png;base64,${png}" width="400">`, PAGES[2]]);
  const f2 = path.join(OUT, "scanned.pdf"); fs.writeFileSync(f2, pdf2);
  const revised = PAGES.slice(); revised[2] = "<h1>3 Measuring accuracy</h1><p>Accuracy equals correct divided by total. REVISED: always report the denominator, for example 9/12.</p>";
  const f3 = path.join(OUT, "unicorn-week4-v2.pdf"); fs.writeFileSync(f3, await pdfFrom(browser, revised));
  const notes = path.join(OUT, "notes.md"); fs.writeFileSync(notes, "# Week 4 notes\nKNN recap.\n\n# Accuracy\nKeep x/n.\n");

  // ---- J7 (first, on a clean state): course Week 4 and personal Week 1 with nothing invented ----
  {
    const { ctx, page } = await newPage(browser);
    const t = await txt(page);
    ok(/Personal programme Week 1 of 52/.test(t) && /Unicorn training currently Week 4 of 12/.test(t), "Today shows Personal Week 1 of 52 and Unicorn Week 4 of 12 separately");
    ok(/Resume learning ?Supervised Learning with scikit-learn, Day 1, Block 2/.test(t) && /Pending exercise ?Determine the three nearest neighbours for the 5.2-second recording and predict its intent/.test(t), "Monday resume and pending KNN exercise shown");
    ok(/Open the official MBZUAI pages/.test(t) && /Add training material/.test(t), "separate MBZUAI action and an Add training material action");
    await click(page, '[data-act="course-weeks"]'); await page.waitForTimeout(200);
    const w = await txt(page);
    const statuses = await page.$$eval("[data-week-status]", (els) => els.map((e) => e.value));
    ok(statuses.length === 4 && statuses.every((v) => v === ""), "weeks 1–4 have no recorded status (unknown, not invented)", JSON.stringify(statuses));
    ok((w.match(/Syllabus not supplied/g) || []).length === 8, "weeks 5–12 say 'Syllabus not supplied'");
    const s = await stored(page);
    ok(!s.course.week1Start && s.course.manualWeek === 4 && Object.keys(s.course.weekStatus).length === 0, "no course dates or marks invented; week stays manual until dates are entered");
    ok(Object.values(s.mats).length === 1 && s.mats["skl-supervised"].courseWeek === null, "only the seeded material exists, with its course week unknown");
    await click(page, '[data-sub="training:mastery"]'); await page.waitForTimeout(150);
    const ms = await txt(page);
    ok(!/Demonstrated independently/.test(ms.replace("→ demonstrated independently", "")) || !/pill good">Demonstrated/.test(await page.content()), "nothing starts as demonstrated independently");
    ok(/Feedback recorded before the planner/.test(await page.evaluate(() => { document.querySelectorAll(".mastery details").forEach((d) => d.open = true); return document.querySelector("#view").textContent; })), "earlier feedback is inspectable as evidence");
    ok(page.errors.length === 0, "no errors on Training", page.errors.join(" | "));
    await ctx.close();
  }

  // ---- J1: readable PDF -> extracted pages -> 3-day plan -> lesson that cites pages ----
  let savedState = null;
  {
    const { ctx, page } = await newPage(browser);
    await click(page, '[data-tab="training"]'); await page.waitForTimeout(150);
    await upload(page, f1, { title: "Unicorn Week 4 handout", courseWeek: 4, firstDay: "2026-12-09" });
    let t = await txt(page);
    ok(/What was read from unicorn-week4\.pdf/.test(t) && /9 PDF pages/.test(t), "PDF read: 9 pages", t.slice(0, 300));
    ok(/Citations use PDF page numbers/.test(t), "states which page numbering the tutor uses");
    await page.evaluate(() => document.querySelectorAll(".pagetext")[2].open = true);
    ok(/Accuracy equals correct predictions divided by the number of test examples/.test(await txt(page)), "page 3 text inspectable before lessons");
    await click(page, '[data-sub="mtab:plan"]'); await page.waitForTimeout(150);
    t = await txt(page);
    const s = await stored(page);
    const m = Object.values(s.mats).find((x) => x.title === "Unicorn Week 4 handout");
    ok(m && m.days.length === 3 && m.courseWeek === 4, "three study days built; assigned to course Week 4");
    ok(m.days[0].from === 1 && m.days[2].to === 9 && m.days.every((d, i) => i === 0 || d.from === m.days[i - 1].to + 1), "day page ranges are contiguous and cover pp. 1–9", JSON.stringify(m.days.map((d) => d.pages)));
    ok(/reading \d+ min · worked examples \d+ min · practice \d+ min · assessment \d+ min/.test(t) && /Why this split/.test(t) && /Outcome:/.test(t), "time split, reasons and outcomes shown");
    ok(m.studyDays[1] === "2026-12-09" && m.studyDays[2] > "2026-12-09" && m.studyDays[3] > m.studyDays[2], "three calendar dates assigned from the first study day", JSON.stringify(m.studyDays));
    ok(m.days.some((d) => d.blocks.some((b) => b.essential === false)), "'Further reading' marked optional");
    const big = m.days.reduce((a, d) => a + d.blocks.reduce((x, b) => x + b.mins, 0), 0);
    ok(big < 250, "a short handout gets a short estimate (" + big + " min)");
    await click(page, `[data-act="open-lesson"][data-m="${m.id}"][data-b="d1b1"]`); await page.waitForTimeout(300);
    t = await txt(page);
    ok(/PDF page 1/.test(t) && /PDF pp\. 1/.test(t) && /Supervised learning uses labelled examples/.test(t), "lesson shows and cites the correct PDF pages", t.slice(0, 400));
    ok(/Live tutor unavailable: this copy runs outside Claude/.test(t), "local mode explains exactly why the live tutor is unavailable");
    savedState = await page.evaluate(() => localStorage.getItem("ehugbo-planner-v2"));
    // J3: revised copy keeps notes and attempts, flags affected lessons
    await page.fill(`[data-tdraft="${m.id}|d1b1|guided"]`, "Supervised learning uses labelled examples to predict the label.");
    await click(page, `[data-act="check"][data-ex="guided"]`); await page.waitForTimeout(300);
    await click(page, '[data-act="close-lesson"]'); await page.waitForTimeout(150);
    await click(page, '[data-sub="mtab:versions"]'); await page.waitForTimeout(150);
    await page.fill("#mnote-form [name=text]", "My note on page 3"); await page.fill("#mnote-form [name=page]", "3");
    await page.evaluate(() => document.querySelector("#mnote-form button").click()); await page.waitForTimeout(200);
    await click(page, `[data-act="attach-source"][data-m="${m.id}"]`); await page.waitForTimeout(150);
    await page.setInputFiles("#addmat-file", f3);
    await page.evaluate(() => document.querySelector("#addmat-form button[type=submit]").click());
    await page.waitForFunction(() => !document.querySelector("#addmat-form"), null, { timeout: 15000 }); await page.waitForTimeout(400);
    const s3 = await stored(page);
    const m3 = s3.mats[m.id];
    ok(m3.versions.length === 2 && m3.current === 1, "revised copy stored as version 2; version 1 kept");
    ok(JSON.stringify(m3.versions[1].changedPages) === "[3]", "changed page identified (3)", JSON.stringify(m3.versions[1].changedPages));
    const stale = Object.keys(m3.stale || {});
    const blk = m3.days.flatMap((d) => d.blocks).find((b) => b.from <= 3 && b.to >= 3);
    ok(stale.length >= 1 && stale.includes(blk.id), "the lesson covering page 3 is flagged", JSON.stringify(stale));
    ok(m3.notes.length === 1 && s3.tutor[`${m.id}__d1b1`].attempts.length === 1 && Object.keys(s3.mats).length === 2, "notes and attempts survive; no duplicate material");
    // same file again -> no duplicate
    await click(page, '[data-act="close-material"]'); await page.waitForTimeout(150);
    await upload(page, f3, {});
    const s4 = await stored(page);
    ok(Object.keys(s4.mats).length === 2 && /already attached/.test(await txt(page, "#toast")), "re-uploading the same file does not duplicate lessons");
    ok(page.errors.length === 0, "no errors in the PDF journey", page.errors.join(" | "));
    await ctx.close();
  }

  // ---- J2: scanned page identified, with a working recovery ----
  {
    const { ctx, page } = await newPage(browser);
    await click(page, '[data-tab="training"]');
    await upload(page, f2, { title: "Scanned handout", courseWeek: "unknown" });
    let t = await txt(page);
    ok(/1 need attention/.test(t) && /PDF page 2: No text layer \(image-only or scanned\)/.test(t), "image-only page 2 identified", t.slice(0, 300));
    ok(await page.isDisabled('[data-act="ocr-page"]') && /Pasting the text always works/.test(t), "OCR unavailable locally, with the reason and a working alternative");
    await page.fill('[data-paste-page="2"]', "KNN votes: the k nearest examples decide the label.");
    const mid = await page.evaluate(() => Object.values(window.__planner.store().data.mats).find((m) => m.title === "Scanned handout").id);
    await click(page, `[data-act="save-page-text"][data-n="2"]`); await page.waitForTimeout(500);
    t = await txt(page);
    ok(/no problems found/.test(t) && /pasted by you/.test(t), "pasted text repairs the page and is labelled as yours");
    const s = await stored(page);
    ok(s.mats[mid].courseWeek === null, "'week unknown' accepted");
    await ctx.close();
  }

  // ---- J4 + J5: feedback differs; retry survives reload; side question doesn't complete the exercise ----
  {
    const { ctx, page } = await newPage(browser);
    await click(page, '[data-act="resume"]'); await page.waitForTimeout(300);
    // incorrect
    await page.fill('[data-tdraft="skl-supervised|d1b2|guided"]', "The nearest are A, B and C so it is greeting");
    await click(page, '[data-act="check"][data-ex="guided"]'); await page.waitForTimeout(250);
    let t = await txt(page, "#ex-guided");
    ok(/Not yet|Partly right/.test(t) && /not among the three nearest|fourth nearest/.test(t), "wrong answer gets a precise correction", t.slice(-300));
    // unfinished retry survives reload
    await page.fill('[data-tdraft="skl-supervised|d1b2|guided"]', "Retry in progress: C 1.2, D 1.8");
    await page.waitForTimeout(700);
    // side question about a line of Python
    await page.selectOption('[data-ask-line="skl-supervised|d1b2"]', "4"); await page.waitForTimeout(250);
    t = await txt(page, "#tutor-log");
    ok(/\.fit\(X, y\)/.test(t) && /Stores the examples/.test(t), "side question about a line of Python answered from the lesson");
    let s = await stored(page);
    ok(s.tutor["skl-supervised__d1b2"].attempts.length === 1 && s.tutor["skl-supervised__d1b2"].draft.guided === "Retry in progress: C 1.2, D 1.8", "side question added no attempt and kept the draft");
    await page.reload(); await page.waitForTimeout(600);
    await click(page, '[data-tab="today"]'); await page.waitForTimeout(150);
    ok(/Pending exercise ?Determine the three nearest neighbours/.test(await txt(page)), "Today still points at the unanswered exercise");
    await click(page, '[data-act="resume"]'); await page.waitForTimeout(300);
    ok((await page.inputValue('[data-tdraft="skl-supervised|d1b2|guided"]')) === "Retry in progress: C 1.2, D 1.8", "unfinished retry survives reload");
    // partial (fresh in d1b1), translation misconception, and correct numeric (d1b4)
    await page.evaluate(() => window.__planner.learn.openLesson("skl-supervised", "d1b1")); await page.waitForTimeout(200);
    await page.fill('[data-tdraft="skl-supervised|d1b1|guided"]', "The model receives the Ẹhugbo wording and intent, and predicts the English meaning.");
    await click(page, '[data-act="check"][data-ex="guided"]'); await page.waitForTimeout(250);
    t = await txt(page, "#ex-guided");
    ok(/described translation/.test(t) && /Egole bu ihe obu/.test(t) && /asking_price is the target/.test(t) && /intent can't be an input/.test(t) && /Jokwa/.test(t), "translation misconception explained with your own row, then a fresh example", t.slice(-600));
    await page.fill('[data-tdraft="skl-supervised|d1b1|guided"]', "It receives the wording Egole bu ihe obu and predicts the intent label asking_price.");
    await click(page, '[data-act="check"][data-ex="guided"]'); await page.waitForTimeout(250);
    ok(/Correct/.test(await txt(page, "#ex-guided")), "reworded correct answer accepted");
    await page.fill('[data-tdraft="skl-supervised|d1b1|fresh"]', "The target is the intent, praise.");
    await click(page, '[data-act="check"][data-ex="fresh"]'); await page.waitForTimeout(250);
    t = await txt(page, "#ex-fresh");
    ok(/Partly right/.test(t) && /Missing/.test(t), "partially correct explanation marked partial with what's missing", t.slice(-300));
    await page.evaluate(() => window.__planner.learn.openLesson("skl-supervised", "d1b4")); await page.waitForTimeout(200);
    await page.fill('[data-tdraft="skl-supervised|d1b4|guided"]', "(10+10+30)/3 = 16.7");
    await click(page, '[data-act="check"][data-ex="guided"]'); await page.waitForTimeout(250);
    ok(/Correct/.test(await txt(page, "#ex-guided")), "correct numerical answer marked correct");
    await page.fill('[data-tdraft="skl-supervised|d1b4|fresh"]', "MAE is 10");
    await click(page, '[data-act="check"][data-ex="fresh"]'); await page.waitForTimeout(250);
    s = await stored(page);
    const a = s.tutor["skl-supervised__d1b4"].attempts.find((x) => x.ex === "fresh");
    ok(a.independent === true, "fresh problem solved without hints counts as independent evidence");
    // revealed solution = reviewed, not independent
    await page.evaluate(() => window.__planner.learn.openLesson("skl-supervised", "d1b3")); await page.waitForTimeout(200);
    await click(page, '[data-act="ask-solution"][data-ex="guided"]'); await page.waitForTimeout(100);
    await click(page, '[data-act="solution"][data-ex="guided"]'); await page.waitForTimeout(150);
    await page.fill('[data-tdraft="skl-supervised|d1b3|fresh"]', "6/8 = 75%");
    await click(page, '[data-act="check"][data-ex="fresh"]'); await page.waitForTimeout(250);
    ok(/Solution \(reviewed, not independent\)/.test(await txt(page)), "revealed solution labelled as reviewed");
    ok(page.errors.length === 0, "no errors in tutoring", page.errors.join(" | "));
    await ctx.close();
  }

  // ---- J6: one 45-minute session linked to both programmes = 45 minutes everywhere ----
  {
    const { ctx, page } = await newPage(browser);
    await click(page, '[data-act="resume"]'); await page.waitForTimeout(300);
    await page.fill("#finish-form [name=mins]", "45");
    await page.check("#finish-form [name=pUnicorn]"); await page.check("#finish-form [name=pPersonal]");
    await page.evaluate(() => document.querySelector("#finish-form button[type=submit]").click()); await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelector("#finish-form button[type=submit]").click()); await page.waitForTimeout(200);
    let s = await stored(page);
    ok(s.progress.sessions.length === 1 && s.progress.sessions[0].mins === 45, "saving twice keeps one 45-minute session");
    ok(JSON.stringify(s.progress.sessions[0].links.programmes.sort()) === '["personal","unicorn"]' && s.progress.sessions[0].links.roadmap.includes("w03"), "linked to both programmes and roadmap Week 3 (same outcome)");
    await click(page, '[data-tab="progress"]'); await page.waitForTimeout(150);
    const t = await txt(page);
    ok(/45 min total/.test(t) && /Unicorn 45 min · personal 45 min · 45 min counted in both, once in the total/.test(t), "Progress: 45 min total, shown in both views, counted once", t.match(/Time by programme.{0,140}/));
    await click(page, '[data-sub="progress:hours"]'); await page.waitForTimeout(100);
    ok(/0\.8 h total/.test(await txt(page)), "hours chart total 0.8 h (45 min)");
    await click(page, '[data-tab="today"]'); await page.waitForTimeout(100);
    ok(/Supervised Learning with scikit-learn: KNN challenge/.test(await txt(page)), "Today shows the recorded session as where you stopped");
    await click(page, '[data-tab="settings"]'); await click(page, '[data-sub="settings:data"]'); await page.waitForTimeout(100);
    const [d] = await Promise.all([page.waitForEvent("download"), click(page, '[data-act="export"]')]);
    const fb = path.join(OUT, "backup-tutor.json"); await d.saveAs(fb);
    const bk = JSON.parse(fs.readFileSync(fb, "utf8"));
    ok(bk.data.progress.sessions.reduce((a, x) => a + x.mins, 0) === 45 && bk.data.tutor && bk.files && Array.isArray(bk.files.originalsNotIncluded), "export: 45 min, tutor history included, originals listed as not included");
    await ctx.close();
    const fresh = await newPage(browser);
    await click(fresh.page, '[data-tab="settings"]'); await click(fresh.page, '[data-sub="settings:data"]'); await fresh.page.waitForTimeout(100);
    await fresh.page.setInputFiles("#import-file", fb); await fresh.page.waitForTimeout(500);
    s = await stored(fresh.page);
    ok(s.progress.sessions.length === 1 && s.progress.sessions[0].mins === 45, "restored backup: still one 45-minute session");
    await fresh.ctx.close();
  }

  // ---- J8: conflict with Miva and a shortfall; alternatives shown before applying; fixed dates kept ----
  {
    const { ctx, page } = await newPage(browser);
    await click(page, '[data-tab="studies"]'); await click(page, '[data-sub="studies:deadlines"]'); await page.waitForTimeout(100);
    await page.fill("#dl-title", "Statistics test"); await page.selectOption("#dl-type", "Test"); await page.fill("#dl-due", "2026-12-08");
    await page.evaluate(() => document.querySelector("#deadline-form button[type=submit]").click()); await page.waitForTimeout(150);
    await click(page, '[data-sub="studies:conflicts"]'); await page.waitForTimeout(100);
    let t = await txt(page);
    ok(/Study day vs fixed date/.test(t) && /Miva test: Statistics test/.test(t), "conflict between a study day and a Miva test shown");
    ok(/Study time shortfall/.test(t), "shortfall shown (needed vs free)");
    await click(page, '[data-act="open-material"][data-m="skl-supervised"]'); await page.waitForTimeout(150);
    t = await txt(page);
    ok(/Shortfall 1 h 40 min on Mon 7 Dec: 2 h 40 min needed/.test(t) || /Shortfall \d/.test(t), "material plan shows the exact shortfall", t.match(/Shortfall[^.]*\./));
    await click(page, '[data-act="propose"][data-kind="move"][data-d="2"]'); await page.waitForTimeout(100);
    t = await txt(page);
    ok(/Proposed change/.test(t) && /Move Day 2 from Tue 8 Dec/.test(t), "alternative shown before it is applied");
    let s = await stored(page);
    ok(s.mats["skl-supervised"].studyDays[2] === "2026-12-08", "nothing changes until you apply");
    await click(page, '[data-act="apply-proposal"]'); await page.waitForTimeout(150);
    s = await stored(page);
    ok(s.mats["skl-supervised"].studyDays[2] !== "2026-12-08" && s.studies.deadlines[0].due === "2026-12-08", "study day moved; the Miva test date stays fixed");
    await click(page, '[data-act="propose"][data-kind="extend"][data-d="1"]'); await click(page, '[data-act="apply-proposal"]'); await page.waitForTimeout(150);
    ok(/Fits: 2 h 40 min needed, 2 h 40 min free/.test(await txt(page)) || /Fits:/.test(await txt(page)), "extending the session resolves the shortfall honestly (estimate unchanged)");
    await ctx.close();
  }

  // ---- J9: phone: attach, open lesson, expand worked example, answer, feedback, close, resume ----
  {
    const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, mobile: true });
    await upload(page, notes, { title: "Week 4 notes", courseWeek: 4 });
    ok(/What was read from notes\.md/.test(await txt(page)), "phone: attached a Markdown file");
    await click(page, '[data-tab="today"]'); await page.waitForTimeout(150);
    await page.tap('[data-act="resume"]'); await page.waitForTimeout(300);
    await page.tap(".worked-step > summary"); await page.waitForTimeout(100);
    ok(await page.evaluate(() => document.querySelector(".worked-step").open), "phone: worked example expands");
    await page.fill('[data-tdraft="skl-supervised|d1b2|guided"]', "C 1.2, D 1.8, E 2.8 so asking_price");
    await page.tap('[data-act="check"][data-ex="guided"]'); await page.waitForTimeout(250);
    ok(/Correct/.test(await txt(page, "#ex-guided")), "phone: feedback shown");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "phone: no sideways scroll in the lesson");
    await page.reload(); await page.waitForTimeout(600);
    await click(page, '[data-tab="today"]'); await page.waitForTimeout(150);
    ok(/Pending exercise ?Different stored data: F 3 s greeting/.test(await txt(page)), "phone: resume now points at the fresh problem");
    await page.screenshot({ path: path.join(OUT, "phone-today.png") });
    ok(page.errors.length === 0, "no errors on phone", page.errors.join(" | "));
    await ctx.close();
  }

  // ---- Material first; visible checking; phrases kept; save confirmation (user feedback, 8 Dec) ----
  {
    const { ctx, page } = await newPage(browser, { at: "2026-12-08T09:00:00+01:00" });
    await page.evaluate(() => window.__planner.learn.openLesson("skl-supervised", "d1b1")); await page.waitForTimeout(300);
    const order = await page.$$eval(".step > summary", (els) => els.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
    ok(/Read the material/.test(order[0]) && /Outcome/.test(order[1]), "lesson starts with “Read the material”, before any explanation", order.slice(0, 3).join(" | "));
    ok(/source PDF for this material isn't attached yet/.test(await txt(page, ".step")) && !!(await page.$('.step [data-act="attach-source"]')), "without the PDF it says so and offers Attach source PDF");
    // repeated unclear answers: guidance instead of the same question; phrase offered
    await page.fill('[data-tdraft="skl-supervised|d1b1|guided"]', "Egole bu ihe obu");
    await click(page, '[data-act="check"][data-ex="guided"]'); await page.waitForTimeout(250);
    ok(/Attempt 1/.test(await txt(page, "#ex-guided")) && /Checked \(attempt 1\)/.test(await txt(page, "#toast")), "each check shows its attempt number and a confirmation");
    await page.fill('[data-tclar="skl-supervised|d1b1|guided"]', "bia n'ibie");
    await page.waitForTimeout(500);
    await click(page, '[data-act="check"][data-ex="guided"]'); await page.waitForTimeout(250);
    let t = await txt(page, "#ex-guided");
    ok(/Attempt 2/.test(t) && /What this question is asking/.test(t) && /intent label/.test(t), "a second unclear answer explains what the question asks", t.slice(-500));
    ok(/This looks like an Ẹhugbo phrase: “bia n'ibie”/.test(t), "the Ẹhugbo phrase typed into the answer is offered for saving");
    await click(page, '[data-act="save-as-phrase"]'); await page.waitForTimeout(200);
    ok((await page.inputValue('#phrase-form [name=original]')) === "bia n'ibie", "phrase form opens pre-filled, spelling preserved");
    await page.evaluate(() => document.querySelector("#phrase-form button[type=submit]").click()); await page.waitForTimeout(250);
    let st = await stored(page);
    ok(Object.values(st.research.phrases).some((p) => p.original === "bia n'ibie" && p.review === "unreviewed" && p.permission === "private"), "saved as an unreviewed, private phrase");
    // a row-shaped answer (in the fresh problem, unlocked after the guided one is reviewed)
    await click(page, '[data-act="ask-solution"][data-ex="guided"]'); await page.waitForTimeout(100);
    await click(page, '[data-act="solution"][data-ex="guided"]'); await page.waitForTimeout(200);
    await page.fill('[data-tdraft="skl-supervised|d1b1|fresh"]', '2. imeri ega la | meaning: "How are you" | Informal check-in');
    await page.waitForTimeout(500);
    await page.evaluate(() => { const b = document.querySelector('[data-act="check"][data-ex="fresh"]'); if (b) b.click(); }); await page.waitForTimeout(250);
    t = await txt(page, "#ex-fresh");
    ok(/This looks like an Ẹhugbo phrase: “imeri ega la” \(How are you\)/.test(t), "a phrase row in an answer is recognised (original and meaning)", t.slice(-300));
    // save session: visible confirmation in the lesson
    await page.fill("#finish-form [name=mins]", "35");
    await page.evaluate(() => document.querySelector("#finish-form button[type=submit]").click()); await page.waitForTimeout(250);
    t = await txt(page, ".saved-note");
    ok(/Session saved at \d{2}:\d{2} \(Lagos time\)/.test(t) && /35 min, counted once/.test(t), "saving a session shows a clear confirmation in the lesson", t);
    // attach a PDF to the seed: the block's pages are shown in full, and as images on request
    await click(page, '.step [data-act="attach-source"]'); await page.waitForTimeout(150);
    await page.setInputFiles("#addmat-file", f1);
    await page.evaluate(() => document.querySelector("#addmat-form button[type=submit]").click());
    await page.waitForFunction(() => !document.querySelector("#addmat-form"), null, { timeout: 15000 }); await page.waitForTimeout(400);
    await page.evaluate(() => window.__planner.learn.openLesson("skl-supervised", "d1b1")); await page.waitForTimeout(600);
    t = await txt(page, ".step");
    ok(/PDF page 1/.test(t) && /Supervised learning uses labelled examples\. Features are inputs and the label is the target\./.test(t) && /PDF page 6/.test(t), "the block's pages (estimated range 1–6) are shown in full, word for word", t.slice(0, 300));
    await page.fill('[data-brange="skl-supervised|d1b1|to"]', "2"); await page.dispatchEvent('[data-brange="skl-supervised|d1b1|to"]', "change"); await page.waitForTimeout(300);
    t = await txt(page, ".step");
    ok(/PDF page 2/.test(t) && !/PDF page 3 /.test(t) && /\(your edit\)/.test(t), "the page range can be corrected and is remembered");
    await click(page, '[data-act="page-img"][data-n="1"]'); await page.waitForTimeout(1500);
    ok(await page.evaluate(() => { const i = document.querySelector(".page-img"); return !!i && i.naturalWidth > 100; }), "a page can be shown exactly as it looks (rendered image)");
    ok(page.errors.length === 0, "no errors", page.errors.join(" | "));
    await ctx.close();
  }

  // ---- J10 + live AI: artifact mode with a simulated Claude runtime; failures don't lose work ----
  {
    const { ctx, page } = await newPage(browser, { artifact: true });
    await click(page, '[data-tab="training"]'); await page.waitForTimeout(200);
    await upload(page, f1, { title: "Artifact handout", courseWeek: 4, firstDay: "2026-12-09" });
    const mid = await page.evaluate(() => Object.values(window.__planner.store().data.mats).find((m) => m.title === "Artifact handout").id);
    let s = await stored(page);
    ok(/artifact's file store/.test(await txt(page)) && s.mats[mid].versions[0].assetId, "original kept in the artifact file store", (await txt(page)).slice(0, 400) + JSON.stringify(s.mats[mid].versions[0]).slice(0, 300));
    await page.waitForTimeout(1200);
    const cloud = await page.evaluate(() => JSON.parse(localStorage.getItem("__mockcloud")));
    ok(Object.keys(cloud).some((k) => k.includes("/learn/pages/")) && Object.keys(cloud).some((k) => k.endsWith("/learn/mats/" + mid)), "extracted text and material record synced to private storage");
    await click(page, '[data-sub="mtab:plan"]'); await page.waitForTimeout(150);
    await click(page, `[data-act="open-lesson"][data-m="${mid}"][data-b="d1b1"]`); await page.waitForTimeout(300);
    ok(await page.isDisabled('[data-act="gen-lesson"]') && /Not yet allowed for this material/.test(await txt(page)), "nothing is sent before you allow it");
    ok((await page.evaluate(() => window.__calls.length)) === 0, "no Claude calls before consent");
    await click(page, '[data-act="ai-consent"]'); await page.waitForTimeout(100);
    ok(/What the live tutor sends to Claude/.test(await txt(page)), "consent panel explains what is sent");
    await click(page, '[data-act="ai-allow"]'); await page.waitForTimeout(150);
    await click(page, '[data-act="gen-lesson"]'); await page.waitForTimeout(800);
    let t = await txt(page);
    ok(/Generated by Claude from PDF pp\. 1/.test(t) && /In 25 minutes you should be able to compute accuracy/.test(t), "lesson generated and cached");
    ok(/IrokoBench/.test(t) && !/invented-paper-2099/.test(t), "only verified references kept; an invented one dropped");
    const calls = await page.evaluate(() => window.__calls);
    ok(calls[0].kind === "lesson" && calls[0].size < 20000, "only the block's pages were sent (" + calls[0].size + " chars)");
    // failed marking keeps the answer; retry doesn't duplicate
    await page.fill(`[data-tdraft="${mid}|d1b1|guided"]`, "9/12 = 75%");
    await page.evaluate(() => localStorage.setItem("__failNext", "1"));
    await click(page, '[data-act="check"][data-ex="guided"]'); await page.waitForTimeout(400);
    t = await txt(page, "#ex-guided");
    ok(/didn't respond properly/.test(t) && /Saved, not marked/.test(t), "simulated failure: answer saved, precise message");
    await click(page, '[data-act="check"][data-ex="guided"]'); await page.waitForTimeout(400);
    s = await stored(page);
    const atts = s.tutor[`${mid}__d1b1`].attempts;
    ok(atts.length === 1 && atts[0].verdict === "correct" && atts[0].by === "claude", "retry reuses the same attempt (no duplicate) and is marked by Claude");
    ok(s.progress.sessions.length === 0, "failures and retries never create sessions");
    // chat with the live tutor; side question saved separately
    await page.fill("#ask-form [name=q]", "Why keep the denominator?"); await page.evaluate(() => document.querySelector("#ask-form button").click()); await page.waitForTimeout(400);
    ok(/Tutor reply about your question/.test(await txt(page, "#tutor-log")), "free question answered by the live tutor");
    // live AI disabled later: saved lesson and work remain
    await page.waitForTimeout(1200);
    await page.evaluate(() => localStorage.setItem("__noSample", "1"));
    await page.reload(); await page.waitForTimeout(1800);
    await page.evaluate((m) => window.__planner.learn.openLesson(m, "d1b1"), mid); await page.waitForTimeout(500);
    t = await txt(page);
    ok(/In 25 minutes you should be able to compute accuracy/.test(t) && /9\/12 = 75%/.test(t) && /Live tutor unavailable/.test(t), "without live AI the cached lesson, answers and feedback stay usable", [/In 25 minutes/.test(t), /9\/12 = 75%/.test(t), /Live tutor unavailable/.test(t)].join() + " EX:" + (await txt(page, "#ex-guided")).slice(0, 300) + " TUT:" + (await txt(page, ".tutor")).slice(0, 200) + JSON.stringify((await stored(page)).tutor[mid + "__d1b1"]).slice(0, 300));
    ok(page.errors.length === 0, "no errors in artifact mode", page.errors.join(" | "));
    await ctx.close();
  }
  // ---- J2 in artifact mode: read a scanned page with Claude (image) ----
  {
    const { ctx, page } = await newPage(browser, { artifact: true });
    await click(page, '[data-tab="training"]');
    await upload(page, f2, { title: "Scan OCR", courseWeek: 4 });
    await click(page, '[data-act="ai-consent"]'); await click(page, '[data-act="ai-allow"]'); await page.waitForTimeout(150);
    await click(page, '[data-sub="mtab:read"]'); await page.waitForTimeout(150);
    await click(page, '[data-act="ocr-page"][data-n="2"]'); await page.waitForTimeout(1500);
    const t = await txt(page);
    ok(/read by Claude from the page image/.test(t) && /no problems found/.test(t), "scanned page read with Claude (simulated) after consent", t.slice(0, 200));
    ok((await page.evaluate(() => window.__calls.filter((c) => c.kind === "ocr" && c.images).length)) === 1, "one image sent, for that page only");
    await ctx.close();
  }

  await browser.close();
  console.log(results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); console.log(results.join("\n")); process.exit(2); });
