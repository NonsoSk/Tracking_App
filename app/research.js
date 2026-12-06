/* Ẹhugbo AI Research Planner: topic taxonomy, project seeds, phrase seeds and the
 * verified-sources register (copied from research/verified_sources.json, checked 2026-12-06).
 * Every project starts as "proposed". Nothing here is a result. */
(function () {
  const CHECKED = "2026-12-06";

  // Transparent topic heuristics: a topic matches when one of its keywords appears in the text.
  const TAXONOMY = [
    { k: "ml", t: "Machine learning", syn: ["machine learning", "supervised", "classifier", "classification", "regression", "scikit", "knn", "model"] },
    { k: "nlp", t: "NLP", syn: ["nlp", "natural language", "text", "intent", "tokeni", "language model", "translation"] },
    { k: "mllm", t: "Multilingual LLMs", syn: ["multilingual", "llm", "large language", "low-resource", "low resource", "african language", "igbo", "ẹhugbo", "ehugbo", "yoruba", "hausa", "cross-lingual"] },
    { k: "speech", t: "Speech", syn: ["speech", "asr", "tts", "audio", "voice", "spoken", "whisper"] },
    { k: "data", t: "Dataset creation", syn: ["dataset", "corpus", "annotation", "data collection", "benchmark", "datasheet", "consent"] },
    { k: "humeval", t: "Human evaluation", syn: ["human evaluation", "annotator", "speaker review", "rating", "agreement", "llm-as-a-judge", "judge", "evaluation"] },
    { k: "stats", t: "Statistics", syn: ["statistic", "probability", "confidence interval", "bootstrap", "significance", "hypothesis", "excel", "data analysis"] },
    { k: "repro", t: "Reproducibility", syn: ["reproduc", "replicat", "seed", "open-source", "open source", "git", "documentation"] },
    { k: "swe", t: "Software engineering", syn: ["software", "python", "testing", "pytest", "deployment", "api", "sql", "github", "gradio"] },
  ];

  const STAGES = [
    ["idea", "Idea"], ["scoped", "Scoped"], ["pilot", "Pilot"], ["evaluated", "Evaluated"], ["documented", "Documented"], ["released", "Released"],
  ];

  const FIELDS = [
    ["question", "Research question"], ["prior", "Nearest prior work"], ["data", "Data source and licence"], ["baseline", "Baseline"],
    ["improvement", "Proposed improvement"], ["comparison", "Comparison method"], ["metrics", "Metrics (with denominators)"],
    ["errors", "Error categories"], ["resources", "Resources needed"], ["contribution", "My personal contribution"],
    ["findings", "Findings so far"], ["limitations", "Limitations"], ["pilotVsFull", "Pre-application pilot vs full work"], ["firstExperiment", "First credible experiment"],
  ];

  const PROJECTS = [
    {
      id: "flagship", kind: "Flagship", title: "Ẹhugbo text assistant: type in Ẹhugbo, get a reviewed reply in Ẹhugbo",
      stage: "idea",
      fields: {
        question: "With a small set of speaker-reviewed Ẹhugbo phrases, can an intent classifier choose an appropriate reviewed Ẹhugbo reply more reliably than prompting a general multilingual LLM?",
        prior: "IrokoBench (Adelani et al., NAACL 2025) and Igbo resources such as the Igbo–English MT benchmark (Ezeani et al., 2020) cover standard Igbo. Glottolog lists Afikpo (afik1238) as a dialect of Igbo with no ISO code of its own, and no Ẹhugbo-specific NLP resource was found on 6 Dec 2026.",
        data: "Phrases written or reviewed by consenting Ẹhugbo speakers. The licence and permission are recorded per phrase. Teaching examples are kept separate from reviewed data.",
        baseline: "1) A keyword rule baseline. 2) Zero-shot prompting of a multilingual LLM with a fixed, versioned prompt.",
        improvement: "A small supervised intent classifier (TF-IDF + logistic regression first) that returns only speaker-approved replies, and abstains when unsure.",
        comparison: "The same held-out reviewed phrases for every system, with paired comparison (McNemar or paired bootstrap) once there are enough items.",
        metrics: "Intent accuracy as x/n; macro-F1; abstention rate as x/n; reply appropriateness rated by speakers (x of n replies judged appropriate).",
        errors: "Spelling or tone-mark variants; code-switching with English or standard Igbo; unseen intents; wrong reply for the right intent.",
        resources: "Google Colab (free tier); 2–3 consenting speakers; a private data store; about 3 hours a week.",
        contribution: "Design, data collection protocol, code, evaluation and write-up (to be done by you).",
        findings: "", limitations: "Tiny data; few speakers; results won't generalise to all Ẹhugbo speakers; speech comes later.",
        pilotVsFull: "Pre-application pilot: 3 seed phrases plus a protocol and a rule baseline. Full work: weeks 26–47 of the plan.",
        firstExperiment: "Collect 30 reviewed phrases for 3 intents, split by speaker, and compare the rule baseline with TF-IDF + logistic regression. Report x/n per intent.",
      },
      milestones: [["Protocol and consent form written", "2027-01-17"], ["30 reviewed phrases", "2027-03-28"], ["Pilot note (weeks 31–32)", "2027-07-18"], ["Prototype (week 44)", "2027-10-10"], ["Speaker evaluation (week 47)", "2027-10-31"]],
    },
    {
      id: "compA", kind: "Companion A", title: "Reproduce part of a public multilingual-evaluation paper and extend it to Igbo/Ẹhugbo",
      stage: "idea",
      fields: {
        question: "Do the findings of a culturally grounded multilingual benchmark hold when a small Igbo, then Ẹhugbo, extension set is added?",
        prior: "Candidates (all verified on arXiv, 6 Dec 2026): IndoMMLU (Koto et al., EMNLP 2023, arXiv 2310.04928); ArabicMMLU (Koto et al., Findings ACL 2024, 2402.12840); Bactrian-X (Li, Koto et al., 2023, 2305.15011). Closest African work: IrokoBench (2406.03368) and the Igbo culture benchmark (Uzor et al., arXiv Oct 2026, 2610.35168). The authors' MBZUAI affiliation still needs checking on the paper PDFs, because MBZUAI pages could not be read.",
        data: "The paper's released data (check the licence) plus 20–40 new items you write with a speaker's review.",
        baseline: "The paper's reported numbers for the model(s) you can run.",
        improvement: "One extension: a small Igbo/Ẹhugbo item set in the same format.",
        comparison: "Reproduce a subset; report your numbers next to the paper's with the same prompt format; then report the extension set separately.",
        metrics: "Accuracy as x/n per subset; the gap from the reported numbers.",
        errors: "Format failures; cultural-knowledge errors; dialect-specific errors.",
        resources: "Colab; the released data; a small open model.", contribution: "Reproduction code, extension items and the analysis.",
        findings: "", limitations: "Only a subset is reproduced; the extension set is small.",
        pilotVsFull: "Pilot: run 50 items from the released set and record any differences from the paper. Full: weeks 36–40.",
        firstExperiment: "Pick one paper, run its evaluation script on 50 items with one open model, and log differences from the reported numbers (including failures).",
      },
      closest: "IrokoBench; Igbo culture benchmark (2610.35168)",
      newQuestion: "Do models that do well on standard-Igbo items handle Ẹhugbo (Afikpo) phrasing?",
      milestones: [["Paper chosen and licence checked", "2027-01-31"], ["50-item reproduction", "2027-08-15"], ["Extension set reviewed", "2027-09-12"]],
    },
    {
      id: "compB", kind: "Companion B", title: "Do LLM evaluators catch errors in short analytical explanations when the numbers are known?",
      stage: "idea",
      fields: {
        question: "Given short explanations of public numeric tables with known, planted errors, how often does an LLM judge detect the error, and how does that compare with a rule-based check and a human?",
        prior: "Tyen et al. (Findings ACL 2024, arXiv 2311.08516) found that LLMs cannot find reasoning errors but can correct them given the error location. ProcessBench (Zheng et al., ACL 2025, 2412.06559) covers identifying errors in maths reasoning. LLM-as-a-judge (Zheng et al., 2023, 2306.05685).",
        data: "Public tables only (record each source URL and licence). Explanations written by you, with error labels. No employer data or examples drawn from confidential work.",
        baseline: "A rule check that recomputes the numbers mentioned; plus your own labels.",
        improvement: "A judge prompt that asks for the specific claim and the recomputed value before giving a verdict.",
        comparison: "Same items, three detectors (rule, LLM judge, judge with recompute); swap the order to test position bias.",
        metrics: "Detection rate = caught planted errors / planted errors; false alarms / correct explanations; agreement with your labels.",
        errors: "Arithmetic errors; wrong comparisons; unsupported causal claims; unit or percentage confusions.",
        resources: "An API or open model; 40–60 hand-written items.",
        contribution: "Item design, labels, prompts, analysis.",
        findings: "", limitations: "Items are synthetic; a single annotator (you) at first.",
        pilotVsFull: "Pilot: 20 items with 10 planted errors. Full: weeks 37–40.",
        firstExperiment: "Write 20 explanations of one public table (10 with a planted error) and run one judge prompt twice with the order swapped. Report caught/10 and false alarms/10.",
      },
      closest: "Tyen et al. 2024; ProcessBench 2025",
      newQuestion: "Do the error-finding limits of LLMs also apply to short, numeric, data-analysis explanations, and does asking the judge to recompute values help?",
      milestones: [["Option chosen after comparison", "2027-01-24"], ["20-item pilot", "2027-08-29"], ["Write-up", "2027-10-03"]],
    },
  ];

  // Why Companion B, compared with alternatives (shown before recommending).
  const COMPANION_B_OPTIONS = [
    { id: "judge", title: "LLM evaluators on short analytical explanations (recommended)", fit: "Builds directly on your evaluation and data-analysis experience; feeds Week 37; cheap; public data only.", risk: "Synthetic items; must stay independent of employer work.", cost: "Low" },
    { id: "igbo-data", title: "Data efficiency of Igbo intent classifiers (how many examples are needed?)", fit: "Close to the flagship.", risk: "Overlaps the flagship, so less of a separate contribution; needs reviewed data first.", cost: "Medium" },
    { id: "asr", title: "ASR error analysis on accented African English or Igbo (e.g. with AfriSpeech-200)", fit: "Prepares the speech phase.", risk: "Heavier compute and audio handling; further from your current strengths.", cost: "High" },
  ];

  // Exact seed phrases. Provenance: entered by the planner owner. Status: teaching examples awaiting speaker review.
  const PHRASES = [
    { id: "ph-onwa", original: "Onwa bu egole", meaning: "How much is this one?", label: "asking_price", context: "Asking the price of a particular item, e.g. at a market.", provenance: "Entered by you (Dec 2026)", review: "unreviewed", permission: "private", kind: "teaching", notes: "" },
    { id: "ph-egole", original: "Egole bu ihe obu", meaning: "How much is it?", label: "asking_price", context: "General price question.", provenance: "Entered by you; spelling corrected by you (Dec 2026)", review: "unreviewed", permission: "private", kind: "teaching", notes: "Your corrected spelling. Keep it as the original; record any suggested variant separately.", history: [{ d: "2026-12-06", field: "spelling", from: "(earlier spelling not recorded)", to: "Egole bu ihe obu", note: "Your corrected spelling", source: "you" }] },
    { id: "ph-jokwa", original: "Jokwa", meaning: "Well done.", label: "praise", context: "Can be a greeting or praise depending on context; record which one each time it is used.", provenance: "Entered by you (Dec 2026)", review: "unreviewed", permission: "private", kind: "teaching", notes: "Greeting vs praise depends on context." },
  ];

  // Verified sources register (from research/verified_sources.json).
  const SOURCES = [
    { id: "paper-indommlu", t: "IndoMMLU (Koto et al., EMNLP 2023)", url: "https://arxiv.org/abs/2310.04928", status: "verified" },
    { id: "paper-arabicmmlu", t: "ArabicMMLU (Koto, Li, Shatnawi et al., Findings ACL 2024)", url: "https://arxiv.org/abs/2402.12840", status: "verified" },
    { id: "paper-bactrian-x", t: "Bactrian-X (Li, Koto, Wu et al., 2023)", url: "https://arxiv.org/abs/2305.15011", status: "verified" },
    { id: "paper-m4", t: "M4: machine-generated text detection (Wang, Mansurov, Ivanov et al., EACL 2024)", url: "https://arxiv.org/abs/2305.14902", status: "verified" },
    { id: "paper-do-not-answer", t: "Do-Not-Answer (Wang, Li, Han et al., Findings EACL 2024)", url: "https://arxiv.org/abs/2308.13387", status: "verified" },
    { id: "paper-masakhaner", t: "MasakhaNER (Adelani et al., TACL 2021)", url: "https://arxiv.org/abs/2103.11811", status: "verified" },
    { id: "paper-afrispeech-200", t: "AfriSpeech-200 (Olatunji et al., TACL 2023)", url: "https://arxiv.org/abs/2310.00274", status: "verified" },
    { id: "paper-irokobench", t: "IrokoBench (Adelani, Ojo, Azime et al., NAACL 2025)", url: "https://arxiv.org/abs/2406.03368", status: "verified" },
    { id: "paper-afrisenti", t: "AfriSenti (Muhammad et al., EMNLP 2023)", url: "https://arxiv.org/abs/2302.08956", status: "verified" },
    { id: "paper-igbo-english-mt", t: "Igbo–English MT benchmark (Ezeani et al., 2020)", url: "https://arxiv.org/abs/2004.00648", status: "verified" },
    { id: "paper-igbo-culture-2026", t: "Do Language Models Understand Igbo Culture? (Uzor et al., arXiv Oct 2026)", url: "https://arxiv.org/abs/2610.35168", status: "verified" },
    { id: "paper-llm-judge-reasoning-errors", t: "LLMs cannot find reasoning errors… (Tyen et al., Findings ACL 2024)", url: "https://arxiv.org/abs/2311.08516", status: "verified" },
    { id: "paper-processbench", t: "ProcessBench (Zheng et al., ACL 2025)", url: "https://arxiv.org/abs/2412.06559", status: "verified" },
    { id: "lang-glottolog-afikpo", t: "Glottolog: Afikpo, a dialect of Igbo (afik1238); no ISO code for the dialect", url: "https://glottolog.org/resource/languoid/id/afik1238", status: "verified" },
    { id: "lang-glottolog-igbo-parent", t: "Glottolog: Igbo (nucl1417), ISO 639-3 ibo", url: "https://glottolog.org/resource/languoid/id/nucl1417", status: "verified" },
    { id: "lang-wikipedia-ehugbo-town", t: "Wikipedia: Ehugbo (the town of Afikpo, Ebonyi State)", url: "https://en.wikipedia.org/wiki/Ehugbo", status: "verified" },
    { id: "lang-wikipedia-afikpo-north", t: "Wikipedia: Afikpo North (local language described as the “Ehugbo Language”)", url: "https://en.wikipedia.org/wiki/Afikpo", status: "verified" },
  ];

  window.RESEARCH = { checked: CHECKED, TAXONOMY, STAGES, FIELDS, PROJECTS, COMPANION_B_OPTIONS, PHRASES, SOURCES };
})();
