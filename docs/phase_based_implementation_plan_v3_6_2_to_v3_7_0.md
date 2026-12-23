> **HISTORICAL / SUPERSEDED:** This phase-based plan (`v3.6.2` → `v3.7.0`) is complete and retained for historical reference only. For current `v3.7.1` status and the deferred `v3.8.0` backlog, see [Planning.md](Planning.md) and [INDEX.md](INDEX.md).

# SciFair Lab Booking App — Phase-Based Implementation Plan (`v3.6.2` → `v3.7.0`)

**Audience:** Google Antigravity (AGY) implementation agents & Project Owner  
**Companion Roadmap:** `docs/roadmap_v3_6_2_to_v3_7_0.md`  
**Strict Execution Rule for AGY:** Execute **only one release phase per fresh chat**. Grep before reading large files (`02_DatabaseService.js`, `05_NotificationService.js`, `06_Router.js`, `07_BookingMutations.js`, `Styles.html`, `Script_StaffWorkflows.html`, `Script_BookingForm.html`). Do NOT run `node`, `clasp`, `git`, `npm`, or `/browser` QA commands inside implementation turns.

---

# PHASE A — `v3.6.2` (Pre-Release Hotfix, Tier 2 Catches, Outbox Col 12, Small Backend QoL & Ops Docs)

**Branch:** `chore/v3.3.5-optimize`  
**Recommended AGY Model:** Gemini 4 Neon — Medium  
**Goal:** Close every confirmed P0/P1 security, privacy, Outbox, and runtime bug from all 4 audits (`F-*`, `N-*`, `R*`, `G-*`) plus small backend QoL wins, then sync operational docs and publish **`/exec` #1**.

## A1. Security, Privacy & RBAC Fixes (P0)
1. **`06_Router.js` → `apiGetNotifications()` (`F-01`, `N-01`):**
   - Change `getMatchedProjects_(userEmail, roleInfo)` → `getMatchedProjects_(userEmail, roleInfo.isStaff)` (boolean, never truthy object).
   - For `roleInfo.isObserver` (Teacher/HoD), filter `readProjectsTable_({ includeInactive: false })` by `teacher` matching `roleInfo.supervisorName`, and set `targetTab: 'logsTab'`.
   - Reverse `items` before `.slice(0, 30)` so newest notifications are kept.
2. **`06_Router.js` → `apiGetInitialAppData()` (`attachBookingOps_`) (`F-02`, `N-02`, `G-01`, `G-02`):**
   - Copy all 5 Split Prep/Supervise fields (`prepAssignee`, `prepAckBy`, `prepAckAt`, `superviseAckBy`, `superviseAckAt`) onto staff records (`allQueueRecords`, `pendingQueue`).
   - Attach staff `opsChecklist`, `incidentNote`, and ack fields ONLY when `roleInfo.isStaff`. On owner `myBookings`, attach only `sessionGroup` and `overnightHold`. **NEVER** attach `BookingOps` fields onto redacted non-owner student `activeBookings` (`S2` invariant).
3. **`07_BookingMutations.js` → `apiSaveBookingTemplate()` (`G-12`, `N-17`):**
   - When `!roleInfo.isStaff`, verify `projectKey` matches a project in `getMatchedProjects_(email, false)` or throw `AUTH_DENIED`.
4. **`01_AuthService.js` → `resolveUserRoleAndSupervisors_()` & `requireAdminAccess_()` (`F-14`):**
   - Normalize `ADMIN` case-insensitively and ensure `SUPERADMIN_EMAIL` always resolves to `'Admin'` even if also listed as `TA`/`LabTech`.
5. **Public Trigger Entrypoint Guards (`N-03`):**
   - In `drainOutbox()`, `reconcileOrphanDocTabs()`, and `runNightlySelfAudit()` (`02_DatabaseService.js`, `06_Router.js`): ignore untrusted external arguments (clamp `drainOutbox` batch size to `<= 10`; remove public `{ force: true }` bypass from `runNightlySelfAudit` and expose force-run only via an internal helper / Admin RPC), and add a short `CacheService` throttle (e.g., 30s) against console spam.

