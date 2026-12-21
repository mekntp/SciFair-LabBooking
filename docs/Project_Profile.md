# Project Profile — Science Fair Lab Booking & Document Automation System

**Institution:** Mahidol University International Demonstration School (MUIDS) — Science Department  
**Ecosystem:** Lab Oops OS (Project 13)  
**Active Branch Release:** `v3.6.1b` (`chore/v3.3.5-optimize` — Post-QA Bug Fixes, Deselectable Pill UX, Multi-Day Equipment Maintenance & Smart Next-Bookable-Week)  
**Production Baseline (`/exec`, `@5`):** `v3.2.5` (`https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbzWaa1ez665BHL-stpSRCr1vyV3Sk2WqX9b69mrQaq136OCmsmT3nUd7t5irH9ZSsSyiQ/exec`)

---

## 1. Architecture & Connected Workspace Assets

Project 13 operates strictly self-contained inside MUIDS Google Workspace without external database connections:

| Asset | Symbolic ScriptProperty Key | Role & Access |
| :--- | :--- | :--- |
| **Student View Workbook** | `STUDENT_SHEET_ID` | View-only Mahidol domain calendar (`Schedule`, `Temp`), `Projects` rosters/Doc URLs, `Supervisors` directory, and `Lab Inventory` (including CLEAPSS chemical limits G–M). |
| **TALT Backend Workbook** | `BACKEND_SHEET_ID` | Staff-restricted `Config`, 26-col `Queue` (A–Z, including Col Y `Open Slots` & Col Z `SyncStatus`), 11-col `Outbox`, 12-col `Logs`, 18-col `ChemicalPrepLog`, 7-col `MessageTemplates`, 6-col `StaffActivityAudit`, 15-col `BookingOps`, 9-col `BookingTemplates`, `Stats` telemetry, 8-col `TutorialStatus`, and bound Apps Script host. |
| **Master Booking Template** | `TEMPLATE_DOC_ID` | Single-tab Google Doc template cloned into team project Docs as `DDD P$, MMM-dd`. |
| **Booking Sandbox Doc** | `TEST_DOC_ID` | Isolated `Dummy: Test` Doc used for sandbox QA (`apiCleanupDummyTestData` strictly preserves Tab 1). |
| **Proposal Generator Sheet** | `PROPOSAL_GENERATOR_SHEET_ID` | Upstream generator creating initial project Google Docs listed in `Student!Projects`. |

---

## 2. Role-Based Access Control (RBAC) & View Rules

Canonical DB role strings (`00_Config.js`): **`Admin`**, **`TA`**, **`LabTech`**, **`Teacher`**, **`HoD`**. (`TALT` is an organizational team name only, never a DB role string.)

| Persona | Visible Tabs | Project Pill (`#activeProjectBanner`) | Booking / Review / Admin Powers | Tutorial Track |
| :--- | :--- | :--- | :--- | :--- |
| **Staff (`Admin`, `TA`, `LabTech`)** | All 8 admin/booking tabs (excludes `My Bookings`) | **Hidden** in Admin Mode | Full booking, Approve/Clarify/Reject (`"Does the lab have?"` pills, `sourceBookingId` context, TALT `BLK-` conflict guard), **Chemical Prep**, Block Lab Classes (17 Subjects + mass-edit), Compact Booking Logs (**Bulk Actions** excl. Bulk Approve, PIN-gated Edits/`BLK-` Deletes, PIN-free `Details`/`Expand ↗`), Stats, Stealth Gateway | `staff` (9 steps) |
| **Staff in Student Simulator (`Viewing as Student ⇄`)** | **Weekly View**, **Daily View**, **Lab Booking Form**, **My Bookings** + Amber Simulator Banner | **Visible** — click opens selectable project dropdown | Previews grade lunch limits, CLEAPSS grade/conc gates & lead-time rules; switches `?` guide to Student track | `student` (7 steps) |
| **Observer (`Teacher`, `HoD`)** | **Weekly View**, **Daily View** (read-only 3-room matrix), **Approval Queue** (read-only `View Details`), **Booking Logs** (compact rows + `View Details`/`Expand ↗`), **Stats** | **Hidden** | **Zero mutations:** Blocked UI + server `requireBookableAccess_()` & `requireStaffAccess_()` (`AUTH_DENIED`); selectable supervisor + auto-CC on emails; cannot see `Chemical Prep` or cabinet `stockConc` | `teacher` (6 steps) |
| **Student / Whitelisted** | **Weekly View**, **Daily View**, **Lab Booking Form**, **My Bookings** | **Visible** — click opens matched project picker | Book grade lunch (**G10→P6**, **G11→P4**, **G12→P5**) or **P8** (`Ask the lab` / `No, Bring your own`), subject to CLEAPSS grade/TT & desired concentration caps; complete 6-topic `"Hazards"` Risk Assessment; answer Clarifications (`EXPIRED` past-date), Edit pending, Cancel owned, Book Again, Auto-Save Draft | `student` (7 steps) |

