# Operational Runbook — Setup, Deployment, Audits & Rollback (`v3.7.2c`)

Applies to **Science Fair Lab Booking Portal** (Project 13, Lab Oops OS).  
Never commit `App_Script/.clasp.json`, `.clasprc.json`, `.env`, real Google IDs, personal emails, Stealth PINs, live `/exec` URLs, or webhook URLs into Git or `docs/`.

---

## 0. Local Tooling Requirement
- **Node.js:** Requires `>=20.0.0 <23.0.0` (enforced in `package.json` `engines.node`).

## 1. Local Dev Setup & Testing

```powershell
# 1. Install dev dependencies (ESLint, Playwright, GAS types)
npm install

# 2. Configure clasp locally (copy template and insert YOUR_APPS_SCRIPT_ID_HERE)
Copy-Item App_Script/.clasp.json.example App_Script/.clasp.json

# 3. Run all 24 offline unit + integration + security tests
npm test
# or: node tests/gas-unit.test.js

# 4. Run ESLint and check Playwright browser test syntax
npm run lint
node --check tests/e2e-ui.spec.js
```

### Live Playwright E2E Staging Run (`/dev`)
Install Chromium once via `npx playwright install chromium`, then execute against `@HEAD` (`/dev`) using **ONLY** Workbook A → `Projects` Row 34 (`Dummy` / `Test`):
```powershell
npx playwright install chromium
$env:WEBAPP_DEV_URL = "<DEV_URL>"
$env:E2E_TEST_DOC_URL = "<TEST_SANDBOX_DOC_URL>"   # Optional: verifies Doc tab links
$env:RUN_BOOKING_E2E = "1"                         # Opt-in only; requires Script Property ENABLE_DESTRUCTIVE_OPS=true for pre-test cleanup
npx playwright test tests/e2e-ui.spec.js
```

---

## 2. One-Time Apps Script Properties, Triggers & OAuth Authorization

> **Apps Script Editor Note:** Functions ending in `_` (such as `setupScriptProperties_()` in `00_Config.js`) are private helpers and **cannot** be selected from the Apps Script Editor **Run** dropdown. Always set Script Properties directly in the Apps Script Editor via **Project Settings (⚙️) → Script Properties → Edit script properties** (or via a public non-underscored wrapper if present).

Populate the following keys in **Project Settings → Script Properties**:
- `STUDENT_SHEET_ID` (`<STUDENT_WORKBOOK_ID>`)
- `BACKEND_SHEET_ID` (`<BACKEND_WORKBOOK_ID>`)
- `TEMPLATE_DOC_ID` (`<MASTER_TEMPLATE_DOC_ID>`)
- `TEST_DOC_ID` (`<TEST_SANDBOX_DOC_ID>`)
- `PROPOSAL_GENERATOR_SHEET_ID` (`<PROPOSAL_GENERATOR_ID>`)
- `WEBAPP_DEV_URL` (`<DEV_URL>`), `SUPERADMIN_EMAIL` (`<SUPERADMIN_EMAIL>`), `ADMIN_GATEWAY_PIN`, `SUPPORT_CONTACT_EMAIL`
- Optional webhook secret: `GCHAT_TALT_WEBHOOK_URL` (stored exclusively in `ScriptProperties` — never in `Backend!Config`)
- Staging/dev only (omit or keep `false` in production): `ENABLE_DESTRUCTIVE_OPS`

Then hard-refresh the Apps Script Editor (signed in as the **single deploying owner account**) and run these public functions:
1. `05_NotificationService.js` → `authorizeGmailAliasOnce()` — grants `https://mail.google.com/` + `https://www.googleapis.com/auth/script.send_mail` for `talt.muids@mahidol.ac.th`. *(Note: `https://www.googleapis.com/auth/gmail.send` was removed from `appsscript.json` in `v3.4.0`.)*
2. `05_NotificationService.js` → `testTaltChatWebhookOnce()` — verifies outgoing TALT Google Chat card delivery.
3. `02_DatabaseService.js` → `menuInstallManagedTriggers()` — installs all 6 owner-managed triggers (`onBackendEdit`, `hidePastWeekRows`, `sendDailyTaltDigest`, `drainOutbox`, `reconcileOrphanDocTabs`, `runNightlySelfAudit`) under the single deploying owner account so triggers never duplicate across staff accounts.

