# Changelog — Science Fair Lab Booking Portal

All notable changes to Project 13 (**Lab Oops OS**) are documented chronologically below.

---

## [v3.3.7a] — 2026-12-16 *(Pre-Release on `chore/v3.3.5-optimize`, `/dev` synced)*
### Period 8 Partial Room Blocking (`0` / `1` / `2` Open Slots)
- **25-Column `Backend!Queue` (`02_DatabaseService.js`, `06_Router.js`, `07_BookingMutations.js`):** Added backward-compatible Column Y (`Open Slots`) parsed as `openSlots` (`null` on student bookings and full-block Lab Classes; `1` or `2` strictly on `P8` / `P8 (30min)` partial setup blocks). Server enforces P8-only partial blocking (`VALIDATION_ERROR` on `P4`/`P5`/`P6`), sets empty supervisor (`""`) with no TALT supervision conflicts on partial P8 blocks, preserves occupied-equipment live stock deduction, updates `Student!Schedule` to `PARTIAL / SETUP`, and enforces effective room capacity via `getEffectiveRoomCap_()` inside `apiProcessTaltDecision()`, `onBackendEdit()`, and `applySourceBookingCarryForward_()`.
- **Contextual Room Blocker & Manage Modal (`Modals.html`, `Script_StaffWorkflows.html`, `Styles.html`):** Each selected `P8` / `P8 (30min)` slot chip in `#selectedSlotsBox` offers inline `Full (0 open)` / `Partial (1 open)` / `Partial (2 open)` selection (while `P4–P6` stay full-block only); `#labClassManageModal` shows the P8 capacity dropdown and disables Supervisor when `openSlots > 0`; `#reviewBookingModal` displays effective partial room occupancy (`0/1 — Partial P8`, `Lab Class — 0`).
- **Student vs. Staff Calendar Views (`Script_CalendarViews.html`):** Weekly and Daily views compute exact per-room open capacity minus student bookings; Student View hides internal partial P8 setup cards and shows only the reduced total open count (`7 open` instead of `9 open`), while Staff & Observer views render `.slot-partial-setup` cards with `1 open` / `2 open` badges.

---

## [v3.3.6e] — 2026-12-15 *(Pre-Release on `chore/v3.3.5-optimize`, `/dev` synced)*
### Multi-Unit Comma Separator, Book Again Carry-Forward, Live Inventory Row Sorting & Smart Weekend/Holiday Weekly Auto-Advance
- **Multi-Unit Comma Separator (`03_InventoryService.js`, `04_DocService.js`, `05_NotificationService.js`, `07_BookingMutations.js`, `Script_State.html`, `Script_BookingForm.html`, `Script_CalendarViews.html`, `Script_StaffWorkflows.html`, `Styles.html`):** Split `Student!Lab Inventory` Column E (`Unit`) on `","` into `units: string[]` (e.g., `Weighing Paper`: `"sheets, box"` → inline unit `<select>` next to Qty for Equipment and non-CLEAPSS-limited Chemicals; CLEAPSS diluted solutions remain locked to `mL`). Server normalizes submitted units via `normalizeItemMultiUnit_()`, and `qty + unit` displays consistently across Google Docs (`{{#Mat1.3}}`), `#reviewBookingModal`, `#slotDetailModal`, Daily/Individual Prep Print Sheets, Booking Logs, and Emails.
- **`Book Again` Carry-Forward (`07_BookingMutations.js`, `04_DocService.js`, `Script_BookingForm.html`):** `applySourceBookingCarryForward_()` verifies `sourceBookingId` against the same `projectId` on the server, carrying forward `'Approved'` status + TALT `remark` only for unchanged source-approved items (clearing chemical `prepBatchId`/`preparedBy`/`preparedAt`), carrying forward `labRoom` (unless blocked by an active `BLK-` Lab Class on the new slot), leaving `supervisor` unselected (`""`), and keeping overall booking status `'PENDING'`. Any newly added or edited item resets to `'Pending'`.
- **Canonical 4-Tier Live Inventory Row Sorting (`03_InventoryService.js`, `04_DocService.js`, `05_NotificationService.js`, `07_BookingMutations.js`, `Script_State.html`, `Script_CalendarViews.html`, `Script_StaffWorkflows.html`):** Stamped live `Student!Lab Inventory` Column B row index (`sheetOrder`) onto inventory items and unified sorting across Queue writes, Google Doc tabs, `#reviewBookingModal`, `#slotDetailModal`, Prep Print Sheets, Booking Logs, and Emails: Tier 0 `Approved` (`Ask the lab`) → Tier 1 `Pending` (`Ask the lab`) → Tier 2 `Bring own` → Tier 3 `Declined`, ordered strictly by `sheetOrder` within each tier (unlisted custom items last).
- **Smart Weekend & End-of-Week Holiday Weekly Auto-Advance (`Script_State.html`, `Script_CalendarViews.html`):** Fixed `getMondayOfDate()` to true ISO Monday and added `getActiveSchoolWeekMonday(todayStr, availableDates)` so Weekly View stays on the current week during normal school days (including Thu/Fri lead-time-locked school days and mid-week single-day holidays) and advances to the next scheduled school week when no school days remain in the current week (e.g., Fri holiday, Sat, Sun, or full-week break).

