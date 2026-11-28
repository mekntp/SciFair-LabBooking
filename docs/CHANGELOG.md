# Changelog — Science Fair Lab Booking Portal

All notable changes to Project 13 (**Lab Oops OS**) are documented chronologically below.

---

## [v3.3.3a] — 2026-11-28 *(On branch `feat/v3.3`, staging `/dev`)*
### Codebase & Documentation Cleanup and Optimization
- **Eliminated Redundant `openById` in `apiGetInitialAppData()` (`03_InventoryService.js`, `06_Router.js`):** Updated `getLabInventoryList_(optStudentSS)` to reuse the pre-opened `studentSS` handle from `apiGetInitialAppData()` and guarded `col.name >= 0` before reading rich-text Hazcard hyperlinks.
- **JSDoc & Documentation Sync (`Script_StaffWorkflows.html`, `README.md`, `docs/*`, `tests/test-manifest.json`):** Added `renderChemNameWithHazcard` to `@exports`, documented `hazcardUrl` rich-text link extraction and `CLEAPSS Year` Col N support in [SCHEMA_CONTRACT.md](SCHEMA_CONTRACT.md), and aligned version badges/headers across `App_Script/`, `docs/`, and `tests/` to `v3.3.3a`.

---

## [v3.3.2a] — 2026-11-28 *(On branch `feat/v3.3`, staging `/dev`)*
### CLEAPSS Year → MUIDS Min Grade Menu Converter
- **Sheets Menu Converter (`00_Config.js`, `02_DatabaseService.js`):** Added `parseCleapssYearToMinGrade_()`, `convertCleapssYearToMinGrade_()`, and **⚙️ Lab Oops OS -> Convert CLEAPSS Year (Col N) → Min Grade (Col M)** (`menuConvertCleapssYearToMinGrade()`). Converts UK CLEAPSS year labels in `Student!Lab Inventory` Column N (`Y7`–`Y9` → `10`, `Y10`–`Y12` → `11`, `Y13` → `12`, `TT` → `TT`, stripping parentheses/whitespace) into MUIDS `Min Grade` in Column M while safely skipping blank/`-` cells.
- **Version Sync & Unit Test (`tests/v331-features.test.js`, `tests/core-security.test.js`):** Bumped `APP_VERSION` and client fallbacks to `v3.3.2a`, allowlisted `menuConvertCleapssYearToMinGrade`, and added `TC-V332A-01`.

---

## [v3.3.1a] — 2026-11-28 *(On branch `feat/v3.3`, verified offline)*
### CLEAPSS Chemical Limits, Deterministic Apparatus Checks & Chemical Preparation Workflow
- **Non-Destructive Inventory Schema & `ChemicalPrepLog` (`00_Config.js`, `02_DatabaseService.js`):** Added `setupLabInventoryColumns_()` (`menuSetupLabInventoryColumns` + `restructureSheetsSchema_()`) appending optional CLEAPSS columns G–M (`Formula`, `Molar Mass`, `Max Conc. Value`, `Max Conc. Unit`, `Stock Conc. Value`, `Stock Conc. Unit`, `Min Grade`), backfilling `-` defaults, applying dropdown validations (`M`/`% w/v`/`% v/v`/`-`, `10`/`11`/`12`/`TT`/`-`), and initializing 14-col `Backend!ChemicalPrepLog` (also cleared cleanly on `resetProductionDatabase()`).
- **CLEAPSS Math, Grade/TT Gating & Privacy Barrier (`03_InventoryService.js`, `06_Router.js`, `07_BookingMutations.js`):** Standardized `%` as `% w/v` ($C_{\%\text{w/v}} = C_{\text{M}} \times \text{MM} / 10$), validated `0 < Desired Conc <= Max Conc` and Grade (`10`/`11`/`12`/`TT`), locked non-hazardous solids to `Solid` (`g`), admitted custom `"Ask the lab"` items while releasing `Declined`/`Bring own` holds, and stripped `stockConcValue`/`stockConcUnit` for non-staff callers.
- **Booking Form UX, Apparatus Warnings & `?` Section Help (`BookingForm.html`, `Script_BookingForm.html`, `Script_Tutorial.html`):** Renamed `"From Lab?"` options to `"No, Bring your own"` and `"Ask the lab"` (stored internally as `'Yes'`), added reactive M / `% w/v` inputs with inline error locking on `#submitBtn`, non-blocking `#appDialogModal` apparatus checks (`Condition A` Prep Solids, `Condition B` Solution Dilution), and ephemeral section-level `?` triggers.
- **TALT Review Modal, Doc Top-Sort & Staff `Chemical Prep` (`04_DocService.js`, `Modals.html`, `ChemicalPrep.html`, `Script_StaffWorkflows.html`, `StatsAndLogs.html`):** Sorted `Approved` items above `Pending`/`Bring own`/`Declined` in Google Docs without leaking TALT calculations; added `"Does the lab have?"` `Yes`/`No` pills synced with item approval and TALT dilution badges inside `#reviewBookingModal`; built `#chemPrepTab` with multi-group tallying, `[10, 100, 250, 500, 1000]` mL volumetric flask splitting (`>1000 mL` multi-flask split), `PENDING` forecast toggle, authoritative `apiSubmitChemicalPrepBatch()` batch locking, `#chemPrepReceiptModal`, and `#chemPrepStatsBox`.

