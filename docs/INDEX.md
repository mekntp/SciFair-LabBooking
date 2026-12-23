# Documentation Index — AI-Agent Triage Guide (`v3.7.1`)

**Live Production (`/exec`):** `<PRODUCTION_EXEC_URL>` *(managed via `Backend!Config!WEBAPP_EXEC_URL`)*  
Start here before reading application source files. Pick the single document matching your task to minimize context usage.

---

## Active Document Directory

| File | Audience / Use Case | Read When You Need To… |
| :--- | :--- | :--- |
| [Project_Profile.md](Project_Profile.md) | Humans + Agents | Understand roles (**Admin** 12 tabs, **TA/LabTech** 10 tabs, **Teacher/HoD Observer** 5 tabs, **Student/Simulator** 4 tabs), workflows, status rules, and workspace boundaries. |
| [CODEBASE_MAP.md](CODEBASE_MAP.md) | Coding Agents | Find exact `.js`/`.html` module filenames, exported RPC endpoints, auth gatekeepers, and the 24-suite offline test layout. |
| [SCHEMA_CONTRACT.md](SCHEMA_CONTRACT.md) | Coding + QA Agents | Inspect Workbook A & Workbook B tab schemas (incl. **26-col `Backend!Queue` A–Z**, **12-col `Backend!Outbox` A–L**, **20-col `Backend!BookingOps` A–T**, **18-col `ChemicalPrepLog` A–R**, **5-col `Supervisors`**, **12-col `Logs`**, **8-col `TutorialStatus`**) and Google Doc placeholders. |
| [ERROR_CODES.md](ERROR_CODES.md) | Debugging Agents | Map backend error prefixes (`AUTH_DENIED`, `LOCK_TIMEOUT`, `CONFLICT_RELOAD`, `CONFLICT`, `NOT_FOUND`, `ASSIGNEE_MISMATCH`, `PREVIEW_STALE`, `VALIDATION_ERROR`, etc.) to `#appDialogModal` / `showToast()` behavior. |
| [RUNBOOK.md](RUNBOOK.md) | Owner + Release Agent | Execute local setup (`npm install`, `App_Script/.clasp.json.example`), `clasp push`, Script Properties setup, owner-managed triggers (`02_DatabaseService.js` → `menuInstallManagedTriggers()`), same-schema rollback, or `/exec` promotion. |
| [UAT_Checklist.md](UAT_Checklist.md) | Reviewer + QA | Verify deduplicated `UAT-01..UAT-106` manual/staging checks (using **ONLY** Row 34 `Dummy` / `Test`) before `/exec` release. |
| [Planning.md](Planning.md) | Issue Tracker | Track completed `v3.7.1` release (Batches 1–3) and the **Deferred `v3.8.0` Backlog**. |
| [DevLog.md](DevLog.md) | Engineering Log | Review architectural notes across `v3.2.5` -> `v3.7.1`. |
| [CHANGELOG.md](CHANGELOG.md) | Release History | Read chronologically ordered release notes. |
| [adr/](adr/0001-tutorial-status-sheet-persistence.md) | Architecture Decisions | Read why `Backend!TutorialStatus`, modular `07_BookingMutations` + `Script_*`, and Observer RBAC were chosen. |

---

## Historical / Superseded Plans (Reference Only)

| File | Status | Scope |
| :--- | :--- | :--- |
| [IMPLEMENTATION_PLAN_v3.4.md](IMPLEMENTATION_PLAN_v3.4.md) | Historical / Superseded | Completed Phases 0–4 plan (`v3.3.8` → `v3.7.0`). |
| [roadmap_v3_6_2_to_v3_7_0.md](roadmap_v3_6_2_to_v3_7_0.md) | Historical / Superseded | Completed `v3.6.2` → `v3.7.0` release roadmap. |
| [phase_based_implementation_plan_v3_6_2_to_v3_7_0.md](phase_based_implementation_plan_v3_6_2_to_v3_7_0.md) | Historical / Superseded | Completed `v3.6.2` → `v3.7.0` phase-based execution plan. |
