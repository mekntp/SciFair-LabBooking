# Engineering DevLog — Lab Oops OS (Project 13)

Architectural notes, debugging lessons, and technical constraints recorded across `v3.2.5` -> `v3.7.0a`.

---

## 2026-12-22 — `v3.7.0a`: Phase B Draft — UX Overhaul Pass 1 (Shell, Grouped Nav, CSS Tokens, Modals, iPad & Ack Pill `👌`)
- **CSS Architecture & Contrast (B1):** Centralized `:root` color and z-index tokens (`--z-popover: 900`..`--z-toast: 3200`) and all 12 previously undefined utility classes in `Styles.html`, migrating `ProjectsDirectory.html`'s inline `<style>` block out into `Styles.html` with zero `<style>` tags left in partial templates. Unified My Bookings badges onto `.status-tag.st-*` and darkened low-contrast tokens (`#047857`, `#64748b`, `#0f766e`) plus `prefers-reduced-motion`.
- **Zero-Regression Grouped Navigation (B2):** Used a CSS `.nav-group-flat` (`display: contents`) toggle in `Header.html` + `applyRoleUIState()` so Student (4 flat tabs) and Teacher/HoD Observer (5 flat read-only views) keep identical flat tab layouts while Staff/Admin get single-row grouped dropdowns (`Calendar ▾`, `Logs & Blocks ▾`, `Directory & Stats ▾`, `Admin ▾`) without duplicating any of the 13 `nav*Btn` IDs or 4 badge spans.
- **Sticky Modals, Focus-Restore, iPad Touch & `👌` Ack Pills (B3):** Pinned `.modal-header` and staff action footers sticky inside `.modal-box`, simplified `#editBookingModal` to a single-step diff-email checkbox + `Save Changes`, made Review modal Prep override explicit with `"Same as Supervisor"` / `"Custom Prep Override"` + `"Reset to Supervisor"` + compact ack badges, auto-disabled `#equipCondUnavailQty` for unusable equipment statuses, aligned all 3 `aria-labelledby` mismatches (`wedP8ModalTitle`, `manageBlkModalTitle`, `stealthModalTitle`), added `openModalEl()`/`closeModalEl()` focus-restore stack + complete `Escape`/click-outside coverage, wrapped `#blockWeekGrid` in `.week-grid-scroll` (`grid-template-rows: auto`), expanded `44×44px` targets to `max-width: 1024px` / `pointer: coarse`, and standardized acknowledged TALT pills to show `👌` right after the staff name across Slot Detail, Booking Logs, Staff Dashboard, and Review Modal.

---

