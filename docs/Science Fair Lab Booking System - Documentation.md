# **Science Fair Lab Booking System — System Documentation**

Comprehensive technical specification, deployment guide, and standard operating procedures for the Mahidol University Science Fair Lab Reservation & Inventory Management System.

**System Release:** v3.2.5 (`@5` Stable `/exec`: `https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbzWaa1ez665BHL-stpSRCr1vyV3Sk2WqX9b69mrQaq136OCmsmT3nUd7t5irH9ZSsSyiQ/exec`)  |  **Ecosystem:** Lab Oops OS (Project 13)  |  **Architecture:** Lab Oops OS Standard

---

## **1. System Overview & Architecture**

The Science Fair Lab Booking System replaces manual document duplication with an automated, state-driven reservation workflow across Mahidol University International Demonstration School (MUIDS). To guarantee data integrity, fail-closed access control, and concurrency safety, the architecture separates public student views from administrative workflows across two Google Sheets workbooks, a modularized Google Apps Script web application, and project-level Google Docs utilizing the Google Docs Document Tabs API.

### **Component Overview**

| Component & ID | Access Level | Primary Function |
| :--- | :--- | :--- |
| **Workbook A: Student View** — `<STUDENT_WORKBOOK_ID>` | View-Only for Mahidol domains (`@mahidol.ac.th`, `@student.mahidol.edu`, `@student.mahidol.ac.th`) | Displays the 4-rows-per-day lab availability schedule (`Schedule`), master project rosters (`Projects`), borrowable lab stock (`Lab Inventory`), supervising staff (`Supervisors`), and school calendar staging data (`Temp`). |
| **Workbook B: Backend Workbook** — `<BACKEND_WORKBOOK_ID>` | Restricted to Lab Staff (`Admin`, `TA`, `LabTech`) & System Owner | Houses the live approval queue (`Queue`), immutable audit logs (`Logs`), system configuration engine (`Config`), user telemetry (`Stats`), and the bound Google Apps Script project. |
| **Web App Portal** — Modularized Apps Script (`App_Script/`) | Executes as System Owner (`USER_DEPLOYING`); production access restricted to Mahidol Workspace domain (`"access": "DOMAIN"`) | Renders the aligned **Weekly View**, role-adaptive **Daily View** (**Daily Room View** for staff), **Lab Booking Form** (`From Lab?`, `P8` Autoclave block + `[Prep]`/`[Clean up]` purpose pills), 5-col `PENDING`-only **Approval Queue** opening `#reviewBookingModal`, **Block Out Lab Class**, **Booking Logs** (filters + clarification tracker + inline Editor), and **Stats** dashboard. |
| **Master Template Doc** — `<MASTER_TEMPLATE_DOC_ID>` | Read-Only single-tab template referenced by Apps Script | Tab 1 (single-tab Booking Form layout with `From Lab?` plain-text Equipment (`{{#Mat1.1..1.5}}`), Chemicals (`{{#Chem1.1..1.6}}`), and 2-col `Clarification_Table` (`{{#Clarify1.1}}`/`{{#Clarify1.2}}`) tables) is cloned into target project Google Docs as `DDD P$, MMM-dd` upon submission, storing the resulting `tabId` as `Booking ID`. |
| **Booking Test Sandbox Doc** — `<TEST_SANDBOX_DOC_ID>` | Shared Editor with test accounts & staff | Dedicated sandbox project document used for testing booking tab generation and approval workflows without altering live student docs. |
| **Proposal-to-Doc Generator** — `<PROPOSAL_GENERATOR_ID>` | Backend utility script | Companion batch utility that generates individual project Docs with full-width clickable flowcharts and auto-linked citations. |

---

## **2. Modular Codebase Structure (`App_Script/`)**

All non-RPC internal helpers are suffixed with a trailing underscore (`_`) so only documented triggers, menu hooks (`menuRestructureSheets`), `doGet`, `include`, manual console helpers (`resetProductionDatabase`, `prepareDummyTestEnvironment`), and authenticated `api*` endpoints are callable from the browser runtime.