---

## 3. Spreadsheet Menu Operations (`⚙️ Lab Oops OS`)

In Workbook B (**TALT Backend**), open **⚙️ Lab Oops OS**:

| Menu Item | Backing Function | When to Run |
| :--- | :--- | :--- |
| **Initialize / Refresh Config & Stats Sheets** | `00_Config.js` → `menuInitializeConfigSheet()` | After version bumps (`APP_VERSION`), ensuring `Config`, `Stats`, `TutorialStatus`, and `ChemicalPrepLog` exist and stay synced. |
| **Restructure Sheets & Migrate Headers** | `menuRestructureSheets()` | Schema upgrades (ensures 26-col `Queue A–Z` including automatic non-destructive Col Z `SyncStatus` header append, 12-col `Logs`, clears `Student!Schedule` G:H validations, and runs `setupLabInventoryColumns_()`). Note: `getValidatedQueueSheet_()` / `ensureBackendHeaders_()` also auto-appends the Col Z `SyncStatus` header non-destructively on the first Queue mutation without altering existing `A–Y` rows. |
| **Setup Lab Inventory Columns (CLEAPSS)** | `menuSetupLabInventoryColumns()` | Pre-Cutover Chemical Setup: non-destructively appends `Lab Inventory` cols G–M, backfills `-`, adds `M`/`% w/v`/`% v/v`/`-` and `10`/`11`/`12`/`TT`/`-` dropdowns, and ensures `Backend!ChemicalPrepLog`. |
| **Convert CLEAPSS Year (Col N) → Min Grade (Col M)** | `menuConvertCleapssYearToMinGrade()` | After pasting CLEAPSS standard year labels (`Y7`–`Y9`, `Y10`–`Y12`, `Y13`, `TT`) into `Lab Inventory` Col N: batch-converts them into MUIDS `Min Grade` (`10`, `11`, `12`, `TT`) in Col M while preserving blanks/`-`. |
| **Re-Populate Schedule from Temp** | `02_DatabaseService.js` → `menuPopulateSchedule()` | After editing `Student!Temp` dates (requires Staff role; clears and rebuilds `Student!Schedule` directly—make a manual Drive backup beforehand if needed). Does **not** install triggers; run `02_DatabaseService.js` → `menuInstallManagedTriggers()` separately to register all 6 managed triggers: `onBackendEdit`, `hidePastWeekRows` (Sat 8 AM), `sendDailyTaltDigest` (Day A–E 6:45 AM), `drainOutbox` (every 5 minutes), `reconcileOrphanDocTabs` (daily 2:00 AM), and `runNightlySelfAudit` (daily 3:00 AM). |
| **Re-Apply Data Validations** | `menuApplyValidations()` | Repairs dropdown validations on `Queue` & `Schedule` while keeping `Schedule` G:H unvalidated. (Note: `v3.4.3+` no longer runs `applyDataValidations_()` per booking/block write.) |
| **Flush RAM Cache** | `menuFlushAndSync()` | Immediately after manual `Config`, `TutorialStatus`, `Supervisors`, `Lab Inventory`, or `Projects` adjustments. |

### Outbox Background Sync, Nightly Self-Audit & Manual Recovery (`v3.4.3+` / `v3.6.2`)
- **5-Minute Managed Drain Trigger (`drainOutbox` in `02_DatabaseService.js`):** Registered by `setupTriggers_()` (via `02_DatabaseService.js` → `menuInstallManagedTriggers()`). Clamps batch size to `<= 10`, short-circuits idle ticks via the `OUTBOX_HAS_WORK` `ScriptCache` dirty flag, enforces a 30s `ScriptCache` throttle against console spam, claims `Backend!Outbox` (12 cols `A–L`, Col L = `PayloadJson`) jobs under a 5-minute lease, creates/syncs Google Doc tabs and dispatches emails/Chat outside `ScriptLock`, verifies `(JobId, Status=RUNNING, Attempts)` before finalizing, backs off `1 / 5 / 15 / 60` minutes on transient failures, and posts a Google Chat alert (`fields`/`buttons`) if a job becomes `DEAD` after 6 attempts.
- **Nightly Orphan-Tab Check (`reconcileOrphanDocTabs` in `02_DatabaseService.js`):** Runs daily at 2:00 AM (with 30s `ScriptCache` throttle) to re-enqueue `DOC_CREATE` / `DOC_SYNC` for any active booking stuck in `DOC:FAILED`, stale `DOC:PENDING`, missing `Booking Tab URL`, or missing `?tab=` ID (`resolveDocTabId_()`).
- **Nightly Sheet Self-Audit (`runNightlySelfAudit` in `06_Router.js`):** Runs daily at 3:00 AM (ignores external arguments, enforces 30s `ScriptCache` throttle + daily `LAST_NIGHTLY_AUDIT_DATE` dedupe). Silent on `HEALTHY`; posts a Google Chat `cardsV2` alert on `WARN` / `ERROR`.
- **Manual Retry Sync (Staff UI):** In **Approval Queue** or **Booking Logs**, any booking with `Doc pending` or `Doc sync failed` displays an inline **↻ Retry Sync** button (`apiRetryBookingSync`) that resets `SyncStatus` to `DOC:PENDING`, queues a fresh job, and immediately runs internal `drainOutbox_(3)`.

