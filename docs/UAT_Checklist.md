# User Acceptance Testing (UAT) Checklist (`v3.7.0a`)

Deduplicated UAT matrix (`UAT-01..UAT-51`) for MUIDS Science Fair Lab Booking Portal (**Lab Oops OS — Project 13**).  
Test staging runs against Apps Script **`@HEAD` (`/dev`)** before promoting production **`/exec`**.

*Verification Key:* `[x]` = verified via offline `unit` assertions (`68/68`) and/or live `/dev` browser E2E (`8105389`); `[ ]` = requires separate Google account login, iPad device check, or Apps Script Editor/live Config step not executed in the single-account Admin `/dev` session.

---

## 1. Authentication, RBAC & View Switching (`UAT-01..UAT-06`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-01** | Staff Admin Login & Hidden Pill | Open Web App as `Admin` / `TA` / `LabTech`. | Top-right badge displays email + `(Admin ⇄)` / role; all 9 tabs visible (including Chemical Prep); Project Pill (`#activeProjectBanner`) stays **hidden** in Staff Admin mode. | `unit` / `staging` | [x] Pass |
| **UAT-02** | Staff Simulator Toggle & Banner | Click `#userBadge` as Staff to enter `Viewing as Student ⇄`. | Amber exitable `#studentSimBanner` appears; staff tabs hide; Project Pill appears as clickable project dropdown; `?` switches to Student tour. | `unit` / `staging` | [x] Pass |
| **UAT-03** | External Whitelist Staging | Open staging deploy (Google Account access) as `Config!WHITELIST_EMAILS` user in `Projects!H:H`. | Granted Student view privileges scoped to matched project (`"access": "DOMAIN"` remains on production). | `staging` | [ ] Pass *(staging + external email pending)* |
| **UAT-04** | Teacher / HoD Read-Only Observer RBAC | Open Web App with a `Teacher` or `HoD` email listed in `Supervisors`. | Sees exactly **5 tabs** (`Weekly View`, `Daily View`, `Approval Queue`, `Booking Logs`, `Stats`). Form/My Bookings/Block/Project Pill hidden; **View Details** opens read-only modal; zero write/review/edit controls; Stealth signature ignored. | `unit` / `staging` | [ ] Pass *(unit verified; live Teacher login pending)* |
| **UAT-05** | Student Login & Interactive Project Pill | Log in with G10/G11/G12 Mahidol email listed in `Projects!H:H`. | Project Pill shows active team; clicking pill opens `#activeProjectDropdown` to switch matched teams and updates `#projectSelect` + `Your Team` highlights. | `unit` / `staging` | [ ] Pass *(Simulator dropdown passed live; live Student login pending)* |
| **UAT-06** | Unregistered / Disallowed User Block | Open with unauthorized email or unregistered student email. | Unauthorized shows single-`v` Access Denied (`v3.3.0c`) + `<LAB_CONTACT_EMAIL>`; unregistered student sees warning without form access. | `unit` / `staging` | [ ] Pass *(unit verified; live external account pending)* |

---

## 2. Weekly & Daily Calendar Views (`UAT-07..UAT-12`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-07** | Weekly Default, `Today` & `Your Team` | Inspect Weekly View landing screen and navigate `< Prev` / `This Week` / `Next >`. | CSS `subgrid` weekday columns (`Thu, Nov-27`); today's header highlights; own project cards show `Your Team` indicator. | `unit` / `staging` | [x] Pass |
| **UAT-08** | Daily View Navigators & Dropdown | Open Daily View / Daily Room View and click `<`, `Today`, `>` and date picker. | Lists all school dates with week dividers (`Thu, Nov-26 — Day B (Regular)`); `<`/`>` step across all school dates; `Today` jumps cleanly. | `unit` / `staging` | [x] Pass |
| **UAT-09** | Role-Adaptive Daily Matrix | Compare Daily View across Student/Simulator, Observer (`Teacher`/`HoD`), and Staff Admin. | Student/Simulator see single-column availability; Observer (`Teacher`/`HoD`) sees read-only 3-room matrix (without `+ Click to Block`); Staff see full 3-room matrix with `+ Click to Block` and titled supervisors (`Mr.Mek`). | `unit` / `staging` | [ ] Pass *(Simulator 1-col & Staff 3-room passed live; Observer 3-room unit-verified, live Teacher login pending)* |
| **UAT-10** | Slot Detail Modal & iPad Smart Doc Link | Click any slot card or clickable `tabId` badge (Desktop & iPadOS). | Displays `<a class="booking-id-badge">` (`tabId`); iPad attempts `googledocs://` with browser fallback; Desktop opens Docs tab cleanly. | `unit` / `staging` | [ ] Pass *(unit & desktop modal verified; iPadOS device check pending)* |
| **UAT-11** | Auto-Scroll & Staff Weekly Period Pick | Click `+ Book / Manage` on `P4` as Staff while G10 team selected. | Smooth scrolls to form; Staff sees all 4 periods with `P4` pre-selected; Student sees `[allowedLunch, P8]`. | `unit` / `staging` | [x] Pass |
| **UAT-12** | Student Simulator Exit & Responsive Mobile | Narrow viewport to `390x844` on Student Simulator and click Exit in `#studentSimBanner`. | 2-row mobile header aligns `?` and `#userBadge` without clipping; Exit restores Staff view immediately. | `staging` | [x] Pass |

---