## 2026-12-22 — `v3.6.2`: Phase A Pre-Release Security, Reliability, Tier 2 Hardening, Outbox Col 12 & Ops Docs Sync
- **Security & Privacy Hardening (A1):** Closed `S2` notification and `BookingOps` data-leak vectors (`apiGetNotifications` passing boolean `roleInfo.isStaff` + advised-project Observer filtering + newest-30 reverse; `apiGetInitialAppData` `attachBookingOps_` attaching all 5 Prep/Ack fields + checklist/incidentNote strictly to Staff, `sessionGroup`/`overnightHold` only to owner `myBookings`/owned `activeBookings`, and zero `BookingOps` fields to redacted non-owner `activeBookings`). Added student ownership check in `apiSaveBookingTemplate()`, normalized `Admin` role case-insensitively with guaranteed `SUPERADMIN_EMAIL -> 'Admin'`, and guarded public trigger entrypoints (`drainOutbox`, `reconcileOrphanDocTabs`, `runNightlySelfAudit`) with argument clamping / no public `force` bypass / 30s `ScriptCache` throttle (routing internal RPC kicks to private `drainOutbox_()`).
- **Client Crash Repairs (A2):** Eliminated undefined `currentUser` and nonexistent `loadAppData()` in `Script_AdminCalendar.html` and `Script_BookingForm.html`, fixed `projectKey` resolution (`APP_DATA.projects[idx].projectId`), stripped live DOM `tr` nodes from waste rows before `callServer()`, switched `#adminTemplateEditModal` to `.modal-backdrop` with backdrop-close, fixed `suggestBestSupervisorForSlot()` (`taltRadioOrder`), and fixed `computeStaffWasteRollup()` (`it.item` + local `formatDateYMD(dt)`).
- **12-Column `Backend!Outbox` (`PayloadJson`) & Delivery Reliability (A3):** Right-appended Col L (`PayloadJson`) non-destructively in `ensureOutboxSheet_()`, apostrophe-prefixed Outbox ISO timestamps, derived `projectId` in `parseQueueRow_()`, prevented duplicate tab creation on `DOC_CREATE` + synced non-`PENDING` status after create, threw `DOC_PENDING_CREATE` on blank `docUrl` in `DOC_SYNC`, added stale-worker verification in `finalizeOutboxJob_()`, reclaimed blank/NaN leases in `claimOutboxJobs_()`, moved `writeEmailSentMarker_()` after delivery success with `{ throwOnError: true }`, fixed `dispatchOutboxDeadJobAlert_()` (`fields`/`buttons`), and wired `NOTIFY_CALENDAR_IMPACT` to read `PayloadJson.impactReason`.
- **Calendar, Rollover, Domain Guards, F15 & QoL (A4):** Added `isValidIsoDate_()`, extracted `rebuildScheduleGridFromTemp_()` (no `setupTriggers_()` under lock) + `previewHash`/`expectedPreviewHash` (`CONFLICT_RELOAD`), hardened `apiTermRolloverArchive()` (past-only cutoff, excludes `BLK-`/non-terminal rows, redacts Col U `answeredBy`, commits archive before queue rewrite, rebuilds Schedule, prunes `Outbox`/`BookingOps`), added `apiUpdateEquipmentCondition()` `conflictingBookings[]` warning, suppressed non-staff Teacher Supervise Chat ack button, hardened `apiAcknowledgeTaltAssignment()`, `apiStudentCancelBooking()`, `onBackendEdit()` multi-row pastes, `apiUpdateBookingFromLog()`, `apiSubmitChemicalPrepBatch()`, `apiStudentUpdateBooking()`, `08_ProjectsDirectory.js` UTF-8 chunking + `createSafeDocElement()` `"No Doc"` pill, `99_ProductionReset.js` cleanup, `CHAT_TALT_APPROVED_ASSIGNMENT` template registration, `data-ack-role` single-modal flow, and `apiGetSystemHealth()` `'ERROR'` preservation + 10-tab audit count.

---

## 2026-12-19 — `v3.6.1b`: Post-QA Bug Fixes, Deselectable Pill UX, Multi-Day Equipment Maintenance & Smart Next-Bookable-Week
- **Root Causes Diagnosed & Fixed:**
  1. **Empty Equipment Condition Dropdown + Save Bug (B1):** `getEquipmentInventoryList()` checked `APP_DATA.inventory.equipment` instead of filtering the flat `APP_DATA.inventory` array (`category === 'equipment'`); `saveEquipmentCondition()` passed callbacks to Promise-based `callServer()`; and `apiUpdateEquipmentCondition()` called nonexistent `invalidateInventoryCache_()` instead of `invalidateLabInventoryCache_()`. Added non-destructive `MaintenanceStartDate` / `MaintenanceEndDate` (`yyyy-MM-dd`) date-only window support in `computeEffectiveEquipmentStock_()` / `getAvailableStockForSlot_()`.
  2. **Review Modal Prep Pills & Chat Card Fix (B2):** Replaced `#revPrepAssignee` dropdown with `#revPrepRadios` + `#revPrepTeacher` mirroring Supervisor until manually changed, and added click-again deselection across Room, Supervisor, and Prep pills. Fixed `finalizeBookingStatusChange_()` to forward `prepAssignee` + `actionTimestamp` into `dispatchBookingDecisionNotification_()`, and fixed `buildSpaceStatusCardOpts_()` where `resolveMessageTemplate_()` returned an object instead of `.body` string.
  3. **Booking Logs Prep Edit (B3):** Added `#editBookingPrep` in `#editBookingModal` and persisted edits to `Backend!BookingOps` (`upsertBookingOpsRow_()`) + `StaffActivityAudit` inside `apiUpdateBookingFromLog()`, preserving `Backend!Queue` at strictly 26 columns (`A–Z`).
  4. **Silent Chemical Prep Edit Button (B4):** `#chemPrepEditModal` used undefined `.modal-overlay` instead of `.modal-backdrop` from `Styles.html`, causing the modal to unhide inline off-screen at the bottom of the tab. Switched to `.modal-backdrop` with backdrop click-to-close and hardened `findChemPrepBatchById()`.
  5. **Multi-Week Break Calendar Jump (B5):** `Script_State.html` passed nonexistent `data.availableDates` to `getActiveSchoolWeekMonday()`, causing it to fall back to a `+7d` weekend-only jump. Added `findFirstNextBookableDate()` + `hasOpenSlotOnDate()` scanning `getAllowedBookableDates()` / `APP_DATA.sortedDates` so Weekly View and Daily View land directly on the first eligible open school week across multi-week breaks.

