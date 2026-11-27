# **Science Fair Lab Booking System — Change Log**

Version history documenting architectural refinements, security hardening, schema updates, UI enhancements, and workflow rules implemented across iterations of the Mahidol University Science Fair Lab Booking System.

## **Version 3.2.5 — Production Release Promotion (Portal Deep-Links, Row-Split Clarifications, Google Chat Space Routing & Unlimited Inventory)**

**Release Date:** November 27, 2026

> * **Production Release Roll-up (`00_Config.js`, `ApiClient.html`, `Footer.html`, `docs/`):** Promoted `v3.2.1a`–`v3.2.4c` cumulative enhancements (Portal `?bookingId=` deep-linking across emails & Student/Staff views, Student **My Bookings** + pre-filled Edit + Cancel, Mon–Fri Block Out Lab Class weekly grid, row-split Clarification tables, Google Chat Space multi-link Cards with TALT Digest-only email split, and `Unlimited` / uncounted inventory support) to **`v3.2.5`** with **51/51** offline QA tests passing.
> * **Stable `/exec` Deployment Registration (`@5`):** Updated `DEFAULT_WEBAPP_EXEC_URL`, `Config` defaults, Stealth Admin Gateway links (`00_Config.js`, `06_Router.js`), and documentation to the stable `v3.2.5` `/exec` URL (`https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbzWaa1ez665BHL-stpSRCr1vyV3Sk2WqX9b69mrQaq136OCmsmT3nUd7t5irH9ZSsSyiQ/exec`).

## **Version 3.2.4c — Student My Bookings & `?bookingId=` Deep-Link Fix**

**Release Date:** November 27, 2026

> * **Student Initialization Deep-Link & My Bookings Fix (`ApiClient.html`):** Moved `renderMyBookings()` and `#appInitMeta` `?bookingId=<tabId>` deep-link handling outside `if (data.isStaff || data.isTalt)` in `initForm()` so students and teachers render **My Bookings** on load and auto-open `#slotDetailModal` when visiting Booking Card links from emails.

## **Version 3.2.4a–b — Unlimited/Uncounted Inventory, Audit Hardening & QA Expansion**

**Release Date:** November 27, 2026

> * **Unlimited / Non-Counting Inventory & Uncounted Chemicals (`03_InventoryService.js`, `ApiClient.html`):** Added `parseInventoryStock_()` recognizing `Unlimited`, `N/A`, `-`, `∞`, or blank cells as `isUnlimited: true` (skipping per-slot deduction and capacity caps while still requiring `qty > 0` on student forms; numeric `0` remains out-of-stock). Picker options render `(Unlimited)` and stock hints clear `qtyInput.max`.
> * **Booking Logs Inline Edit Audit Fixes (`06_Router.js`):** Standardized `apiUpdateBookingFromLog()` to write canonical 12-column rows via `appendAuditLogRow_()`, added `sanitizeFormulaCell_()` on edited feedback, and synced `Student!Schedule` via `rebuildScheduleSlotRow_()`.

## **Version 3.2.3a–b — TALT Google Chat Space Notification Routing & Multi-Link Cards**

**Release Date:** November 27, 2026

> * **Google Chat Webhook & TALT Digest-Only Email Split (`appsscript.json`, `00_Config.js`, `05_NotificationService.js`, `06_Router.js`, `Modals.html`, `Footer.html`):** Added `script.external_request` OAuth scope, `GCHAT_TALT_WEBHOOK_URL` resolution via `ScriptProperties`, Stealth Admin Gateway webhook Save/Test controls (`apiAdminSaveGChatWebhook`, `apiAdminTestGChatWebhook`), and `sendTaltGoogleChatCard_()` posting rich multi-link HTML-escaped `cardsV2` Cards (`wrapChatLink_()`) for submissions, clarifications, edits, cancellations, staff decisions, and curriculum room blocks while restricting `talt.muids@mahidol.ac.th` emails strictly to the 7:00 AM Daily Digest.

## **Version 3.2.1a–v3.2.2d — Portal Deep-Links, Student Edit/Cancel, Weekly Block Grid & Row-Split Clarifications**

**Release Date:** November 26, 2026