## 3. Booking Form, Rules & Inventory (`UAT-13..UAT-19`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-13** | Config Advance Booking Days | Toggle `Config!MIN_ADVANCE_BOOKING_DAYS` (`0` vs `2`) + Flush Cache. | Days within buffer display `Closed (Lead time)` in Weekly/Daily View for students. | `staging` | [ ] Pass *(unit verified; live Config mutation skipped)* |
| **UAT-14** | Staff Lead-Time Bypass | Submit booking for today/next school day in Staff Admin mode. | Succeeds without advance lead-time error. | `unit` / `staging` | [x] Pass |
| **UAT-15** | Wed `P8 (30min)` Checkbox Modal | Select Wednesday `P8 (30min)` (any role) and submit. | Opens compact `#wedP8ConfirmModal`; submit button gated until `#wedP8AckCheck` checked. | `unit` / `staging` | [x] Pass |
| **UAT-16** | Live Inventory & Unlimited Stock | Select numeric-capped item over capacity, then `Unlimited`/`N/A`/`-` item. | Shows remaining slot count; blocks exceeding numeric stock; skips deduction/max-attr on Unlimited items (`qty <= 0` still blocked; numeric `0` blocked). | `unit` / `staging` | [x] Pass |
| **UAT-17** | Chemical State & Unit Lock | Toggle Chemical row `Solid` vs `Liquid`. | `Solid` locks `g` & hides concentration; `Liquid` locks `mL` & requires concentration. | `staging` | [x] Pass |
| **UAT-18** | `P8` Autoclave Rule & Touch `ⓘ` Tooltip | Select `Autoclave` on `P8` vs `P6`; inspect desktop hover & touch `ⓘ` button. | Blocked on `P8` (`VALIDATION_ERROR` via `#appDialogModal`); `P6` requires `[Prep]` or `[Clean up]`, shares one stock count, and shows tooltip reliably. | `unit` / `staging` | [x] Pass |
| **UAT-19** | Formula Injection Sanitization | Submit `=1+1`, `+cmd`, `-1`, `@SUM`, `\t=`, `\r=` inside notes/feedback. | Prefixed cleanly with `'` (`sanitizeFormulaCell_`) before writing to `Queue`/`Logs`/`Stats`. | `unit` | [x] Pass |

---

## 4. Docs, Approval Queue, Logs & Alerts (`UAT-20..UAT-28`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-20** | Multi-Row Doc Cloning & Plain-Text Tables | Submit 2+ Equip & 0 Chem booking into sandbox Doc and inspect `?tab=`. | Tab named `DDD P$, MMM-dd` with `tabId` ID; all rows clone cleanly; empty table removed -> green `"None requested"`; `Yes` sorted before `No (Bring own)`. | `unit` / `staging` | [ ] Pass *(unit & booking submit verified; live Google Doc tab visual check pending)* |
| **UAT-21** | 5-Col Approval Queue & `#reviewBookingModal` | Inspect Queue table (`Date | Tab ID | Project | Members | Review & Action`), click `Teacher` radio pill, test Clarify & Approve. | `Teacher` opens alphabetical bracketless `-- Select Teacher --`; Clarify moves row to Logs (`N Clarify`) + Doc 2-col table; Approve preserves green `#188038` `{{Supervisor}}`. | `unit` / `staging` | [x] Pass |
| **UAT-22** | Weekly Block Grid & `menuRestructureSheets` | Run `Restructure Sheets & Migrate Headers`; block Mon–Fri curriculum slots. | `Queue` has 21 cols A–U; `Schedule` G:H unvalidated; weekly room blocker generates unique `BLK-` keys. | `unit` / `staging` | [ ] Pass *(unit verified; live RoomBlocker/menu mutation skipped)* |
| **UAT-23** | Supervisor Conflict & Room Soft Cap Dialog | Conflicted supervisor across rooms in P4; approve 4th booking in same room/period. | Conflicted supervisor hidden; 4th approval prompts styled `#appDialogModal` confirmation (zero native `confirm()`). | `unit` / `staging` | [ ] Pass *(unit verified; live 4-booking concurrency skipped)* |
| **UAT-24** | Gmail Alias & 7 AM Digest Split | Run `authorizeGmailAliasOnce()`; run `sendDailyTaltDigest()`. | Sends from `talt.muids@mahidol.ac.th` (`Hi us,`); subject `[SciFairBooking]`; `talt.muids@mahidol.ac.th` gets Digest only. | `unit` / `staging` | [ ] Pass *(unit verified; Editor manual trigger pending)* |
| **UAT-25** | TALT Google Chat Space Cards | Save & test GChat webhook in Stealth Gateway; submit student booking. | Posts rich multi-link `cardsV2` alert card safely escaping HTML. | `unit` / `staging` | [ ] Pass *(unit verified; live Chat ping skipped)* |
| **UAT-26** | Booking Logs Count Pills & Inline Diff Edit | Click Status count pills (`All`, `Pending`, `Clarify`, etc.) and edit item/room in **Edit Modal**. | Instant filter counts match rows; optional `"Changed from -> Changed to"` diff email omits unchanged fields; 12-col log appended. | `unit` / `staging` | [x] Pass |
| **UAT-27** | Closed-Loop Clarification, Student Edit & Cancel | Answer clarification in `#slotDetailModal`; edit pending booking; cancel a pending dummy booking via `#appDialogModal`. | Clarification updates right Doc column & returns row to `PENDING`; Edit pre-fills form; Cancel marks `REJECTED` via `#appDialogModal` without native confirm. | `unit` / `staging` | [x] Pass |
| **UAT-28** | Stats KPIs, Room Utilization & Top 5 Gear | Open **Stats** tab as Staff or Teacher/HoD Observer. | Renders KPIs plus **Room Utilization** (`Chem Lab 2`, `Bio Lab 1`, `Bio Lab 2`) & **Top 5 Requested Items** breakdown cleanly. | `unit` / `staging` | [x] Pass |

