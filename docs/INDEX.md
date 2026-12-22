# Documentation Index — AI-Agent Triage Guide (`v3.7.0` — LIVE on `/exec`)

**Live Production (`/exec`, deployed 2026-12-22):** `https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbwGzzeaCBXzcydiIvCFAotMVwQuW2VXzvj8wo8Amk4luneS34f7NkRb7ZOe8jCIxtr61A/exec`  
Start here before reading application source files. Pick the single document matching your task to minimize context usage.

---

## Document Directory

| File | Audience / Use Case | Read When You Need To… |
| :--- | :--- | :--- |
| [Project_Profile.md](Project_Profile.md) | Humans + Agents | Understand roles (**Admin/TA/LabTech**, **Teacher/HoD Read-Only Observer**, **Student**, **Simulator**), workflows, status rules, and workspace boundaries. |
| [CODEBASE_MAP.md](CODEBASE_MAP.md) | Coding Agents | Find exact `.js`/`.html` module filenames, exported RPC endpoints, auth gatekeepers, and test runner layout. |
| [SCHEMA_CONTRACT.md](SCHEMA_CONTRACT.md) | Coding + QA Agents | Inspect Workbook A & Workbook B tab schemas (incl. **26-col `Backend!Queue` A–Z**, **12-col `Backend!Outbox` A–L**, **20-col `Backend!BookingOps` A–T**, **18-col `ChemicalPrepLog`**, **12-col `Logs`**, **8-col `TutorialStatus`**) and Google Doc placeholders. |
| [ERROR_CODES.md](ERROR_CODES.md) | Debugging Agents | Map backend error prefixes (`AUTH_DENIED`, `LOCK_TIMEOUT`, `CONFLICT_RELOAD`, `CONFLICT`, `NOT_FOUND`, `ASSIGNEE_MISMATCH`, `PREVIEW_STALE`, `VALIDATION_ERROR`, etc.) to `#appDialogModal` / `showToast()` behavior. |
| [RUNBOOK.md](RUNBOOK.md) | Owner + Release Agent | Execute initial setup, `clasp push`, Sheet restructure menus, 6 managed triggers (`runNightlySelfAudit`, `drainOutbox`), `@5` rollback, or `main` merge & `/exec` promotion. |
| [UAT_Checklist.md](UAT_Checklist.md) | Reviewer + QA | Verify deduplicated `UAT-01..UAT-94` manual/staging checks (using Row 34 `Dummy` / `Test`) before `/exec` release. |
| [Planning.md](Planning.md) | Issue Tracker | Track completed `v3.7.0` Benchmark Release (Phases A–D) and live `/exec` production status. |
| [DevLog.md](DevLog.md) | Engineering Log | Review architectural notes across `v3.2.5` -> `v3.7.0` Benchmark Release. |
| [CHANGELOG.md](CHANGELOG.md) | Release History | Read chronologically ordered release notes. |
| [adr/](adr/0001-tutorial-status-sheet-persistence.md) | Architecture Decisions | Read why `Backend!TutorialStatus`, modular `07_BookingMutations` + `Script_*`, and Observer RBAC were chosen. |
