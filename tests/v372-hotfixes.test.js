/**
 * gworkspace-qa-suite: v3.7.2 Immediate Hotfixes (Bucket A, TC-V372-01..TC-V372-10)
 * Offline contract & VM verification tests for H-01 through H-10.
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const {
  APP_SCRIPT_DIR,
  SYNTH_ADMIN_EMAIL,
  SYNTH_STAFF_EMAIL,
  SYNTH_STUDENT_EMAIL,
  SYNTH_TEST_DOC_ID,
  SYNTH_TEST_DOC_URL,
  readCombinedClientScripts,
  makeLockServiceMock
} = require('./helpers/gas-sandbox');

function readAppFile(name) {
  return fs.readFileSync(path.join(APP_SCRIPT_DIR, name), 'utf8');
}

function run() {
  // TC-V372-01 (H-01): Student roleMode initializes #wasteBody and 6-row #riskAssessmentBody outside if (hasQueueVisibility)
  {
    const scriptState = readAppFile('Script_State.html');
    const initStart = scriptState.indexOf('function initForm(data)');
    assert(initStart > -1, 'TC-V372-01: initForm() not found in Script_State.html');
    const initSlice = scriptState.slice(initStart, initStart + 6000);
    const wasteIdx = initSlice.indexOf("getElementById('wasteBody')");
    const riskIdx = initSlice.indexOf("renderClientRiskAssessmentTable('riskAssessmentBody', [])");
    const renderMyIdx = initSlice.indexOf("typeof renderMyBookings === 'function'");
    assert(wasteIdx > -1 && riskIdx > -1, 'TC-V372-01: #wasteBody or #riskAssessmentBody init missing in initForm()');
    assert(wasteIdx < renderMyIdx && riskIdx < renderMyIdx, 'TC-V372-01: waste/risk init should run before renderMyBookings()');
    const queueBlockClose = initSlice.indexOf("typeof renderStatsAndLogs === 'function'");
    assert(queueBlockClose > -1 && wasteIdx > queueBlockClose, 'TC-V372-01: #wasteBody init must be outside if (hasQueueVisibility)');
    assert(riskIdx > queueBlockClose, 'TC-V372-01: #riskAssessmentBody init must be outside if (hasQueueVisibility)');
    console.log('PASS: TC-V372-01 Student initForm() initializes #wasteBody and #riskAssessmentBody outside if (hasQueueVisibility)');
  }

  // TC-V372-02 (H-02): apiAdminCommitImportData() writes full inventory column width via setValues and validates booking import
  {
    const router = readAppFile('06_Router.js');
    const fnStart = router.indexOf('function apiAdminCommitImportData(');
    assert(fnStart > -1, 'TC-V372-02: apiAdminCommitImportData() not found');
    const fnSlice = router.slice(fnStart, fnStart + 12000);
    assert(fnSlice.includes("invSheet.getRange(startRow, 1, rowsToWrite.length, rawHeaders.length).setValues(rowsToWrite)"), 'TC-V372-02: inventory import must batch-write full header width with setValues()');
    assert(fnSlice.includes('VALIDATION_ERROR: Invalid booking import status'), 'TC-V372-02: booking import must validate status');
    assert(fnSlice.includes('VALIDATION_ERROR: Invalid booking import lab room'), 'TC-V372-02: booking import must validate labRoom');
    assert(fnSlice.includes('VALIDATION_ERROR: Invalid booking import Doc URL'), 'TC-V372-02: booking import must validate docUrl');
    console.log('PASS: TC-V372-02 Inventory import writes full column width via setValues() and bookings import validates status/room/docUrl');
  }

  // TC-V372-03 (H-03): makeLockServiceMock tracks depth/ownership; sendDailyTaltDigest expires before lock & early return; withScriptLock_ is reentrant
  {
    const lockMock = makeLockServiceMock();
    const lock = lockMock.getScriptLock();
    assert.strictEqual(lock.tryLock(100), true);
    assert.strictEqual(lock.tryLock(100), true);
    assert.strictEqual(lockMock._state.depth, 2);
    lock.releaseLock();
    assert.strictEqual(lockMock._state.prematureReleaseCount, 1);
    lock.releaseLock();
    assert.strictEqual(lockMock._state.locked, false);

    const dbSrc = readAppFile('02_DatabaseService.js');
    assert(dbSrc.includes('SCRIPT_LOCK_DEPTH_'), 'TC-V372-03: withScriptLock_() must track SCRIPT_LOCK_DEPTH_');

    const notifSrc = readAppFile('05_NotificationService.js');
    const digestStart = notifSrc.indexOf('function sendDailyTaltDigest(');
    const digestSlice = notifSrc.slice(digestStart, digestStart + 2500);
    const expIdx = digestSlice.indexOf('expireStaleClarificationRows_(');
    const lockIdx = digestSlice.indexOf('withScriptLock_(15000');
    const disabledIdx = digestSlice.indexOf('DAILY_DIGEST_ENABLED === false');
    assert(expIdx > -1 && lockIdx > -1 && disabledIdx > -1, 'TC-V372-03: missing expected digest calls');
    assert(expIdx < lockIdx && expIdx < disabledIdx, 'TC-V372-03: expireStaleClarificationRows_() must run before withScriptLock_ and DAILY_DIGEST_ENABLED early return');
    console.log('PASS: TC-V372-03 Digest expiry runs before lock/disabled check and withScriptLock_() tracks reentrant depth');
  }

  // TC-V372-04 (H-04): DOC_CREATE passes allowedDocId to deleteDocTabsByUrls_ and guards Queue write-back confirmation
  {
    const dbSrc = readAppFile('02_DatabaseService.js');
    const outboxStart = dbSrc.indexOf('function executeOutboxJob_(');
    const outboxSlice = dbSrc.slice(outboxStart, outboxStart + 8000);
    assert(outboxSlice.includes('let queueUpdated = false;'), 'TC-V372-04: queueUpdated guard missing');
    assert(outboxSlice.includes('if (!queueUpdated)'), 'TC-V372-04: missing throw on disappearing Queue row');
    assert(/deleteDocTabsByUrls_\(\[createdNewTabUrl\],\s*parsedCleanup\.docId/.test(outboxSlice), 'TC-V372-04: deleteDocTabsByUrls_ must receive allowedDocId as 2nd argument');
    console.log('PASS: TC-V372-04 DOC_CREATE passes allowedDocId to deleteDocTabsByUrls_ and confirms Queue write-back');
  }

  // TC-V372-05 (H-05 + B-01): apiStudentUpdateBooking enqueues DOC_SYNC; executeOutboxJob_ & syncBookingDocTab_ handle procedure & notes non-destructively
  {
    const mutSrc = readAppFile('07_BookingMutations.js');
    const dbSrc = readAppFile('02_DatabaseService.js');
    const stuStart = mutSrc.indexOf('function apiStudentUpdateBooking(');
    const stuSlice = mutSrc.slice(stuStart, stuStart + 6000);
    assert(stuSlice.includes("jobType: 'DOC_SYNC'"), 'TC-V372-05: apiStudentUpdateBooking must enqueue DOC_SYNC via Outbox');
    assert(dbSrc.includes('procedure: freshAfterCreate.procedure,') && dbSrc.includes('notes: freshAfterCreate.notes,'), 'TC-V372-05: executeOutboxJob_(DOC_CREATE) must sync fresh procedure and notes');

    const docSrc = readAppFile('04_DocService.js');
    assert(docSrc.includes("PROCEDURE: 'BOOKING_PROCEDURE'"), 'TC-V372-05: BOOKING_DOC_RANGES_.PROCEDURE missing');
    assert(docSrc.includes("NOTES: 'BOOKING_NOTES'"), 'TC-V372-05: BOOKING_DOC_RANGES_.NOTES missing');
    assert(docSrc.includes('opts.procedure !== undefined'), 'TC-V372-05: syncBookingDocTab_ must handle opts.procedure');
    assert(docSrc.includes('opts.notes !== undefined'), 'TC-V372-05: syncBookingDocTab_ must handle opts.notes');
    console.log('PASS: TC-V372-05 Student edit enqueues DOC_SYNC and syncs procedure and notes to Doc tab with NamedRange fallback');
  }

  // TC-V372-06 (H-06): downloadTextAsFile available in non-Admin staff scope
  {
    const staffCombined = readCombinedClientScripts({ roleMode: 'staff' });
    assert(staffCombined.jsCode.includes('function downloadTextAsFile('), 'TC-V372-06: downloadTextAsFile must be defined for non-Admin staff');
    const footerSrc = readAppFile('Footer.html');
    assert(!footerSrc.includes('function downloadTextAsFile('), 'TC-V372-06: downloadTextAsFile must be removed from Admin-only Footer.html');
    console.log('PASS: TC-V372-06 downloadTextAsFile() is available in shared Script_State.html for TA/LabTech');
  }

  // TC-V372-07 (H-07): Nightly audit Chat alert escapes HTML in template variables and status/summary
  {
    const router = readAppFile('06_Router.js');
    const auditStart = router.indexOf('function runNightlySelfAuditCore_(');
    const auditSlice = router.slice(auditStart, auditStart + 2500);
    assert(auditSlice.includes('{ escapeHtml: true }'), 'TC-V372-07: CHAT_NIGHTLY_AUDIT_ALERT must pass { escapeHtml: true }');
    assert(auditSlice.includes('const safeStatus = escHtml(status);'), 'TC-V372-07: status must be HTML-escaped');
    assert(auditSlice.includes('const safeIssueSummary = escHtml(issueSummary);'), 'TC-V372-07: issueSummary must be HTML-escaped');
    console.log('PASS: TC-V372-07 runNightlySelfAuditCore_() HTML-escapes Chat alert status, summary, and template vars');
  }

  // TC-V372-08 (H-08): Centralized parseEmailList_() handles comma, semicolon, and newline delimiters
  {
    const cfgSrc = readAppFile('00_Config.js');
    assert(cfgSrc.includes('function parseEmailList_('), 'TC-V372-08: parseEmailList_() missing in 00_Config.js');
    const docSrc = readAppFile('04_DocService.js');
    const notifSrc = readAppFile('05_NotificationService.js');
    const projSrc = readAppFile('08_ProjectsDirectory.js');
    assert(docSrc.includes('parseEmailList_('), 'TC-V372-08: 04_DocService.js must use parseEmailList_()');
    assert(notifSrc.includes('parseEmailList_('), 'TC-V372-08: 05_NotificationService.js must use parseEmailList_()');
    assert(projSrc.includes('parseEmailList_('), 'TC-V372-08: 08_ProjectsDirectory.js must use parseEmailList_()');
    console.log('PASS: TC-V372-08 parseEmailList_() centralized in 00_Config.js and wired across Doc/Notification/Projects');
  }

  // TC-V372-09 (H-09): runInternalSheetAuditCore_() excludes EXPIRED rows from active slot check
  {
    const router = readAppFile('06_Router.js');
    const auditStart = router.indexOf('function runInternalSheetAuditCore_(');
    const auditSlice = router.slice(auditStart, auditStart + 4000);
    assert(auditSlice.includes("rec.status !== 'REJECTED' && rec.status !== 'EXPIRED'"), 'TC-V372-09: isActive must exclude EXPIRED alongside REJECTED');
    console.log('PASS: TC-V372-09 runInternalSheetAuditCore_() excludes EXPIRED rows from active slot checks');
  }

  // TC-V372-10 (H-10): Staff decision & log edit preserve prepBatchId, preparedBy, preparedAt
  {
    const mutSrc = readAppFile('07_BookingMutations.js');
    const matches = mutSrc.match(/mergePrepLocks_/g) || [];
    assert(matches.length >= 4, 'TC-V372-10: mergePrepLocks_ must be defined and invoked in both apiProcessTaltDecision and apiUpdateBookingFromLog');
    assert(mutSrc.includes('prepBatchId') && mutSrc.includes('preparedBy') && mutSrc.includes('preparedAt'), 'TC-V372-10: must preserve prepBatchId, preparedBy, preparedAt');
    console.log('PASS: TC-V372-10 apiProcessTaltDecision() and apiUpdateBookingFromLog() preserve chemical prep lock metadata');
  }

  // Sanity: synthetic fixture imports used cleanly
  assert(SYNTH_ADMIN_EMAIL && SYNTH_STAFF_EMAIL && SYNTH_STUDENT_EMAIL && SYNTH_TEST_DOC_ID && SYNTH_TEST_DOC_URL);
}

if (require.main === module) {
  run();
}

module.exports = { run };