## A2. Broken Client Flows & Runtime Crashes (P0)
1. **`Script_AdminCalendar.html` (`F-03`, `N-05`):**
   - Replace undefined `currentUser` with `APP_DATA` (`if (!APP_DATA || !APP_DATA.isAdmin) return;`).
   - Replace nonexistent `loadAppData()` with `loadInitialData()` + `kickOutboxAsync()` after `apiApplyAcademicCalendarChanges`, and call `loadInitialData()` after `executeTermRolloverArchive()`.
2. **`Script_BookingForm.html` (`refreshProjectTemplatesDropdown`, `saveCurrentBookingAsTemplate`) (`F-04`):**
   - Replace undefined `currentUser` with `effectiveIsTalt()`.
   - Resolve `projectKey` from `APP_DATA.projects[Number(projSel.value)].projectId` instead of array index `"0"`.
   - Strip live DOM `tr` nodes from `collectWasteRows('#wasteBody')` (`{ item, treatment, disposal }` plain objects only) before `callServer()`.
3. **`AdminTemplates.html` (`#adminTemplateEditModal`) (`F-05`, `G-11`):**
   - Change undefined class `modal-overlay` to `modal-backdrop` with backdrop click-to-close parity.
4. **`Script_StaffWorkflows.html` (`suggestBestSupervisorForSlot`) (`F-06`):**
   - Change `APP_DATA.taltRadioList` → `APP_DATA.taltRadioOrder` (with staff directory fallback).
5. **`Script_StaffDashboard.html` (`computeStaffWasteRollup`) (`F-06`):**
   - Read canonical `it.item || it.waste || it.name || it.type` and use `formatDateYMD(dt)` instead of `dt.toISOString().slice(0, 10)` (fixes UTC+7 6-day window shift).

## A3. Outbox Col 12 (`PayloadJson`), Doc Sync & Notification Integrity (P1)
1. **`02_DatabaseService.js` → `BACKEND_OUTBOX_HEADERS_` & `OUTBOX_COL` (12 Columns `A–L`):**
   - Non-destructively right-append Column L: `'PayloadJson'` to `BACKEND_OUTBOX_HEADERS_` (and auto-append header in `ensureOutboxSheet_()` if an existing 11-column sheet is found).
   - **Example `PayloadJson` for `NOTIFY_CALENDAR_IMPACT`:**
     ```json
     {"impactReason":"Day cycle shifted (A -> B), moving Lab Class onto student lunch slot P4"}
     ```
   - Prefix ISO timestamps written to `Outbox` (`CreatedAt`, `NextAttemptAt`, `LeaseUntil`, `DoneAt`) with `'` (or format consistently) so Google Sheets never coerces UTC `Z` strings into local Bangkok `Date` objects.
2. **`02_DatabaseService.js` (`parseQueueRow_`, `executeOutboxJob_`, `claimOutboxJobs_`, `finalizeOutboxJob_`, `reconcileOrphanDocTabs`) (`F-07`, `F-08`, `F-15`, `N-07`, `N-09`, `N-10`, `R5`, `G-03`):**
   - Derive `projectId` in `parseQueueRow_()` from the prefix before `:` in `projectName`.
   - In `DOC_CREATE`: if `rec.docUrl` already contains `?tab=`, skip creating a duplicate tab and run `DOC_SYNC` instead; after `DOC_CREATE`, if `fresh.status !== 'PENDING'`, immediately sync review fields onto the new tab.
   - In `DOC_SYNC`: throw `DOC_PENDING_CREATE` if `!rec.docUrl` so the job retries after `DOC_CREATE` finishes, and pass `requireTabId: true`.
   - In `finalizeOutboxJob_()`: verify `JobId === job.jobId`, `Status === 'RUNNING'`, and `Attempts === job.attempts` before writing `DONE`/`FAILED`/`DEAD`.
   - In `claimOutboxJobs_()`: reclaim `RUNNING` rows with blank/NaN `LeaseUntil`.
   - In `reconcileOrphanDocTabs()`: use `resolveDocTabId_(rec.docUrl, rec.bookingId).tabId` to detect missing tabs.
   - Pass `throwOnError: true` inside Outbox `CHAT_*` handlers so HTTP 4xx/5xx triggers backoff/retry.
