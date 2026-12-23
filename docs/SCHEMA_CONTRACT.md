# Schema Contract — Google Sheets & Master Doc Template (`v3.7.1`)

Canonical database schema across Workbook A (**Student View**) and Workbook B (**TALT Backend**). Columns mapped via `mapHeaders_()` tolerate capitalization/suffix changes; fixed-index columns MUST stay in exact position.

---

## 1. Workbook A: Student View (`STUDENT_SHEET_ID`)

### `Schedule` (9 Columns — Index-Mapped)
`A: Date (yyyy-MM-dd)` | `B: DayType` | `C: BellSchedule` | `D: Periods` | `E: Project / Lab Class Title` | `F: Status` | `G: Supervisor` | `H: Lab Room` | `I: Remark`
- Generated 4 rows/day (`P4`, `P5`, `P6`, `P8` or `P8 (30min)` on Wed) from `Temp`.
- Data validation applies ONLY to `F2:F` (`OPEN`, `PARTIAL / PENDING`, `PARTIAL / SETUP`, `BOOKED`, `UNAVAILABLE (Lab Class)`); cols `G:H` stay unvalidated; zero Tab URLs stored here.

### `Projects` (9 Columns — Header-Mapped)
`Project ID` | `Project Name` | `Members (Nickname)` *(alias: `Members`)* | `Section` | `Science Teacher` | `Approval` | `Subject` | `Email Addresses` *(alias: `Email Address`)* | `Google Docs URL` *(alias: `Google Doc URL`)*
- Server-authoritative source of grade (`G10`/`G11`/`G12`), lunch period (`P6`/`P4`/`P5`), member access list, and target Doc ID.

### `Supervisors` (5 Columns — Header-Mapped)
`Supervisor Name` | `Role` (`TA` | `LabTech` | `Teacher` | `Admin` | `HoD`) | `Email Address` | `Title` *(optional, e.g. `Mr.` / `Ms.` concatenated without space)* | `ChatUserId` *(optional Google Chat user ID for `<users/USER_ID>` mentions in `cardsV2` alerts; falls back cleanly to display name/email)*

### `Lab Inventory` (6 Base + 7 Optional CLEAPSS Columns — Header-Mapped)
- **A–F (Required):** `Category` (`Equipment` | `Chemical`) | `Item / Chemical Name` | `Type` (`Tool` | `Solid` | `Liquid`) | `Total Stock` | `Unit` | `Notes`
- **G–M (Optional CLEAPSS Chemical Metadata via `setupLabInventoryColumns_()`):** `Formula` | `Molar Mass` | `Max Conc. Value` | `Max Conc. Unit` (`M` | `% w/v` | `% v/v` | `-`) | `Stock Conc. Value` | `Stock Conc. Unit` (`M` | `% w/v` | `% v/v` | `-`) | `Min Grade` (`10` | `11` | `12` | `TT` | `-`). Optional trailing columns (e.g. Col N `CLEAPSS Year` for `convertCleapssYearToMinGrade_()`) are preserved by `setupLabInventoryColumns_()`.
- Rich-text hyperlinks on `Item / Chemical Name` (or an optional `Hazcard` / `Hazcard URL` column) are extracted by `getLabInventoryList_()` into `hazcardUrl` for staff Approval Queue, Review Modal, and Chemical Prep links.
- **Optional Right-Appended Equipment Condition Columns (`v3.6.0` / `v3.6.1b`, Equipment Rows ONLY):** `ConditionStatus` (`Available` | `Under Maintenance` | `Damaged` | `Missing`), `UnavailableQty`, `LastInspectedDate`, `MaintenanceNotes`, `MaintenanceStartDate` (`yyyy-MM-dd`, optional), `MaintenanceEndDate` (`yyyy-MM-dd`, optional). Deducts `UnavailableQty` (or sets bookable stock to `0` when unusable) strictly for dates within `[MaintenanceStartDate, MaintenanceEndDate]` (inclusive; open-ended if one bound is set; applies to all dates when both are blank) without affecting Chemical rows.
- **Optional Right-Appended Hazcard Risk Auto-Suggest Columns (`v3.6.0`, Chemical Rows ONLY):** `Default_Hazards`, `Default_Control_Measures`, `Default_Disposal`. Auto-populates the Booking Form's `Chemical Hazards` row on chemical selection; blanks are handled gracefully.
- Empty stock cell, `Unlimited`, `N/A`, `-`, or `∞` parses as `isUnlimited: true`; numeric `0` blocks borrowing. Separating numeric values from units prevents Google Sheets from coercing `15%` into `0.15`.