---

## 3. Core Functional Rules (`v3.6.0`)

- **UI Feedback Policy (`0` Native OS Dialogs):** Native `alert()` / `confirm()` boxes are forbidden across `.html` modules. Critical validations, errors, booking cancellation, soft-cap overrides, apparatus warnings, and PIN errors use styled **`#appDialogModal`**; routine confirmations use **`showToast()`** (`>= 7500ms`, default `9000ms`, hover-pause, tap-hold, word-wrap).
- **CLEAPSS Chemical Limits & Privacy Boundary:** Student `Lab Inventory` keeps numeric `Max Conc. Value` / `Stock Conc. Value` separate from `M` / `% w/v` / `% v/v` units. `%` is defined universally as `% w/v` ($C_{\%\text{w/v}} = C_{\text{M}} \times \text{MM} / 10$). Cabinet `stockConcValue`/`stockConcUnit` are stripped for non-staff; Google Docs (`04_DocService.js`) and student views never display TALT stock-prep math. Deterministic equipment completeness warns (non-blocking) if prep or dilution glassware (`Digital Balance`, `Spatula`, `Weighing Paper` or `Pipette/Cylinder`, `Volumetric Flask`, `Beaker`, `Dropper`) is omitted.
- **Autoclave & Wed P8 Safety:** `Autoclave` requires `[Prep]` or `[Clean up]` radio pill, shares one `Lab Inventory` count, and is blocked on `P8` / `P8 (30min)`. Wednesday `P8 (30min)` always requires acknowledgment inside `#wedP8ConfirmModal`.
- **Notification Routing:** All `[SciFairBooking]` emails send via `GmailApp` from `talt.muids@mahidol.ac.th` (`https://mail.google.com/` + `gmail.send` with `MailApp` fallback); real-time submission/clarification/block events post `cardsV2` Google Chat cards while `talt.muids@mahidol.ac.th` email receives only the 6:45 AM Daily Digest (`APPROVED`, `PENDING`, `NEEDS CLARIFICATION` only — Lab Classes excluded; also auto-expires past-date `NEEDS CLARIFICATION` rows to `EXPIRED`).
- **Self-Contained Health Audit:** Staff run **`apiRunInternalSheetAudit()`** from Stealth Gateway checking schema, Projects↔Queue, Schedule↔Queue, Room capacity, and Inventory stock values strictly within Student + Backend Workbooks.

- **Latest Patch (`v3.6.1b`):** Fixed empty Equipment Condition dropdown (equipment-only filter + Promise RPC) and added optional date-only multi-day maintenance windows (`MaintenanceStartDate`/`MaintenanceEndDate`); upgraded Review Modal **Assign Prep** to match Supervisor pill + Teacher dropdown UI with auto-mirroring and click-to-deselect pills across Room/Supervisor/Prep; fixed `finalizeBookingStatusChange_()` + `buildSpaceStatusCardOpts_()` for 2-button Chat approval cards; added **Assigned Prep** editing in Booking Logs (`#editBookingModal` -> `Backend!BookingOps`); fixed silent Chemical Prep **Edit** button (`.modal-backdrop`); and upgraded Weekly/Daily initial date selection to skip multi-week breaks to the first eligible open bookable week.
