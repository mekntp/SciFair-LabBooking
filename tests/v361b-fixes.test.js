/**
 * @file tests/v361b-fixes.test.js
 * @purpose Offline Verification Suite for v3.6.1b (Post-QA Bug Fixes, Deselectable Pill UX,
 *          Multi-Day Equipment Maintenance & Smart Next-Bookable-Week):
 *   - TC-V361B-B1: openEquipmentConditionModal populates equipment options (excluding chemicals) with 0 raw </option> tags;
 *                  date-bounded maintenance (MaintenanceStartDate..MaintenanceEndDate) deducts stock ONLY for dates inside window.
 *   - TC-V361B-B2: Review modal Prep pills match Supervisor pill + Teacher dropdown logic, default to Supervisor until manually
 *                  overridden, Room/Supervisor/Prep pills can be deselected, and APPROVED Chat card resolves string body & prepAssignee.
 *   - TC-V361B-B3: apiUpdateBookingFromLog() persists updated prepAssignee to Backend!BookingOps without altering Backend!Queue 26-col width.
 *   - TC-V361B-B4: Chemical Prep Edit button is wired to open #chemPrepEditModal (.modal-backdrop) and invokes apiUpdateChemicalPrepBatch().
 *   - TC-V361B-B5: During a 3-week school break, initial calendar week selection skips past all empty break weeks to the first eligible bookable week.
 *   - TC-V361B-A11Y: 0 backticks, 0 raw HTML/RCDATA closing tags in <script>, 0 native alert()/confirm().
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const {
  APP_SCRIPT_DIR,
  makeSheet,
  makeWorkbook,
  loadAppScriptFiles,
  readCombinedClientScripts,
  createClientDomHarness
} = require('./helpers/gas-sandbox');

function createV361bEnv(options = {}) {
  const activeEmail = options.activeEmail !== undefined ? options.activeEmail : 'nattapat.poo@mahidol.ac.th';
  const effectiveEmail = options.effectiveEmail !== undefined ? options.effectiveEmail : 'nattapat.poo@mahidol.ac.th';
  const cacheStore = options.cacheStore || {};
  const chatPayloads = [];

  const scriptProps = Object.assign({
    STUDENT_SHEET_ID: 'SYNTH_STUDENT_V361B',
    BACKEND_SHEET_ID: 'SYNTH_BACKEND_V361B',
    TEMPLATE_DOC_ID: 'SYNTH_TEMPLATE_V361B',
    TEST_DOC_ID: 'SYNTH_TEST_V361B',
    PROPOSAL_GENERATOR_SHEET_ID: 'SYNTH_PROPOSAL_V361B',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/STUB_DEV/dev',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '9999',
    SUPPORT_CONTACT_EMAIL: 'support@mahidol.ac.th',
    GCHAT_TALT_WEBHOOK_URL: 'https://chat.googleapis.com/v1/spaces/TEST/messages?key=k&token=t'
  }, options.scriptProps || {});

  const studentSheets = {
    'Schedule': makeSheet('Schedule', options.scheduleRows || [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-04-27', 'A', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2026-04-27', 'A', 'Regular', 'P8', '', 'OPEN', '', '', ''],
      ['2026-05-04', 'B', 'Regular', 'P4', '', 'OPEN', '', '', '']
    ]),
    'Projects': makeSheet('Projects', [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['DUMMY-34', 'Dummy / Test', 'Test Student', '1001', 'Mr. TeacherA', 'Approved', 'Biology', 'nattapat.poo@mahidol.ac.th', 'https://docs.google.com/document/d/1dummytestdoc00000000000000034/edit']
    ]),
    'Supervisors': makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address', 'Title', 'ChatUserId'],
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th', 'Mr.', '100001'],
      ['Mai', 'TA', 'ta1@mahidol.ac.th', 'Ms.', '100002'],
      ['Kris', 'LabTech', 'labtech1@mahidol.ac.th', 'Mr.', '100003'],
      ['TeacherA', 'Teacher', 'teacher1@mahidol.ac.th', 'Mr.', '']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', options.inventoryRows || [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes', 'ConditionStatus', 'UnavailableQty', 'LastInspectedDate', 'MaintenanceNotes', 'MaintenanceStartDate', 'MaintenanceEndDate'],
      ['Equipment', 'Compound Microscope', 'Optics', 5, 'pcs', '', 'Available', 2, '2026-04-01', '2 lenses in repair', '2026-04-20', '2026-04-24'],
      ['Equipment', 'Centrifuge', 'Device', 2, 'pcs', '', 'Under Maintenance', 0, '2026-04-01', 'Annual service', '2026-04-20', '2026-04-24'],
      ['Chemical', 'Sodium Chloride', 'Solid', 500, 'g', '', '', '', '', '', '', '']
    ])
  };

  const queueHeader = [
    'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members',
    'Member Emails', 'Science Teacher', 'Assigned Lab Room', 'Assigned Supervisor',
    'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Procedure', 'Waste Disposal',
    'Student Notes', 'Staff Feedback', 'Google Doc URL', 'Doc Tab Title', 'Clarification Log JSON',
    'Risk Assessment JSON', 'Sync Status', 'Source Booking ID', 'Updated At', 'Updated By'
  ];
  const backendSheets = {
    'Config': makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.6.1a', 'STRING', 'Active version', '2026-04-01 08:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Lead time', '2026-04-01 08:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'true', 'BOOLEAN', 'Lock', '2026-04-01 08:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-04-01 08:00:00'],
      ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Soft cap', '2026-04-01 08:00:00'],
      ['WEBAPP_EXEC_URL', 'https://script.google.com/a/macros/mahidol.ac.th/s/TEST/exec', 'STRING', 'Exec URL', '2026-04-01 08:00:00']
    ]),
    'Queue': makeSheet('Queue', options.queueRows || [
      queueHeader,
      [
        'BKG-V361B-01', '2026-04-10 09:00:00', '2026-04-27', 'P4', 'DUMMY-34: Dummy / Test', 'G10', 'Test Student',
        'nattapat.poo@mahidol.ac.th', 'Mr. TeacherA', 'Lab 204', 'Mr. Mek',
        'APPROVED', JSON.stringify([{ name: 'Compound Microscope', qty: 1, fromLab: 'Yes', approval: 'Approved' }]),
        '[]', 'Test procedure', 'Sink', 'Dummy test', '', '', 'Apr-27 (P4)', '[]', '[]', 'DOC:OK', '', '2026-04-10 09:00:00', 'nattapat.poo@mahidol.ac.th'
      ]
    ]),
    'Logs': makeSheet('Logs', [['Timestamp', 'ActorEmail', 'ActionType', 'Status', 'RecordsAffected', 'Details']]),
    'Stats': makeSheet('Stats', [['Timestamp', 'Event', 'Target', 'Details', 'Role', 'ActorEmail']])
  };

  const studentSS = makeWorkbook(studentSheets);
  const backendSS = makeWorkbook(backendSheets);

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    Set,
    Map,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    Logger: { log: () => {} },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => effectiveEmail })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => (k in scriptProps ? scriptProps[k] : null),
        setProperty: (k, v) => { scriptProps[k] = String(v); }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: k => (k in cacheStore ? cacheStore[k] : null),
        put: (k, v) => { cacheStore[k] = String(v); },
        remove: k => { delete cacheStore[k]; }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {}
      })
    },
    SpreadsheetApp: {
      openById: id => {
        if (id === scriptProps.STUDENT_SHEET_ID) return studentSS;
        if (id === scriptProps.BACKEND_SHEET_ID) return backendSS;
        throw new Error('Unknown SS ID: ' + id);
      },
      flush: () => {}
    },
    DocumentApp: {
      openById: () => { throw new Error('Doc stub disabled in offline test'); }
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        chatPayloads.push({ url, payload: opts && opts.payload ? JSON.parse(opts.payload) : null });
        return { getResponseCode: () => 200, getContentText: () => '{}' };
      }
    },
    Utilities: {
      formatDate: (d, tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        const pad = n => String(n).padStart(2, '0');
        const y = dt.getFullYear();
        const m = pad(dt.getMonth() + 1);
        const day = pad(dt.getDate());
        const hh = pad(dt.getHours());
        const mm = pad(dt.getMinutes());
        const ss = pad(dt.getSeconds());
        if (fmt === 'yyyy-MM-dd') return `${y}-${m}-${day}`;
        if (fmt === 'yyyy-MM-dd HH:mm') return `${y}-${m}-${day} ${hh}:${mm}`;
        if (fmt === 'yyyy-MM-dd HH:mm:ss') return `${y}-${m}-${day} ${hh}:${mm}:${ss}`;
        return `${y}-${m}-${day}`;
      },
      getUuid: () => 'v361b-uuid-0001'
    }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox);
  return { sandbox, studentSS, backendSS, chatPayloads, cacheStore };
}

function test(id, desc, fn) {
  try {
    fn();
    console.log(`PASS: ${id} ${desc}`);
  } catch (err) {
    console.error(`FAIL: ${id} ${desc}`);
    throw err;
  }
}

// ============================================================================
// TC-V361B-B1: Equipment Condition Dropdown (Equipment-Only) + Date-Bounded Maintenance Window
// ============================================================================
test('TC-V361B-B1', 'Equipment condition modal populates equipment only (no chemicals, 0 raw </option>) & date-bounded maintenance deducts only within [start, end]', () => {
  const env = createV361bEnv();
  const cfg = env.sandbox.getConfigMap_(true);
  assert.strictEqual(cfg.APP_VERSION, vm.runInContext('ECOSYSTEM_CONFIG.APP_VERSION', env.sandbox), 'Config!APP_VERSION must sync to ECOSYSTEM_CONFIG.APP_VERSION');
  const invCols = vm.runInContext('ECOSYSTEM_CONFIG.INVENTORY_CONDITION_COLS', env.sandbox);
  assert(invCols.includes('MaintenanceStartDate') && invCols.includes('MaintenanceEndDate'), 'INVENTORY_CONDITION_COLS must include MaintenanceStartDate and MaintenanceEndDate');

  // Date inside maintenance window [2026-04-20 .. 2026-04-24]: Microscope (5 - 2 = 3), Centrifuge (Under Maintenance -> 0)
  const stockInWindow = env.sandbox.getAvailableStockForSlot_('2026-04-22', 'P4');
  assert.strictEqual(stockInWindow['Compound Microscope'], 3, 'Inside maintenance window, UnavailableQty=2 must reduce Microscope stock from 5 to 3');
  assert.strictEqual(stockInWindow['Centrifuge'], 0, 'Inside maintenance window, Under Maintenance Centrifuge must have 0 stock');
  assert.strictEqual(stockInWindow['Sodium Chloride'], 500, 'Chemical stock must remain unaffected');

  // Date outside maintenance window (before and after): full stock available
  const stockBefore = env.sandbox.getAvailableStockForSlot_('2026-04-19', 'P4');
  assert.strictEqual(stockBefore['Compound Microscope'], 5, 'Before maintenance window, full Microscope stock (5) must be bookable');
  assert.strictEqual(stockBefore['Centrifuge'], 2, 'Before maintenance window, full Centrifuge stock (2) must be bookable');

  const stockAfter = env.sandbox.getAvailableStockForSlot_('2026-04-25', 'P4');
  assert.strictEqual(stockAfter['Compound Microscope'], 5, 'After maintenance window, full Microscope stock (5) must be bookable');
  assert.strictEqual(stockAfter['Centrifuge'], 2, 'After maintenance window, full Centrifuge stock (2) must be bookable');

  // Validate apiUpdateEquipmentCondition rejects endDate < startDate
  const badRes = env.sandbox.apiUpdateEquipmentCondition({
    itemName: 'Compound Microscope',
    conditionStatus: 'Under Maintenance',
    unavailableQty: 1,
    maintenanceStartDate: '2026-05-10',
    maintenanceEndDate: '2026-05-05'
  });
  assert.strictEqual(badRes.ok, false, 'apiUpdateEquipmentCondition must reject endDate < startDate');

  // Persist valid multi-day window
  const okRes = env.sandbox.apiUpdateEquipmentCondition({
    itemName: 'Compound Microscope',
    conditionStatus: 'Available',
    unavailableQty: 3,
    maintenanceStartDate: '2026-05-01',
    maintenanceEndDate: '2026-05-03',
    maintenanceNotes: 'Calibration'
  });
  assert.strictEqual(okRes.ok, true, 'apiUpdateEquipmentCondition must succeed with valid date window');
  assert.strictEqual(okRes.data.maintenanceStartDate, '2026-05-01');
  assert.strictEqual(okRes.data.maintenanceEndDate, '2026-05-03');

  // Client DOM check: openEquipmentConditionModal populates equipment from flat APP_DATA.inventory (excluding chemicals)
  const dom = createClientDomHarness();
  const cCtx = dom.clientCtx;
  dom.setAppData({
    inventory: [
      { category: 'Equipment', name: 'Compound Microscope', conditionStatus: 'Available', unavailableQty: 2, maintenanceStartDate: '2026-04-20', maintenanceEndDate: '2026-04-24', maintenanceNotes: 'Repair' },
      { category: 'Equipment', name: 'Centrifuge', conditionStatus: 'Under Maintenance', unavailableQty: 0, maintenanceStartDate: '2026-04-20', maintenanceEndDate: '2026-04-24', maintenanceNotes: '' },
      { category: 'Chemical', name: 'Sodium Chloride', conditionStatus: '', unavailableQty: 0 }
    ]
  });
  cCtx.openEquipmentConditionModal('Compound Microscope');
  const sel = dom.makeEl('equipCondItemSelect');
  const optValues = (sel.children || []).map(o => o.value);
  assert(optValues.includes('Compound Microscope'), 'Dropdown must include Compound Microscope');
  assert(optValues.includes('Centrifuge'), 'Dropdown must include Centrifuge');
  assert(!optValues.includes('Sodium Chloride'), 'Dropdown must exclude Chemicals');
  assert.strictEqual(dom.makeEl('equipCondMaintStart').value, '2026-04-20', 'Selecting item must load MaintenanceStartDate');
  assert.strictEqual(dom.makeEl('equipCondMaintEnd').value, '2026-04-24', 'Selecting item must load MaintenanceEndDate');
});

// ============================================================================
// TC-V361B-B2: Review Modal Prep Pill UI, Mirror Default, Deselectable Pills & Chat Card
// ============================================================================
test('TC-V361B-B2', 'Review modal Prep pills match Supervisor pills, mirror until overridden, support deselecting Room/Sup/Prep, and APPROVED Chat card builds string body', () => {
  const modalsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Modals.html'), 'utf8');
  assert(modalsHtml.includes('id="revPrepRadios"'), 'Modals.html must use #revPrepRadios pill group');
  assert(modalsHtml.includes('id="revPrepTeacherWrap"') && modalsHtml.includes('id="revPrepTeacher"'), 'Modals.html must include #revPrepTeacherWrap and #revPrepTeacher');

  const staffHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_StaffWorkflows.html'), 'utf8');
  assert(staffHtml.includes('function onReviewRoomPillClick('), 'Room pills must support deselect click handler');
  assert(staffHtml.includes('function onReviewSupPillClick('), 'Supervisor pills must support deselect click handler');
  assert(staffHtml.includes('function onReviewPrepPillClick('), 'Prep pills must support deselect click handler');
  assert(staffHtml.includes('function syncReviewPrepFromSupervisor('), 'Prep pills must mirror Supervisor until manually changed');

  // Verify server APPROVED Chat card uses string body (not [object Object]) and forwards prepAssignee
  const env = createV361bEnv();
  const cfg = env.sandbox.getConfigMap_(true);
  const card = env.sandbox.buildSpaceStatusCardOpts_('APPROVED', {
    bookingId: 'BKG-V361B-01',
    projectName: 'DUMMY-34: Dummy / Test',
    dateStr: '2026-04-27',
    period: 'P4',
    labRoom: 'Bio Lab 1',
    supervisor: 'Mr. Mek',
    prepAssignee: 'Ms. Mai',
    actorEmail: 'nattapat.poo@mahidol.ac.th',
    actionTimestamp: '2026-04-10T09:00:00+07:00'
  }, cfg);
  assert(Array.isArray(card.buttons) && card.buttons.length === 2, 'APPROVED Chat card must include 2 ack buttons');
  assert(card.buttons[0].url.includes('ackRole=prep') && card.buttons[1].url.includes('ackRole=supervise'), 'Buttons must carry ackRole=prep and ackRole=supervise');
  assert(card.paragraphs.every(p => typeof p === 'string' && !p.includes('[object Object]')), 'All Chat card paragraphs must be strings without [object Object]');
  assert(card.paragraphs.some(p => p.includes('<users/100002>') && p.includes('<users/100001>')), 'Chat card must mention both Prep (Mai) and Supervisor (Mek)');
});

// ============================================================================
// TC-V361B-B3: Booking Logs Edit Prep Assignee -> Backend!BookingOps (Queue stays 26 cols)
// ============================================================================
test('TC-V361B-B3', 'apiUpdateBookingFromLog persists updated prepAssignee to Backend!BookingOps without altering Backend!Queue 26-col width', () => {
  const env = createV361bEnv();
  const queueSheet = env.backendSS.getSheetByName('Queue');
  const colWidthBefore = queueSheet.getLastColumn();
  assert.strictEqual(colWidthBefore, 26, 'Backend!Queue must start at strictly 26 columns (A-Z)');

  const res = env.sandbox.apiUpdateBookingFromLog({
    rowNum: 2,
    bookingId: 'BKG-V361B-01',
    expectedStatus: 'APPROVED',
    adminPin: '9999',
    status: 'APPROVED',
    labRoom: 'Bio Lab 1',
    supervisor: 'Mr. Mek',
    prepAssignee: 'Ms. Mai',
    feedback: 'Updated prep owner',
    equipment: [{ name: 'Compound Microscope', qty: 1, fromLab: 'Yes', approval: 'Approved' }],
    chemicals: [],
    sendEmail: false
  });
  assert.strictEqual(res.ok, true, 'apiUpdateBookingFromLog must succeed: ' + (res && res.message));
  assert.strictEqual(queueSheet.getLastColumn(), 26, 'Backend!Queue must remain strictly 26 columns (A-Z)');

  const opsMap = env.sandbox.readBookingOpsMap_(env.backendSS);
  assert(opsMap['BKG-V361B-01'], 'BookingOps row must be created/updated for BKG-V361B-01');
  assert.strictEqual(opsMap['BKG-V361B-01'].prepAssignee, 'Ms.Mai', 'BookingOps PrepAssignee must be updated to Ms.Mai');

  const auditSheet = env.backendSS.getSheetByName('StaffActivityAudit');
  assert(auditSheet && auditSheet.getLastRow() >= 2, 'StaffActivityAudit must record STAFF_EDIT entry');
});

// ============================================================================
// TC-V361B-B4: Chemical Prep Edit Button & Modal Backdrop Wiring
// ============================================================================
test('TC-V361B-B4', 'Chemical Prep Edit button opens #chemPrepEditModal (.modal-backdrop) and saves via apiUpdateChemicalPrepBatch', () => {
  const chemHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'ChemicalPrep.html'), 'utf8');
  assert(chemHtml.includes('id="chemPrepEditModal" class="modal-backdrop hidden"'), '#chemPrepEditModal must use .modal-backdrop (defined in Styles.html)');
  assert(!chemHtml.includes('class="modal-overlay'), '#chemPrepEditModal must not use undefined .modal-overlay class');

  const staffHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_StaffWorkflows.html'), 'utf8');
  assert(staffHtml.includes('data-action=\\"edit-chem-prep-batch\\"'), 'Chemical Prep card must emit data-action="edit-chem-prep-batch"');
  assert(staffHtml.includes("action === 'edit-chem-prep-batch'") && staffHtml.includes('openChemPrepEditModal(batchId)'), 'Delegated click handler must invoke openChemPrepEditModal(batchId)');
  assert(staffHtml.includes("callServer('apiUpdateChemicalPrepBatch'") && staffHtml.includes("action: 'EDIT'"), 'saveChemPrepEditModal must call apiUpdateChemicalPrepBatch with action EDIT');
});

// ============================================================================
// TC-V361B-B5: Smart "Skip to First Next Bookable Week" Across 3-Week School Break
// ============================================================================
test('TC-V361B-B5', 'Initial calendar week selection skips past a 3-week break to the first week with an eligible open school day', () => {
  const dom = createClientDomHarness();
  const cCtx = dom.clientCtx;

  // Simulate today = 2026-04-06 (start of 3-week break: weeks Apr 6, Apr 13, Apr 20 are empty).
  // First school day is 2026-04-27 (full), second is 2026-04-28 (open).
  dom.setAppData({
    todayStr: '2026-04-06',
    isStaff: false,
    isTalt: false,
    isObserver: false,
    rooms: ['Lab 204'],
    maxProjectsPerRoom: 1,
    allSchoolDates: ['2026-04-27', '2026-04-28', '2026-05-04'],
    sortedDates: ['2026-04-27', '2026-04-28', '2026-05-04'],
    bookableDates: ['2026-04-27', '2026-04-28', '2026-05-04'],
    dateMetaMap: {
      '2026-04-27': { dayType: 'A', bellSchedule: 'Regular', periods: ['P4'] },
      '2026-04-28': { dayType: 'B', bellSchedule: 'Regular', periods: ['P4'] },
      '2026-05-04': { dayType: 'C', bellSchedule: 'Regular', periods: ['P4'] }
    },
    activeBookings: [
      { bookingId: 'BKG-FULL-1', date: '2026-04-27', period: 'P4', labRoom: 'Lab 204', status: 'APPROVED' }
    ]
  });

  const firstDate = cCtx.findFirstNextBookableDate('2026-04-06');
  assert.strictEqual(firstDate, '2026-04-28', 'Should skip 3-week break AND full day 2026-04-27 to land on open day 2026-04-28');
  const mon = cCtx.getActiveSchoolWeekMonday('2026-04-06');
  assert.strictEqual(cCtx.formatDateYMD(mon), '2026-04-27', 'Weekly view must jump directly to week of 2026-04-27');

  // Lead-time lock: if student bookableDates starts next week (2026-05-04), jump straight to 2026-05-04
  vm.runInContext("APP_DATA.bookableDates = ['2026-05-04'];", cCtx);
  const leadMon = cCtx.getActiveSchoolWeekMonday('2026-04-27');
  assert.strictEqual(cCtx.formatDateYMD(leadMon), '2026-05-04', 'Must respect student lead-time lock and jump to first lead-time-eligible week');
});

// ============================================================================
// TC-V361B-A11Y: HtmlService Safety & Zero Native Dialogs
// ============================================================================
test('TC-V361B-A11Y', '0 backticks, 0 raw HTML/RCDATA closing tags in <script>, 0 native alert()/confirm()', () => {
  const htmlFiles = fs.readdirSync(APP_SCRIPT_DIR).filter(f => f.endsWith('.html'));
  const rawClosingRe = /<\/(?:option|script|style|textarea)\b/i;
  const nativeDialogRe = /(?:^|[^.\w$])(?:alert|confirm)\s*\(/;

  htmlFiles.forEach(file => {
    const content = fs.readFileSync(path.join(APP_SCRIPT_DIR, file), 'utf8');
    const scriptBlocks = content.match(/<script\b[^>]*>([\s\S]*?)<\/script>/gi) || [];
    scriptBlocks.forEach((block, idx) => {
      const inner = block.replace(/^<script\b[^>]*>/i, '').replace(/<\/script>$/i, '');
      const codeOnly = inner.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      assert.strictEqual(inner.includes('`'), false, `${file} <script>#${idx} must contain 0 backticks`);
      assert.strictEqual(rawClosingRe.test(inner), false, `${file} <script>#${idx} must contain 0 raw </option>|</script>|</style>|</textarea> closing tags`);
      assert.strictEqual(nativeDialogRe.test(codeOnly), false, `${file} <script>#${idx} must contain 0 native alert()/confirm() calls`);
    });
  });
});
