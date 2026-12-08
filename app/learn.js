/*
 * Ẹhugbo AI Research Planner: learning materials, the in-app tutor and the Unicorn course.
 * Loaded before app.js; app.js calls window.LearnModule(ctx) with its helpers.
 *
 * Where things live:
 *   original files     -> IndexedDB on this device; plus the artifact's asset store when available (syncs)
 *   extracted text      -> IndexedDB; plus private db docs learn/pages/<fileId>-<chunk> (synced)
 *   generated lessons   -> IndexedDB; plus private db docs learn/lessons/<id> (synced)
 *   material records    -> Store collection "mats" (learn/mats/<id>)
 *   tutor history       -> Store collection "tutor" (learn/tutor/<mid>__<bid>)
 *   course weeks        -> Store doc "course"
 */
(function () {
  "use strict";
  window.LearnModule = function (ctx) {
    const { $, esc, newId, clone, today, addDays, daysBetween, dowOf, fmt, DAY_NAMES, pill, link, icon, segtabs, pageHead, sub, ui, Store,
      S, P, PP, ST, R, PLAN, weekNow, weekOf, weekStart, markActivity, rerender, render, setTab, showToast, offerFile, copyText, fileOk, getSampler,
      words, RS, AD, schoolDeadline, primaryProg, taskDue, taskDone, toMin, hrs, TZ, zoned } = ctx;
    const SEED = window.SEED_LESSONS;
    const CONCEPTS = SEED.CONCEPTS;
    const MAT = window.MATERIALS || [];

    // ---------------- small helpers ----------------
    const M = () => Store.data.mats;
    const TU = () => Store.data.tutor;
    const CO = () => Store.data.course;
    const mats = (all) => Object.values(M()).filter((m) => m && !m.deleted && (all || !m.archived));
    const teaching = () => mats().filter((m) => m.kind === "teaching");
    const blocksOf = (m) => (m.days || []).flatMap((d) => d.blocks.map((b) => Object.assign({ day: d.d }, b)));
    const blockOf = (m, bid) => blocksOf(m).find((b) => b.id === bid);
    const tkey = (mid, bid) => `${mid}__${bid}`;
    const minsLabel = (n) => n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? " " + (n % 60) + " min" : ""}` : `${n} min`;
    const saveM = (mid) => Store.saveItem("mats", mid);
    const saveT = (mid, bid) => Store.saveItem("tutor", tkey(mid, bid));
    function tdoc(mid, bid, create) {
      const k = tkey(mid, bid);
      let t = TU()[k];
      if (t && t.deleted) t = null;
      if (!t && create) t = TU()[k] = { id: k, mid, bid, turns: [], attempts: [], draft: {}, hints: {}, solution: {}, clarify: {}, opened: today(), last: today(), _updated: 0 };
      return t || null;
    }
    const verRec = (m) => (m.versions || [])[m.current || 0] || null;
    // The page range a block uses: your edit first, then the plan's numbers, then its "7–12" label.
    function rangeOf(m, b) {
      const o = (m.blockPages || {})[b.id];
      if (o && o.from) return { from: Number(o.from), to: Number(o.to || o.from) };
      if (b.from) return { from: Number(b.from), to: Number(b.to || b.from) };
      const mm = String(b.pages || "").match(/(\d+)\s*[–-]\s*(\d+)/) || String(b.pages || "").match(/(\d+)/);
      return mm ? { from: Number(mm[1]), to: Number(mm[2] || mm[1]) } : { from: 1, to: 1 };
    }
    const rangeLabel = (m, b) => { const r = rangeOf(m, b); return r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`; };
    const PROG = { unicorn: "Unicorn course", personal: "Personal programme", miva: "Miva", other: "Other" };

    // ---------------- device storage (IndexedDB) ----------------
    const IDB = {
      p: null,
      open() {
        if (this.p) return this.p;
        this.p = new Promise((res) => {
          try {
            const r = indexedDB.open("ehugbo-planner-files", 1);
            r.onupgradeneeded = () => { ["blobs", "pages", "lessons"].forEach((s) => { if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); }); };
            r.onsuccess = () => res(r.result);
            r.onerror = () => res(null);
          } catch (e) { res(null); }
        });
        return this.p;
      },
      async run(store, mode, fn) {
        const d = await this.open();
        if (!d) return null;
        return new Promise((res) => {
          try {
            const tx = d.transaction(store, mode);
            const q = fn(tx.objectStore(store));
            tx.oncomplete = () => res(q && "result" in q ? q.result : true);
            tx.onerror = () => res(null);
            tx.onabort = () => res(null);
          } catch (e) { res(null); }
        });
      },
      get(store, k) { return this.run(store, "readonly", (s) => s.get(k)); },
      put(store, k, v) { return this.run(store, "readwrite", (s) => s.put(v, k)); },
      del(store, k) { return this.run(store, "readwrite", (s) => s.delete(k)); },
      keys(store) { return this.run(store, "readonly", (s) => s.getAllKeys()); },
    };
    // In-memory caches so rendering stays synchronous; filled asynchronously, then re-render.
    const pagesCache = {};
    const lessonCache = {};
    const loading = new Set();
    let assetsP = null;
    const getAssets = () => { if (!assetsP) assetsP = window.claude && window.claude.use ? window.claude.use("assets").catch(() => null) : Promise.resolve(null); return assetsP; };
    let live = { sample: null, images: false, checked: false };
    getSampler().then(async (s) => {
      live.sample = s; live.checked = true;
      if (s && s.limits) { try { const l = await s.limits(); live.images = !!(l && l.images); live.maxBytes = l && l.maxPromptBytes; } catch (e) { live.images = false; } }
      if (s) rerender();
    });
    getAssets().then((a) => { live.assets = !!a; if (a) rerender(); });

    const cloudPath = (kind, id) => `${Store.base}/learn/${kind}/${id}`;
    async function cloudSet(kind, id, val) { if (!Store.db) return false; try { await Store.db.doc(cloudPath(kind, id)).set(val); return true; } catch (e) { return false; } }
    async function cloudGet(kind, id) { if (!Store.db) return null; try { const s = await Store.db.doc(cloudPath(kind, id)).get(); return s.exists ? s.data() : null; } catch (e) { return null; } }

    async function savePages(fileId, pagesObj) {
      pagesCache[fileId] = pagesObj;
      await IDB.put("pages", fileId, pagesObj);
      if (!Store.db) return { cloud: false };
      // db documents are capped at 256 KiB: store the text in chunks.
      const chunks = [];
      let cur = [], size = 0;
      pagesObj.pages.forEach((p) => { const s = JSON.stringify(p).length; if (cur.length && size + s > 180000) { chunks.push(cur); cur = []; size = 0; } cur.push(p); size += s; });
      if (cur.length) chunks.push(cur);
      let ok = true;
      for (let k = 0; k < chunks.length; k++) ok = (await cloudSet("pages", `${fileId}-${k}`, { fileId, k, of: chunks.length, meta: k === 0 ? Object.assign({}, pagesObj, { pages: undefined }) : null, pages: chunks[k] })) && ok;
      return { cloud: ok, chunks: chunks.length };
    }
    async function loadPages(fileId) {
      if (pagesCache[fileId]) return pagesCache[fileId];
      let v = await IDB.get("pages", fileId);
      if (!v && Store.db) {
        const first = await cloudGet("pages", `${fileId}-0`);
        if (first) {
          const all = [...first.pages];
          for (let k = 1; k < first.of; k++) { const c = await cloudGet("pages", `${fileId}-${k}`); if (c) all.push(...c.pages); }
          v = Object.assign({}, first.meta || {}, { pages: all });
          await IDB.put("pages", fileId, v);
        }
      }
      if (v) pagesCache[fileId] = v;
      return v || null;
    }
    function ensurePages(fileId) {
      if (!fileId || pagesCache[fileId] || loading.has("p:" + fileId)) return pagesCache[fileId] || null;
      loading.add("p:" + fileId);
      loadPages(fileId).then((v) => { loading.delete("p:" + fileId); if (v) rerender(); else pagesCache[fileId] = pagesCache[fileId] || null; });
      return null;
    }
    const lkey = (m, b) => `${m.id}|${m.current || 0}|${b.id}`;
    async function saveLesson(m, b, lesson) {
      const k = lkey(m, b);
      lessonCache[k] = lesson;
      await IDB.put("lessons", k, lesson);
      await cloudSet("lessons", k.replace(/\|/g, "__"), lesson);
    }
    function ensureLesson(m, b) {
      const k = lkey(m, b);
      if (lessonCache[k] !== undefined || loading.has("l:" + k)) return lessonCache[k] || null;
      loading.add("l:" + k);
      (async () => {
        let v = await IDB.get("lessons", k);
        if (!v) { v = await cloudGet("lessons", k.replace(/\|/g, "__")); if (v) await IDB.put("lessons", k, v); }
        lessonCache[k] = v || null;
        loading.delete("l:" + k);
        if (v) rerender();
      })();
      return null;
    }
    // The newest earlier-version lesson, kept when a revised copy is uploaded.
    function olderLesson(m, b) {
      for (let v = (m.current || 0) - 1; v >= 0; v--) { const x = lessonCache[`${m.id}|${v}|${b.id}`]; if (x) return Object.assign({ fromVersion: v + 1 }, x); }
      return null;
    }

    // ---------------- reading files ----------------
    const FORMATS = [
      { ext: ["pdf"], t: "PDF", how: "Text read in the browser with pdf.js, page by page", ok: () => true },
      { ext: ["txt", "md", "markdown"], t: "Plain text and Markdown", how: "Read directly; split into sections at headings", ok: () => true },
      { ext: [], t: "Pasted notes", how: "Paste into the form", ok: () => true },
      { ext: ["ipynb"], t: "Jupyter / Colab notebook", how: "Markdown and code cells read from the notebook file", ok: () => true },
      { ext: ["csv"], t: "CSV dataset (supporting file)", how: "Previewed and kept with its document; not given its own 3-day plan", ok: () => true },
      { ext: ["png", "jpg", "jpeg", "webp"], t: "Images (photos of pages, slides)", how: "Stored; text needs Claude reading the image (live tutor) or pasted text", ok: () => live.images },
      { ext: ["docx", "pptx", "doc", "ppt"], t: "Word and PowerPoint", how: "Not readable here: export to PDF first (the original is still kept)", ok: () => false },
    ];
    const extOf = (name) => String(name || "").toLowerCase().split(".").pop();
    async function sha256(buf) {
      try { const h = await crypto.subtle.digest("SHA-256", buf); return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
      catch (e) { let h = 0; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 1) h = (h * 31 + u[i]) | 0; return "weak-" + h + "-" + u.length; }
    }
    const hashText = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
    let pdfP = null;
    function loadPdfJs() {
      if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
      if (pdfP) return pdfP;
      const add = (src) => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("load " + src)); document.head.appendChild(s); });
      // The worker script is loaded on the page itself (no separate Worker), which the sandboxed viewer allows.
      pdfP = add("vendor/pdfjs/pdf.worker.min.js").then(() => add("vendor/pdfjs/pdf.min.js")).then(() => window.pdfjsLib).catch((e) => { pdfP = null; throw e; });
      return pdfP;
    }
    // One "page" per PDF page; for text, Markdown and notebooks, one per section or cell group.
    async function extract(file, buf) {
      const ext = extOf(file.name);
      const type = file.type || "";
      if (ext === "pdf" || type === "application/pdf") return extractPdf(buf);
      if (["txt", "md", "markdown"].includes(ext) || type.startsWith("text/") && ext !== "csv") return extractText(new TextDecoder("utf-8").decode(buf), ext === "txt" ? "section" : "section");
      if (ext === "ipynb") return extractNotebook(new TextDecoder("utf-8").decode(buf));
      if (ext === "csv") { const txt = new TextDecoder("utf-8").decode(buf); return { unit: "rows", supporting: true, preview: txt.split(/\r?\n/).slice(0, 21).join("\n"), pages: [] }; }
      if (["png", "jpg", "jpeg", "webp"].includes(ext)) return { unit: "image", pages: [{ n: 1, text: "", words: 0, chars: 0, flags: ["image-only"], headings: [] }] };
      return { unit: "none", unreadable: true, pages: [] };
    }
    async function extractPdf(buf) {
      const lib = await loadPdfJs();
      const doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
      const pages = [];
      const heights = [];
      for (let n = 1; n <= doc.numPages; n++) {
        try {
          const pg = await doc.getPage(n);
          const tc = await pg.getTextContent();
          const lines = [];
          let last = null;
          const ys = {};
          tc.items.forEach((it) => {
            if (!("str" in it)) return;
            const y = Math.round(it.transform[5]);
            ys[y] = (ys[y] || 0) + 1;
            if (last && Math.abs(last.y - y) <= 2) { last.t += (it.hasEOL ? "" : "") + (last.t && !last.t.endsWith(" ") && it.str && !it.str.startsWith(" ") ? " " : "") + it.str; last.h = Math.max(last.h, it.height); }
            else { last = { y, t: it.str, h: it.height }; lines.push(last); }
            if (it.str.trim()) heights.push(it.height);
          });
          const text = lines.map((l) => l.t).join("\n").replace(/[ \t]+\n/g, "\n").trim();
          pages.push({ n, text, lines: lines.map((l) => ({ t: l.t.trim(), h: Math.round(l.h * 10) / 10 })).filter((l) => l.t), tableRows: Object.values(ys).filter((c) => c >= 4).length });
        } catch (e) { pages.push({ n, text: "", lines: [], error: true }); }
      }
      const sorted = heights.slice().sort((a, b) => a - b);
      const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 10;
      return finishPages(pages, "PDF page", median);
    }
    function extractText(txt, unit) {
      const parts = [];
      let cur = { lines: [] };
      txt.split(/\r?\n/).forEach((line) => {
        const isHead = /^#{1,3}\s+\S/.test(line);
        if (isHead && cur.lines.join("").trim()) { parts.push(cur); cur = { lines: [] }; }
        cur.lines.push(line);
        if (cur.lines.join("\n").length > 3500 && !isHead) { parts.push(cur); cur = { lines: [] }; }
      });
      if (cur.lines.join("").trim()) parts.push(cur);
      const pages = parts.map((p, i) => ({ n: i + 1, text: p.lines.join("\n").trim(), lines: p.lines.filter((l) => l.trim()).map((l) => ({ t: l.replace(/^#{1,3}\s+/, "").trim(), h: /^#{1,3}\s/.test(l) ? 20 : 10 })) }));
      return finishPages(pages, "section", 10);
    }
    function extractNotebook(txt) {
      let nb;
      try { nb = JSON.parse(txt); } catch (e) { return { unit: "cell", unreadable: true, pages: [] }; }
      const cells = (nb.cells || []).map((c) => ({ type: c.cell_type, src: Array.isArray(c.source) ? c.source.join("") : String(c.source || "") }));
      const pages = [];
      let cur = null;
      cells.forEach((c, i) => {
        const head = c.type === "markdown" && /^#{1,3}\s/.test(c.src);
        if (!cur || head || cur.text.length > 3000) { cur = { n: pages.length + 1, text: "", lines: [], cells: [] }; pages.push(cur); }
        cur.cells.push(i + 1);
        cur.text += (c.type === "code" ? "```python\n" + c.src + "\n```" : c.src) + "\n\n";
        c.src.split("\n").filter((l) => l.trim()).forEach((l) => cur.lines.push({ t: l.replace(/^#{1,3}\s+/, ""), h: c.type === "markdown" && /^#{1,3}\s/.test(l) ? 20 : 10, code: c.type === "code" }));
      });
      pages.forEach((p) => { p.text = p.text.trim(); });
      return finishPages(pages, "cell group", 10);
    }
    // Quality checks and structure, shared by every format.
    function finishPages(pages, unit, median) {
      const out = pages.map((p) => {
        const flags = [];
        const words = (p.text.match(/\S+/g) || []).length;
        if (p.error) flags.push("unreadable");
        else if (p.text.replace(/\s/g, "").length < 25) flags.push("image-only");
        if (/[\uFFFD\uE000-\uF8FF]/.test(p.text)) flags.push("symbols-lost");
        if ((p.tableRows || 0) >= 3) flags.push("table");
        const codeLines = (p.lines || []).filter((l) => l.code || /^(import |from \w+ import|print\(|def |for .* in |[a-z_]+\s*=\s*\S)/.test(l.t)).length;
        if (codeLines >= 2 && unit === "PDF page" && !/\n\s{2,}\S/.test(p.text) && /:\s*$/m.test(p.text)) flags.push("code-indent");
        const headings = (p.lines || []).filter((l) => l.t.length > 2 && l.t.length < 90 && (l.h >= median * 1.25 || /^(\d+(\.\d+)*|Chapter \d+|Section \d+)[\s.:]+[A-Z]/.test(l.t))).map((l) => l.t);
        const printed = (() => { const ls = (p.lines || []).map((l) => l.t); const cand = [ls[0], ls[ls.length - 1]].filter((x) => /^\d{1,3}$/.test(x || "")); return cand.length ? Number(cand[0]) : null; })();
        return { n: p.n, text: p.text, words, chars: p.text.length, flags, headings, code: codeLines, printed, hash: hashText(p.text), cells: p.cells };
      });
      // Printed page numbers vs PDF page numbers
      const offs = out.filter((p) => p.printed != null).map((p) => p.n - p.printed);
      const offset = offs.length >= 3 && offs.every((o) => o === offs[0]) ? offs[0] : null;
      return { unit, pages: out, printedOffset: offset, extractedAt: new Date().toISOString() };
    }

    // ---------------- the 3-day plan ----------------
    // Estimates for a beginner reading technical material: ~100 words a minute, at least 2 minutes a page,
    // +6 minutes for each page with code or a worked example, 15 minutes of practice per block, 10 minutes of assessment per day.
    function pageMins(p) { return Math.max(2, Math.round(p.words / 100)) + (p.code >= 2 || /example/i.test(p.text) ? 6 : 0); }
    const OPTIONAL_RE = /appendix|further reading|references|bibliography|optional|extra practice|acknowledg/i;
    function buildPlan(pg, title) {
      const pages = pg.pages.filter((p) => p.chars > 0 || p.flags.includes("image-only"));
      if (!pages.length) return null;
      // Sections start at headings; without headings, every page stands alone.
      const sections = [];
      pages.forEach((p) => {
        const h = p.headings[0];
        if (!sections.length || h) sections.push({ title: h || `Page ${p.n}`, from: p.n, to: p.n, mins: 0, pages: [] });
        const s = sections[sections.length - 1];
        s.to = p.n; s.pages.push(p); s.mins += pageMins(p);
      });
      sections.forEach((s) => { s.optional = OPTIONAL_RE.test(s.title); });
      const essentialTotal = sections.filter((s) => !s.optional).reduce((a, s) => a + s.mins, 0);
      const nDays = 3;
      const days = [];
      let acc = 0;
      let cur = [];
      const hasHeads = pages.some((p) => p.headings.length);
      sections.forEach((s, i) => {
        cur.push(s); acc += s.optional ? 0 : s.mins;
        const target = essentialTotal * (days.length + 1) / nDays;
        const next = sections[i + 1];
        if (days.length < nDays - 1 && next && (acc >= target || Math.abs(acc - target) < Math.abs(acc + (next.optional ? 0 : next.mins) - target) && acc > 0 && acc >= target * 0.8)) { days.push(cur); cur = []; }
      });
      if (cur.length) days.push(cur);
      const mkUnit = pg.unit === "PDF page" ? "pp." : pg.unit === "cell group" ? "cell groups" : "sections";
      return days.map((secs, di) => {
        const blocks = [];
        let b = null;
        secs.forEach((s) => {
          if (!b || b.read + s.mins > 40 || s.optional !== b.optional) { b = { secs: [], read: 0, optional: s.optional }; blocks.push(b); }
          b.secs.push(s); b.read += s.mins;
        });
        const from = secs[0].from, to = secs[secs.length - 1].to;
        const firstHead = secs[0].title;
        const out = {
          d: di + 1, from, to, pages: `${from}–${to}`, unit: mkUnit,
          reason: hasHeads ? `Starts at “${firstHead}” (${mkUnit === "pp." ? "p." : "section"} ${from}), the section break closest to a third of the essential work.` : "No headings were found, so the pages are split into roughly equal reading time.",
          outcome: `By the end of Day ${di + 1}, explain and use: ${secs.filter((s) => !s.optional).slice(0, 3).map((s) => s.title.replace(/^[\d.\s]+/, "")).join("; ") || "the ideas on these pages"}.`,
          blocks: blocks.map((x, bi) => {
            const f = x.secs[0].from, t = x.secs[x.secs.length - 1].to;
            const worked = x.secs.reduce((a, s) => a + s.pages.filter((p) => p.code >= 2 || /example/i.test(p.text)).length * 6, 0);
            const read = Math.max(5, x.read - worked);
            const practice = x.optional ? 0 : 15;
            return { id: `d${di + 1}b${bi + 1}`, title: x.secs[0].title.replace(/^[\d.\s]+/, "") || `Pages ${f}–${t}`, from: f, to: t, pages: f === t ? `${f}` : `${f}–${t}`, essential: !x.optional,
              split: { read, worked, practice, assess: 0 }, mins: read + worked + practice, reason: x.optional ? "Optional: looks like reference or extra material." : x.secs.length > 1 ? `${x.secs.length} short sections kept together (under 40 minutes of reading).` : "One section." };
          }),
        };
        return out;
      }).map((d) => { const last = d.blocks.filter((b) => b.essential).slice(-1)[0] || d.blocks[d.blocks.length - 1]; last.split.assess = 10; last.mins += 10; return d; });
    }
    const dayMins = (d) => d.blocks.reduce((a, b) => a + (b.essential ? b.mins : 0), 0);
    const dayOptMins = (d) => d.blocks.reduce((a, b) => a + (b.essential ? 0 : b.mins), 0);
    function routineMinsOn(date, routine) { return (routine || S().routine).filter((r) => Number(r.day) === dowOf(date)).reduce((a, r) => a + Number(r.mins || 0), 0); }
    function nextStudyDates(from, n, routine) {
      const out = [from];
      let d = from;
      while (out.length < n) { d = addDays(d, 1); if (routineMinsOn(d, routine) > 0 || daysBetween(out[out.length - 1], d) >= 2) out.push(d); }
      return out;
    }
    // Essential minutes still to do on a date, across all materials.
    function dueOn(date, exceptMid) {
      let n = 0;
      teaching().forEach((m) => {
        if (m.id === exceptMid) return;
        (m.days || []).forEach((d) => d.blocks.forEach((b) => { if (b.essential !== false && blockDate(m, d, b) === date && !blockIsDone(m, b)) n += b.mins; }));
      });
      return n;
    }
    const blockDate = (m, d, b) => (m.moved || {})[b.id] || (m.studyDays || {})[d.d] || "";
    const blockIsDone = (m, b) => ((P().materials || {})[`${m.id}:${b.id}`] || {}).state === "done";
    function dayCapacity(m, d) {
      const date = (m.studyDays || {})[d.d];
      if (!date) return null;
      const other = dueOn(date, m.id);
      const need = d.blocks.filter((b) => b.essential !== false && blockDate(m, d, b) === date && !blockIsDone(m, b)).reduce((a, b) => a + b.mins, 0) + other;
      const free = routineMinsOn(date) + Number((m.extend || {})[date] || 0);
      return { date, need, free, other, short: Math.max(0, need - free) };
    }
    // Fixed commitments on a date: Miva tests and exams, the school deadline day, two or more application tasks.
    function fixedOn(date) {
      const out = [];
      ST().deadlines.filter((x) => !x.done && x.due === date && ["Test", "Exam"].includes(x.type)).forEach((x) => out.push(`Miva ${x.type.toLowerCase()}: ${x.title}`));
      const dl = schoolDeadline(primaryProg());
      if (dl.at) { const p = zoned(new Date(dl.at), TZ); if (`${p.year}-${p.month}-${p.day}` === date) out.push("MBZUAI deadline day (fixed)"); }
      const tasks = AD.SPRINT.filter((t) => !taskDone(t) && taskDue(t) === date);
      if (tasks.length >= 2) out.push(`${tasks.length} application tasks due`);
      return out;
    }

    // ---------------- seed record for the agreed scikit-learn material ----------------
    function seedMaterial(routine) {
      const src = MAT[0];
      if (!src) return null;
      const dates = nextStudyDates("2026-12-07", 3, routine);
      return {
        id: src.id, seed: true, kind: "teaching", title: src.title, course: "unicorn", courseWeek: null, instructorDue: "", source: src.source, totalPages: src.pages,
        flagship: src.flagship, needed: src.needed, action: src.action, prior: src.prior, versions: [], current: 0, notes: [], aiOK: false,
        studyDays: { 1: dates[0], 2: dates[1], 3: dates[2] }, datesSuggested: true, moved: {}, extend: {}, links: {}, created: "2026-12-06",
        days: src.days.map((d) => ({ d: d.d, from: Number(d.pages.split("–")[0]), to: Number(d.pages.split("–")[1]), pages: d.pages, unit: "pp.", reason: "Agreed structure (kept as given).", outcome: { 1: "By the end of Day 1, calculate a KNN prediction, measure accuracy as x/n and tell regression from classification.", 2: "By the end of Day 2, cross-validate a model, read precision and recall, and tune one setting without touching the test set.", 3: "By the end of Day 3, build a preprocessing pipeline and compare two models fairly." }[d.d], title: d.title,
          blocks: d.blocks.map((b) => Object.assign({}, b, { essential: true, split: { read: Math.round(b.mins * 0.4), worked: Math.round(b.mins * 0.2), practice: Math.round(b.mins * 0.3), assess: b.mins - Math.round(b.mins * 0.4) - Math.round(b.mins * 0.2) - Math.round(b.mins * 0.3) }, reason: "Agreed block (page range estimated until the PDF is attached)." })) })),
        _updated: 1,
      };
    }
    function seedInto(d) {
      d.mats = d.mats || {};
      d.tutor = d.tutor || {};
      d.course = Object.assign({ name: "Unicorn machine learning training", totalWeeks: 12, manualWeek: 4, manualSetOn: "2026-12-06", week1Start: "", weekStatus: {}, notes: "", _updated: 0 }, d.course || {});
      if (!d.mats["skl-supervised"]) { const s = seedMaterial(d.settings && d.settings.routine); if (s) d.mats[s.id] = s; }
      if (d.research && !d.research.contributions) d.research.contributions = SEED.CONTRIBUTIONS.map((c) => Object.assign({ status: "proposed", attempt: "", evidence: "", note: "" }, c));
      return d;
    }

    // ---------------- lessons ----------------
    // Order of preference: authored (seed) -> generated and cached -> a reader lesson built from the extracted pages.
    function lessonFor(m, b) {
      if (m.seed) {
        const a = SEED.lessons[b.id];
        if (a) return Object.assign({ generated: "authored" }, a);
        return { generated: "authored-outline", outcome: `In about ${b.mins} minutes: ${b.title}.`, explain: [{ t: b.worked, src: "tutor" }], terms: [], python: b.code ? { code: b.code, expected: "", lines: [] } : null,
          guided: { q: b.exercise.q, hints: [], solution: b.exercise.reveal, rubric: null }, recall: [{ q: b.assess, a: "" }], concepts: SEED.conceptOf[b.id] || [], pending: b.exercise.q };
      }
      const cached = ensureLesson(m, b);
      if (cached) return cached;
      return null;
    }
    function readerLesson(m, b, pg) {
      const rl = rangeLabel(m, b);
      return {
        generated: "reader", outcome: `Read ${pg ? pg.unit : "pages"} ${rl} in full (step 1) and explain the main idea in your own words.`,
        explain: [],
        guided: { q: `In 3 sentences, what is the main idea of ${pg ? pg.unit : "pages"} ${rl}?`, hints: ["Look at the headings first.", "What problem do these pages solve?"], solution: "No automatic answer key: compare with the pages, or ask the live tutor to review it.", rubric: null },
        fresh: { q: "Write one question these pages answer, then answer it without looking.", hints: [], solution: "Self-check against the pages.", rubric: null },
        recall: [], concepts: suggestConcepts(m, b, pg).map((x) => x.c), pending: `Summarise ${pg ? pg.unit : "pages"} ${rl} in 3 sentences.`,
      };
    }
    function suggestConcepts(m, b, pg) {
      const text = (b.title + " " + (pg ? pg.pages.filter((p) => p.n >= rangeOf(m, b).from && p.n <= rangeOf(m, b).to).map((p) => p.text.slice(0, 2000)).join(" ") : "")).toLowerCase();
      return Object.entries(CONCEPTS).map(([c, x]) => ({ c, hits: x.kw.filter((k) => text.includes(k)).length })).filter((x) => x.hits > 0).sort((a, z) => z.hits - a.hits).slice(0, 3);
    }
    const PROFILE = "The learner is a beginner in Python, comfortable with Excel, SQL and practical data analysis, and is building an intent classifier for Ẹhugbo (Afikpo), a dialect of Igbo. Use simple, precise English. Define each technical term when it first appears.";
    function pageTextFor(pg, from, to, cap) {
      let s = "";
      pg.pages.filter((p) => p.n >= from && p.n <= to).forEach((p) => { s += `\n[${pg.unit} ${p.n}${p.flags.length ? " (" + p.flags.join(", ") + ")" : ""}]\n${p.text}\n`; });
      return s.length > (cap || 60000) ? s.slice(0, cap || 60000) + "\n[…truncated]" : s;
    }
    function lessonPrompt(m, b, pg) {
      const refs = RS.SOURCES.map((s) => `${s.id}: ${s.t} <${s.url}>`).join("\n");
      return `You are a patient tutor. ${PROFILE}
Write ONE lesson for this block of the learner's course material "${m.title}", using only the pages below.
Teach in this order: outcome and duration; a starting question from everyday life (Afikpo community messages, reporting, teaching) where natural; plain explanation (mark each paragraph src "material" if it restates the pages, or "tutor" if you add a missing step); a small worked example with numbers the learner can check by hand; a short runnable Python cell (Colab-ready) with its expected output (you have NOT run it) and a line-by-line explanation; the link to the Ẹhugbo intent-classifier project; previous research ONLY from the allowed list (else return an empty list — never invent a paper, result or link); a guided exercise with progressive hints; a fresh independent exercise; two recall questions.
Cite pages as "${pg.unit} N" using the numbers in square brackets.
Return JSON only, exactly: {"outcome":str,"mins":int,"hook":{"q":str,"a":str},"explain":[{"t":str,"src":"material"|"tutor","cite":str}],"terms":[[str,str]],"worked":{"inputs":str,"steps":[str],"result":str,"meaning":str,"cite":str},"python":{"code":str,"expected":str,"lines":[[str,str]],"predict":{"q":str,"a":str},"change":{"q":str,"a":str}},"ehugbo":{"where":str,"when":str,"task":str,"evidence":str,"indirect":bool},"research":[{"id":str,"implication":str}],"guided":{"q":str,"hints":[str],"solution":str},"fresh":{"q":str,"hints":[str],"solution":str},"recall":[{"q":str,"a":str}],"pending":str}
Allowed research references:
${refs}

BLOCK: ${b.title} (${pg.unit} ${rangeLabel(m, b)}), about ${b.mins} minutes.
PAGES:${pageTextFor(pg, rangeOf(m, b).from, rangeOf(m, b).to)}`;
    }
    function cleanLesson(x, m, b, pg) {
      const s = (v) => (typeof v === "string" ? v : "");
      const arr = (v) => (Array.isArray(v) ? v : []);
      const allowed = new Set(RS.SOURCES.map((r) => r.id));
      return {
        generated: "ai", at: new Date().toISOString(), basedOnVersion: (m.current || 0) + 1, unit: pg.unit,
        outcome: s(x.outcome) || `Study ${b.title}.`, mins: Number(x.mins) || b.mins, hook: x.hook && s(x.hook.q) ? { q: s(x.hook.q), a: s(x.hook.a) } : null,
        explain: arr(x.explain).map((e) => ({ t: s(e.t), src: e.src === "material" ? "material" : "tutor", cite: s(e.cite) })).filter((e) => e.t),
        terms: arr(x.terms).filter((t) => Array.isArray(t) && t.length === 2).map((t) => [s(t[0]), s(t[1])]),
        worked: x.worked && s(x.worked.result) ? { inputs: s(x.worked.inputs), steps: arr(x.worked.steps).map(s), result: s(x.worked.result), meaning: s(x.worked.meaning), cite: s(x.worked.cite) } : null,
        python: x.python && s(x.python.code) ? { code: s(x.python.code), expected: s(x.python.expected), lines: arr(x.python.lines).filter((l) => Array.isArray(l)).map((l) => [s(l[0]), s(l[1])]), predict: x.python.predict || null, change: x.python.change || null } : null,
        ehugbo: x.ehugbo ? { where: s(x.ehugbo.where), when: s(x.ehugbo.when), task: s(x.ehugbo.task), evidence: s(x.ehugbo.evidence), indirect: !!x.ehugbo.indirect } : null,
        research: arr(x.research).filter((r) => r && allowed.has(r.id)).map((r) => { const src = RS.SOURCES.find((z) => z.id === r.id); return { id: r.id, title: src.t, implication: s(r.implication), status: "reference verified; summary from the tutor, not checked" }; }),
        guided: x.guided && s(x.guided.q) ? { q: s(x.guided.q), hints: arr(x.guided.hints).map(s), solution: s(x.guided.solution), rubric: null } : null,
        fresh: x.fresh && s(x.fresh.q) ? { q: s(x.fresh.q), hints: arr(x.fresh.hints).map(s), solution: s(x.fresh.solution), rubric: null } : null,
        recall: arr(x.recall).map((r) => ({ q: s(r.q), a: s(r.a) })).filter((r) => r.q),
        concepts: suggestConcepts(m, b, pg).map((z) => z.c), pending: s(x.pending) || (x.guided && s(x.guided.q)) || "",
      };
    }
    const AI_ERR = {
      not_granted: "Claude access was declined for this page. Saved lessons, notes and feedback still work; the built-in checker marks authored exercises.",
      sampling_disabled: "Claude isn't available for this account.", rate_limited: "Too many requests just now. Try again in a few minutes.",
      session_expired: "Your Claude session expired. Sign in again, then retry.", prompt_too_large: "These pages are too long to send at once. Split the block into smaller page ranges.",
      refused: "Claude declined this request. Try rephrasing your question.", invalid_json: "The reply wasn't in the expected format. Try again.",
      upstream_error: "Claude didn't respond properly. Your work is saved; try again.", empty_completion: "Claude returned nothing. Try again.",
    };
    const aiErr = (e) => AI_ERR[(e && e.code) || "upstream_error"] || AI_ERR.upstream_error;
    function liveState(m) {
      if (!live.checked) return { ok: false, reason: "Checking whether the live tutor is available…" };
      if (!live.sample) return { ok: false, reason: window.claude ? "Live tutor unavailable: this page isn't allowed to use Claude here." : "Live tutor unavailable: this copy runs outside Claude (local file), so it can't call Claude." };
      if (m && !m.aiOK) return { ok: false, consent: true, reason: "Not yet allowed for this material." };
      return { ok: true };
    }
    async function generateLesson(m, b) {
      const v = verRec(m);
      const pg = v && (await loadPages(v.fileId));
      if (!pg) { showToast("Extracted text isn't available on this device yet."); return; }
      const st = liveState(m);
      if (!st.ok) { showToast(st.reason); return; }
      ui.busy = `gen:${m.id}:${b.id}`; rerender();
      try {
        const x = await live.sample.json(lessonPrompt(m, b, pg), { modelTier: "default" });
        const lesson = cleanLesson(x || {}, m, b, pg);
        await saveLesson(m, b, lesson);
        if (m.stale) { delete m.stale[b.id]; saveM(m.id); }
        ui.toast = "Lesson generated and saved";
      } catch (e) { ui.toast = aiErr(e); }
      ui.busy = null; rerender();
    }

    // ---------------- marking answers ----------------
    const lower = (s) => String(s || "").toLowerCase();
    const has = (txt, list) => list.some((w) => txt.includes(w));
    const LABEL_SYN = { asking_price: ["asking_price", "asking price", "asking-price", "price"], greeting: ["greeting", "greet"], praise: ["praise"] };
    function lettersIn(ans) {
      const s = new Set();
      (ans.match(/\b[A-J]\b/g) || []).forEach((x) => s.add(x.toLowerCase()));
      (ans.match(/\b([a-j])\s*[(:=]/g) || []).forEach((x) => s.add(x[0]));
      (ans.match(/\b([a-j])\s*(,|and)\s*([a-j])\b/g) || []).forEach((x) => (x.match(/\b[a-j]\b/g) || []).forEach((y) => s.add(y)));
      return s;
    }
    function finalLabel(ans, labels) {
      const t = lower(ans);
      const found = labels.filter((l) => has(t, LABEL_SYN[l] || [l]));
      if (found.length <= 1) return found[0] || null;
      const m = t.match(/(predict\w*|answer|so|therefore|=|→|->|is)\s*:?\s*(it\s+is\s+|the\s+label\s+|label\s+|intent\s+)?(asking[_ -]?price|price|greeting|praise)/g);
      if (m) { const lastM = m[m.length - 1]; return labels.find((l) => has(lastM, LABEL_SYN[l] || [l])) || null; }
      return "ambiguous";
    }
    function localMark(r, ans) {
      if (!r) return null;
      const t = lower(ans);
      if (r.type === "knn") {
        const lab = finalLabel(ans, [r.label, r.other]);
        const got = lettersIn(ans);
        const want = new Set(r.neighbours);
        const nbRight = r.neighbours.filter((x) => got.has(x));
        const nbWrong = [...got].filter((x) => !want.has(x) && r.dist[x] != null);
        if (lab === "ambiguous") return { verdict: "ambiguous", clarify: `You mention both labels. Which one is your final prediction: ${r.label} or ${r.other}?` };
        if (!lab && !got.size) return { verdict: "ambiguous", clarify: "I can't find a prediction in your answer. Which label do you predict, and which three examples are nearest?" };
        const right = [];
        if (nbRight.length) right.push(`Neighbours ${nbRight.map((x) => x.toUpperCase()).join(", ")} ${nbRight.length === 3 ? "are" : "are among"} the three nearest.`);
        if (lab === r.label) right.push(`${r.label} is the right prediction.`);
        if (lab === r.label && nbRight.length === 3 && !nbWrong.length) return { verdict: "correct", right, feedback: `Correct: the three nearest are ${r.neighbours.map((x) => `${x.toUpperCase()} (${r.dist[x]})`).join(", ")}, and their votes give ${r.label}.` };
        let mistake = "";
        if (nbWrong.includes(r.fourth)) mistake = `${r.fourth.toUpperCase()} is ${r.dist[r.fourth]} away: it is the fourth nearest, so with k = 3 it does not vote. Recheck your sorted distances.`;
        else if (nbWrong.length) mistake = `${nbWrong.map((x) => x.toUpperCase()).join(", ")} ${nbWrong.length > 1 ? "are" : "is"} not among the three nearest. Recompute |new − length| for each example and sort.`;
        else if (lab === r.other) mistake = nbRight.length === 3 ? "Your three neighbours are right; now count their labels and take the majority." : `${r.other} would need most of the three nearest to be ${r.other}. Work out all distances first, then count the labels of the three smallest.`;
        else if (!lab) mistake = "Your neighbours are on track, but you haven't stated the predicted label.";
        else if (nbRight.length < 3) mistake = "Your label is right, but list all three nearest neighbours with their distances, so the vote can be checked.";
        const verdict = lab === r.label || nbRight.length >= 2 ? "partial" : "incorrect";
        return { verdict, right, mistake, retry: "Fix that one step and check again." };
      }
      if (r.type === "numeric") {
        const nums = (ans.replace(/,/g, "").match(/-?\d+(\.\d+)?/g) || []).map(Number);
        if (!nums.length) return { verdict: "ambiguous", clarify: "What number do you get? Please include it in your answer." };
        if (nums.some((n) => Math.abs(n - r.value) <= (r.tol || 0.01) * Math.max(1, Math.abs(r.value)) || Math.abs(n - r.value) <= 0.1)) return { verdict: "correct", right: [`${r.value} is right.`], feedback: "Correct." };
        const last = nums[nums.length - 1];
        const mistake = Math.abs(last - r.value * 3) < 0.6 || Math.abs(last - r.value * 2) < 0.6 ? `You got ${last}: it looks like you added the errors but didn't divide by how many there are.` : `Your result ${last} isn't right. Recompute each step: ${(r.hintText || "check each error, then average")}.`;
        return { verdict: "incorrect", right: [], mistake, retry: "Redo the calculation step by step and check again." };
      }
      if (r.type === "keywords") {
        for (const w of r.wrong || []) if (new RegExp(w.re, "i").test(ans)) return { verdict: "incorrect", right: [], mistake: w.msg, retry: "Try again with that in mind." };
        const groups = r.all || [];
        const ok = groups.map((g) => has(t, g));
        const n = ok.filter(Boolean).length;
        if (n === groups.length) return { verdict: "correct", right: ["All parts are there."], feedback: "Correct." };
        const names = r.names || groups.map((g, i) => `part ${i + 1}`);
        const missing = names.filter((_, i) => !ok[i]);
        return n ? { verdict: "partial", right: names.filter((_, i) => ok[i]).map((x) => `You have ${x}.`), mistake: `Missing: ${missing.join(" and ")}.`, retry: `Add ${missing.join(" and ")}.` }
          : { verdict: "ambiguous", clarify: `Could you state ${names.join(" and ")} directly?` };
      }
      if (r.type === "target") {
        const translation = /(predict|output|produce|give|return)s?[^.]*(english|meaning|translat)/i.test(ans) || /translat/i.test(ans) && !has(t, r.target.slice(0, 2));
        const intentAsInput = /(receive|input|take|get)s?[^.]*\b(and|with)\s+(the\s+)?(intent|label)/i.test(ans);
        const saysTarget = has(t, r.target) && !translation;
        const saysInput = has(t, r.input);
        if (translation) return { verdict: "incorrect", right: saysInput ? ["You are right that the model receives the Ẹhugbo wording."] : [],
          mistake: `You've described translation as the output: Ẹhugbo wording in, English meaning out. For an intent classifier, use your own row: ${r.row}. The wording is the input and asking_price is the target. The English meaning stays in your notes; a translation system would output “How much is it?”, which is a different task.${intentAsInput ? " Also, the intent can't be an input: it is what the model predicts." : ""}`,
          retry: r.fresh };
        if (intentAsInput) return { verdict: "partial", right: [], mistake: "The intent is what the model predicts, so it can't also be an input. Which column does the model receive?", retry: "Say what the model receives and what it predicts." };
        if (saysTarget && saysInput) return { verdict: "correct", right: ["Input: the wording.", "Target: the intent label (asking_price)."], feedback: "Correct: wording in, intent label out." };
        if (saysTarget) return { verdict: "partial", right: ["The target is the intent label."], mistake: "You haven't said what the model receives.", retry: "Add the input." };
        return { verdict: "ambiguous", clarify: "In one phrase: what does the model output for this row?" };
      }
      return null;
    }
    async function aiMark(m, b, L, ex, ans, prior, localHint) {
      const E = L[ex];
      const ctxText = (L.explain || []).map((e) => e.t).join(" ").slice(0, 4000);
      const prompt = `You are marking a beginner's answer. ${PROFILE}
Lesson outcome: ${L.outcome}
Lesson summary: ${ctxText}
Exercise: ${E.q}
Reference solution (do not reveal it unless the answer is correct): ${E.solution}
${localHint ? "An automatic check suggests: " + JSON.stringify(localHint) + "\n" : ""}Previous attempts on this exercise: ${prior.map((a) => `[${a.verdict}] ${a.answer}`).join(" | ") || "none"}
Learner's answer: """${ans}"""
Accept correct reasoning in different words. If the answer is ambiguous, ask exactly one short clarifying question instead of judging. Name precisely what is right and the single most important mistake, then give a focused retry instruction.
Return JSON only: {"verdict":"correct"|"partial"|"incorrect"|"ambiguous","right":[str],"mistake":str,"clarify":str,"retry":str,"feedback":str}`;
      const x = await live.sample.json(prompt, { modelTier: "default", cache: false });
      const v = ["correct", "partial", "incorrect", "ambiguous"].includes(x && x.verdict) ? x.verdict : "ambiguous";
      return { verdict: v, right: Array.isArray(x.right) ? x.right.map(String) : [], mistake: String(x.mistake || ""), clarify: String(x.clarify || (v === "ambiguous" ? "Could you say a bit more about your final answer?" : "")), retry: String(x.retry || ""), feedback: String(x.feedback || "") };
    }
    // When the checker still can't tell what you meant, say what the question is asking instead of repeating itself.
    function guideFor(r) {
      if (!r) return "Answer the question directly, in one sentence.";
      if (r.type === "target") return "The question asks which column the model outputs for that row. The choices are the Ẹhugbo wording, the English meaning, or the intent label (such as asking_price). Answer with one of those, for example: “It outputs the intent label …”. A new Ẹhugbo phrase doesn't answer this question, but you can save it to your phrases below.";
      if (r.type === "knn") return "Name the three nearest recordings by letter (for example C, D, E), with their distances, and the label they vote for.";
      if (r.type === "numeric") return "Write the single number you get, with your working.";
      if (r.type === "keywords") return `Include ${(r.names || ["each part"]).join(" and ")}.`;
      return "Answer the question directly, in one sentence.";
    }
    // Spot an answer that is really a new Ẹhugbo phrase (e.g. “imeri ega la | meaning: How are you”), so it isn't lost.
    function phraseOf(text, ambiguous, rubric) {
      const t = String(text || "").trim();
      if (!t) return null;
      if (/\|/.test(t) || /meaning\s*[:=]/i.test(t)) {
        const parts = t.split("|").map((x) => x.trim()).filter(Boolean);
        const original = (parts[0] || "").replace(/^\s*\d+[.)]\s*/, "").replace(/^(phrase|ẹhugbo|ehugbo)\s*[:=]\s*/i, "").trim();
        const mm = t.match(/meaning\s*[:=]\s*["“']?([^"”'|]+)["”']?/i);
        const ctxt = parts.slice(1).filter((x) => !/meaning\s*[:=]/i.test(x)).join(" | ");
        return original && original.length < 80 ? { original, meaning: mm ? mm[1].trim() : "", context: ctxt } : null;
      }
      const kw = rubric ? [...(rubric.target || []), ...(rubric.input || []), ...(rubric.all || []).flat(), "label", "intent", "column", "english", "meaning", "predict", "output"] : [];
      if (ambiguous && words(t) <= 6 && !kw.some((k) => t.toLowerCase().includes(k)) && !/\d/.test(t)) return { original: t, meaning: "", context: "" };
      return null;
    }
    const VERDICT_LABEL = { correct: "Correct", partial: "Partly right", incorrect: "Not yet", ambiguous: "Needs a clarification" };
    async function checkAnswer(m, b, ex) {
      const L = lessonFor(m, b) || readerFromCache(m, b);
      if (!L || !L[ex]) return;
      const t = tdoc(m.id, b.id, true);
      let ans = String((t.draft || {})[ex] || "").trim();
      if ((t.clarify || {})[ex] && (t.clarifyAns || {})[ex]) ans += `\n(Clarification: ${t.clarifyAns[ex]})`;
      if (!ans) { showToast("Write your answer first"); return; }
      // A retry after a failed check reuses the same attempt instead of adding a duplicate.
      let A = t.attempts.find((a) => a.ex === ex && a.status === "pending" && a.answer === ans);
      if (!A) { A = { id: newId(), ex, answer: ans, d: today(), at: new Date().toISOString(), hintsUsed: (t.hints || {})[ex] || 0, solutionSeen: !!(t.solution || {})[ex], status: "marking" }; t.attempts.push(A); }
      const E = L[ex];
      const local = localMark(E.rubric, ans);
      const st = liveState(m);
      let res = null;
      if (st.ok && !(ui.forceLocal)) {
        ui.busy = `mark:${m.id}:${b.id}:${ex}`; rerender();
        try { res = await aiMark(m, b, L, ex, ans, t.attempts.filter((a) => a.ex === ex && a.id !== A.id && a.status === "marked"), local); A.by = "claude"; }
        catch (e) {
          if (local) { res = local; A.by = "built-in checker"; A.note = `The live tutor failed (${aiErr(e)}), so the built-in checker marked this.`; }
          else { A.status = "pending"; A.note = aiErr(e) + " Your answer is saved; press Check again to retry."; ui.busy = null; saveT(m.id, b.id); rerender(); return; }
        }
        ui.busy = null;
      } else if (local) { res = local; A.by = "built-in checker"; }
      else { A.status = "pending"; A.note = `Saved. There's no automatic answer key for this exercise, and ${lower(st.reason).replace(/\.$/, "")}. Compare with the solution when you're ready, or check later with the live tutor.`; saveT(m.id, b.id); rerender(); return; }
      const prevMarked = t.attempts.filter((a) => a.ex === ex && a.id !== A.id && a.status === "marked").slice(-1)[0];
      if (res.verdict === "ambiguous" && prevMarked && prevMarked.verdict === "ambiguous") res = Object.assign({}, res, { clarify: guideFor(E.rubric), escalated: true });
      res.same = !!prevMarked && prevMarked.verdict === res.verdict && String(prevMarked.mistake || prevMarked.clarify || "") === String(res.mistake || res.clarify || "");
      res.n = t.attempts.filter((a) => a.ex === ex).indexOf(A) + 1;
      const clar = ((t.clarifyAns || {})[ex] || "").trim();
      res.phrase = phraseOf(clar && res.verdict === "ambiguous" ? clar : String((t.draft || {})[ex] || ""), res.verdict === "ambiguous", E.rubric) || (clar ? phraseOf(clar, true, E.rubric) : null);
      Object.assign(A, res, { status: "marked" });
      ui.flash = A.id;
      setTimeout(() => { if (ui.flash === A.id) ui.flash = null; }, 6000);
      A.independent = ex === "fresh" && res.verdict === "correct" && !A.hintsUsed && !A.solutionSeen && !(t.chatHints || {})[ex];
      if (res.verdict === "ambiguous") { t.clarify = Object.assign({}, t.clarify, { [ex]: res.clarify }); }
      else { if (t.clarify) delete t.clarify[ex]; if (t.clarifyAns) delete t.clarifyAns[ex]; }
      if (res.mistake && res.verdict !== "correct") t.misconceptions = [...(t.misconceptions || []), { d: today(), text: res.mistake.slice(0, 300) }].slice(-10);
      t.last = today();
      markActivity(); ctx.saveProgress(); saveT(m.id, b.id); rerender();
      showToast(`Checked (attempt ${A.n}): ${VERDICT_LABEL[A.verdict] || "saved"}${A.same ? ", same as last time" : ""}`);
      const el = document.querySelector(`#ex-${ex} .attempt`); if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    function readerFromCache(m, b) { const v = verRec(m); const pg = v && pagesCache[v.fileId]; return pg ? readerLesson(m, b, pg) : null; }
    function exerciseDone(t, ex) { return !!t && (t.attempts.some((a) => a.ex === ex && a.verdict === "correct") || !!(t.solution || {})[ex]); }
    function pendingOf(m, b) {
      const L = lessonFor(m, b) || readerFromCache(m, b);
      if (!L) return null;
      const t = tdoc(m.id, b.id);
      if (L.guided && !exerciseDone(t, "guided")) return { ex: "guided", label: L.pending || L.guided.q };
      if (L.fresh && !exerciseDone(t, "fresh")) return { ex: "fresh", label: L.fresh.q };
      return null;
    }

    // ---------------- mastery: evidence of your own learning ----------------
    const MASTERY = [["none", "No evidence yet"], ["introduced", "Introduced"], ["helped", "Practised with help"], ["independent", "Demonstrated independently"], ["review", "Due for review"]];
    function conceptsOfBlock(m, b) {
      const L = m.seed ? lessonFor(m, b) : (lessonCache[lkey(m, b)] || null);
      const base = (L && L.concepts) || (m.seed ? SEED.conceptOf[b.id] || [] : []);
      const approved = Object.keys(((m.links || {})[b.id]) || {}).filter((c) => m.links[b.id][c] === "approved");
      return [...new Set([...base.filter((c) => !(((m.links || {})[b.id] || {})[c] === "rejected")), ...approved])];
    }
    function mastery() {
      const out = {};
      Object.keys(CONCEPTS).forEach((c) => { out[c] = { c, state: "none", evidence: [] }; });
      const rank = { none: 0, introduced: 1, helped: 2, independent: 3 };
      const bump = (c, st, ev) => { if (!out[c]) return; if (rank[st] > rank[out[c].state]) out[c].state = st; if (ev) out[c].evidence.push(ev); };
      mats(true).filter((m) => m.kind === "teaching").forEach((m) => blocksOf(m).forEach((b) => {
        const cs = conceptsOfBlock(m, b);
        const prior = (P().materials || {})[`${m.id}:${b.id}`];
        const t = tdoc(m.id, b.id);
        cs.forEach((c) => {
          if (prior && prior.source === "prior") bump(c, "helped", { kind: "prior", d: prior.recordedOn, text: (prior.feedback || []).map((f) => f.text).join(" "), mid: m.id, bid: b.id });
          if (t) bump(c, "introduced", null);
          (t ? t.attempts : []).filter((a) => a.status === "marked").forEach((a) => {
            const st = a.independent ? "independent" : (a.verdict === "correct" || a.verdict === "partial") ? "helped" : "introduced";
            bump(c, st, { kind: "attempt", d: a.d, id: a.id, ex: a.ex, verdict: a.verdict, independent: !!a.independent, answer: a.answer, feedback: a.feedback || a.mistake || "", mid: m.id, bid: b.id, by: a.by });
          });
          (t && t.solution ? Object.keys(t.solution) : []).forEach((ex) => bump(c, "helped", { kind: "solution", d: t.solution[ex], ex, mid: m.id, bid: b.id }));
        });
      }));
      Object.values(out).forEach((o) => {
        if (o.state === "independent") { const lastInd = o.evidence.filter((e) => e.independent).map((e) => e.d).sort().pop(); if (lastInd && daysBetween(lastInd, today()) > 14) o.state = "review"; }
      });
      return out;
    }

    // ---------------- tutor conversation ----------------
    const QUICK = [["simpler", "Explain more simply"], ["example", "Show another example"], ["line", "Explain this line"], ["hint", "Give me a hint"], ["check", "Check my reasoning"], ["ehugbo", "Apply this to Ẹhugbo"]];
    function offlineAnswer(action, L, t, ex, text) {
      if (!L) return null;
      if (action === "simpler") { const tut = (L.explain || []).filter((e) => e.src === "tutor").map((e) => e.t); const terms = (L.terms || []).map((x) => `${x[0]}: ${x[1]}`); return [...tut, ...terms].join("\n") || null; }
      if (action === "example") return L.worked ? `${L.worked.inputs}\n${(L.worked.steps || []).join("\n")}\n${L.worked.result}` : null;
      if (action === "line") { const lines = (L.python && L.python.lines) || []; const hit = text ? lines.find((l) => text.includes(l[0]) || l[0].includes(text.trim())) : null; return hit ? `${hit[0]}\n→ ${hit[1]}` : lines.length ? lines.map((l) => `${l[0]}\n→ ${l[1]}`).join("\n\n") : null; }
      if (action === "hint") { const E = L[ex]; if (!E || !E.hints || !E.hints.length) return null; const i = Math.min((t.hints || {})[ex] || 0, E.hints.length - 1); return `Hint ${i + 1} of ${E.hints.length}: ${E.hints[i]}`; }
      if (action === "check") { const E = L[ex]; const r = E && localMark(E.rubric, String((t.draft || {})[ex] || "")); if (!r) return null; return `Quick check (not recorded as an attempt): ${r.verdict}. ${(r.right || []).join(" ")} ${r.mistake || r.clarify || ""}`.trim(); }
      if (action === "ehugbo") return L.ehugbo ? `Where: ${L.ehugbo.where}\nNow or later: ${L.ehugbo.when}\nSmall task: ${L.ehugbo.task}\nEvidence: ${L.ehugbo.evidence}${L.ehugbo.indirect ? "\n(This connection is indirect.)" : ""}` : null;
      return null;
    }
    async function ask(m, b, action, text) {
      const t = tdoc(m.id, b.id, true);
      const L = lessonFor(m, b) || readerFromCache(m, b);
      const pend = pendingOf(m, b);
      const ex = pend ? pend.ex : "guided";
      const label = (QUICK.find((q) => q[0] === action) || [0, ""])[1];
      const q = action === "free" ? text : label + (text ? `: ${text}` : "");
      if (!q || !q.trim()) return;
      t.turns.push({ role: "user", text: q, action, ex, d: today(), at: new Date().toISOString() });
      // A hint from the chat counts as help on the pending exercise; nothing in the chat completes it.
      if (action === "hint") { t.hints = Object.assign({}, t.hints, { [ex]: ((t.hints || {})[ex] || 0) + 1 }); t.chatHints = Object.assign({}, t.chatHints, { [ex]: true }); }
      const off = offlineAnswer(action, L, t, ex, text);
      const st = liveState(m);
      let reply = null;
      if (st.ok && action !== "check") {
        ui.busy = `ask:${m.id}:${b.id}`; rerender();
        try { reply = { text: await liveReply(m, b, L, t, q, ex), by: "claude" }; }
        catch (e) { reply = off ? { text: off, by: "lesson", note: `Live tutor failed: ${aiErr(e)}` } : { text: `${aiErr(e)} Your question is saved; press “Send saved questions” to retry.`, pending: true }; }
        ui.busy = null;
      } else if (off) reply = { text: off, by: "lesson" };
      else reply = { text: `Saved. ${st.reason} I'll answer this when the live tutor is available: press “Send saved questions” then.`, pending: true };
      t.turns.push(Object.assign({ role: "tutor", d: today(), at: new Date().toISOString(), forTurn: t.turns.length - 1 }, reply));
      if (t.turns.length > 60) t.turns = t.turns.slice(-60);
      t.last = today();
      saveT(m.id, b.id); rerender();
      const box = document.getElementById("tutor-log"); if (box) box.scrollIntoView({ block: "end" });
    }
    async function liveReply(m, b, L, t, q, ex) {
      const v = verRec(m);
      const pg = v ? await loadPages(v.fileId) : null;
      const pages = pg ? pageTextFor(pg, rangeOf(m, b).from, rangeOf(m, b).to, 24000) : "";
      const E = L && L[ex];
      const turns = t.turns.filter((x) => !x.pending).slice(-7, -1).map((x) => ({ role: x.role === "user" ? "user" : "assistant", content: x.text }));
      const rules = `You are a patient tutor inside a study app. ${PROFILE}
Lesson: ${m.title}, block "${b.title}". Outcome: ${L ? L.outcome : ""}
${L ? "Lesson notes: " + (L.explain || []).map((e) => e.t).join(" ").slice(0, 3000) : ""}
${E ? `Current exercise (${ex}): ${E.q}\nLearner's current draft: ${(t.draft || {})[ex] || "(empty)"}\nDo NOT give the full solution unless the learner explicitly asks for it.` : ""}
${pages ? "Source pages (cite as given in brackets):" + pages : ""}
Answer the learner's message in at most 150 words. Mark anything not in the source as your own addition. Never invent papers, results or links.`;
      const input = [{ role: "user", content: rules }, { role: "assistant", content: "Understood." }, ...turns, { role: "user", content: q }];
      while (input.length > 2 && input[2] && input[2].role !== "user") input.splice(2, 1);
      const { text } = await live.sample(input, { cache: false, modelTier: "default" });
      return text;
    }
    async function sendSaved(m, b) {
      const t = tdoc(m.id, b.id);
      if (!t) return;
      const st = liveState(m);
      if (!st.ok) { showToast(st.reason); return; }
      const L = lessonFor(m, b) || readerFromCache(m, b);
      for (const turn of t.turns.filter((x) => x.role === "tutor" && x.pending)) {
        const q = t.turns[turn.forTurn] ? t.turns[turn.forTurn].text : "";
        try { turn.text = await liveReply(m, b, L, t, q, "guided"); turn.by = "claude"; delete turn.pending; } catch (e) { turn.note = aiErr(e); break; }
      }
      saveT(m.id, b.id); rerender();
    }

    // ---------------- overlap with the 52-week roadmap ----------------
    const REL = { shared: "Same outcome and level: one shared session counts for both programmes.", intro: "Same topic, deeper in the 52-week plan: this lesson is the introduction; the deeper task stays in its week.", prereq: "New prerequisite: a short preparation activity comes before the class material.", separate: "Separate topic: scheduled on its own.", uncertain: "Possible match from keywords only: approve or reject." };
    function linksFor(m, b) {
      const state = (m.links || {})[b.id] || {};
      const vpg = verRec(m) && pagesCache[verRec(m).fileId];
      const authored = m.seed ? (lessonFor(m, b) || {}).concepts || [] : (lessonCache[lkey(m, b)] || {}).concepts || [];
      const suggested = m.seed ? [] : suggestConcepts(m, b, vpg).map((x) => x.c);
      const cs = [...new Set([...authored, ...suggested, ...Object.keys(state).filter((c) => state[c] === "approved")])];
      return cs.map((c) => {
        const st = state[c] || (m.seed && authored.includes(c) ? "approved" : "suggested");
        return { c, t: (CONCEPTS[c] || { t: c }).t, status: st, roadmap: ((CONCEPTS[c] || {}).roadmap || []).map((r) => Object.assign({ n: Number(r.w.slice(1)), title: weekOf(Number(r.w.slice(1))).title }, r)) };
      }).filter((x) => x.status !== "rejected");
    }
    function roadmapWeeksFor(m, b) {
      const wk = [];
      linksFor(m, b).filter((l) => l.status === "approved").forEach((l) => l.roadmap.forEach((r) => { if (r.rel === "shared") wk.push(r.w); }));
      return [...new Set(wk)];
    }
    function prepFor(m, b) {
      const out = [];
      const ms = mastery();
      linksFor(m, b).filter((l) => l.status === "approved").forEach((l) => l.roadmap.filter((r) => r.rel === "prereq").forEach((r) => {
        if (Math.max(weekNow(), 0) < r.n && !["independent", "review"].includes((ms[l.c] || {}).state)) out.push({ c: l.c, prep: r.prep, w: r.w });
      }));
      return out;
    }
    // Course evidence shown inside a roadmap week (never ticks roadmap items automatically).
    function courseEvidenceForWeek(wid) {
      const out = [];
      const ms = mastery();
      Object.entries(CONCEPTS).forEach(([c, x]) => x.roadmap.filter((r) => r.w === wid).forEach((r) => {
        const st = ms[c];
        if (st && st.state !== "none") out.push(`${x.t}: ${MASTERY.find((z) => z[0] === st.state)[1].toLowerCase()} in the Unicorn course (${r.rel === "shared" ? "same outcome" : r.rel === "intro" ? "introduction; this week goes deeper" : "prerequisite"})`);
      }));
      return out;
    }

    // ---------------- adding, replacing and repairing materials ----------------
    async function blobOf(fileId) { const v = await IDB.get("blobs", fileId); return v && v.blob ? v : null; }
    const presence = {};
    function checkPresence(fileId) { if (fileId in presence) return presence[fileId]; presence[fileId] = null; IDB.get("blobs", fileId).then((v) => { presence[fileId] = !!v; rerender(); }); return null; }
    function findDuplicate(sha) {
      for (const m of mats(true)) for (const [i, v] of (m.versions || []).entries()) if (v.sha === sha) return { m, v: i };
      return null;
    }
    async function addMaterial(form) {
      const fd = (k) => (form.elements[k] ? String(form.elements[k].value || "").trim() : "");
      const file = form.elements.file && form.elements.file.files && form.elements.file.files[0];
      const pasted = fd("pasted");
      const target = form.dataset.target || "";
      if (!file && !pasted) { showToast("Choose a file or paste your notes"); return; }
      ui.busy = "upload"; rerender();
      try {
        const name = file ? file.name : `${fd("title") || "Pasted notes"}.md`;
        const buf = file ? await file.arrayBuffer() : new TextEncoder().encode(pasted).buffer;
        const blob = file || new Blob([pasted], { type: "text/markdown" });
        const sha = await sha256(buf);
        const dup = findDuplicate(sha);
        if (dup) { ui.busy = null; ui.drawer = null; ui.material = dup.m.id; ui.lesson = null; ui.sub.mtab = "read"; ui.toast = `This exact file is already attached to “${dup.m.title}” (version ${dup.v + 1}). Nothing was duplicated.`; setTab("training"); return; }
        const fileId = "f" + newId();
        await IDB.put("blobs", fileId, { blob, name, type: blob.type || "", size: blob.size, sha, at: new Date().toISOString() });
        presence[fileId] = true;
        let assetId = "";
        if (form.elements.cloudOriginal && form.elements.cloudOriginal.checked) {
          const assets = await getAssets();
          if (assets) { try { const r = await assets.upload(blob); assetId = r.id; } catch (e) { ui.toast = `The original stays on this device only (${e && e.code === "quota_or_state" ? "file storage is full" : "upload to the artifact store failed"}).`; } }
        }
        let pg;
        try { pg = await extract({ name, type: blob.type }, buf); } catch (e) { pg = { unit: "PDF page", unreadable: true, error: String(e && e.message || e), pages: [] }; }
        const ver = { fileId, name, type: blob.type || extOf(name), size: blob.size, sha, at: new Date().toISOString(), assetId, unit: pg.unit, pageCount: pg.pages.length, printedOffset: pg.printedOffset, flagged: pg.pages.filter((p) => p.flags.length).map((p) => p.n), unreadable: !!pg.unreadable, supporting: !!pg.supporting, preview: pg.preview || "" };
        if (pg.pages.length) { const r = await savePages(fileId, pg); ver.textCloud = r.cloud; }
        let m;
        if (target && M()[target]) {
          m = M()[target];
          const prev = verRec(m);
          const prevPg = prev ? await loadPages(prev.fileId) : null;
          m.versions = [...(m.versions || []), ver];
          m.current = m.versions.length - 1;
          if (prevPg) {
            const changed = [];
            const n = Math.max(prevPg.pages.length, pg.pages.length);
            for (let i = 1; i <= n; i++) { const a = prevPg.pages.find((p) => p.n === i), z = pg.pages.find((p) => p.n === i); if (!a || !z || a.hash !== z.hash) changed.push(i); }
            ver.changedPages = changed;
            m.stale = {};
            for (const b of blocksOf(m)) {
              const rg = rangeOf(m, b);
              if (changed.some((p) => p >= rg.from && p <= rg.to)) m.stale[b.id] = true;
              else { const old = await IDB.get("lessons", `${m.id}|${m.current - 1}|${b.id}`); if (old) { lessonCache[`${m.id}|${m.current}|${b.id}`] = old; await IDB.put("lessons", `${m.id}|${m.current}|${b.id}`, old); } }
            }
            for (const b of blocksOf(m)) { const old = await IDB.get("lessons", `${m.id}|${m.current - 1}|${b.id}`); if (old) lessonCache[`${m.id}|${m.current - 1}|${b.id}`] = old; }
          } else if (m.seed) {
            ver.note = pg.pages.length && m.totalPages && pg.pages.length !== m.totalPages ? `This PDF has ${pg.pages.length} pages; the agreed plan expects ${m.totalPages}. Check the day ranges.` : "Attached to the agreed 3-day plan.";
          }
          if (!m.seed && !prevPg && pg.pages.length && !ver.supporting) m.days = buildPlan(pg, m.title) || m.days;
          ui.toast = m.seed && m.versions.length === 1 ? "Source PDF attached. Lessons can now cite its pages." : `Version ${m.versions.length} saved. Earlier versions, notes and attempts are kept.`;
        } else {
          const kind = fd("kind") || "teaching";
          const isSupport = kind !== "teaching" || ver.supporting;
          const first = fd("firstDay");
          m = {
            id: "m" + newId(), kind: isSupport && kind === "teaching" ? "supporting" : kind, parent: fd("parent") || "", title: fd("title") || name.replace(/\.[^.]+$/, ""), course: fd("course") || "unicorn",
            courseWeek: fd("courseWeek") && fd("courseWeek") !== "unknown" ? Number(fd("courseWeek")) : null, instructorDue: fd("due"), versions: [ver], current: 0, notes: [], aiOK: false,
            studyDays: {}, moved: {}, extend: {}, links: {}, created: today(), days: [],
          };
          if (m.kind === "teaching" && pg.pages.length) {
            m.days = buildPlan(pg, m.title) || [];
            if (first) { const ds = nextStudyDates(first, m.days.length || 3); m.days.forEach((d, i) => { m.studyDays[d.d] = ds[i]; }); }
          }
          M()[m.id] = m;
          ui.toast = m.kind === "teaching" ? "Material added. Check what was read before you start." : "Attached as a supporting file.";
        }
        saveM(m.id);
        ui.busy = null; ui.drawer = null; ui.material = m.id; ui.lesson = null; ui.sub.mtab = "read";
        setTab("training");
      } catch (e) {
        ui.busy = null; console.warn(e && e.stack); showToast("Couldn't read that file: " + (e && e.message ? e.message : "unknown error")); rerender();
      }
    }
    async function setPageText(m, n, text, source) {
      const v = verRec(m);
      const pg = await loadPages(v.fileId);
      const p = pg.pages.find((x) => x.n === n);
      if (!p) return;
      p.original = p.original || { text: p.text, flags: p.flags };
      p.text = text; p.words = (text.match(/\S+/g) || []).length; p.chars = text.length; p.flags = []; p.override = source; p.hash = hashText(text);
      await savePages(v.fileId, pg);
      v.flagged = pg.pages.filter((x) => x.flags.length).map((x) => x.n);
      saveM(m.id); rerender();
    }
    async function renderPageImage(m, n) {
      const v = verRec(m);
      const rec = await blobOf(v.fileId);
      let buf = rec ? await rec.blob.arrayBuffer() : null;
      if (!buf && v.assetId) { try { buf = await (await fetch("/_blob/" + v.assetId)).arrayBuffer(); } catch (e) { buf = null; } }
      if (!buf) throw new Error("The original isn't available here; reattach it first.");
      const lib = await loadPdfJs();
      const doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1.6 });
      const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      return new Promise((res) => c.toBlob(res, "image/png"));
    }
    async function ocrPage(m, n, imageBlob) {
      const st = liveState(m);
      if (!st.ok || !live.images) { showToast(live.images ? st.reason : "Reading page images needs the live tutor with image access, which isn't available here. Paste the text instead."); return; }
      ui.busy = `ocr:${m.id}:${n}`; rerender();
      try {
        const img = imageBlob || await renderPageImage(m, n);
        const { text } = await live.sample(`Transcribe all text on this page image exactly, keeping code indentation and table rows (use " | " between table cells) and writing equations in plain text. Return only the transcription.`, { images: [img], cache: false });
        await setPageText(m, n, text.trim(), "read by Claude from the page image (check it)");
        ui.toast = `Page ${n} read. Check the text below.`;
      } catch (e) { ui.toast = e && e.code ? aiErr(e) : String(e.message || e); }
      ui.busy = null; rerender();
    }
    async function openOriginal(m, page) {
      const v = verRec(m);
      if (!v) return;
      const hash = page ? `#page=${page}` : "";
      const rec = await blobOf(v.fileId);
      if (rec) { const url = URL.createObjectURL(rec.blob); window.open(url + (/pdf/.test(rec.type) ? hash : ""), "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(url), 60000); return; }
      if (v.assetId) { window.open("/_blob/" + v.assetId + hash, "_blank", "noopener"); return; }
      showToast("The original isn't on this device. Use “Reattach original”.");
    }

    // ---------------- sessions: one record per actual study session ----------------
    function saveSession(rec) {
      const list = P().sessions;
      const i = rec.visit ? list.findIndex((s) => s.visit === rec.visit) : -1;
      if (i >= 0) list[i] = Object.assign({}, list[i], rec); else list.push(Object.assign({ id: newId() }, rec));
      markActivity(); ctx.saveProgress();
    }
    const programmesOf = (s) => (s.links && s.links.programmes) || ["personal"];
    function sessionTotals() {
      let all = 0, unicorn = 0, personal = 0, both = 0;
      P().sessions.forEach((s) => { const p = programmesOf(s); const n = Number(s.mins || 0); all += n; if (p.includes("unicorn")) unicorn += n; if (p.includes("personal")) personal += n; if (p.includes("unicorn") && p.includes("personal")) both += n; });
      return { all, unicorn, personal, both };
    }

    // ---------------- course clock (separate from the personal 52-week clock) ----------------
    function courseWeek() {
      const c = CO();
      if (c.week1Start) {
        const d = daysBetween(c.week1Start, today());
        if (d < 0) return { n: 0, auto: true };
        return { n: Math.min(Math.floor(d / 7) + 1, c.totalWeeks + 1), auto: true };
      }
      return { n: Number(c.manualWeek) || 1, auto: false };
    }
    const courseEnded = () => courseWeek().n > CO().totalWeeks;
    function progStrip() {
      const n = weekNow();
      const cw = courseWeek();
      const cls = ctx.nextClass();
      return `<div class="progstrip" role="list">
        <span class="prog personal" role="listitem"><b>Personal programme</b> ${n === 0 ? "starts Mon 7 Dec" : n > 52 ? "period ended" : `Week ${n} of 52`}</span>
        <button type="button" class="prog unicorn" role="listitem" data-act="course-weeks"><b>Unicorn training</b> ${cw.n === 0 ? "not started" : cw.n > CO().totalWeeks ? "ended" : `${cw.auto ? "" : "currently "}Week ${cw.n} of ${CO().totalWeeks}`} <span class="muted small">${cw.auto ? "from course dates" : "edit dates"}</span></button>
        <span class="prog miva" role="listitem"><b>Miva</b> ${cls ? esc(cls) : "no class today"}</span></div>`;
    }
    function resumeInfo() {
      const r = P().resume;
      const m = r && M()[r.material];
      if (!m || m.deleted) { const t = teaching()[0]; if (!t) return null; const b = blocksOf(t).find((x) => !blockIsDone(t, x)); return b ? { m: t, b, pend: pendingOf(t, b) } : null; }
      let b = blockOf(m, r.block);
      if (!b || (blockIsDone(m, b) && !pendingOf(m, b))) b = blocksOf(m).find((x) => !blockIsDone(m, x)) || b;
      return b ? { m, b, pend: pendingOf(m, b) } : null;
    }
    const BUDGETS = [15, 30, 45, 60, 90];
    function resumeCard() {
      const ri = resumeInfo();
      const n = weekNow();
      const budget = Number(S().sessionBudget) || 45;
      const t = ri ? tdoc(ri.m.id, ri.b.id) : null;
      const last = P().sessions[P().sessions.length - 1];
      const away = t && t.last ? daysBetween(t.last, today()) : null;
      const lastAttempt = t && t.attempts.slice(-1)[0];
      const recap = away != null && away >= 3 ? `<p class="recap small"><b>Recap (${away} days ago):</b> ${lastAttempt ? `your last answer was marked <i>${esc(lastAttempt.verdict || "pending")}</i>${lastAttempt.mistake ? ": " + esc(lastAttempt.mistake.slice(0, 140)) : ""}.` : "you opened this lesson."} The exact pending task is below.</p>` : "";
      const L = ri ? (lessonFor(ri.m, ri.b) || readerFromCache(ri.m, ri.b)) : null;
      const fits = ri ? (budget >= ri.b.mins ? `Fits: the whole block (about ${ri.b.mins} min).` : `With ${budget} min: do the question, explanation and the guided exercise, then save your place. The rest of the block (about ${ri.b.mins} min in all) waits.`) : "";
      return `<section class="session" aria-label="Study session">
        <div class="ss-top"><span class="ss-brand">${ctx.art("book")}<span><b>Study session</b><small>${n === 0 ? "Preparation · Week 1 starts Mon 7 Dec" : n > 52 ? "After the programme period" : `Personal Week ${n} of 52`}</small></span></span></div>
        ${ri ? `<dl class="ss-grid">
          <div><dt>Resume learning</dt><dd><b>${esc(ri.m.title)}</b>, ${blockLabel(ri.m, ri.b)}: ${esc(ri.b.title)}</dd></div>
          <div><dt>Pending exercise</dt><dd>${ri.pend ? esc(ri.pend.label) : "None: finish the recall check and save."}</dd></div>
          <div><dt>Where you stopped</dt><dd>${last ? `${esc(fmt(last.date, { weekday: "short", day: "numeric", month: "short" }))}: ${esc(last.did || "session recorded")}${last.next ? `<br><b>Note to self:</b> ${esc(last.next)}` : ""}` : P().priorNote ? esc(P().priorNote) : "Nothing recorded yet."}</dd></div>
          <div><dt>Done when</dt><dd>${L && L.guided ? "Your answer is checked and any mistake corrected; then save or go on to the next block." : "The block is ticked."}</dd></div></dl>${recap}` : `<p class="muted">No material yet. Add the next file you receive.</p>`}
        <div class="time-choice"><span class="small"><b>How much time do you have?</b></span><div class="seg sm" role="group" aria-label="Time available">${BUDGETS.map((x) => `<button type="button" class="${budget === x ? "on" : ""}" data-act="budget" data-v="${x}" aria-pressed="${budget === x}">${x} min</button>`).join("")}</div><p class="small muted">${fits}</p></div>
        <div class="actions">${ri ? `<button type="button" class="btn primary big" data-act="resume">${icon("play")} Resume learning</button>` : ""}
          <button type="button" class="btn" data-act="add-material-open">${icon("add")} Add training material</button></div>
      </section>`;
    }
    const blockLabel = (m, b) => `Day ${b.day}, Block ${blocksOf(m).filter((x) => x.day === b.day).findIndex((x) => x.id === b.id) + 1}`;

    // ---------------- Training tab ----------------
    function vTraining() {
      if (ui.lesson && M()[ui.lesson.mid]) { const m = M()[ui.lesson.mid]; const b = blockOf(m, ui.lesson.bid); if (b) return lessonPage(m, b); }
      if (ui.material && M()[ui.material] && !M()[ui.material].deleted) return materialPage(M()[ui.material]);
      const cw = courseWeek();
      const tab = sub("training", "now");
      const tabs = [["now", "Today's lesson"], ["weeks", "Course weeks", `${Math.min(cw.n, CO().totalWeeks)}/${CO().totalWeeks}`], ["materials", "Materials", mats().length], ["mastery", "Mastery"], ["overlap", "Overlap"]];
      const head = pageHead("Unicorn machine learning training · instructor-led · 12 weeks", "Training", "The course week says where the instructor is. Mastery says what you can do on your own. They are tracked separately.", segtabs("training", tabs, tab));
      if (tab === "weeks") return head + weeksPane();
      if (tab === "materials") return head + materialsPane();
      if (tab === "mastery") return head + masteryPane();
      if (tab === "overlap") return head + overlapPane();
      const week = cw.n;
      const thisWeek = mats().filter((m) => m.course === "unicorn" && m.courseWeek === week);
      const unknown = mats().filter((m) => m.course === "unicorn" && m.courseWeek == null);
      const ended = courseEnded();
      const carry = ended ? Object.values(mastery()).filter((x) => !["independent"].includes(x.state) && x.state !== "none") : [];
      return head + progStrip() + resumeCard()
        + (ended ? `<section class="panel"><h3>The Unicorn course has ended</h3><p class="small">Every material, lesson, attempt and piece of feedback stays searchable under Materials and Mastery. Still to practise, carried into your personal programme:</p><ul class="plist">${carry.map((x) => `<li><span><b>${esc(CONCEPTS[x.c].t)}</b> <span class="muted small">${esc(MASTERY.find((z) => z[0] === x.state)[1])} · continues in ${CONCEPTS[x.c].roadmap.filter((r) => Number(r.w.slice(1)) >= weekNow()).map((r) => "Week " + Number(r.w.slice(1))).join(", ") || "review sessions"}</span></span></li>`).join("") || `<li class="muted">Nothing outstanding.</li>`}</ul></section>` : "")
        + `<section class="panel"><h3>Course Week ${Math.min(week, CO().totalWeeks)} materials</h3>${thisWeek.length ? `<ul class="plist">${thisWeek.map(matRow).join("")}</ul>` : `<p class="muted small">Nothing attached to Week ${week} yet.</p>`}
          ${unknown.length ? `<p class="eyebrow">Course week not yet assigned</p><ul class="plist">${unknown.map(matRow).join("")}</ul>` : ""}
          <div class="actions"><button type="button" class="btn sm" data-act="add-material-open" data-week="${week}">${icon("add")} Add material to Week ${week}</button></div></section>`;
    }
    function statusLines(m) {
      const v = verRec(m);
      const here = v ? checkPresence(v.fileId) : false;
      const original = !v ? (m.seed ? "Not attached: attach the source PDF for page-based teaching" : "None") : v.assetId ? "Saved in this artifact's file store (opens on your other devices)" : here === null ? "Checking this device…" : here ? "On this device only (browser storage)" : "Not on this device: reattach the original";
      const text = !v ? (m.seed ? "Outline only (no source text)" : "None") : v.unreadable ? "Couldn't be read" : v.supporting ? "Preview saved" : `Saved and readable: ${v.pageCount} ${v.unit === "PDF page" ? "PDF pages" : v.unit + "s"}${v.flagged && v.flagged.length ? `, ${v.flagged.length} need attention` : ""}${v.textCloud ? " (synced)" : " (this device)"}`;
      const bl = blocksOf(m);
      const lessons = m.seed ? "Authored lessons for Day 1; outlines for Days 2–3" : `${bl.filter((b) => lessonCache[lkey(m, b)]).length} of ${bl.length} blocks generated and cached`;
      const st = liveState(m);
      return [["Original file", original], ["Extracted text", text], ["Lessons", lessons], ["Live tutor", st.ok ? "Available for new questions and marking" : st.reason]];
    }
    function matRow(m) {
      const days = (m.days || []).map((d) => (m.studyDays || {})[d.d]).filter(Boolean);
      return `<li><span><button type="button" class="linkish strong" data-act="open-material" data-m="${esc(m.id)}">${esc(m.title)}</button> <span class="pill ${m.course}">${esc(PROG[m.course] || m.course)}${m.course === "unicorn" ? " · " + (m.courseWeek ? "Week " + m.courseWeek : "week unknown") : ""}</span>${m.kind !== "teaching" ? ` <span class="pill">${esc(m.kind)}</span>` : ""}
        <br><span class="muted small">${m.kind === "teaching" ? (days.length ? "Study days: " + days.map((d) => fmt(d, { weekday: "short", day: "numeric", month: "short" })).join(", ") : "Not scheduled yet") : "Supporting file"}${m.instructorDue ? ` · instructor deadline ${fmt(m.instructorDue)}` : ""}${m.seed && !verRec(m) ? " · <b>Attach source PDF</b>" : ""}</span></span></li>`;
    }
    function weeksPane() {
      const c = CO();
      const cw = courseWeek();
      const STAT = [["", "Not recorded"], ["attended", "Attended"], ["partly", "Partly done"], ["completed", "Completed"], ["missed", "Missed"]];
      return `<section class="panel"><h3>Course clock</h3>
        <p class="small">${cw.auto ? `Advancing automatically from the instructor's Week 1 date (${esc(fmt(c.week1Start, { day: "numeric", month: "short", year: "numeric" }))}).` : `Set by you: currently Week ${c.manualWeek} (since ${esc(fmt(c.manualSetOn, { day: "numeric", month: "short" }))}). It won't advance by itself until you enter the instructor's dates.`}</p>
        <div class="fields"><label class="field"><span>Current week (manual)</span><select data-course="manualWeek">${Array.from({ length: c.totalWeeks }, (_, i) => `<option value="${i + 1}"${Number(c.manualWeek) === i + 1 ? " selected" : ""}>Week ${i + 1}</option>`).join("")}</select></label>
          <label class="field"><span>Instructor's Week 1 start date (optional)</span><input type="date" data-course="week1Start" value="${esc(c.week1Start || "")}"></label></div>
        <p class="small muted">Course weeks follow the instructor; your personal 52-week clock is separate and always starts from Mon 7 Dec 2026.</p></section>
      <section class="panel"><h3>Weeks 1–${c.totalWeeks}</h3><ul class="plist cweeks">${Array.from({ length: c.totalWeeks }, (_, i) => {
        const n = i + 1;
        const ms = mats().filter((m) => m.course === "unicorn" && m.courseWeek === n);
        const start = c.week1Start ? addDays(c.week1Start, 7 * i) : "";
        const state = n < cw.n ? "past" : n === cw.n ? "current" : "future";
        return `<li class="${state}"><span><b>Week ${n}</b>${start ? ` <span class="muted small">${esc(fmt(start))}</span>` : ""}${state === "current" ? " " + pill("instructor is here", "accent") : ""}
          <br><span class="small muted">${ms.length ? ms.length + " material" + (ms.length > 1 ? "s" : "") + ": " + ms.map((m) => esc(m.title)).join(", ") : state === "future" ? "Syllabus not supplied" : "No materials attached"}</span></span>
          <span class="row-actions">${state !== "future" ? `<select class="sm-input" data-week-status="${n}" aria-label="Your status for Week ${n}">${STAT.map(([k, t]) => `<option value="${k}"${(c.weekStatus[n] || "") === k ? " selected" : ""}>${t}</option>`).join("")}</select>` : ""}
          <button type="button" class="btn sm" data-act="add-material-open" data-week="${n}">Add</button></span></li>`;
      }).join("")}</ul></section>`;
    }
    function formatsTable() {
      return `<details class="fold"><summary><b>File formats available here</b></summary><table class="mini"><thead><tr><th>Format</th><th>Here</th><th>How</th></tr></thead><tbody>${FORMATS.map((f) => `<tr><td>${esc(f.t)}</td><td>${f.ok() ? "✓ Yes" : "✗ No"}</td><td>${esc(f.how)}</td></tr>`).join("")}</tbody></table></details>`;
    }
    let storageInfo = null;
    function refreshStorage() {
      if (storageInfo) return;
      storageInfo = { text: "Checking storage…" };
      (async () => {
        const parts = [];
        try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); parts.push(`This device: ${Math.round((e.usage || 0) / 1048576)} MB used of about ${Math.round((e.quota || 0) / 1048576)} MB available to this page`); } } catch (e) { /* no estimate */ }
        try { const a = await getAssets(); if (a) { const l = await a.list(); parts.push(`Artifact file store: ${l.usage.files} files, ${Math.round(l.usage.bytes / 1048576)} of ${Math.round(l.usage.maxBytes / 1048576)} MB`); } } catch (e) { /* none */ }
        storageInfo = { text: parts.join(" · ") || "Storage size can't be measured in this browser." };
        rerender();
      })();
    }
    function materialsPane() {
      refreshStorage();
      const all = mats();
      const q = (ui.matQ || "").toLowerCase();
      const list = all.filter((m) => !q || (m.title + " " + (m.versions || []).map((v) => v.name).join(" ")).toLowerCase().includes(q));
      return `<section class="panel"><div class="toolbar"><input type="search" id="mat-search" data-mat-search="1" value="${esc(ui.matQ || "")}" placeholder="Search titles, page text, answers and feedback" aria-label="Search materials"><button type="button" class="btn primary" data-act="add-material-open">${icon("add")} Add material</button></div>
        ${ui.searchHits && q ? `<div class="hits"><p class="eyebrow">Inside materials and your work</p><ul class="plist">${ui.searchHits.map((h) => `<li><span><b>${esc(h.title)}</b> <span class="muted small">${esc(h.where)}</span><br><span class="small">${esc(h.snippet)}</span></span><button type="button" class="btn sm" data-act="${h.bid ? "open-lesson" : "open-material"}" data-m="${esc(h.mid)}" data-b="${esc(h.bid || "")}">Open</button></li>`).join("") || `<li class="muted small">No matches.</li>`}</ul></div>` : ""}
        <ul class="plist">${list.map(matRow).join("") || `<li class="muted">No materials yet.</li>`}</ul>
        ${formatsTable()}<p class="small muted">${esc(storageInfo.text)}</p>
        <p class="small muted">Backups include material records, extracted text, generated lessons, tutor conversations and progress. <b>Original files are not inside backups</b> (they can be large): keep your PDFs, or use “Open original” to save them.</p></section>`;
    }
    async function searchAll(q) {
      const hits = [];
      const ql = q.toLowerCase();
      for (const m of mats(true)) {
        const v = verRec(m);
        const pg = v ? await loadPages(v.fileId) : null;
        (pg ? pg.pages : []).forEach((p) => { const i = p.text.toLowerCase().indexOf(ql); if (i >= 0 && hits.length < 30) hits.push({ mid: m.id, title: m.title, where: `${pg.unit} ${p.n}`, snippet: p.text.slice(Math.max(0, i - 60), i + 100) }); });
        blocksOf(m).forEach((b) => { const t = tdoc(m.id, b.id); (t ? [...t.attempts.map((a) => a.answer + " " + (a.feedback || a.mistake || "")), ...t.turns.map((x) => x.text)] : []).forEach((s) => { const i = s.toLowerCase().indexOf(ql); if (i >= 0 && hits.length < 30) hits.push({ mid: m.id, bid: b.id, title: `${m.title}: ${b.title}`, where: "your work", snippet: s.slice(Math.max(0, i - 60), i + 100) }); }); });
      }
      ui.searchHits = hits; rerender();
      const el = $("#mat-search"); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }

    // ---------------- one material ----------------
    function materialPage(m) {
      const v = verRec(m);
      if (v && v.fileId) ensurePages(v.fileId);
      const tab = ui.sub.mtab || "plan";
      const kids = mats().filter((x) => x.parent === m.id);
      const total = (m.days || []).reduce((a, d) => a + dayMins(d), 0);
      const tabs = m.kind === "teaching" ? [["plan", "Plan"], ["read", "What was read", v && v.flagged && v.flagged.length ? v.flagged.length : null], ["versions", "Versions & notes"]] : [["read", "What was read"], ["versions", "Versions & notes"]];
      const head = `<div class="toolbar"><button type="button" class="btn sm ghost" data-act="close-material">← Training</button></div>
        <header class="panel mhead"><p class="eyebrow">${esc(PROG[m.course] || "")}${m.course === "unicorn" ? " · " + (m.courseWeek ? "Course Week " + m.courseWeek : "course week unknown") : ""}${m.kind !== "teaching" ? " · " + esc(m.kind) : ""}</p>
          <h1 class="mtitle">${esc(m.title)}</h1>
          ${m.kind === "teaching" ? `<p class="small">Total about <b>${minsLabel(total)}</b> of essential work over ${(m.days || []).length} days${(m.days || []).some((d) => dayOptMins(d)) ? ` (+${minsLabel((m.days || []).reduce((a, d) => a + dayOptMins(d), 0))} optional)` : ""}.</p>` : ""}
          <dl class="status4">${statusLines(m).map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl>
          <div class="actions">${v ? `<button type="button" class="btn sm" data-act="open-original" data-m="${esc(m.id)}">Open original</button>` : ""}
            ${m.seed && !v ? `<button type="button" class="btn sm primary" data-act="attach-source" data-m="${esc(m.id)}">Attach source PDF</button>` : `<button type="button" class="btn sm" data-act="attach-source" data-m="${esc(m.id)}">${v ? "Upload revised copy" : "Attach file"}</button>`}
            ${v && !here(v) && !v.assetId ? `<button type="button" class="btn sm" data-act="attach-source" data-m="${esc(m.id)}">Reattach original</button>` : ""}
            ${m.kind === "teaching" ? `<button type="button" class="btn sm" data-act="add-material-open" data-parent="${esc(m.id)}">Add supporting file or correction</button>` : ""}
            ${liveState(m).consent && live.sample ? `<button type="button" class="btn sm" data-act="ai-consent" data-m="${esc(m.id)}">Allow the live tutor for this material…</button>` : ""}</div>
          ${ui.consentFor === m.id ? consentPanel(m) : ""}
          ${kids.length ? `<p class="small"><b>Attached:</b> ${kids.map((k) => `<button type="button" class="linkish" data-act="open-material" data-m="${esc(k.id)}">${esc(k.title)}</button> (${esc(k.kind)})`).join(", ")}</p>` : ""}
          ${segtabs("mtab", tabs, tab)}</header>`;
      if (tab === "read" || m.kind !== "teaching") return head + readPane(m);
      if (tab === "versions") return head + versionsPane(m);
      return head + planPane(m);
    }
    const here = (v) => presence[v.fileId] !== false;
    function consentPanel(m) {
      const v = verRec(m);
      return `<div class="consent panel"><p><b>What the live tutor sends to Claude, using your own Claude usage:</b> for a lesson, the extracted text of that block's pages only (not the original file and not other pages); for marking and questions, the exercise, your answer and the lesson notes. Your contacts, phrases, private notes and other materials are never included. ${v && v.flagged && v.flagged.length ? "Pages flagged as unreadable are sent as they are unless you fix them first." : ""}</p>
        <p class="small muted">Claude's own permission dialog will also ask the first time. You can turn this off again here.</p>
        <div class="actions"><button type="button" class="btn sm primary" data-act="ai-allow" data-m="${esc(m.id)}">Allow for “${esc(m.title)}”</button><button type="button" class="btn sm ghost" data-act="ai-consent-cancel">Cancel</button></div></div>`;
    }
    function planPane(m) {
      const v = verRec(m);
      const pg = v ? pagesCache[v.fileId] : null;
      const numbering = !v ? "Page ranges are estimates until the source PDF is attached." : v.unit === "PDF page" ? `Citations use PDF page numbers${v.printedOffset ? ` (printed page numbers are ${Math.abs(v.printedOffset)} ${v.printedOffset > 0 ? "lower" : "higher"})` : ""}.` : `Citations use ${v.unit} numbers.`;
      const prop = ui.proposal && ui.proposal.mid === m.id ? ui.proposal : null;
      return `<section class="panel"><div class="fields">
          ${m.course === "unicorn" ? `<label class="field"><span>Unicorn course week</span><select data-mfield="${esc(m.id)}:courseWeek"><option value="">Week unknown</option>${Array.from({ length: CO().totalWeeks }, (_, i) => `<option value="${i + 1}"${m.courseWeek === i + 1 ? " selected" : ""}>Week ${i + 1}</option>`).join("")}</select></label>` : ""}
          <label class="field"><span>Instructor deadline</span><input type="date" data-mfield="${esc(m.id)}:instructorDue" value="${esc(m.instructorDue || "")}"></label>
          <label class="field"><span>Schedule all three days from</span><input type="date" id="sched-from" value="${esc((m.studyDays || {})[1] || "")}"></label>
          <div class="actions"><button type="button" class="btn sm" data-act="schedule-from" data-m="${esc(m.id)}">Schedule</button></div></div>
        <p class="small muted">${esc(numbering)}${m.datesSuggested ? " Study days were suggested from your routine; change any date." : ""}</p></section>
        ${prop ? `<section class="panel warn-note"><h3>Proposed change</h3><p>${esc(prop.text)}</p><div class="actions"><button type="button" class="btn sm primary" data-act="apply-proposal">Apply</button><button type="button" class="btn sm ghost" data-act="cancel-proposal">Cancel</button></div></section>` : ""}
        ${(m.days || []).map((d) => {
          const cap = dayCapacity(m, d);
          const fixed = cap ? fixedOn(cap.date) : [];
          const split = d.blocks.reduce((a, b) => { Object.keys(b.split || {}).forEach((k) => { a[k] = (a[k] || 0) + (b.essential ? b.split[k] : 0); }); return a; }, {});
          return `<section class="panel day-plan"><div class="dp-head"><div><p class="eyebrow">Day ${d.d} · ${d.unit === "pp." ? "pp." : esc(d.unit)} ${esc(d.pages)}</p><h3>${esc(d.title || "")}</h3></div>
              <label class="field sm"><span>Study date</span><input type="date" data-mday="${esc(m.id)}:${d.d}" value="${esc((m.studyDays || {})[d.d] || "")}"></label></div>
            <p class="small"><b>Outcome:</b> ${esc(d.outcome)}</p>
            <p class="small">About <b>${minsLabel(dayMins(d))}</b> essential: reading ${split.read || 0} min · worked examples ${split.worked || 0} min · practice ${split.practice || 0} min · assessment ${split.assess || 0} min${dayOptMins(d) ? ` · optional ${dayOptMins(d)} min` : ""}.</p>
            <p class="small muted">Why this split: ${esc(d.reason)}</p>
            ${cap ? cap.short ? `<div class="shortfall"><p><b>Shortfall ${minsLabel(cap.short)}</b> on ${esc(fmt(cap.date, { weekday: "short", day: "numeric", month: "short" }))}: ${minsLabel(cap.need)} needed${cap.other ? ` (${minsLabel(cap.other)} of it from other materials that day)` : ""}, ${minsLabel(cap.free)} free in your routine.</p>
                <div class="actions"><button type="button" class="btn sm" data-act="propose" data-kind="extend" data-m="${esc(m.id)}" data-d="${d.d}">Extend the session</button><button type="button" class="btn sm" data-act="propose" data-kind="later" data-m="${esc(m.id)}" data-d="${d.d}">Continue the remainder later</button><button type="button" class="btn sm" data-act="propose" data-kind="personal" data-m="${esc(m.id)}" data-d="${d.d}">Move a flexible personal task</button></div></div>`
              : `<p class="small ok-text">Fits: ${minsLabel(cap.need)} needed, ${minsLabel(cap.free)} free.</p>` : `<p class="small muted">No date yet (add now, schedule later).</p>`}
            ${fixed.length ? `<div class="conflict small"><b>Fixed on this date:</b> ${fixed.map(esc).join("; ")}. <button type="button" class="btn sm" data-act="propose" data-kind="move" data-m="${esc(m.id)}" data-d="${d.d}">Suggest another date</button></div>` : ""}
            <ol class="blocks">${d.blocks.map((b) => { const bb = Object.assign({ day: d.d }, b); const done = blockIsDone(m, bb); const moved = (m.moved || {})[b.id]; return `<li class="${done ? "done" : ""}"><button type="button" class="linkish" data-act="open-lesson" data-m="${esc(m.id)}" data-b="${esc(b.id)}">${esc(b.title)}</button> <span class="muted small">· ${d.unit === "pp." ? "pp." : ""} ${esc(b.pages)} · ${b.mins} min${b.essential === false ? " · optional" : ""}${done ? " · done" : ""}${moved ? ` · moved to ${esc(fmt(moved))}` : ""}${(m.stale || {})[b.id] ? " · source changed" : ""}</span>${b.reason ? `<br><span class="muted small">${esc(b.reason)}</span>` : ""}</li>`; }).join("")}</ol>
          </section>`;
        }).join("") || `<section class="panel"><p class="muted">${v ? "No plan could be built from what was read." : "Attach the file to build a plan."}</p></section>`}
        ${pg === null && v ? `<p class="small muted">Loading the extracted text…</p>` : ""}`;
    }
    function readPane(m) {
      const v = verRec(m);
      if (!v) return `<section class="panel"><p class="muted">${m.seed ? "This material is seeded from its known outline. Attach the source PDF so lessons can cite its real pages." : "No file attached."}</p></section>`;
      if (v.supporting) return `<section class="panel"><h3>${esc(v.name)}</h3><p class="small muted">Supporting file: previewed, not given its own 3-day plan.</p><pre class="code">${esc(v.preview || "")}</pre></section>`;
      if (v.unreadable) return `<section class="panel warn-note"><h3>${esc(v.name)} couldn't be read here</h3><p class="small">${esc(FORMATS.find((f) => f.ext.includes(extOf(v.name))) ? FORMATS.find((f) => f.ext.includes(extOf(v.name))).how : "Unsupported format.")} The original is kept. Paste the text as a new material, or export it to PDF and upload that.</p></section>`;
      const pg = pagesCache[v.fileId];
      if (!pg) { ensurePages(v.fileId); return `<section class="panel"><p class="muted">Loading the extracted text…</p></section>`; }
      const flagged = pg.pages.filter((p) => p.flags.length);
      const FL = { "image-only": "No text layer (image-only or scanned)", unreadable: "Couldn't be read", "symbols-lost": "Symbols or equations lost their formatting", table: "Table: check the layout", "code-indent": "Code: indentation may be lost" };
      return `<section class="panel"><h3>What was read from ${esc(v.name)}</h3>
          <p class="small">${pg.pages.length} ${esc(pg.unit)}s · ${pg.pages.reduce((a, p) => a + p.words, 0).toLocaleString("en-GB")} words · ${flagged.length ? `<b>${flagged.length} need attention</b>` : "no problems found"}. ${pg.unit === "PDF page" ? `Citations use PDF page numbers${pg.printedOffset ? `; the printed numbers differ by ${Math.abs(pg.printedOffset)}` : ""}.` : ""}</p>
          ${flagged.length ? `<ul class="plist flagged">${flagged.map((p) => `<li id="fp-${p.n}"><span><b>${esc(pg.unit)} ${p.n}</b>: ${p.flags.map((f) => esc(FL[f] || f)).join("; ")}</span>
              <div class="recover"><label class="field wide"><span>Paste the correct text for ${esc(pg.unit)} ${p.n}</span><textarea rows="3" data-paste-page="${p.n}">${esc(p.text)}</textarea></label>
              <div class="actions"><button type="button" class="btn sm" data-act="save-page-text" data-m="${esc(m.id)}" data-n="${p.n}">Save pasted text</button>
                ${pg.unit === "PDF page" ? `<button type="button" class="btn sm" data-act="ocr-page" data-m="${esc(m.id)}" data-n="${p.n}"${live.images && liveState(m).ok ? "" : " disabled"}>Read this page with Claude</button>` : ""}
                <label class="btn sm file-btn">Upload a clearer image<input type="file" accept="image/png,image/jpeg,image/webp" data-page-image="${esc(m.id)}:${p.n}"></label>
                <button type="button" class="btn sm ghost" data-act="open-original" data-m="${esc(m.id)}" data-page="${p.n}">Open this page</button></div>
              ${live.images && liveState(m).ok ? "" : `<p class="small muted">Reading page images needs the live tutor with image access${live.sample ? "; allow the live tutor for this material first" : ", which isn't available here"}. Pasting the text always works.</p>`}</div></li>`).join("")}</ul>` : ""}
        </section>
        <section class="panel"><h3>Page by page</h3>${pg.pages.map((p) => `<details class="pagetext"><summary><b>${esc(pg.unit)} ${p.n}</b>${p.printed != null ? ` <span class="muted small">(printed ${p.printed})</span>` : ""} <span class="muted small">${p.words} words${p.headings.length ? " · " + esc(p.headings[0]) : ""}${p.override ? " · " + esc(p.override) : ""}</span>${p.flags.length ? " " + pill("check", "warn") : ""}</summary><pre class="code">${esc(p.text || "(no text)")}</pre></details>`).join("")}</section>`;
    }
    function versionsPane(m) {
      return `<section class="panel"><h3>Versions</h3><ul class="plist">${(m.versions || []).map((v, i) => `<li><span><b>Version ${i + 1}${i === (m.current || 0) ? " (current)" : ""}</b> · ${esc(v.name)} · ${Math.round(v.size / 1024)} KB · ${esc(String(v.at).slice(0, 10))}<br><span class="small muted">${v.changedPages ? (v.changedPages.length ? `Changed ${v.unit === "PDF page" ? "pages" : "sections"}: ${v.changedPages.join(", ")}` : "No text changes from the previous version") : v.note ? esc(v.note) : "First version"}${v.assetId ? " · in the artifact file store" : ""}</span></span></li>`).join("") || `<li class="muted">No file attached yet.</li>`}</ul>
        ${m.stale && Object.keys(m.stale).length ? `<p class="small warn-note">Lessons affected by changed pages: ${Object.keys(m.stale).map((bid) => esc((blockOf(m, bid) || {}).title || bid)).join(", ")}. Your attempts and notes are kept; regenerate each lesson from inside it when you're ready.</p>` : ""}
        ${m.kind === "teaching" && verRec(m) && !m.seed ? `<div class="actions"><button type="button" class="btn sm ghost" data-act="rebuild-plan" data-m="${esc(m.id)}">Rebuild the 3-day plan from this version…</button></div>` : ""}</section>
        <section class="panel"><h3>Your notes on this material</h3><ul class="plist">${(m.notes || []).map((n, i) => `<li><span>${n.page ? `<b>p. ${esc(n.page)}</b> ` : ""}${esc(n.text)} <span class="muted small">${esc(fmt(n.d))}</span></span><button type="button" class="x" data-act="del-mnote" data-m="${esc(m.id)}" data-i="${i}" aria-label="Delete note">×</button></li>`).join("") || `<li class="muted small">No notes yet.</li>`}</ul>
          <form class="inline-form" id="mnote-form" data-m="${esc(m.id)}"><input name="page" placeholder="Page" aria-label="Page" style="max-width:80px"><input name="text" required placeholder="Note or correction" aria-label="Note"><button type="submit" class="btn sm">Add note</button></form>
          <div class="actions">${ui.confirm === "archive:" + m.id ? `<span class="confirm">Archive this material? It stays searchable and restorable. <button type="button" class="btn sm danger" data-act="archive-material" data-m="${esc(m.id)}">Archive</button><button type="button" class="btn sm ghost" data-act="cancel-confirm">Keep</button></span>` : `<button type="button" class="btn sm ghost" data-act="ask-archive-material" data-m="${esc(m.id)}">Archive…</button>`}</div></section>`;
    }

    // ---------------- step 1: exactly what the material says ----------------
    const pageImgs = {};
    function materialStep(m, b, v, pg) {
      const r = rangeOf(m, b);
      const editor = `<div class="range-edit small"><span>Pages used for this block:</span>
          <input type="number" min="1" class="sm-input" data-brange="${esc(m.id)}|${esc(b.id)}|from" value="${r.from}" aria-label="From page">
          <span>to</span><input type="number" min="1" class="sm-input" data-brange="${esc(m.id)}|${esc(b.id)}|to" value="${r.to}" aria-label="To page">
          ${(m.blockPages || {})[b.id] ? `<span class="muted">(your edit)</span>` : m.seed && !v ? `<span class="muted">(estimated range from the agreed plan)</span>` : ""}</div>`;
      const fixes = mats().filter((x) => x.parent === m.id && x.kind === "correction");
      if (!v) return `<p>${m.seed ? "The source PDF for this material isn't attached yet, so its exact text can't be shown here." : "No file is attached to this material."} Attach it to read the instructor's own words before the lesson.</p>
        <div class="actions"><button type="button" class="btn primary sm" data-act="attach-source" data-m="${esc(m.id)}">Attach source PDF</button></div>
        <p class="small muted">Until then, everything below is the tutor's own explanation, not the instructor's text.</p>${editor}`;
      if (!pg) { ensurePages(v.fileId); return `<p class="muted">Loading the material…</p>`; }
      const pages = pg.pages.filter((p) => p.n >= r.from && p.n <= r.to);
      if (!pages.length) return `<p>No ${esc(pg.unit)}s ${r.from}–${r.to} in this file (it has ${pg.pages.length}). Correct the range below.</p>${editor}`;
      const isPdf = pg.unit === "PDF page";
      return `<p class="small muted">Read this first. It is the text exactly as extracted from <b>${esc(v.name)}</b>, ${esc(pg.unit)}s ${r.from}–${r.to}, before any explanation.${isPdf ? " Figures, equations and code layout may not survive text extraction: use “Show the page as it looks” to see the original page." : ""}</p>
        ${fixes.length ? `<p class="small warn-note">A correction is attached to this material: ${fixes.map((f) => `<button type="button" class="linkish" data-act="open-material" data-m="${esc(f.id)}">${esc(f.title)}</button>`).join(", ")}. Read it alongside these pages.</p>` : ""}
        ${pages.map((p) => { const key = `${v.fileId}:${p.n}`; return `<section class="verbatim-page" id="mp-${p.n}"><p class="eyebrow">${esc(pg.unit)} ${p.n}${p.printed != null ? ` · printed page ${p.printed}` : ""}${p.override ? ` · ${esc(p.override)}` : ""}</p>
          ${p.flags.includes("image-only") || p.flags.includes("unreadable") ? `<p class="small warn-note">This page has no readable text (it may be a scan or an image). Use “Show the page as it looks”, or fix its text under “What was read”.</p>` : ""}
          ${p.flags.includes("symbols-lost") ? `<p class="small warn-note">Some symbols or equations on this page lost their formatting in extraction. Check the page as it looks.</p>` : ""}
          <div class="verbatim" lang="en">${esc(p.text)}</div>
          ${isPdf ? (pageImgs[key] ? `<img class="page-img" src="${pageImgs[key]}" alt="${esc(pg.unit)} ${p.n} as it looks in the original">` : `<button type="button" class="btn sm" data-act="page-img" data-m="${esc(m.id)}" data-n="${p.n}"${ui.busy === "img:" + key ? " disabled" : ""}>${ui.busy === "img:" + key ? "Drawing the page…" : "Show the page as it looks"}</button>`) : ""}</section>`; }).join("")}
        ${editor}
        <div class="actions"><button type="button" class="btn sm ghost" data-act="open-original" data-m="${esc(m.id)}" data-page="${r.from}">Open the original file at page ${r.from}</button></div>`;
    }

    // ---------------- the lesson player ----------------
    function lessonPage(m, b) {
      const v = verRec(m);
      if (v && v.fileId) ensurePages(v.fileId);
      const pg = v ? pagesCache[v.fileId] : null;
      let L = lessonFor(m, b);
      let older = null;
      if (!L && !m.seed) { older = olderLesson(m, b); L = older || (pg ? readerLesson(m, b, pg) : null); }
      const t = tdoc(m.id, b.id);
      const st = liveState(m);
      const day = (m.days || []).find((d) => d.d === b.day);
      const prep = prepFor(m, b);
      const cite = v ? `${v.unit === "PDF page" ? "PDF pp." : esc(v.unit) + "s"} ${esc(rangeLabel(m, b))}` : `pp. ${esc(rangeLabel(m, b))} (estimate: no source PDF attached)`;
      const srcNote = !L ? "" : L.generated === "authored" || L.generated === "authored-outline" ? "Written by the tutor for this material (not the instructor's text)." : L.generated === "ai" ? `Generated by Claude from ${cite} on ${esc(String(L.at).slice(0, 10))}; cached.` : "Reader lesson: the pages themselves, with self-check practice.";
      const busyGen = ui.busy === `gen:${m.id}:${b.id}`;
      const step = (n, title, body, open) => body ? `<details class="step"${open ? " open" : ""}><summary><span class="sn">${n}</span> ${title}</summary><div class="step-body">${body}</div></details>` : "";
      if (!L) return `<div class="toolbar"><button type="button" class="btn sm ghost" data-act="close-lesson">← ${esc(m.title)}</button></div><section class="panel"><p class="muted">Loading…</p></section>`;
      const srcBadge = (e) => e.src === "material" ? `<span class="src mat">From the material${e.cite ? " · " + esc(e.cite) : ""}</span>` : `<span class="src tut">Tutor's addition</span>`;
      const py = L.python;
      const ehs = L.ehugbo;
      return `<div class="toolbar"><button type="button" class="btn sm ghost" data-act="close-lesson">← ${esc(m.title)}</button>${v ? `<button type="button" class="btn sm ghost" data-act="open-original" data-m="${esc(m.id)}" data-page="${rangeOf(m, b).from}">Open original at page ${rangeOf(m, b).from}</button>` : ""}</div>
        <header class="panel lhead"><p class="eyebrow">${esc(m.title)} · ${blockLabel(m, b)} · ${cite}</p><h1 class="mtitle">${esc(b.title)}</h1>
          <p class="small muted">${srcNote}${v && v.unit === "PDF page" ? " Page numbers are PDF page numbers." : ""}</p>
          ${older ? `<p class="small warn-note">This lesson was generated from version ${older.fromVersion}. ${(m.stale || {})[b.id] ? "Pages in this block changed in the current version." : ""} Regenerate when you're ready; your attempts are kept either way.</p>` : ""}
          ${!m.seed && (L.generated !== "ai" || older) ? `<div class="actions"><button type="button" class="btn sm${st.ok ? " primary" : ""}" data-act="gen-lesson" data-m="${esc(m.id)}" data-b="${esc(b.id)}"${st.ok && !busyGen ? "" : " disabled"}>${busyGen ? "Generating…" : older ? "Regenerate lesson" : "Generate the full lesson with Claude"}</button><span class="small muted">${st.ok ? `Sends only the text of ${cite}.` : esc(st.reason)}${st.consent && live.sample ? ` <button type="button" class="linkish" data-act="ai-consent" data-m="${esc(m.id)}">Allow…</button>` : ""}</span></div>` : ""}
          ${ui.consentFor === m.id ? consentPanel(m) : ""}
          <details class="outline"><summary class="small"><b>Day ${b.day} outline</b> (${day ? day.blocks.length : 0} blocks${day ? ", about " + minsLabel(dayMins(day)) : ""})</summary><ol class="blocks">${(day ? day.blocks : []).map((x) => `<li class="${x.id === b.id ? "resume" : blockIsDone(m, Object.assign({ day: b.day }, x)) ? "done" : ""}">${x.id === b.id ? esc(x.title) + " (current)" : `<button type="button" class="linkish" data-act="open-lesson" data-m="${esc(m.id)}" data-b="${esc(x.id)}">${esc(x.title)}</button>`} <span class="muted small">${x.mins} min</span></li>`).join("")}</ol></details>
          ${prep.length ? `<div class="prep small"><b>Preparation first (new prerequisite):</b> ${prep.map((p) => esc(p.prep)).join(" ")}</div>` : ""}</header>
        ${step(1, "Read the material", materialStep(m, b, v, pg), true)}
        ${step(2, "Outcome and time", `<p><b>${esc(L.outcome)}</b></p>`, true)}
        ${L.hook ? step(3, "Start with a question", `<p>${esc(L.hook.q)}</p><label class="field"><span>Your prediction</span><input data-tdraft="${esc(m.id)}|${esc(b.id)}|hook" value="${esc(((t || {}).draft || {}).hook || "")}" placeholder="Make a guess first"></label>
            ${t && (t.revealed || {}).hook ? `<p class="reveal">${esc(L.hook.a)}</p>` : `<button type="button" class="btn sm" data-act="reveal" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-k="hook">Reveal</button>`}`, true) : ""}
        ${(L.explain || []).length || (L.terms || []).length || L.data ? step(4, "The idea in plain words", `${(L.explain || []).map((e) => `<p>${srcBadge(e)}<br>${esc(e.t)}</p>`).join("")}${(L.terms || []).length ? `<dl class="terms">${L.terms.map((x) => `<dt>${esc(x[0])}</dt><dd>${esc(x[1])}</dd>`).join("")}</dl>` : ""}
            ${L.data ? `<table class="mini"><caption class="muted small">${esc(L.dataNote || "")}</caption><thead><tr><th>Recording</th><th>Seconds</th><th>Label</th></tr></thead><tbody>${L.data.map((r) => `<tr><td>${esc(r[0])}</td><td class="mono">${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("")}</tbody></table>` : ""}`, true) : ""}
        ${L.worked ? `<details class="step worked-step"><summary><span class="sn">5</span> Worked example (expand)</summary><div class="step-body"><p><b>Inputs:</b> ${esc(L.worked.inputs)}</p><ol>${(L.worked.steps || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ol><p><b>Result:</b> ${esc(L.worked.result)}</p><p class="small">${esc(L.worked.meaning || "")}</p>${L.worked.cite ? `<p class="small muted">${esc(L.worked.cite)}</p>` : ""}</div></details>` : ""}
        ${py ? step(6, "The Python", `<pre class="code"><code>${esc(py.code)}</code></pre><div class="actions"><button type="button" class="btn sm" data-copy="${esc(py.code)}">Copy for Colab</button>${link("https://colab.research.google.com/", "Open Colab ↗")}</div>
            ${py.expected ? `<p class="small"><b>Expected output</b> <span class="muted">(not run here; this app has no Python)</span></p><pre class="code">${esc(py.expected)}</pre>` : ""}
            ${(py.lines || []).length ? `<dl class="terms code-lines">${py.lines.map((l) => `<dt><code>${esc(l[0])}</code></dt><dd>${esc(l[1])}</dd>`).join("")}</dl>` : ""}
            ${py.predict ? `<p><b>Predict the output:</b> ${esc(py.predict.q)} ${t && (t.revealed || {}).predict ? `<span class="reveal-inline">${esc(py.predict.a)}</span>` : `<button type="button" class="btn sm" data-act="reveal" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-k="predict">Reveal</button>`}</p>` : ""}
            ${py.change ? `<p><b>Change one thing:</b> ${esc(py.change.q)} ${t && (t.revealed || {}).change ? `<span class="reveal-inline">${esc(py.change.a)}</span>` : `<button type="button" class="btn sm" data-act="reveal" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-k="change">Reveal</button>`}</p>` : ""}
            <label class="field"><span>Paste what Colab printed (or the error)</span><textarea rows="2" data-tdraft="${esc(m.id)}|${esc(b.id)}|colab">${esc(((t || {}).draft || {}).colab || "")}</textarea></label>
            ${t && t.draft && t.draft.colab && py.expected ? `<p class="small">${t.draft.colab.trim() === py.expected.trim() ? "✓ Matches the expected output (you ran it in Colab)." : /error|traceback/i.test(t.draft.colab) ? "That's an error: ask the tutor below with “Explain this line”, or paste it into your question." : "Different from the expected output. Check which value you changed, or ask the tutor."}</p>` : ""}`, false) : ""}
        ${ehs ? step(7, "Your Ẹhugbo project", `<dl class="terms"><dt>Where it appears</dt><dd>${esc(ehs.where)}</dd><dt>Now or later</dt><dd>${esc(ehs.when)}</dd><dt>Small task</dt><dd>${esc(ehs.task)}</dd><dt>Evidence you understood</dt><dd>${esc(ehs.evidence)}</dd></dl>${ehs.indirect ? `<p class="small muted">This connection is indirect.</p>` : ""}`, false) : ""}
        ${step(8, "Previous research", (L.research || []).length ? L.research.map((r) => { const s = RS.SOURCES.find((x) => x.id === r.id); return `<div class="research"><p><b>${s ? link(s.url, r.title || s.t) : esc(r.title)}</b> <span class="pill">${esc(r.status || "reference verified")}</span></p>${r.tried ? `<p class="small"><b>What they tried:</b> ${esc(r.tried)}</p>` : ""}${r.worked ? `<p class="small"><b>What worked:</b> ${esc(r.worked)}</p>` : ""}${r.limitation ? `<p class="small"><b>Documented limitation:</b> ${esc(r.limitation)}</p>` : ""}<p class="small"><b>For your experiment:</b> ${esc(r.implication)}</p></div>`; }).join("") : `<p class="small muted">No directly related verified study is stored for this block, so none is shown rather than inventing one.</p>`, false)}
        ${step(9, "Practice and feedback", exerciseHtml(m, b, L, "guided") + (L.fresh ? (exerciseDone(t, "guided") ? exerciseHtml(m, b, L, "fresh") : `<p class="small muted">A fresh problem to solve on your own unlocks after the guided exercise.</p>`) : ""), true)}
        ${tutorHtml(m, b, L)}
        ${step(10, "Recall and save your place", `${(L.recall || []).map((r, i) => `<p><b>${esc(r.q)}</b> ${t && (t.revealed || {})["r" + i] ? `<span class="reveal-inline">${esc(r.a)}</span>` : `<button type="button" class="btn sm" data-act="reveal" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-k="r${i}">Check</button>`}</p>`).join("")}${finishForm(m, b, L)}`, true)}`;
    }
    function exerciseHtml(m, b, L, ex) {
      const E = L[ex];
      if (!E) return "";
      const t = tdoc(m.id, b.id);
      const atts = t ? t.attempts.filter((a) => a.ex === ex) : [];
      const lastA = atts[atts.length - 1];
      const hints = ((t || {}).hints || {})[ex] || 0;
      const solShown = !!((t || {}).solution || {})[ex];
      const busy = ui.busy === `mark:${m.id}:${b.id}:${ex}`;
      const clar = ((t || {}).clarify || {})[ex];
      const VERD = { correct: ["Correct", "good"], partial: ["Partly right", "warn"], incorrect: ["Not yet", "bad"], ambiguous: ["Needs a clarification", ""], undefined: ["Saved, not marked", ""] };
      const known = (x) => Object.values(R().phrases || {}).some((p) => p && !p.deleted && String(p.original).trim().toLowerCase() === String(x).trim().toLowerCase());
      const att = (a) => `<div class="attempt ${a.verdict || "pending"}${ui.flash === a.id ? " fresh" : ""}" role="status"><p>${a.n ? `<b class="small">Attempt ${a.n}</b> ` : ""}${pill(VERD[a.verdict] ? VERD[a.verdict][0] : "Saved, not marked", VERD[a.verdict] ? VERD[a.verdict][1] : "")} ${a.independent ? pill("Independent", "good") : a.hintsUsed || a.solutionSeen ? pill("With help", "") : ""} <span class="muted small">${ui.flash === a.id ? "just now" : esc(fmt(a.d))}${a.by ? " · marked by " + esc(a.by) : ""}</span></p>
          ${a.same && ui.flash === a.id ? `<p class="small"><b>Same result as your previous attempt.</b> ${a.verdict === "ambiguous" ? "Read “What this question is asking” below, or use a hint." : "Look at the correction below and change that one step."}</p>` : ""}
          <p class="small"><b>Your answer:</b> ${esc(a.answer)}</p>${(a.right || []).length ? `<ul class="fb">${a.right.map((x) => `<li class="ok">✓ ${esc(x)}</li>`).join("")}</ul>` : ""}${a.mistake ? `<p class="small fix">↻ ${esc(a.mistake)}</p>` : ""}${a.feedback && a.verdict === "correct" ? `<p class="small">${esc(a.feedback)}</p>` : ""}${a.retry && a.verdict !== "correct" ? `<p class="small"><b>Retry:</b> ${esc(a.retry)}</p>` : ""}${a.clarify && a.verdict === "ambiguous" ? `<p class="small"><b>${a.escalated ? "What this question is asking:" : "Question:"}</b> ${esc(a.clarify)}</p>` : ""}
          ${a.phrase ? (known(a.phrase.original) ? `<p class="small">“<span lang="ig">${esc(a.phrase.original)}</span>” is already in your phrases.</p>` : `<div class="phrase-offer small"><span>This looks like an Ẹhugbo phrase: “<b lang="ig">${esc(a.phrase.original)}</b>”${a.phrase.meaning ? ` (${esc(a.phrase.meaning)})` : ""}. Save it so it isn't lost.</span> <button type="button" class="btn sm" data-act="save-as-phrase" data-o="${esc(a.phrase.original)}" data-me="${esc(a.phrase.meaning)}" data-c="${esc(a.phrase.context)}">Save to my phrases</button></div>`) : ""}${a.note ? `<p class="small muted">${esc(a.note)}</p>` : ""}</div>`;
      return `<div class="exercise" id="ex-${ex}"><p class="eyebrow">${ex === "guided" ? "Guided exercise" : "Fresh problem: on your own"}</p><p class="q">${esc(E.q)}</p>
        <label class="field"><span>Your answer (saved as you type; reasoning, numbers, code or pasted output)</span><textarea rows="4" data-tdraft="${esc(m.id)}|${esc(b.id)}|${ex}" placeholder="Write your working">${esc(((t || {}).draft || {})[ex] || "")}</textarea></label>
        ${clar ? `<label class="field"><span>${esc(clar)}</span><input data-tclar="${esc(m.id)}|${esc(b.id)}|${ex}" value="${esc(((t || {}).clarifyAns || {})[ex] || "")}"></label>` : ""}
        <div class="actions"><button type="button" class="btn primary sm" data-act="check" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-ex="${ex}"${busy ? " disabled" : ""}>${busy ? "Checking…" : lastA && lastA.status === "pending" ? "Check again" : "Check my answer"}</button>
          ${(E.hints || []).length ? `<button type="button" class="btn sm" data-act="hint" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-ex="${ex}"${hints >= E.hints.length ? " disabled" : ""}>I'm stuck: hint ${Math.min(hints + 1, E.hints.length)} of ${E.hints.length}</button>` : ""}
          ${solShown ? "" : ui.confirm === `sol:${m.id}:${b.id}:${ex}` ? `<span class="confirm small">Show the full solution? This exercise will count as reviewed, not independent. <button type="button" class="btn sm danger" data-act="solution" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-ex="${ex}">Show</button><button type="button" class="btn sm ghost" data-act="cancel-confirm">Not yet</button></span>` : `<button type="button" class="btn sm ghost" data-act="ask-solution" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-ex="${ex}">Show full solution…</button>`}</div>
        ${hints ? `<ol class="hints small">${E.hints.slice(0, hints).map((h) => `<li>${esc(h)}</li>`).join("")}</ol>` : ""}
        ${lastA ? att(lastA) : ""}
        ${atts.length > 1 ? `<details class="small"><summary>Earlier attempts (${atts.length - 1})</summary>${atts.slice(0, -1).reverse().map(att).join("")}</details>` : ""}
        ${solShown ? `<div class="solution"><p class="eyebrow">Solution (reviewed, not independent)</p><p>${esc(E.solution)}</p></div>` : ""}
      </div>`;
    }
    function tutorHtml(m, b, L) {
      const t = tdoc(m.id, b.id);
      const turns = t ? t.turns : [];
      const showAll = ui.tutorAll === tkey(m.id, b.id);
      const shown = showAll ? turns : turns.slice(-6);
      const busy = ui.busy === `ask:${m.id}:${b.id}`;
      const pend = turns.some((x) => x.pending);
      const st = liveState(m);
      const lines = (L.python && L.python.lines) || [];
      return `<section class="panel tutor"><h3>Ask the tutor <span class="muted small">${st.ok ? "live" : "saved lesson answers only"}</span></h3>
        <p class="small muted">Questions here never complete or change the exercise above. Hints asked here count as help.${st.ok ? "" : ` ${esc(st.reason)} Quick actions answer from the saved lesson; typed questions are kept until the live tutor is available.`}</p>
        <div class="toolbar">${QUICK.map(([k, l]) => k === "line" && lines.length ? `<select class="sm-input" data-ask-line="${esc(m.id)}|${esc(b.id)}" aria-label="Explain this line"><option value="">Explain this line…</option>${lines.map((x, i) => `<option value="${i}">${esc(x[0].slice(0, 50))}</option>`).join("")}</select>` : k === "line" ? "" : `<button type="button" class="chip" data-act="ask" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-k="${k}"${busy ? " disabled" : ""}>${esc(l)}</button>`).join("")}</div>
        ${turns.length > shown.length ? `<button type="button" class="linkish small" data-act="tutor-all" data-k="${esc(tkey(m.id, b.id))}">Show earlier (${turns.length - shown.length})</button>` : ""}
        <div class="tlog" id="tutor-log">${shown.map((x) => `<div class="turn ${x.role}${x.pending ? " pending" : ""}"><p class="small muted">${x.role === "user" ? "You" : x.by === "claude" ? "Tutor (Claude)" : x.pending ? "Saved for the live tutor" : "Tutor (from the saved lesson)"} · ${esc(fmt(x.d))}</p><p>${esc(x.text).replace(/\n/g, "<br>")}</p>${x.note ? `<p class="small muted">${esc(x.note)}</p>` : ""}</div>`).join("")}${busy ? `<div class="turn tutor"><p class="muted">Thinking…</p></div>` : ""}</div>
        <form class="inline-form" id="ask-form" data-m="${esc(m.id)}" data-b="${esc(b.id)}"><input name="q" placeholder="Type a question about this block" aria-label="Your question"><button type="submit" class="btn sm"${busy ? " disabled" : ""}>Ask</button></form>
        ${pend && st.ok ? `<button type="button" class="btn sm" data-act="send-saved" data-m="${esc(m.id)}" data-b="${esc(b.id)}">Send saved questions</button>` : ""}</section>`;
    }
    function finishForm(m, b, L) {
      const t = tdoc(m.id, b.id);
      const savedVisit = ui.visit && ui.visit.key === tkey(m.id, b.id) ? P().sessions.find((x) => x.visit === ui.visit.id) : null;
      const visitMins = savedVisit ? savedVisit.mins : ui.visit && ui.visit.key === tkey(m.id, b.id) ? Math.max(5, Math.round((Date.now() - ui.visit.start) / 60000 / 5) * 5) : b.mins;
      const shared = roadmapWeeksFor(m, b);
      const pend = pendingOf(m, b);
      const next = pend ? `Return to the ${pend.ex} exercise: ${pend.label}` : (() => { const bl = blocksOf(m); const i = bl.findIndex((x) => x.id === b.id); return bl[i + 1] ? `${blockLabel(m, bl[i + 1])}: ${bl[i + 1].title}` : "Review this material's recall questions."; })();
      const mis = ((t || {}).misconceptions || []).slice(-1)[0];
      const contribs = (R().contributions || []).filter((c) => conceptsOfBlock(m, b).includes(c.concept));
      const bl = blocksOf(m); const nextB = bl[bl.findIndex((x) => x.id === b.id) + 1];
      const sv = ui.saved && ui.saved.key === tkey(m.id, b.id) ? ui.saved : null;
      return `${sv ? `<div class="saved-note" role="status"><p><b>✓ Session saved at ${esc(sv.at)} (Lagos time)</b>: ${sv.mins} min, counted once for ${esc(sv.progText)}.${sv.done ? " This block is marked done." : ""} It shows on Today (“Where you stopped”) and in Progress.</p>
          ${sv.nextId ? `<div class="actions"><button type="button" class="btn primary sm" data-act="open-lesson" data-m="${esc(m.id)}" data-b="${esc(sv.nextId)}">Go to ${esc(sv.nextLabel)} →</button><button type="button" class="btn sm ghost" data-tab="today">Back to Today</button></div>` : `<div class="actions"><button type="button" class="btn sm ghost" data-tab="today">Back to Today</button></div>`}</div>` : ""}
      <form class="fields finish" id="finish-form" data-m="${esc(m.id)}" data-b="${esc(b.id)}">
        <label class="field"><span>Time actually spent (min)</span><input name="mins" type="number" min="5" max="600" step="5" value="${visitMins}" inputmode="numeric"></label>
        <label class="field wide"><span>Next step</span><input name="next" value="${esc(next)}"></label>
        <label class="field wide"><span>Misconception to remember (optional)</span><input name="mis" value="${esc(mis ? mis.text.slice(0, 200) : "")}"></label>
        <div class="field wide"><span>This session counts for</span>
          ${m.course === "unicorn" ? `<label class="chk inline"><input type="checkbox" name="pUnicorn" checked><span>Unicorn course</span></label>` : ""}
          <label class="chk inline"><input type="checkbox" name="pPersonal"${shared.length || m.course !== "unicorn" ? " checked" : ""}><span>Personal programme${shared.length ? ` (same outcome as ${shared.map((w) => "Week " + Number(w.slice(1))).join(", ")})` : ""}</span></label>
          ${contribs.length ? `<label class="field"><span>Flagship contribution (optional)</span><select name="contrib"><option value="">None</option>${contribs.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join("")}</select></label>` : ""}</div>
        <label class="chk inline"><input type="checkbox" name="done"${pend ? "" : " checked"}><span>Mark this block done (untick any time)</span></label>
        <div class="actions"><button type="submit" class="btn primary">Save session</button>${nextB && !pend ? `<button type="submit" class="btn" name="go" value="next">Save and go to ${esc(blockLabel(m, nextB))}</button>` : ""}</div>
        <p class="small muted">Total time is recorded once, even if it counts for both programmes.</p></form>`;
    }

    // ---------------- mastery and overlap views ----------------
    function masteryPane() {
      const ms = mastery();
      const STATE = Object.fromEntries(MASTERY);
      return `<section class="panel"><h3>What you can do on your own</h3><p class="small muted">Introduced → practised with help → demonstrated independently (a fresh problem solved without hints or a shown solution) → due for review after 14 days. Open any judgement to see the evidence behind it.</p>
        <ul class="plist mastery">${Object.values(ms).map((x) => `<li><details><summary><b>${esc(CONCEPTS[x.c].t)}</b> ${pill(esc(STATE[x.state]), x.state === "independent" ? "good" : x.state === "review" ? "warn" : x.state === "helped" ? "accent" : "")}</summary>
          ${x.evidence.length ? `<ul class="small">${x.evidence.slice(-8).reverse().map((e) => `<li>${esc(fmt(e.d || today()))}: ${e.kind === "prior" ? "Feedback recorded before the planner: " + esc(e.text) : e.kind === "solution" ? `Solution shown for the ${esc(e.ex)} exercise (reviewed)` : `${e.ex === "fresh" ? "Fresh problem" : "Guided exercise"}: <i>${esc(e.verdict)}</i>${e.independent ? " (independent)" : ""}. Your answer: “${esc(String(e.answer).slice(0, 120))}”${e.feedback ? `. Feedback: ${esc(String(e.feedback).slice(0, 160))}` : ""}`} <button type="button" class="linkish" data-act="open-lesson" data-m="${esc(e.mid)}" data-b="${esc(e.bid)}">open</button></li>`).join("")}</ul>` : `<p class="small muted">No evidence yet.</p>`}
          <p class="small muted">In the roadmap: ${CONCEPTS[x.c].roadmap.map((r) => `Week ${Number(r.w.slice(1))} (${r.rel === "shared" ? "same outcome" : r.rel === "intro" ? "deeper" : "prerequisite"})`).join(", ")}</p></details></li>`).join("")}</ul></section>`;
    }
    function overlapPane() {
      const um = teaching().filter((m) => m.course === "unicorn");
      return `<section class="panel"><h3>Course lessons and your 52-week roadmap</h3><p class="small muted">Similar titles aren't enough: each link says what kind of overlap it is and why. Watching a lecture, writing a classifier yourself, and evaluating it on unseen phrases are different levels.</p>
        ${um.map((m) => `<h4>${esc(m.title)}</h4>${blocksOf(m).map((b) => { const ls = linksFor(m, b); return `<div class="ov"><p><b>${blockLabel(m, b)}: ${esc(b.title)}</b></p>${ls.length ? `<ul class="small">${ls.map((l) => `<li><b>${esc(l.t)}</b> ${l.status === "approved" ? pill("linked", "good") : pill("suggested", "warn")} ${l.status === "approved" ? `<button type="button" class="linkish" data-act="link-state" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-c="${esc(l.c)}" data-v="rejected">remove</button>` : `<button type="button" class="btn sm" data-act="link-state" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-c="${esc(l.c)}" data-v="approved">Approve</button> <button type="button" class="linkish" data-act="link-state" data-m="${esc(m.id)}" data-b="${esc(b.id)}" data-c="${esc(l.c)}" data-v="rejected">Reject</button>`}
            <ul>${l.roadmap.map((r) => `<li>Week ${r.n} (${esc(r.title)}): <i>${esc({ shared: "same outcome", intro: "introduction; deeper later", prereq: "prerequisite" }[r.rel] || r.rel)}</i>. ${esc(r.why)}</li>`).join("")}</ul>${l.status !== "approved" ? `<p class="muted">${esc(REL.uncertain)}</p>` : ""}</li>`).join("")}</ul>` : `<p class="small muted">${esc(REL.separate)}</p>`}</div>`; }).join("")}`).join("") || `<p class="muted">No Unicorn materials yet.</p>`}</section>`;
    }

    // ---------------- forms ----------------
    function addMaterialForm(opts) {
      const target = opts && opts.target ? M()[opts.target] : null;
      const parent = opts && opts.parent || "";
      const week = opts && opts.week ? Number(opts.week) : "";
      const teachingList = teaching();
      return `<form class="panel form" id="addmat-form" data-target="${esc(target ? target.id : "")}">
        <h3>${target ? (target.seed && !verRec(target) ? "Attach the source PDF" : "Upload a revised copy or reattach") : parent ? "Add a supporting file or correction" : "Add learning material"}</h3>
        <p class="small muted">PDF is fully supported. Also: text and Markdown, pasted notes, Jupyter/Colab notebooks (.ipynb), CSV datasets (as supporting files), and page images ${live.images ? "(read by Claude when you allow it)" : "(stored; the text must be pasted, because reading images needs the live tutor)"}. Word and PowerPoint files: export to PDF first.</p>
        ${target ? `<p class="small">${target.seed ? "The agreed 3-day structure is kept; the PDF lets lessons cite its real pages." : "Earlier versions, your notes, corrections and attempts are kept. Lessons on changed pages are flagged, not overwritten."}</p>` : ""}
        <div class="fields">
          <label class="field wide"><span>File</span><input type="file" name="file" id="addmat-file" accept=".pdf,.txt,.md,.markdown,.ipynb,.csv,.png,.jpg,.jpeg,.webp,.docx,.pptx,application/pdf,text/plain,text/markdown,image/*"></label>
          ${target ? "" : `<label class="field wide"><span>Or paste notes</span><textarea name="pasted" rows="3" placeholder="Paste text or Markdown"></textarea></label>
          <label class="field wide"><span>Title</span><input name="title" placeholder="Defaults to the file name"></label>
          <label class="field"><span>Programme</span><select name="course">${Object.entries(PROG).map(([k, t]) => `<option value="${k}"${k === "unicorn" ? " selected" : ""}>${t}</option>`).join("")}</select></label>
          <label class="field"><span>Unicorn course week</span><select name="courseWeek"><option value="unknown">Week unknown</option>${Array.from({ length: CO().totalWeeks }, (_, i) => `<option value="${i + 1}"${week === i + 1 ? " selected" : ""}>Week ${i + 1}</option>`).join("")}</select></label>
          <label class="field"><span>Instructor deadline (if any)</span><input type="date" name="due"></label>
          <label class="field"><span>First study day (blank: schedule later)</span><input type="date" name="firstDay"></label>
          <label class="field"><span>What is it?</span><select name="kind"><option value="teaching"${parent ? "" : " selected"}>Main teaching document (3-day plan)</option><option value="supporting"${parent ? " selected" : ""}>Supporting file (dataset, notebook)</option><option value="correction">Correction to an earlier material</option></select></label>
          <label class="field"><span>Belongs to</span><select name="parent"><option value="">Nothing</option>${teachingList.map((m) => `<option value="${esc(m.id)}"${parent === m.id ? " selected" : ""}>${esc(m.title)}</option>`).join("")}</select></label>`}
          ${live.assets ? `<label class="chk wide"><input type="checkbox" name="cloudOriginal" checked><span>Also keep the original in this artifact's file store, so it opens on your other devices. (Anyone you give edit access to the artifact could open it.)</span></label>` : `<p class="small muted wide">The original will be kept in this browser on this device only. ${window.claude ? "The artifact file store isn't available in this view." : "Inside the Claude app it can also be kept in the artifact's file store."}</p>`}
        </div>
        <div class="actions"><button type="submit" class="btn primary"${ui.busy === "upload" ? " disabled" : ""}>${ui.busy === "upload" ? "Reading the file…" : target ? "Upload" : "Add material"}</button><button type="button" class="btn" data-act="close-drawer">Cancel</button></div></form>`;
    }
    // Flagship contributions traced back to the lesson, the attempt, the feedback and the later version.
    function contributionsHtml() {
      const list = R().contributions || [];
      const ev = Object.values(R().evidence || {}).filter((e) => e && !e.deleted && e.project === "flagship");
      return `<details class="fold" open><summary><b>Course contributions to the flagship</b> <span class="muted small">one project record; classroom exercises and later versions stay linked</span></summary>
        <ul class="plist contribs">${list.map((c) => {
          const [mid, bid] = String(c.lesson || "").split(":");
          const m = M()[mid]; const b = m && blockOf(m, bid); const t = m && b ? tdoc(mid, bid) : null;
          const a = t && c.attempt ? t.attempts.find((x) => x.id === c.attempt) : null;
          const e = c.evidence ? (R().evidence || {})[c.evidence] : null;
          return `<li><div><b>${esc(c.title)}</b> ${pill(c.status === "done" ? "Done" : c.status === "attempted" ? "Attempted in a lesson" : "Proposed exercise", c.status === "done" ? "good" : "")}
            <p class="small trace">Taught in: ${m && b ? `<button type="button" class="linkish" data-act="open-lesson" data-m="${esc(mid)}" data-b="${esc(bid)}">${esc(m.title)}, ${esc(b.title)}</button>` : "—"} → Your attempt: ${a ? `“${esc(a.answer.slice(0, 80))}” (${esc(a.verdict)})` : "none yet"} → Feedback: ${a ? esc((a.mistake || a.feedback || "").slice(0, 100) || "—") : "—"} → Later version: ${e ? link(e.url, e.claim) || esc(e.claim) : "none yet"}</p></div>
            <span class="row-actions"><select class="sm-input" data-contrib-ev="${esc(c.id)}" aria-label="Later version"><option value="">Link later work…</option>${ev.map((x) => `<option value="${esc(x.id)}"${c.evidence === x.id ? " selected" : ""}>${esc(x.claim.slice(0, 40))}</option>`).join("")}</select>
            <select class="sm-input" data-contrib="${esc(c.id)}" aria-label="Status">${[["proposed", "Proposed"], ["attempted", "Attempted"], ["done", "Done"]].map(([k, l]) => `<option value="${k}"${c.status === k ? " selected" : ""}>${l}</option>`).join("")}</select></span></li>`;
        }).join("")}</ul><p class="small muted">“Done” needs an attempt or a linked piece of later work; otherwise it stays “Attempted” or “Proposed”.</p></details>`;
    }
    function studyConflicts() {
      const out = [];
      teaching().forEach((m) => (m.days || []).forEach((d) => {
        const date = (m.studyDays || {})[d.d];
        if (!date) return;
        const f = fixedOn(date);
        if (f.length) out.push({ kind: "Study day vs fixed date", text: `${fmt(date, { weekday: "short", day: "numeric", month: "short" })}: Day ${d.d} of “${m.title}” and ${f.join("; ")}.`, fix: "material:" + m.id });
        const cap = dayCapacity(m, d);
        if (cap && cap.short) out.push({ kind: "Study time shortfall", text: `${fmt(date, { weekday: "short", day: "numeric", month: "short" })}: ${minsLabel(cap.need)} needed, ${minsLabel(cap.free)} free (${minsLabel(cap.short)} short) for “${m.title}”.`, fix: "material:" + m.id });
      }));
      return out;
    }
    async function exportExtras() {
      const pages = {}, lessons = {}, originals = [];
      for (const m of mats(true)) for (const v of m.versions || []) { const pg = await loadPages(v.fileId); if (pg) pages[v.fileId] = pg; originals.push({ material: m.title, file: v.name, sizeBytes: v.size, where: v.assetId ? "artifact file store" : "this device" }); }
      for (const k of (await IDB.keys("lessons")) || []) { const l = await IDB.get("lessons", k); if (l) lessons[k] = l; }
      return { pages, lessons, originalsNotIncluded: originals };
    }
    async function importExtras(files) {
      if (!files) return;
      for (const [id, pg] of Object.entries(files.pages || {})) await savePages(id, pg);
      for (const [k, l] of Object.entries(files.lessons || {})) { lessonCache[k] = l; await IDB.put("lessons", k, l); await cloudSet("lessons", k.replace(/\|/g, "__"), l); }
    }
    function openLesson(mid, bid) {
      const m = M()[mid];
      if (!m || !blockOf(m, bid)) return;
      ui.lesson = { mid, bid }; ui.material = null; ui.confirm = null;
      const t = tdoc(mid, bid, true);
      t.last = today();
      saveT(mid, bid);
      if (!ui.visit || ui.visit.key !== tkey(mid, bid)) ui.visit = { id: newId(), key: tkey(mid, bid), start: Date.now() };
      P().resume = { material: mid, block: bid };
      ctx.saveProgress();
      setTab("training");
    }

    // ---------------- events ----------------
    function onClick(t) {
      const ds = t.dataset;
      const m = ds.m ? M()[ds.m] : null;
      const b = m && ds.b ? blockOf(m, ds.b) : null;
      switch (ds.act) {
        case "course-weeks": ui.sub.training = "weeks"; ui.lesson = null; ui.material = null; setTab("training"); return true;
        case "budget": S().sessionBudget = Number(ds.v); Store.save("settings"); rerender(); return true;
        case "resume": { const ri = resumeInfo(); if (!ri) return true; openLesson(ri.m.id, ri.b.id); const target = ri.pend ? document.getElementById("ex-" + ri.pend.ex) : null; if (target) target.scrollIntoView({ block: "center" }); return true; }
        case "add-material-open": ctx.openDrawer("addmat", "new", { week: ds.week, parent: ds.parent }); return true;
        case "attach-source": ctx.openDrawer("addmat", ds.m, { target: ds.m }); return true;
        case "open-material": ui.material = ds.m; ui.lesson = null; ui.sub.mtab = M()[ds.m] && M()[ds.m].kind === "teaching" ? "plan" : "read"; ui.proposal = null; setTab("training"); return true;
        case "close-material": ui.material = null; rerender(); return true;
        case "open-lesson": if (ds.b) openLesson(ds.m, ds.b); else { ui.material = ds.m; setTab("training"); } return true;
        case "close-lesson": ui.material = ui.lesson ? ui.lesson.mid : null; ui.lesson = null; rerender(); return true;
        case "open-original": if (m) openOriginal(m, Number(ds.page) || null); return true;
        case "ai-consent": ui.consentFor = ds.m; rerender(); return true;
        case "ai-consent-cancel": ui.consentFor = null; rerender(); return true;
        case "ai-allow": m.aiOK = true; saveM(m.id); ui.consentFor = null; ui.toast = "Live tutor allowed for this material"; rerender(); return true;
        case "gen-lesson": if (m && b) generateLesson(m, b); return true;
        case "reveal": { const td = tdoc(m.id, b.id, true); td.revealed = Object.assign({}, td.revealed, { [ds.k]: today() }); saveT(m.id, b.id); rerender(); return true; }
        case "check": if (m && b) checkAnswer(m, b, ds.ex); return true;
        case "hint": { const td = tdoc(m.id, b.id, true); td.hints = Object.assign({}, td.hints, { [ds.ex]: ((td.hints || {})[ds.ex] || 0) + 1 }); saveT(m.id, b.id); rerender(); return true; }
        case "page-img": {
          const v = verRec(m); const key = `${v.fileId}:${ds.n}`;
          ui.busy = "img:" + key; rerender();
          renderPageImage(m, Number(ds.n)).then((blob) => { pageImgs[key] = URL.createObjectURL(blob); }).catch((e) => showToast(String(e && e.message || "Couldn't draw this page here."))).finally(() => { ui.busy = null; rerender(); });
          return true;
        }
        case "save-as-phrase": ctx.openDrawer("phrase", "new", { original: ds.o, meaning: ds.me || "", context: ds.c || "", provenance: `Entered by you in a lesson exercise (${today()})`, kind: "teaching", review: "unreviewed", permission: "private" }); return true;
        case "ask-solution": ui.confirm = `sol:${ds.m}:${ds.b}:${ds.ex}`; rerender(); return true;
        case "solution": { const td = tdoc(m.id, b.id, true); td.solution = Object.assign({}, td.solution, { [ds.ex]: today() }); ui.confirm = null; saveT(m.id, b.id); rerender(); return true; }
        case "ask": if (m && b) ask(m, b, ds.k, ""); return true;
        case "tutor-all": ui.tutorAll = ds.k; rerender(); return true;
        case "send-saved": if (m && b) sendSaved(m, b); return true;
        case "schedule-from": { const v = ($("#sched-from") || {}).value; if (!v) { showToast("Choose a start date"); return true; } const ds2 = nextStudyDates(v, (m.days || []).length || 3); (m.days || []).forEach((d, i) => { m.studyDays[d.d] = ds2[i]; }); m.datesSuggested = false; saveM(m.id); rerender(); return true; }
        case "propose": { ui.proposal = proposal(m, Number(ds.d), ds.kind); rerender(); return true; }
        case "apply-proposal": { const p = ui.proposal; if (p && p.apply) p.apply(); ui.proposal = null; ui.toast = "Change applied. Fixed dates were not moved."; rerender(); return true; }
        case "cancel-proposal": ui.proposal = null; rerender(); return true;
        case "rebuild-plan": { if (ui.confirm !== "rebuild:" + m.id) { ui.confirm = "rebuild:" + m.id; showToast("Press again to rebuild: block names may change, and your attempts stay saved."); return true; } const v = verRec(m); loadPages(v.fileId).then((pg) => { if (pg) { m.days = buildPlan(pg, m.title) || m.days; saveM(m.id); } ui.confirm = null; rerender(); }); return true; }
        case "save-page-text": { const ta = document.querySelector(`[data-paste-page="${ds.n}"]`); if (ta && ta.value.trim()) setPageText(m, Number(ds.n), ta.value.trim(), "pasted by you").then(() => { ui.toast = "Page text saved"; rerender(); }); return true; }
        case "ocr-page": ocrPage(m, Number(ds.n)); return true;
        case "del-mnote": m.notes.splice(Number(ds.i), 1); saveM(m.id); rerender(); return true;
        case "ask-archive-material": ui.confirm = "archive:" + ds.m; rerender(); return true;
        case "archive-material": m.archived = true; ui.confirm = null; ui.material = null; saveM(m.id); ui.toast = "Archived"; rerender(); return true;
        case "link-state": { m.links = m.links || {}; m.links[ds.b] = Object.assign({}, m.links[ds.b], { [ds.c]: ds.v }); saveM(m.id); rerender(); return true; }
        default: return false;
      }
    }
    function proposal(m, d, kind) {
      const day = m.days.find((x) => x.d === d);
      const cap = dayCapacity(m, day);
      const date = (m.studyDays || {})[d];
      if (kind === "extend") return { mid: m.id, text: `Extend your study time on ${fmt(date, { weekday: "long", day: "numeric", month: "short" })} by ${minsLabel(cap.short)} (to ${minsLabel(cap.free + cap.short)}). No other date changes.`, apply: () => { m.extend = Object.assign({}, m.extend, { [date]: Number((m.extend || {})[date] || 0) + cap.short }); saveM(m.id); } };
      if (kind === "later") {
        const blocksLeft = day.blocks.filter((b) => b.essential !== false && !blockIsDone(m, Object.assign({ day: d }, b)) && blockDate(m, day, b) === date);
        const last = blocksLeft[blocksLeft.length - 1];
        const lastDay = (m.studyDays || {})[m.days.length] || date;
        const to = nextStudyDates(addDays(lastDay > date ? lastDay : date, 1), 1)[0];
        return last ? { mid: m.id, text: `Move “${last.title}” (${last.mins} min) from ${fmt(date)} to ${fmt(to, { weekday: "long", day: "numeric", month: "short" })}, after the planned days. The rest of Day ${d} stays.`, apply: () => { m.moved = Object.assign({}, m.moved, { [last.id]: to }); saveM(m.id); } } : null;
      }
      if (kind === "personal") {
        const wn = Math.floor(daysBetween(PLAN.start, date) / 7) + 1;
        if (wn < 1 || wn > 52) return { mid: m.id, text: "That date is outside the personal programme, so there is no personal task to move." };
        const w = weekOf(wn);
        return { mid: m.id, text: `Set personal Week ${wn} (“${w.title}”) to “Spread the week”: its Problem and Assess parts move into next week. Nothing is marked done, and the deeper research plan is unchanged.`, apply: () => { PP().choices[w.id] = "spread"; ctx.saveProgress(); } };
      }
      if (kind === "move") {
        let to = addDays(date, 1);
        for (let i = 0; i < 14 && (fixedOn(to).length || routineMinsOn(to) === 0); i++) to = addDays(to, 1);
        return { mid: m.id, text: `Move Day ${d} from ${fmt(date, { weekday: "short", day: "numeric", month: "short" })} to ${fmt(to, { weekday: "long", day: "numeric", month: "short" })}. The Miva and application dates stay fixed.`, apply: () => { m.studyDays[d] = to; saveM(m.id); } };
      }
      return null;
    }
    function onChange(t) {
      const ds = t.dataset;
      if (ds.course) { CO()[ds.course] = ds.course === "manualWeek" ? Number(t.value) : t.value; if (ds.course === "manualWeek") CO().manualSetOn = today(); Store.save("course"); rerender(); return true; }
      if (ds.weekStatus) { CO().weekStatus = Object.assign({}, CO().weekStatus, { [ds.weekStatus]: t.value }); if (!t.value) delete CO().weekStatus[ds.weekStatus]; Store.save("course"); return true; }
      if (ds.mfield) { const [mid, k] = ds.mfield.split(":"); const m = M()[mid]; m[k] = k === "courseWeek" ? (t.value ? Number(t.value) : null) : t.value; saveM(mid); rerender(); return true; }
      if (ds.brange) {
        const [mid, bid, k] = ds.brange.split("|"); const m = M()[mid]; const b = blockOf(m, bid);
        const cur = rangeOf(m, b); const n = Math.max(1, Number(t.value) || cur[k]);
        const nr = Object.assign({}, cur, { [k]: n }); if (nr.to < nr.from) nr.to = nr.from;
        m.blockPages = Object.assign({}, m.blockPages, { [bid]: nr }); saveM(mid); rerender(); return true;
      }
      if (ds.mday) { const [mid, d] = ds.mday.split(":"); const m = M()[mid]; m.studyDays = Object.assign({}, m.studyDays, { [d]: t.value }); m.datesSuggested = false; saveM(mid); rerender(); return true; }
      if (ds.pageImage) {
        const [mid, n] = ds.pageImage.split(":");
        const f = t.files && t.files[0];
        if (f) { if (live.images && liveState(M()[mid]).ok) ocrPage(M()[mid], Number(n), f); else showToast("This view can't read images. Paste the page text instead; the image wasn't sent anywhere."); }
        t.value = ""; return true;
      }
      if (ds.askLine) { const [mid, bid] = ds.askLine.split("|"); const m = M()[mid]; const b = blockOf(m, bid); const L = lessonFor(m, b); const line = L && L.python && L.python.lines[Number(t.value)]; if (line) ask(m, b, "line", line[0]); t.value = ""; return true; }
      if (ds.contrib) {
        const c = (R().contributions || []).find((x) => x.id === ds.contrib);
        if (t.value === "done" && !c.attempt && !c.evidence) { showToast("“Done” needs an attempt or linked later work. Kept as it was."); rerender(); return true; }
        c.status = t.value; Store.save("research"); rerender(); return true;
      }
      if (ds.contribEv) { const c = (R().contributions || []).find((x) => x.id === ds.contribEv); c.evidence = t.value; if (t.value && c.status === "proposed") c.status = "attempted"; Store.save("research"); rerender(); return true; }
      return false;
    }
    let draftTimer, searchTimer;
    function onInput(t) {
      const ds = t.dataset;
      if (ds.tdraft) { const [mid, bid, k] = ds.tdraft.split("|"); const td = tdoc(mid, bid, true); td.draft = Object.assign({}, td.draft, { [k]: t.value }); clearTimeout(draftTimer); draftTimer = setTimeout(() => saveT(mid, bid), 400); return true; }
      if (ds.tclar) { const [mid, bid, k] = ds.tclar.split("|"); const td = tdoc(mid, bid, true); td.clarifyAns = Object.assign({}, td.clarifyAns, { [k]: t.value }); clearTimeout(draftTimer); draftTimer = setTimeout(() => saveT(mid, bid), 400); return true; }
      if (ds.matSearch) { ui.matQ = t.value; clearTimeout(searchTimer); searchTimer = setTimeout(() => { if (ui.matQ.trim().length >= 2) searchAll(ui.matQ.trim()); else { ui.searchHits = null; rerender(); const el = $("#mat-search"); if (el) el.focus(); } }, 350); return true; }
      return false;
    }
    function onSubmit(f, e) {
      const val = (k) => (f.elements[k] ? String(f.elements[k].value || "").trim() : "");
      if (f.id === "addmat-form") { addMaterial(f); return true; }
      if (f.id === "ask-form") { const m = M()[f.dataset.m]; const b = blockOf(m, f.dataset.b); const q = val("q"); if (q) ask(m, b, "free", q); return true; }
      if (f.id === "mnote-form") { const m = M()[f.dataset.m]; m.notes = [...(m.notes || []), { d: today(), page: val("page"), text: val("text") }]; saveM(m.id); rerender(); return true; }
      if (f.id === "finish-form") {
        const m = M()[f.dataset.m]; const b = blockOf(m, f.dataset.b);
        const td = tdoc(m.id, b.id, true);
        const start = ui.visit && ui.visit.key === tkey(m.id, b.id) ? ui.visit.start : 0;
        const programmes = [f.elements.pUnicorn && f.elements.pUnicorn.checked ? "unicorn" : null, f.elements.pPersonal && f.elements.pPersonal.checked ? "personal" : null].filter(Boolean);
        const contrib = val("contrib");
        const evidence = td.attempts.filter((a) => new Date(a.at).getTime() >= start).map((a) => a.id);
        saveSession({ visit: ui.visit ? ui.visit.id : newId(), date: today(), mins: Math.max(5, Number(val("mins")) || b.mins), did: `${m.title}: ${b.title}`, next: val("next"), block: `${m.id}:${b.id}`,
          links: { programmes: programmes.length ? programmes : ["personal"], roadmap: programmes.includes("personal") ? roadmapWeeksFor(m, b) : [], contribution: contrib || "" }, concepts: conceptsOfBlock(m, b), evidence, misconception: val("mis") });
        if (contrib) { const c = R().contributions.find((x) => x.id === contrib); if (c) { c.status = c.status === "done" ? "done" : "attempted"; c.lesson = `${m.id}:${b.id}`; c.attempt = evidence[evidence.length - 1] || c.attempt || ""; Store.save("research"); } }
        const key = `${m.id}:${b.id}`;
        if (f.elements.done.checked) { P().materials[key] = Object.assign({}, P().materials[key], { state: "done", doneOn: today() }); }
        else if (P().materials[key] && P().materials[key].state === "done") P().materials[key].state = "in-progress";
        const bl = blocksOf(m); const nx = bl[bl.findIndex((x) => x.id === b.id) + 1];
        const goNext = e && e.submitter && e.submitter.value === "next";
        if (f.elements.done.checked && nx) P().resume = { material: m.id, block: nx.id };
        ctx.saveProgress();
        const savedMins = Math.max(5, Number(val("mins")) || b.mins);
        const zt = zoned(new Date(), TZ);
        ui.saved = { key: tkey(m.id, b.id), at: `${zt.hour}:${zt.minute}`, mins: savedMins, done: f.elements.done.checked,
          progText: programmes.length > 1 ? "the Unicorn course and your personal programme" : programmes[0] === "unicorn" ? "the Unicorn course" : "your personal programme",
          nextId: nx ? nx.id : "", nextLabel: nx ? `${blockLabel(m, nx)}: ${nx.title}` : "" };
        ui.toast = `Session saved: ${savedMins} min, counted once${programmes.length > 1 ? " (both programmes)" : ""}.`;
        if (goNext && nx) { ui.visit = null; openLesson(m.id, nx.id); } else rerender();
        return true;
      }
      return false;
    }

    return {
      seedInto, vTraining, progStrip, resumeCard, resumeInfo, courseWeek, mastery, pendingOf, openLesson, addMaterialForm, contributionsHtml, studyConflicts,
      exportExtras, importExtras, courseEvidenceForWeek, sessionTotals, onClick, onChange, onInput, onSubmit, blocksOf, blockLabel, teaching,
      _test: { localMark, buildPlan, IDB, live },
    };
  };
})();