---

## [v3.3.6d] — 2026-12-15 *(Pre-Release on `chore/v3.3.5-optimize`, `/dev` synced)*
### `HtmlService` `document.write` Hardening (`VM103` Loading Fix) & Audit Mode A Parity
- **`HtmlService` Script Payload Hardening (`Footer.html`, `Script_State.html`, `Script_CalendarViews.html`, `Script_BookingForm.html`, `Script_StaffWorkflows.html`, `Script_Tutorial.html`):** Transpiled all `<script>` blocks into pure single-line ES5 double-quoted string concatenation (`0` backtick template literals, `0` raw multi-line strings, `<\/` closing-tag escaping, `\x3c` escaping on structural/RCDATA HTML tags, and `\uXXXX` non-ASCII escapes inside JS strings/regexes) to eliminate Google Apps Script `HtmlService` `mae_html_user.js` `document.write()` `SyntaxError: Invalid or unexpected token` (`lab-oops-standards` Incident 1).
- **Direct Static Partial Inclusion (`06_Router.js`):** Updated `include(filename)` to serve non-scriptlet partials (including all 5 `Script_*.html` files) directly via `HtmlService.createHtmlOutputFromFile(name).getContent()` while keeping `createTemplateFromFile()` exclusively for `Header` and `Footer`.
- **Audit Mode A `@exports` Parity & Guard (`03_InventoryService.js`, `06_Router.js`, `07_BookingMutations.js`, `Script_*.html`, `tests/core-security.test.js`, `tests/v335-features.test.js`):** Synced all JSDoc `@exports` headers (`0` dead functions, `0` stale exports) and added permanent `TC-V336D-01` + `core-security` static guards preventing backticks or unescaped HTML/RCDATA tags inside `<script>` blocks.

---

## [v3.3.6c] — 2026-12-09 *(Pre-Release on `chore/v3.3.5-optimize`, `/dev` synced)*
### 6:45 AM Digest Filtering, `#Row.Col` Doc Template Alignment & Waste Sample Helper
- **6:45 AM Morning Digest & Lab Class Exclusion (`02_DatabaseService.js`, `05_NotificationService.js`):** Shifted `sendDailyTaltDigest` trigger from `.atHour(7)` to `.atHour(6).nearMinute(45)` (~6:45 AM) and excluded `UNAVAILABLE (Lab Class)` / `BLK-` rows so the daily digest includes only `APPROVED` (today), `PENDING`, and `NEEDS CLARIFICATION` student bookings.
- **Master Doc Template `#Row.Col` Placeholders (`04_DocService.js`, `docs/SCHEMA_CONTRACT.md`, `lab-oops-standards` skill):** Updated `populateWasteDisposalTable_()` to match `{{#Waste1.1}}`, `{{#Treat1.2}}`, `{{#Dispose1.3}}` and the `Disposal` header (retaining legacy `{{waste1.1}}`/`{{treat2.1}}`/`{{dispose3.1}}` compatibility); updated `populateRiskAssessmentTable_()` to match the `Hazards` header in addition to `Topic`; updated `fillClarifyDocRow_()` and empty-table fallback to populate `{{#ClarifyQuestion1.1}}` and `{{#ClarifyAnswer1.2}}` (retaining legacy `{{#Clarify1.1}}`/`{{#Clarify1.2}}` compatibility). Documented the `#Row.Col` table placeholder nomenclature in `SCHEMA_CONTRACT.md` and `lab-oops-standards/SKILL.md`.
- **Waste Disposal UI Samples (`BookingForm.html`):** Added concrete Waste / Treatment / Disposal examples inside `#wasteSectionWrap` so students see expected entries for chemical solutions and contaminated consumables.