### **Server-Side Services (`.js`)**
1. **`00_Config.js`:** Master ecosystem constants (`v3.2.5`, `DEFAULT_SENDER_ALIAS`, `DEFAULT_WEBAPP_EXEC_URL` pointing to `https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbzWaa1ez665BHL-stpSRCr1vyV3Sk2WqX9b69mrQaq136OCmsmT3nUd7t5irH9ZSsSyiQ/exec`, `AUTOCLAVE_ITEM_NAME`, `AUTOCLAVE_PURPOSES`, `DOC_ITEM_APPROVALS`), `ScriptProperties` secret/ID loader (`getScriptProp_`, `setupScriptProperties_`, `getTaltChatWebhookUrl_`), `getPortalWebAppUrl_()` (`Config!WEBAPP_EXEC_URL` with `/dev` fallback), `STAFF_ROLES` (`['TA', 'LABTECH', 'ADMIN']`), `TALT_RADIO_ORDER`, 2-tier caching, automatic `Config` sheet creation & version synchronization (`createConfigSheetIfMissing_`), lazy `Stats` telemetry (`createStatsSheetIfMissing_`, `recordUsageStat_`), and Google Sheets UI menu hooks (`⚙️ Lab Oops OS`, including **`Restructure Sheets & Migrate Headers`**).
2. **`01_AuthService.js`:** Fail-closed Web App identity resolver (`getActiveUserEmailOrThrow_`), exact domain matching after the last `@` (`isEmailAllowed_`), canonical RBAC enforcement (`requireStaffAccess_` for `TA`, `LabTech`, `Admin`; `HoD` mapped strictly to Teacher clearance), `formatSupervisorDisplayName_()` (`Title+Name` without space, e.g., `Mr.Mek`), shared `readSupervisorsDirectory_()` (Col A–D including optional `Title`), `Projects` readers, and SuperAdmin normalization to canonical `'Admin'`.
3. **`02_DatabaseService.js`:** Formula injection sanitizer (`sanitizeFormulaCell_`), dynamic header mapper (`mapHeaders_`), `ensureBackendHeaders_()`, shared concurrency lock wrapper (`withScriptLock_`), schedule generator (`populateScheduleFromTemp_`), dynamic `Queue` validations while clearing and omitting validations on `Student!Schedule` Cols `G` & `H`, conflict-aware supervisor filtering, shared `summarizeItemsList_()` & `appendAuditLogRow_()` helpers, two-way Doc review sync inside `finalizeBookingStatusChange_()`, 12-col `Logs` auditing, `restructureSheetsSchema_()` / `menuRestructureSheets()`, and Saturday hygiene (`hidePastWeekRows`).
4. **`03_InventoryService.js`:** Header-mapped `Lab Inventory` loader (`parseInventoryStock_()` supporting `Unlimited`, `N/A`, `-`, `∞`, or blank cells for non-counting consumables/chemicals while keeping numeric `0` out-of-stock) and real-time slot stock calculator (`getAvailableStockForSlot_`, `assertStockAvailable_`) retaining stock across `PENDING`, `APPROVED`, `NEEDS CLARIFICATION`, and `UNAVAILABLE (Lab Class)`.
5. **`04_DocService.js`:** Single-tab Google Docs Document Tabs API automation (`appendBookingTabToProjectDoc_`) using the created `tabId` as canonical Booking ID, naming tabs `DDD P$, MMM-dd` (preserving Wednesday `P8 (30min)`), formatting dates as `"Thu, Nov-27"` (`formatBookingDisplayDate_`), clearing template Approval cell XML before multi-row cloning (`{{#Mat1.1..1.3}}`, `{{#Chem1.1..1.4+Unit}}`) with split-run cell regex fallback, rendering green `"None requested"`, syncing `Approval` Docs REST v1 `optionProperties` chips (`Pending` vs `Bring own`), two-way `NamedRange` updates (`updateBookingTabReviewFields_()`), item table sync & deleted-table restoration (`updateBookingTabItems_()`), silent **Drive v3** sharing (`sendNotificationEmail: false`), and safe Docs API tab deletion (`deleteDocTabsByUrls_()`, preserving Tab 1 Proposal Info).
6. **`05_NotificationService.js`:** Uncaught Editor helper `authorizeGmailAliasOnce()` (documented in ecosystem skill `gas-gmail-alias-sender`) + `sendEmailWithAliasFallback_()` sending via `GmailApp` from `Config!SENDER_ALIAS_EMAIL` (`talt.muids@mahidol.ac.th`, authorized via `https://mail.google.com/` + `gmail.send`) with `MailApp` `replyTo` fallback; `[SciFairBooking]` rich HTML notifications wrapping links cleanly and signed **`SciFair Lab Booking Portal`** (decision emails, inline edit diff-only `dispatchBookingEditDiffEmail_()`, itemized `dispatchStudentClarificationEmail_()`), and 7:00 AM digest (`sendDailyTaltDigest`) sent strictly to `talt.muids@mahidol.ac.th` starting with `Hi us,`.
7. **`06_Router.js`:** Web App entry point (`doGet`), `include`, `sanitizeClientError_`, `apiVerifyAdminGatewayPin`, and authenticated `Result<T>` RPC endpoints (`apiAdminFlushCache`, `apiGetInitialAppData`, `apiGetAvailableStockForSlot`, `apiSubmitStudentBooking`, `apiBlockLabClassSlots`, `apiProcessTaltDecision`, `apiUpdateBookingFromLog`, `apiSubmitStudentClarification`, `apiCleanupDummyTestData`).
8. **`99_ProductionReset.js`:** Console/test maintenance utilities (`resetProductionDatabase()`, `cleanupDummyTestArtifacts_()`, `prepareDummyTestEnvironment()`), strictly preserving `Dummy: Test` and Tab 1 Proposal Info.

