/* Ẹhugbo AI Research Planner: network data.
 * The directory lists only what the research check could confirm on 6 Dec 2026, each with its
 * source URL. People are listed for the work they verifiably published, not for a current
 * role unless that role was confirmed on their own or their institution's page. */
(function () {
  const CHECKED = "2026-12-06";

  const HELP = [
    { id: "pyml", t: "Python / ML engineering", q: "machine learning engineer Python", kw: ["python", "machine learning", "pytorch", "scikit"] },
    { id: "mnlp", t: "Multilingual NLP", q: "multilingual NLP", kw: ["multilingual", "cross-lingual", "nlp"] },
    { id: "lowres", t: "Low-resource languages", q: "low-resource African languages NLP", kw: ["low-resource", "african", "igbo", "yoruba", "hausa", "masakhane"] },
    { id: "asr", t: "Speech recognition (ASR)", q: "African languages speech recognition", kw: ["asr", "speech recognition", "speech"] },
    { id: "tts", t: "Text-to-speech (TTS)", q: "text-to-speech low-resource", kw: ["tts", "text-to-speech", "speech synthesis"] },
    { id: "llmeval", t: "LLM evaluation", q: "LLM evaluation benchmark", kw: ["evaluation", "benchmark", "llm-as-a-judge", "judge"] },
    { id: "dataset", t: "Dataset design", q: "dataset creation annotation African languages", kw: ["dataset", "corpus", "annotation", "benchmark"] },
    { id: "repro", t: "Reproducibility", q: "reproducibility NLP", kw: ["reproduc", "replication", "open source"] },
    { id: "grad", t: "Graduate research", q: "PhD MSc NLP advice", kw: ["phd", "msc", "graduate", "supervis"] },
  ];

  const REGIONS = [
    { id: "ng", t: "Nigeria", tz: "Africa/Lagos", q: "Nigeria" },
    { id: "af", t: "Africa (wider)", tz: "Africa/Johannesburg", q: "Africa" },
    { id: "uae", t: "UAE / MBZUAI", tz: "Asia/Dubai", q: "MBZUAI" },
    { id: "eu", t: "Europe", tz: "Europe/London", q: "Europe" },
    { id: "na", t: "North America", tz: "America/Toronto", q: "" },
    { id: "intl", t: "International / online", tz: "UTC", q: "" },
  ];

  const ROLES = [
    ["mentor", "Mentor"], ["peer", "Peer"], ["supervisor", "Potential supervisor"], ["language", "Language collaborator"], ["admissions", "Admissions contact"],
  ];

  // Verified on the source pages listed (6 Dec 2026). Join routes are as stated on those pages.
  const COMMUNITIES = [
    { id: "masakhane", t: "Masakhane", region: "af", help: ["lowres", "mnlp", "dataset"], url: "https://www.masakhane.io/", status: "verified", note: "Grassroots NLP community for African languages. Join via Slack, Google Groups/mailing list and weekly meetings." },
    { id: "indaba", t: "Deep Learning Indaba", region: "af", help: ["pyml", "grad"], url: "https://deeplearningindaba.com/", status: "verified", note: "Grassroots movement of African AI researchers; the 2027 Indaba is listed for South Africa." },
    { id: "lanfrica", t: "Lanfrica", region: "af", help: ["dataset", "lowres"], url: "https://lanfrica.com/", status: "verified", note: "Maps African language resources, datasets and models. Contact: the address published on its site." },
    { id: "igboapi", t: "IgboAPI (Nkọwa okwu)", region: "ng", help: ["lowres", "dataset", "asr"], url: "https://igboapi.com/", status: "verified", note: "Open-source Igbo language-technology platform; recruiting Igbo audio recorders and translators." },
    { id: "lelapa", t: "Lelapa AI", region: "af", help: ["asr", "mnlp"], url: "https://lelapa.ai/", status: "verified", note: "Company building resource-efficient language AI for African languages." },
    { id: "intron", t: "Intron", region: "af", help: ["asr"], url: "https://www.intron.io/", status: "verified", note: "African speech AI company (multilingual, code-switched speech)." },
    { id: "hausanlp", t: "HausaNLP", region: "ng", help: ["lowres", "dataset"], url: "https://hausanlp.github.io/", status: "needs-verification", note: "Could not be checked: the site redirects to hausanlp.org, which the checker could not reach." },
    { id: "dsn", t: "Data Science Nigeria", region: "ng", help: ["pyml", "grad"], url: "https://www.datasciencenigeria.org/", status: "needs-verification", note: "Could not be checked: the checker could not reach the site." },
    { id: "acl", t: "ACL Anthology (find authors through papers)", region: "intl", help: ["mnlp", "lowres", "llmeval", "repro"], url: "https://aclanthology.org/", status: "verified", note: "Use it to find the venue and authors of a paper before contacting anyone." },
  ];

  // People: the evidence is a verified paper or page. Affiliation is stated only where verified.
  const PEOPLE = [
    { id: "adelani", name: "David Ifeoluwa Adelani", role: "supervisor", region: "na", tz: "America/Toronto", help: ["lowres", "mnlp", "dataset", "llmeval"], affiliation: "McGill University and Mila (verified on his site and Mila profile)", source: "https://dadelani.github.io/", status: "verified",
      paper: "IrokoBench (NAACL 2025); MasakhaNER (TACL 2021)", why: "Leads widely used African-language benchmarks; his site says he is recruiting 1–2 PhD students for fall 2027 (multilinguality, post-training and VLMs for low-resource languages).", route: "His site says applications go through Mila's request-for-supervision process.", question: "For a dialect with no ISO code, such as Ẹhugbo (Afikpo), would you evaluate it as part of Igbo or separately?" },
    { id: "koto", name: "Fajri Koto", role: "supervisor", region: "uae", tz: "Asia/Dubai", help: ["mnlp", "llmeval", "dataset"], affiliation: "Needs verification (MBZUAI pages could not be read)", source: "https://arxiv.org/abs/2402.12840", status: "paper-verified",
      paper: "ArabicMMLU (Findings ACL 2024); IndoMMLU (EMNLP 2023)", why: "Culturally grounded, local-language benchmarks are the model for Companion A.", question: "When building a culturally grounded benchmark for a very small language, how many items did you find enough to show a meaningful difference?" },
    { id: "hli", name: "Haonan Li", role: "mentor", region: "uae", tz: "Asia/Dubai", help: ["mnlp", "llmeval"], affiliation: "Needs verification", source: "https://arxiv.org/abs/2305.15011", status: "paper-verified",
      paper: "Bactrian-X (2023); Do-Not-Answer (Findings EACL 2024)", why: "Multilingual instruction tuning with LoRA (relevant to Week 38).", question: "For a language with very few instruction examples, would you adapt with LoRA or rely on retrieval of reviewed replies?" },
    { id: "ywang", name: "Yuxia Wang", role: "mentor", region: "uae", tz: "Asia/Dubai", help: ["llmeval"], affiliation: "Needs verification", source: "https://arxiv.org/abs/2305.14902", status: "paper-verified",
      paper: "M4 (EACL 2024); Do-Not-Answer (Findings EACL 2024)", why: "LLM evaluation and detection (Companion B).", question: "How did you check that your evaluation labels were reliable before measuring detectors?" },
    { id: "olatunji", name: "Tobi Olatunji", role: "mentor", region: "af", tz: "Africa/Lagos", help: ["asr", "dataset"], affiliation: "Needs verification (personal site could not be read)", source: "https://arxiv.org/abs/2310.00274", status: "paper-verified",
      paper: "AfriSpeech-200 (TACL 2023)", why: "Pan-African accented speech dataset; relevant to the speech phase.", question: "For a pilot with 2–3 speakers, which ASR error analysis would be most informative?" },
    { id: "shmuhammad", name: "Shamsuddeen Hassan Muhammad", role: "mentor", region: "ng", tz: "Africa/Lagos", help: ["lowres", "dataset"], affiliation: "Needs verification (site could not be read)", source: "https://arxiv.org/abs/2302.08956", status: "paper-verified",
      paper: "AfriSenti (EMNLP 2023)", why: "Large community annotation project across African languages.", question: "How did you handle dialect and spelling variation when annotators disagreed?" },
    { id: "ezeani", name: "Ignatius Ezeani", role: "mentor", region: "eu", tz: "Europe/London", help: ["lowres", "mnlp"], affiliation: "Needs verification", source: "https://arxiv.org/abs/2004.00648", status: "paper-verified",
      paper: "Igbo–English Machine Translation: An Evaluation Benchmark (2020)", why: "Igbo NLP benchmark; dialect questions apply directly.", question: "Did dialectal Igbo (such as Afikpo) appear in your data, and how was it handled?" },
    { id: "uzor", name: "Blessing Ngozi Uzor", role: "peer", region: "intl", tz: "UTC", help: ["lowres", "llmeval"], affiliation: "Needs verification", source: "https://arxiv.org/abs/2610.35168", status: "paper-verified",
      paper: "Do Language Models Understand Igbo Culture? Beyond Multiple Choice (arXiv, Oct 2026)", why: "Very recent Igbo cultural evaluation work; the closest work to Companion A's extension.", question: "Would a small set of Ẹhugbo-specific items be a useful extension, or should it stay separate?" },
    { id: "tyen", name: "Gladys Tyen", role: "peer", region: "eu", tz: "Europe/London", help: ["llmeval"], affiliation: "Needs verification", source: "https://arxiv.org/abs/2311.08516", status: "paper-verified",
      paper: "LLMs cannot find reasoning errors, but can correct them given the error location (Findings ACL 2024)", why: "The nearest prior work for Companion B.", question: "Would you expect your findings to hold for short numeric explanations with a single planted error?" },
  ];

  // Outreach stages, in order. "Sent" for a stage is recorded separately from drafting or opening a link.
  const STAGES = [
    { id: "identified", t: "Identified" },
    { id: "paper", t: "Paper comment", follow: 0, tip: "Comment publicly on one specific result in their paper or post (no ask)." },
    { id: "connect", t: "Connection request", follow: 10, tip: "A short note that names one shared interest." },
    { id: "question", t: "One focused question", follow: 10, tip: "One technical question they can answer in two minutes." },
    { id: "pilot", t: "Pilot feedback request", follow: 10, tip: "Share a one-page pilot note; ask for one specific piece of feedback." },
    { id: "call", t: "Short call request", follow: 7, tip: "Only after a reply: 15 minutes, 2–3 slots in their time zone." },
    { id: "thanks", t: "Thank-you", follow: 0, tip: "Within 24 hours, naming the advice you will act on." },
    { id: "followup", t: "Follow-up", follow: 0, tip: "One polite follow-up, only if they allow it." },
    { id: "update", t: "Progress update", follow: 30, tip: "What you did with their advice, with a link." },
  ];
  const RELATION = [["none", "No reply yet"], ["replied", "Replied"], ["mentor", "Mentor"], ["peer", "Peer"], ["collaborator", "Collaborator"], ["declined", "Declined"], ["stop", "Asked for no further contact"]];

  // Fit criteria: transparent points, shown with the total. The user can override the total.
  const FIT = [
    { id: "topic", t: "Their published work overlaps your focus (per matching help area)", pts: 1, max: 3, auto: true },
    { id: "verified", t: "Identity and work verified from a source URL", pts: 1, auto: true },
    { id: "route", t: "A published contact route or instruction exists", pts: 1 },
    { id: "tz", t: "Working hours overlap with Lagos (±3 h)", pts: 1, auto: true },
    { id: "recent", t: "Active in the last 12 months (paper, repo or post)", pts: 1 },
    { id: "role", t: "Their role matches what you need from them", pts: 1 },
  ];

  const T = (id, stage, label, subject, body) => ({ id, stage, label, subject, body });
  const TEMPLATES = [
    T("paper", "paper", "Paper comment (public)", "", "Thank you for {paper}. The finding that [one specific result] stood out to me because I'm working on intent classification for Ẹhugbo (Afikpo), a dialect of Igbo. [One sentence on what you'll try because of it.]"),
    T("connect", "connect", "Connection request (≤300 characters)", "", "Hello {first}, I read {paper} and I'm starting a small project on Ẹhugbo (Afikpo Igbo) text assistants. I'd value following your work. No ask, just a connection. {me}"),
    T("question", "question", "One focused technical question", "Question about {paper}", "Dear {salutation},\n\nI'm {me}, a data-science student at Miva Open University working on a small Ẹhugbo (Afikpo Igbo) intent-classification pilot.\n\nIn {paper}, [specific detail]. My question: {question}\n\nA one-line answer would help me a lot. Thank you for your time.\n\nBest regards,\n{me}"),
    T("pilot", "pilot", "Pilot feedback request", "One-page pilot note: feedback on one point?", "Dear {salutation},\n\nThank you again for [earlier help]. I've written a one-page note on my pilot: {pilot}\n\nResult so far: [x/n, with the limitation].\n\nCould you tell me whether [one specific choice, e.g. splitting by speaker] is reasonable? Nothing more is needed.\n\nBest regards,\n{me}"),
    T("call", "call", "Short call request (after a reply)", "15 minutes on {topic}?", "Dear {salutation},\n\nThank you for your reply about {topic}. Would you have 15 minutes for a short call? I could do {slots} ({tz}). If email is easier, that's completely fine.\n\nBest regards,\n{me}"),
    T("thanks", "thanks", "Thank-you", "Thank you", "Dear {salutation},\n\nThank you for your time and your advice on [topic]. I'm going to [specific action] this week and will share what I find.\n\nBest regards,\n{me}"),
    T("followup", "followup", "One follow-up (only if allowed)", "Re: {lastSubject}", "Dear {salutation},\n\nA gentle follow-up on my note from {lastDate}. I understand you're busy, so no need to reply if it isn't a good time.\n\nBest regards,\n{me}"),
    T("update", "update", "Progress update", "Update: what I did with your advice", "Dear {salutation},\n\nA short update: following your advice on [topic], I [action]. Result: [x/n]. Link: {pilot}\n\nNext I'm planning to [next step]. Thank you again.\n\nBest regards,\n{me}"),
  ];

  // Search builders: no seniority filter, so professors and PIs are never hidden.
  const SOURCES = [
    { id: "acl", t: "ACL Anthology (via search)", url: (q) => `https://www.google.com/search?q=${encodeURIComponent("site:aclanthology.org " + q)}` },
    { id: "arxiv", t: "arXiv", url: (q) => `https://arxiv.org/search/?query=${encodeURIComponent(q)}&searchtype=all` },
    { id: "scholar", t: "Google Scholar", url: (q) => `https://scholar.google.com/scholar?q=${encodeURIComponent(q)}` },
    { id: "github", t: "GitHub repositories", url: (q) => `https://github.com/search?q=${encodeURIComponent(q)}&type=repositories` },
    { id: "hf", t: "Hugging Face models", url: (q) => `https://huggingface.co/models?search=${encodeURIComponent(q)}` },
    { id: "labs", t: "Lab and university pages", url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q + " lab members OR people")}` },
    { id: "linkedin", t: "LinkedIn people", url: (q) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}` },
  ];

  window.NETWORK = { checked: CHECKED, HELP, REGIONS, ROLES, COMMUNITIES, PEOPLE, STAGES, RELATION, FIT, TEMPLATES, SOURCES };
})();