---

## [v3.3.6b] — 2026-12-09 *(Pre-Release on `chore/v3.3.5-optimize`, `/dev` synced)*
### Prep Print Sheets, Approval Sorting & Unlisted Cue, Multiline Clarify, Waste Table, Space Cards & Stealth UI Polish
- **Equipment Prep Print Sheets (`DailyView.html`, `Script_CalendarViews.html`):** Added **Daily Room Prep Sheet** (approved student bookings only, dynamic Period-grouped `P4`–`P8` columns omitting empty periods/slots, `Group ID` sub-headers, merged overlapping items with `Total` + `☐ Picked` column, auto-landscape for 5+ groups) and **Individual Approved Booking Slot Print** (`🖨️ Print Prep Sheet` inside `#slotDetailModal`).
- **Approval Modal Sorting & Unlisted Cue (`Script_StaffWorkflows.html`, `Modals.html`, `Styles.html`):** Sorted Equipment and Chemicals **"Ask the lab" first** above **"No, Bring own"** (preserving original indices); highlighted unlisted `"Ask the lab"` items with an amber row (`.rev-row-unlisted`) and `⚠️ Not in Inventory — Check Lab Stock` badge.
- **Multiline Clarification Boxes (`Modals.html`, `Script_State.html`, `Script_StaffWorkflows.html`, `Script_CalendarViews.html`):** Converted all Staff & Student clarification fields to multiline `<textarea>` with `Ctrl+Enter` (`Cmd+Enter`) newline insertion.
- **3-Column Waste Disposal Table & Blank Risk Copy (`BookingForm.html`, `Script_BookingForm.html`, `04_DocService.js`, `07_BookingMutations.js`):** Replaced Waste textarea with a required 3-column table (`Waste Item`, `Treatment / Neutralization`, `How to Dispose?`) + **"DO NOT write 'Ask teacher'"** warning banner, blocking blank cells or "Ask teacher/staff" on client & server, and cloning Google Doc rows via `{{waste1.1}}`, `{{treat2.1}}`, `{{dispose3.1}}`. Updated blank Risk/Measure fallbacks to `"Students haven't identified the relevant risk"` and `"Students haven't identified a safety measure"`.
- **Google Space `cardsV2` Template & Stealth Admin Polish (`00_Config.js`, `05_NotificationService.js`, `06_Router.js`, `Index.html`, `Modals.html`, `Styles.html`):** Restored 5-line `cardsV2` Space cards with `?bookingId=...&openDoc=1` deep-link; moved `GCHAT_TALT_WEBHOOK_URL` to `Backend!Config` with direct **`💬 Test GChat Webhook`** button; rebuilt Stealth Export/Import UI using native portal `.stealth-pill` toggles.

---