3. **`05_NotificationService.js` (`sendEmailWithAliasFallback_`, `dispatchOutboxDeadJobAlert_`, `dispatchBookingEditDiffEmail_`) (`R1`, `R8`, `N-11`, `N-12`, `G-04`, `G-05`, `G-06`):**
   - Add `{ throwOnError: true }` option to `sendEmailWithAliasFallback_()` for Outbox jobs; write `writeEmailSentMarker_(dedupeKey)` **only after** delivery succeeds so failed sends retry cleanly.
   - Fix `dispatchOutboxDeadJobAlert_()` to pass `fields: [{ label, text }]` and `buttons: [{ label, url }]` (replacing invalid `rows`/`primaryBtn`).
   - In `executeOutboxJob_` (`NOTIFY_CALENDAR_IMPACT`): read `impactReason` from `PayloadJson` (never `job.lastError || rec.feedback`).
   - In `executeOutboxJob_` (`NOTIFY_DIFF`): pass structured `[{ label: 'Booking Details', fromVal: 'Previous', toVal: 'Updated' }]` and guard string entries inside `dispatchBookingEditDiffEmail_()`.

## A4. Academic Calendar, Term Rollover, Domain Integrity & Small Backend QoL (P1–P2)
1. **Shared Real-Date Validator (`02_DatabaseService.js` → `isValidIsoDate_(str)`) (`R11`, `N-19`):**
   - Validate `/^\d{4}-\d{2}-\d{2}$/` **plus** calendar round-trip (`d.getUTCFullYear() === y && d.getUTCMonth() === m - 1 && d.getUTCDate() === day`) so impossible dates like `2026-19-45` are rejected in Academic Calendar, Term Rollover, and Equipment Maintenance.
2. **Academic Calendar Safety (`02_DatabaseService.js`, `Script_AdminCalendar.html`) (`R2`, `N-05`, `G-07`):**
   - Extract `rebuildScheduleGridFromTemp_()` out of `populateScheduleFromTemp_()` so `applyAcademicCalendarChanges_()` never calls `setupTriggers_()` inside `withScriptLock_(15000)`.
   - Return a deterministic `previewHash` from `previewAcademicCalendarChanges_()` and require matching `expectedPreviewHash` in `applyAcademicCalendarChanges_()` (throw `CONFLICT_RELOAD` if bookings changed since preview).
3. **Term Rollover Safety (`06_Router.js` → `apiTermRolloverArchive`) (`R3`, `N-04`, `N-23`, `F-13`):**
   - Require `isValidIsoDate_(cutoffDate)` and `cutoffDate < todayStr`.
   - Exclude active `BLK-` lab classes and non-terminal future/open rows unless explicitly terminal; re-check `freshQueue.getLastRow() < 2` under lock.
   - When `redactPdpa` is true, also redact `answeredBy` emails inside Col U (`Clarification Log JSON`).
   - Write remaining rows safely (avoid `clearContent()` crash window before archive write completes), rebuild affected Schedule slots via `rebuildScheduleSlotsBatch_()`, and clean up matching `Outbox` and `BookingOps` rows for archived `bookingId`s.