### **Client-Side Components (`.html`)**
- `Index.html`, `Styles.html`: Layout shell (including `BookingLogs.html`), CSS `subgrid` row-aligned Weekly Grid, semantic slot colors (`APPROVED` green, `PENDING` yellow, `Open` blue, `Lab Class` red), `.booking-id-badge` compact clickable badges, `.tab-clarify-pill`, `.log-filter-grid`, `.edit-items-mini-table`, `.clarify-action-box`, `.daily-nav-group`, `.confirm-check-row`, `.table-responsive` scroll, `16px` mobile/iPadOS input sizing, radio pills, and 44px touch targets.
- `Header.html`, `Footer.html`: Lab Oops OS emerald acronym header/footer, **Booking Logs** nav pill with conditional `clarifyBadgePill` indicator, active project pill (`#activeProjectBanner`), role view switcher, and Stealth Admin Gateway hooks (`Ctrl + Shift + Q` or signature click; `#stealthPinInput` listens for `Enter`).
- `WeeklyView.html`, `DailyView.html`, `BookingForm.html`: Row-aligned 5-day Weekly grid, role-adaptive Daily grid with `<` / `Today` / `>` date navigators across all school dates in `"Thu, Nov-27"` format, and Booking Form sharing row builder helpers with the Booking Editor, blank-row filtering, post-submit reset, and native iPad `<select>` inventory quick-pickers.
- `ApprovalQueue.html`, `RoomBlocker.html`, `BookingLogs.html`, `StatsAndLogs.html`, `Modals.html`, `BookingForm.html`, `ApiClient.html`, `Styles.html`: 5-col `PENDING`-only Approval Queue (`Date | Tab ID | Project | Members | Review & Action`) opening `#reviewBookingModal` with live `(N)` room/supervisor slot counts, sorted `-- Select Teacher --` auto-opening on `Teacher` click, item Approval/Remark table, and **Two-Step Clarify Mode**; `From Lab?` headers + `P8` Autoclave `[Prep]`/`[Clean up]` radio pills with 0ms CSS hover tooltips & touch `ⓘ` fallback; itemized Clarification Q&A inside `#slotDetailModal`; **Booking Logs** filterable all-bookings editor; **Stats** KPI/charts dashboard; `#wedP8ConfirmModal`; `#editBookingModal`; `openDocSmart()` attempting `googledocs://` on iPadOS; and unified `"Thu, Nov-27"` frontend date rendering.