---

## 2026-12-18 — `v3.6.0`: Phase 4 Admin Calendar Manager, Lab Ops, Weekly Report, Governance & Accessibility
- **Academic Calendar Manager & `Backend!StaffActivityAudit`:** Built Admin-only `apiGetAcademicCalendar()`, `apiPreviewAcademicCalendarChanges()`, and `apiApplyAcademicCalendarChanges()` with read-only Impact Preview detecting day-cycle lunch collisions (`BLK-` vs student `P4`/`P5`/`P6`) and bell-schedule period timing shifts, plus bulk/per-row resolution (`NOTIFY` via `Backend!Outbox` `NOTIFY_CALENDAR_IMPACT`, `CLEAR`, `NONE`) under `withScriptLock_()`. Added `Backend!StaffActivityAudit` with automatic PIN/token redaction (`redactAuditSensitiveFields_()`).
- **26-Column Queue Parity Preserved (`Backend!BookingOps` & `Backend!BookingTemplates`):** Stored Day-of Prep/Cleanup/Check-In/Returned timestamps, `IncidentNote`, `SessionGroup`, and `OvernightHold` in dedicated lazy sheet `Backend!BookingOps` (joined onto bookings in `apiGetInitialAppData`) and reusable templates in `Backend!BookingTemplates`, keeping `Backend!Queue` strictly 26 columns (`A–Z`) with zero legacy test breakage.
- **Equipment-Only Condition Tracking & Hazcard Auto-Suggest:** Added optional right-appended Equipment condition columns (`ConditionStatus`, `UnavailableQty`, `LastInspectedDate`, `MaintenanceNotes`) strictly ignoring Chemical rows (no chemical expiry/lot tracking), and optional chemical risk auto-suggest columns (`Default_Hazards`, `Default_Control_Measures`, `Default_Disposal`) with instant Risk Assessment auto-population.
- **Weekly Report, Governance & Single-Language WCAG Pass:** Added weekly-only `apiGetWeeklyReport()`, Admin-only `apiTermRolloverArchive()` (preview + `ARCHIVE_TERM` confirmation + optional PDPA redaction), `apiGetSystemHealth()`, role-isolated `apiGetNotifications()`, and a complete WCAG accessibility pass (`lang="en"`, modal `role="dialog"` + focus trap + no accidental backdrop close on review/edit forms, `role="tablist"`, `<label for>`, keyboard-enabled controls, `scrollIntoView()`, non-color status cues, `44×44px` mobile targets, zero backticks / raw closing tags / `alert()` / `confirm()`, zero Bilingual toggle).

---

## 2026-12-18 — `v3.5.0`: Phase 3 Core Student & TALT Operations + Admin Message Templates
- **Chemical Prep Lifecycle & Per-Group Split Breakdown:** Non-destructively extended `Backend!ChemicalPrepLog` with 4 lifecycle columns (`Status`, `CompletedBy`, `CompletedAt`, `UpdatedAt`), added `apiUpdateChemicalPrepBatch()` (`COMPLETE` / `EDIT` / `CANCEL` under `withScriptLock_()` + optimistic concurrency), cleanly unlocking `prepBatchId` on `Queue!Chemicals` when cancelled. Added room-grouped Split & Distribution Breakdown tables in UI and printable split sheets.
- **Admin Message Templates Registry & Modal:** Added `Backend!MessageTemplates` (7 cols) with `DEFAULT_MESSAGE_TEMPLATES_` fallback, `< 90 KB` `ScriptCache`, strict `requireAdminAccess_()` (`role === 'Admin'`), allowlist `{{placeholder}}` validation, and an Admin-only modal inside `includeStaffUi`. Persisted the pattern to global `lab-oops-standards/SKILL.md` (§21).
- **Booking Tracker, Staff Operational Dashboard, Nightly Audit & Auto-Suggest:** Added read-only progress stepper + Next Action callout in *My Bookings*; lazy-loaded `staffDashboardTab` with isolated Applicant Summary (`apiGetStaffDashboardSummary()` via `readProjectsTable_({ includeInactive: true })`) and Daily/Weekly Waste Collection Rollup; daily 03:00 AM `runNightlySelfAudit()` trigger (silent on `HEALTHY`, Chat `cardsV2` alert on `WARN`/`ERROR`); Review Modal **✨ Auto-Suggest** supervisor ranker; and `M2-01` `try/finally { tmplDoc.saveAndClose(); }` in `04_DocService.js`.