---

## 5. Security, Concurrency & Data Integrity (`UAT-29..UAT-35`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-29** | Staff & Observer Write RPC Enforcement | Call write/admin RPCs (`apiSubmitStudentBooking`, `apiProcessTaltDecision`, `apiAdminFlushCache`, `apiRunInternalSheetAudit`) as Student or Teacher/HoD. | All unauthorized calls fail closed with `AUTH_DENIED` (`{ ok: false }`) and zero sheet mutations. | `unit` | [x] Pass |
| **UAT-30** | Fail-Closed Empty Active User Identity | Execute `doGet` / `apiGetInitialAppData` with empty active user email even when effective user is Admin. | Fails closed cleanly (`AUTH_DENIED` / Access Denied page). | `unit` | [x] Pass |
| **UAT-31** | Cross-Project & Doc Spoofing Defense | Submit/edit/cancel booking targeting another team's project or spoofed `docUrl`/`grade`. | Throws `AUTH_DENIED`; own-project submit ignores spoofed fields in favor of `Student!Projects`. | `unit` | [x] Pass |
| **UAT-32** | Server-Side Grade-Period Enforcement | Submit G10 booking requesting `P4` directly via RPC. | Server rejects with `VALIDATION_ERROR` (`P6` or `P8` required). | `unit` | [x] Pass |
| **UAT-33** | `ScriptLock` Contention Handling | Trigger mutating RPCs while `tryLock()` fails. | Aborts with `LOCK_TIMEOUT` and zero `SpreadsheetApp.flush()` calls. | `unit` | [x] Pass |
| **UAT-34** | `NEEDS CLARIFICATION` Inventory Retention | Hold booking in `NEEDS CLARIFICATION` and query slot stock + supervisor availability. | Stock stays deducted & supervisor unavailable until `REJECTED`. | `unit` / `staging` | [x] Pass |
| **UAT-35** | Stored XSS Escape & `Stats` Telemetry | Render `<script>"alert(1)"</script>` payloads in logs/cards; inspect `Backend!Stats`. | `escapeHtml()` renders harmless literals; `Stats` records sanitized telemetry events. | `unit` | [x] Pass |

---

## 6. `v3.3` Onboarding, Dialogs, Productivity & Health Check (`UAT-36..UAT-42`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-36** | Onboarding Auto-Launch & Role Tracks | Open portal first time per role (`student`, `teacher`, `staff`). | Auto-launches matching spotlight track; `teacher` tour includes Read-Only Queue/Logs/Stats; unregistered students skip form step cleanly. | `unit` / `staging` | [ ] Pass *(Staff & Simulator tracks passed live; `teacher` track unit-verified, live Teacher login pending)* |
| **UAT-37** | `Backend!TutorialStatus` & Stealth Reset | Complete/skip tutorial, reload browser, then use Stealth **Reset My Tutorial**. | Reload suppresses auto-launch (`Completed = true` in `Backend!TutorialStatus`); Stealth reset clears status, shows toast, and `?` replays immediately. | `unit` / `staging` | [x] Pass |
| **UAT-38** | Simulator `?` Track Switch & `Esc` Close | Toggle `Viewing as Student`, click header `?`; press `Esc` on open modal/tour. | `?` opens Student guide in Simulator mode; `Esc` closes active modal or tutorial overlay cleanly. | `unit` / `staging` | [ ] Pass *(Simulator `?` switch passed live; manual keyboard `Esc` inside iframe pending — automated cross-origin limitation)* |
| **UAT-39** | Zero Native `alert()`/`confirm()` Verification | Trigger validation errors, PIN errors, Soft Cap override, post-Book-Again empty submit, and Cancel Booking. | Every alert/confirm renders inside styled `#appDialogModal`; zero native OS browser popups appear. | `unit` / `staging` | [x] Pass |
| **UAT-40** | Long-Dwell Non-Blocking `showToast()` | Save booking / flush cache / clear draft / reset tutorial; hover over toast & inspect wrapping. | Toast stays >= `7500ms` (`9000ms` default), pauses timer on hover/tap, wraps long text cleanly without truncation, closes on `✕`. | `unit` / `staging` | [x] Pass |
| **UAT-41** | Book Again + Auto-Save `localStorage` Draft | Click **Book Again** on past booking; type Procedure, reload, submit/clear draft. | Book Again copies Equipment/Chemicals/Procedure/Waste/Notes with cleared Date/Period (`-- Select Date --` / `-- Select Period --`); Draft auto-restores after reload (skipped in Edit mode) and clears after submit. | `unit` / `staging` | [x] Pass |
| **UAT-42** | Stealth Internal Sheet Health Audit | Open Stealth Gateway (`Ctrl+Shift+Q`) and click **Run Internal Sheet Audit**. | Runs `apiRunInternalSheetAudit()` strictly on Student + Backend workbooks and displays schema/orphan/stock findings cleanly. | `unit` / `staging` | [x] Pass |

---

