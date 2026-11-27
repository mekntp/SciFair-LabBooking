# **Science Fair Lab Booking System — User Acceptance Testing (UAT) Checklist**

Comprehensive end-to-end UAT test plan covering Fail-Closed Authentication & RBAC, Aligned Weekly View (`"Thu, Nov-27"`), Role-Adaptive Daily Views with Navigators, Dynamic Config Engine, Live Inventory & `P8` Autoclave `[Prep]`/`[Clean up]` Rules, Plain-Text Google Doc Tabs (`tabId` + 2-Col Clarification Q&A), 5-Col `#reviewBookingModal` Approval Queue, Wed `P8 (30min)` Modal, Full-Scope Gmail Alias Sending (`[SciFairBooking]`), Security Hardening, and Stealth Admin Gateway.

**System Release:** v3.2.5  |  **Ecosystem:** Lab Oops OS (Project 13)

---

## **1. Authentication, Role Privileges & View Switching**

| Test ID | Test Scenario | Steps to Execute | Expected Result | Evidence Level | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-01** | Staff Admin Login & Role Badge | Open the deployed `/exec` or `/dev` Web App URL using an Admin/Staff email (`<ADMIN_EMAIL>` or `TA`/`LabTech`/`HoD` in `Supervisors`). | Top-right badge displays email + `(Admin ⇄)` (or canonical role). All 7 tabs are visible: **Weekly View**, **Daily Room View**, **Lab Booking Form**, **Approval Queue**, **Block Out Lab Class**, **Booking Logs** (with conditional `N Clarify` pill), and **Stats**. | `staging` / `owner-manual` | [ ] Pass |
| **UAT-02** | Staff → Student View Switcher | While logged in as staff, click the role badge in the top-right corner to toggle Student View Mode. | Staff admin tabs hide immediately, nav button updates from **Daily Room View** to **Daily View**, badge updates to `(Viewing as Student ⇄)`, and advance lead-time / grade lunch rules preview Student mode. Clicking again restores Staff mode. | `staging` | [ ] Pass |
| **UAT-03** | External Whitelist Staging Test (`WHITELIST_EMAILS`) | Deploy a **staging** web app copy with access set to *Anyone with a Google Account* (note: production stays restricted to `DOMAIN` per `appsscript.json`) and open logged in as `<TEST_EMAIL>`. | Access is granted via `Config!WHITELIST_EMAILS` with Student View privileges when listed in `Projects!H:H`. | `staging` | [ ] Pass |
| **UAT-04** | Science Teacher Privilege Check | Open the Web App URL using a `Teacher` email listed in `Supervisors` (e.g. `<TEACHER_EXAMPLE_EMAIL>`). | Granted Student-level view privileges (Weekly View, single-column **Daily View**, slot details) with all administrative tabs hidden. | `staging` | [ ] Pass |
| **UAT-05** | Student Domain, Project Lock & Header Pill | Log in with a G10 (`@student.mahidol.ac.th`) or G11/G12 (`@student.mahidol.edu`) student email listed in `Projects!H:H`. | Active project pill displays on the right side of the nav bar; `#projectSelect` contains only the student's matched project; Grade, Members, and Science Teacher auto-populate as read-only. | `staging` | [ ] Pass |
| **UAT-06** | Unregistered / External Email Block | Log in with a non-whitelisted external email or unregistered Mahidol student email. | Disallowed email renders Access Denied screen showing single version tag `v3.2.5` (no `vv`) and `<LAB_CONTACT_EMAIL>`; unregistered student sees warning banner and hidden booking form. | `unit` / `staging` | [ ] Pass |

---

## **2. Weekly Default View & Role-Adaptive Daily View**