---

## 2026-12-18 — `v3.4.3`: Phase 2 Outbox Resilience, Performance, Cleanup & Read-Only CI
- **Short-Lock Reserve-and-Persist + `Backend!Outbox`:** Decoupled Google Docs creation/sync, Gmail notifications, and Google Chat posts from `withScriptLock_()` in `apiSubmitStudentBooking()` and `apiSubmitStudentClarification()`. Mutations now persist `Queue` (`SyncStatus = 'DOC:PENDING'`) + `Schedule` + ID-only `Backend!Outbox` jobs and release the lock immediately. `drainOutbox()` (1-minute trigger + client fire-and-forget `apiKickOutbox()`) claims jobs with a 5-minute lease, runs Docs/Mail/Chat outside the lock, coalesces duplicate `DOC_SYNC` jobs per booking, backs off `1/5/15/60` minutes, marks `DEAD` + alerts Google Chat after 6 attempts, checks `MailApp.getRemainingDailyQuota()`, and writes an at-most-once sent-marker before sending emails.
- **Spreadsheet, Cache & Student Payload Optimization:** Added `rebuildScheduleSlotsBatch_()` (single `Queue`/`Schedule` read per batch), removed per-submit/per-block `applyDataValidations_()`, memoized `readSupervisorsDirectory_()` and `getLabInventoryList_()` per execution, replaced `matchedProjects.some()` loops with `Set`/`Map` lookups, sampled `VIEW_APP` stats (`VIEW_APP_SAMPLE_EVERY = 10`), chunked `TutorialStatus` cache keys (`< 90 KB`), omitted `Script_StaffWorkflows.html` + staff partials from student `doGet()` renders, debounced/paginated Booking Logs, and patched single Chem Prep cards without losing checkbox focus.
- **Cleanup & Read-Only CI:** Single-sourced `APP_VERSION` (`v3.4.3`), deleted `test/run_tests.js`, consolidated sandbox mocks into `tests/helpers/gas-sandbox.js`, made `tests/gas-unit.test.js` aggregate all failing suites, added `package.json` + read-only `.github/workflows/ci.yml`, unified item-availability labels across `04`/`05`/client, and consolidated `Footer.html` RPC wrappers into `runRpcAction()`.

---

## 2026-12-18 — `v3.4.2`: Phase 1.5 Queue Schema Foundation (`QUEUE_COL`, `SyncStatus` & Decoupled `BK-` IDs)
- **Single-Source `QUEUE_COL` Enum & 26-Column (`A–Z`) Parity:** Appended Column `Z` (`SyncStatus`) to `BACKEND_QUEUE_HEADERS_` and derived `QUEUE_COL` (`IDX`, `COL`, `HEADER`, `WIDTH`) plus `getQueueReadWidth_()`, `getQueueCell_()`, and `buildQueueRowValues_()` directly from `BACKEND_QUEUE_HEADERS_`. Replaced all scattered magic column numbers (`getRange(row, 12)`, `r[11]`, `Math.max(21|24|25, ...)`) across `02_DatabaseService.js`, `03_InventoryService.js`, `05_NotificationService.js`, `06_Router.js`, `07_BookingMutations.js`, and `99_ProductionReset.js`, and aligned both `apiSubmitStudentBooking()` and `apiBlockLabClassSlots()` to write exact 26-column rows.
- **Decoupling `BK-yyyyMMdd-xxxxxx` from Google Docs `tabId`:** Prepared for Phase 2's asynchronous `Backend!Outbox` by generating collision-checked `BK-yyyyMMdd-xxxxxx` IDs (`Asia/Bangkok` date + 6 uppercase alphanumeric chars) before Docs tab creation (`generateBookingId_()`), while keeping `BLK-*` unchanged and preserving 100% compatibility with historical `t.*` rows. Added `resolveDocTabId_(docUrl, bookingId)` in `04_DocService.js` so every Doc update/sync extracts `tabId` from the stored `docUrl` (`?tab=t.xxxx`) and only falls back to `bookingId` when `?tab=` is absent and `bookingId` matches legacy `^t.`.
- **Sync Status Tracking & Client Badge Readiness:** Recorded `SyncStatus = 'DOC:OK'` after synchronous Doc creation/sync and `'DOC:FAILED'` on non-fatal Doc sync warnings (leaving `''` for `BLK-` and untouched legacy rows). Updated `renderBookingIdBadge()` and Slot Detail Doc link renderers to show non-clickable `"Doc pending"` / `"Doc sync failed"` pills cleanly while keeping legacy valid-URL rows identical to `v3.4.1`.

