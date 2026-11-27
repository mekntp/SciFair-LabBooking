# Codebase Map — Files, Modules, RPCs & Tests (`v3.3.0c`)

All private Apps Script helper functions MUST end in a trailing underscore (`_`) and pass the public function allowlist test in [tests/core-security.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/core-security.test.js).

---

## 1. Server-Side Services (`App_Script/*.js`)

| File | Responsibility | Key Exports / Public Functions |
| :--- | :--- | :--- |
| [00_Config.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/00_Config.js) | Constants engine (`APP_VERSION`), `ScriptProperties` secrets loader, 2-tier Config & Tutorial RAM cache, sheet menus | `ECOSYSTEM_CONFIG`, `getConfigMap_`, `getTutorialStatusMap_`, `setUserTutorialStatus_`, `recordUsageStat_`, `onOpen`, `menuInitializeConfigSheet`, `menuFlushAndSync` |
| [01_AuthService.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/01_AuthService.js) | Fail-closed auth, domain checks, Teacher/HoD `isObserver` & Staff RBAC, titled supervisors (`Mr.Mek`), `Projects` ownership | `getActiveUserEmailOrThrow_`, `isEmailAllowed_`, `resolveUserRoleAndSupervisors_`, `requireStaffAccess_`, `requireBookableAccess_`, `getMatchedProjects_` |
| [02_DatabaseService.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/02_DatabaseService.js) | Sheet ops, `withScriptLock_`, `formatCellDateIso_`, `loadOwnedBookingRow_`, Schedule sync, `onBackendEdit`, migrations | `withScriptLock_`, `extractScheduleDateMeta_`, `loadOwnedBookingRow_`, `countApprovedRoomBookings_`, `rebuildScheduleSlotRow_`, `finalizeBookingStatusChange_`, `onBackendEdit`, `hidePastWeekRows`, `menuPopulateSchedule`, `menuApplyValidations`, `menuRestructureSheets` |
| [03_InventoryService.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/03_InventoryService.js) | `Lab Inventory` parsing (`Unlimited`/numeric `0`), shared `[Prep]`/`[Clean up]` stock deduction, P8 Autoclave rule | `parseInventoryStock_`, `getLabInventoryList_`, `getAvailableStockForSlot_`, `assertStockAvailable_`, `validateBookingEquipmentRules_` |
| [04_DocService.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/04_DocService.js) | Google Docs Tabs API cloning, plain-text sorted tables, `"None requested"`, 2-col Clarify table, `NamedRange` sync, Drive v3 silent sharing | `formatBookingTabTitle_`, `formatBookingDisplayDate_`, `appendBookingTabToProjectDoc_`, `updateBookingTabReviewFields_`, `updateBookingTabItems_`, `updateBookingTabClarificationTable_`, `deleteDocTabsByUrls_` |
| [05_NotificationService.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/05_NotificationService.js) | `talt.muids@mahidol.ac.th` alias email dispatch, `MailApp` fallback, `[SciFairBooking]` HTML templates, Google Chat webhook cards, 7 AM digest | `authorizeGmailAliasOnce`, `testTaltChatWebhookOnce`, `sendDailyTaltDigest`, `dispatchBookingDecisionNotification_`, `dispatchBookingEditDiffEmail_`, `dispatchStudentClarificationEmail_`, `dispatchStudentSubmissionChat_`, `dispatchLabClassBlockedChat_` |
| [06_Router.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/06_Router.js) | HTTP entry, `executeRpc_` wrapper, initial payload, tutorial RPC, stock query, Admin Gateway & internal workbook audit | `doGet`, `include`, `executeRpc_`, `apiGetInitialAppData`, `apiGetAvailableStockForSlot`, `apiMarkTutorialStatus`, `apiAdminFlushCache`, `apiVerifyAdminGatewayPin`, `apiAdminSaveGChatWebhook`, `apiAdminTestGChatWebhook`, `apiRunInternalSheetAudit` |
| [07_BookingMutations.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/07_BookingMutations.js) | All write RPC mutations with RBAC + `ScriptLock` + sheet/Doc/email sync | `apiSubmitStudentBooking`, `apiSubmitStudentClarification`, `apiStudentCancelBooking`, `apiStudentUpdateBooking`, `apiBlockLabClassSlots`, `apiProcessTaltDecision`, `apiUpdateBookingFromLog`, `apiCleanupDummyTestData` |
| [99_ProductionReset.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/99_ProductionReset.js) | Editor-only production wipe and Dummy sandbox cleanup utilities | `prepareDummyTestEnvironment`, `resetProductionDatabase`, `cleanupDummyTestArtifacts_` |

---

## 2. Client Templates & Modular Script Partials (`App_Script/*.html`)

`Index.html` renders views in order, followed by `#appInitMeta` and 5 focused client JS modules (`Script_State` → `Script_CalendarViews` → `Script_BookingForm` → `Script_StaffWorkflows` → `Script_Tutorial`) + `Footer.html`:

| Module | Purpose |
| :--- | :--- |
| [Index.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/Index.html) & [Styles.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/Styles.html) | Root HTML shell and responsive CSS (`subgrid`, 2-row mobile header, HUD spotlight tutorial, filter pills, long-dwell toasts, dialog modal). |
| [Header.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/Header.html) & [Footer.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/Footer.html) | Lab Oops OS header/footer branding, `#btnOnboardingGuide`, `#studentSimBanner`, `#activeProjectPillWrap` dropdown, and Staff-isolated Stealth Gateway triggers. |
| View Partials | [WeeklyView.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/WeeklyView.html), [DailyView.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/DailyView.html), [BookingForm.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/BookingForm.html), [MyBookings.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/MyBookings.html), [ApprovalQueue.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/ApprovalQueue.html), [RoomBlocker.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/RoomBlocker.html), [BookingLogs.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/BookingLogs.html), [StatsAndLogs.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/StatsAndLogs.html), [Modals.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/Modals.html). |
| [Script_State.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/Script_State.html) | Global `APP_DATA`, `callServer()`, `withButtonLock()`, `#appDialogModal`, long-dwell `showToast()`, `Esc` close handler, `applyRoleUIState()`, interactive Project Pill dropdown, `initForm()`. |
| [Script_CalendarViews.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/Script_CalendarViews.html) | `WeeklyView` (`Today` + `Your Team` highlights), `DailyView` (Student & Observer/Staff 3-Room Matrix), `SlotDetailModal` (Clarify/Edit/Cancel/Book Again), `MyBookings` (count pills + Book Again). |
| [Script_BookingForm.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/Script_BookingForm.html) | Dynamic project/date/period dropdowns, live stock checks, Equip/Chem rows, Autoclave rules, Wed P8 modal, **Book Again** (`duplicateBookingToForm`), **Auto-Save Draft** (`localStorage`), submit/edit RPCs. |
| [Script_StaffWorkflows.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/Script_StaffWorkflows.html) | `ApprovalQueue` (Staff Review vs Observer `View Details`), `#reviewBookingModal`, `RoomBlocker` grid, `BookingLogs` (status count pills + Observer `View Details` + inline edit), `Stats` (KPIs + Room Utilization + Top 5 Gear). |
| [Script_Tutorial.html](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/Script_Tutorial.html) | Pattern A HUD spotlight onboarding tour (`student` / `teacher` / `staff` tracks), auto-start suppression, `Backend!TutorialStatus` sync, Stealth Reset. |

---

## 3. Server RPC Allowlist & Gatekeepers

| RPC Function | Module | Gatekeeper | Lock? |
| :--- | :--- | :--- | :--- |
| `apiGetInitialAppData` | `06_Router.js` | `getActiveUserEmailOrThrow_` (`Teacher`/`HoD` → Observer payload) | No |
| `apiGetAvailableStockForSlot` | `06_Router.js` | `getActiveUserEmailOrThrow_` | No |
| `apiMarkTutorialStatus` | `06_Router.js` | Authenticated user + track RBAC (`staff` → Staff; `teacher` → Staff/Observer) | `withScriptLock_` |
| `apiAdminFlushCache`, `apiVerifyAdminGatewayPin`, `apiAdminSaveGChatWebhook`, `apiAdminTestGChatWebhook`, `apiRunInternalSheetAudit` | `06_Router.js` | `requireStaffAccess_` | No |
| `apiSubmitStudentBooking`, `apiSubmitStudentClarification`, `apiStudentCancelBooking`, `apiStudentUpdateBooking` | `07_BookingMutations.js` | `requireBookableAccess_` + `Projects` ownership (or Staff) | `withScriptLock_` |
| `apiBlockLabClassSlots`, `apiProcessTaltDecision`, `apiUpdateBookingFromLog`, `apiCleanupDummyTestData` | `07_BookingMutations.js` | `requireStaffAccess_` | `withScriptLock_` |

---

## 4. Test Suite Architecture (`tests/`)

| File | Coverage |
| :--- | :--- |
| [tests/helpers/gas-sandbox.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/helpers/gas-sandbox.js) | Shared Node VM server loader, `Index.html`-ordered client script loader, `makeSheet` / `makeWorkbook`, reusable client DOM harness. |
| [tests/gas-unit.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/gas-unit.test.js) | Master test runner invoking all offline unit/integration suites + `TC-OAUTH-009` manifest check. |
| [tests/core-security.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/core-security.test.js) | Security, fail-closed auth, lock contention, formula sanitization, public allowlist (`test/run_tests.js` forwards here). |
| [tests/booking-workflow.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/booking-workflow.test.js), `v310`, `v311`, `v312`, `v320`, `workflows-e2e.test.js` | Release & E2E simulation coverage (`v3.1.0a`–`v3.3.0a`). |
| [tests/v330-features.test.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/v330-features.test.js) | `TC-V330B-01..06`: Observer RBAC, Project Pill switcher, zero native `alert()`/`confirm()`, long-dwell toasts, Book Again, Auto-Save Draft, Today/Your Team highlights, Room Util stats, Internal Sheet Audit. |
| [tests/e2e-ui.spec.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/e2e-ui.spec.js) | Playwright live browser smoke (`TC-ONLINE-01..10`) & opt-in sandbox booking tests (`TC-BOOK-E2E-01..03`). |