| Test ID | Test Scenario | Steps to Execute | Expected Result | Evidence Level | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-07** | Weekly Default View & `"Thu, Nov-27"` Formatting | Open the Web App URL and use **This Week**, **< Prev Week**, and **Next Week >** buttons. | App lands directly on aligned CSS `subgrid` **Weekly View** displaying 5 weekday columns formatted as `"Thu, Nov-27"`, DayType/BellSchedule tags, open counts, and Blue/Yellow/Green/Red semantic cards. | `staging` | [ ] Pass |
| **UAT-08** | Daily View Navigators & All-Dates Dropdown | Open **Daily View** / **Daily Room View** and use `<`, `Today`, `>` buttons and date dropdown. | Dropdown lists all school dates formatted as `Thu, Nov-26 — Day B (Regular)` (with week dividers); `<` and `>` traverse past and future listed dates; `Today` jumps to today's/next school date. | `unit` / `staging` | [ ] Pass |
| **UAT-09** | Role-Adaptive Daily View & Titled Supervisors | Open **Daily View** first as a Student, then as Staff (**Daily Room View**). | Students see **Daily View** single-column availability; Staff see **Daily Room View** 3-room matrix showing titled supervisors (e.g., `Mr.Mek`). | `staging` | [ ] Pass |
| **UAT-10** | Slot Detail Modal, Compact ID Badge & iPad `googledocs://` Opener | Click any colored booking/pending card in Weekly or Daily View, or tap a clickable `tabId` badge in Approval Queue / Booking Logs (on iPad and Desktop). | `Booking ID` renders as `tabId` inside `<a class="booking-id-badge">` (`"Thu, Nov-27 — P6"`); iPad tries `googledocs://` first with automatic browser-tab fallback while desktop opens Doc tab directly. | `unit` / `staging` | [ ] Pass |
| **UAT-11** | Auto-Scroll & Staff Weekly Period Selection | Click `+ Click to Book` (Student) or `+ Book / Manage` on `P4` while a `G10` project is active (Staff). | Viewport smoothly scrolls to the top of **Lab Booking Form**; Student sees `[allowedLunch, P8]`, while Staff sees all 4 periods (`P4`, `P5`, `P6`, `P8`) with `P4` accurately pre-selected. | `unit` / `staging` | [ ] Pass |

---

## **3. Booking Form, Config Rules & Live Inventory**

| Test ID | Test Scenario | Steps to Execute | Expected Result | Evidence Level | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-12** | Config-Driven Advance Booking Days | Set `Config!MIN_ADVANCE_BOOKING_DAYS` to `0`, then `2`, and flush RAM cache. | When `0`, upcoming dates are open; when `2`, days within 2 upcoming school days show `Closed (Lead time)` in Weekly View and `Closed: Lead time advance buffer` in Student Daily View. Booking form date label updates dynamically. | `staging` | [ ] Pass |
| **UAT-13** | Staff Bypass of Advance Lead Time | Logged in as Staff, select today or the next school day in **Lab Booking Form** and submit a booking. | Staff can book today or any upcoming school date without lead-time rejection. | `staging` | [ ] Pass |
| **UAT-14** | Grade-Locked Lunch & Wed `P8 (30min)` Checkbox Modal | Select Wednesday `P8 (30min)` as either Student or Staff and submit the form. | Intercepts submission with `#wedP8ConfirmModal` noting 30-minute duration; Proceed button stays disabled until required checkbox `#wedP8AckCheck` is ticked. | `unit` / `staging` | [ ] Pass |
| **UAT-15** | Live Equipment Autocomplete & Stock Cap | Switch *From Lab?* to `Yes`, choose a tool from `Lab Inventory`, and enter quantity above remaining slot stock. | Displays live remaining stock spinner/hint and rejects submission server-side if quantity exceeds slot stock. | `staging` | [ ] Pass |
| **UAT-16** | Chemicals State & Conditional Concentration | Add a chemical row and toggle `Solid` vs `Liquid` state. | `Solid` locks unit to `g` and hides concentration; `Liquid` locks unit to `mL` and requires concentration input. | `staging` | [ ] Pass |
| **UAT-17** | Formula Injection Defense | Submit text starting with `=`, `+`, `-`, `@`, `\t`, `\r`, or whitespace + `=` in project notes, feedback, or blocker titles. | Strings written to `Queue`, `Logs`, and `Stats` are prefixed safely with `'` (`sanitizeFormulaCell_`), neutralizing sheet formula execution. | `unit` | [ ] Pass |

---

## **4. Google Doc Tabs, Approval Queue & Workflows**