## [v3.3.5c] — 2026-12-08 *(On branch `chore/v3.3.5-optimize`, pre-release verified offline)*
### Codebase Optimization, Dead-Code Cleanup & Pre-Release Sync
- **Dead-Code Removal (`03_InventoryService.js`, `04_DocService.js`, `05_NotificationService.js`, `Script_StaffWorkflows.html`):** Removed 4 unused functions (`isInventoryListedItem_`, `updateBookingTabItems_`, `buildBookingChatActionButtons_`, `addBlockSlot`) and updated `@exports` / `CODEBASE_MAP.md`.
- **Single-Source `RISK_TOPICS` Helper (`00_Config.js`, `04_DocService.js`, `07_BookingMutations.js`):** Extracted `getRiskTopics_()` in `00_Config.js` and replaced duplicated 6-item fallback arrays in `04_DocService.js` and `07_BookingMutations.js`.
- **Version & Docs Synchronization (`v3.3.5c`):** Incremented pre-release suffix `v3.3.5b` -> `v3.3.5c` across `00_Config.js`, all HTML headers/fallbacks, test suites, `README.md`, and `docs/*` (`INDEX.md`, `RUNBOOK.md`, `DevLog.md`, `CODEBASE_MAP.md`, `Project_Profile.md`, `SCHEMA_CONTRACT.md`, `ERROR_CODES.md`, `Planning.md`, `CHANGELOG.md`).

---

## [v3.3.5b] — 2026-12-05 *(On branch `feat/v3.3`, verified offline)*
### Risk Topic `"Hazards"` Rename + Subtitles, Compact Booking Logs Auto-Scroll & Versioned Tutorial Upgrade
- **Renamed 6 Risk Topics (`"Hazards"`) + Subtitles & Examples (`00_Config.js`, `04_DocService.js`, `07_BookingMutations.js`, `BookingForm.html`, `Script_State.html`, `Styles.html`):** Standardized all 6 topics in `ECOSYSTEM_CONFIG.RISK_TOPICS` (`Chemical Hazards`, `Thermal (Heat & Cold) Hazards`, `Sharps & Glassware Hazards`, `Biological & Microbial Hazards`, `Electrical Hazards`, `Mechanical & Physical Hazards`) and rendered concise student subtitles + Risk/Measure examples under each row plus a `?` help trigger (`#btnHelpRiskSection`).
- **Truncated Booking Logs + PIN-Free Section Auto-Scroll (`BookingLogs.html`, `Script_StaffWorkflows.html`, `Script_CalendarViews.html`, `Styles.html`):** Clamped Equipment/Chemicals (2 lines, item count preview) and Feedback (3 lines) in `renderAllBookingsLogTable()` via `.log-table-compact` / `.log-cell-clamp`; added inline **`Expand ↗`** buttons (`equipment`, `chemicals`, `feedback`) and a PIN-free **`Details`** action button calling `openObserverQueueDetail(rNum, focusSection)` -> `openSlotDetailModal(booking, focusSection)`, which auto-expands `#slotRecordedFormBox` (when needed), smoothly scrolls to `#slotDetailEquipSection`, `#slotDetailChemSection`, or `#slotDetailFeedbackSection`, and pulses `.detail-focus-highlight`.
- **`v3.3+` Tutorial Refresh & Full Completion Reset (`00_Config.js`, `Script_Tutorial.html`):** Updated `getTutorialStatusMap_()` / `setUserTutorialStatus_()` (and bumped `CACHE_KEY_TUTORIAL` to `'TUTORIAL_STATUS_MAP_V335B'`) so rows from older `AppVersion`s treat completion as `false` and automatically restart the tour once on login; bumped client key prefix to `scifair_tut_v2:`; expanded Student track to 7 steps (new **6-Topic Risk Assessment** step + refreshed `v3.3.1a–v3.3.5a` guidance), refreshed Teacher track (6 steps), and expanded Staff track to 9 steps (dedicated **Chemical Prep** `#chemPrepTab` and **Booking Logs Bulk Actions & Compact Modal** `#logsTab` steps).

---

