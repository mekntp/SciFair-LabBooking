# **Science Fair Lab Booking & Document Automation System — Project Profile**

**Institution:** Mahidol University International Demonstration School (MUIDS)  |  **Version:** v3.2.5  |  **Production Portal (`/exec` `@5`):** https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbzWaa1ez665BHL-stpSRCr1vyV3Sk2WqX9b69mrQaq136OCmsmT3nUd7t5irH9ZSsSyiQ/exec  |  **Ecosystem:** Lab Oops OS (Project 13)  |  **Platform:** Google Workspace & Apps Script

---

## **1. Executive Summary**

The Science Fair Lab Booking & Document Automation System is an end-to-end Google Workspace web application designed to streamline laboratory scheduling, chemical inventory tracking, safety review, and project documentation for MUIDS Science Fair students, Science Teachers, and laboratory staff. Built on modular Google Apps Script, Google Sheets, and Google Docs, the platform enforces fail-closed authentication, `ScriptLock` concurrency protection, real-time capacity/stock monitoring, automated single-tab Google Doc cloning with smart chips and two-way `NamedRange` sync, role-adaptive iPad-friendly views, and live utilization analytics.

---

## **2. System Architecture & Connected Resources**

The architecture separates public student-facing data from backend administrative queues, telemetry, and document templates across five core Google Workspace assets:

| Component | Google Workspace ID | Primary Function & Data Structure |
| :--- | :--- | :--- |
| **Student Workbook** | `<STUDENT_WORKBOOK_ID>` | Houses `Temp` (raw school calendar), `Schedule` (4 daily slots: P4, P5, P6, P8 with Cols G/H unvalidated and no Tab URL column), `Projects` (rosters, member emails, Doc URLs), `Supervisors` (4 cols including Col D `Title`), and `Lab Inventory`. |
| **Backend Workbook** | `<BACKEND_WORKBOOK_ID>` | Houses `Config` (system constants, `SENDER_ALIAS_EMAIL`, `WEBAPP_EXEC_URL` & 2-tier cache backing store), `Queue` (17-col live booking & block ledger with `tabId`/`BLK-` Booking ID, `Booking Tab URL`, and `Booking Tab`), `Logs` (12-col immutable decision audit trail), and `Stats` (user telemetry log). |
| **Master Booking Template** | `<MASTER_TEMPLATE_DOC_ID>` | Single-tab Master Template (`<MASTER_TEMPLATE_DOC_ID>`) cloned as `DDD P$, MMM-dd` into each project's Google Doc upon submission. |
| **Booking Test Sandbox Doc** | `<TEST_SANDBOX_DOC_ID>` | Dedicated sandbox document for testing end-to-end booking tab creation and approval workflows without altering live student docs. |
| **Proposal-to-Doc Generator** | `<PROPOSAL_GENERATOR_ID>` | Companion batch utility that generates individual project Docs with full-width clickable flowcharts and auto-linked citations. |

---

## **3. Role-Based Access Control (RBAC) & Governance**

In compliance with Lab Oops OS standards, role strings are strictly enforced across database records and server gatekeepers (`requireStaffAccess_`, `getActiveUserEmailOrThrow_`):

| User Role | Identification Rule | Permissions & Scheduling Constraints |
| :--- | :--- | :--- |
| **Admin / Lab Staff (`Admin`, `TA`, `LabTech`)** | Listed in `Supervisors` with canonical role `"Admin"`, `"TA"`, or `"LabTech"` (SuperAdmin fallback maps cleanly to `"Admin"`) | Unrestricted booking lead-time (all active/future school dates) and full period access (`P4`, `P5`, `P6`, `P8`) on Booking Form; manages the 3-room Daily Matrix (**Daily Room View**), 5-column **Approval Queue**, **Block Out Lab Class**, filterable **Booking Logs** with inline Edit + diff emails, **Stats**, RAM cache flushing, and Student View Simulator. |
| **Science Teacher / Head of Dept (`Teacher`, `HoD`)** | Listed in `Supervisors` with role `"Teacher"` or `"HoD"` | Student-level portal view access (**Weekly View**, single-column **Daily View**, slot details); selectable from the Approval Queue **Teacher** supervisor dropdown and automatically CC'd on decision emails when assigned to supervise a session; blocked from administrative RPCs. |
| **Student / Whitelisted** | Mahidol domains (`mahidol.ac.th`, `student.mahidol.edu`, `student.mahidol.ac.th`) or `WHITELIST_EMAILS` | Matched server-side to own project via `Projects!H:H`; restricted to grade-specific lunch periods (**G10 → P6**, **G11 → P4**, **G12 → P5**) or after-school **P8** (`P8 (30min)` on Wednesdays); advance lead time enforced via dynamic `Config!MIN_ADVANCE_BOOKING_DAYS`; views unified single-column availability with semantic color coding (**Green** = Approved, **Yellow** = Pending, **Blue** = Open/Bookable, **Red** = Lab Class). |

*Note:* `TALT` (Teaching Assistants + Lab Technicians) is strictly an organizational team name; server RBAC code evaluates only `"TA"`, `"LabTech"`, `"Teacher"`, `"Admin"`, and `"HoD"`.

---