---

## **3. Data Schema & Status Enumerations**

### **Canonical Status Sets (`00_Config.js`)**
- **`QUEUE_STATUSES`:** `['PENDING', 'APPROVED', 'NEEDS CLARIFICATION', 'REJECTED', 'UNAVAILABLE (Lab Class)']`
- **`SCHED_STATUSES`:** `['OPEN', 'PARTIAL / PENDING', 'BOOKED', 'UNAVAILABLE (Lab Class)']`

*Workflow Transitions:* Student submissions create `PENDING` rows in `Queue`. Staff assign rooms/supervisors and transition rows to `APPROVED`, `NEEDS CLARIFICATION`, or `REJECTED`. Curriculum blocks insert `UNAVAILABLE (Lab Class)` directly. `rebuildScheduleSlotRow_()` aggregates active (`!== 'REJECTED'`) entries into `Schedule` as `OPEN` (0 entries), `UNAVAILABLE (Lab Class)` (any blocked class), `PARTIAL / PENDING` (any `PENDING` or `NEEDS CLARIFICATION`), or `BOOKED` (all approved).

### **3.1 Workbook A: Student-Facing Workbook**

| Tab Name | Columns (Left to Right) | Operational Role |
| :--- | :--- | :--- |
| **`Schedule`** | Date \| DayType \| BellSchedule \| Periods \| Project / Lab Class Title \| Status \| Supervisor \| Lab Room \| Remark | Generated at 4 rows per school day (`P4`, `P5`, `P6`, and `P8` / `P8 (30min)` on Wednesdays). Validations apply only to `F` (`Status`); Cols `G` & `H` stay unvalidated; no Tab URL columns are stored here. Past rows auto-hide Saturdays at 8:00 AM. |
| **`Projects`** | Project ID \| Project Name \| Members (Nickname) \| Section \| Science Teacher \| Approval \| Subject \| Email Addresses \| Google Doc URL | Server-authoritative source for grade (`G10`/`G11`/`G12`), project ownership verification, member roster, Science Teacher, and target Google Doc URL. |
| **`Lab Inventory`** | Category \| Item / Chemical Name \| Type (Solid/Liquid) \| Total Stock \| Unit \| Notes | Mapped dynamically by header name; supplies autocomplete items and baseline stock counts. |
| **`Supervisors`** | Supervisor Name \| Role (`TA` / `LabTech` / `Teacher` / `Admin` / `HoD`) \| Email Address \| Title (`Mr.`/`Ms.`, optional) | Mapped dynamically by header (`Title` concatenated without space, e.g., `Mr.Mek`); identifies Staff (`TA`, `LabTech`, `Admin`) vs `Teacher`/`HoD`. |
| **`Temp`** | Date \| DayType \| BellSchedule | Master school dates, rotational Day Types (`A–E`), and bell schedules used to rebuild `Schedule`. |

### **3.2 Workbook B: Backend Workbook (3 Mandatory Standard Sheets + Queue)**