## 7. `v3.3.1a`–`v3.3.4a` CLEAPSS Limits, Prep Tally, Hazcard Links & Lab Class Manager (`UAT-43..UAT-51`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-43** | Non-Destructive Inventory Column Setup | Run `Setup Lab Inventory Columns (CLEAPSS)` from Sheets menu (legacy 6-col or partial sheet). | Appends `Formula`, `Molar Mass`, `Max Conc. Value`, `Max Conc. Unit`, `Stock Conc. Value`, `Stock Conc. Unit`, `Min Grade`, backfills `-`, adds M/`% w/v`/`% v/v`/`-` & 10/11/12/TT/- validations, ensures `Backend!ChemicalPrepLog`, keeps `HEALTHY` 5-check audit. | `unit` | [x] Pass *(offline unit & live sheet menu verified)* |
| **UAT-44** | CLEAPSS Grade, TT & Ceiling Enforcement | Select G10 vs G11 project; attempt `KMnO4` (`Min Grade 11`), `HF` (`TT`), or `2.5M NaOH` (`Max 2.0M`). | Student dropdown hides `TT` & G11+ for G10; over-limit concentration shows inline error & blocks `#submitBtn`; server enforces identical limits on RPC submit (`VALIDATION_ERROR`). | `unit` / `staging` | [x] Pass |
| **UAT-45** | Non-Hazardous Solid & Liquid Privacy | Select `Sodium Chloride` (`Max = '-'`), then load Student `apiGetInitialAppData`. | Locks `State = Solid`, `Unit = g`, hides concentration; server strips `stockConcValue`/`stockConcUnit` for non-staff; `"Ask the lab"` maps internally to `'Yes'`. | `unit` / `staging` | [x] Pass |
| **UAT-46** | Deterministic Equipment Completeness Check | Submit chemical booking missing Digital Balance/Spatula/Weighing Paper (solid) or Cylinder/Volumetric Flask/Beaker/Dropper (dilution). | Non-blocking `#appDialogModal` warning lists missing items with Cancel/Proceed; complete apparatus triggers zero warnings. | `unit` | [x] Pass |
| **UAT-47** | TALT Review Pills, Dilution Badge, Hazcards & Doc Sort | Open `#reviewBookingModal` as Staff, verify clickable Hazcard chemical link, toggle `Yes`/`No` pills, decline/bring-own one item, approve booking. | Chemical names with Sheet links render clickable CLEAPSS Hazcard URLs; `Yes`/`No` syncs `Approved`/`Bring own`; Staff sees TALT dilution badge (never in Doc or Student view); `Declined`/`Bring own` releases stock; Google Doc sorts `Approved` rows to top. | `unit` / `staging` | [x] Pass |
| **UAT-48** | Chemical Prep Multi-Group Tally & Flask Split | Open `#chemPrepTab` with two approved `NaOH` groups (`400mL @ 0.1M` + `700mL @ 2% w/v`) and test `>1000mL` request. | Live tally computes `195mL` -> `250mL` flask, `20g NaOH`, `55mL Remaining`; volumes `>1000mL` split across `[10, 100, 250, 500, 1000]` flasks; `PENDING` forecast checkbox stays disabled. | `unit` | [x] Pass |
| **UAT-49** | Chemical Prep Batch Lock, Receipt & Stats | Confirm **Mark Prepared & Lock Selected**, open receipt link & check **Stats**. | Server recomputes under `ScriptLock`, writes `Backend!ChemicalPrepLog` + `CHEM_PREP_BATCH` in `Stats`, locks Queue Col N preventing double-prep; `#chemPrepReceiptModal` opens/closes cleanly over `#chemPrepTab`. | `unit` | [x] Pass |
| **UAT-50** | Section `?` Contextual Help | Click circled `?` next to Equipment or Chemicals header on Booking Form. | Opens single-step HUD spotlight ephemerally (`0` calls to `apiMarkTutorialStatus`). | `unit` | [x] Pass |
| **UAT-51** | Manage Booked Lab Class Slots (`BLK-*`) | Open **Block Out Lab Class** -> **Currently Booked Lab Class Slots** (or click `BLK-` slot in **Daily View** / **Booking Logs**); edit Title/Date/Period/Room/Equipment, then test **Release Slot**. | Lists/filters all active `BLK-` slots (`🔒` badges on grid); `apiManageLabClassBlock()` updates Queue & rebuilds both old and new `Schedule` rows (`Wed P8` -> `P8 (30min)`); release restores `OPEN` Schedule status and frees held stock; unauthorized callers get `AUTH_DENIED`. | `unit` | [x] Pass *(offline unit verified; live `/dev` UAT pending)* |

---