### `Temp` (3 Columns — Index-Mapped)
`A: Date` | `B: DayType` | `C: BellSchedule` (`Regular` | `Wed` | etc.)

---

## 2. Workbook B: TALT Backend (`BACKEND_SHEET_ID`)

### `Queue` (26 Columns A–Z — Canonical Contract via `QUEUE_COL`)

| Col | Header | Format / Notes |
| :---: | :--- | :--- |
| **A** | `Booking ID` | Canonical `BK-yyyyMMdd-xxxxxx` for new student bookings (`Asia/Bangkok` date + 6 uppercase alphanumeric chars), `BLK-...` for Lab Classes, and 100% backward-compatible with legacy Google Doc `tabId` rows (`t.abc...`) |
| **B** | `Timestamp` | Creation `Date` timestamp |
| **C** | `Date` | `yyyy-MM-dd` (data-validated against `Schedule` dates) |
| **D** | `Period` | `P4`, `P5`, `P6`, `P8`, `P8 (30min)` |
| **E** | `Project Name` | `ID: Name` (sanitized) |
| **F** | `Grade` | `G10`, `G11`, `G12`, `CLASS` |
| **G** | `Members` | Roster string |
| **H** | `Member Emails` | Comma-separated project emails |
| **I** | `Science Teacher` | Project advisor |
| **J** | `Lab Room` | `Chem Lab 2`, `Bio Lab 1`, `Bio Lab 2` |
| **K** | `Assigned Supervisor` | Titled display name (`Mr.Mek`, `Ms.Fay`, etc.) |
| **L** | `Approval Status` | `PENDING`, `APPROVED`, `NEEDS CLARIFICATION`, `REJECTED`, `EXPIRED`, `UNAVAILABLE (Lab Class)` |
| **M** | `Equipment JSON` | JSON array `{ fromLab, name, qty, approval, remark }` |
| **N** | `Chemicals JSON` | JSON array `{ fromLab, name, state, concentration, desiredConcValue, desiredConcUnit, calcMaxEqVolMl, qty, unit, approval, remark, prepBatchId, preparedBy, preparedAt }` |
| **O** | `Booking Tab URL` | Deep-linked Doc URL `?tab=<tabId>` |
| **P** | `Feedback` | TALT comments / rejection reason / clarification summary |
| **Q** | `Booking Tab` | Canonical tab title `DDD P$, MMM-dd` |
| **R** | `Procedure` | Sanitized procedure text |
| **S** | `Waste Disposal` | JSON array `[{ item, treatment, disposal }]` (backward-compatible with legacy plain-text rows) |
| **T** | `Student Notes` | Sanitized notes |
| **U** | `Clarification Log JSON` | Array of `{ round, askedAt, askedBy, items[], generalQuestion, answeredAt, answeredBy, answers[], generalAnswer }` |
| **V** | `Subject` | Lab Class subject (`Gen.Bio`, `Gen.Chem`, ..., `Study Hall`) |
| **W** | `Risk Assessment JSON` | 6-row JSON array `[{ topic, risk, measure }]` (`Chemical Hazards`..`Mechanical & Physical Hazards`) |
| **X** | `Source Booking ID` | Optional `sourceBookingId` from **Book Again** (`duplicateBookingToForm`) for TALT review carry-forward |
| **Y** | `Open Slots` | Optional P8 / `P8 (30min)` partial room-block open slot cap (`1` or `2`); blank on student bookings & full Lab Class blocks |
| **Z** | `SyncStatus` | Google Doc sync state: `DOC:PENDING`, `DOC:OK`, `DOC:FAILED`, or `''` (legacy rows & `BLK-` Lab Class blocks); auto-appended non-destructively by `ensureBackendHeaders_()` |

### `Logs` (12 Columns A–L — Append-Only)
`A: Log Timestamp` | `B: Reviewer Email` | `C: Booking ID` | `D: Date` | `E: Period` | `F: Project Name` | `G: Action / Decision` | `H: Assigned Room` | `I: Assigned Supervisor` | `J: TALT Feedback` | `K: Booking Tab URL` | `L: Booking Tab`