| Tab Name | Columns (Left to Right) | Operational Role |
| :--- | :--- | :--- |
| **`Config`** | ConfigKey \| ConfigValue \| DataType \| Description \| LastUpdated | Dynamic settings (`APP_VERSION`, `MIN_ADVANCE_BOOKING_DAYS`, `ENABLE_ADVANCE_LEAD_TIME_LOCK`, `ALLOWED_DOMAINS`, `WHITELIST_EMAILS`, `MAX_PROJECTS_PER_ROOM`, `DAILY_DIGEST_ENABLED`, `SENDER_ALIAS_EMAIL`, `WEBAPP_EXEC_URL`, `SUPERADMIN_EMAIL`). Auto-created and version-synced via `createConfigSheetIfMissing_()`. |
| **`Queue`** | Booking ID \| Timestamp \| Date \| Period \| Project Name \| Grade \| Members \| Member Emails \| Science Teacher \| Lab Room \| Assigned Supervisor \| Approval Status \| Equipment JSON \| Chemicals JSON \| Booking Tab URL \| Feedback \| Booking Tab \| Procedure \| Waste Disposal \| Student Notes \| Clarification Log JSON | 21-column live booking & block ledger (Cols A–U) using Doc `tabId` (or `BLK-` for Lab Classes), `?tab=t.xxx` deep links (`Booking Tab URL`), `Booking Tab` title (`DDD P$, MMM-dd`), Procedure/Waste/Notes, itemized `Clarification Log JSON`, and dynamic dropdown validations (`C2:C`, `J2:J`, `K2:K`, `L2:L`). |
| **`Logs`** | Log Timestamp \| Reviewer Email \| Booking ID \| Date \| Period \| Project Name \| Action / Decision \| Assigned Room \| Assigned Supervisor \| TALT Feedback \| Booking Tab URL \| Booking Tab | 12-column append-only decision audit trail recording every status decision, verified reviewer identity, sanitized feedback, `Booking Tab URL`, and `Booking Tab`. |
| **`Stats`** | Timestamp \| ActorEmail \| Role \| EventType \| TargetView \| Details | Mandatory user telemetry sheet (`VIEW_APP`, `SUBMIT_BOOKING`, `DECISION`, `BLOCK_SLOTS`, `FLUSH_CACHE`), lazily initialized via `createStatsSheetIfMissing_()`. |

---

## **4. Web App Views & Navigation**

1. **Weekly View (Default Landing Tab):** Aligned 5-day Monday–Friday CSS `subgrid` (`Thu, Nov-27` headers) showing remaining room capacity and semantic status cards (**Green** Approved, **Yellow** Pending, **Blue** Open, **Red** Lab Class).
2. **Daily View / Daily Room View (Role-Adaptive):** Includes `<`, `Today`, and `>` date navigators across all listed school dates in `"Thu, Nov-27"` format; Students see a single-column period availability table under tab label **Daily View**, while Staff see **Daily Room View** with the 3-room matrix and titled supervisors (`Mr.Mek`).
3. **Lab Booking Form:** Locks Student callers to their own `Projects` team (`getMatchedProjects_`), shows `[allowedLunch, P8]` for students and all 4 periods for staff, blocks `Autoclave` during `P8` / `P8 (30min)` while requiring `[Prep]` or `[Clean up]` purpose selection on a single `Autoclave` catalog item (`validateBookingEquipmentRules_()`), requires checkbox confirmation inside `#wedP8ConfirmModal` when booking Wednesday `P8 (30min)` for any role, skips blank/incomplete rows, clones the single-tab Master Template into `DDD P$, MMM-dd` using `tabId` as canonical `Booking ID`, and shows an iPad-safe result modal.
4. **Approval Queue:** Staff-only review queue showing untouched `PENDING` bookings in 5 columns (`Date`, `Tab ID`, `Project`, `Members`, `Review & Action`) with clickable `tabId` badges (`openDocSmart`) and the **Review the booking form** button (`#reviewBookingModal`), where staff assign Room and Supervisor (with live `(N)` slot counts and alphabetically sorted bracketless `-- Select Teacher --` auto-opening on `Teacher`), set item-level Approvals/Remarks, or enter **Two-Step Clarify Mode** (moving `NEEDS CLARIFICATION` rows out to **Booking Logs**).
5. **Block Out Lab Class:** Batch curriculum lab blocker (`UNAVAILABLE (Lab Class)`) generating unique `BLK-` keys per slot and deducting occupied equipment.
6. **Booking Logs:** Filterable management table (**Project**, **Grade**, **Period**, **Status**, **Date Sort**, quick search) with `N Clarify` alert pill/banner, inline **Edit Booking Modal** (`apiUpdateBookingFromLog()`) supporting silent save or `"Changed from -> Changed to"` diff-only email, and immutable Audit History below.
7. **Stats:** Visual KPI dashboard and weekly/daily/period/project utilization charts with `"Thu, Nov-27"` dates backed by `Queue` and `Backend!Stats`.

