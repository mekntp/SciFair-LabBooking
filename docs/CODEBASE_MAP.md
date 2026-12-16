# Codebase Map — Files, Modules, RPCs & Tests (`v3.3.7a`)

All private Apps Script helper functions MUST end in a trailing underscore (`_`) and pass the public function allowlist test in [tests/core-security.test.js](../tests/core-security.test.js).

---

## 1. Server-Side Services (`App_Script/*.js`)

| File | Responsibility | Key Exports / Public Functions |
| :--- | :--- | :--- |
| [00_Config.js](../App_Script/00_Config.js) | Constants engine (`APP_VERSION`, `VOLUMETRIC_FLASK_SIZES`, `LAB_INVENTORY_NEW_COLS`, `CHEMICAL_PREP_LOG_HEADERS`), `getRiskTopics_()`, per-execution `openSpreadsheetCached_` / `getStudentSS_()` / `getBackendSS_()`, `ScriptProperties`, 2-tier cache, `Backend!ChemicalPrepLog` setup & menus | `ECOSYSTEM_CONFIG`, `getRiskTopics_`, `openSpreadsheetCached_`, `getStudentSS_`, `getBackendSS_`, `ensureChemicalPrepLogSheet_`, `getConfigMap_`, `getTutorialStatusMap_`, `setUserTutorialStatus_`, `recordUsageStat_`, `onOpen`, `menuInitializeConfigSheet`, `menuSetupLabInventoryColumns`, `menuConvertCleapssYearToMinGrade`, `menuFlushAndSync` |
| [01_AuthService.js](../App_Script/01_AuthService.js) | Fail-closed auth, domain checks, Teacher/HoD `isObserver` & Staff RBAC, titled supervisors (`Mr.Mek`), `resolveActorDisplayName_()`, `Projects` ownership | `getActiveUserEmailOrThrow_`, `isEmailAllowed_`, `resolveUserRoleAndSupervisors_`, `resolveActorDisplayName_`, `requireStaffAccess_`, `requireBookableAccess_`, `getMatchedProjects_` |
| [02_DatabaseService.js](../App_Script/02_DatabaseService.js) | Sheet ops, `withScriptLock_`, unified `mapHeaderColumns_()` (`mapHeaders_`/`mapOptionalHeaders_`), `getValidatedQueueSheet_()`, `setupLabInventoryColumns_()`, `convertCleapssYearToMinGrade_()`, `loadOwnedBookingRow_`, Schedule sync, `onBackendEdit`, migrations | `withScriptLock_`, `mapHeaderColumns_`, `mapHeaders_`, `mapOptionalHeaders_`, `getValidatedQueueSheet_`, `setupLabInventoryColumns_`, `parseCleapssYearToMinGrade_`, `convertCleapssYearToMinGrade_`, `extractScheduleDateMeta_`, `loadOwnedBookingRow_`, `countApprovedRoomBookings_`, `rebuildScheduleSlotRow_`, `finalizeBookingStatusChange_`, `onBackendEdit`, `hidePastWeekRows`, `menuPopulateSchedule`, `menuApplyValidations`, `menuRestructureSheets` |
| [03_InventoryService.js](../App_Script/03_InventoryService.js) | `Lab Inventory` parsing (`Unlimited`/numeric `0`, G–M CLEAPSS metadata & rich-text `hazcardUrl`), M <-> `% w/v` conversion, flask splitting (`[10,100,250,500,1000]` + `>1000mL`), TALT prep tally math, shared `[Prep]`/`[Clean up]` stock & `Ask the lab` admission | `isLabRequest_`, `extractRichTextUrl_`, `convertConcentration_`, `splitVolumetricFlasks_`, `calculateChemicalPrepBatch_`, `validateBookingChemicalRules_`, `parseInventoryStock_`, `getLabInventoryList_`, `getAvailableStockForSlot_`, `assertStockAvailable_`, `validateBookingEquipmentRules_` |
| [04_DocService.js](../App_Script/04_DocService.js) | Google Docs Tabs API cloning, single-pass `syncBookingDocTab_()`, `Approved`->`Pending`->`Bring own`->`Declined` plain-text sorted tables, `"None requested"`, 2-col Clarify table, `NamedRange` sync, Drive v3 silent sharing | `getItemDocSortRank_`, `formatBookingTabTitle_`, `formatBookingDisplayDate_`, `appendBookingTabToProjectDoc_`, `syncBookingDocTab_`, `updateBookingTabReviewFields_`, `updateBookingTabClarificationTable_`, `deleteDocTabsByUrls_` |
| [05_NotificationService.js](../App_Script/05_NotificationService.js) | `talt.muids@mahidol.ac.th` alias email dispatch, `MailApp` fallback, `[SciFairBooking]` HTML templates, Google Chat `cardsV2` webhook cards, 6:45 AM digest (excluding Lab Classes) | `authorizeGmailAliasOnce`, `testTaltChatWebhookOnce`, `sendDailyTaltDigest`, `dispatchBookingDecisionNotification_`, `dispatchBookingEditDiffEmail_`, `dispatchStudentClarificationEmail_`, `dispatchStudentSubmissionChat_`, `dispatchLabClassBlockedChat_` |
| [06_Router.js](../App_Script/06_Router.js) | HTTP entry, `executeRpc_`, initial payload (strips cabinet `stockConc` for non-staff; adds `chemicalPrepLogs`, `labClassSubjects`, `riskTopics`, `periodLunchLabels`), tutorial RPC, stock query, Admin Gateway JSON Export/Import & internal workbook audit | `doGet`, `include`, `executeRpc_`, `apiGetInitialAppData`, `apiGetAvailableStockForSlot`, `apiMarkTutorialStatus`, `apiAdminFlushCache`, `apiVerifyAdminGatewayPin`, `apiAdminSaveGChatWebhook`, `apiAdminTestGChatWebhook`, `apiRunInternalSheetAudit`, `apiAdminExportDataCategory`, `apiAdminPreviewImportData`, `apiAdminCommitImportData` |
| [07_BookingMutations.js](../App_Script/07_BookingMutations.js) | All write RPC mutations with RBAC + `ScriptLock` + batched Queue writes + CLEAPSS/equipment/TALT-conflict validation + `ChemicalPrepLog` batch locking + `apiManageLabClassBlock()` + `apiBulkManageBookingLogs()` (no Bulk Approve, PIN-gated `BLK-` delete) + `apiMassUpdateLabClassSubject()` + single-pass Doc/sheet/email sync | `apiSubmitStudentBooking`, `apiSubmitStudentClarification`, `apiStudentCancelBooking`, `apiStudentUpdateBooking`, `apiBlockLabClassSlots`, `apiManageLabClassBlock`, `apiMassUpdateLabClassSubject`, `apiBulkManageBookingLogs`, `apiProcessTaltDecision`, `apiUpdateBookingFromLog`, `apiSubmitChemicalPrepBatch`, `apiCleanupDummyTestData` |
| [99_ProductionReset.js](../App_Script/99_ProductionReset.js) | Editor-only production wipe (including `Backend!ChemicalPrepLog` data rows) and Dummy sandbox cleanup utilities | `prepareDummyTestEnvironment`, `resetProductionDatabase`, `cleanupDummyTestArtifacts_` |