---

## 2026-12-16 — `v3.3.7a`: Period 8 Partial Room Blocking (`0` / `1` / `2` Open Slots)
- Added backward-compatible `Backend!Queue` Col Y (`Open Slots`) and `getEffectiveRoomCap_()` in `02_DatabaseService.js` so `P8` / `P8 (30min)` setup blocks (e.g., lab class benches pre-set for next-day P1) can leave `1` or `2` SciFair slots open while `P4–P6` remain strictly full-blocked (`0`).
- Partial P8 blocks carry no TALT supervision (`supervisor: ''`, excluded from `findTaltSlotConflicts_()` and Bulk Assign TALT), still deduct occupied equipment from live slot stock, hide their internal setup cards in Student View (showing only the reduced open count), and display `.slot-partial-setup` cards in Staff/Observer views.

---

## 2026-12-15 — `v3.3.6e`: Multi-Unit Inventory Separator, `Book Again` Carry-Forward, Live Row-Order Sorting & Weekly Auto-Advance
- Parsed `Student!Lab Inventory` Column E comma-separated units (`units: string[]`) and live row index (`sheetOrder`) in `03_InventoryService.js`, wiring inline `.eq-unit` / `.ch-unit-sel` selectors, server-side `normalizeItemMultiUnit_()`, and 4-tier `sortItemsByInventoryOrder_()` (`Approved` → `Pending` → `Bring own` → `Declined` by live `sheetOrder`) across Queue, Docs, Emails, Review/Detail Modals, Logs, and Prep Print Sheets.
- Added server-verified `applySourceBookingCarryForward_()` in `07_BookingMutations.js` for `Book Again` duplicates (carries `Approved` + `remark` on unchanged items + non-conflicting `labRoom`, leaves `supervisor` empty, strips `prepBatchId`, keeps overall status `PENDING`).
- Added `getActiveSchoolWeekMonday()` in `Script_State.html` (and fixed `getMondayOfDate()` to true ISO Monday) so Weekly View auto-advances on weekends and end-of-week holidays while keeping mid-week holidays and Thu/Fri school days on the current week.

---

## 2026-12-15 — `v3.3.6d`: `HtmlService` `document.write` Hardening, 6:45 AM Digest & `#Row.Col` Doc Standard
- Resolved the live `/dev` loading hang (`Uncaught SyntaxError: Failed to execute 'write' on 'Document': Invalid or unexpected token` in `mae_html_user.js`) by bypassing `HtmlService.createTemplateFromFile()` for non-scriptlet partials in `06_Router.js` (`include()`) and transpiling all 6 `<script>` blocks (`Footer.html` + `Script_*.html`) to pure single-line ES5 strings (`0` backticks, `<\/` and `\x3c` HTML/RCDATA tag escaping, `\uXXXX` non-ASCII escapes), guarded permanently by `TC-V336D-01`.
- Aligned Master Template Doc tables with the `#Row.Col` standard (`{{#Waste1.1}}`, `{{#Treat1.2}}`, `{{#Dispose1.3}}`, `Hazards` Risk header, `{{#ClarifyQuestion1.1}}`, `{{#ClarifyAnswer1.2}}`) and moved `sendDailyTaltDigest` to 6:45 AM excluding `BLK-` Lab Classes.

---