---

## [v3.3.0c] — 2026-11-27 *(On branch `feat/v3.3`, staging `/dev`)*
### Documentation, Manifest, Production Reset & Live `/dev` QA Fixes
- Fixed **Book Again** & Reset Tutorial UX discovered during live `/dev` E2E verification (`de52d24`, `8105389`): `populateBookingDateDropdown(true)` + `duplicateBookingToForm()` reset `#dateSelect` and `#periodSelect` to empty defaults (`-- Select Date --` / `-- Select Period --`), removed HTML5 `required` on `#dateSelect`/`#periodSelect` so empty submissions route through `#appDialogModal` (`"Select Date & Period"`), and raised `.toast-container` `z-index` to `3200` with explicit toast feedback in `resetMyTutorialFromStealth()`.
- Updated `resetProductionDatabase()` ([99_ProductionReset.js](../App_Script/99_ProductionReset.js), `TC-V310-06`) to clear all student booking rows, non-block `Logs`, `Stats`, and leftover `Dummy: Test` Doc tabs while **preserving active Lab Class blocks (`UNAVAILABLE (Lab Class)` / `BLK-*`)** across both `Backend!Queue` and rebuilt `Student!Schedule`.
- Replaced 4 legacy space-named documentation files in `docs/` with AI-agent-first single-context markdown files (`README.md`, `docs/INDEX.md`, `docs/Project_Profile.md`, `docs/CODEBASE_MAP.md`, `docs/SCHEMA_CONTRACT.md`, `docs/ERROR_CODES.md`, `docs/RUNBOOK.md`, `docs/Planning.md`, `docs/DevLog.md`, `docs/CHANGELOG.md`, `docs/UAT_Checklist.md`, and `docs/adr/0001..0003`).
- Deduplicated UAT IDs into sequential `UAT-01..UAT-42` covering both legacy invariants and all `v3.3.0a`/`v3.3.0b` upgrades.
- Updated `tests/test-manifest.json` references from retired `ApiClient.html` to `Script_State.html` / `Script_CalendarViews.html` / `Script_BookingForm.html` / `Script_StaffWorkflows.html` + `07_BookingMutations.js` and documented `TC-V330B-01..06` & `TC-ONLINE-08..10`.

---

## [v3.3.0b] — 2026-11-27 *(On branch `feat/v3.3`, verified offline)*
### Architecture & Modularization
- Split monolithic `ApiClient.html` into 4 focused modules (`Script_State.html`, `Script_CalendarViews.html`, `Script_BookingForm.html`, `Script_StaffWorkflows.html`) loaded cleanly alongside `Script_Tutorial.html`; deleted `ApiClient.html`.
- Split `06_Router.js` by moving all write RPC mutations (`apiSubmitStudentBooking`, `apiBlockLabClassSlots`, `apiProcessTaltDecision`, `apiUpdateBookingFromLog`, `apiSubmitStudentClarification`, `apiStudentCancelBooking`, `apiStudentUpdateBooking`, `apiCleanupDummyTestData`) into [07_BookingMutations.js](../App_Script/07_BookingMutations.js) with shared `executeRpc_()` error handling and extracted database helpers in `02_DatabaseService.js`.
- Consolidated 7 duplicated Node VM sheet/harness setups into [tests/helpers/gas-sandbox.js](../tests/helpers/gas-sandbox.js) and merged `test/run_tests.js` into [tests/core-security.test.js](../tests/core-security.test.js).

