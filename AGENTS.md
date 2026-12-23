# Instructions for coding agents (Codex and others)

Read `docs/CODEX_HANDOVER.md` in full before changing anything. It explains the IEFCL recruitment portal, its history,
architecture, security, limitations, and the plan for matching. Also read `CLAUDE.md` (the owner's open items) and
`README.md`.

Hard rules:

1. The owner's database holds real recruitment data. Never run `seed_demo` on it. Never commit or paste databases,
   workbooks, CVs, `media/`, backups, import reports, `.env` or logs. Use fictional data in a separate database
   (`SQLITE_PATH`, `MEDIA_DIR`, `SQLITE_TEST_PATH`) for development and tests.
2. Do not host this code on GitHub or any public service. It is a company application (see handover section 10).
3. Ask the owner before anything irreversible or outward-facing: moving real records, switching the team to a new
   deployment, paid services, deleting data, e-mailing real people, enabling AI on real CVs.
4. AI on real CVs only with `ANTHROPIC_API_KEY` (or another provider's key) **and** `AI_CV_PROCESSING_AUTHORISED=true`,
   after IEFCL's data-protection approval. Prefer on-premise models for CV content.
5. The owner is not a developer: plain language, Windows step-by-step instructions, one action per step.
6. Excel stays in use: never break the workbook link or overwrite what HR typed in the portal.
7. Run `python manage.py test` and add tests for every behaviour change.