## 8. `v3.3.5a` Bulk Logs, Supervisor Display Names, Risk Assessment, Unlisted Items & `EXPIRED` (`UAT-52..UAT-58`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-52** | Header Refresh, Green Nav Pills, Staff Nav & Lunch Labels | Inspect Header, Weekly/Daily navigation, Staff Admin tabs, and `#periodSelect`. | Circular `#btnHeaderRefresh` next to `?`; green `This Week` between `< Prev Week` / `Next Week >`; green `Today`; **My Bookings** hidden in Staff Admin view; `#periodSelect` shows `P4 (G11 Lunch)`, `P5 (G12 Lunch)`, `P6 (G10 Lunch)`. | `unit` | [x] Pass *(offline unit verified; live `/dev` UI check pending)* |
| **UAT-53** | Booking Logs Bulk Actions & PIN-Gated Edits/Deletes | Select student & `BLK-` rows in **Booking Logs**; test Bulk Assign TALT, Bulk Reject, Bulk Delete, and Log Edit. | **Bulk Approve** does not exist; Bulk Assign targets `BLK-` only; Bulk Reject rejects all non-`REJECTED`/`EXPIRED` rows with `0` emails/Space alerts; Bulk Delete & Log Edit require `ADMIN_GATEWAY_PIN` and never delete student rows. | `unit` | [x] Pass |
| **UAT-54** | Lab Class Subject, No Default Room & TALT Slot Hard-Block | Open **Block Out Lab Class**; check default room, Subject dropdown, Subject Mass-Edit, and TALT conflict. | No room radio is preselected; 17-option `Subject` dropdown & Mass-Edit work; TALT supervising a `BLK-` slot at `(Date, Period)` is disabled in UI and hard-blocked server-side. | `unit` | [x] Pass |
| **UAT-55** | Unlisted Items, `Distilled water` & Availability Highlighting | Submit unlisted item + `Distilled water` + `[Prep] Autoclave` + `Incubator`; review & approve. | Unlisted item shows `#appDialogModal` warning without rejecting; `Distilled water` forced to `BRING OWN`; Lab-provided rows styled green and Bring-own rows styled pink/red across Student Detail, `#reviewBookingModal`, Email, and Doc; Ms. Fern note appears once. | `unit` | [x] Pass |
| **UAT-56** | 6-Row Hazards Risk Assessment & Shortened Space Messages | Submit booking with partial Risk table; inspect form subtitles/examples, `?` help, Google Doc & Space payload. | Fixed 6 `"Hazards"` topics show subtitles + examples (plus `?` guide) and write `{{#Risk1.1..6.2}}` with `"Not specified by students"` fallback; Space message uses 3-line format without brackets/`+`. | `unit` | [x] Pass |
| **UAT-57** | Past-Date `NEEDS CLARIFICATION` Auto-Expiry (`EXPIRED`) | Load Staff view or run `sendDailyTaltDigest()` with past-date `NEEDS CLARIFICATION` row. | Auto-transitions to `EXPIRED` (`Expired — no reply`), restores Schedule & stock, removes from active queue. | `unit` | [x] Pass |
| **UAT-58** | Book Again Carry-Forward & Stealth JSON Export/Import | Click **Book Again** and open `#reviewBookingModal`; run Stealth JSON Export & Missing-Only Import. | `#reviewBookingModal` displays prior booking `sourceBookingId` context; Stealth Export downloads individual JSON files; Missing-Only Import requires `ADMIN_GATEWAY_PIN` and never overwrites existing rows. | `unit` | [x] Pass |

---

## 9. `v3.4.2` Phase 1.5 Queue Schema Foundation, `SyncStatus` & `BK-` IDs (`UAT-59..UAT-60`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-59** | New `BK-yyyyMMdd-xxxxxx` Booking & 26-Col `SyncStatus` (Dummy Project Only) | Using **ONLY** the designated Dummy project (**Workbook A → `Projects` Row 34**: `Dummy` / `Test`, `nattapat.poo@mahidol.ac.th`), submit a new booking and inspect `Backend!Queue` (Col A & Col Z) and the created Google Doc tab. | Booking ID matches `BK-yyyyMMdd-xxxxxx` (decoupled from `?tab=t.xxxx`); `Queue` header Col Z auto-appends `SyncStatus` without altering `A–Y`; new row has 26 columns with `SyncStatus = DOC:OK`; clicking the Booking ID badge opens the exact Doc tab. | `unit` / `staging` | [ ] Pass *(offline unit verified; live `/dev` check using Dummy Row 34 pending)* |
| **UAT-60** | Legacy `t.*` Row Compatibility & Badge Readiness | Open an existing legacy `t.*` booking in **My Bookings**, **Approval Queue**, and **Booking Logs**; perform a student edit or staff review update (using Dummy project rows only). | Legacy `t.*` ID remains unchanged (never rewritten); clickable badge opens Google Docs identically to `v3.4.1`; Doc tab updates succeed via `?tab=t.xxxx` (or legacy `^t.` fallback); empty/pending `docUrl` renders `"Doc pending"` and `DOC:FAILED` renders `"Doc sync failed"` without broken links. | `unit` / `staging` | [ ] Pass *(offline unit verified; live `/dev` check pending)* |
| **UAT-59** | Compact Booking Logs & `Expand ↗` Modal Auto-Scroll (`v3.3.5b`) | Open **Booking Logs** with multi-item bookings & long feedback; click **`Expand ↗`** on Chemicals/Equipment/Feedback or **`Details`**. | Rows stay clamped to 2–3 lines; clicking `Expand ↗` opens `#slotDetailModal` without PIN, auto-expands Recorded Form (when Equipment/Chemicals), and scrolls directly to that section with highlight. | `unit` | [x] Pass *(offline unit verified; live `/dev` UI check pending)* |
| **UAT-60** | `v3.3.5b` Tutorial Reset & Expanded `v3.3+` Tracks | Log in with prior `v3.3.0a`–`v3.3.5a` `TutorialStatus`; step through Student (7 steps) and Staff (9 steps) tracks. | Returning users restart the updated tour once automatically; Student covers Risk table + `?` help; Staff covers Chemical Prep (`#chemPrepTab`) & Booking Logs Bulk Actions (`#logsTab`). | `unit` | [x] Pass *(offline unit verified; live `/dev` UI check pending)* |

---