## [v3.3.5a] — 2026-12-05 *(On branch `feat/v3.3`, staging `/dev`)*
### Bulk Logs Management, Supervisor Display Names, Risk Assessment, Unlisted Items & `EXPIRED` Workflow
- **Booking Logs Bulk Actions & PIN-Gated Edits/Deletes (`BookingLogs.html`, `Script_StaffWorkflows.html`, `07_BookingMutations.js`):** Added far-left checkbox column and bulk toolbar (**NO Bulk Approve**). Supports **Bulk Assign TALT** (`BLK-` Lab Classes only, initially `"Staff"` on creation), **Bulk Reject** (all non-`REJECTED`/`EXPIRED` rows, zero emails/Space notifications), and **Bulk Delete from Logs** (`BLK-` Lab Classes only, gated by `ADMIN_GATEWAY_PIN` verified server-side; student bookings are never deletable). Log edits (`#editBookingModal` -> `apiUpdateBookingFromLog`) also require `ADMIN_GATEWAY_PIN`.
- **Header Refresh, Navigation Pills & Staff View (`Header.html`, `WeeklyView.html`, `DailyView.html`, `Styles.html`, `Script_State.html`):** Added circular refresh button (`#btnHeaderRefresh`) next to `?` (`#btnOnboardingGuide`), green `This Week` pill (`#weeklyThisWeekBtn`) between `< Prev Week` and `Next Week >`, green `Today` pill (`#dailyTodayBtn`), and hid **My Bookings** (`#navMyBookingsBtn`) in Staff Admin view while keeping it in Student & Simulator views.
- **Supervisor Display Names Everywhere (`01_AuthService.js`, `05_NotificationService.js`, `06_Router.js`, `07_BookingMutations.js`, `Script_State.html`, `Script_StaffWorkflows.html`):** Added `resolveActorDisplayName_()` and client `getSupervisorDisplayName()` to replace raw emails across UI cards, logs, emails, Audit Logs (`reviewer`), and Chemical Prep (`preparedBy`).
- **Unlisted Items, `Distilled water` Enforcement & Availability Highlighting (`03_InventoryService.js`, `04_DocService.js`, `05_NotificationService.js`, `Script_BookingForm.html`, `Script_StaffWorkflows.html`):** Allowed unlisted `"Ask the lab"` items with an `#appDialogModal` warning before submit; forced `Distilled water` to `BRING OWN` on client & server; styled **Lab can provide** (green `#dcfce7`) vs. **Student must bring their own** (pink `#fce7f3` + red text `#dc2626`) across Student Detail Card, `#reviewBookingModal`, Emails, and Google Doc tabs; added a single deduplicated Ms. Fern availability note when `Autoclave` or `Incubator` is booked.
- **6-Row Risk Assessment Table, Period Lunch Labels & Lab Class Controls (`00_Config.js`, `04_DocService.js`, `BookingForm.html`, `RoomBlocker.html`, `Script_BookingForm.html`, `Script_StaffWorkflows.html`, `07_BookingMutations.js`):** Added fixed 6-row Risk Assessment table (`Chemical`..`Mechanical`) writing `{{#Risk1.1..6.2}}` with `"Not specified by students"` fallback; labeled `#periodSelect` options `P4 (G11 Lunch)`, `P5 (G12 Lunch)`, `P6 (G10 Lunch)`; added 17-option `Subject` dropdown + `apiMassUpdateLabClassSubject`; removed default room preselection in `#blockRoomRadios`; hard-blocked any TALT already supervising a `BLK-` Lab Class at `(Date, Period)` via `findTaltSlotConflicts_()`.
- **Shortened Space Messages, `EXPIRED` Status, Book Again Carry-Forward & Stealth JSON Export/Import (`02_DatabaseService.js`, `05_NotificationService.js`, `06_Router.js`, `07_BookingMutations.js`, `Footer.html`):** Switched Space webhooks to shortened 3-line text (`[Status]:\nGroup ID Title\nnicknames`); added canonical `EXPIRED` status for past-date `NEEDS CLARIFICATION` rows (`expireStaleClarificationRows_`); extended `Backend!Queue` to 24 columns (`V: Subject`, `W: Risk Assessment JSON`, `X: Source Booking ID`) with Book Again carry-forward review context inside `#reviewBookingModal`; added JSON Export + PIN-gated Missing-Only Import in Stealth Admin Gateway.

