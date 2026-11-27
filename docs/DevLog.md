# Engineering DevLog — Lab Oops OS (Project 13)

Architectural notes, debugging lessons, and technical constraints recorded across `v3.2.5` -> `v3.3.0c`.

---

## 2026-11-27 — `v3.3.0c`: AI-First Documentation Consolidation & Version Alignment
- Replaced the 4 large space-named markdown files under `docs/` with concise topic-indexed files (`INDEX.md`, `Project_Profile.md`, `CODEBASE_MAP.md`, `SCHEMA_CONTRACT.md`, `ERROR_CODES.md`, `RUNBOOK.md`, `Planning.md`, `DevLog.md`, `CHANGELOG.md`, deduplicated `UAT_Checklist.md`, and 3 ADRs).
- Fixed duplicate UAT numbering (`UAT-25` and `UAT-27` collisions present in `v3.2.5` docs) into clean sequential `UAT-01..UAT-42`.
- Realigned Playwright `tests/e2e-ui.spec.js` and offline test version assertions dynamically against `APP_VERSION` in [00_Config.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/00_Config.js) (`v3.3.0c`) while updating [tests/test-manifest.json](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/test-manifest.json) away from retired `ApiClient.html`.

---

## 2026-11-27 — `v3.3.0b`: Modularization, Zero Native Dialogs & Harness Lessons
- **Server Split (`06_Router.js` -> `06_Router.js` + `07_BookingMutations.js`):** Extracted `executeRpc_()` to remove repeated try/catch boilerplate, `loadOwnedBookingRow_()` + `extractUniqueScheduleDates_()` + `formatCellDateIso_()` + `countApprovedRoomBookings_()` in `02_DatabaseService.js`, and `requireBookableAccess_()` in `01_AuthService.js`. Note: public non-`_` top-level GAS functions remain strictly bounded by the allowlist test in `tests/core-security.test.js`.
- **Client Split (`ApiClient.html` -> 4 `Script_*.html` modules):** Separated state/UI primitives (`Script_State.html`), calendars/my-bookings (`Script_CalendarViews.html`), booking form/draft/duplicate (`Script_BookingForm.html`), and staff queue/blocker/logs/stats (`Script_StaffWorkflows.html`). Zero native `alert()` / `confirm()` calls remain across `App_Script/*.html`.
- **Synchronous `withButtonLock()` Execution:** Kept `asyncFn()` executing synchronously before returning from `withButtonLock()` (`try { ... }` call stack) so `callServer()` fires synchronously on the user click stack and preserves existing sync spy test assumptions.
- **Hidden Tab Spotlight Pitfall Fix (`Script_Tutorial.html`):** Hidden tab panes (`#approveTab`, `#logsTab`, `#statsTab`) had previously risked skipping tutorial steps if paired with `requiresVisibleTarget: true`. Spotlight tracks now gate on visible nav buttons instead of hidden panes, reserving `requiresVisibleTarget: true` strictly for conditionally shown header targets like `#activeProjectBanner`.
- **Raw Inventory Validation Inside `apiRunInternalSheetAudit()`:** Audit checks raw numeric `Total Stock` values in `Lab Inventory` prior to `Math.max(0, num)` normalization so negative or corrupted stock cells are accurately flagged alongside `Projects<->Queue` and `Schedule<->Queue` mismatches.
- **Test DOM Fidelity (`tests/helpers/gas-sandbox.js`):** Normalized `Option(text, value)` in the Node DOM mock to coerce `value` to string matching browser HTML `<option>` behavior when `projectSelect` holds `0`-indexed numeric indices.

---

## 2026-11-27 — `v3.3.0a`: Role-Aware Onboarding Engine (`Backend!TutorialStatus`)
- Added Pattern A HUD spotlight guide (`Script_Tutorial.html`, `#btnOnboardingGuide`, `#onboarding-tutorial-overlay`, `#tutorial-hud-card`) with auto-flip geometry above/below target elements.
- Chose 1-row-per-user `Backend!TutorialStatus` persistence (see [ADR 0001](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/docs/adr/0001-tutorial-status-sheet-persistence.md)) paired with 6-hour RAM cache (`CacheService`), client `localStorage` quick cache, and deep-link `?bookingId=` auto-launch suppression so staff/student email links open straight to `#reviewBookingModal` / `#slotDetailModal`.

---

## 2026-11-27 — `v3.2.5`: Production Baseline Freeze & Branching Strategy
- Registered production Deployment `@5` `/exec` URL across `00_Config.js`, Stealth Gateway docs, and baseline archive `Archive/v3.2.5/`.
- Kept `Archive/v3.2.5/` strictly outside `App_Script/` because `App_Script/.clasp.json` has `"rootDir": "."` — placing backup `.js`/`.html` files inside `App_Script/` would cause `clasp push --force` to upload duplicate global symbols into Apps Script.
