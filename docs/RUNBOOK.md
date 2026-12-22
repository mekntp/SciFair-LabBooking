# Operational Runbook — Setup, Deployment, Audits & Rollback (`v3.7.0`)

Applies to **Science Fair Lab Booking Portal** (Project 13, Lab Oops OS).  
Never commit `App_Script/.clasp.json`, real Google IDs, Stealth PINs, or webhook URLs into Git or `docs/`.

---

## 1. Local Dev Setup & Testing

```powershell
# 1. Configure clasp locally (copy template and insert <APPS_SCRIPT_PROJECT_ID>)
Copy-Item App_Script/.clasp.json.example App_Script/.clasp.json

# 2. Run all offline unit + integration + security tests
node tests/gas-unit.test.js

# 3. Check Playwright browser test syntax (before live /dev run)
node -c tests/e2e-ui.spec.js
```

### Live Playwright E2E Staging Run (`/dev`)
When executing live Playwright tests against `@HEAD` (`/dev`) *(requires `@playwright/test` installed externally; not bundled in this repo without `package.json`, or run live `/dev` browser QA interactively)*:
```powershell
$env:WEBAPP_DEV_URL = "<WEBAPP_DEV_URL>"
$env:RUN_BOOKING_E2E = "1"   # Opt-in only; uses Dummy: Test + TEST_DOC_ID
npx playwright test tests/e2e-ui.spec.js
```

---

## 2. One-Time Apps Script Properties & OAuth Authorization

Execute `setupScriptProperties_({...})` once from the bound Backend Apps Script Editor to populate `ScriptProperties`:
- `STUDENT_SHEET_ID` (`<STUDENT_WORKBOOK_ID>`)
- `BACKEND_SHEET_ID` (`<BACKEND_WORKBOOK_ID>`)
- `TEMPLATE_DOC_ID` (`<MASTER_TEMPLATE_DOC_ID>`)
- `TEST_DOC_ID` (`<TEST_SANDBOX_DOC_ID>`)
- `PROPOSAL_GENERATOR_SHEET_ID` (`<PROPOSAL_GENERATOR_ID>`)
- `WEBAPP_DEV_URL`, `SUPERADMIN_EMAIL`, `ADMIN_GATEWAY_PIN`, `SUPPORT_CONTACT_EMAIL`
- Optional webhook secret: `GCHAT_TALT_WEBHOOK_URL` (stored exclusively in `ScriptProperties` — never in `Backend!Config`)

Then hard-refresh the Apps Script Editor and run:
1. `authorizeGmailAliasOnce()` (in `05_NotificationService.js`) — grants `https://mail.google.com/` + `https://www.googleapis.com/auth/script.send_mail` for `talt.muids@mahidol.ac.th`. *(Note: `https://www.googleapis.com/auth/gmail.send` was removed from `appsscript.json` in `v3.4.0`; pushing/deploying `v3.4.0` triggers a one-time OAuth re-consent prompt for the script owner.)*
2. `testTaltChatWebhookOnce()` (in `05_NotificationService.js`) — verifies outgoing TALT Google Chat card delivery.

---

## 3. Spreadsheet Menu Operations (`⚙️ Lab Oops OS`)

In Workbook B (**TALT Backend**), open **⚙️ Lab Oops OS**:

| Menu Item | Backing Function | When to Run |
| :--- | :--- | :--- |
| **Initialize / Refresh Config & Stats Sheets** | `menuInitializeConfigSheet()` | After version bumps (`APP_VERSION`), ensuring `Config`, `Stats`, `TutorialStatus`, and `ChemicalPrepLog` exist and stay synced. |
| **Restructure Sheets & Migrate Headers** | `menuRestructureSheets()` | Schema upgrades (ensures 26-col `Queue A–Z` including automatic non-destructive Col Z `SyncStatus` header append, 12-col `Logs`, clears `Student!Schedule` G:H validations, and runs `setupLabInventoryColumns_()`). Note: `getValidatedQueueSheet_()` / `ensureBackendHeaders_()` also auto-appends the Col Z `SyncStatus` header non-destructively on the first Queue mutation without altering existing `A–Y` rows. |
| **Setup Lab Inventory Columns (CLEAPSS)** | `menuSetupLabInventoryColumns()` | Pre-Cutover Chemical Setup: non-destructively appends `Lab Inventory` cols G–M, backfills `-`, adds `M`/`% w/v`/`% v/v`/`-` and `10`/`11`/`12`/`TT`/`-` dropdowns, and ensures `Backend!ChemicalPrepLog`. |
| **Convert CLEAPSS Year (Col N) → Min Grade (Col M)** | `menuConvertCleapssYearToMinGrade()` | After pasting CLEAPSS standard year labels (`Y7`–`Y9`, `Y10`–`Y12`, `Y13`, `TT`) into `Lab Inventory` Col N: batch-converts them into MUIDS `Min Grade` (`10`, `11`, `12`, `TT`) in Col M while preserving blanks/`-`. |
| **Re-Populate Schedule from Temp** | `menuPopulateSchedule()` | After editing `Student!Temp` dates (requires Staff role; clears and rebuilds `Student!Schedule` directly—make a manual Drive backup beforehand if needed). Re-registers all 6 managed triggers: `onBackendEdit`, `hidePastWeekRows` (Sat 8 AM), `sendDailyTaltDigest` (Day A–E 6:45 AM), `drainOutbox` (every 1 minute), `reconcileOrphanDocTabs` (daily 2:00 AM), and `runNightlySelfAudit` (daily 3:00 AM). |
| **Re-Apply Data Validations** | `menuApplyValidations()` | Repairs dropdown validations on `Queue` & `Schedule` while keeping `Schedule` G:H unvalidated. (Note: `v3.4.3+` no longer runs `applyDataValidations_()` per booking/block write.) |
| **Flush RAM Cache** | `menuFlushAndSync()` | Immediately after manual `Config`, `TutorialStatus`, `Supervisors`, `Lab Inventory`, or `Projects` adjustments. |

### Outbox Background Sync, Nightly Self-Audit & Manual Recovery (`v3.4.3+` / `v3.6.2`)
- **1-Minute Managed Drain Trigger (`drainOutbox` in `02_DatabaseService.js`):** Registered by `setupTriggers_()` (via `menuPopulateSchedule()` in `02_DatabaseService.js`). Clamps batch size to `<= 10`, enforces a 30s `ScriptCache` throttle against console spam, claims `Backend!Outbox` (12 cols `A–L`, Col L = `PayloadJson`) jobs under a 5-minute lease, creates/syncs Google Doc tabs and dispatches emails/Chat outside `ScriptLock`, verifies `(JobId, Status=RUNNING, Attempts)` before finalizing, backs off `1 / 5 / 15 / 60` minutes on transient failures, and posts a Google Chat alert (`fields`/`buttons`) if a job becomes `DEAD` after 6 attempts.
- **Nightly Orphan-Tab Check (`reconcileOrphanDocTabs` in `02_DatabaseService.js`):** Runs daily at 2:00 AM (with 30s `ScriptCache` throttle) to re-enqueue `DOC_CREATE` / `DOC_SYNC` for any active booking stuck in `DOC:FAILED`, stale `DOC:PENDING`, missing `Booking Tab URL`, or missing `?tab=` ID (`resolveDocTabId_()`).
- **Nightly Sheet Self-Audit (`runNightlySelfAudit` in `06_Router.js`):** Runs daily at 3:00 AM (ignores external arguments, enforces 30s `ScriptCache` throttle + daily `LAST_NIGHTLY_AUDIT_DATE` dedupe). Silent on `HEALTHY`; posts a Google Chat `cardsV2` alert on `WARN` / `ERROR`.
- **Manual Retry Sync (Staff UI):** In **Approval Queue** or **Booking Logs**, any booking with `Doc pending` or `Doc sync failed` displays an inline **↻ Retry Sync** button (`apiRetryBookingSync`) that resets `SyncStatus` to `DOC:PENDING`, queues a fresh job, and immediately runs internal `drainOutbox_(3)`.

---

## 4. Pushing Code to `@HEAD` (`/dev`) vs Promoting `/exec`

- **Staging push (safe — does NOT affect live `/exec` users):**
  ```powershell
  Set-Location App_Script
  clasp push --force
  Set-Location ..
  ```