4. **Domain Guards & Small Backend QoL (`07_BookingMutations.js`, `05_NotificationService.js`, `02_DatabaseService.js`, `06_Router.js`):**
   - `apiAcknowledgeTaltAssignment()` (`G-15`, `N-18`): load via `findQueueRowByBookingId_()`, reject if `isLabClassBlock_(rec)` or `rec.status !== 'APPROVED'`. **Small QoL:** In `buildSpaceStatusCardOpts_()`, suppress the `"I will supervise"` ack button when the assigned supervisor is a non-staff `Teacher`/`HoD` (since `apiAcknowledgeTaltAssignment` is Staff-only).
   - `apiUpdateEquipmentCondition()` (**Small QoL**, `N-19`): return `conflictingBookings[]` (approved/pending bookings using that equipment inside the maintenance window) in the response `data` so staff see an immediate warning toast.
   - `apiStudentCancelBooking()` (`N-16`): block non-staff student cancellation if `rec.date < todayStr` or any chemical has `prepBatchId` (direct student to lab staff).
   - `onBackendEdit()` (`N-22`): guard multi-row pastes (`if (e.range.getNumRows() > 1)`) so status validation cannot be bypassed.
   - `applySourceBookingCarryForward_()` (`N-28`): restrict item carry-forward to `APPROVED` source bookings only; in `apiAdminCommitImportData()` (`chemical_prep`), write all 18 columns.
   - `apiProcessTaltDecision()` (`G-17`): log `existingRec.bookingId` in `StaffActivityAudit`; add `NOT_FOUND` and `CONFLICT` to `06_Router.js` `knownCodes`.
   - `apiUpdateBookingFromLog()` (`G-13`, `N-14`): pass `normEquip`/`finalChems` to Doc sync/diff email, clear `prepAck*` when effective prep changes, and enforce Pending-item guard when `status === 'APPROVED'`.
   - `apiSubmitChemicalPrepBatch()` (`G-16`, `N-15`): verify `bookingId` matches `rowNum` under lock and store derived `projectId`.
   - `apiStudentUpdateBooking()` (`G-18`): normalize `nextWaste` before emptiness check and use `nextWaste` in diff/email.
5. **`F15` Cache/Links, `03`, `99`, Templates & Minor Wiring (`F-11`, `F-12`, `F-17`–`F-21`, `G-08`–`G-10`, `G-14`, `G-19`, `G-20`):**
   - `08_ProjectsDirectory.js`: chunk by `utf8ByteLength_(json) <= 85000`, wrap `cache.putAll/put` in `try/catch`, replace `.forEach()` early-return with `for...of`.
   - `Script_ProjectsDirectory.html`: fix `createSafeDocElement()` so empty/invalid URLs render `"No Doc"` pill (never `<a href="#">`) and assign raw validated URL to `link.href`.
   - `03_InventoryService.js`: validate `colHazUrl` with `isAllowedHazcardUrl_()`; fail-safe `isDateInMaintenanceWindow_()` if `start > end`.
   - `02_DatabaseService.js` (`readBookingOpsMap_`): read `Math.min(sheet.getLastColumn(), BOOKING_OPS_HEADERS_.length)` and format Date cells.
   - `99_ProductionReset.js`: remove matching `Outbox` and non-block `BookingOps` rows (and clear `BookingTemplates` on full reset).
   - `00_Config.js` / `05_NotificationService.js` / `Script_AdminTemplates.html`: register `CHAT_TALT_APPROVED_ASSIGNMENT`, invalidate templates cache in `menuFlushAndSync()`, wire `APP_DATA.uiMessages`, and wire `resolveMessageTemplate_()` in `dispatchStudentSubmissionChat_()` & `dispatchStudentClarificationEmail_()`.
   - `Script_StaffWorkflows.html`: fix `#chemPrepListContainer` → `#chemPrepContainer`; call `refreshSlotStock()` after `saveEquipmentCondition()`.
   - `Script_Tutorial.html`: use `getTutorialLocalStorageKey(t)` in Stealth reset; `Script_State.html`: add `adminCalendarTab` to `activeHiddenTab` and hide `#weeklyReportPanel`/`#systemHealthPanel` for non-staff; `Script_CalendarViews.html`: restore `#sessionGroupField`/`#overnightHoldCheck` in `openStudentEditFromSlot()`; `06_Router.js` (`doGet`) & `Index.html`: pass `data-ack-role` to avoid dual modal open; `06_Router.js`: fix `apiGetSystemHealth()` `'ERROR'` preservation and `"All 10 expected tabs present"`.

