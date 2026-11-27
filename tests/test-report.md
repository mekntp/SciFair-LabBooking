# Verification & Test Report — Science Fair Lab Booking Portal (`v3.3.0c`)

**Branch:** `feat/v3.3`  
**Target Version (`00_Config.js` -> `APP_VERSION`):** `v3.3.0c`  
**Production Baseline (`/exec`, `@5`):** `v3.2.5`  
**Database Boundary:** Strictly internal between Student View Workbook (`STUDENT_SHEET_ID`) and TALT Backend Workbook (`BACKEND_SHEET_ID`).

---

## 1. Automated Verification Summary (Offline Node VM + Static Hygiene)

| Check / Suite | Command | Scope | Result | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Core Security & Allowlist** | `node test/run_tests.js` -> [core-security.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/core-security.test.js) | Fail-closed auth, exact `@domain` matching, RBAC, `ScriptLock`, formula sanitization, XSS, ScriptProperties & Stealth PIN, public allowlist | **14 / 14 passed** | Exit `0` |
| **Core Booking Workflow** | `node tests/gas-unit.test.js` ([booking-workflow.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/booking-workflow.test.js)) | `TC-BOOK-01..05` (`Dummy: Test` Thu P6/P8, Fri P6, per-slot stock, lead-time lock, Simulator period restrictions) | **5 / 5 passed** | Exit `0` |
| **`v3.1.0a` Features** | `node tests/gas-unit.test.js` ([v310-features.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/v310-features.test.js)) | `HoD` Teacher clearance boundary, template table cloning, Wed `P8 (30min)` tab title, Docs/email formatting, `resetProductionDatabase()` | **4 / 4 passed** | Exit `0` |
| **`v3.1.1a` Features** | `node tests/gas-unit.test.js` ([v311-features.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/v311-features.test.js)) | Supervisor `Title` formatting (`Mr.Mek`), `Thu, Nov-27` UI dates, Daily navigators, `tabId` IDs, Gmail alias sending, Dummy tab cleanup | **5 / 5 passed** | Exit `0` |
| **`v3.1.2a` -> `v3.2.0a` Features** | `node tests/gas-unit.test.js` ([v312-features.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/v312-features.test.js)) | OAuth scopes (`mail.google.com` + `gmail.send`), plain-text table sync & restore, 5-col Queue sorting, Logs filters/diff email, Student Clarification, iPad opener | **6 / 6 passed** | Exit `0` |
| **`v3.2.0a` – `v3.3.0a` Features** | `node tests/gas-unit.test.js` ([v320-features.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/v320-features.test.js)) | Gmail digest, Docs REST skip + `{{Supervisor}}` preserve, `#reviewBookingModal` `(N)` counts, `P8` Autoclave `[Prep]`/`[Clean up]`, GChat cards, `Unlimited` stock, Student Edit, `?bookingId=` deep-link, `TC-V330A-01..02` Tutorial engine | **10 / 10 passed** | Exit `0` |
| **Workflows E2E Simulation** | `node tests/gas-unit.test.js` ([workflows-e2e.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/workflows-e2e.test.js)) | `WF-01..WF-08` (submit, Autoclave rules, Approve, Clarify round-trip, Reject, Silent vs Diff Log Edit, Block Slots, Stealth PIN + Flush) | **8 / 8 passed** | Exit `0` |
| **Manifest OAuth Scope Parity** | `node tests/gas-unit.test.js` (`TC-OAUTH-009`) | Validates `appsscript.json` scopes against Spreadsheet, Document, Drive, Mail, ScriptApp & UrlFetch usage | **1 / 1 passed** | Exit `0` |
| **`v3.3.0b` Features & Refactor** | `node tests/gas-unit.test.js` ([v330-features.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/v330-features.test.js)) | `TC-V330B-01..06`: Observer RBAC (`Teacher`/`HoD`), UI Observer read-only + Teacher tour, Project Pill hidden in Staff/Observer & clickable in Student/Simulator, zero native `alert()`/`confirm()`, `showToast >= 7500ms` + `callServer` + `withButtonLock`, Book Again / Draft / Weekly Today & Your Team / Filter Count Pills / Room Util Stats, `apiRunInternalSheetAudit` | **6 / 6 passed** | Exit `0` |
| **Playwright E2E Syntax** | `node -c tests/e2e-ui.spec.js` | Syntax verification covering `TC-ONLINE-01..10` and opt-in `TC-BOOK-E2E-01..03` | **Syntax valid** | **Live `/dev` execution pending UAT** |
| **Static Hygiene & Manifest** | `JSON.parse` + `Select-String` scans | Valid `test-manifest.json`, zero retired `ApiClient` refs, zero executable `alert()`/`confirm()` in `.html`, zero raw sheet/doc IDs or Stealth PINs in `docs/` & `README.md`, zero CSS `uppercase` on Header/Footer acronym | **Clean** | Exit `0` |

**Total Offline Assertions Executed (`node tests/gas-unit.test.js`):** **59 / 59 passed (0 failures, 0 skipped)**.

---

## 2. Unexecuted Online / Staging Verification (Pending Live `/dev` UAT)
The live browser tests in [tests/e2e-ui.spec.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/e2e-ui.spec.js) (`TC-ONLINE-01..10` and opt-in `TC-BOOK-E2E-01..03`) were syntax-checked offline via `node -c tests/e2e-ui.spec.js` and **have not been executed online yet** against the `v3.3.0c` `/dev` deployment.

Run online QA against `/dev` after `clasp push --force`:
```powershell
$env:PORTAL_DEV_URL = "<WEBAPP_DEV_URL>"
npx playwright test tests/e2e-ui.spec.js
```
Complete [docs/UAT_Checklist.md](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/docs/UAT_Checklist.md) (`UAT-01..UAT-42`) before merging `feat/v3.3` into `main` or promoting Apps Script deployment `/exec`.
