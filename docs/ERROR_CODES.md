# Error Codes & Client UI Handling Reference

All browser-callable `api*` functions return a universal `Result<T>` envelope:
- Success: `{ ok: true, success: true, data: ..., message: "..." }`
- Failure: `{ ok: false, success: false, code: "AUTH_DENIED" | "RATE_LIMITED" | "LOCK_TIMEOUT" | "CONFLICT_RELOAD" | "STALE_ROW_RELOAD" | "VALIDATION_ERROR" | "SCHEMA_HEADER_MISMATCH" | "PROJECTS_SHEET_MISSING" | "PROJECTS_HEADER_MISMATCH" | "CONFIG_MISSING_PROP" | "MAIL_QUOTA_EXCEEDED" | "OUTBOX_BOOKING_NOT_FOUND" | "INTERNAL_ERROR", message: "..." }`
  - `executeRpc_()` (`06_Router.js`) maps canonical error prefixes directly into JSON `.code` for structured client handling while passing the safe user-facing string in `.message` via `sanitizeClientError_()`.

---

## Error Taxonomy

| Code / Prefix | Origin | Cause | UI Presentation & Recovery |
| :--- | :--- | :--- | :--- |
| **`AUTH_DENIED`** *(JSON `.code` & `.message` prefix)* | `01_AuthService`, `02_DatabaseService`, `06_Router`, `07_BookingMutations`, `99_ProductionReset` | Empty active email, unauthorized domain, Teacher/HoD Observer calling write RPC, non-staff calling Staff RPC or menu/ops handler, wrong PIN, expired/wrong-user Admin session token, missing `ENABLE_DESTRUCTIVE_OPS`, or cross-project mutation. | Blocking `#appDialogModal` (`showAlertModal`); `doGet()` renders Access Denied screen. Zero writes executed. |
| **`RATE_LIMITED`** *(JSON `.code` & `.message` prefix)* | `02_DatabaseService` (`verifyAdminGatewayPin_`), `06_Router` (`executeRpc_`) | Caller exceeded 5 failed Admin/Stealth PIN attempts; locked out for 15 minutes per caller email via `CacheService`. | Blocking `#appDialogModal` (`showAlertModal`) instructing the user to wait 15 minutes before retrying. Structured audit entry logged without PIN value. |
| **`INTERNAL_ERROR`** *(JSON `.code` bucket)* | `06_Router` (`executeRpc_`) | Any non-`AUTH_DENIED` server exception caught by `executeRpc_` (masks raw unexpected GAS exceptions for non-staff callers). | `#appDialogModal`; read `.message` for structured prefixes (`LOCK_TIMEOUT`, `VALIDATION_ERROR`, etc.) below. |
| **`LOCK_TIMEOUT`** | `02_DatabaseService` (`withScriptLock_`) | Concurrent mutation held `ScriptLock` > `15,000 ms`. | `#appDialogModal` prompts user to retry cleanly without partial writes or `flush()`. |
| **`STALE_ROW_RELOAD`** | `02_DatabaseService` (`loadOwnedBookingRow_`), `07_BookingMutations`, `Script_StaffWorkflows.html` | Missing `bookingId` on mutation, target `bookingId` no longer exists in `Backend!Queue`, or `rowNum` shifted after a concurrent `deleteRow` so it no longer matches `bookingId`. | `#appDialogModal` notifies the user without mutating the shifted row; client clears stale selections, closes open review/edit modals, and calls `loadInitialData()`. |
| **`CONFLICT_RELOAD`** | `02_DatabaseService` (`assertBookingConcurrency_`), `07_BookingMutations` (`apiProcessTaltDecision`, `apiUpdateBookingFromLog`) | Optimistic concurrency mismatch: another reviewer or student modified the booking (`expectedStatus` or `expectedUpdatedAt` / revision token changed) since the modal opened. | `#appDialogModal` alerts the reviewer of the concurrent update, closes `#reviewBookingModal` / `#editBookingModal`, and refreshes state via `loadInitialData()`. |
| **`VALIDATION_ERROR`** | `06_Router`, `07_BookingMutations`, `03_InventoryService` | Invalid payload, input field/array cap exceeded, `>= 45,000`-char serialized JSON cell overflow, duplicate active `(project, date, period)` booking, non-school/past date, grade-period mismatch, non-`BLK-` row targeted by `apiManageLabClassBlock()`, CLEAPSS Grade `11+`/Teacher-only (`TT`) restriction, desired concentration `exceeds CLEAPSS limit`, missing Molar Mass / Stock Conc metadata, `already prepared and locked` duplicate prep batch submission, missing required Reject/Clarify feedback, or invalid row/room. | `#appDialogModal` (`warn`/`error`) or inline red validation message blocking `#submitBtn`; highlights invalid field on UI when applicable. |
| **`SCHEMA_HEADER_MISMATCH:<key>`** | `02_DatabaseService` (`mapHeaders_`) | Expected header renamed/missing in `Projects`, `Supervisors`, or `Lab Inventory`. | `#appDialogModal`; administrator restores column header in Workbook A and reloads. |
| **`PROJECTS_SHEET_MISSING`** *(JSON `.code` & `.message` prefix)* | `08_ProjectsDirectory` (`readProjectsTable_`) | Workbook A `Projects` sheet is missing when loading the F15 Projects Directory. | Inline `#prjDirErrorBox` + toast; administrator restores `Projects` sheet in Workbook A. |
| **`PROJECTS_HEADER_MISMATCH`** *(JSON `.code` & `.message` prefix)* | `08_ProjectsDirectory` (`readProjectsTable_`) | Required headers (`Project ID`, `Project Name`) missing or duplicated in `Projects`. | Inline `#prjDirErrorBox` + toast; administrator restores required header in Workbook A. |
| **`CONFIG_MISSING_PROP:<key>`** | `00_Config` (`getScriptProp_`, `openSpreadsheetCached_`) | Required `ScriptProperties` entry unset or empty Spreadsheet ID. | Fails closed cleanly; administrator populates property via `setupScriptProperties_()`. |
| **`MAIL_QUOTA_EXCEEDED`** | `05_NotificationService` (`checkMailAppQuota_`), `02_DatabaseService` (`executeOutboxJob_`) | `MailApp.getRemainingDailyQuota()` returned `< 1` before dispatching an email notification. | Outbox marks the job `FAILED` and retries automatically with backoff (`1/5/15/60` min) until daily quota resets; never silently drops emails. |
| **`OUTBOX_BOOKING_NOT_FOUND`** | `02_DatabaseService` (`executeOutboxJob_`), `06_Router` (`apiRetryBookingSync`) | Target `BookingId` referenced by an Outbox job or manual Retry Sync no longer exists in `Backend!Queue`. | Outbox marks job failed/dead on retry; staff Retry Sync displays `#appDialogModal` error. |
| **Thai Business Messages** (`ต้องจองล่วงหน้า...`, `สต็อกไม่เพียงพอ...`, `ไม่พบแท็บ...`, `โครงงานนี้ยังไม่มี...`) | `07_BookingMutations`, `03_InventoryService`, `04_DocService` | Lead-time lock breach, insufficient live slot stock, missing `Queue` sheet, or missing project Doc link. | Passed verbatim through `sanitizeClientError_()` into `#appDialogModal`. |
| **`REQUEST_TIMEOUT`** | Client `Script_State.html` (`callServer`) | Client waited > `35,000 ms` without response from `google.script.run`. | `#appDialogModal` error + `withButtonLock()` watchdog unlocks trigger button. |
| **`RPC_UNAVAILABLE`** | Client `Script_State.html` (`callServer`) | Called outside Apps Script container (`google.script.run` missing target method). | Fails safely in console / modal without throwing uncaught unhandled exceptions. |