## A5. `v3.6.2` Offline Test Cases (`tests/v362-prerelease-fixes.test.js`)
Register in `tests/gas-unit.test.js` and sweep affected legacy fixtures in the same pass:
- **`TC-V362-01` (`S2` Notifications):** Student sees only own project notifications (newest 30); Teacher/HoD observer sees only advised projects (`logsTab`).
- **`TC-V362-02` (`S2` + Prep/Ack):** `apiGetInitialAppData()` preserves all 5 Prep/Ack fields for Staff and omits all `BookingOps` fields from redacted non-owner `activeBookings`.
- **`TC-V362-03` (Template RBAC):** Student saving a template for another team's `projectKey` fails closed with `AUTH_DENIED`.
- **`TC-V362-04` (Public Trigger Guards):** `drainOutbox(500)` clamps batch size `<= 10`; `runNightlySelfAudit({ force: true })` does not bypass daily dedupe marker.
- **`TC-V362-05` (Outbox Col 12 & Doc Sync):** `DOC_CREATE` derives `projectId` (no `"undefined -"`), skips duplicate tab when `?tab=` exists; `DOC_SYNC` retries on blank `docUrl`; `NOTIFY_CALENDAR_IMPACT` reads `PayloadJson.impactReason`; `dispatchOutboxDeadJobAlert_()` emits `fields`/`buttons`; `finalizeOutboxJob_()` rejects stale worker; email sent-marker is NOT written on transport throw.
- **`TC-V362-06` (Calendar & Rollover Guards):** `isValidIsoDate_('2026-19-45') === false`; `applyAcademicCalendarChanges_()` rejects stale `expectedPreviewHash` (`CONFLICT_RELOAD`) and does not call `setupTriggers_()`; `apiTermRolloverArchive()` rejects `cutoffDate >= todayStr`, redacts `answeredBy`, rebuilds Schedule, and cleans `Outbox`/`BookingOps`.
- **`TC-V362-07` (Domain Guards & QoL):** `apiAcknowledgeTaltAssignment()` rejects `REJECTED`/`BLK-`; `buildSpaceStatusCardOpts_()` omits Supervise ack button for non-staff Teacher; `apiUpdateEquipmentCondition()` returns `conflictingBookings[]`; `apiStudentCancelBooking()` blocks past/prepped bookings; `onBackendEdit()` rejects multi-row status paste; `executeRpc_()` preserves `NOT_FOUND`/`CONFLICT`.
- **`TC-V362-08` (`F15` UTF-8 & Links):** Thai rows chunk `< 85,000` UTF-8 bytes; `cache.putAll` throw degrades gracefully; `createSafeDocElement()` renders `"No Doc"` pill when blank.
- **`TC-V362-09` (Client Crash & Hygiene Sweep):** Static/VM checks confirm zero undefined `currentUser`, `AdminTemplates.html` uses `.modal-backdrop`, `taltRadioOrder` used in `suggestBestSupervisorForSlot`, `computeStaffWasteRollup` reads `it.item`, `#chemPrepContainer` fixed, and 0 backticks / 0 raw closing tags / 0 native `alert()`/`confirm()`.

## A6. `v3.6.2` Operational Docs Sync & `/exec` #1 Cutover
- Bump `APP_VERSION` to `'v3.6.2'` in `00_Config.js` and `Footer.html`.
- Update `docs/SCHEMA_CONTRACT.md` (12-col `Backend!Outbox` with `PayloadJson`, 20-col `Backend!BookingOps`, no `gmail.send`), `docs/ERROR_CODES.md` (`NOT_FOUND`, `CONFLICT`, `ASSIGNEE_MISMATCH`, `LOCK_TIMEOUT`), `docs/RUNBOOK.md` (add `runNightlySelfAudit`, fix section numbering), and `docs/CHANGELOG.md`.
- **Release Gate #1:** `..\dev.ps1 test` → `..\dev.ps1 push` → `/dev` Row 34 QA → `..\dev.ps1 save` → Merge `chore/v3.3.5-optimize` → `main` → Tag `v3.6.2` → **Publish `/exec` #1** (expect 1-time OAuth re-consent + run 30s non-staff student `S2` check).