---

## **5. Security, Concurrency & Business Rules**

* **Fail-Closed Identity & Strict RBAC (`AUTH_DENIED`):** All Web App HTML renders (`doGet`) and `api*` RPCs require a verified `Session.getActiveUser()` email (`getActiveUserEmailOrThrow_`), rejecting empty or unauthorized emails without falling back to `Session.getEffectiveUser()`. Admin RPCs (`apiAdminFlushCache`, `apiBlockLabClassSlots`, `apiProcessTaltDecision`, `apiUpdateBookingFromLog`, `apiCleanupDummyTestData`) enforce `requireStaffAccess_()`. `apiSubmitStudentBooking()` and `apiSubmitStudentClarification()` enforce server-side project ownership and business rules (ignoring client-spoofed `docUrl`/`memberEmails`/`grade`/`teacher`). `apiCleanupDummyTestData()` and `deleteDocTabsByUrls_()` further restrict tab deletions strictly to `<TEST_SANDBOX_DOC_ID>` while preserving Tab 1.
* **ScriptLock & Flush (`withScriptLock_`):** Mutating RPCs (`apiSubmitStudentBooking`, `apiBlockLabClassSlots`, `apiProcessTaltDecision`, `apiUpdateBookingFromLog`, `apiSubmitStudentClarification`, `cleanupDummyTestArtifacts_`) acquire a 15-second `ScriptLock` via `tryLock()`, throw `LOCK_TIMEOUT` on contention, call `SpreadsheetApp.flush()` before leaving the critical section, and release locks in `finally`.
* **XSS, Formula & Regex Protections:** All dynamic DOM interpolations in `ApiClient.html` pass through `escapeHtml()` / `safeDocUrl()`; server HTML templates use `escapeServerHtml_()`. All user strings written to `Queue`, `Logs`, and `Stats` pass through `sanitizeFormulaCell_()` prefixing `=`, `+`, `-`, `@`, `\t`, `\r` (and leading whitespace variants) with `'`. Google Docs `replaceText()` escapes `$` tokens via `escapeReplacementText_()`.
* **Canonical Roles & Config Lead Time:** Database roles are strictly `"TA"`, `"LabTech"`, `"Teacher"`, `"Admin"`, and `"HoD"` (with `HoD` mapped to Teacher clearance). Advance booking lead time is driven dynamically by `Config!MIN_ADVANCE_BOOKING_DAYS` (`0` during testing, `2` in production) and bypassed for Staff.
* **Google Docs Plain-Text Structured Tables & Format Preservation:** Requested materials and chemicals sort `From Lab?` (`Yes`) above `No (Bring own)` and alphabetically by stripped base item name (`stripEquipmentPurposePrefix_()`), populate cloned template table rows (`{{#Mat1.1..1.5}}`, `{{#Chem1.1..1.6}}`) as plain text (`Pending` vs `Bring own` + staff Remarks, zero Docs REST dropdown chips), delete empty tables while rendering `"None requested"`, support the 2-col `Clarification_Table` (`{{#Clarify1.1}}`/`{{#Clarify1.2}}`), and attach `NamedRange` bookmarks plus range-preserving fallback edits (`{{Supervisor}}` keeping green `#188038` + light yellow highlight).

---

## **6. Booking Lifecycle, Cancellation & Clarifications**