---

## Client UX Presentation Matrix (`v3.3.0b`–`v3.4.0`)

- **Native OS `alert()` / `confirm()`:** **Zero allowed** anywhere in `App_Script/*.html`.
- **In-App Modal (`#appDialogModal` via `showAlertModal` / `showConfirmModal`):** Validation errors, server errors, Cancel Booking confirmation, Room Soft-Cap override (`needsConfirm`), and Stealth PIN errors.
- **Long-Dwell Toast (`#toastContainer` via `showToast(msg, type, durationMs)`):** Booking saved/edited/cancelled, clarification submitted, status approved/updated, draft cleared, cache flushed, internal health audit completed (`>= 7500ms`, default `9000ms`, pause-on-hover, tap-hold, close button `✕`).
- **Phase 4 (`v3.6.0`) Contract Note:** All new Phase 4 RPCs (`apiGetAcademicCalendar`, `apiPreviewAcademicCalendarChanges`, `apiApplyAcademicCalendarChanges`, `apiUpdateBookingDayOfOps`, `apiSaveBookingTemplate`, `apiUpdateEquipmentCondition`, `apiGetWeeklyReport`, `apiTermRolloverArchive`, `apiGetSystemHealth`, `apiGetNotifications`) reuse canonical `AUTH_DENIED`, `VALIDATION_ERROR`, `LOCK_BUSY`, and `OUTBOX_BOOKING_NOT_FOUND` codes — no breaking error-code changes introduced.

## v3.6.1a Additions
- `ASSIGNEE_MISMATCH`: Returned by `apiAcknowledgeTaltAssignment({ bookingId, ackRole })` when the signed-in `@mahidol.ac.th` staff member does not match the assigned Prep or Supervise person (fail-closed RBAC; idempotent if already acknowledged by the assignee).