---

# PHASE B — `v3.7.0a` (UX Overhaul Pass 1: Shell, Nav, Tokens, Modals & iPad)

**Branch:** `feat/v3.7-ux-overhaul` (new branch created off `main` at `v3.6.2`)  
**Recommended AGY Model:** Gemini 4 Helium — Medium (or Neon — Medium)  
**Goal:** Establish the unified CSS design system, declutter the 13-tab navigation bar, modernize tall staff modals, and fix iPad/mobile layout & accessibility gaps with zero functional regressions.

## B1. Design System, Missing CSS Primitives & Contrast (`Styles.html`, `ProjectsDirectory.html`)
1. Introduce `:root` CSS custom properties (`--color-primary`, `--color-emerald`, `--color-surface`, `--color-border`, `--z-popover: 900`, `--z-modal: 1000`, `--z-loading: 2000`, `--z-alert: 2500`, `--z-tutorial: 3000`, `--z-toast: 3200`).
2. Define all 12 missing CSS classes (`.badge-chip`, `.status-pill-btn`, `.booking-id-pill`, `.meta-label`, `.meta-val`, `.data-table`, `.modal-close`, global `.sr-only`, etc.) and move `ProjectsDirectory.html`'s local `<style>` block into `Styles.html`.
3. Unify My Bookings status badges onto `.status-tag.st-*`.
4. Darken low-contrast tokens (`.brand-tag` / `.brand-acronym-highlight` to `#047857`, `.week-day-holiday` to `#64748b`, `.stock-hint` to `#0f766e`) and add `@media (prefers-reduced-motion: reduce)`.

## B2. Grouped Staff & Admin Navigation (`Header.html`, `Script_State.html`, `Script_Tutorial.html`)
1. **Student bar:** Remains 4 flat tabs (`Weekly View`, `Daily View`, `Lab Booking Form`, `My Bookings`).
2. **Staff/Admin bar:** Single-row primary bar with accessible dropdown groups (`aria-haspopup="true"`, `aria-expanded`, `Escape` + click-outside close), preserving every existing `nav*Btn` ID, badge span (`pendingCountBadge`, `chemPrepCountBadge`, `clarifyBadgePill`), `switchTab()`, and Teacher/HoD's 5 read-only views:
   - `Dashboard` | `Calendar ▾` (`Weekly View`, `Daily View`) | `Approval Queue (N)` | `Chemical Prep (N)` | `Logs & Blocks ▾` (`Booking Logs`, `Block Out Lab Class`) | `Directory & Stats ▾` (`All Projects`, `Stats & Health`) | **`Admin ▾`** (`Message Templates`, `Calendar & Audit`, Admin-only).
3. Update `Script_Tutorial.html` spotlight selectors if any nav button is nested inside a dropdown.

## B3. Tall Staff Modals, Overlays & iPad/Mobile Polish (`Modals.html`, `RoomBlocker.html`, `BookingLogs.html`, `Script_State.html`, `Script_StaffWorkflows.html`)
1. Pin `.modal-header` (`top: -24px`) and action footers (`#revFooterDefault`, `#revFooterClarify`, `#editFooterDefault`, `bottom: -24px`) with `position: sticky; background: #fff;` inside `.modal-box`.
2. Make the Review modal Room / Supervisor / Prep assignment panel explicit (*"Same as Supervisor"* default state + clear override state + compact ack badges).
3. Replace the 2-step Edit-and-Notify footer in `#editBookingModal` with a single `"Send diff email to student & teacher"` checkbox + `"Save Changes"` button.
4. Auto-disable `#equipCondUnavailQty` in `#equipmentConditionModal` with a helper hint when status is `Under Maintenance`, `Damaged`, or `Missing`.
5. Fix the 3 mismatched `aria-labelledby` IDs (`wedP8ModalTitle`, `blkManageTitle`, `stealthModalTitle`), register all remaining overlays (`#chemPrepEditModal`, `#adminTemplateEditModal`, `#equipmentConditionModal`, `#prjDirCopyModal`, `#notificationCenterPopover`) in the global `Escape` handler, and implement a focus-restore stack (`openModalEl` / `closeModalEl`).
6. Fix `#notificationCenterPopover` (`z-index: 900`, `position: fixed; left: 12px; right: 12px;` under `640px`, click-outside close).
7. Wrap `#blockWeekGrid` in `.week-grid-scroll` (`grid-template-rows: auto`), expand `44×44px` touch targets to `@media (max-width: 1024px), (pointer: coarse)`, remove inline `min-height: 26–36px` overrides, fix iPad portrait `.week-grid` overflow, and rename `"Immutable Status & Edit Audit History"` → `"Status & Edit Audit History"` with explicit `<label for="...">` bindings.

