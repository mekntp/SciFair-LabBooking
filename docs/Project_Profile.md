# Project Profile — Science Fair Lab Booking & Document Automation System

**Institution:** Mahidol University International Demonstration School (MUIDS) — Science Department  
**Ecosystem:** Lab Oops OS (Project 13)  
**Active Benchmark Release:** `v3.7.2` *(Immediate Hotfixes — Bucket A, H-01 through H-10 complete; 25 offline QA suites)*  
**Live Production (`/exec`):** `<PRODUCTION_EXEC_URL>` *(managed via `Backend!Config!WEBAPP_EXEC_URL`)*

---

## 1. Architecture & Connected Workspace Assets

Project 13 operates strictly self-contained inside MUIDS Google Workspace without external database connections:

| Asset | Symbolic ScriptProperty Key | Role & Access |
| :--- | :--- | :--- |
| **Student View Workbook** | `STUDENT_SHEET_ID` | View-only Mahidol domain calendar (`Schedule`, `Temp`), `Projects` rosters/Doc URLs, `Supervisors` directory, and `Lab Inventory` (including CLEAPSS chemical limits G–M). |
| **TALT Backend Workbook** | `BACKEND_SHEET_ID` | Staff-restricted `Config`, 26-col `Queue` (A–Z, including Col Y `Open Slots` & Col Z `SyncStatus`), 12-col `Outbox` (A–L, Col L `PayloadJson`), 12-col `Logs`, 18-col `ChemicalPrepLog`, 7-col `MessageTemplates`, 6-col `StaffActivityAudit`, 20-col `BookingOps` (A–T), 9-col `BookingTemplates`, `Stats` telemetry, 8-col `TutorialStatus`, and bound Apps Script host. |
| **Master Booking Template** | `TEMPLATE_DOC_ID` | Single-tab Google Doc template cloned into team project Docs as `DDD P$, MMM-dd`. |
| **Booking Sandbox Doc** | `TEST_DOC_ID` | Isolated `Dummy: Test` Doc used for sandbox QA (`apiCleanupDummyTestData` strictly preserves Tab 1). |
| **Proposal Generator Sheet** | `PROPOSAL_GENERATOR_SHEET_ID` | Upstream generator creating initial project Google Docs listed in `Student!Projects`. |

---

## 2. Role-Based Access Control (RBAC) & View Rules

Canonical DB role strings (`00_Config.js`): **`Admin`**, **`TA`**, **`LabTech`**, **`Teacher`**, **`HoD`**. (`TALT` is an organizational team name only, never a DB role string.)

| Persona | Visible Tabs | Project Pill (`#activeProjectBanner`) | Booking / Review / Admin Powers | Tutorial Track |
| :--- | :--- | :--- | :--- | :--- |
| **Admin (`Admin`)** | **12** visible tabs (grouped under `Dashboard`, `Calendar ▾`, `Lab Booking Form`, `Approval Queue`, `Chemical Prep`, `Logs & Blocks ▾`, `Directory & Stats ▾`, `Admin ▾`; excludes `My Bookings`) | **Hidden** in Admin Mode | Full Staff powers + **Message Templates**, **Calendar & Audit** (Impact Preview, Term Archive & Member Redaction), Stealth Gateway / Export / Import, Admin Trigger Installer | `staff` (9 steps) |
| **TALT Staff (`TA`, `LabTech`)** | **10** visible tabs (same as Admin minus `Admin ▾` (`Message Templates`, `Calendar & Audit`); excludes `My Bookings`) | **Hidden** in Staff Mode | Full booking, Approve/Clarify/Reject (`"Does the lab have?"` pills, `sourceBookingId` context, TALT `BLK-` conflict guard), **Chemical Prep**, Block Lab Classes (17 Subjects + mass-edit), Compact Booking Logs (**Bulk Actions** excl. Bulk Approve, PIN-gated Edits/`BLK-` Deletes, PIN-free `Details`/`Expand ↗`), Projects Directory, Stats | `staff` (9 steps) |
| **Staff in Student Simulator (`Viewing as Student ⇄`)** | **4** visible tabs (**Weekly View**, **Daily View**, **Lab Booking Form**, **My Bookings**) + Amber Simulator Banner | **Visible** — click opens selectable project dropdown | Previews grade lunch limits, CLEAPSS grade/conc gates & lead-time rules; switches `?` guide to Student track | `student` (7 steps) |
| **Observer (`Teacher`, `HoD`)** | **5** visible tabs (**Weekly View**, **Daily View**, **Approval Queue**, **Booking Logs**, **Stats**) | **Hidden** | **Zero mutations:** Blocked UI + server `requireBookableAccess_()` & `requireStaffAccess_()` (`AUTH_DENIED`); selectable supervisor + auto-CC on emails; cannot see `Chemical Prep` or cabinet `stockConc` | `teacher` (6 steps) |
| **Student / Whitelisted** | **4** visible tabs (**Weekly View**, **Daily View**, **Lab Booking Form**, **My Bookings**) | **Visible** — click opens matched project picker | Book grade lunch (**G10→P6**, **G11→P4**, **G12→P5**) or **P8** (`Ask the lab` / `No, Bring your own`), subject to CLEAPSS grade/TT & desired concentration caps; complete 6-topic `"Hazards"` Risk Assessment; answer Clarifications (`EXPIRED` past-date), Edit pending, Cancel owned, Book Again, Auto-Save Draft | `student` (7 steps) |