### `ChemicalPrepLog` (18 Columns A–R — Prep Batches & Lifecycle)
`A: Batch ID` | `B: Prepared At` | `C: Prepared By` | `D: Chemical Name` | `E: Formula` | `F: Cabinet Type` (`Solid`/`Liquid`) | `G: Target Max Conc` | `H: Total Usage (mL)` | `I: Flask(s) Used` (`[10,100,250,500,1000]` mL split) | `J: Total Prepared (mL)` | `K: Solute / Stock Used` | `L: Remaining (mL)` | `M: Full Prep Note` | `N: Included Requests JSON` | `O: Status` (`PLANNED` | `COMPLETED` | `CANCELLED`) | `P: CompletedBy` | `Q: CompletedAt` | `R: UpdatedAt`
- Created lazily on demand by `setupLabInventoryColumns_()`, `menuInitializeConfigSheet()`, or `apiSubmitChemicalPrepBatch()` and intentionally excluded from `apiRunInternalSheetAudit()` core tab requirement so un-migrated sheets still report `HEALTHY`. Non-destructively extends legacy 14-column sheets to 18 columns (`A–R`) matching `CHEM_PREP_LOG_HEADERS_` in `00_Config.js`.

### `MessageTemplates` (7 Columns A–G — Admin-Editable Comms Overrides, `v3.5.0+`)
`A: TemplateKey` | `B: Channel` (`WebApp` | `Email` | `Chat`) | `C: TitleOrSubject` | `D: Body` | `E: AllowedPlaceholders` | `F: UpdatedBy` | `G: UpdatedAt`
- Auto-created non-destructively by `ensureMessageTemplatesSheet_()`. Blank or missing rows/fields fall back safely to `DEFAULT_MESSAGE_TEMPLATES_` in `00_Config.js`. Cached in `ScriptCache` (`SCIFAIR_MSG_TEMPLATES_V1`, `< 90 KB`) and invalidated on `apiSaveMessageTemplate()` and `apiAdminFlushCache()`.

### `Outbox` (12 Columns A–L — Async Resilience Queue, `v3.4.3+`, Col L added `v3.6.2`)
`A: JobId` | `B: CreatedAt` | `C: BookingId` | `D: JobType` (`DOC_CREATE` | `DOC_SYNC` | `NOTIFY_DECISION` | `NOTIFY_DIFF` | `NOTIFY_CLARIFY` | `NOTIFY_CALENDAR_IMPACT` | `CHAT_SUBMIT` | `CHAT_BLOCK` | `CHAT_DIFF`) | `E: DedupeKey` | `F: Status` (`PENDING` | `RUNNING` | `DONE` | `FAILED` | `DEAD`) | `G: Attempts` | `H: NextAttemptAt` | `I: LeaseUntil` | `J: LastError` | `K: DoneAt` | `L: PayloadJson`
- Auto-created non-destructively by `ensureOutboxSheet_()` (auto-appends Col L `PayloadJson` onto existing 11-column sheets). Stores job IDs plus optional structured JSON metadata in Col L (e.g., `{"impactReason":"..."}` for `NOTIFY_CALENDAR_IMPACT`); handlers re-read `Backend!Queue` by `BookingId` at drain time (`drainOutbox()`).
- ISO timestamp cells (`CreatedAt`, `NextAttemptAt`, `LeaseUntil`, `DoneAt`) are apostrophe-prefixed so Google Sheets stores UTC ISO strings verbatim without timezone Date coercion.
- Claimed under short `ScriptLock` with a 5-minute lease (`LeaseUntil`; blank/invalid leases on `RUNNING` rows are reclaimed), executed outside the lock, verified for `(JobId, Status=RUNNING, Attempts)` ownership in `finalizeOutboxJob_()`, retried on `1, 5, 15, 60`-minute backoff, and marked `DEAD` with a Google Chat alert (`fields`/`buttons`) after 6 attempts. `DOC_SYNC` jobs coalesce per `BookingId` (latest wins).

### `StaffActivityAudit` (6 Columns A–F — Admin/Staff Governance Audit Trail, `v3.6.0+`)
`A: Timestamp` | `B: ActorEmail` | `C: Action` | `D: TargetId` | `E: BeforeJson` | `F: AfterJson`
- Auto-created lazily by `ensureStaffActivityAuditSheet_()`. Records before/after JSON snapshots for Academic Calendar changes, Message Template edits, Equipment Condition updates, Day-of Ops updates, Term Rollover/Archive executions, and TALT decisions. Sensitive keys (`pin`, `token`, `secret`, `password`, `webhook`, `auth`) are automatically redacted before write.