## 10. `v3.4.3` Phase 2 Outbox Resilience, Performance & Student Payload (`UAT-61..UAT-63`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-61** | Fast Async Booking Submit + `Backend!Outbox` Drain (Dummy Project Only) | Using **ONLY** the designated Dummy project (**Workbook A → `Projects` Row 34**: `Dummy` / `Test`, `nattapat.poo@mahidol.ac.th`), submit a new booking and observe immediate confirmation + `Backend!Outbox` + `Backend!Queue`. | Submit completes fast without waiting for Docs/Chat inside `ScriptLock`; `Queue` Col Z starts as `DOC:PENDING` and flips to `DOC:OK` with a working Doc link after background kick/`drainOutbox` completes. | `unit` / `staging` | [ ] Pass *(offline `TC-V343-R1`/`R3` written; live `/dev` check using Dummy Row 34 pending)* |
| **UAT-62** | Staff Manual **"Retry Sync"** Button & Booking Logs Pagination | In **Approval Queue** or **Booking Logs**, locate a Dummy booking in `DOC:PENDING` / `DOC:FAILED` and click **↻ Retry Sync**; also type in Quick Search and step through pagination. | Clicking **↻ Retry Sync** invokes `apiRetryBookingSync()`, updates `SyncStatus` to `DOC:OK` and restores the clickable Doc badge; Quick Search debounces smoothly (200ms) and paginates at 50 rows/page. | `unit` / `staging` | [ ] Pass *(offline unit written; live `/dev` check pending)* |
| **UAT-63** | Student Slimmed Payload & Chem Prep Focus Preservation | Open Web App as a Student (inspect DOM/network) and as Staff toggle checkboxes in **Chemical Prep**. | Student HTML omits `Script_StaffWorkflows` and staff tabs completely; toggling a Chemical Prep checkbox updates only that card without jumping scroll or losing checkbox focus. | `unit` / `staging` | [ ] Pass *(offline `TC-V343-P6P7` written; live `/dev` check pending)* |

---

## 11. `v3.5.0` Phase 3 Core Operations & Admin Message Templates (`UAT-64..UAT-68`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-64** | Chemical Prep Lifecycle & Split Breakdown (Dummy Project Only) | Using **ONLY** Dummy project (`Projects` Row 34: `Dummy` / `Test`), create a chem prep batch, inspect **Split & Distribution Breakdown**, click **✏️ Edit**, **✓ Confirm Completed**, **🖨️ Print Split**, and **🚫 Cancel & Unlock**. | `ChemicalPrepLog` appends cols O–R non-destructively; Split Breakdown lists `Project ID`, volume, and room counts in UI & print; Cancel unlocks `prepBatchId` in `Queue!Chemicals` cleanly with 0 student emails. | `unit` / `staging` | [ ] Pass *(offline `TC-V350-CHEM1/CHEM2` written; live `/dev` check pending)* |
| **UAT-65** | Admin Message Templates Modal & RBAC Isolation | Open **Message Templates** tab as `Admin` (`nattapat.poo@mahidol.ac.th`), click Edit, insert a placeholder chip, preview, save, and reset to default; verify non-Admin (`TA`/`LabTech`/Teacher/Student) cannot see tab or call RPC. | Admin edits persist to `Backend!MessageTemplates`, unknown placeholders rejected with `VALIDATION_ERROR`, cache invalidated, Reset restores default; non-Admin denied (`AUTH_DENIED`). | `unit` / `staging` | [ ] Pass *(offline `TC-V350-TMPL1/TMPL2` written; live `/dev` check pending)* |
| **UAT-66** | My Bookings Progress Tracker & Staff Operational Dashboard | Open **My Bookings** on Dummy booking (verify stepper + feedback + Next Action); open **Dashboard** (`staffDashboardTab`) as Staff and click **Open All Projects →** & Daily/Weekly **Waste Collection Rollup**. | Stepper matches booking status with clear Next Action; Dashboard displays Today's Bookings, Pending Aging, Clarifications, Chem Prep, `BLK-` Blocks, isolated Applicant Summary counts, and Waste Rollup. | `unit` / `staging` | [ ] Pass *(offline `TC-V350-DASH1/SUPWASTE` written; live `/dev` check pending)* |
| **UAT-67** | Supervisor Auto-Suggest in TALT Review Modal | Open a Dummy pending booking in TALT Review Modal and click **✨ Auto-Suggest**. | Excludes any TALT with a booking or `BLK-` conflict in that slot and selects the least-loaded conflict-free TALT supervisor for that day. | `unit` / `staging` | [ ] Pass *(offline `TC-V350-SUPWASTE` written; live `/dev` check pending)* |
| **UAT-68** | Nightly Self-Audit Trigger (`runNightlySelfAudit`) | Verify `runNightlySelfAudit` is installed via `setupTriggers_()` (03:00 AM daily) and verify silent behavior on `HEALTHY` vs Google Chat `cardsV2` alert on `WARN`/`ERROR`. | Silent on `HEALTHY`, posts `cardsV2` alert on `WARN`/`ERROR`, deduplicated once per day via `LAST_NIGHTLY_AUDIT_DATE`. | `unit` / `staging` | [ ] Pass *(offline `TC-V350-AUDIT1` written; live `/dev` check pending)* |

---

## 12. `v3.6.0` Phase 4 Admin Calendar Manager, Lab Ops, Weekly Report, Governance & Accessibility (`UAT-69..UAT-75`)

