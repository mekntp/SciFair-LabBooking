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
| **`v3.3.1a`–`v3.3.4a` CLEAPSS Limits, Chem Prep, Hazcards, Cleanup & Lab Class Manager** | `setupLabInventoryColumns_()` (`Lab Inventory` G–M), `convertCleapssYearToMinGrade_()` (Col N → Col M menu), `hazcardUrl` rich-text link extraction, per-execution `openSpreadsheetCached_()`/`getStudentSS_()`/`getBackendSS_()`, single-pass `syncBookingDocTab_()`, batched Queue writes, unified helpers (`mapHeaderColumns_`, `deductSlotItemsFromMap_`, `assertItemsCategoryStock_`, `setModalDocLinkBtn`), **Booked Lab Class Slots Manager** (`apiManageLabClassBlock()`, `#bookedLabClassesSection`, `#labClassManageModal`, Daily View/Logs `BLK-` actions), full JSDoc/doc cleanup, `Backend!ChemicalPrepLog`, M/`% w/v` math & Batch Locking | **Done (Verified Offline + Live `/dev` Read-Only QA)** | `68/68` offline assertions (`TC-V332A-01`, `TC-V333A-01`, `TC-V334A-01`) + live `/dev` read-only QA (`226` items: `209` eq / `17` chem, `8` `BLK-` blocks, `0` JS errors) |
| **Final Sheet Check & `/exec` Promotion** | Add `Molar Mass` for `Copper(II) Sulfate` & `Potassium Nitrate` in `Student!Lab Inventory`, run **Convert CLEAPSS Year (Col N) → Min Grade (Col M)** (if needed) + **Initialize / Refresh Config & Stats Sheets**, re-verify **Internal Sheet Health Audit** (`5/5 OK`), merge `feat/v3.3` -> `main`, tag `v3.3.4`, promote `@5` -> `/exec` | **Pending Sheet Fix & Cutover** | Live `/dev` audit flagged only missing `Molar Mass` on `Copper(II) Sulfate` & `Potassium Nitrate` (`4/5 OK`, `1 WARN`) |

---

## Explicitly Deferred / Out of Scope for `v3.3.0`
- External / Nexus cross-project DB integration (Project 13 stays strictly isolated between `STUDENT_SHEET_ID` and `BACKEND_SHEET_ID`).
- `ScriptProperties` Config snapshot Tier-2 cache, `Temp` diff preview modal, client `localStorage` click leaderboard, Stealth JSON state dump, and Profile Verification modal.
