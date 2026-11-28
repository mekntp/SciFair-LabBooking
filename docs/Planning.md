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
| **`v3.3.1a`–`v3.3.3a` CLEAPSS Limits, Chem Prep, Hazcard Links & Cleanup** | `setupLabInventoryColumns_()` (`Lab Inventory` G–M), `convertCleapssYearToMinGrade_()` (Col N → Col M menu), `hazcardUrl` rich-text link extraction, `getLabInventoryList_(optStudentSS)` `openById` reuse, `Backend!ChemicalPrepLog`, M/`% w/v` conversion & ceiling validation, Grade/TT gating, non-hazardous `NaCl` lock, `"Ask the lab"`, deterministic apparatus checks, `#reviewBookingModal` `"Does the lab have?"` pills & dilution badge, Doc `Approved`-top sort, Staff **`Chemical Prep`** batch tally + flask splitter (`[10,100,250,500,1000]`) + Receipt Modal + Stats + `?` section help | **Done (Offline & Verified on `/dev`)** | Verified `66/66` offline assertions (`node tests/gas-unit.test.js`), Playwright syntax clean, and live `/dev` Online QA (`5/5` Stealth Health Audit `OK`) |
| **Inventory Completion & `/exec` Promotion** | Complete Chemical Inventory rows in `Student!Lab Inventory` (run `Convert CLEAPSS Year (Col N) → Min Grade (Col M)`), run final [UAT_Checklist.md](UAT_Checklist.md) spot-checks, merge `feat/v3.3` -> `main`, tag `v3.3.3`, promote `@5` -> `/exec` | **Pending Inventory Data & Cutover** | Codebase & docs cleaned up at `v3.3.3a`; awaiting final chemical inventory population |

---

## Explicitly Deferred / Out of Scope for `v3.3.0`
- External / Nexus cross-project DB integration (Project 13 stays strictly isolated between `STUDENT_SHEET_ID` and `BACKEND_SHEET_ID`).
- `ScriptProperties` Config snapshot Tier-2 cache, `Temp` diff preview modal, client `localStorage` click leaderboard, Stealth JSON state dump, and Profile Verification modal.