---

## 2. Client Templates & Modular Script Partials (`App_Script/*.html`)

`Index.html` renders views in order, followed by `#appInitMeta` and 5 focused client JS modules (`Script_State` → `Script_CalendarViews` → `Script_BookingForm` → `Script_StaffWorkflows` → `Script_Tutorial`) + `Footer.html`:

| Module | Purpose |
| :--- | :--- |
| [Index.html](../App_Script/Index.html) & [Styles.html](../App_Script/Styles.html) | Root HTML shell and responsive CSS (`subgrid`, 2-row mobile header, HUD spotlight tutorial, filter pills, CLEAPSS conc controls, `"Does the lab have?"` pills, `#chemPrepTab` cards, long-dwell toasts, dialog modal). |
| [Header.html](../App_Script/Header.html) & [Footer.html](../App_Script/Footer.html) | Lab Oops OS header/footer branding, `#navChemPrepBtn`, `#btnOnboardingGuide`, `#studentSimBanner`, `#activeProjectPillWrap` dropdown, and Staff-isolated Stealth Gateway triggers. |
| View Partials | [WeeklyView.html](../App_Script/WeeklyView.html), [DailyView.html](../App_Script/DailyView.html), [BookingForm.html](../App_Script/BookingForm.html), [MyBookings.html](../App_Script/MyBookings.html), [ApprovalQueue.html](../App_Script/ApprovalQueue.html), [ChemicalPrep.html](../App_Script/ChemicalPrep.html), [RoomBlocker.html](../App_Script/RoomBlocker.html), [BookingLogs.html](../App_Script/BookingLogs.html), [StatsAndLogs.html](../App_Script/StatsAndLogs.html), [Modals.html](../App_Script/Modals.html). |
| [Script_State.html](../App_Script/Script_State.html) | Global `APP_DATA`, `callServer()`, `withButtonLock()`, `#appDialogModal`, long-dwell `showToast()`, `Esc` close handler, `applyRoleUIState()`, interactive Project Pill dropdown, `CLIENT_RISK_TOPIC_GUIDES` + `renderClientRiskAssessmentTable()`, `initForm()`. |
| [Script_CalendarViews.html](../App_Script/Script_CalendarViews.html) | `WeeklyView` (`Today` + `Your Team` highlights, green `This Week`), `DailyView` (green `Today`), `SlotDetailModal` (`openSlotDetailModal(booking, focusSection)` auto-expanding `#slotRecordedFormBox` & smooth-scrolling to Equipment/Chemicals/Feedback), `MyBookings`. |
| [Script_BookingForm.html](../App_Script/Script_BookingForm.html) | Dynamic project/date/period (`P4 (G11 Lunch)`/`P5 (G12 Lunch)`/`P6 (G10 Lunch)`), live stock checks, `Ask the lab` (unlisted item modal warning) / `Distilled water`=`Bring own`, CLEAPSS limits, Risk table collection, **Book Again** (`sourceBookingId`), **Auto-Save Draft**, submit/edit RPCs. |
| [Script_StaffWorkflows.html](../App_Script/Script_StaffWorkflows.html) | `ApprovalQueue` + `#reviewBookingModal` (`"Does the lab have?"` pills, `sourceBookingId` context, TALT `BLK-` conflict block), **`ChemicalPrep`**, `RoomBlocker` (17 Subjects + mass-edit, no default room), compact 2–3 line **`BookingLogs`** (`formatLogItemsCompactCell`, `Expand ↗`, PIN-free `Details`, bulk toolbar without Bulk Approve, PIN-gated edits/`BLK-` deletes), `Stats`. |
| [Script_Tutorial.html](../App_Script/Script_Tutorial.html) | Pattern A HUD spotlight onboarding tour (`student` 7-step / `teacher` 6-step / `staff` 9-step tracks), ephemeral `?` section help (`equipment`, `chemical`, `risk`), `scifair_tut_v2:` + version-scoped `Backend!TutorialStatus` reset, Stealth Reset. |