| Test ID | Test Scenario | Steps to Execute | Expected Result | Evidence Level | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-18** | Multi-Row Booking Tab Cloning & `optionProperties` Chips | Submit a booking with 2+ Equipment items & 0 Chemicals, then another with Chemicals, for the sandbox project doc and click both `?tab=` links. | Clones Master Template (`DDD P$, MMM-dd`); ALL 2+ Equipment rows populate cleanly (template chip XML cleared prior to row clone); Docs v1 `optionProperties` chips carry `Pending`/`Approved`/`Declined`/`Bring own` (`Pending` vs `Bring own` preselected); empty table removed -> green `"None requested"`. | `unit` / `staging` | [ ] Pass |
| **UAT-19** | 5-Col Approval Queue, `#reviewBookingModal` & Two-Way Sync | In **Approval Queue**, verify 5 columns (`Date | Tab ID | Project | Members | Review & Action`), open **Review the booking form**, inspect `(N)` slot counts, click `Teacher` radio pill, test Two-Step Clarify mode, then `Approve`. | `Teacher` click immediately focuses/opens `-- Select Teacher --` sorted alphabetically by base name; Clarify moves row out of Approval Queue into **Booking Logs** (`N Clarify` pill) and updates 2-col Doc Clarification table; `Approve` populates plain-text table approvals and preserves `#188038` + highlight on `{{Supervisor}}`. | `unit` / `staging` | [ ] Pass |
| **UAT-20** | Multi-Slot Lab Class Blocker & Sheet Restructure Menu | Run **`⚙️ Lab Oops OS → Restructure Sheets & Migrate Headers`** and block curriculum slots. | `Queue` Col O & `Logs` Col K rename to `Booking Tab URL` + Col Q/L backfill `Booking Tab`; `Student!Schedule` stays 9 cols with `G:H` validations cleared; lab blocks keep unique `BLK-` IDs. | `unit` / `staging` | [ ] Pass |
| **UAT-21** | Supervisor Conflict Guard & Soft Cap Warning | Assign a supervisor to Bio Lab 1 in P4, then check Chem Lab 2 in P4; also approve a 4th project in one room/period. | Conflicted supervisor (matching short & titled names across `APPROVED`, `PENDING`, and `NEEDS CLARIFICATION`) is excluded; 4th approval prompts soft-warning override confirmation. | `staging` | [ ] Pass |
| **UAT-22** | Gmail Alias Notifications (`talt.muids@mahidol.ac.th`) & Group Digest | Run `authorizeGmailAliasOnce()` once in Editor (`https://mail.google.com/`), approve a booking with `Teacher` / `HoD`, and run `sendDailyTaltDigest`. | Digest emails strictly `talt.muids@mahidol.ac.th` with `Hi us,`; all subjects start with `[SciFairBooking]`; `htmlBody` wraps full session/pending lines and **`SciFair Lab Booking Portal`** signature links (`MUIDS Science TALT` removed). | `unit` / `staging` | [ ] Pass |
| **UAT-23** | Booking Logs Filter/Edit (+ Diff Email), Closed-Loop Clarify & Stats | Open **Booking Logs**, filter, **Edit** item/supervisor with **Send Diff Email** vs **Don't Send**; answer itemized Clarification questions inside **Slot Detail Modal**; open **Stats**. | Filters narrow ledger accurately; Edit updates Queue/Schedule/Doc and diff email shows only `"Changed from -> Changed to"`; Student Q&A updates right Doc Clarification column, returns booking to `PENDING`, and notifies Staff; **Stats** renders KPIs (`v3.2.0a`). | `unit` / `staging` | [ ] Pass |
| **UAT-24** | Stealth Admin Gateway & Enter-Key PIN Submit | Press `Ctrl + Shift + Q` or click the footer developer signature, type `<STEALTH_PIN>`, and press `Enter`. | Pressing `Enter` invokes `verifyStealthPin()`, validates against `ScriptProperties`, and displays `v3.2.0a` + dynamic workspace links. | `unit` / `staging` | [ ] Pass |
| **UAT-25** | Concise Wed `P8 (30min)` Checkbox Modal | Select Wednesday `P8 (30min)` as Staff or Student and click Submit. | Displays compact modal noting Wednesday P8 is 30 minutes long with `#wedP8AckCheck` gate before submitting. | `unit` / `staging` | [ ] Pass |

