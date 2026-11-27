# Verification & Test Report — Science Fair Lab Booking Portal (`v3.3.0c`)

**Branch:** `feat/v3.3` (verified at commit `810538909c8c63e608016c9f14359fa8456b12ff`)  
**Target Version (`00_Config.js` -> `APP_VERSION`):** `v3.3.0c`  
**Production Baseline (`/exec`, `@5`):** `v3.2.5`  
**Database Boundary:** Strictly internal between Student View Workbook (`STUDENT_SHEET_ID`) and TALT Backend Workbook (`BACKEND_SHEET_ID`).

---

## 1. Automated Verification Summary (Offline Node VM + Static Hygiene)

| Check / Suite | Command | Scope | Result | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Core Security & Allowlist** | `node test/run_tests.js` -> [core-security.test.js](core-security.test.js) | Fail-closed auth, exact `@domain` matching, RBAC, `ScriptLock`, formula sanitization, XSS, ScriptProperties & Stealth PIN, public allowlist | **14 / 14 passed** | Exit `0` |
| **Core Booking Workflow** | `node tests/gas-unit.test.js` ([booking-workflow.test.js](booking-workflow.test.js)) | `TC-BOOK-01..05` (`Dummy: Test` Thu P6/P8, Fri P6, per-slot stock, lead-time lock, Simulator period restrictions) | **5 / 5 passed** | Exit `0` |
| **`v3.1.0a` Features** | `node tests/gas-unit.test.js` ([v310-features.test.js](v310-features.test.js)) | `HoD` Teacher clearance boundary, template table cloning, Wed `P8 (30min)` tab title, Docs/email formatting, `resetProductionDatabase()` preserving Lab Class blocks | **4 / 4 passed** | Exit `0` |
| **`v3.1.1a` Features** | `node tests/gas-unit.test.js` ([v311-features.test.js](v311-features.test.js)) | Supervisor `Title` formatting (`Mr.Mek`), `Thu, Nov-27` UI dates, Daily navigators, `tabId` IDs, Gmail alias sending, Dummy tab cleanup | **5 / 5 passed** | Exit `0` |
| **`v3.1.2a` -> `v3.2.0a` Features** | `node tests/gas-unit.test.js` ([v312-features.test.js](v312-features.test.js)) | OAuth scopes (`mail.google.com` + `gmail.send`), plain-text table sync & restore, 5-col Queue sorting, Logs filters/diff email, Student Clarification, iPad opener | **6 / 6 passed** | Exit `0` |
| **`v3.2.0a` – `v3.3.0a` Features** | `node tests/gas-unit.test.js` ([v320-features.test.js](v320-features.test.js)) | Gmail digest, Docs REST skip + `{{Supervisor}}` preserve, `#reviewBookingModal` `(N)` counts, `P8` Autoclave `[Prep]`/`[Clean up]`, GChat cards, `Unlimited` stock, Student Edit, `?bookingId=` deep-link, `TC-V330A-01..02` Tutorial engine | **10 / 10 passed** | Exit `0` |
| **Workflows E2E Simulation** | `node tests/gas-unit.test.js` ([workflows-e2e.test.js](workflows-e2e.test.js)) | `WF-01..WF-08` (submit, Autoclave rules, Approve, Clarify round-trip, Reject, Silent vs Diff Log Edit, Block Slots, Stealth PIN + Flush) | **8 / 8 passed** | Exit `0` |
| **Manifest OAuth Scope Parity** | `node tests/gas-unit.test.js` (`TC-OAUTH-009`) | Validates `appsscript.json` scopes against Spreadsheet, Document, Drive, Mail, ScriptApp & UrlFetch usage | **1 / 1 passed** | Exit `0` |
| **`v3.3.0b` Features & Refactor** | `node tests/gas-unit.test.js` ([v330-features.test.js](v330-features.test.js)) | `TC-V330B-01..06`: Observer RBAC (`Teacher`/`HoD`), UI Observer read-only + Teacher tour, Project Pill hidden in Staff/Observer & clickable in Student/Simulator, zero native `alert()`/`confirm()`, `showToast >= 7500ms` + `callServer` + `withButtonLock`, Book Again Date/Period clear, Auto-Save Draft, Weekly Today/Your Team, Filter Count Pills, Room Util Stats, `apiRunInternalSheetAudit` | **6 / 6 passed** | Exit `0` |
| **Playwright E2E Syntax** | `node -c tests/e2e-ui.spec.js` | Syntax verification covering `TC-ONLINE-01..10` and opt-in `TC-BOOK-E2E-01..03` | **Syntax valid** | Exit `0` (`@playwright/test` CLI is not installed in workspace) |
| **Static Hygiene & Links** | `JSON.parse` + `git grep` + link checks | Valid `test-manifest.json` (`60` unique cases), zero `ApiClient` refs, zero local file-URI links, zero executable `alert()`/`confirm()` in `.html`, zero raw IDs/PINs in `docs/` & `README.md`, zero CSS `uppercase` on acronym | **Clean** | Exit `0` |