| ID | Scenario | Steps | Expected Result | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-69** | Admin Academic Calendar Manager & Impact Preview (Dummy Project Only) | Open **Calendar & Audit** (`navCalendarBtn`) as `Admin` (`nattapat.poo@mahidol.ac.th`), adjust a test day's `DayType` or `BellSchedule`, click **Preview Impact**, apply bulk/per-row resolution (`Notify` / `Clear` / `Do nothing`), and commit. | Preview flags lunch-slot lab-class shifts & bell-schedule timing changes; committing updates `Temp`/`Schedule`, enqueues Outbox notifications, and writes a sanitized before/after snapshot to `Backend!StaffActivityAudit`. Non-Admin roles cannot see tab or call RPCs. | `unit` / `staging` | [ ] Pass *(offline `TC-V360-CAL1` written; live `/dev` check pending)* |
| **UAT-70** | Equipment Condition & Maintenance Stock Deduction | Mark an Equipment item `Under Maintenance` / `Damaged` / `Missing` or set `UnavailableQty > 0` in `Lab Inventory` and attempt to book it using Dummy project (`Projects` Row 34). | Bookable stock deducts `UnavailableQty` (or `0` for unusable status) and blocks over-booking; Chemical rows remain completely unaffected. | `unit` / `staging` | [ ] Pass *(offline `TC-V360-EQ1` written; live `/dev` check pending)* |
| **UAT-71** | Day-of Checklist, Reusable Project Templates & Overnight Hold (Dummy Project Only) | Submit a Dummy booking with `SessionGroup` + `OvernightHold` checked; save/load a Reusable Project Template; toggle Day-of Ops checkboxes (`Equipment Prepped`..`Returned`) and save an incident note in **Chemical Prep**, then click **Print Prep Sheet**. | Timestamps & incident note persist in `Backend!BookingOps`; Prep Print Sheet renders `"⚠️ DO NOT CLEAR"` bench/incubator badge; Template saves/reloads cleanly. | `unit` / `staging` | [ ] Pass *(offline `TC-V360-OPS1` written; live `/dev` check pending)* |
| **UAT-72** | Hazcard/CLEAPSS Risk-Table Auto-Suggest | Select a chemical with Hazcard/hazard metadata in the Booking Form (`Dummy` project Row 34). | Hazcard banner appears immediately and auto-populates the `Chemical Hazards` row risk/measure fields without crashing on blank chemicals. | `unit` / `staging` | [ ] Pass *(offline `TC-V360-HAZ1` written; live `/dev` check pending)* |
| **UAT-73** | Weekly Report & System Health Dashboard | Open **Stats** as Staff, click **Load Weekly Report** and **Check Health**. | Weekly Report displays weekly room/project utilization, pending aging, avg review time, clarification rounds, and top equipment demand; System Health displays `v3.6.0`, schema status, Outbox counts, triggers, and cache status. | `unit` / `staging` | [ ] Pass *(offline `TC-V360-WKR1/GOV1` written; live `/dev` check pending)* |
| **UAT-74** | Term Rollover/Archive (PDPA) & In-App Notification Center | As Admin, preview Term Rollover in **Calendar & Audit** (verify `ARCHIVE_TERM` phrase gate); click the header bell icon (`#btnNotificationCenter`) as Staff and as Student Simulator. | Rollover previews eligible rows and blocks execution without `ARCHIVE_TERM`; Notification Center shows only role-authorized items and deep-links to the target tab. | `unit` / `staging` | [ ] Pass *(offline `TC-V360-GOV1` written; live `/dev` check pending)* |
| **UAT-75** | WCAG Accessibility Pass (Desktop & Mobile) | Navigate tabs, weekly cards, `#userBadge`, and modals via keyboard (`Tab`, `Enter`, `Space`, `Esc`) and inspect on mobile viewport. | `<html lang="en">`, `role="tablist"`/`aria-selected`, `role="dialog"` with focus trap (review/edit modals do not close accidentally on backdrop click), non-color status tags on weekly cards, `44×44px` mobile targets, zero Bilingual toggle. | `unit` / `staging` | [ ] Pass *(offline `TC-V360-A11Y1` written; live `/dev` check pending)* |

## v3.6.1a Pass 2 UAT Checks (Use Workbook A → Row 34 `Dummy` / `Test` ONLY)
- [ ] **T4 Equipment Condition:** Open Equipment Condition modal as staff, select an equipment item, update status/qty/notes, save, and verify non-blocking success toast.
- [ ] **T5 Audit Visibility:** Submit/approve the `Dummy` / `Test` booking and confirm Google Chat card shows `By: <actorEmail>` and `Asia/Bangkok` (`yyyy-MM-dd HH:mm`) timestamp.
- [ ] **T6 Split Prep/Supervise:** In `#reviewBookingModal`, choose a Supervisor and a different **Prep Assigned To**, approve, verify `BookingOps.PrepAssignee` is saved, and check the 2-button Google Chat `cardsV2` card (`ackRole=prep` / `ackRole=supervise`).
- [ ] **T7 Chemical Prep Print:** Open a Chemical Prep Print Sheet and verify `Prepared by: <Name/Email> (<Timestamp>)` is visible.