---

## **5. Security, Concurrency & Data Integrity (FIX-1 Verification)**

| Test ID | Test Scenario | Steps to Execute | Expected Result | Evidence Level | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-25** | Non-Staff Admin RPC Rejection | Invoke `apiAdminFlushCache`, `apiBlockLabClassSlots`, or `apiProcessTaltDecision` as a `Student` or `Teacher` via unit test or browser console. | Server gatekeeper (`requireStaffAccess_`) throws `AUTH_DENIED`; returns `{ ok: false }` with zero sheet writes. | `unit` | [ ] Pass |
| **UAT-26** | Fail-Closed Empty Active User Identity | Execute `apiGetInitialAppData` and `doGet` when `Session.getActiveUser().getEmail()` is empty (even if `effectiveUser` is SuperAdmin). | Fails closed with `AUTH_DENIED` / Access Denied page (never escalates to Admin); Access Denied footer displays `v3.2.0a` (no double `v`). | `unit` | [ ] Pass |
| **UAT-27** | `P8` Autoclave Rule, `[Prep]`/`[Clean up]` Pills & Touch Tooltip Fallback | Select `Autoclave` on `P8` / `P8 (30min)` vs `P6`; hover `[Prep]`/`[Clean up]` pills on Desktop and tap `ⓘ` on Tablet; submit two requests sharing `Autoclave` stock. | `Autoclave` blocked on `P8` client & server (`VALIDATION_ERROR`); `P6` requires `[Prep]` or `[Clean up]` radio pill, shows 0ms hover tooltip (or `ⓘ` toggle on touch), and deducts shared `Autoclave` stock. | `unit` / `staging` | [ ] Pass |
| **UAT-27** | Cross-Project Submission & Doc Spoofing Prevention | Call `apiSubmitStudentBooking` with another team's `projectId`, or pass a spoofed `docUrl`/`memberEmails` for own project. | Cross-project attempt throws `AUTH_DENIED`; own-project submission ignores client `docUrl`/`memberEmails`/`grade` and reads authoritative `Projects` row. | `unit` | [ ] Pass |
| **UAT-28** | Server-Side Grade Period Validation | Submit a booking for a `G10` project requesting period `P4` directly via RPC as a Student. | Server rejects with `VALIDATION_ERROR` (`P6` or `P8` required for G10). | `unit` | [ ] Pass |
| **UAT-29** | `ScriptLock` Timeout & Approval Concurrency | Invoke `apiSubmitStudentBooking`, `apiBlockLabClassSlots`, or `apiProcessTaltDecision` while `tryLock()` returns `false`. | Aborts with `LOCK_TIMEOUT`, performs zero `SpreadsheetApp.flush()` calls, and preserves existing sheet rows. Normal writes flush before lock release. | `unit` | [ ] Pass |
| **UAT-30** | `NEEDS CLARIFICATION` Inventory Retention | Transition a booking requesting 3 Hotplates to `NEEDS CLARIFICATION`, then query `getAvailableStockForSlot_` for that slot. | Remaining Hotplate stock stays reduced by 3 and supervisor stays marked unavailable until booking is `REJECTED`. | `unit` | [ ] Pass |
| **UAT-31** | Unique Batch `BLK-` IDs & Dynamic Range Validations | Block 3 slots in one millisecond batch via `apiBlockLabClassSlots` and inspect generated IDs + `applyDataValidations_()` ranges. | Each row receives a distinct UUID-suffixed `BLK-...` key; validation bounds scale dynamically (`Math.max(500, lastRow + 200)`). | `unit` | [ ] Pass |
| **UAT-32** | Stored XSS Literal Rendering & `Stats` Telemetry | Render UI cards/modals/logs with `<script>"alert(1)"</script>` and call app endpoints; inspect `Backend!Stats`. | `escapeHtml()` & `safeDocUrl()` render payload harmlessly as text; `Backend!Stats` records sanitized `VIEW_APP`, `SUBMIT_BOOKING`, `DECISION`, `BLOCK_SLOTS` events. | `unit` | [ ] Pass |