---

## 3. Core Functional Rules (`v3.7.1`)

- **UI Feedback Policy (`0` Native OS Dialogs):** Native `alert()` / `confirm()` boxes are forbidden across `.html` modules. Critical validations, errors, booking cancellation, soft-cap overrides, apparatus warnings, and PIN errors use styled **`#appDialogModal`**; routine confirmations use tiered **`showToast()`** (`4500ms` info/success, `8000–8500ms` warn/error, hover-pause, tap-hold, word-wrap, dismiss button).
- **CLEAPSS Chemical Limits & Privacy Boundary:** Student `Lab Inventory` keeps numeric `Max Conc. Value` / `Stock Conc. Value` separate from `M` / `% w/v` / `% v/v` units. `%` is defined universally as `% w/v` ($C_{\%\text{w/v}} = C_{\text{M}} \times \text{MM} / 10$). Cabinet `stockConcValue`/`stockConcUnit` are stripped for non-staff; Google Docs (`04_DocService.js`) and student views never display TALT stock-prep math. Deterministic equipment completeness warns (non-blocking) if prep or dilution glassware (`Digital Balance`, `Spatula`, `Weighing Paper` or `Pipette/Cylinder`, `Volumetric Flask`, `Beaker`, `Dropper`) is omitted.
- **Autoclave & Wed P8 Safety:** `Autoclave` requires `[Prep]` or `[Clean up]` radio pill, shares one `Lab Inventory` count, and is blocked on `P8` / `P8 (30min)`. Wednesday `P8 (30min)` always requires acknowledgment inside `#wedP8ConfirmModal`.
- **Notification Routing:** All `[SciFairBooking]` emails send via `GmailApp` from `talt.muids@mahidol.ac.th` (`https://mail.google.com/` + `https://www.googleapis.com/auth/script.send_mail` with `MailApp` fallback); real-time submission/clarification/block events post `cardsV2` Google Chat cards while `talt.muids@mahidol.ac.th` email receives only the 6:45 AM Daily Digest (`APPROVED`, `PENDING`, `NEEDS CLARIFICATION` only — Lab Classes excluded; also auto-expires past-date `NEEDS CLARIFICATION` rows to `EXPIRED`).
- **Self-Contained Health Audit:** Staff run **`apiRunInternalSheetAudit()`** from Stealth Gateway checking schema (10 expected core tabs), Projects↔Queue, Schedule↔Queue, Room capacity, and Inventory stock values strictly within Student + Backend Workbooks.