## 2026-12-08 — `v3.3.6b`: Pre-Release Optimization, Dead-Code Cleanup & `v3.3.5a/b` Consolidation
- Removed 4 unused functions (`isInventoryListedItem_`, `updateBookingTabItems_`, `buildBookingChatActionButtons_`, `addBlockSlot`) and centralized `RISK_TOPICS` lookup via `getRiskTopics_()` in `00_Config.js` across `04_DocService.js` and `07_BookingMutations.js`.
- Consolidated `v3.3.5a–v3.3.5b` features: 24-col `Backend!Queue` (V: `Subject`, W: `Risk Assessment JSON`, X: `Source Booking ID`), `EXPIRED` status auto-transition, PIN-free Booking Logs `Details`/`Expand ↗` section auto-scroll + bulk toolbar (no Bulk Approve), `"Hazards"`-suffixed 6 Risk Topics with subtitles/examples, and version-scoped `Backend!TutorialStatus` reset (`AppVersion === APP_VERSION`).

---

## 2026-11-28 — `v3.3.4a`: Booked Lab Class Slot Manager (`BLK-*`)
- Added `apiManageLabClassBlock()` (`07_BookingMutations.js`) supporting non-row-shifting updates (date/period/title/room/supervisor/occupied equipment/remark with dual-slot `rebuildScheduleSlotRow_` on reschedules) and clean `release` (`REJECTED` status + `OPEN` Schedule restoration), exposed across `#bookedLabClassesSection` in `RoomBlocker.html`, `#labClassManageModal` in `Modals.html`, Daily View `#slotDetailModal`, and `Booking Logs`.

---

## 2026-11-28 — `v3.3.3a`: Codebase & Docs Cleanup + Execution/Doc Optimization
- Added per-execution `openSpreadsheetCached_()`, `getStudentSS_()`, and `getBackendSS_()` helpers in `00_Config.js` (keyed by spreadsheet ID + `SpreadsheetApp` identity for test isolation) replacing ~38 repeated `SpreadsheetApp.openById()` calls, alongside `getLabInventoryList_(optStudentSS)` handle reuse.
- Added single-pass `syncBookingDocTab_()` in `04_DocService.js` so `finalizeBookingStatusChange_()` and `apiUpdateBookingFromLog()` perform review field, item table, and clarification table updates in 1 Google Doc open/save cycle instead of 2–3.
- Unified `mapHeaderColumns_()`, `getValidatedQueueSheet_()`, `deductSlotItemsFromMap_()`, `assertItemsCategoryStock_()`, batched Queue `setValues()` writes, client `setModalDocLinkBtn()`, all 5 `Script_*.html` `@exports` headers, and `docs/*` + `tests/test-manifest.json` (`TC-V332A-01`, `TC-V333A-01`).

---

## 2026-11-28 — `v3.3.2a`: CLEAPSS Year (Col N) → MUIDS Min Grade (Col M) Menu Converter
- Added `parseCleapssYearToMinGrade_()`, `convertCleapssYearToMinGrade_()`, and **Convert CLEAPSS Year (Col N) → Min Grade (Col M)** (`menuConvertCleapssYearToMinGrade()`) so Staff can paste UK CLEAPSS year labels (`Y7`–`Y9`, `Y10`–`Y12`, `Y13`, `TT`) into `Student!Lab Inventory` Column N and batch-convert them into MUIDS `Min Grade` (`10`, `11`, `12`, `TT`) in Column M without overwriting blank/`-` cells.

---

