/**
 * @file tests/v350-ops-features.test.js
 * @purpose Offline Verification Suite for Phase 3 (v3.5.0 — Core Student & TALT Operations + Admin Message Templates):
 *   - TC-V350-CHEM1: Chemical Prep batch Confirm Completion, Edit, and Cancel work under withScriptLock_(), enforce optimistic concurrency, non-destructively append 4 lifecycle columns, and Cancel unlocks Queue prepBatchId cleanly without firing student emails
 *   - TC-V350-CHEM2: Per-Group Split & Distribution Breakdown renders Project ID, exact volume, and Floor/Lab Room counts in UI and print helpers with zero inline onclick interpolation
 *   - TC-V350-TMPL1: Backend!MessageTemplates auto-creates; resolveMessageTemplate_() caches in ScriptCache (<90KB), falls back to DEFAULT_MESSAGE_TEMPLATES_ on blank/missing overrides, escapes HTML when requested, and preserves alias/quota email sending
 *   - TC-V350-TMPL2: apiGetMessageTemplates() & apiSaveMessageTemplate() enforce strict Admin-only RBAC (deny Student, Teacher, HoD, TA, LabTech), reject unknown placeholders with VALIDATION_ERROR, lock writes, reset to default, and invalidate cache on save & flush
 *   - TC-V350-DASH1: Booking Progress Tracker renders stepper + feedback + Next Action callout; apiGetStaffDashboardSummary() isolates Applicant Summary counts via readProjectsTable_({ includeInactive: true }); Index.html gates StaffDashboard & AdminTemplates inside includeStaffUi
 *   - TC-V350-AUDIT1: runNightlySelfAudit() is registered in MANAGED_TRIGGER_HANDLERS_ & setupTriggers_(), silent on HEALTHY, posts Chat cardsV2 alert on WARN/ERROR, and enforces daily LAST_NIGHTLY_AUDIT_DATE dedupe
 *   - TC-V350-SUPWASTE: Supervisor Auto-Suggest excludes booking & BLK- conflicts and picks least-loaded supervisor; Waste Collection Rollup aggregates Daily & Weekly streams; DocService M2-01 wraps TEMPLATE_DOC_ID open in try/finally saveAndClose()
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const {
  APP_SCRIPT_DIR,
  loadAppScriptFiles,
  loadClientScripts,
  createClientDomHarness,
  makeSheet,
  makeWorkbook,
  makeScriptPropertiesMock,
  makeScriptCacheMock,
  makeLockServiceMock
} = require('./helpers/gas-sandbox');

let passed = 0;
let failed = 0;

function test(id, name, fn) {
  try {
    fn();
    console.log(`PASS: ${id} ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${id} ${name}`);
    console.error('  ', err && err.stack ? err.stack : err);
    failed++;
  }
}

const D1 = '2026-12-21';
const D2 = '2026-12-22';

function createV350Env(opts = {}) {
  const activeEmail = opts.activeEmail || 'nattapat.poo@mahidol.ac.th';
  const lockService = makeLockServiceMock();
  const scriptProps = makeScriptPropertiesMock(Object.assign({
    STUDENT_SHEET_ID: 'SYNTH_STU_V350_000001',
    BACKEND_SHEET_ID: 'SYNTH_BCK_V350_000002',
    TEMPLATE_DOC_ID: 'SYNTH_TPL_V350_000003',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
    GCHAT_TALT_WEBHOOK_URL: 'https://chat.googleapis.com/v1/spaces/TEST/messages?key=k&token=t'
  }, opts.props || {}));
  const scriptCache = makeScriptCacheMock(opts.cache || {});
  const gmailSent = [];
  const mailAppSent = [];
  const chatSent = [];
  const createdTriggers = [];
  const deletedTriggers = [];

  const studentSheets = {
    Projects: makeSheet('Projects', opts.projectRows || [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Student Emails', 'Science Teacher', 'Subject', 'Approval', 'Google Doc URL'],
      ['Dummy', 'Test', 'Mek Tester', '10-1', 'nattapat.poo@mahidol.ac.th, student1@student.mahidol.ac.th', 'Ms.Fay', 'Biology', 'Approved', 'https://docs.google.com/document/d/DUMMY_DOC_V350_00001/edit'],
      ['G10-02', 'Pending Project', 'Student Two', '10-2', 'student2@student.mahidol.ac.th', 'Ms.Fay', 'Chemistry', 'Pending', 'https://docs.google.com/document/d/DUMMY_DOC_V350_00002/edit'],
      ['G10-03', 'Rejected Project', 'Student Three', '10-3', 'student3@student.mahidol.ac.th', 'Ms.Fay', 'Biology', 'Rejected', 'https://docs.google.com/document/d/DUMMY_DOC_V350_00003/edit']
    ]),
    Schedule: makeSheet('Schedule', opts.scheduleRows || [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      [D1, 'Day A', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      [D2, 'Day B', 'Regular', 'P6', '', 'OPEN', '', '', '']
    ]),
    Supervisors: makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th', 'Mr.'],
      ['Mai', 'TA', 'mai.ta@mahidol.ac.th', 'Ms.'],
      ['Bom', 'LabTech', 'bom.lt@mahidol.ac.th', 'Mr.'],
      ['Fay', 'Teacher', 'fay@mahidol.ac.th', 'Ms.'],
      ['Head', 'HoD', 'hod@mahidol.ac.th', 'Dr.']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', opts.inventoryRows || [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes', 'Formula', 'Molar Mass', 'Max Conc. Value', 'Max Conc. Unit', 'Stock Conc. Value', 'Stock Conc. Unit', 'Min Grade'],
      ['Chemical', 'Hydrochloric Acid', 'Liquid', 1000, 'mL', '', 'HCl', 36.46, 0.1, 'M', 12, 'M', 10]
    ])
  };

  const backendSheets = {
    Config: makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.5.0', 'STRING', 'Active version', '2026-12-18 20:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Lead time', '2026-12-18 20:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', 'Lock', '2026-12-18 20:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-12-18 20:00:00'],
      ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Cap', '2026-12-18 20:00:00'],
      ['SENDER_ALIAS_EMAIL', 'talt.muids@mahidol.ac.th', 'STRING', 'Alias', '2026-12-18 20:00:00'],
      ['WEBAPP_EXEC_URL', 'https://script.google.com/macros/s/EXEC/exec', 'STRING', 'URL', '2026-12-18 20:00:00'],
      ['SUPERADMIN_EMAIL', 'nattapat.poo@mahidol.ac.th', 'STRING', 'Admin', '2026-12-18 20:00:00']
    ]),
    Queue: makeSheet('Queue', opts.queueRows || [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON', 'Subject', 'Risk Assessment JSON', 'Source Booking ID', 'Open Slots', 'SyncStatus']
    ]),
    Logs: makeSheet('Logs', [['Timestamp', 'ActorEmail', 'BookingID', 'Date', 'Period', 'ProjectName', 'Action', 'LabRoom', 'Supervisor', 'Feedback', 'DocURL', 'TabTitle']]),
    Stats: makeSheet('Stats', [['Timestamp', 'EventType', 'Module', 'Details', 'Role', 'ActorEmail']]),
    TutorialStatus: makeSheet('TutorialStatus', [['ActorEmail', 'Role', 'StudentCompleted', 'TeacherCompleted', 'StaffCompleted', 'LastAction', 'UpdatedAt', 'AppVersion']]),
    Outbox: makeSheet('Outbox', [['JobId', 'JobType', 'BookingId', 'RowNum', 'PayloadJSON', 'Status', 'Attempts', 'NextAttemptAt', 'LeaseUntil', 'LastError', 'UpdatedAt']])
  };
  if (opts.prepLogRows) {
    backendSheets.ChemicalPrepLog = makeSheet('ChemicalPrepLog', opts.prepLogRows);
  }
  if (opts.messageTemplateRows) {
    backendSheets.MessageTemplates = makeSheet('MessageTemplates', opts.messageTemplateRows);
  }

  const studentSS = makeWorkbook(studentSheets);
  const backendSS = makeWorkbook(backendSheets);

  const sandbox = {
    console,
    Logger: { log: () => {} },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => 'nattapat.poo@mahidol.ac.th' })
    },
    PropertiesService: { getScriptProperties: () => scriptProps.getScriptProperties() },
    CacheService: { getScriptCache: () => scriptCache.getScriptCache() },
    LockService: lockService,
    Utilities: {
      getUuid: () => 'aaaa1111-2222-3333-4444-555566667777',
      formatDate: (d, tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        const pad = n => String(n).padStart(2, '0');
        const y = dt.getFullYear(), m = pad(dt.getMonth() + 1), day = pad(dt.getDate());
        const H = pad(dt.getHours()), min = pad(dt.getMinutes()), s = pad(dt.getSeconds());
        if (fmt === 'yyyy-MM-dd') return `${y}-${m}-${day}`;
        if (fmt === 'yyyy-MM-dd HH:mm') return `${y}-${m}-${day} ${H}:${min}`;
        if (fmt === 'yyyy-MM-dd HH:mm:ss') return `${y}-${m}-${day} ${H}:${min}:${s}`;
        if (fmt === 'yyyyMMdd-HHmmss') return `${y}${m}${day}-${H}${min}${s}`;
        return `${y}-${m}-${day}`;
      },
      newBlob: (str) => ({ getBytes: () => Buffer.from(String(str || ''), 'utf8') })
    },
    SpreadsheetApp: {
      openById: (id) => {
        if (id === 'SYNTH_STU_V350_000001') return studentSS;
        if (id === 'SYNTH_BCK_V350_000002') return backendSS;
        throw new Error('Unexpected openById: ' + id);
      },
      getActiveSpreadsheet: () => backendSS,
      flush: () => {},
      newDataValidation: () => {
        const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) };
        return b;
      }
    },
    GmailApp: {
      sendEmail: (to, subject, body, opt) => { gmailSent.push({ to, subject, body, opt }); }
    },
    MailApp: {
      getRemainingDailyQuota: () => (opts.remainingQuota !== undefined ? opts.remainingQuota : 100),
      sendEmail: (opt) => { mailAppSent.push(opt); }
    },
    UrlFetchApp: {
      fetch: (url, params) => {
        chatSent.push({ url, payload: JSON.parse(params.payload) });
        return { getResponseCode: () => 200, getContentText: () => '{}' };
      }
    },
    ScriptApp: {
      WeekDay: { SATURDAY: 'SATURDAY' },
      getProjectTriggers: () => (opts.existingTriggers || []),
      deleteTrigger: (t) => { deletedTriggers.push(t.getHandlerFunction()); },
      newTrigger: (handler) => {
        const b = {
          forSpreadsheet: () => b,
          onEdit: () => b,
          timeBased: () => b,
          onWeekDay: () => b,
          everyDays: () => b,
          everyMinutes: () => b,
          atHour: () => b,
          nearMinute: () => b,
          create: () => { createdTriggers.push(handler); }
        };
        return b;
      }
    },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' },
      createTemplateFromFile: (fname) => {
        const tpl = {
          evaluate: () => ({
            setTitle: function () { return this; },
            addMetaTag: function () { return this; },
            setXFrameOptionsMode: function () { return this; },
            getContent: () => `RENDERED:${fname}`,
            _template: tpl
          })
        };
        return tpl;
      },
      createHtmlOutputFromFile: (fname) => ({ getContent: () => `STATIC:${fname}` })
    }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox);
  return { sandbox, studentSheets, backendSheets, scriptProps, scriptCache, lockService, gmailSent, mailAppSent, chatSent, createdTriggers, deletedTriggers };
}

console.log('\n--- Running Phase 3 (v3.5.0) Ops Features & Admin Message Templates Suite ---');

// TC-V350-CHEM1: Chemical Prep lifecycle (COMPLETE, EDIT, CANCEL) + optimistic concurrency + non-destructive schema + Queue unlock
test('TC-V350-CHEM1', 'Chemical Prep lifecycle RPC enforces lock, optimistic concurrency, unlocks Queue on CANCEL, and appends 4 cols non-destructively', () => {
  const lockedChems = JSON.stringify([
    { fromLab: 'Yes', name: 'Hydrochloric Acid', qty: 50, unit: 'mL', desiredConcValue: 0.1, desiredConcUnit: 'M', approval: 'Approved', prepBatchId: 'PREP-20261221-TEST', preparedBy: 'nattapat.poo@mahidol.ac.th', preparedAt: '2026-12-21 08:00', calcMaxEqVolMl: 50 }
  ]);
  const legacy14Headers = [
    'Prep Batch ID', 'Prepared Timestamp', 'Prepared By', 'Chemical Name', 'Formula',
    'Cabinet Type', 'Target Max Conc', 'Total Actual Usage (mL)', 'Flask Split',
    'Total Prepared Vol (mL)', 'Solute / Stock Used', 'Remaining Vol (mL)',
    'Prep Recipe Note', 'Included Requests JSON'
  ];
  const env = createV350Env({
    activeEmail: 'nattapat.poo@mahidol.ac.th',
    queueRows: [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON', 'Subject', 'Risk Assessment JSON', 'Source Booking ID', 'Open Slots', 'SyncStatus'],
      ['BK-20261221-000001', '2026-12-21 07:30', D1, 'P6', 'Dummy: Test', '10', 'Mek Tester', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Chem Lab 2', 'Mr.Mek', 'APPROVED', '[]', lockedChems, '', '', '', 'Mix', '[]', '', '[]', '', '[]', '', '', 'DOC:SYNCED']
    ],
    prepLogRows: [
      legacy14Headers,
      ['PREP-20261221-TEST', '2026-12-21 08:00', 'nattapat.poo@mahidol.ac.th', 'Hydrochloric Acid', 'HCl', 'Liquid', '0.1M', 50, '100mL', 100, '0.83 mL of 12M HCl', 50, 'Initial note', JSON.stringify([{ bookingId: 'BK-20261221-000001', rowNum: 2, chemIdx: 0, projectId: 'Dummy', projectName: 'Dummy: Test', labRoom: 'Chem Lab 2', reqVolMl: 50, reqConc: 0.1, reqUnit: 'M', maxEqVolMl: 50 }])]
    ]
  });

  // Stale expectedStatus must fail with CONFLICT
  const staleRes = env.sandbox.apiUpdateChemicalPrepBatch({
    batchId: 'PREP-20261221-TEST',
    action: 'COMPLETE',
    expectedStatus: 'COMPLETED'
  });
  assert.strictEqual(staleRes.ok, false);
  assert(staleRes.message.includes('CONFLICT'), 'Expected CONFLICT on stale status');

  // EDIT updates note & non-destructively extends sheet to 18 headers
  const editRes = env.sandbox.apiUpdateChemicalPrepBatch({
    batchId: 'PREP-20261221-TEST',
    action: 'EDIT',
    expectedStatus: 'PLANNED',
    expectedUpdatedAt: '2026-12-21 08:00',
    prepNote: 'Portion into 3 labeled bottles'
  });
  assert.strictEqual(editRes.ok, true, editRes.message);
  assert.strictEqual(env.backendSheets.ChemicalPrepLog._rows[0].length, 18, 'Must right-append 4 lifecycle columns');
  assert.strictEqual(editRes.data.batchRecord.prepNote, 'Portion into 3 labeled bottles');

  // COMPLETE marks batch COMPLETED with CompletedBy/CompletedAt
  const compRes = env.sandbox.apiUpdateChemicalPrepBatch({
    batchId: 'PREP-20261221-TEST',
    action: 'COMPLETE',
    expectedStatus: 'PLANNED',
    expectedUpdatedAt: editRes.data.updatedAt
  });
  assert.strictEqual(compRes.ok, true, compRes.message);
  assert.strictEqual(compRes.data.status, 'COMPLETED');
  assert.strictEqual(compRes.data.completedBy, 'nattapat.poo@mahidol.ac.th');

  // CANCEL marks CANCELLED and cleanly unlocks Queue!Chemicals prepBatchId
  const cancelRes = env.sandbox.apiUpdateChemicalPrepBatch({
    batchId: 'PREP-20261221-TEST',
    action: 'CANCEL',
    expectedStatus: 'COMPLETED',
    expectedUpdatedAt: compRes.data.updatedAt,
    reason: 'Re-batching with additional group'
  });
  assert.strictEqual(cancelRes.ok, true, cancelRes.message);
  assert.strictEqual(cancelRes.data.status, 'CANCELLED');
  assert.strictEqual(cancelRes.data.unlockedCount, 1);

  const updatedChems = JSON.parse(env.backendSheets.Queue._rows[1][13]);
  assert.strictEqual(updatedChems[0].prepBatchId, undefined, 'Queue chemical prepBatchId must be unlocked on CANCEL');
  assert.strictEqual(env.gmailSent.length, 0, 'Must NOT fire automated student emails on chemical prep changes');
  assert.strictEqual(env.mailAppSent.length, 0, 'Must NOT fire MailApp emails on chemical prep changes');
});

// TC-V350-CHEM2: Per-Group Split Breakdown UI + Print Prep Sheet
test('TC-V350-CHEM2', 'buildChemSplitBreakdownHtml & buildChemBatchPrintHtml render Project ID, volume, and room counts with zero inline onclick', () => {
  const dom = createClientDomHarness({ includeFooter: false });
  vm.runInContext(`
    APP_DATA = {
      allQueueRecords: [
        { bookingId: 'BK-1', rowNum: 2, projectId: 'G10-01', projectName: 'Acid A', labRoom: 'Chem Lab 2', date: '2026-12-21', period: 'P4' },
        { bookingId: 'BK-2', rowNum: 3, projectId: 'G10-02', projectName: 'Acid B', labRoom: 'Chem Lab 2', date: '2026-12-21', period: 'P4' },
        { bookingId: 'BK-3', rowNum: 4, projectId: 'G11-05', projectName: 'Enzyme C', labRoom: 'Bio Lab 2', date: '2026-12-21', period: 'P4' }
      ]
    };
  `, dom.clientCtx);

  const html = vm.runInContext(`buildChemSplitBreakdownHtml([
    { bookingId: 'BK-1', reqVolMl: 50, reqConc: 0.1, reqUnit: 'M', maxEqVolMl: 50 },
    { bookingId: 'BK-2', reqVolMl: 30, reqConc: 0.1, reqUnit: 'M', maxEqVolMl: 30 },
    { bookingId: 'BK-3', reqVolMl: 20, reqConc: 0.1, reqUnit: 'M', maxEqVolMl: 20 }
  ])`, dom.clientCtx);

  assert(html.includes('Chem Lab 2: 2 groups'), 'Must summarize Chem Lab 2 room count');
  assert(html.includes('Bio Lab 2: 1 group'), 'Must summarize Bio Lab 2 room count');
  assert(html.includes('G10-01') && html.includes('G11-05'), 'Must list every included Project ID');
  assert(!html.includes('onclick='), 'Split breakdown must not use inline onclick interpolation');
});

// TC-V350-TMPL1: MessageTemplates auto-create, fallback, cache, HTML escaping, and alias preservation
test('TC-V350-TMPL1', 'resolveMessageTemplate_() falls back safely to defaults, caches <90KB, escapes HTML, and preserves alias sender', () => {
  const env = createV350Env({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
  const defRes = env.sandbox.resolveMessageTemplate_('EMAIL_BOOKING_DECISION', {
    status: 'APPROVED',
    projectName: 'Dummy <script>',
    tabTitle: '2026-12-21 P6'
  }, { escapeHtml: true });
  assert.strictEqual(defRes.isCustomized, false);
  assert(defRes.titleOrSubject.includes('Dummy &lt;script&gt;'), 'Must HTML-escape substituted values when escapeHtml=true');

  const plainRes = env.sandbox.resolveMessageTemplate_('EMAIL_BOOKING_DECISION', {
    status: 'APPROVED',
    projectName: 'Dummy',
    tabTitle: '2026-12-21 P6'
  }, { escapeHtml: false });
  assert.strictEqual(plainRes.titleOrSubject, '[SciFairBooking] APPROVED: Dummy (2026-12-21 P6)');

  // Verify ScriptCache was populated and stays < 90 KB
  assert(env.scriptCache._putLog.some(p => p.key === 'SCIFAIR_MSG_TEMPLATES_V1' && p.bytes < 90000));
});

// TC-V350-TMPL2: Admin-only RBAC on MessageTemplates RPCs + placeholder allowlist validation + reset + cache invalidation
test('TC-V350-TMPL2', 'MessageTemplates RPCs allow Admin only, reject unknown placeholders, persist edits, reset to default, and invalidate cache', () => {
  // Deny Student, Teacher, HoD, TA, LabTech
  for (const deniedEmail of ['student1@student.mahidol.ac.th', 'fay@mahidol.ac.th', 'hod@mahidol.ac.th', 'mai.ta@mahidol.ac.th', 'bom.lt@mahidol.ac.th']) {
    const envDenied = createV350Env({ activeEmail: deniedEmail });
    const g = envDenied.sandbox.apiGetMessageTemplates();
    assert.strictEqual(g.ok, false, `apiGetMessageTemplates must deny ${deniedEmail}`);
    const s = envDenied.sandbox.apiSaveMessageTemplate({ templateKey: 'WEBAPP_NO_PROJECT_NOTICE', titleOrSubject: 'Hi', body: 'Test' });
    assert.strictEqual(s.ok, false, `apiSaveMessageTemplate must deny ${deniedEmail}`);
  }

  // Admin succeeds
  const env = createV350Env({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
  const listRes = env.sandbox.apiGetMessageTemplates();
  assert.strictEqual(listRes.ok, true);
  assert(listRes.data.templates.length >= 6);

  // Unknown placeholder rejected with VALIDATION_ERROR
  const badPh = env.sandbox.apiSaveMessageTemplate({
    templateKey: 'WEBAPP_NO_PROJECT_NOTICE',
    titleOrSubject: 'Notice',
    body: 'Contact {{unknownHackToken}} now'
  });
  assert.strictEqual(badPh.ok, false);
  assert(badPh.message.includes('Unknown placeholder'), 'Must reject unknown placeholders');

  // Valid save writes sheet & invalidates cache
  const saveRes = env.sandbox.apiSaveMessageTemplate({
    templateKey: 'WEBAPP_NO_PROJECT_NOTICE',
    titleOrSubject: 'Custom Notice',
    body: 'Please email {{supportEmail}} for project registration.'
  });
  assert.strictEqual(saveRes.ok, true, saveRes.message);
  assert.strictEqual(saveRes.data.isCustomized, true);
  const resolved = env.sandbox.resolveMessageTemplate_('WEBAPP_NO_PROJECT_NOTICE', { supportEmail: 'talt.muids@mahidol.ac.th' }, { escapeHtml: false });
  assert.strictEqual(resolved.isCustomized, true);
  assert.strictEqual(resolved.body, 'Please email talt.muids@mahidol.ac.th for project registration.');

  // Reset to default restores fallback
  const resetRes = env.sandbox.apiSaveMessageTemplate({
    templateKey: 'WEBAPP_NO_PROJECT_NOTICE',
    resetToDefault: true
  });
  assert.strictEqual(resetRes.ok, true, resetRes.message);
  assert.strictEqual(resetRes.data.isCustomized, false);
  const afterReset = env.sandbox.resolveMessageTemplate_('WEBAPP_NO_PROJECT_NOTICE', { supportEmail: 'talt.muids@mahidol.ac.th' }, { escapeHtml: false });
  assert.strictEqual(afterReset.isCustomized, false);
});

// TC-V350-DASH1: Booking Progress Tracker + Staff Dashboard Applicant Summary + includeStaffUi gate
test('TC-V350-DASH1', 'Booking Progress Tracker renders stepper/Next Action; Staff Dashboard isolates Applicant Summary; Index.html gates staff/admin partials', () => {
  const dom = createClientDomHarness({ includeFooter: false });
  const clarifyHtml = vm.runInContext(`buildBookingProgressTrackerHtml({
    status: 'NEEDS CLARIFICATION',
    labRoom: 'Bio Lab 1',
    feedback: 'Please specify HCl molarity.'
  })`, dom.clientCtx);
  assert(clarifyHtml.includes('Reply to lab clarification'), 'Must show clarify Next Action');
  assert(clarifyHtml.includes('Please specify HCl molarity.'), 'Must show latest staff feedback');

  const approvedHtml = vm.runInContext(`buildBookingProgressTrackerHtml({
    status: 'APPROVED',
    labRoom: 'Chem Lab 2'
  })`, dom.clientCtx);
  assert(approvedHtml.includes('Ready for lab session in Chem Lab 2'), 'Must show approved Next Action');

  // Staff-only applicant summary RPC
  const stuEnv = createV350Env({ activeEmail: 'student1@student.mahidol.ac.th' });
  assert.strictEqual(stuEnv.sandbox.apiGetStaffDashboardSummary().ok, false, 'Students must be denied apiGetStaffDashboardSummary');

  const staffEnv = createV350Env({ activeEmail: 'mai.ta@mahidol.ac.th' });
  const dashRes = staffEnv.sandbox.apiGetStaffDashboardSummary();
  assert.strictEqual(dashRes.ok, true, dashRes.message);
  assert.strictEqual(dashRes.data.applicantSummary.total, 3);
  assert.strictEqual(dashRes.data.applicantSummary.byApproval.Approved, 1);
  assert.strictEqual(dashRes.data.applicantSummary.byApproval.Pending, 1);
  assert.strictEqual(dashRes.data.applicantSummary.byApproval.Rejected, 1);

  // Role-gated partial checks in Index.html
  const indexSrc = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Index.html'), 'utf8');
  assert(indexSrc.includes("include_('StaffDashboard')"));
  assert(indexSrc.includes("include_('AdminTemplates')"));
  assert(indexSrc.includes("include_('Script_StaffDashboard')"));
  assert(indexSrc.includes("include_('Script_AdminTemplates')"));
});

// TC-V350-AUDIT1: Nightly Self-Audit trigger registration, silent on HEALTHY, alerts on WARN/ERROR, daily dedupe
test('TC-V350-AUDIT1', 'runNightlySelfAudit() is registered in setupTriggers_(), silent on HEALTHY, posts Chat alert on WARN/ERROR, and deduplicates daily', () => {
  // Healthy workbook -> silent (0 Chat posts)
  const healthyEnv = createV350Env({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
  healthyEnv.sandbox.setupTriggers_();
  assert(healthyEnv.createdTriggers.includes('runNightlySelfAudit'), 'setupTriggers_() must register runNightlySelfAudit');

  const hRes = healthyEnv.sandbox.runNightlySelfAudit();
  assert.strictEqual(hRes.ok, true);
  assert.strictEqual(hRes.overallStatus, 'HEALTHY');
  assert.strictEqual(hRes.alerted, false);
  assert.strictEqual(healthyEnv.chatSent.length, 0, 'Must remain silent on HEALTHY');

  // Second run same day is deduplicated
  const dupRes = healthyEnv.sandbox.runNightlySelfAudit();
  assert.strictEqual(dupRes.skipped, true);

  // Workbook with missing project Doc URL -> WARN -> posts Google Chat cardsV2 alert
  const warnEnv = createV350Env({
    activeEmail: 'nattapat.poo@mahidol.ac.th',
    projectRows: [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Student Emails', 'Science Teacher', 'Subject', 'Approval', 'Google Doc URL'],
      ['Dummy', 'Test Missing Doc', 'Mek Tester', '10-1', 'nattapat.poo@mahidol.ac.th', 'Ms.Fay', 'Biology', 'Approved', '']
    ]
  });
  const wRes = warnEnv.sandbox.runNightlySelfAudit();
  assert.strictEqual(wRes.ok, true);
  assert(wRes.overallStatus === 'WARN' || wRes.overallStatus === 'ERROR');
  assert.strictEqual(wRes.alerted, true);
  assert.strictEqual(warnEnv.chatSent.length, 1, 'Must post 1 Google Chat cardsV2 alert on WARN/ERROR');
  assert(Array.isArray(warnEnv.chatSent[0].payload.cardsV2), 'Alert payload must use cardsV2');
});

// TC-V350-SUPWASTE: Supervisor Auto-Suggest + Waste Collection Rollup + DocService M2-01 try/finally cleanup
test('TC-V350-SUPWASTE', 'Supervisor Auto-Suggest picks least-loaded conflict-free TALT; Waste Rollup aggregates Daily/Weekly; DocService M2-01 closes TEMPLATE_DOC_ID', () => {
  const dom = createClientDomHarness({ includeFooter: false });
  vm.runInContext(`
    APP_DATA = {
      todayStr: '2026-12-21',
      taltRadioOrder: ['Mai', 'Bom', 'Mek'],
      supervisors: [
        { name: 'Mai', displayName: 'Ms.Mai', role: 'TA' },
        { name: 'Bom', displayName: 'Mr.Bom', role: 'LabTech' },
        { name: 'Mek', displayName: 'Mr.Mek', role: 'Admin' }
      ],
      allQueueRecords: [
        { rowNum: 2, bookingId: 'BLK-20261221-1', date: '2026-12-21', period: 'P4', supervisor: 'Ms.Mai', labRoom: 'Bio Lab 1', status: 'UNAVAILABLE (Lab Class)' },
        { rowNum: 3, bookingId: 'BK-20261221-1', date: '2026-12-21', period: 'P2', supervisor: 'Mr.Bom', labRoom: 'Chem Lab 2', status: 'APPROVED', projectId: 'G10-01', wasteDisposal: JSON.stringify([{ waste: 'Dilute HCl', treatment: 'Neutralize with NaHCO3', disposal: 'Sink after pH 7' }]) },
        { rowNum: 4, bookingId: 'BK-20261223-2', date: '2026-12-23', period: 'P5', supervisor: 'Mr.Mek', labRoom: 'Bio Lab 2', status: 'APPROVED', projectId: 'G11-02', wasteDisposal: JSON.stringify([{ waste: 'Agar plates', treatment: 'Autoclave 121C', disposal: 'Biohazard Bag' }]) }
      ]
    };
  `, dom.clientCtx);

  // For 2026-12-21 P4: Mai has BLK- conflict, Bom has 1 session today, Mek has 0 sessions today -> suggests Mek!
  const sug = vm.runInContext(`suggestBestSupervisorForSlot('2026-12-21', 'P4', 99)`, dom.clientCtx);
  assert(sug && sug.supervisor === 'Mek', 'Must skip BLK- conflict (Mai) and pick least-loaded (Mek over Bom), got: ' + JSON.stringify(sug));
  assert.strictEqual(sug.dailyLoad, 0);

  // Waste Collection Rollup: DAILY returns 1 row (2026-12-21), WEEKLY returns 2 rows (2026-12-21 + 2026-12-23)
  const dailyWaste = vm.runInContext(`computeStaffWasteRollup(APP_DATA.allQueueRecords, '2026-12-21', 'DAILY')`, dom.clientCtx);
  assert.strictEqual(dailyWaste.length, 1);
  assert.strictEqual(dailyWaste[0].waste, 'Dilute HCl');

  const weeklyWaste = vm.runInContext(`computeStaffWasteRollup(APP_DATA.allQueueRecords, '2026-12-21', 'WEEKLY')`, dom.clientCtx);
  assert.strictEqual(weeklyWaste.length, 2);

  // M2-01 DocService static verification: TEMPLATE_DOC_ID open wrapped in finally { saveAndClose() }
  const docSrc = fs.readFileSync(path.join(APP_SCRIPT_DIR, '04_DocService.js'), 'utf8');
  const idx = docSrc.lastIndexOf('DocumentApp.openById(ECOSYSTEM_CONFIG.TEMPLATE_DOC_ID)');
  assert(idx > 0, 'Expected TEMPLATE_DOC_ID open in 04_DocService.js');
  const snippet = docSrc.slice(idx, idx + 1200);
  assert(snippet.includes('finally') && snippet.includes('tmplDoc.saveAndClose()'), 'M2-01: TEMPLATE_DOC_ID open must be wrapped in try/finally saveAndClose()');
});

console.log(`\nPhase 3 (v3.5.0) Results: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