**Total Offline Assertions Executed (`node tests/gas-unit.test.js`):** **59 / 59 passed (0 failures, 0 skipped)**.

---

## 2. Live `/dev` Browser Verification (`@HEAD`, commit `8105389`)

Executed interactively via the non-Turbo browser QA session against `/dev` (`v3.3.0c`) under the Staff Admin / Simulator session using **`Dummy: Test`** only (**0 console errors**, **0 native OS `alert()`/`confirm()` popups**):
- **Staff Admin & Onboarding (`UAT-01`, `UAT-07`, `UAT-08`, `UAT-11`, `UAT-21`, `UAT-26`, `UAT-28`, `UAT-37`, `UAT-42`):** Verified `v3.3.0c` header/footer badges, 8 tabs, hidden Project Pill (`#activeProjectBanner`), 5-day Weekly View with `Today` highlight, Daily Room View 3-room matrix & `<`/`Today`/`>` navigators, 5-column Approval Queue, Booking Logs 6 status count pills, Stats 4 KPIs + Room Utilization + Top 5 Gear, Staff 7-step Onboarding tour, Stealth wrong-PIN error via `#appDialogModal`, PIN unlock + Reset Tutorial toast rendered visibly above Step 1 overlay (`z-index: 3200`), and **Run Internal Sheet Audit** (`Workbook Health: HEALTHY` — 9 tabs, 33 active projects, 41 dates, 208 inventory rows, 0 errors, 0 warnings).
- **Student Simulator, Interactive Project Pill & Mobile (`UAT-02`, `UAT-12`):** Verified `#studentSimBanner`, `#activeProjectBanner` + clickable 33-team `#activeProjectDropdown`, `?` Student Guide switch, `390x844` 2-row non-clipped header, and Simulator Exit restoring Admin view.
- **Sandbox `Dummy: Test` Full Lifecycle (`UAT-14..UAT-18`, `UAT-27`, `UAT-34`, `UAT-39..UAT-41`):** Verified Chemical `Solid` (`g`) vs `Liquid` (`mL` + conc), Autoclave P8 `#appDialogModal` block, Wed `P8 (30min)` `#wedP8ConfirmModal`, Auto-Save Draft persistence across reload & Clear Draft toast, submission `t.48km2p6yu3yr`, My Bookings 5 count pills, **Book Again** resetting `#dateSelect` / `#periodSelect` to `""` (`-- Select Date --` / `-- Select Period --`) and routing empty submit through `#appDialogModal` (`"Select Date & Period"`), Two-Step Clarify -> Student Resubmit -> Approve (`Chem Lab 2 · Mr.Mek`), and Student Cancel to `REJECTED` (releasing `Tue, Dec-01 P4`).

### Unexecuted / Pending Live Checks Before `/exec` Promotion
1. **Separate Real-Account Logins:** Live `Teacher`/`HoD` (`UAT-04`, `UAT-09` Observer matrix, `UAT-36` Teacher tour), separate real `Student` account (`UAT-05`), external personal Gmail whitelist staging deployment (`UAT-03`), and disallowed/unregistered account (`UAT-06`) require separate Google logins (`unit`-verified offline).
2. **Manual Interactive / Device Checks:** Desktop keyboard `Esc` inside the Apps Script subframe (`UAT-38` — blocked in Playwright by cross-origin frame boundary), iPadOS `googledocs://` smart opener (`UAT-10`), live Google Doc tab visual inspection (`UAT-20`), live `authorizeGmailAliasOnce()` / `sendDailyTaltDigest()` Editor checks (`UAT-24`), and intentionally skipped destructive Config/RoomBlocker/SoftCap/Chat-Ping live writes (`UAT-13`, `UAT-22`, `UAT-23`, `UAT-25`).
3. **Standalone Playwright CLI:** `@playwright/test` is not installed in this repo (`package.json` absent). If running externally against `/dev`:
   ```powershell
   $env:WEBAPP_DEV_URL = "<WEBAPP_DEV_URL>"
   $env:RUN_BOOKING_E2E = "1"   # Opt-in only; uses Dummy: Test + TEST_DOC_ID
   npx playwright test tests/e2e-ui.spec.js
   ```
4. **Pre-Cutover Cleanup:** Run `prepareDummyTestEnvironment()` or `resetProductionDatabase()` (which preserves Lab Class `BLK-` blocks) from the Apps Script Editor to remove the 4 `Dummy: Test` sandbox rows prior to `/exec` release.

Complete [UAT_Checklist.md](../docs/UAT_Checklist.md) (`UAT-01..UAT-42`) before merging `feat/v3.3` into `main` or promoting Apps Script deployment `/exec`.