> * **Portal Card Links, Pre-Filled Student Edit, Student Cancel & Color Approval Selects (`04_DocService.js`, `05_NotificationService.js`, `06_Router.js`, `MyBookings.html`, `RoomBlocker.html`, `BookingForm.html`, `ApiClient.html`, `Styles.html`):** Added `?bookingId=<tabId>` portal card deep-links across emails; added Student **My Bookings**, `apiStudentUpdateBooking()`, and `apiStudentCancelBooking()`; split Google Doc and UI clarification history tables into individual rows per checkbox (`flattenClarificationRows_()`, `buildClarifyHistoryRowsHtml()`); replaced Block Lab Class date/period dropdowns with a Mon–Fri clickable weekly grid and room radio pills; and added option-level color styling (Pending/Approved/Declined/Bring own).

## **Version 3.2.0a — Gmail Full-Scope Alias, Group Digest HTML, Plain-Text Docs, 5-Col Review Modal, Itemized Clarification & P8 Autoclave Rules**

**Release Date:** November 25, 2026

> * **Gmail Full-Scope Alias Auth, `gas-gmail-alias-sender` Skill & Group-Only Rich HTML Emails (`appsscript.json`, `05_NotificationService.js`, `.agents/skills/gas-gmail-alias-sender`):** Replaced insufficient `gmail.settings.basic` with `https://mail.google.com/` + `gmail.send` and added an uncaught Editor setup helper `authorizeGmailAliasOnce()` (captured in reusable ecosystem skill `gas-gmail-alias-sender`); routed `sendDailyTaltDigest()` strictly to `Config!SENDER_ALIAS_EMAIL` (`talt.muids@mahidol.ac.th`) with `Hi us,`, standardized `[SciFairBooking]` subjects across all email templates, wrapped entire session/pending lines and **`SciFair Lab Booking Portal`** footer signature in rich HTML links (removing `MUIDS Science TALT`).
> * **Plain-Text Sorted Google Doc Record Keeping & Preserved Supervisor Formatting (`04_DocService.js`):** Removed non-functional Docs REST dropdown chips; standardized `Use from Labs?` → **`From Lab?`**, sorted `Yes` rows above `No (Bring own)` alphabetically by stripped base item name (`[Prep]`/`[Clean up]` ignored in sort key), populated plain-text `Pending` / `Bring own` `Approval` and `Remark` cells (`{{#Mat1.4..1.5}}`, `{{#Chem1.5..1.6}}`), and prioritized attribute-preserving paragraph range edits in `replaceFieldByContextFallback_()` so `{{Supervisor}}` keeps its green `#188038` + light yellow highlight across updates.
> * **21-Column Queue, 5-Column Approval Queue & `#reviewBookingModal` (`02_DatabaseService.js`, `06_Router.js`, `ApprovalQueue.html`, `Modals.html`, `ApiClient.html`, `Styles.html`):** Extended `Backend!Queue` with Cols R–U (`Procedure`, `Waste Disposal`, `Student Notes`, `Clarification Log JSON`) and simplified **Approval Queue** to 5 columns (`Date | Tab ID | Project | Members | Review & Action` with **Review the booking form**). Moved Room & Supervisor assignment (with live `(N)` slot-occupancy counters), itemized Material/Chemical Approval & Remark controls, Procedure/Waste/Notes inspection, Clarification History Q&A, and **Two-Step Clarify Mode** into `#reviewBookingModal`.
> * **2-Col Doc Clarification Table & Closed-Loop Student Q&A (`04_DocService.js`, `06_Router.js`, `ApiClient.html`):** Added `populateClarificationTable_()` / `updateBookingTabClarificationTable_()` (`{{Clarification_Table}}`, `{{#Clarify1.1}}`, `{{#Clarify1.2}}`) mirroring itemized questions & student answers into Google Docs, paired with per-item response inputs inside `#slotDetailModal` (`apiSubmitStudentClarification()`) returning bookings to `PENDING`.
> * **`P8` Autoclave Rule, `[Prep]`/`[Clean up]` Purpose Pills & Touch Tooltips (`00_Config.js`, `03_InventoryService.js`, `BookingForm.html`, `Styles.html`, `ApiClient.html`):** Blocked `Autoclave` during `P8` / `P8 (30min)` across client & server (`validateBookingEquipmentRules_()`), kept a single `Autoclave` inventory row while requiring `[Prep]` (*Sterilize tools/media before exp.*) or `[Clean up]` (*Disinfect waste after exp.*) radio pills deducted from shared `Autoclave` stock (`resolveStockKey_()`), and added 0ms CSS `:hover` tooltips plus touch `ⓘ` toggle buttons on `@media (hover: none), (pointer: coarse)`.

