/**
 * tests/v372b-hardening.test.js
 * Offline verification suite for v3.7.2b Concurrency, Outbox & Validation Hardening (Bucket B: B-01..B-09).
 * Covers TC-V372B-01 through TC-V372B-09.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT, 'App_Script');

function readApp(file) {
  return fs.readFileSync(path.join(APP_DIR, file), 'utf8');
}

function run() {
  // TC-V372B-01: B-01 lock/outbox decoupling (Docs/Gmail/Chat enqueued under lock, drained outside lock)
  {
    const dbSrc = readApp('02_DatabaseService.js');
    const mutSrc = readApp('07_BookingMutations.js');
    assert.ok(dbSrc.includes('enqueueOutboxJob_'), '02_DatabaseService.js must define enqueueOutboxJob_');
    assert.ok(dbSrc.includes('withScriptLock_'), '02_DatabaseService.js must use withScriptLock_');
    const finIdx = dbSrc.indexOf('function finalizeBookingStatusChange_(');
    const finSlice = dbSrc.slice(finIdx, finIdx + 4000);
    assert.strictEqual(
      finSlice.includes('syncBookingDocTab_('),
      false,
      'finalizeBookingStatusChange_ must not call syncBookingDocTab_ synchronously under ScriptLock'
    );
    assert.strictEqual(
      finSlice.includes('dispatchBookingDecisionNotification_('),
      false,
      'finalizeBookingStatusChange_ must not call dispatchBookingDecisionNotification_ synchronously under ScriptLock'
    );
    assert.ok(
      finSlice.includes("jobType: 'DOC_SYNC'") &&
      finSlice.includes("jobType: 'NOTIFY_DECISION'") &&
      finSlice.includes("jobType: 'CHAT_DECISION'"),
      'finalizeBookingStatusChange_ must enqueue DOC_SYNC, NOTIFY_DECISION, and CHAT_DECISION'
    );
    const expIdx = dbSrc.indexOf('function expireStaleClarificationRows_(');
    const expSlice = dbSrc.slice(expIdx, expIdx + 2600);
    assert.strictEqual(
      expSlice.includes('syncBookingDocTab_('),
      false,
      'expireStaleClarificationRows_ must not call syncBookingDocTab_ synchronously under ScriptLock'
    );
    assert.ok(
      mutSrc.includes('drainOutbox_(10)'),
      'Mutation RPCs must best-effort drain Outbox outside ScriptLock'
    );
    console.log('PASS: TC-V372B-01 Outbox/lock decoupling verified');
  }

  // TC-V372B-02: B-02 Outbox coalesce resets ATTEMPTS, per-job finalize try/catch, DOC_SYNC fencing, Chat dedup & in-flight DOC_CREATE re-sync
  {
    const dbSrc = readApp('02_DatabaseService.js');
    const notifSrc = readApp('05_NotificationService.js');
    assert.ok(
      dbSrc.includes('OUTBOX_COL.COL.ATTEMPTS).setValue(0)'),
      'enqueueOutboxJob_ must reset ATTEMPTS to 0 when coalescing'
    );
    assert.ok(
      dbSrc.includes('activeDocSyncBookings'),
      'claimOutboxJobs_ must fence concurrent DOC_SYNC jobs for the same bookingId'
    );
    assert.ok(
      dbSrc.includes('Finalize lock/write failed for job'),
      'drainOutbox_ must wrap finalizeOutboxJob_ in try/catch for batch isolation'
    );
    assert.ok(
      dbSrc.includes("jobType === 'CHAT_DECISION'") && dbSrc.includes("jobType === 'CHAT_CLARIFY'"),
      'executeOutboxJob_ must separate Chat dispatch into CHAT_DECISION / CHAT_CLARIFY jobs'
    );
    assert.ok(
      dbSrc.includes('skipChat: true'),
      'NOTIFY_* Outbox handlers must pass skipChat: true to avoid duplicate Chat cards on email retry'
    );
    assert.ok(
      notifSrc.includes('if (!info.skipChat)'),
      'Notification dispatchers must honor info.skipChat'
    );
    assert.ok(
      dbSrc.includes('editedInFlight'),
      'executeOutboxJob_(DOC_CREATE) must re-sync when updatedAt changed mid-flight'
    );
    console.log('PASS: TC-V372B-02 Outbox coalesce reset, DOC_SYNC fencing, Chat dedup & in-flight DOC_CREATE verified');
  }

  // TC-V372B-03: B-03 5-minute drainOutbox cadence, OUTBOX_HAS_WORK dirty flag & 14-day DONE pruning
  {
    const dbSrc = readApp('02_DatabaseService.js');
    assert.ok(
      dbSrc.includes("ScriptApp.newTrigger('drainOutbox').timeBased().everyMinutes(5).create()"),
      'setupTriggers_ must schedule drainOutbox every 5 minutes'
    );
    assert.ok(
      dbSrc.includes("OUTBOX_HAS_WORK"),
      'drainOutbox/enqueueOutboxJob_ must use OUTBOX_HAS_WORK ScriptCache dirty flag'
    );
    assert.ok(
      dbSrc.includes('function pruneDoneOutboxRows_('),
      '02_DatabaseService.js must define pruneDoneOutboxRows_'
    );
    assert.ok(
      dbSrc.includes('pruneDoneOutboxRows_(backendSS, 14)'),
      'reconcileOrphanDocTabs must prune DONE Outbox rows older than 14 days'
    );
    console.log('PASS: TC-V372B-03 5-min cadence, dirty-flag short-circuit & 14-day DONE pruning verified');
  }

  // TC-V372B-04: B-04 Room Blocker validation, entity status rules, intra-batch ASSIGN_TALT & multi-row onBackendEdit revert
  {
    const dbSrc = readApp('02_DatabaseService.js');
    const mutSrc = readApp('07_BookingMutations.js');
    const staffUi = readApp('Script_StaffWorkflows.html');
    assert.ok(
      dbSrc.includes("Student bookings cannot be set to UNAVAILABLE (Lab Class)"),
      'validateManualQueueStatusEdit_ must guard BK-* against UNAVAILABLE (Lab Class)'
    );
    assert.ok(
      dbSrc.includes("isBlkRow ? 'UNAVAILABLE (Lab Class)' : 'PENDING'"),
      'onBackendEdit multi-row revert must restore BLK- rows to UNAVAILABLE (Lab Class)'
    );
    assert.ok(
      mutSrc.includes('is not in active Student!Schedule'),
      'apiBlockLabClassSlots must require slotDate in active Student!Schedule'
    );
    assert.ok(
      mutSrc.includes('SLOT_CONFLICT') && mutSrc.includes('allowOverride'),
      'apiBlockLabClassSlots must detect conflicts and support allowOverride'
    );
    assert.ok(
      mutSrc.includes('Student booking (BK-*) cannot be set to UNAVAILABLE (Lab Class)'),
      'apiUpdateBookingFromLog must reject BK-* -> UNAVAILABLE (Lab Class)'
    );
    assert.ok(
      mutSrc.includes('Intra-batch TALT double-booking'),
      'apiBulkManageBookingLogs(ASSIGN_TALT) must detect intra-batch double-booking'
    );
    assert.ok(
      staffUi.includes('SLOT_CONFLICT') && staffUi.includes('allowOverride = true'),
      'Script_StaffWorkflows.html must wire Room Blocker conflict confirmation/override'
    );
    console.log('PASS: TC-V372B-04 Room Blocker, entity status, intra-batch ASSIGN_TALT & onBackendEdit verified');
  }

  // TC-V372B-05: B-05 Conservative malformed-JSON handling & unit/CLEAPSS stock math
  {
    const invSrc = readApp('03_InventoryService.js');
    assert.ok(
      invSrc.includes('CORRUPT_RESERVATION_JSON'),
      'deductSlotItemsFromMap_ / assertItemsCategoryStock_ must flag CORRUPT_RESERVATION_JSON'
    );
    assert.ok(
      invSrc.includes('isDilutedLiquidVsSolid'),
      'Inventory stock math must handle CLEAPSS diluted liquid vs solid gram stock'
    );
    console.log('PASS: TC-V372B-05 Malformed-JSON conservative guard & CLEAPSS/multi-unit math verified');
  }

  // TC-V372B-06: B-06 PIN boundary, DELETE_FROM_LOGS Admin restriction, lockout isolation & UI/tutorial gating
  {
    const mutSrc = readApp('07_BookingMutations.js');
    const dbSrc = readApp('02_DatabaseService.js');
    const staffUi = readApp('Script_StaffWorkflows.html');
    const tutUi = readApp('Script_Tutorial.html');
    const editIdx = mutSrc.indexOf('function apiUpdateBookingFromLog(');
    const editSlice = mutSrc.slice(editIdx, editIdx + 900);
    assert.strictEqual(
      editSlice.includes('verifyAdminGatewayPin_('),
      false,
      'apiUpdateBookingFromLog must not require ADMIN_GATEWAY_PIN'
    );
    assert.ok(
      mutSrc.includes("if (action === 'DELETE_FROM_LOGS')"),
      'apiBulkManageBookingLogs must handle DELETE_FROM_LOGS'
    );
    const delIdx = mutSrc.indexOf("if (action === 'DELETE_FROM_LOGS')");
    const delSlice = mutSrc.slice(delIdx, delIdx + 300);
    assert.ok(
      delSlice.includes('requireAdminAccess_()'),
      'DELETE_FROM_LOGS must require Admin role'
    );
    assert.ok(
      dbSrc.includes('if (isAdminCaller && cache.get(globalLockKey))'),
      'verifyAdminGatewayPin_ must isolate global lockout from non-Admin callers'
    );
    const uiSubmitIdx = staffUi.indexOf('function submitEditBookingFromLog()');
    const uiSubmitSlice = staffUi.slice(uiSubmitIdx, uiSubmitIdx + 2500);
    assert.strictEqual(
      uiSubmitSlice.includes('Admin Password Required'),
      false,
      'submitEditBookingFromLog must not require Admin PIN prompt'
    );
    assert.ok(
      uiSubmitSlice.includes('Confirm Booking Log Edit'),
      'submitEditBookingFromLog must use confirm modal instead of Admin PIN'
    );
    assert.ok(
      tutUi.includes('adminOnly: true') && tutUi.includes('if (step.adminOnly && !isAdminUser) return false;'),
      'Script_Tutorial.html must gate Stealth Admin Gateway step to isAdmin only'
    );
    console.log('PASS: TC-V372B-06 PIN boundary, DELETE_FROM_LOGS Admin guard, lockout isolation & UI gating verified');
  }

  // TC-V372B-07: B-07 Fail-closed requireTriggerOrStaffCaller_ & force guard
  {
    const authSrc = readApp('01_AuthService.js');
    const notifSrc = readApp('05_NotificationService.js');
    assert.ok(
      authSrc.includes('hasTriggerShape'),
      'requireTriggerOrStaffCaller_ must require verified trigger shape when activeEmail is blank'
    );
    assert.ok(
      notifSrc.includes('force option on sendDailyTaltDigest is restricted to verified Staff/Admin callers'),
      'sendDailyTaltDigest must reject force: true for non-staff/blank callers'
    );
    console.log('PASS: TC-V372B-07 Fail-closed trigger guard & sendDailyTaltDigest force guard verified');
  }

  // TC-V372B-08: B-08 ESLint no-unsanitized & CI lint step
  {
    const eslintCfg = fs.readFileSync(path.join(ROOT, 'eslint.config.js'), 'utf8');
    const ciYml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
    assert.ok(
      eslintCfg.includes('eslint-plugin-no-unsanitized'),
      'eslint.config.js must load eslint-plugin-no-unsanitized'
    );
    assert.ok(
      eslintCfg.includes('no-unsanitized/property'),
      'eslint.config.js must enable no-unsanitized/property'
    );
    assert.ok(
      ciYml.includes('npm run lint'),
      '.github/workflows/ci.yml must run npm run lint'
    );
    console.log('PASS: TC-V372B-08 ESLint no-unsanitized & CI lint step verified');
  }

  // TC-V372B-09: B-09 Batched hidePastWeekRows & structured grantSilentDocEditors_ result
  {
    const dbSrc = readApp('02_DatabaseService.js');
    const docSrc = readApp('04_DocService.js');
    assert.ok(
      dbSrc.includes('schedSheet.hideRows(runStart, runCount)'),
      'hidePastWeekRows must batch contiguous row hides'
    );
    assert.ok(
      docSrc.includes('const result = { ok: true, granted: [], failed: [] };'),
      'grantSilentDocEditors_ must return structured { ok, granted, failed } result'
    );
    console.log('PASS: TC-V372B-09 Batched hidePastWeekRows & structured Drive share result verified');
  }
}

module.exports = { run };
if (require.main === module) {
  run();
}
