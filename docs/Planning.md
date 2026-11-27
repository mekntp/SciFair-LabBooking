# Planning & Release Issue Tracker

Active development branch: **`feat/v3.3`**  
Production baseline (`/exec`, `@5`): **`v3.2.5`**

---

## Current Milestone: `v3.3.0` (Onboarding, Modular Refactor, Observer RBAC & UX Polish)

| Track | Scope | Status | Verification |
| :--- | :--- | :--- | :--- |
| **Baseline Snapshot & Git** | Freeze `Archive/v3.2.5/`, stamp tag `v3.2.5` on `main`, branch `feat/v3.3` | **Done** | Verified tag `v3.2.5` on `origin/main` |
| **`v3.3.0a` Onboarding Tour** | Pattern A spotlight tour (`student` / `teacher` / `staff`), `Backend!TutorialStatus` persistence, `?` replay, Stealth reset | **Done** | Pushed to `/dev`; offline unit + integration tests pass |
| **`v3.3.0b` Refactor & Features** | Server split (`06_Router.js` + `07_BookingMutations.js`), client split (`Script_*` replacing `ApiClient.html`), Teacher/HoD Observer RBAC, hidden Staff/Observer Project Pill + interactive Student/Simulator dropdown, `#appDialogModal` + long-dwell `showToast()`, Book Again, Auto-Save Draft, Weekly `Today`/`Your Team`, Count Pills, Room Utilization Stats, Internal Sheet Health Audit (`apiRunInternalSheetAudit`) | **Done (Offline)** | Verified `59/59` assertions at `v3.3.0b`; Playwright syntax clean |
| **`v3.3.0c` AI-First Docs** | `README.md`, `docs/INDEX.md`, `Project_Profile.md`, `CODEBASE_MAP.md`, `SCHEMA_CONTRACT.md`, `ERROR_CODES.md`, `RUNBOOK.md`, `Planning.md`, `DevLog.md`, `CHANGELOG.md`, `UAT_Checklist.md`, `docs/adr/0001..0003`, `tests/test-manifest.json` | **Done** | Relative links, runbook alignment, and pre-release docs synced to `8105389` |
| **Live `/dev` UAT & Promotion** | Push `v3.3.0c` to `/dev`, run live `/dev` browser QA + [UAT_Checklist.md](UAT_Checklist.md), spot-check separate Teacher/HoD & Student logins, merge `feat/v3.3` -> `main`, tag `v3.3.0`, promote `@5` -> `/exec` | **Admin / Simulator / Dummy: Test Passed on `/dev`; Separate Logins & Pre-Cutover Config Pending** | Live `/dev` Admin/Simulator/`Dummy: Test` QA passed at `8105389` (`59/59` offline assertions + `0` console errors); awaiting separate Teacher/HoD + Student sign-in spot-check & Owner promotion approval |

---

## Explicitly Deferred / Out of Scope for `v3.3.0`
- External / Nexus cross-project DB integration (Project 13 stays strictly isolated between `STUDENT_SHEET_ID` and `BACKEND_SHEET_ID`).
- `ScriptProperties` Config snapshot Tier-2 cache, `Temp` diff preview modal, client `localStorage` click leaderboard, Stealth JSON state dump, and Profile Verification modal.