## 13. `v3.6.1b` Post-QA Bug Fixes & UX Enhancements (Use Workbook A → Row 34 `Dummy` / `Test` ONLY)
- [ ] **UAT-76 (B1 Equipment Dropdown & Multi-Day Maintenance):** Click **🔧 Equipment Condition** on Staff Dashboard, confirm equipment items populate (zero chemicals), set a multi-day `MaintenanceStartDate`..`MaintenanceEndDate` window, save, and verify stock is deducted only for dates inside that window while dates outside remain bookable.
- [ ] **UAT-77 (B2 Prep Pills & Deselectable UX + Chat Card):** Open a `Dummy` / `Test` pending booking in `#reviewBookingModal`, select a Supervisor and verify **Assign Prep** mirrors it automatically (including Teacher); click an already-selected Room/Supervisor/Prep pill to verify deselection; approve and verify the 2-button Google Chat `cardsV2` card shows clean text (no `[object Object]`) with both `Acknowledge Prep` and `Acknowledge Supervise` buttons.
- [ ] **UAT-78 (B3 Edit Prep Assignee in Booking Logs):** Open **Booking Logs**, click **Edit (PIN)** on the `Dummy` / `Test` booking, change **Assigned Prep**, save, and confirm `Backend!BookingOps` updates `PrepAssignee` while `Backend!Queue` remains 26 columns (`A–Z`).
- [ ] **UAT-79 (B4 Chemical Prep Edit Modal):** On **Chemical Prep**, click **✏️ Edit** on a logged batch card, verify the centered modal backdrop opens with pre-filled fields, update a field, save, and verify success toast + refreshed card.
- [ ] **UAT-80 (B5 Smart Next-Bookable-Week):** During a multi-week school break or lead-time lock, load the portal and verify Weekly View (and Daily View default date) jumps directly to the first eligible week with an open bookable school day.

## 14. `v3.6.2` Phase A Pre-Release Security, Reliability & QoL Checks (Use Workbook A → Row 34 `Dummy` / `Test` ONLY)
- [ ] **UAT-81 (Admin Calendar Manager & Impact Preview):** Sign in as Admin, open **Calendar & Audit** (`navCalendarBtn`), verify school days load without console errors, preview a change, and confirm commit triggers refresh + Outbox kick (`loadInitialData` + `kickOutboxAsync`).
- [ ] **UAT-82 (Admin Message Templates Modal):** Open **Message Templates**, click **Edit** on `CHAT_TALT_APPROVED_ASSIGNMENT` (or any template), verify the centered `.modal-backdrop` dialog opens cleanly and closes on backdrop click.
- [ ] **UAT-83 (Reusable Project Templates on Row 34 Dummy):** Switch to Student Simulator (or Booking Form) on `Dummy` / `Test` (Row 34), enter an equipment + waste row, save a template, and confirm it persists under `projectId = Dummy` without serialization errors.
- [ ] **UAT-84 (Equipment Condition Conflict Toast):** Open **🔧 Equipment Condition**, mark an item used by an active `Dummy` booking as `Under Maintenance` during that booking's date window, save, and verify the warning toast lists the conflicting booking and slot stock refreshes.
- [ ] **UAT-85 (System Health & 10-Tab Schema Audit):** Open **Stats → Check Health** (and Stealth Gateway → **Run Internal Sheet Audit**), verify `APP_VERSION = v3.6.2`, `"All 10 expected tabs present"`, and non-staff `S2` privacy isolation (zero `BookingOps` or cross-team notification leaks).

## 15. `v3.7.0a` Phase B UX Overhaul Pass 1 Checks (Use Workbook A → Row 34 `Dummy` / `Test` ONLY)
- [ ] **UAT-86 (Grouped Staff/Admin Nav & Student/Observer Parity):** As Admin/Staff, verify the single-row grouped nav (`Dashboard`, `Calendar ▾`, `Lab Booking Form`, `Approval Queue (N)`, `Chemical Prep (N)`, `Logs & Blocks ▾`, `Directory & Stats ▾`, `Admin ▾`), click-outside and `Escape` closing, and active parent highlight. Toggle **Viewing as Student ⇄** and verify Student stays strictly 4 flat tabs (`Weekly View`, `Daily View`, `Lab Booking Form`, `My Bookings`).
- [ ] **UAT-87 (Sticky Staff Modals, Explicit Prep Mode & Single-Step Edit):** Open a `Dummy` / `Test` booking in **Review** (`#reviewBookingModal`) and scroll down — confirm header and action footer stay pinned, and **Assign Prep** shows `"Same as Supervisor"` (switching to `"Custom Prep Override"` + `"Reset to Supervisor"` when changed). Open **Edit (PIN)** in **Booking Logs** — confirm single `"Send diff email to student & teacher"` checkbox + `"Save Changes"` button.
- [ ] **UAT-88 (Equipment Condition Auto-Disable & Overlay Escape/Focus):** Open **🔧 Equipment Condition**, switch status to `Under Maintenance` / `Damaged` / `Missing`, confirm **Unavailable Qty** auto-disables with helper hint, press `Escape` to close, and verify focus returns cleanly. Also verify `#notificationCenterPopover` fits cleanly at `< 640px` mobile width and closes on click-outside / `Escape`.
- [ ] **UAT-89 (iPad/Mobile Touch Targets & `#blockWeekGrid` Scroll):** At iPad/mobile width (`<= 1024px`), open **Block Out Lab Class** (`Logs & Blocks ▾`) and confirm `#blockWeekGrid` scrolls horizontally without clipping, touch controls meet `44×44px`, and **Booking Logs** shows `"Status & Edit Audit History"`.
- [ ] **UAT-90 (Acknowledgment Pills `👌` Emoji):** Inspect an acknowledged `Dummy` / `Test` booking in Slot Detail Modal, Booking Logs, Staff Dashboard, and Review Modal — verify acknowledged Prep and Supervise pills show `👌` right after the staff name (e.g., `Prep: Mr.Mek 👌`, `Supervise: Ms.Fern 👌`), while pending pills remain clearly distinct without `👌`.
