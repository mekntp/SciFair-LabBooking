# Project Profile — Science Fair Lab Booking & Document Automation System

**Institution:** Mahidol University International Demonstration School (MUIDS) — Science Department  
**Ecosystem:** Lab Oops OS (Project 13)  
**Active Branch Release:** `v3.3.0c` (`feat/v3.3` on `/dev`)  
**Production Baseline (`/exec`, `@5`):** `v3.2.5` (`https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbzWaa1ez665BHL-stpSRCr1vyV3Sk2WqX9b69mrQaq136OCmsmT3nUd7t5irH9ZSsSyiQ/exec`)

---

## 1. Architecture & Connected Workspace Assets

Project 13 operates strictly self-contained inside MUIDS Google Workspace without external database connections:

| Asset | Symbolic ScriptProperty Key | Role & Access |
| :--- | :--- | :--- |
| **Student View Workbook** | `STUDENT_SHEET_ID` | View-only Mahidol domain calendar (`Schedule`, `Temp`), `Projects` rosters/Doc URLs, `Supervisors` directory, and `Lab Inventory`. |
| **TALT Backend Workbook** | `BACKEND_SHEET_ID` | Staff-restricted `Config`, 21-col `Queue`, 12-col `Logs`, `Stats` telemetry, 8-col `TutorialStatus`, and bound Apps Script host. |
| **Master Booking Template** | `TEMPLATE_DOC_ID` | Single-tab Google Doc template cloned into team project Docs as `DDD P$, MMM-dd`. |
| **Booking Sandbox Doc** | `TEST_DOC_ID` | Isolated `Dummy: Test` Doc used for sandbox QA (`apiCleanupDummyTestData` strictly preserves Tab 1). |
| **Proposal Generator Sheet** | `PROPOSAL_GENERATOR_SHEET_ID` | Upstream generator creating initial project Google Docs listed in `Student!Projects`. |

---

## 2. Role-Based Access Control (RBAC) & View Rules

Canonical DB role strings (`00_Config.js`): **`Admin`**, **`TA`**, **`LabTech`**, **`Teacher`**, **`HoD`**. (`TALT` is an organizational team name only, never a DB role string.)

| Persona | Visible Tabs | Project Pill (`#activeProjectBanner`) | Booking / Review / Admin Powers | Tutorial Track |
| :--- | :--- | :--- | :--- | :--- |
| **Staff (`Admin`, `TA`, `LabTech`)** | All 8 tabs (**Weekly View**, **Daily Room View**, **Lab Booking Form**, **My Bookings**, **Approval Queue**, **Block Out Lab Class**, **Booking Logs**, **Stats**) | **Hidden** in Admin Mode | Full booking (any date/period), Approve/Clarify/Reject, Block Lab Classes, Edit Logs, Stats, Stealth Gateway (`Ctrl+Shift+Q`), Simulator toggle | `staff` (7 steps) |
| **Staff in Student Simulator (`Viewing as Student ⇄`)** | **Weekly View**, **Daily View**, **Lab Booking Form**, **My Bookings** + Amber Simulator Banner | **Visible** — click opens selectable project dropdown | Previews grade lunch limits & lead-time rules; switches `?` guide to Student track | `student` (6 steps) |
| **Observer (`Teacher`, `HoD`)** | **Weekly View**, **Daily View** (read-only 3-room matrix), **Approval Queue** (read-only `View Details`), **Booking Logs** (read-only `View Details`), **Stats** | **Hidden** | **Zero mutations:** Blocked UI + server `requireBookableAccess_()` & `requireStaffAccess_()` (`AUTH_DENIED`); selectable supervisor + auto-CC on emails | `teacher` (6 steps) |
| **Student / Whitelisted** | **Weekly View**, **Daily View**, **Lab Booking Form**, **My Bookings** | **Visible** — click opens matched project picker | Book grade lunch (**G10→P6**, **G11→P4**, **G12→P5**) or **P8**, answer Clarifications, Edit pending, Cancel owned, Book Again, Auto-Save Draft | `student` (6 steps) |

---

## 3. Core Functional Rules (`v3.3.0b+`)

- **UI Feedback Policy (`0` Native OS Dialogs):** Native `alert()` / `confirm()` boxes are forbidden across `.html` modules. Critical validations, errors, booking cancellation, soft-cap overrides, and PIN errors use styled **`#appDialogModal`**; routine confirmations use **`showToast()`** (`>= 7500ms`, default `9000ms`, hover-pause, tap-hold, word-wrap).
- **Autoclave & Wed P8 Safety:** `Autoclave` requires `[Prep]` or `[Clean up]` radio pill, shares one `Lab Inventory` count, and is blocked on `P8` / `P8 (30min)`. Wednesday `P8 (30min)` always requires acknowledgment inside `#wedP8ConfirmModal`.
- **Notification Routing:** All `[SciFairBooking]` emails send via `GmailApp` from `talt.muids@mahidol.ac.th` (`https://mail.google.com/` + `gmail.send` with `MailApp` fallback); real-time submission/clarification/block events post multi-link Google Chat Cards while `talt.muids@mahidol.ac.th` email receives only the 7:00 AM Daily Digest.
- **Self-Contained Health Audit:** Staff run **`apiRunInternalSheetAudit()`** from Stealth Gateway checking schema, Projects↔Queue, Schedule↔Queue, Room capacity, and Inventory stock values strictly within Student + Backend Workbooks.