### RBAC, UI/UX & Reliability Upgrades
- **Teacher / HoD Read-Only Observer RBAC (`01_AuthService.js`, `06_Router.js`, `07_BookingMutations.js`):** Permitted `Teacher` and `HoD` accounts to view **Weekly View**, **Daily View**, **Approval Queue** (`View Details`), **Booking Logs** (`View Details`), and **Stats**, while hiding mutating tabs (`Lab Booking Form`, `My Bookings`, `Block Out Lab Class`) and blocking all write/admin RPCs server-side via `requireBookableAccess_()` & `requireStaffAccess_()` (`AUTH_DENIED`).
- **Context-Aware Project Pill & Switcher Dropdown (`Header.html`, `Script_State.html`):** Hidden `#activeProjectPillWrap` in Staff Admin Mode and Teacher/HoD Observer Mode; visible for Students and Staff in **`Viewing as Student`** Simulator Mode with a click-to-open group selector dropdown (`#activeProjectDropdown`).
- **Zero Native OS Dialogs + Long-Dwell Toasts (`Modals.html`, `Script_State.html`):** Eliminated all browser `alert()` / `confirm()` calls across `.html` files. Added `#appDialogModal` (`showAlertModal` / `showConfirmModal` + `Esc` close), Promise `callServer()` + `withButtonLock()` safety watchdog, and long-dwell `showToast()` (`9000ms` default, `>= 7500ms` floor, hover-pause, tap-hold, full word-wrap).
- **Productivity & Analytics Features:** Added **Book Again / Duplicate** (`duplicateBookingToForm`), debounced `localStorage` **Auto-Save Form Draft**, **Weekly View** `Today` & `Your Team` visual highlights, clickable filter count pills (`All (N)`, `Pending (N)`, etc.) on **My Bookings** & **Booking Logs**, **Stats** Room Utilization & Top 5 Requested Gear cards, explicit exitable Student Simulator banner, Staff-isolated Stealth Admin Gateway, 2-row responsive mobile header (`<= 640px`), and read-only **Internal Sheet Health Audit** (`apiRunInternalSheetAudit()`).

---

## [v3.3.0a] — 2026-11-27 *(On branch `feat/v3.3`, pushed to `/dev`)*
- Added Pattern A HUD spotlight onboarding tutorial (`Script_Tutorial.html`, `#btnOnboardingGuide` circled `?` header trigger, `#onboarding-tutorial-overlay`, `#tutorial-hud-card`) with 3 role tracks (`student`, `teacher`, `staff`), `Viewing as Student` perspective switching, and deep-link `?bookingId=` auto-start suppression.
- Added 8-column `Backend!TutorialStatus` persistence with 6h RAM cache, fail-closed `apiMarkTutorialStatus()` RPC, and Stealth Gateway **Reset My Tutorial** button.

---

## [v3.2.5] — 2026-11-27 *(Production Baseline `/exec` `@5`, Git Tag `v3.2.5`)*
- Promoted cumulative `v3.2.1a`–`v3.2.4c` features to production `/exec` (`@5`: `https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbzWaa1ez665BHL-stpSRCr1vyV3Sk2WqX9b69mrQaq136OCmsmT3nUd7t5irH9ZSsSyiQ/exec`) and created frozen local snapshot `Archive/v3.2.5/`.

---

## [v3.2.4a–c] — 2026-11-27
- Fixed student **My Bookings** rendering and `?bookingId=` deep-link auto-open in `initForm()`.
- Added `parseInventoryStock_()` supporting `Unlimited` / `N/A` / `-` / `∞` / blank stock items while keeping numeric `0` blocked; hardened `apiUpdateBookingFromLog()` 12-col audit logging and formula sanitization.

## [v3.2.3a–b] — 2026-11-27
- Added TALT Google Chat Space webhook `cardsV2` rich multi-link notifications (`apiAdminSaveGChatWebhook`, `apiAdminTestGChatWebhook`) with `talt.muids@mahidol.ac.th` email restricted to the 7:00 AM Daily Digest.

## [v3.2.1a–v3.2.2d] — 2026-11-26
- Added Portal Card `?bookingId=` deep links, Student **My Bookings** view with pre-filled Edit & Cancel (`apiStudentUpdateBooking`, `apiStudentCancelBooking`), Mon–Fri weekly Room Blocker grid, row-split Doc & UI clarification tables, and colored item approval dropdowns.

## [v3.2.0a] — 2026-11-25
- Added full-scope `https://mail.google.com/` + `gmail.send` alias delivery (`authorizeGmailAliasOnce()` + `gas-gmail-alias-sender`), plain-text sorted Doc tables (`From Lab?`, preserved green `#188038` `{{Supervisor}}`), 21-col `Queue A–U`, 5-col Approval Queue opening `#reviewBookingModal` with Two-Step Clarify Mode, 2-col Doc `Clarification_Table`, and `P8` Autoclave block + `[Prep]`/`[Clean up]` purpose pills.

## [v3.1.0a–v3.1.2a] — 2026-11-25
- Adopted Google Doc `tabId` as canonical `Booking ID`, `Title+Name` supervisors (`Mr.Mek`), `Booking Logs` & `Stats` split with inline Editor diff emails, `"Thu, Nov-27"` frontend dates, Wed `P8 (30min)` acknowledgment modal, iPadOS `googledocs://` opener, CSS `subgrid` Weekly alignment, Docs API v1 + Drive v3 silent permissions, and isolated `Dummy: Test` cleanup.

## [v1.0–v3.0.2b] — 2026-11-22 – 2026-11-25
- Progressed from initial two-workbook prototype (`v1.0`–`v2.4.0b`) through fail-closed active-user auth, `ScriptLock`, formula sanitization, `Stats` telemetry, `ScriptProperties` externalization, and server-side Stealth PIN verification (`v3.0.2`).
