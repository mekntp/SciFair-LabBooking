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
| **`v3.3.5a`–`v3.3.5b` Bulk Logs, Display Names, Hazards Risk Table, Compact Logs & Tutorial Reset** | All `v3.3.5a` features (Booking Logs checkboxes/bulk actions without Bulk Approve, PIN edits/`BLK-` deletes, `#btnHeaderRefresh`, green pills, hidden Staff My Bookings, display names everywhere, unlisted item prompt + `Distilled water`=`BRING OWN`, green/pink availability, `EXPIRED`, 17 Subjects, TALT conflict hard-block, 3-line Space, JSON Export/Import, Book Again context) plus **`v3.3.5b`** (`"Hazards"`-suffixed 6 Risk Topics + subtitles/examples + `?` help, 2–3 line Booking Logs truncation + PIN-free `Details`/`Expand ↗` modal auto-scroll, `v3.3+` Student 7-step / Teacher 6-step / Staff 9-step tutorials + version-scoped `TutorialStatus` restart) | **Done (Verified Offline)** | `76/76` offline assertions + Audit Mode A (`v3.3.5b`) clean; live `/dev` `clasp push`, `menuApplyValidations` (`EXPIRED`) & `TEMPLATE_DOC_ID` `"Hazards"` Risk table check pending |
| **Final Sheet Check & `/exec` Promotion** | Add `Molar Mass` for `Copper(II) Sulfate` & `Potassium Nitrate` in `Student!Lab Inventory` (if remaining), run `menuApplyValidations` (to add `EXPIRED` to `Queue` Col L) + update `TEMPLATE_DOC_ID` Risk table Column 1 labels (`Chemical Hazards`..`Mechanical & Physical Hazards` + `{{#Risk1.1..6.2}}`), re-verify **Internal Sheet Health Audit** (`5/5 OK`), merge `feat/v3.3` -> `main`, promote `/exec` when approved | **Held (No Merge / No Deploy)** | User explicitly requested no merge and no production deployment yet |

---

## Explicitly Deferred / Out of Scope for `v3.3.0`
- External / Nexus cross-project DB integration (Project 13 stays strictly isolated between `STUDENT_SHEET_ID` and `BACKEND_SHEET_ID`).
- `ScriptProperties` Config snapshot Tier-2 cache, `Temp` diff preview modal, client `localStorage` click leaderboard, Stealth JSON state dump, and Profile Verification modal.