- **Latest Security Hardening Draft (`v3.7.1a` — Batch 1):** Hardens `SUPERADMIN_EMAIL` trust boundary (`ScriptProperties` only), duplicate `Supervisors` precedence (`Admin > LabTech > TA > HoD > Teacher`) + audit check, removes stale `@5` fallback URL, sets `XFrameOptionsMode.DEFAULT` + private allowlisted `include_()` + fail-closed `includeStaffUi`/`includeAdminUi`, restricts Stealth Gateway/Export/Import to Admin with locked per-email & global PIN throttling, enforces Observer `projects: []` (`ADR-0003`) & strips non-staff supervisor emails, guards all 6 installed triggers with `requireTriggerOrStaffCaller_()` + `apiKickOutbox` throttling + morning-window locked `sendDailyTaltDigest()`, escapes literal template HTML, validates `chat.googleapis.com` webhook origins, masks non-staff `CONFIG`/`SCHEMA` errors and raw logged emails, makes `menuPopulateSchedule()` lock-safe with active booking replay (splitting trigger install to Admin-only `menuInstallManagedTriggers()`), and gates **Term Archive & Member Redaction** behind Admin PIN/token with `S-02` formula resurrection protection.
- **Latest Benchmark Release (`v3.7.0` — Phases A–D Complete):** Combines Phase A (`v3.6.2` P0 security/privacy/RBAC hardening, 12-col `Outbox`, Calendar/Rollover/Domain guards), Phase B (`v3.7.0a` `:root` CSS design system, grouped Staff/Admin nav dropdowns, sticky modals, focus-restore/`Escape`, iPad `44×44px` touch targets, `👌` acknowledged TALT pills), Phase C (`v3.7.0b` Booking Form Hazcard Apply + Section Jumper + full draft save/restore, Chemical Prep 2-view split + `<details>` print expand, `<768px` mobile cards, synchronous week nav, bell auto-fetch/deep-links, `.skeleton` shimmer, uniform `.btn` & 18×18px checkboxes), and Phase D2 (`AUD-01`–`AUD-04` pre-release audit fixes, `package.json` `3.7.0` + single-source `v3.7.0` sync, and full 6-Pillar documentation parity).

## v3.7.2b Part 2 Completion (2026-12-24)
- **B-01:** Decoupled Docs/Gmail/Chat I/O outside `ScriptLock` via `Backend!Outbox` enqueueing under lock and best-effort `drainOutbox_(10)` outside lock across `apiProcessTaltDecision`, `apiUpdateBookingFromLog`, `apiStudentCancelBooking`, `apiStudentUpdateBooking`, `apiBulkManageBookingLogs('REJECT')`, `finalizeBookingStatusChange_`, and `expireStaleClarificationRows_`.
- **B-02 (Remainder):** Separated Chat dispatch into `CHAT_DECISION` / `CHAT_CLARIFY` jobs with `skipChat: true` on `NOTIFY_*` jobs to prevent duplicate Chat cards on email retry; `executeOutboxJob_('DOC_CREATE')` now re-syncs fresh post-edit data if `updatedAt` changes mid-flight.
- **B-04:** Hardened `apiBlockLabClassSlots` (Schedule date/period validation, deduplication, `requestId` idempotency, structured `SLOT_CONFLICT` with `allowOverride` confirmation modal), `apiUpdateBookingFromLog` (entity status rules for `BK-*` / `BLK-*`), `apiBulkManageBookingLogs('ASSIGN_TALT')` (intra-batch double-booking guard), and `onBackendEdit` multi-row paste revert (`BLK-` reverts to `UNAVAILABLE (Lab Class)` + Schedule rebuild).
- **B-06 (UI Remainder):** Removed Admin PIN prompt from Booking Log Edit (replaced with confirmation modal), gated `DELETE_FROM_LOGS` UI action to Admin only, and gated the Stealth Admin Gateway tutorial step to `isAdmin` only.


## v3.7.2c Part 3 Completion (2026-12-24)
- **Bucket C (`C-01`..`C-05`):** WCAG 2.1 AA contrast/focus/nav/modal fixes, client booking form & calendar state guards, Admin-only maintenance & reset hygiene, Doc NamedRange/cache-epoch/digest/template-cap fixes, Owner Transfer & `@HEAD` trigger runbook, and `APP_VERSION` promoted to `v3.7.2c`.