---

## [v3.3.4a] — 2026-11-28 *(On branch `feat/v3.3`, staging `/dev`)*
### Booked Lab Class Slot Manager & Completed Chemical Inventory Readiness
- **Server `apiManageLabClassBlock()` (`07_BookingMutations.js`):** Added Staff-restricted RPC under `withScriptLock_` to inspect, edit/reschedule (`classTitle`, `date`, `period` with auto Wed `P8 (30min)` normalization, `labRoom`, `supervisor`, `equipment`, `remark` — rebuilding both old & new `Student!Schedule` slots), or release (`REJECTED` + `OPEN` Schedule restoration + freeing slot equipment) existing `BLK-*` Lab Class blocks with `Backend!Logs` (`LAB_CLASS_UPDATED` / `LAB_CLASS_RELEASED`) and `Stats` telemetry.
- **UI Management Surfaces (`RoomBlocker.html`, `Modals.html`, `Script_StaffWorkflows.html`, `Script_CalendarViews.html`, `Script_State.html`):** Added `#bookedLabClassesSection` (room filter + search + live badge + `🔒` slot counts on `#blockWeekGrid`), `#labClassManageModal` (with `Esc` close support), full Occupied Equipment view + `View / Edit Lab Class` / `Release Slot` actions in `#slotDetailModal` for `BLK-*` cards, and `Manage Class` routing in `Booking Logs`.
- **Tests (`tests/core-security.test.js`, `tests/v331-features.test.js`, `tests/test-manifest.json`):** Allowlisted `apiManageLabClassBlock` and added `TC-V334A-01` verifying RBAC, non-BLK rejection, rescheduling across Wed P8, Schedule restoration on release, and client UI routing.

---

## [v3.3.3a] — 2026-11-28 *(On branch `feat/v3.3`, staging `/dev`)*
### Codebase & Documentation Cleanup and Optimization
- **Per-Execution Spreadsheet Caching (`00_Config.js` -> all `.js` services):** Added `openSpreadsheetCached_()`, `getStudentSS_()`, and `getBackendSS_()` to memoize `SpreadsheetApp.openById()` handles within each execution (cutting ~10 redundant opens per RPC down to 1 handle per workbook), and updated `getLabInventoryList_(optStudentSS)` in `03_InventoryService.js` (`col.name >= 0` guard for Hazcard links).
- **Single-Pass Google Doc Sync & Batched Queue Writes (`04_DocService.js`, `02_DatabaseService.js`, `07_BookingMutations.js`):** Extracted `syncBookingDocTab_()` so `finalizeBookingStatusChange_()` and `apiUpdateBookingFromLog()` open, mutate (review fields, sorted items tables, Clarification table), and `saveAndClose()` the target Google Doc in **1 pass** instead of 2–3 separate opens; batched contiguous Queue writes (`apiUpdateBookingFromLog`, `apiStudentUpdateBooking`) via `setValues()`.
- **Deduplicated Shared Helpers (`02_DatabaseService.js`, `03_InventoryService.js`, `Script_StaffWorkflows.html`):** Unified `mapHeaders_()`/`mapOptionalHeaders_()` into `mapHeaderColumns_()`, added `getValidatedQueueSheet_()`, consolidated Equipment/Chemical slot stock deduction & validation loops into `deductSlotItemsFromMap_()` / `assertItemsCategoryStock_()`, and extracted `setModalDocLinkBtn()` across Staff review/edit/receipt modals.
- **Full JSDoc, Manifest & Documentation Sync:** Synchronized `@exports` headers across all server services and all 5 `Script_*.html` modules, added `TC-V333A-01`, updated `tests/test-manifest.json` (`TC-V332A-01`, `TC-V333A-01`), and refreshed `README.md`, `CODEBASE_MAP.md`, `ERROR_CODES.md`, `RUNBOOK.md`, `DevLog.md`, `Planning.md`, `Project_Profile.md`, `SCHEMA_CONTRACT.md`, `UAT_Checklist.md`, and `INDEX.md`.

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