- **Pre-Promotion UAT & Audit:**
  1. Ensure **Setup Lab Inventory Columns (CLEAPSS)** (`menuSetupLabInventoryColumns()`) and **Convert CLEAPSS Year (Col N) → Min Grade (Col M)** (`menuConvertCleapssYearToMinGrade()`) have been run in **⚙️ Lab Oops OS** after completing CLEAPSS chemical metadata (`Formula`, `Molar Mass`, `Max Conc. Value/Unit`, `Stock Conc. Value/Unit`, `Min Grade`), Hazcard links, and Digital Balance / Volumetric Flask items in `Student!Lab Inventory`.
  2. Open `/dev` across Staff Admin, Viewing-as-Student Simulator, Teacher/HoD Read-Only Observer, and Student accounts (including testing `Booked Lab Class Slots` edit/release in Tab 5 and `Chemical Prep`).
  3. Open Stealth Admin Gateway (`Ctrl + Shift + Q`) -> run **Internal Sheet Health Audit** (`apiRunInternalSheetAudit()`).
  4. Complete [UAT_Checklist.md](UAT_Checklist.md) (`UAT-01..UAT-94`, using ONLY Workbook A → `Projects` Row 34 `Dummy` / `Test`).
  5. Ensure `Config!MIN_ADVANCE_BOOKING_DAYS` = `2` and `ENABLE_ADVANCE_LEAD_TIME_LOCK` = `true` for live cutover.
- **Production Promotion:**
  1. Merge `feat/v3.7-ux-overhaul` -> `main` (`git merge --no-ff feat/v3.7-ux-overhaul`) and stamp release tag `v3.7.0`.
  2. Apps Script Editor -> **Deploy -> Manage deployments -> Edit `@5` -> New version** (`Execute as: Me`; `Access: Anyone within Mahidol University` matching `appsscript.json`).

---

## 5. Rollback Procedure

1. **Cloud Web App Instant Rollback:** Apps Script Editor -> **Deploy -> Manage deployments -> Edit** -> revert active deployment back to Version **`@5` (`v3.2.5 Stable`)**:
   - Production `/exec`: `https://script.google.com/a/macros/mahidol.ac.th/s/<PRODUCTION_DEPLOYMENT_ID>/exec`
2. **Local Code Rollback:** `git checkout v3.2.5` or copy frozen snapshot from `Archive/v3.2.5/` before running `clasp push --force`.
3. **Spreadsheet Data Recovery:** Restore pre-cutover Google Drive copies of Student View & Backend workbooks.

---

## 6. End-of-Term Rollover & PDPA Archive Procedure (`v3.6.0` / `v3.6.2`, Admin-Only)

1. **Backup First:** Make a dated Google Drive copy of both Workbook A (`STUDENT_SHEET_ID`) and Workbook B (`BACKEND_SHEET_ID`).
2. **Open Calendar & Audit Tab:** Sign in as `Admin` (`nattapat.poo@mahidol.ac.th`) and open **Calendar & Audit** (`navCalendarBtn`).
3. **Preview Rollover:** In the **Term Rollover & PDPA Archive** panel, choose a past **Cutoff Date** (`yyyy-MM-dd`, strictly before today), keep **Redact Student Emails (PDPA)** checked (replaces archived `Member Emails`, `Members`, and Col U `Clarification Log` `answeredBy` emails with `[REDACTED_PDPA]`), and click **🔍 Preview Rollover** (`apiTermRolloverArchive({ mode: 'PREVIEW', ... })`). Active `BLK-` lab classes and non-terminal (`PENDING` / `NEEDS CLARIFICATION`) rows are automatically excluded.
4. **Confirm & Execute:** Verify the eligible row count, type the exact confirmation phrase `ARCHIVE_TERM`, and click **🗄️ Execute Archive Rollover**.
5. **Verify Audit Trail:** Confirm the new `Archive_<yyyyMMdd-HHmmss>` sheet exists in Workbook B (`BACKEND_SHEET_ID`), archived rows are removed from active `Queue`, matching `Outbox`/`BookingOps` rows are cleaned, affected `Student!Schedule` slots are rebuilt, and a `TERM_ROLLOVER_ARCHIVE` snapshot appears in `Backend!StaffActivityAudit`.