## **Version 3.1.2a — Gmail Alias Scope, Multi-Row Docs & Chip Fix, 5-Col Sorted Queue, Booking Logs Editor & Clarification Workflow**

**Release Date:** November 25, 2026

> * **Gmail Send-As Alias OAuth Scope (`appsscript.json`):** Added `https://www.googleapis.com/auth/gmail.settings.basic` alongside `gmail.send` so `GmailApp.sendEmail({ from })` executes with sufficient permissions for the verified `talt.muids@mahidol.ac.th` alias without failing back to `MailApp`.
> * **Multi-Row Google Doc Table Cloning, Docs v1 `optionProperties` Chips & Table Restoration (`04_DocService.js`):** Cleared pre-existing template Approval dropdown cell XML before `rowTemplate.copy()` and bound newly appended rows explicitly (`targetTable.getRow(targetTable.getNumRows() - 1)`) so 2+ Equipment/Chemical items populate every row cleanly; added split-run table regex fallback in `replaceCellRegex_`; upgraded Docs REST API v1 chip creation/sync (`buildApprovalDropdownOptions_`, `extractDropdownOptionMap_`, `findCellInsertIndex_`) to use `optionProperties.value` + `optionProperties.color` and reliable element `startIndex` lookup; and added `updateBookingTabItems_()` to sync or restore deleted tables from the Master Template when staff edit materials via **Booking Logs**.
> * **5-Column Pending-Only Approval Queue & Sorted Auto-Open Teacher Picker (`ApprovalQueue.html`, `ApiClient.html`, `06_Router.js`):** Removed the redundant `Doc Tab` column (Col 1's clickable `tabId` badge opens the Google Doc tab directly); filtered `apiGetInitialAppData().data.pendingQueue` strictly to untouched `PENDING` bookings while moving `NEEDS CLARIFICATION` rows to **Booking Logs** with a `clarificationCount` indicator; sorted `-- Select Teacher --` options alphabetically by base name without title and auto-focused/opened `<select>` (`showPicker()` / `focus()`) upon selecting `Teacher`.
> * **Separated `Booking Logs` & `Stats` Tabs, Inline Edit Modal & Diff-Only Email (`Header.html`, `BookingLogs.html`, `StatsAndLogs.html`, `Modals.html`, `ApiClient.html`, `Styles.html`, `06_Router.js`, `05_NotificationService.js`, `02_DatabaseService.js`):** Split **Booking Logs** out from **Stats**, showing a live clarification badge (`clarifyBadgePill`) on the nav button, a clickable clarification alert banner, filters across **Project**, **Grade**, **Period**, **Status**, **Sort by Date**, and quick search, plus `#editBookingModal` (`apiUpdateBookingFromLog()`) with two-step silent vs `"Changed from -> Changed to"` diff-only notification emails omitting unchanged fields.
> * **Student Clarification Workflow, Concise Wed `P8 (30min)` Modal & iPad Smart Doc Links (`06_Router.js`, `05_NotificationService.js`, `Modals.html`, `ApiClient.html`):** Added in-modal clarification submission inside `#slotDetailModal` (`apiSubmitStudentClarification()`) for `NEEDS CLARIFICATION` bookings, transitioning the booking back to `PENDING` in Approval Queue while syncing `Queue`, `Schedule`, Doc `NamedRange`s, `Logs`, and emailing `talt.muids@mahidol.ac.th` + Supervisor; shortened `#wedP8ConfirmModal` prompt text; and added `openDocSmart()` trying `googledocs://` on iPadOS/iOS with automatic browser-tab fallback.

## **Version 3.1.1a — `tabId` Booking IDs, Schema Restructure, Supervisor Titles, `"Thu, Nov-27"` UI Dates & Gmail Alias Sending**

**Release Date:** November 25, 2026

> * **Supervisor `Title` Integration & Clean Teacher Dropdown (`01_AuthService.js`, `02_DatabaseService.js`, `05_NotificationService.js`, `ApprovalQueue.html`, `ApiClient.html`):** Added shared `readSupervisorsDirectory_()` and `formatSupervisorDisplayName_()` parsing `Supervisors` Col D `Title` concatenated without a space (e.g., `Mr.Mek`, `Ms.Fay`, `Mr.Turner`). Approval Queue radio pills preserve short TALT labels (`Fern`, `Kris`, `Mek`, `Win`, `Mai`) while saving and displaying titled names everywhere (`Queue`, `Schedule`, Google Docs, Daily/Slot modals, Audit Logs, and Emails); Teacher dropdown header uses `-- Select Teacher --` (removed `/ HoD`) with bracketless titled entries (`(Teacher)` / `(HoD)` removed).
> * **Canonical `tabId` Booking IDs, Compact Clickable Badges & `menuRestructureSheets()` (`02_DatabaseService.js`, `04_DocService.js`, `06_Router.js`, `00_Config.js`, `ApiClient.html`, `Styles.html`):** Replaced generated `SF-...` IDs for student bookings with the Google Doc `tabId` (`Lab Class` retains `BLK-...` IDs) rendered as a compact clickable badge in Approval Queue, Stats & Logs, and Slot Detail Modal; renamed `Google Doc URL` in `Backend!Queue` (Col O) and `Backend!Logs` (Col K) to **`Booking Tab URL`**; appended **`Booking Tab`** (Col Q / Col L storing `DDD P$, MMM-dd`); cleared and removed data validations on `Student!Schedule` Cols `G` and `H` without adding URL columns to `Student!Schedule`; and exposed **`⚙️ Lab Oops OS → Restructure Sheets & Migrate Headers`** (`menuRestructureSheets`).
> * **Unified `"Thu, Nov-27"` Frontend Dates, Daily Navigators & Wed `P8 (30min)` Modal (`DailyView.html`, `Modals.html`, `Footer.html`, `ApiClient.html`, `04_DocService.js`):** Standardized all Web App views, dropdowns, modals, charts, Docs `{{Formatted_Date}}`, and digest headers to `"Thu, Nov-27"` while preserving validated ISO dates in Google Sheets; added Daily View `<`, `Today`, `>` navigators across all listed school dates (`allSchoolDates`); added `Enter` key submission on `#stealthPinInput`; and added `#wedP8ConfirmModal` requiring explicit checkbox acknowledgment before submitting Wednesday `P8 (30min)` sessions for all users.
> * **Gmail Alias Sending, Portal Link Placement & Isolated Pre-Test Cleanup (`appsscript.json`, `05_NotificationService.js`, `99_ProductionReset.js`, `06_Router.js`):** Added `https://www.googleapis.com/auth/gmail.send` and `Config!SENDER_ALIAS_EMAIL` (`talt.muids@mahidol.ac.th`) with `GmailApp.sendEmail({ from })` and automatic `MailApp` `replyTo` fallback; moved `Lab Portal:` directly beneath `Cheers,\n\nMUIDS Science TALT` in decision and digest emails; and added isolated `cleanupDummyTestArtifacts_()` / `apiCleanupDummyTestData()` / `prepareDummyTestEnvironment()` to delete prior `Dummy: Test` rows and stored `?tab=` Doc tabs in `<TEST_SANDBOX_DOC_ID>` while keeping Tab 1 (`Proposal Info`).

## **Version 3.1.0a — Dynamic Doc Tables, Smart Chips, Two-Way Doc Sync, Radio Queue & iPadOS UX**

**Release Date:** November 25, 2026

> * **Single-Tab Master Template & Dynamic Google Docs Tables (`04_DocService.js`, `appsscript.json`):** Updated tab titles from `Book # (MMM-dd)` to `DDD P$, MMM-dd` (preserving Wednesday `P8 (30min)` and replacing `{{Tab Booking Title}}` & `{{Formatted_Date}}`), switched from multiline text blocks to single-tab template table row cloning (`{{#Mat1.1..1.3}}`, `{{#Chem1.1..1.4+Unit}}`), deleted empty tables while rendering green `"None requested"`, added **Drive v3** silent permissions (`sendNotificationEmail: false`) to eliminate Gmail share notifications, and synchronized Approval dropdown smart chips (`Pending`, `Approved`, `Declined`, `Bring own`) via Google Docs API v1.
> * **Two-Way Google Doc Sync & Email Templates (`04_DocService.js`, `02_DatabaseService.js`, `05_NotificationService.js`):** Attached tab-scoped `NamedRange` tags (`BOOKING_STATUS`, `BOOKING_LAB_ROOM`, `BOOKING_SUPERVISOR`, `BOOKING_TALT_COMMENTS`) at booking creation so Approval Queue and `onBackendEdit` decisions update existing Google Doc tabs in-place; added `Config!WEBAPP_EXEC_URL` (with `/dev` fallback) to both status decision emails and the 7:00 AM digest email; updated email subject to `[SciFairBooking] {{Booking Status}}: {{Title}} ({{Tab Booking Title}})` and closing signature to `Cheers,\n\nMUIDS Science TALT`.
> * **`HoD` Teacher Clearance & Approval Queue UX (`00_Config.js`, `01_AuthService.js`, `ApprovalQueue.html`, `ApiClient.html`, `06_Router.js`):** Mapped `HoD` strictly to Teacher clearance (`STAFF_ROLES = ['TA', 'LABTECH', 'ADMIN']`); converted Approval Queue Room and Supervisor selectors to single-click radio pills (`Chem Lab 2`, `Bio Lab 1`, `Bio Lab 2`; `Fern`, `Kris`, `Mek`, `Win`, `Mai`, plus `Teacher` revealing a `Teacher`/`HoD` dropdown); added processing spinner + double-click lock; and enforced required feedback on `REJECTED` and `NEEDS CLARIFICATION`.
> * **Aligned Weekly Grid, Semantic Slot Colors & iPadOS Optimization (`Styles.html`, `WeeklyView.html`, `DailyView.html`, `Modals.html`, `ApiClient.html`):** Aligned `P4`–`P8` period rows across Monday–Friday via CSS `subgrid`; updated slot colors (`APPROVED` = green, `PENDING`/`NEEDS CLARIFICATION` = yellow, `Open / Bookable` = blue, `Lab Class` = red); prevented iPadOS Safari/Chrome input auto-zoom (`16px` touch inputs), added native `<select>` inventory quick-pickers alongside `<datalist>`, and replaced popup-blocked `window.open()` with an in-app Booking Result Modal.
> * **Manual Production Reset (`99_ProductionReset.js`):** Added SuperAdmin-only `resetProductionDatabase()` (Apps Script Editor console only, excluded from `onOpen()` menu) to clear `Queue`/`Logs`/`Stats`, rebuild `Schedule` from `Temp`, and restore production lead-time config (`MIN_ADVANCE_BOOKING_DAYS = 2`, `ENABLE_ADVANCE_LEAD_TIME_LOCK = true`) while keeping `Dummy: Test` intact.

## **Version 3.0.2 — Benchmark Release 🚀**

**Release Date:** November 25, 2026

> * **Benchmark Promotion (`v3.0.0a` → `v3.0.2`):** Consolidated security hardening, fail-closed authentication, `withScriptLock_` concurrency protection, `NEEDS CLARIFICATION` stock holds, `Stats` sheet telemetry, `ScriptProperties` secret externalization, server-side Stealth Gateway PIN verification, 3-pass `mapHeaders_()` matching, `Input/` `.gitignore` protection, and aligned documentation (`v3.0.2`).

## **Planned Future Enhancements (Post-v3.0.2)**

> * **Form Submission — Skip Incomplete / Blank Material & Chemical Rows:** Upon booking submission (`handleStudentSubmit` in `ApiClient.html` / `BookingForm.html`), ignore/skip any incomplete or blank equipment and chemical rows instead of requiring manual row deletion (`X`), and optionally reset/clear form rows after a successful submit.

## **Version 3.0.2b — Pre-Release Audit & Synchronization**

**Release Date:** November 25, 2026

> * **6-Pillar Pre-Release Rollup:** Incremented version to `v3.0.2b` across `00_Config.js`, client fallbacks, `test/run_tests.js`, and `docs/*.md`.
> * **3-Pass Header Mapper & Pre-GitHub Hygiene:** Verified `mapHeaders_()` exact/prefix/substring matching across live sheet columns (`01_AuthService.js`, `02_DatabaseService.js`, `03_InventoryService.js`), added `Input/` to `.gitignore`, and confirmed `14/14` offline unit tests + zero sensitive literals across active files.

## **Version 3.0.2a — Secret Externalization & Public-Repository Hygiene**

**Release Date:** November 25, 2026

> * **ScriptProperties Secret Externalization (`00_Config.js`, `06_Router.js`):** Added `getScriptProp_(key)` and `setupScriptProperties_(configObj)` backed by `PropertiesService.getScriptProperties()` for all Google Workspace IDs, deployment URLs, and SuperAdmin identity, failing closed with `CONFIG_MISSING_PROP:<key>` when unconfigured.
> * **Server-Side Stealth Admin Gateway PIN & Dynamic Links (`Footer.html`, `Modals.html`, `06_Router.js`):** Removed hardcoded client PIN check and hardcoded Workspace URLs from HTML partials; added authenticated `apiVerifyAdminGatewayPin(pin)` (`requireStaffAccess_` + `ScriptProperties` verification) returning dynamic resource links only upon valid Staff PIN unlock.
> * **Dynamic Support Contact & Public-Repo Hygiene:** Replaced hardcoded contact emails in `Header.html` and `06_Router.js` with `Config!SUPPORT_CONTACT_EMAIL`; added `.gitignore` and `App_Script/.clasp.json.example`; and scrubbed raw Workspace IDs from `docs/*.md` using symbolic placeholders.

## **Version 3.0.1a — Security Hardening, Locking, Data Integrity & Docs Alignment**

**Release Date:** November 25, 2026

> * **Fail-Closed Identity & RBAC Gatekeepers (`01_AuthService.js`, `06_Router.js`):** Removed Web App fallback to `Session.getEffectiveUser()`, introducing `getActiveUserEmailOrThrow_()` (`AUTH_DENIED`), exact `@domain` matching after the last `@`, server-side `requireStaffAccess_()` on `apiAdminFlushCache`, `apiBlockLabClassSlots`, and `apiProcessTaltDecision`, server-authoritative project ownership/period validation in `apiSubmitStudentBooking`, `_`-suffixing of internal helper functions, removal of unauthenticated legacy RPC aliases, canonical `'Admin'` mapping for SuperAdmin, and removal of legacy `'TALT'` role string checks.
> * **Shared `ScriptLock` & Flush (`02_DatabaseService.js`, `06_Router.js`):** Introduced `withScriptLock_(timeoutMs, fn)` using `tryLock()`, `SpreadsheetApp.flush()`, and `finally` release across all three mutating endpoints (`apiSubmitStudentBooking`, `apiBlockLabClassSlots`, `apiProcessTaltDecision`), fixing concurrency races on approval capacity checks.
> * **Inventory & Enum Consistency (`00_Config.js`, `02_DatabaseService.js`, `03_InventoryService.js`):** Retained equipment/chemical stock holds and supervisor conflict protections on `'NEEDS CLARIFICATION'` rows, added `'UNAVAILABLE (Lab Class)'` to `QUEUE_STATUSES`, trimmed unused `SCHED_STATUSES`, scaled `Queue` validations dynamically past row 500, added `mapHeaders_()` column mapping, and generated UUID-unique `SF-` / `BLK-` keys per batch slot.
> * **XSS, Injection, Version Sync & Mandatory `Stats` Sheet:** Added `escapeHtml()` and `safeDocUrl()` across all client `.innerHTML` templates; expanded `sanitizeFormulaCell_()` to `\t` and `\r`; escaped `$` in `04_DocService.js` `replaceText()`; added `createStatsSheetIfMissing_()` & `recordUsageStat_()` for `Config`/`Logs`/`Stats` parity; added automatic `APP_VERSION` sync on existing `Config` sheets; fixed Access Denied double-`v` rendering (`escapeServerHtml_`); fixed Staff Weekly View period selection; added `.table-responsive` wrappers & 44px touch targets; and aligned all `docs/*.md` specifications, lifecycle/failure-mode/rollout runbooks, and 32-row `Evidence Level` UAT checklist to `v3.0.1a`.

## **Version 2.4.0b — Spreadsheet Hygiene, Formula Injection Guard & UI Polish**

**Release Date:** November 24, 2026

> * **Spreadsheet Concurrency & Hygiene (`SpreadsheetApp.flush()`):** Applied `SpreadsheetApp.flush()` calls prior to `lock.releaseLock()` in `apiSubmitStudentBooking` and `apiBlockLabClassSlots`, as well as after decision logging.
> * **Formula Injection Defense (`sanitizeFormulaCell_`):** Added input sanitization across string fields written to `Queue` and `Logs`, prefixing spreadsheet formula trigger characters (`=`, `+`, `-`, `@`) with `'`.
> * **Date Dropdown Visual Week Dividers:** Inserted unselectable disabled separator dividers (`──────────────────────────────`) between calendar weeks across date selectors.
> * **Auto-Scroll Navigation & `include()` Template Evaluation:** Added smooth scroll-to-top on view navigation and evaluated sub-templates inside `include()`.
> * **Stealth Admin Gateway Telemetry & Evergreen Doc Names:** Bound `window.APP_DATA` metrics to the Stealth Admin Gateway modal and removed version numbers from `docs/*.md` filenames.

## **Version 2.4.0a — Modularization & Lab Oops OS Standards Compliance**

**Release Date:** November 24, 2026

> * **Modular Architecture (`App_Script/`):** Refactored monolithic `Code.gs` and `Index.html` into 7 single-responsibility server modules (`00_Config.js`–`06_Router.js`) and 11 client component partials.
> * **Standard Response Envelope (`Result<T>`):** Universalized client-server RPC responses with `{ ok, success, data, message }`.
> * **Config-Driven Advance Booking Rule & School-Day Digest:** Added `MIN_ADVANCE_BOOKING_DAYS` / `ENABLE_ADVANCE_LEAD_TIME_LOCK` in `Config`, restricted `sendDailyTaltDigest()` to Day A–E, sorted `Use from Lab` items above bring-own items with itemized review lines in Google Docs, and simplified navigation tab titles.

## **Version 2.3.1 — Booking Test Document Configuration**

**Release Date:** November 24, 2026

> * **Dedicated Booking Test Project Doc:** Configured the sandbox project document (`<TEST_SANDBOX_DOC_ID>`) for end-to-end Doc tab cloning tests without modifying live student project files.

## **Version 2.3 — Staff Unrestricted Booking Lead-Time**

**Release Date:** November 24, 2026

> * **Backend Lead-Time Bypass:** Separated `taltBookableDates` (staff unrestricted future school dates) from student `bookableDates` advance filters with dynamic View Switcher preview.

## **Version 2.2 — Weekly Default View (MMM-dd) & Stats & Logs**

**Release Date:** November 24, 2026

> * **Weekly Default Landing View:** Replaced Monthly View with 5-day MON–FRI **Weekly View**, standardized `MMM-dd` formatting, and added the **Stats & Logs** KPI/chart/audit-log dashboard.

## **Version 2.1 — Role-Adaptive Daily View, View Switcher & Whitelist Access**

**Release Date:** November 23, 2026

> * **Role-Adaptive Daily View:** Single-column view for students vs 3-room matrix for staff, active project header pill, staff-to-student view switcher, and `WHITELIST_EMAILS` support.

## **Version 2.0 — Visual Calendar, Document Tabs & Live Sheet Alignment**

**Release Date:** November 22, 2026

> * **Single-Doc Multi-Session Storage:** Adopted Google Docs Document Tabs API (`Book # (MMM-dd)` with `?tab=` deep links), 4-rows-per-day Schedule sync, in-app approval queue, soft room cap warning, and 7:00 AM digest.

## **Version 1.1 — Two-Workbook Separation & Dynamic Inventory**

**Release Date:** November 22, 2026

> * Split Student View and Backend Workbooks, added real-time stock subtraction, Chemicals state/unit locking, supervisor conflict filtering, and Saturday archiving.

## **Version 1.0 — Initial Prototype**

**Release Date:** November 22, 2026

> * Established core booking workflow, grade-locked lunch periods (`G11: P4`, `G12: P5`, `G10: P6`, `All: P8`), and advance lead-time validation.