---

## 4. Pushing Code to `@HEAD` (`/dev`) vs Promoting `/exec`

> **⚠️ `@HEAD` Trigger & Staging Isolation Warning:** All 6 installable triggers (`onBackendEdit`, `hidePastWeekRows`, `sendDailyTaltDigest`, `drainOutbox`, `reconcileOrphanDocTabs`, `runNightlySelfAudit`) execute against `@HEAD` — **not** the pinned `/exec` version. When running `ENABLE_DESTRUCTIVE_OPS=true` or `/dev` E2E verification, use a **cloned staging Apps Script project and staging workbooks** to prevent unintended mutations against live production data.

## Owner Transfer, Dedicated Service Account & Secret Rotation
- **`USER_DEPLOYING` & OAuth Blast Radius:** The web app executes as the deploying owner (`USER_DEPLOYING`) with broad scopes including `https://mail.google.com/` and `https://www.googleapis.com/auth/drive`. Use a dedicated departmental service account (not a personal staff account) for long-term ownership.
- **Single Trigger-Owner Audit:** Before transferring ownership, delete all existing installable triggers on the departing account and run `02_DatabaseService.js` → `menuInstallManagedTriggers()` under the new owner account only.
- **Gmail Alias Re-Authorization:** After ownership transfer, configure the Send-As alias in Gmail Settings on the new owner account and run `05_NotificationService.js` → `authorizeGmailAliasOnce()` (Admin-only; returns masked status).
- **Secret Rotation:** Rotate `ADMIN_GATEWAY_PIN` and `GCHAT_TALT_WEBHOOK_URL` in **Project Settings → Script Properties** whenever staff leave or credentials may have been exposed. Never store `SUPERADMIN_EMAIL` in `Backend!Config`.
- **`DEAD` Outbox Job Remediation:** Inspect `Backend!Outbox` rows with `STATUS = DEAD`, fix the root cause (e.g., invalid Doc URL or missing Drive share), reset `STATUS` to `PENDING` and `ATTEMPTS` to `0`, and run `02_DatabaseService.js` → `drainOutbox()` or wait for the next 5-minute trigger tick.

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
  4. Complete [UAT_Checklist.md](UAT_Checklist.md) (using **ONLY** Workbook A → `Projects` Row 34 `Dummy` / `Test`).
  5. Ensure `Config!MIN_ADVANCE_BOOKING_DAYS` = `2`, `ENABLE_ADVANCE_LEAD_TIME_LOCK` = `true`, and `ScriptProperties!ENABLE_DESTRUCTIVE_OPS` is unset/`false` for live cutover.
- **Production Promotion (Deployment ID vs. Version Number):**
  - **Deployment ID** is the permanent identifier in the live `/exec` URL (`<PRODUCTION_EXEC_URL>`, stored in `Backend!Config!WEBAPP_EXEC_URL` and managed by the deploying owner account). Never create a second competing `/exec` deployment unless intentionally rotating URLs.
  - **Apps Script Version Number** (e.g. `@12`, `@13`) is an immutable code snapshot attached to that Deployment ID.
  1. Merge the release branch into `main` and tag `v3.7.1`.
  2. Apps Script Editor -> **Deploy -> Manage deployments -> Edit the sole live `/exec` deployment -> Version: New version** (`Execute as: Me`; `Access: Anyone within Mahidol University` matching `appsscript.json`).
  3. Confirm `Backend!Config!WEBAPP_EXEC_URL` matches `<PRODUCTION_EXEC_URL>` and run `00_Config.js` → `menuInitializeConfigSheet()` to sync `APP_VERSION`.

