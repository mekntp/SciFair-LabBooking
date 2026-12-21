/**
 * Offline unit tests for v3.6.1a (Post-QA Polish, Split Prep/Supervise Chat Ack & Audit Visibility)
 * Covers: TC-V361A-T1, TC-V361A-T2, TC-V361A-T3, TC-V361A-T4, TC-V361A-T5, TC-V361A-T6A, TC-V361A-T6B, TC-V361A-T7
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'App_Script');

// TC-V361A-T1: Spinner CSS & HtmlService safety check
{
  const styles = fs.readFileSync(path.join(APP, 'Styles.html'), 'utf8');
  assert(styles.includes('box-sizing: border-box;') && styles.includes('will-change: transform;'), 'TC-V361A-T1: .spinner must include box-sizing and will-change fixes');

  const config = fs.readFileSync(path.join(APP, '00_Config.js'), 'utf8');
  assert(/APP_VERSION:\s*'v3\.\d+\.\d+[a-z]?'/.test(config), 'TC-V361A-T1: APP_VERSION must follow semantic v3.x.y format');

  const staff = fs.readFileSync(path.join(APP, 'Script_StaffWorkflows.html'), 'utf8');
  assert.strictEqual(staff.includes('`'), false, 'TC-V361A-T1: Script_StaffWorkflows.html must contain 0 backticks');
  console.log('PASS: TC-V361A-T1 Spinner CSS, version bump, and HtmlService safety verified');
}

// TC-V361A-T2: Approval Queue sorts by booking date + period ascending
{
  const staff = fs.readFileSync(path.join(APP, 'Script_StaffWorkflows.html'), 'utf8');
  assert(staff.includes('const sortedPending = APP_DATA.pendingQueue.slice().sort('), 'TC-V361A-T2: renderApprovalQueue must sort a copy of pendingQueue');
  assert(staff.includes('da.localeCompare(db)') && staff.includes('pa.localeCompare(pb)'), 'TC-V361A-T2: sort must compare date ascending then period ascending');
  console.log('PASS: TC-V361A-T2 Approval Queue ascending sort verified');
}

// TC-V361A-T3: Booking Logs Quick Search covers all booking fields
{
  const staff = fs.readFileSync(path.join(APP, 'Script_StaffWorkflows.html'), 'utf8');
  ['r.wasteDisposal', 'r.procedure', 'r.notes', 'r.clarificationNotes', 'r.actorEmail', 'r.syncStatus', 'r.prepAssignee'].forEach(field => {
    assert(staff.includes(field), `TC-V361A-T3: Quick Search haystack must include ${field}`);
  });
  console.log('PASS: TC-V361A-T3 Booking Logs Quick Search expanded haystack verified');
}

// TC-V361A-T4: Equipment condition auto-headers
{
  const mutations = fs.readFileSync(path.join(APP, '07_BookingMutations.js'), 'utf8');
  assert(mutations.includes('ECOSYSTEM_CONFIG.INVENTORY_CONDITION_COLS.filter'), 'TC-V361A-T4: apiUpdateEquipmentCondition must auto-append missing condition headers');
  console.log('PASS: TC-V361A-T4 Equipment condition non-destructive auto-header logic verified');
}

// TC-V361A-T6B: apiAcknowledgeTaltAssignment security & BookingOps schema
{
  const db = fs.readFileSync(path.join(APP, '02_DatabaseService.js'), 'utf8');
  ['PrepAssignee', 'PrepAckBy', 'PrepAckAt', 'SuperviseAckBy', 'SuperviseAckAt'].forEach(col => {
    assert(db.includes(`'${col}'`), `TC-V361A-T6B: BOOKING_OPS_HEADERS_ must include ${col}`);
  });
  const auth = fs.readFileSync(path.join(APP, '01_AuthService.js'), 'utf8');
  assert(auth.includes('chatUserId'), 'TC-V361A-T6B: readSupervisorsDirectory_ must read optional ChatUserId');
  const mutations = fs.readFileSync(path.join(APP, '07_BookingMutations.js'), 'utf8');
  assert(mutations.includes('function apiAcknowledgeTaltAssignment('), 'TC-V361A-T6B: apiAcknowledgeTaltAssignment must be defined');
  assert(mutations.includes("code: 'ASSIGNEE_MISMATCH'"), 'TC-V361A-T6B: apiAcknowledgeTaltAssignment must fail closed with ASSIGNEE_MISMATCH');
  assert(mutations.includes('alreadyAcknowledged: true'), 'TC-V361A-T6B: apiAcknowledgeTaltAssignment must be idempotent');
  console.log('PASS: TC-V361A-T6B Split Prep/Supervise BookingOps schema and ack RPC verified');
}

// TC-V361A-T5: Actor email & formatted Asia/Bangkok timestamp in Chat cards
{
  const notify = fs.readFileSync(path.join(APP, '05_NotificationService.js'), 'utf8');
  assert(notify.includes("Utilities.formatDate(dt, ECOSYSTEM_CONFIG.TIMEZONE || 'Asia/Bangkok', 'yyyy-MM-dd HH:mm')"), 'TC-V361A-T5: Chat card must format Asia/Bangkok yyyy-MM-dd HH:mm timestamp');
  assert(notify.includes('By: ${actorEmail}'), 'TC-V361A-T5: Chat card subtitle must include actor email');
  console.log('PASS: TC-V361A-T5 Actor email & Asia/Bangkok timestamp in Chat cards verified');
}

// TC-V361A-T6A: Split Prep/Supervise selector, BookingOps persistence & 2-button Chat card
{
  const modals = fs.readFileSync(path.join(APP, 'Modals.html'), 'utf8');
  assert(modals.includes('id="revPrepRadios"') || modals.includes('id="revPrepAssignee"'), 'TC-V361A-T6A: #reviewBookingModal must include Prep assignee control');
  assert(modals.includes('id="equipmentConditionModal"'), 'TC-V361A-T6A: Modals.html must include #equipmentConditionModal');

  const staff = fs.readFileSync(path.join(APP, 'Script_StaffWorkflows.html'), 'utf8');
  assert(staff.includes('prepAssignee: prepAssignee'), 'TC-V361A-T6A: submitReviewDecision must pass prepAssignee to apiProcessTaltDecision');
  assert(staff.includes('function openEquipmentConditionModal('), 'TC-V361A-T6A: Script_StaffWorkflows.html must define openEquipmentConditionModal');

  const mutations = fs.readFileSync(path.join(APP, '07_BookingMutations.js'), 'utf8');
  assert(mutations.includes('prepAssignee: effectivePrepAssignee'), 'TC-V361A-T6A: apiProcessTaltDecision must persist PrepAssignee to BookingOps');

  const notify = fs.readFileSync(path.join(APP, '05_NotificationService.js'), 'utf8');
  assert(notify.includes('ackRole=prep') && notify.includes('ackRole=supervise'), 'TC-V361A-T6A: APPROVED Chat card must include ackRole=prep and ackRole=supervise buttons');
  assert(notify.includes('<users/${prepEntry.chatUserId}>') && notify.includes('<users/${supEntry.chatUserId}>'), 'TC-V361A-T6A: APPROVED Chat card must support optional <users/USER_ID> mentions');
  console.log('PASS: TC-V361A-T6A Split Prep/Supervise UI, persistence & 2-button Chat card verified');
}

// TC-V361A-T7: ChemicalPrepLog PreparedBy display in Print Sheet & UI
{
  const staff = fs.readFileSync(path.join(APP, 'Script_StaffWorkflows.html'), 'utf8');
  assert(staff.includes("Prepared by: ' + escapeHtml(prepByName)"), 'TC-V361A-T7: buildChemBatchPrintHtml must render Prepared by line');
  assert(staff.includes('b.preparedAt') && staff.includes('b.preparedBy'), 'TC-V361A-T7: Chemical Prep card must display preparedAt and preparedBy');
  console.log('PASS: TC-V361A-T7 ChemicalPrep PreparedBy display verified');
}
