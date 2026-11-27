# Schema Contract — Google Sheets & Master Doc Template

Canonical database schema across Workbook A (**Student View**) and Workbook B (**TALT Backend**). Columns mapped via `mapHeaders_()` tolerate capitalization/suffix changes; fixed-index columns MUST stay in exact position.

---

## 1. Workbook A: Student View (`STUDENT_SHEET_ID`)

### `Schedule` (9 Columns — Index-Mapped)
`A: Date (yyyy-MM-dd)` | `B: DayType` | `C: BellSchedule` | `D: Periods` | `E: Project / Lab Class Title` | `F: Status` | `G: Supervisor` | `H: Lab Room` | `I: Remark`
- Generated 4 rows/day (`P4`, `P5`, `P6`, `P8` or `P8 (30min)` on Wed) from `Temp`.
- Data validation applies ONLY to `F2:F` (`OPEN`, `PARTIAL / PENDING`, `BOOKED`, `UNAVAILABLE (Lab Class)`); cols `G:H` stay unvalidated; zero Tab URLs stored here.

### `Projects` (9 Columns — Header-Mapped)
`Project ID` | `Project Name` | `Members (Nickname)` | `Section` | `Science Teacher` | `Approval` | `Subject` | `Email Addresses` | `Google Doc URL`
- Server-authoritative source of grade (`G10`/`G11`/`G12`), lunch period (`P6`/`P4`/`P5`), member access list, and target Doc ID.

### `Supervisors` (4 Columns — Header-Mapped)
`Supervisor Name` | `Role` (`TA` | `LabTech` | `Teacher` | `Admin` | `HoD`) | `Email Address` | `Title` *(optional, e.g. `Mr.` / `Ms.` concatenated without space)*

### `Lab Inventory` (6 Columns — Header-Mapped)
`Category` (`Equipment` | `Chemical`) | `Item / Chemical Name` | `Type` (`Tool` | `Solid` | `Liquid`) | `Total Stock` | `Unit` | `Notes`
- Empty cell, `Unlimited`, `N/A`, `-`, or `∞` parses as `isUnlimited: true`; numeric `0` blocks borrowing.

### `Temp` (3 Columns — Index-Mapped)
`A: Date` | `B: DayType` | `C: BellSchedule` (`Regular` | `Wed` | etc.)

---

## 2. Workbook B: TALT Backend (`BACKEND_SHEET_ID`)

### `Queue` (21 Columns A–U — Canonical Contract)

| Col | Header | Format / Notes |
| :---: | :--- | :--- |
| **A** | `Booking ID` | Google Doc `tabId` (e.g. `t.abc...`) or `BLK-...` for Lab Classes |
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
| **L** | `Approval Status` | `PENDING`, `APPROVED`, `NEEDS CLARIFICATION`, `REJECTED`, `UNAVAILABLE (Lab Class)` |
| **M** | `Equipment JSON` | JSON array `{ fromLab, name, qty, approval, remark }` |
| **N** | `Chemicals JSON` | JSON array `{ fromLab, name, state, concentration, qty, unit, approval, remark }` |
| **O** | `Booking Tab URL` | Deep-linked Doc URL `?tab=<tabId>` |
| **P** | `Feedback` | TALT comments / rejection reason / clarification summary |
| **Q** | `Booking Tab` | Canonical tab title `DDD P$, MMM-dd` |
| **R** | `Procedure` | Sanitized procedure text |
| **S** | `Waste Disposal` | Sanitized waste disposal plan |
| **T** | `Student Notes` | Sanitized notes |
| **U** | `Clarification Log JSON` | Array of `{ round, askedAt, askedBy, items[], generalQuestion, answeredAt, answeredBy, answers[], generalAnswer }` |

### `Logs` (12 Columns A–L — Append-Only)
`A: Log Timestamp` | `B: Reviewer Email` | `C: Booking ID` | `D: Date` | `E: Period` | `F: Project Name` | `G: Action / Decision` | `H: Assigned Room` | `I: Assigned Supervisor` | `J: TALT Feedback` | `K: Booking Tab URL` | `L: Booking Tab`

### `Config` (5 Columns — 2-Tier Cached 6h TTL)
`ConfigKey` | `ConfigValue` | `DataType` (`STRING`/`NUMBER`/`BOOLEAN`/`COMMA_LIST`) | `Description` | `LastUpdated`
- Keys: `APP_VERSION`, `MIN_ADVANCE_BOOKING_DAYS`, `ENABLE_ADVANCE_LEAD_TIME_LOCK`, `ALLOWED_DOMAINS`, `WHITELIST_EMAILS`, `MAX_PROJECTS_PER_ROOM`, `DAILY_DIGEST_ENABLED`, `SENDER_ALIAS_EMAIL`, `WEBAPP_EXEC_URL`, `SUPERADMIN_EMAIL`, `SUPPORT_CONTACT_EMAIL` *(optional `GCHAT_TALT_WEBHOOK_URL` fallback if not set in `ScriptProperties`, per `00_Config.js`)*.

### `Stats` (6 Columns — Telemetry)
`Timestamp` | `ActorEmail` | `Role` | `EventType` | `TargetView` | `Details`

### `TutorialStatus` (8 Columns — 1 Row/User, Cached 6h TTL)
`A: ActorEmail` | `B: Role` | `C: StudentCompleted` | `D: TeacherCompleted` | `E: StaffCompleted` | `F: LastAction` | `G: UpdatedAt` | `H: AppVersion`

---

## 3. Master Template Doc Placeholders (`TEMPLATE_DOC_ID`)

- **Body Tokens:** `{{Tab Booking Title}}`, `{{Booking_ID}}`, `{{Project}}`, `{{Grade}}`, `{{Members}}`, `{{Teacher}}`, `{{Formatted_Date}}`, `{{Date}}`, `{{Period}}`, `{{Procedure}}`, `{{Waste_Disposal}}`, `{{Notes}}`, `{{Status}}`, `{{Lab_Room}}`, `{{Supervisor}}`, `{{TALT_Comments}}`, `{{Equipment_Table}}`, `{{Chemicals_Table}}`, `{{Clarification_Table}}`.
- **Table Clone Tokens:** Equipment `{{#Mat1.1..1.5}}`, Chemicals `{{#Chem1.1..1.6}}`, Clarification `{{#Clarify1.1..1.2}}`.
- **Tab-Scoped `NamedRange`s:** `BOOKING_STATUS`, `BOOKING_LAB_ROOM`, `BOOKING_SUPERVISOR`, `BOOKING_TALT_COMMENTS`.