* **Clarification Hold & Itemized Student Resubmit Workflow (`NEEDS CLARIFICATION`):** Selecting **Clarify...** inside `#reviewBookingModal` activates **Two-Step Clarify Mode** (`[ ] Need Clarify` checkboxes + per-item questions + optional general remark), moving the booking out of **Approval Queue** into **Booking Logs** (`N Clarify` pill), mirroring the 2-col `Clarification_Table` into Google Docs, notifying students, and preserving room capacity (`Schedule: PARTIAL / PENDING`), stock deductions, and supervisor conflict guards. Inside the Web App's **Slot Detail Modal**, authorized students answer each requested item (`apiSubmitStudentClarification()`), updating `Clarification Log JSON`, populating the right-hand Doc answer column via `updateBookingTabClarificationTable_()`, transitioning the booking back to `PENDING` in **Approval Queue**, logging `CLARIFICATION SUBMITTED`, and emailing `[SciFairBooking]` alerts.
* **Staff Inline Edit & Diff Notification (`apiUpdateBookingFromLog`):** From **Booking Logs**, staff edit Room, Supervisor, Equipment, Chemicals, Status, or Feedback cleanly after submission (restoring previously deleted Equipment/Chemicals/Clarification tables from Master Template if needed) and choose either a silent update or a `"Changed from -> Changed to"` summary email omitting unchanged fields.
* **Cancellation, Orphaned Tabs & Mail Fallback:** Self-service cancellation is not exposed in the Student UI; staff mark cancelled bookings `REJECTED` via `#reviewBookingModal`, **Booking Logs → Edit**, or direct `onBackendEdit`. Because `appendBookingTabToProjectDoc_()` runs before `queueSheet.appendRow()`, failed sheet writes leave a draft tab without an invalid row. Outgoing emails send via `GmailApp` alias (`talt.muids@mahidol.ac.th` with `https://mail.google.com/` + `gmail.send` scopes, authorized via `authorizeGmailAliasOnce()`) and fall back cleanly to `MailApp` with `replyTo` if needed.

---

## **7. Error Catalogue (`ERROR_CODES`) & Failure-Mode Recovery**

| Error Code / Prefix | Trigger Condition | System Behavior & Recovery |
| :--- | :--- | :--- |
| **`AUTH_DENIED`** | Empty active email, non-Mahidol/unwhitelisted domain, non-staff calling admin RPCs, or cross-project booking attempt | Fails closed (`Access Denied` page or `{ ok: false, code: 'AUTH_DENIED' }`). No sheet or Doc writes occur. |
| **`LOCK_TIMEOUT`** | Concurrent mutation holds `ScriptLock` > 15,000 ms (`withScriptLock_`) | Aborts cleanly without calling `SpreadsheetApp.flush()`; caller retries submission. |
| **`VALIDATION_ERROR`** | Invalid payload shape, non-school/past date, grade-period mismatch, non-positive quantity, or invalid queue row/room/status | Rejected prior to mutation; database remains unmodified. |
| **`SCHEMA_HEADER_MISMATCH:<key>`** | Required column header renamed or removed in `Projects`, `Supervisors`, or `Lab Inventory` (`mapHeaders_`) | Aborts safely rather than reading shifted columns; staff restore header spelling in Workbook A. |
| **Thai User Validations** (`ต้องจองล่วงหน้า...`, `สต็อกไม่เพียงพอ...`, `ไม่พบแท็บ Queue...`, `โครงงานนี้ยังไม่มีลิงก์ Google Doc...`) | Advance lead-time breach, insufficient slot stock, missing `Queue`, or missing `Projects!Google Doc URL` | Returned safely to UI alerts via `sanitizeClientError_()`. |
| **Non-Fatal Degradations** (`MailApp` quota / `Stats` write / single-email `addEditor`) | Daily email quota exceeded, transient Doc share warning, or `Stats` append error | Logged to Stackdriver (`Logger.log`); primary `Queue`, `Logs`, and `Schedule` writes still succeed cleanly. Internal raw GAS exceptions are masked on client responses via `sanitizeClientError_()`. |

---

## **8. Backup, Retention & Revocation Policy**

* **Weekly Visibility Hygiene:** Time-driven trigger `hidePastWeekRows()` executes Saturdays at 8:00 AM (`Asia/Bangkok`), hiding past date rows (`d < todayStr`) without deleting audit history.
* **Term-End Archival & Backups:** Before running **`Re-Populate Schedule from Temp`** (which calls `schedSheet.clear()` to rebuild `Schedule`), administrators must create a manual Google Drive backup copy of both Workbooks A and B. `Queue`, `Logs`, and `Stats` remain append-only across the academic year.
* **Revocation & Cache TTL:** `Supervisors` and `Projects` are read live on every page load and submission/decision RPC, so removing an email from Workbook A takes effect immediately on the next request. `Config` settings (`ALLOWED_DOMAINS`, `WHITELIST_EMAILS`, `MIN_ADVANCE_BOOKING_DAYS`) use a 6-hour (`21600s`) RAM cache; immediate propagation after edits uses **`⚙️ Lab Oops OS -> Flush RAM Cache`** or the Stealth Admin Gateway.