---

## 5. Rollback Procedure (Same-Schema vs. Cross-Schema)

1. **Safe Same-Schema Instant Rollback (`v3.7.1` → prior `v3.7.0` / `v3.6.2`):**
   - Apps Script Editor -> **Deploy -> Manage deployments -> Edit the live `/exec` deployment** (`<PRODUCTION_EXEC_URL>`) -> switch **Version** back to the prior `v3.7.0` (or `v3.6.2`) version number. Because `v3.6.2`–`v3.7.1` share the same 26-column `Queue` (`A–Z`), 12-column `Outbox` (`A–L`), and 20-column `BookingOps` (`A–T`) schema, no sheet restore is required.
2. **Cross-Schema Rollback Warning (Reverting to `v3.2.5` or earlier):**
   - **Do NOT** simply point the live deployment back to a legacy `v3.2.5` version against a live `v3.7.x` workbook — `v3.2.5` predates the 26-column `Queue` (`A–Z`), `Outbox`, and `BookingOps` schema. Reverting across the `v3.2.5` → `v3.7.x` schema boundary requires restoring both Workbook A (`STUDENT_SHEET_ID`) and Workbook B (`BACKEND_SHEET_ID`) from pre-cutover Google Drive backup snapshots alongside restoring `Archive/v3.2.5/`.
3. **Local Code Rollback:** `git checkout <release-tag>` before running `clasp push --force`.

---

## 6. End-of-Term Rollover & PDPA Archive Procedure (`v3.6.0` / `v3.7.1`, Admin-Only)

1. **Backup First:** Make a dated Google Drive copy of both Workbook A (`STUDENT_SHEET_ID`) and Workbook B (`BACKEND_SHEET_ID`).
2. **Open Calendar & Audit Tab:** Sign in as `Admin` (`<ADMIN_EMAIL>`) and open **Calendar & Audit** (`navCalendarBtn`).
3. **Preview Rollover:** In the **Term Rollover & PDPA Archive** panel, choose a past **Cutoff Date** (`yyyy-MM-dd`, strictly before today), keep **Redact Student Emails (PDPA)** checked (replaces archived `Member Emails`, `Members`, and Col U `Clarification Log` `answeredBy` emails with `[REDACTED_PDPA]`), and click **🔍 Preview Rollover** (`apiTermRolloverArchive({ mode: 'PREVIEW', ... })`). Active `BLK-` lab classes and non-terminal (`PENDING` / `NEEDS CLARIFICATION`) rows are automatically excluded.
4. **Confirm & Execute:** Verify the eligible row count, type the exact confirmation phrase `ARCHIVE_TERM`, and click **🗄️ Execute Archive Rollover**.
5. **Verify Audit Trail:** Confirm the new `Archive_<yyyyMMdd-HHmmss>` sheet exists in Workbook B (`BACKEND_SHEET_ID`), archived rows are removed from active `Queue`, matching `Outbox`/`BookingOps` rows are cleaned, affected `Student!Schedule` slots are rebuilt, and a `TERM_ROLLOVER_ARCHIVE` snapshot appears in `Backend!StaffActivityAudit`.

## v3.7.2b Part 2 Operational Notes (2026-12-24)
- **`drainOutbox` Trigger Cadence:** Runs every **5 minutes** (`everyMinutes(5)`) with `ScriptCache` dirty flag `OUTBOX_HAS_WORK` to skip idle Sheet/Lock ticks. Immediate best-effort drain runs outside `ScriptLock` after mutation RPCs.
- **Booking Log Edit PIN Policy Change:** `ADMIN_GATEWAY_PIN` is no longer required for Booking Log edits (`apiUpdateBookingFromLog` / `submitEditBookingFromLog`); Staff RBAC (`requireStaffAccess_()`) plus an explicit confirmation modal apply instead. `DELETE_FROM_LOGS` remains Admin-only (`requireAdminAccess_()` + Admin PIN/token).
