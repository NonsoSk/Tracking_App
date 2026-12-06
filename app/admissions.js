/* Ẹhugbo AI Research Planner: admissions data.
 * Programme-level applications. A fact is "verified" only with an official URL and a date checked.
 * The automated check on 6 Dec 2026 could not open any mbzuai.ac.ae page (HTTP 403), so every
 * MBZUAI fact starts as "Needs verification". Confirm each one in a browser and record it in the app. */
(function () {
  const F = (k, label, lead, url) => ({ k, label, lead: lead || "", url, status: "needs-verification", checked: "" });
  const MSC = "https://mbzuai.ac.ae/academics/msc-programs";
  const ADM = "https://mbzuai.ac.ae/study/admission-process/";

  const PROGRAMMES = [
    {
      id: "mbzuai-msc-nlp-2027", primary: true,
      institution: "MBZUAI (Mohamed bin Zayed University of Artificial Intelligence)",
      name: "MSc in AI, Natural Language Processing (exact name to verify)",
      intake: "2027 intake (to verify)", tz: "Asia/Dubai", tzLabel: "UAE time",
      officialUrl: MSC,
      // The lead to verify, not a confirmed deadline: 15 Dec 2026, 5:00 p.m. UAE = 2:00 p.m. Lagos.
      deadline: { at: "2026-12-15T17:00:00+04:00", status: "needs-verification", note: "Lead to verify: 15 December 2026, 5:00 p.m. UAE time (2:00 p.m. in Nigeria).", url: MSC, checked: "" },
      facts: [
        F("name", "Programme name and concentration", "MSc with an NLP concentration (to confirm whether it is a separate MSc in NLP)", MSC),
        F("deadline", "Application deadline", "15 Dec 2026, 5:00 p.m. UAE (lead)", MSC),
        F("intake", "Intake and start date", "", ADM),
        F("requirements", "Minimum entry requirements (degree subject, grades)", "", ADM),
        F("expectedGrad", "Rules for applicants who have not yet graduated", "Matters because the Miva BSc is ongoing (expected 2027)", ADM),
        F("english", "English language requirement and waivers", "", ADM),
        F("references", "Number of references and how they are submitted", "", ADM),
        F("screening", "Screening, online assessment or interview", "", ADM),
        F("gre", "GRE or other tests", "", ADM),
        F("documents", "Required documents", "", ADM),
        F("fees", "Application fee and tuition", "", "https://mbzuai.ac.ae/admissions/"),
        F("funding", "Scholarship and funding", "", "https://mbzuai.ac.ae/admissions/"),
        F("statement", "Statement of purpose prompt and word limit", "", ADM),
      ],
    },
  ];

  // Editable sprint from Monday 7 Dec (personal dates, Lagos time). Subject to confirmed requirements.
  const T = (id, group, title, due, mins, detail) => ({ id, group, title, due, mins, detail });
  const SPRINT = [
    T("verify", "0. Verify", "Open the official MBZUAI pages and record each fact with its URL and today's date", "2026-12-07", 40, "Start with the deadline, the expected-graduation rule and the English requirement. Until then, all dates here are leads."),
    T("elig", "1. Eligibility", "Eligibility review against your ongoing BSc (Miva, expected 2027) and completed BA (2019)", "2026-12-07", 30, "Write down which degree the application is based on. Keep the BA and the BSc as separate qualifications."),
    T("transcript", "2. Documents", "Request the Miva transcript", "2026-12-08", 20, "Ask the registry how long it takes; note the date you asked."),
    T("egl", "2. Documents", "Request an expected-graduation letter from Miva", "2026-12-08", 20, "Only if the official rules accept one for applicants who have not graduated."),
    T("ba", "2. Documents", "Locate the BA Philosophy certificate and transcript (2019)", "2026-12-08", 20, ""),
    T("ref-consent", "3. Referees", "Ask 2–3 referees for consent first", "2026-12-08", 30, "Send a short ask; record each person's answer below. Never list someone who has not agreed."),
    T("ref-request", "3. Referees", "Send formal requests (portal or email) to the referees who agreed", "2026-12-09", 30, "Give them the deadline in their own time zone and a one-page summary of your work."),
    T("english", "4. English & screening", "Check whether you need an English test or qualify for a waiver", "2026-12-09", 30, ""),
    T("screening", "4. English & screening", "Check for screening tests or interviews and their dates", "2026-12-09", 20, ""),
    T("evidence", "5. Materials", "Gather project evidence: pilot protocol, seed phrases (no private data), code links", "2026-12-10", 60, "Use only real, finished items. Label proposed work as proposed."),
    T("cv", "5. Materials", "Update the CV (Admissions › CV)", "2026-12-10", 60, ""),
    T("sop-prompt", "5. Materials", "Record the exact statement prompt and word limit", "2026-12-07", 10, ""),
    T("sop-draft", "5. Materials", "Draft the statement of purpose", "2026-12-11", 120, ""),
    T("sop-review", "5. Materials", "Get one review of the statement and revise", "2026-12-12", 60, ""),
    T("prep", "5. Materials", "Submission prep: fill every portal field, upload documents, check names and dates", "2026-12-13", 90, ""),
    T("submit", "6. Submit", "Submit the application (tick only after you have actually submitted)", "2026-12-14", 30, "Then record the confirmation below. The app never marks this done for you."),
  ];

  const SOP_SECTIONS = [
    ["motivation", "Motivation", "Why multilingual NLP for low-resource Nigerian languages, and why now."],
    ["preparation", "Preparation", "Philosophy BA (2019), the ongoing Miva BSc in Data Science, data analysis, SQL, teaching and AI-output evaluation."],
    ["contribution", "Individual contribution", "What you personally did. Only real, finished work."],
    ["fit", "Research fit", "Which MBZUAI research areas and published work connect to yours (cite only papers you read)."],
    ["limitations", "Limitations and how you're addressing them", "e.g. Python is still at beginner level; the 52-week plan addresses it."],
    ["future", "Future direction", "The Ẹhugbo assistant and evaluation, and what an MSc would let you do."],
  ];

  window.ADMISSIONS = { PROGRAMMES, SPRINT, SOP_SECTIONS, checkedNote: "Automated check on 6 Dec 2026: every mbzuai.ac.ae page was blocked (HTTP 403). Nothing on this page is confirmed until you record it." };
})();