---

## 3. Server RPC Allowlist & Gatekeepers

| RPC Function | Module | Gatekeeper | Lock? |
| :--- | :--- | :--- | :--- |
| `apiGetInitialAppData` | `06_Router.js` | `getActiveUserEmailOrThrow_` (`Teacher`/`HoD` → Observer payload; non-staff strips `stockConc`) | No |
| `apiGetAvailableStockForSlot` | `06_Router.js` | `getActiveUserEmailOrThrow_` | No |
| `apiMarkTutorialStatus` | `06_Router.js` | Authenticated user + track RBAC (`staff` → Staff; `teacher` → Staff/Observer) | `withScriptLock_` |
| `apiAdminFlushCache`, `apiVerifyAdminGatewayPin`, `apiAdminSaveGChatWebhook`, `apiAdminTestGChatWebhook`, `apiRunInternalSheetAudit`, `apiAdminExportDataCategory`, `apiAdminPreviewImportData`, `apiAdminCommitImportData` | `06_Router.js` | `requireStaffAccess_` (+ `verifyAdminGatewayPin_` on import commit) | No |
| `apiSubmitStudentBooking`, `apiSubmitStudentClarification`, `apiStudentCancelBooking`, `apiStudentUpdateBooking` | `07_BookingMutations.js` | `requireBookableAccess_` + `Projects` ownership (or Staff) + `validateBookingChemicalRules_` | `withScriptLock_` |
| `apiBlockLabClassSlots`, `apiManageLabClassBlock`, `apiMassUpdateLabClassSubject`, `apiBulkManageBookingLogs`, `apiProcessTaltDecision`, `apiUpdateBookingFromLog`, `apiSubmitChemicalPrepBatch`, `apiCleanupDummyTestData` | `07_BookingMutations.js` | `requireStaffAccess_` (+ `verifyAdminGatewayPin_` on `apiUpdateBookingFromLog` & `DELETE_FROM_LOGS`) | `withScriptLock_` |