## B4. `v3.7.0a` Offline Test Cases (`tests/v370a-ux-shell.test.js`)
- **`TC-V370A-01` (CSS & A11y):** `:root` tokens, all 12 utility classes, global `.sr-only`, `prefers-reduced-motion`, and `@media (max-width: 1024px), (pointer: coarse)` present in `Styles.html`; zero `<style>` in `ProjectsDirectory.html`; all 3 `aria-labelledby` IDs match in `Modals.html`.
- **`TC-V370A-02` (Grouped Nav):** All original `nav*Btn` IDs and badge spans exist; Student bar stays 4 tabs; Teacher/HoD observer sees only its 5 read-only views.
- **`TC-V370A-03` (Modals & iPad):** Sticky header/footer rules exist; `#blockWeekGrid` wrapped in `.week-grid-scroll`; `BookingLogs.html` heading updated; 0 backticks / 0 raw closing tags / 0 native `alert()`/`confirm()`.

---

# PHASE C — `v3.7.0b` (UX Overhaul Pass 2: Forms, Chem Prep Split, Mobile Cards, Skeletons & UI QoL)

**Branch:** `feat/v3.7-ux-overhaul`  
**Recommended AGY Model:** Gemini 4 Helium — Medium  
**Goal:** Optimize dense daily work surfaces, add mobile card layouts for staff tables, improve perceived speed, and add the remaining small UI QoL wins.

## C1. Student Booking Form Overhaul (`BookingForm.html`, `Script_BookingForm.html`, `Styles.html`)
1. Relocate `#chemHazcardSuggestBanner` directly below the Chemicals table inside `#chemSectionWrap`, recomputing reactively on row add/edit/remove, and add a **"✨ Apply Suggestions"** button (**UI QoL**) that prefills the Chemical Hazards Risk/Measure row and Waste Disposal row.
2. Add a compact sticky **Section Jumper** pill bar (`Session | Equipment | Chemicals | Procedure | Waste | Risk`) that scrolls smoothly to each section and highlights the first invalid section on submit failure.
3. Collapse `#projectTemplateBar` into a compact toggle when a team has 0 saved templates; replace raw `<br><br>` spacers with `.form-section-card` styling.
4. Persist `riskAssessment`, `sessionGroup`, and `overnightHold` in local Auto-Save Draft (`saveFormDraftNow` / restore).

## C2. Chemical Prep 2-View Split & Staff Mobile Cards (`ChemicalPrep.html`, `ApprovalQueue.html`, `BookingLogs.html`, `MyBookings.html`, `Script_StaffWorkflows.html`, `Script_CalendarViews.html`)
1. Add an internal 2-view switcher inside `ChemicalPrep.html`: **`Prep Batches`** vs. **`Day-of Operations`** (with `<details>` accordions for detailed recipe/split tables so cards stay scannable).
2. Add responsive mobile card layouts (`< 768px`) for **Approval Queue** and **Booking Logs** (preserving all fields, badges, and actions without horizontal-scroll fatigue).
3. Move the My Bookings **Booking Progress Tracker** into a dedicated sub-row (`colspan="6"`) so the Project column stays clean and readable.