### `BookingOps` (20 Columns A–T — Day-of Checklist, Overnight Hold & Split Prep/Supervise Ack, `v3.6.0+` / `v3.6.1a+`)
`A: BookingId` | `B: EquipmentPreppedAt` | `C: EquipmentPreppedBy` | `D: ChemicalsPreppedAt` | `E: ChemicalsPreppedBy` | `F: CheckedInOutAt` | `G: CheckedInOutBy` | `H: LabCleanedAt` | `I: LabCleanedBy` | `J: ReturnedAt` | `K: ReturnedBy` | `L: IncidentNote` | `M: SessionGroup` | `N: OvernightHold` (`TRUE`|`FALSE`) | `O: UpdatedAt` | `P: PrepAssignee` | `Q: PrepAckBy` | `R: PrepAckAt` | `S: SuperviseAckBy` | `T: SuperviseAckAt`
- Auto-created lazily by `ensureBookingOpsSheet_()` and joined by `BookingId` in `apiGetInitialAppData()` (all 20 fields for Staff; `sessionGroup`/`overnightHold` only for owner `myBookings`; **omitted completely** from redacted non-owner student `activeBookings`) so `Backend!Queue` remains strictly 26 columns (`A–Z`).

### `BookingTemplates` (9 Columns A–I — Reusable Project Templates, `v3.6.0+`)
`A: TemplateId` | `B: ProjectKey` | `C: TemplateName` | `D: OwnerEmail` | `E: EquipmentJson` | `F: ChemicalsJson` | `G: Procedure` | `H: WasteJson` | `I: UpdatedAt`
- Auto-created lazily by `ensureBookingTemplatesSheet_()`. Stores reusable student/staff booking presets (equipment, chemicals, procedure, waste).

### `Config` (5 Columns — 2-Tier Cached 6h TTL)
`ConfigKey` | `ConfigValue` | `DataType` (`STRING`/`NUMBER`/`BOOLEAN`/`JSON`/`COMMA_LIST`) | `Description` | `LastUpdated`
- Keys: `APP_VERSION`, `MIN_ADVANCE_BOOKING_DAYS`, `ENABLE_ADVANCE_LEAD_TIME_LOCK`, `ALLOWED_DOMAINS`, `WHITELIST_EMAILS`, `MAX_PROJECTS_PER_ROOM`, `DAILY_DIGEST_ENABLED`, `SENDER_ALIAS_EMAIL`, `WEBAPP_EXEC_URL`, `SUPERADMIN_EMAIL`, `SUPPORT_CONTACT_EMAIL`, `LAB_ROOMS`, `LAB_CLASS_SUBJECTS`, `TALT_RADIO_ORDER`, `VIEW_APP_SAMPLE_EVERY` *(webhook URL `GCHAT_TALT_WEBHOOK_URL` is stored exclusively in `ScriptProperties` since `v3.4.0`)*.

### `Stats` (6 Columns — Telemetry)
`Timestamp` | `ActorEmail` | `Role` | `EventType` | `TargetView` | `Details` *(includes `CHEM_PREP_BATCH` events)*

### `TutorialStatus` (8 Columns — 1 Row/User, Version-Scoped + Cached 6h TTL)
`A: ActorEmail` | `B: Role` | `C: StudentCompleted` | `D: TeacherCompleted` | `E: StaffCompleted` | `F: LastAction` | `G: UpdatedAt` | `H: AppVersion`
- `getTutorialStatusMap_()` resets completion flags to `false` automatically when `AppVersion !== APP_VERSION` (`v3.7.1`) so all returning users restart major tutorial updates cleanly.

---

## 3. Master Template Doc Placeholders (`TEMPLATE_DOC_ID`)

- **Body Tokens:** `{{Tab Booking Title}}`, `{{Booking_ID}}`, `{{Project}}`, `{{Grade}}`, `{{Members}}`, `{{Teacher}}`, `{{Formatted_Date}}`, `{{Date}}`, `{{Period}}`, `{{Procedure}}`, `{{Waste_Disposal}}`, `{{Notes}}`, `{{Status}}`, `{{Lab_Room}}`, `{{Supervisor}}`, `{{TALT_Comments}}`, `{{Equipment_Table}}`, `{{Chemicals_Table}}`, `{{Clarification_Table}}`.
- **Table Placeholder Nomenclature (`#Row.Col` Standard):**
  - The leading **`#`** indicates a placeholder located inside a **Google Docs table cell** (as opposed to body paragraph tokens).
  - The **first digit before `.`** is the **row number** (`1..N`) and the **digit after `.`** is the **column number** (`1..M`), e.g. `{{#Name1.1}}` = Row 1, Col 1; `{{#Item3.2}}` = Row 3, Col 2.