---

## **9. Deployment & Ordered Go-Live / Rollback Runbook**

1. **One-Time Secret & Clasp Setup:** Copy `App_Script/.clasp.json.example` to `App_Script/.clasp.json` (gitignored), and execute `setupScriptProperties_({...})` once from the Apps Script editor to populate `STUDENT_SHEET_ID`, `BACKEND_SHEET_ID`, `TEMPLATE_DOC_ID`, `TEST_DOC_ID`, `PROPOSAL_GENERATOR_SHEET_ID`, `WEBAPP_DEV_URL`, `SUPERADMIN_EMAIL`, `ADMIN_GATEWAY_PIN` (`<STEALTH_PIN>`), and `SUPPORT_CONTACT_EMAIL` (`<LAB_CONTACT_EMAIL>`).
2. **Offline Verification:** Run `node test/run_tests.js` and confirm all unit/security assertions pass.
3. **Push Code via Clasp:** From `App_Script/`, execute `clasp push --force`.
4. **Update Template, Restructure Sheets & Authorize `mail.google.com`:** In Master Template Doc (`<MASTER_TEMPLATE_DOC_ID>`), rename `Use from Labs?` → `From Lab?`, remove dropdown chips and ensure plain-text placeholders (`{{#Mat1.4}}`, `{{#Mat1.5}}`, `{{#Chem1.5}}`, `{{#Chem1.6}}`), and add the 2-col `Clarification_Table` (`{{#Clarify1.1}}` / `{{#Clarify1.2}}`). Then open Backend Workbook → menu **`⚙️ Lab Oops OS → Initialize / Refresh Config & Stats Sheets`** (syncs `APP_VERSION` to `v3.2.0a`) and **`⚙️ Lab Oops OS → Restructure Sheets & Migrate Headers`** (extends `Queue` to 21 cols A–U, ensures `Booking Tab URL` / `Booking Tab`, and clears `Student!Schedule` Cols G/H validations), and hard-refresh Apps Script Editor to run `authorizeGmailAliasOnce()` once for `https://mail.google.com/` + `talt.muids@mahidol.ac.th`.
4. **Configure Production Lead Time & Flush Cache:** In `Backend!Config`, set `MIN_ADVANCE_BOOKING_DAYS` (`0` for UAT/testing, `2` for live production cutover), then click **`Flush RAM Cache`**.
5. **Rebuild Schedule & Triggers:** Verify Workbook A `Temp` dates/day types, then run **`⚙️ Lab Oops OS → Re-Populate Schedule from Temp`** (rebuilds `Schedule`, applies dynamic `Queue` validations, and registers `onBackendEdit`, `hidePastWeekRows`, and `sendDailyTaltDigest` triggers).
6. **Deploy Web App Version:** In Apps Script editor, go to **Deploy → Manage deployments → Edit → New version** (`Execute as: Me`; `Access: Anyone within Mahidol University` matching `appsscript.json` `"access": "DOMAIN"`). **Stable `v3.2.5` `/exec` (`@5`):** `https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbzWaa1ez665BHL-stpSRCr1vyV3Sk2WqX9b69mrQaq136OCmsmT3nUd7t5irH9ZSsSyiQ/exec` (ensure `Backend!Config!WEBAPP_EXEC_URL` matches this URL). *Staging Note:* To test external personal whitelist accounts (`UAT-03`), use a separate **staging deployment** temporarily set to *Anyone with a Google Account*.
7. **Rollback Procedure:** In **Deploy → Manage deployments → Edit**, revert to the previous stable numbered Apps Script version; if Workbook data schema changes occurred, restore the pre-cutover Drive backup copies.