## C3. Perceived Speed, Notification Bell QoL & Skeletons (`Script_State.html`, `Script_CalendarViews.html`, `Styles.html`)
1. Remove the artificial 80ms spinner flash in `changeWeek()` / `jumpToCurrentWeek()` so in-memory week navigation renders synchronously.
2. Preserve per-tab scroll position (`TAB_SCROLL_POS[tabId]`) inside `switchTab()`.
3. Tier toast durations (e.g., `4500ms` for simple info/success toasts, `8000–9000ms` for warnings/errors) while keeping hover-pause and dismiss button.
4. **Notification Bell QoL:** Auto-fetch unread count on initial app load (`initForm()`) and make clicking a notification deep-link directly to that booking's modal (not just the tab).
5. Add pure-CSS `.skeleton` shimmer rows for lazy-loaded staff tabs (`All Projects`, `Message Templates`, `Calendar & Audit`, `Weekly Report`) and inline `Retry` / `Reset Filters` CTAs on empty/error states.

## C4. `v3.7.0b` Offline Test Cases (`tests/v370b-ux-surfaces.test.js`)
- **`TC-V370B-01` (Booking Form):** `#chemHazcardSuggestBanner` sits inside `#chemSectionWrap` with Apply Suggestions button; draft save/restore persists `riskAssessment`, `sessionGroup`, and `overnightHold`.
- **`TC-V370B-02` (Chem Prep & Mobile Cards):** `ChemicalPrep.html` exposes `Prep Batches` / `Day-of Operations` switcher; mobile card CSS rules exist for Approval Queue and Booking Logs; My Bookings tracker renders in sub-row.
- **`TC-V370B-03` (Speed & Bell QoL):** `changeWeek()` has no 80ms artificial `setTimeout` flash; `TAB_SCROLL_POS` preserved; notification click opens booking detail; `.skeleton` class defined; 0 backticks / 0 raw closing tags / 0 native `alert()`/`confirm()`.

---

# PHASE D — `v3.7.0` (Benchmark Promotion, Pre-Release Audit, Cleanup & 6-Pillar Docs Sync)

**Branch:** `feat/v3.7-ux-overhaul` → merge `main`  
**Goal:** Run the formal `lab-oops-standards` Pre-Release Audit Gate, clean up any dead code/CSS, synchronize all documentation to `v3.7.0`, and publish **`/exec` #2**.

1. **Read-Only `lab-reviewer` Audit:** Independent audit of `feat/v3.7-ux-overhaul` covering RBAC, 26-col `Queue`, 12-col `Outbox`, 20-col `BookingOps`, 0-backtick/0-native-dialog hygiene, and excluded-feature absence.
2. **Dead-Code & CSS Deduplication:** Remove unused CSS selectors and dead comments verified safe across Desktop, iPad, and Mobile breakpoints.
3. **Full 6-Pillar Documentation Sync (`v3.7.0`):**
   - Bump `APP_VERSION` to `'v3.7.0'` in `00_Config.js`, `Footer.html`, `package.json`, and active file header comments.
   - Synchronize `README.md`, `docs/INDEX.md`, `docs/CODEBASE_MAP.md`, `docs/SCHEMA_CONTRACT.md`, `docs/Project_Profile.md`, `docs/Planning.md`, `docs/RUNBOOK.md`, `docs/ERROR_CODES.md`, `docs/UAT_Checklist.md` (mark obsolete 21-col/7 AM lines historical), `docs/CHANGELOG.md` (Benchmark Release section), and `docs/DevLog.md`.
4. **Full Offline + Online QA Gate (Turbo Mode OFF, Row 34 Only):**
   - Run `..\dev.ps1 test` (all offline suites + Playwright syntax PASS).
   - Push to `/dev` (`..\dev.ps1 push`) and run end-to-end Desktop + iPad/Mobile Browser QA strictly on **Workbook A → `Projects` Row 34 (`Dummy` / `Test`)**.
5. **Benchmark Promotion:** Merge `feat/v3.7-ux-overhaul` → `main` → Tag `v3.7.0` → **Publish `/exec` #2**.