- **Table Clone Tokens:**
  - **Equipment:** `{{#Mat1.1}}`..`{{#Mat1.5}}`
  - **Chemicals:** `{{#Chem1.1}}`..`{{#Chem1.6}}`
  - **Waste Disposal** (`Waste` | `Treatment/Neutralization` | `Disposal`): `{{#Waste1.1}}`, `{{#Treat1.2}}`, `{{#Dispose1.3}}` *(backward-compatible with legacy `{{waste1.1}}`, `{{treat2.1}}`, `{{dispose3.1}}`)*
  - **Risk Assessment** (`Hazards` | `Risk` | `Measure`): `{{#Risk1.1}}`..`{{#Risk6.1}}`, `{{#Measure1.2}}`..`{{#Measure6.2}}` (`"Students haven't identified the relevant risk"` / `"a safety measure"` fallback when blank)
  - **Clarification Log:** `{{#ClarifyQuestion1.1}}`, `{{#ClarifyAnswer1.2}}` *(backward-compatible with legacy `{{#Clarify1.1}}`, `{{#Clarify1.2}}`)*
- **Tab-Scoped `NamedRange`s:** `BOOKING_STATUS`, `BOOKING_LAB_ROOM`, `BOOKING_SUPERVISOR`, `BOOKING_TALT_COMMENTS`.

## v3.6.1a Additions (Non-Destructive)
- `Backend!Queue`: Unchanged at **26 columns (`A–Z`)**.
- `Backend!BookingOps`: Includes `PrepAssignee`, `PrepAckBy`, `PrepAckAt`, `SuperviseAckBy`, `SuperviseAckAt`.
- `Supervisors` directory: Optional `ChatUserId` column used for `<users/USER_ID>` mentions in Google Chat `cardsV2` cards (falls back cleanly to display name/email).
- `Backend!ChemicalPrepLog`: Includes `PreparedBy` and `PreparedAt` rendered on Chemical Prep UI cards and Print Sheets.

## v3.6.1b Additions (Non-Destructive)
- `Backend!Queue`: Strictly unchanged at **26 columns (`A–Z`)**.
- `Student!Lab Inventory` (Equipment rows ONLY, right-appended via `INVENTORY_CONDITION_COLS`): Added optional `MaintenanceStartDate` (`yyyy-MM-dd`) and `MaintenanceEndDate` (`yyyy-MM-dd`) for date-only multi-day maintenance windows.
- `Backend!BookingOps`: `PrepAssignee` is now also editable from Booking Logs (`#editBookingModal` -> `apiUpdateBookingFromLog()`) with `Backend!StaffActivityAudit` (`STAFF_EDIT`) logging.

## v3.6.2 Additions & Schema Sync (Non-Destructive)
- `Backend!Queue`: Strictly unchanged at **26 columns (`A–Z`)**.
- `Backend!Outbox`: Non-destructively extended to **12 columns (`A–L`)** by right-appending Col L (`PayloadJson`) via `ensureOutboxSheet_()`, with apostrophe-prefixed ISO timestamps.
- `Backend!BookingOps`: Canonical **20 columns (`A–T`)** documented above; `readBookingOpsMap_()` bounds reads to `Math.min(sheet.getLastColumn(), 20)` and formats Date cells.
- **Core Audit Tabs (10 Expected Tabs):** `runInternalSheetAuditCore_()` validates 4 Student tabs (`Projects`, `Schedule`, `Supervisors`, `Lab Inventory`) + 6 Backend tabs (`Config`, `Queue`, `Logs`, `Stats`, `TutorialStatus`, `Outbox`) and reports `"All 10 expected tabs present"`.
- **OAuth Scopes (`appsscript.json`):** Preserves `https://mail.google.com/` + `https://www.googleapis.com/auth/script.send_mail` for alias sending (`talt.muids@mahidol.ac.th`); legacy `gmail.send` stays removed.
