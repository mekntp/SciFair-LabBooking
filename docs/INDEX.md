# Documentation Index — AI-Agent Triage Guide

Start here before reading application source files. Pick the single document matching your task to minimize context usage.

---

## Document Directory

| File | Audience / Use Case | Read When You Need To… |
| :--- | :--- | :--- |
| [Project_Profile.md](Project_Profile.md) | Humans + Agents | Understand roles (**Admin/TA/LabTech**, **Teacher/HoD Read-Only Observer**, **Student**, **Simulator**), workflows, status rules, and workspace boundaries. |
| [CODEBASE_MAP.md](CODEBASE_MAP.md) | Coding Agents | Find exact `.js`/`.html` module filenames, exported RPC endpoints, auth gatekeepers, and test runner layout. |
| [SCHEMA_CONTRACT.md](SCHEMA_CONTRACT.md) | Coding + QA Agents | Inspect Workbook A & Workbook B tab schemas (incl. **21-col Queue A–U**, **12-col Logs**, **8-col TutorialStatus**) and Google Doc placeholders. |
| [ERROR_CODES.md](ERROR_CODES.md) | Debugging Agents | Map backend error prefixes (`AUTH_DENIED`, `LOCK_TIMEOUT`, `VALIDATION_ERROR`, etc.) to `#appDialogModal` / `showToast()` behavior. |
| [RUNBOOK.md](RUNBOOK.md) | Owner + Release Agent | Execute initial setup, `clasp push`, Sheet restructure menus, `@5` rollback, or `main` merge & `/exec` promotion. |
| [UAT_Checklist.md](UAT_Checklist.md) | Reviewer + QA | Verify deduplicated `UAT-01..UAT-51` manual/staging checks before `/exec` release. |
| [Planning.md](Planning.md) | Issue Tracker | Track active release milestone (`feat/v3.3`) and remaining UAT/promotion steps. |
| [DevLog.md](DevLog.md) | Engineering Log | Review architectural notes across `v3.2.5` -> `v3.3.0a` -> `v3.3.0b` -> `v3.3.0c` -> `v3.3.1a` -> `v3.3.2a` -> `v3.3.3a` -> `v3.3.4a`. |
| [CHANGELOG.md](CHANGELOG.md) | Release History | Read chronologically ordered release notes. |
| [adr/](adr/0001-tutorial-status-sheet-persistence.md) | Architecture Decisions | Read why `Backend!TutorialStatus`, modular `07_BookingMutations` + `Script_*`, and Observer RBAC were chosen. |