## 2026-11-28 — `v3.3.1a`: CLEAPSS Concentration Limits, Volumetric Flask Prep Tally & Deterministic Equipment Validation
- **Schema Separation & Non-Destructive Setup (`Lab Inventory` G–M + `Backend!ChemicalPrepLog`):** Separated numeric `Max Conc. Value` / `Stock Conc. Value` from `Max Conc. Unit` / `Stock Conc. Unit` (`M`, `% w/v`, `% v/v`, `-`) so Google Sheets never coerces `15%` into `0.15`. Added `setupLabInventoryColumns_()` (menu + `restructureSheetsSchema_()`) to append missing columns non-destructively and backfill `'-'` defaults while maintaining the strict 5-check `apiRunInternalSheetAudit()` contract via `mapOptionalHeaders_()`.
- **Universal `% w/v` Definition & Privacy Boundary:** Defined `%` uniformly as `% w/v` ($C_{\%\text{w/v}} = C_{\text{M}} \times \text{MM} / 10$) for both solids and liquids alongside exact `% v/v` matching. Server `apiGetInitialAppData()` strips cabinet `stockConcValue`/`stockConcUnit` for non-staff, while Google Docs (`04_DocService.js`) and student modals never render TALT stock-prep math.
- **TALT Prep Calculation, `[10, 100, 250, 500, 1000]` Flask Splitting & Batch Locking:** Implemented client preview (`Script_StaffWorkflows.html`) + authoritative server recomputation (`calculateChemicalPrepBatch_()` / `apiSubmitChemicalPrepBatch()`) under `withScriptLock_`. Totals `> 1000 mL` split into $N \times 1000\text{ mL}$ + rounded remainder flask; confirmed batches stamp `prepBatchId`/`preparedBy`/`preparedAt` into Queue Col N JSON and prevent double-prepping.
- **Internal Storage vs. Display Compatibility:** `"From Lab?"` UI options switched to `"No, Bring your own"` / `"Ask the lab"`, normalizing lab requests to internal `fromLab: 'Yes'` in JSON and `'Yes'` in Google Doc tables (sorting `Approved` -> `Pending` -> `Bring own` -> `Declined`), with custom unlisted items admitted and `Declined`/`Bring own` items releasing held stock.
- **Ephemeral `?` Section Help:** Added section-level `?` triggers (`startBookingSectionHelp()`) flagged `ephemeral: true` so quick field help inside Booking Form never calls `apiMarkTutorialStatus`.

---

## 2026-11-27 — `v3.3.0c`: AI-First Documentation Consolidation & Version Alignment
- Replaced the 4 large space-named markdown files under `docs/` with concise topic-indexed files (`INDEX.md`, `Project_Profile.md`, `CODEBASE_MAP.md`, `SCHEMA_CONTRACT.md`, `ERROR_CODES.md`, `RUNBOOK.md`, `Planning.md`, `DevLog.md`, `CHANGELOG.md`, deduplicated `UAT_Checklist.md`, and 3 ADRs).
- Fixed duplicate UAT numbering (`UAT-25` and `UAT-27` collisions present in `v3.2.5` docs) into clean sequential `UAT-01..UAT-42`.
- Realigned Playwright [tests/e2e-ui.spec.js](../tests/e2e-ui.spec.js) and offline test version assertions dynamically against `APP_VERSION` in [00_Config.js](../App_Script/00_Config.js) (`v3.3.0c`) while updating [tests/test-manifest.json](../tests/test-manifest.json) away from retired `ApiClient.html`.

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
- Chose 1-row-per-user `Backend!TutorialStatus` persistence (see [ADR 0001](adr/0001-tutorial-status-sheet-persistence.md)) paired with 6-hour RAM cache (`CacheService`), client `localStorage` quick cache, and deep-link `?bookingId=` auto-launch suppression so staff/student email links open straight to `#reviewBookingModal` / `#slotDetailModal`.

---

## 2026-11-27 — `v3.2.5`: Production Baseline Freeze & Branching Strategy
- Registered production Deployment `@5` `/exec` URL across `00_Config.js`, Stealth Gateway docs, and baseline archive `Archive/v3.2.5/`.
- Kept `Archive/v3.2.5/` strictly outside `App_Script/` because `App_Script/.clasp.json` has `"rootDir": "."` — placing backup `.js`/`.html` files inside `App_Script/` would cause `clasp push --force` to upload duplicate global symbols into Apps Script.

## 2026-12-19 — v3.6.1a Pass 2
- Completed T4 Equipment Condition modal (`Modals.html`, `Script_StaffWorkflows.html`), T5 actor email + `Asia/Bangkok` `yyyy-MM-dd HH:mm` Chat card subtitle, T6 split Prep/Supervise selector + `BookingOps.PrepAssignee` persistence + 2-button Google Chat `cardsV2` assignment card with optional `<users/USER_ID>` pings, and T7 `Prepared by:` line in `buildChemBatchPrintHtml()`.
- Fixed `TC-V360-GOV1` hardcoded `'v3.6.0'` assertion and appended `TC-V361A-T5`, `TC-V361A-T6A`, `TC-V361A-T7` to `tests/v361a-polish-ack.test.js`.
- Kept `Backend!Queue` untouched at 26 columns (`A–Z`). No commands (`node`, `clasp`, `git`, `npm`) executed.