---

## 4. Test Suite Architecture (`tests/`)

| File | Coverage |
| :--- | :--- |
| [tests/helpers/gas-sandbox.js](../tests/helpers/gas-sandbox.js) | Shared Node VM server loader, `Index.html`-ordered client script loader, `makeSheet` / `makeWorkbook`, reusable client DOM harness. |
| [tests/gas-unit.test.js](../tests/gas-unit.test.js) | Master test runner invoking all offline unit/integration suites + `TC-OAUTH-009` manifest check. |
| [tests/core-security.test.js](../tests/core-security.test.js) | Security, fail-closed auth, lock contention, formula sanitization, public allowlist (`test/run_tests.js` forwards here). |
| [tests/booking-workflow.test.js](../tests/booking-workflow.test.js), `v310`, `v311`, `v312`, `v320`, `workflows-e2e.test.js` | Release & E2E simulation coverage (`v3.1.0a`–`v3.3.0a`). |
| [tests/v330-features.test.js](../tests/v330-features.test.js) | `TC-V330B-01..06`: Observer RBAC, Project Pill switcher, zero native `alert()`/`confirm()`, long-dwell toasts, Book Again, Auto-Save Draft, Today/Your Team highlights, Room Util stats, Internal Sheet Audit. |
| [tests/v331-features.test.js](../tests/v331-features.test.js) | `TC-V331A-01..06`, `TC-V332A-01`, `TC-V333A-01`, `TC-V334A-01`: CLEAPSS schema setup, unit conversions, solid/liquid prep & multi-flask splits, grade/conc gates, Doc sort & privacy isolation, `ChemicalPrepLog` batch locking, CLEAPSS Year converter + Hazcard extraction, per-execution SS cache & single-pass Doc sync, Booked Lab Class Slot manager, client form/apparatus/review/prep UI. |
| [tests/v335-features.test.js](../tests/v335-features.test.js) | `TC-V335A-01..07` & `TC-V335B-01`: `v3.3.5b` config/subjects/Hazards risk topics, Bulk Logs actions (no Bulk Approve, PIN-gated `BLK-` delete, 0 notifications), TALT `BLK-` conflict hard-block, unlisted items & `Distilled water`=`BRING OWN` + Ms. Fern note + 3-line Space text, `EXPIRED` auto-transition, Stealth JSON Export/Import + Subject mass-edit, compact Booking Logs with `Expand ↗` auto-scroll, version-scoped tutorial reset & `v3.3+` steps. |
| [tests/e2e-ui.spec.js](../tests/e2e-ui.spec.js) | Playwright live browser smoke (`TC-ONLINE-01..11`) & opt-in sandbox booking tests (`TC-BOOK-E2E-01..03`). |