## **4. Core Application Modules & Status Workflow**

- **Canonical Queue Statuses (`QUEUE_STATUSES`):** `PENDING`, `APPROVED`, `NEEDS CLARIFICATION`, `REJECTED`, `UNAVAILABLE (Lab Class)`.
- **Canonical Schedule Statuses (`SCHED_STATUSES`):** `OPEN`, `PARTIAL / PENDING`, `BOOKED`, `UNAVAILABLE (Lab Class)`.

1. **Weekly View (Default Landing View):** Aligned 5-day Monday–Friday CSS `subgrid` using unified `"Thu, Nov-27"` date formatting where each period row (`P4`–`P8`) matches that row's tallest cell height across the week, showing semantic status cards (**Green** Approved, **Yellow** Pending, **Blue** Open, **Red** Lab Class).
2. **Daily View / Daily Room View (Role-Adaptive):** Features `<`, `Today`, and `>` date navigators traversing all listed school dates in `"Thu, Nov-27"` format; renders a single-column availability table for students (**Daily View**) and a 3-room matrix (**Daily Room View**) with titled supervisor display (`Mr.Mek`) for staff.
3. **Lab Booking Form:** Verifies project ownership server-side; filters eligible periods by role; intercepts Wednesday `P8 (30min)` bookings with a concise mandatory 30-minute confirmation checkbox modal for both Staff and Students; skips blank/incomplete material & chemical rows; provides iPad-friendly quick-pick inventory selectors; deducts live stock inside `withScriptLock_`; clones the single-tab Master Template using `tabId` as canonical Booking ID, multi-row template table cloning (`{{#Mat1.1..1.3}}`, `{{#Chem1.1..1.4+Unit}}`), empty-table `"None requested"` cleanup, Docs v1 `optionProperties` Approval chips (`Pending` / `Bring own`), silent Drive v3 permissions, and an iPad-safe Booking Result Modal. Also supports student clarification resubmission directly inside **Slot Detail Modal** for `NEEDS CLARIFICATION` bookings (`apiSubmitStudentClarification()`).
4. **Approval Queue:** 5-column Staff-only interface (`Date | Tab ID | Project | Members | Review & Action`) displaying untouched `PENDING` bookings protected by `requireStaffAccess_` and `withScriptLock_`, featuring compact clickable `tabId` badges (`googledocs://` first on iPadOS with browser fallback) and the **Review the booking form** button (`#reviewBookingModal`). Inside the review modal, staff inspect Materials (`From Lab?`), Chemicals, Procedure, Waste Plan, and Notes, set per-item Approval & Comments, assign Rooms and Supervisors showing `(N)` live slot-occupancy counts (with `Teacher` auto-opening an alphabetically sorted bracketless `-- Select Teacher --` dropdown), enter **Two-Step Clarify Mode** for itemized questions (moving `NEEDS CLARIFICATION` rows to **Booking Logs**), sync plain-text Doc tables/`NamedRange`s (`{{Supervisor}}` preserving `#188038` + yellow highlight), and send `talt.muids@mahidol.ac.th` `[SciFairBooking]` rich HTML notifications signed **`SciFair Lab Booking Portal`**.
5. **Block Out Lab Class:** Staff-only multi-slot blocker writing unique `BLK-` keys (`UNAVAILABLE (Lab Class)`) and deducting occupied equipment from live student stock.
6. **Booking Logs:** Staff-only booking manager featuring a live `N Clarify` indicator pill + alert banner for `NEEDS CLARIFICATION` entries, filters by **Project**, **Grade**, **Period**, **Status**, **Date Sort**, and search, inline **Edit Booking Modal** (`apiUpdateBookingFromLog()`) with optional `"Changed from -> Changed to"` diff-only email notifications + Doc table sync/restoration, and the immutable `Logs` audit history table.
7. **Stats:** Displays KPI cards alongside weekly, daily/period, and per-project booking charts backed by persistent telemetry in `Backend!Stats`.

---

## **5. Automated Background Workflows**

* **Bidirectional Sheet Synchronization (`onBackendEdit`):** Synchronizes room assignments, supervisors, and status decisions in `Backend!Queue` directly to student-facing `Schedule` and appends sanitized receipts to `Backend!Logs`.
* **Daily Staff Morning Digest (`sendDailyTaltDigest`):** Executes daily at 7:00 AM on school days (`Day A–E`), emailing strictly `Config!SENDER_ALIAS_EMAIL` (`talt.muids@mahidol.ac.th`) with `Hi us,`, `[SciFairBooking] Daily Lab Digest` subject, consolidated today's sessions and pending requests with wrapped rich HTML links, and **`SciFair Lab Booking Portal`** footer link. Also guards booking submissions with the `P8` Autoclave block and `[Prep]`/`[Clean up]` shared-stock validation.
* **Weekly Schedule Hygiene (`hidePastWeekRows`):** Executes Saturdays at 8:00 AM to hide elapsed date rows in `Schedule` without deleting audit history.
* **2-Tier Config Sync & Concurrency Flush (`withScriptLock_`):** Synchronizes `Config!APP_VERSION` dynamically and flushes all critical sheet writes (`SpreadsheetApp.flush()`) prior to lock release.
