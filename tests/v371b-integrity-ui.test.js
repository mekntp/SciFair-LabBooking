/**
 * @file tests/v371b-integrity-ui.test.js
 * @purpose Offline Data Integrity, TOCTOU & Live v3.7.0 UI Regression Suite for Batch 2 (v3.7.1b):
 *   - TC-V371B-01: Read-only apiGetInitialAppData(), bookingId-verified expireStaleClarificationRows_(),
 *                  row-shift recovery in finalizeOutboxJob_(), Student!Temp snapshot restore, weekly report +07:00
 *   - TC-V371B-02: syncBookingDocTab_() tagged errors (DOC_URL_INVALID / DOC_TAB_NOT_FOUND), DOC_CREATE reuse/orphan cleanup,
 *                  apiSubmitStudentBooking() Doc URL preflight, sendDailyTaltDigest() fail-safe DIGEST_LAST_SENT_DATE
 *   - TC-V371B-03: Mandatory bookingId in apiSubmitChemicalPrepBatch() & client submitChemicalPrepBatchFor(),
 *                  COMPLETED -> COMPLETED guard in apiUpdateChemicalPrepBatch()
 *   - TC-V371B-04: Stock & room-cap enforcement in apiProcessTaltDecision()/apiUpdateBookingFromLog(),
 *                  apiBlockLabClassSlots() Wed P8 normalization, apiStudentUpdateBooking() ops persistence, excludeRowNum
 *   - TC-V371B-05: Duplicate-row stock double-spend guard in assertItemsCategoryStock_() & per-category JSON isolation
 *   - TC-V371B-06: Fail-closed normalizeEquipmentConditionStatus_(), parseMinGradeMeta_(), isDateInMaintenanceWindow_()
 *   - TC-V371B-07: Dynamic getActiveLabRooms_(cfg)/getActiveLabClassSubjects_(cfg) & dynamic DailyView room headers + a11y
 *   - TC-V371B-08: Moved buildClarifyHistoryRowsHtml in Script_State.html, #blockWeekGrid subgrid fix, Wed P8 label,
 *                  student edit date/period injection & self-held stock, template overwrite confirmation
 *   - TC-V371B-09: sanitizeRawDocUrl() preserves '&', safeDocUrl() escapes HTML, stripRevisionHash()/formatActorTimestampMeta()
 *   - TC-V371B-10: Staff edit strict validation, printDayOfPrepSheet reuse, AdminCalendar callServer/invalidation/cutoff/selector,
 *                  versioned tutorial key + copy, generic template sample vars + impactReason, Dashboard/Stats/Audit filters, v3.7.1b sync
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const {
  APP_SCRIPT_DIR,
  SYNTH_ADMIN_EMAIL,
  getClientScriptFiles,
  makeSheet,
  makeWorkbook,
  makeScriptPropertiesMock,
  makeScriptCacheMock,
  makeLockServiceMock,
  loadAppScriptFiles,
  createClientDomHarness
} = require('./helpers/gas-sandbox');

const QUEUE_HEADERS = [
  'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails',
  'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON',
  'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal',
  'Student Notes', 'Clarification Log JSON', 'Subject', 'Risk Assessment JSON', 'Source Booking ID',
  'Open Slots', 'SyncStatus'
];

const OUTBOX_HEADERS = [
  'JobId', 'CreatedAt', 'BookingId', 'JobType', 'DedupeKey', 'Status',
  'Attempts', 'NextAttemptAt', 'LockedAt', 'LastError', 'CompletedAt', 'PayloadJson'
];

const BOOKING_OPS_HEADERS = [
  'BookingId', 'PrepStatus', 'PrepBy', 'PrepAt', 'CheckInAt', 'CheckInBy',
  'CheckOutAt', 'CheckOutBy', 'WasteClearedAt', 'WasteClearedBy', 'Incidents',
  'DayOfNotes', 'SessionGroup', 'OvernightHold', 'UpdatedAt', 'PrepAssignee',
  'PrepAckBy', 'PrepAckAt', 'SuperviseAckBy', 'SuperviseAckAt'
];

const CHEM_PREP_HEADERS = [
  'Prep Batch ID', 'Prepared At', 'Prepared By', 'Chemical Name', 'Formula', 'Cabinet Type',
  'Target Max Conc', 'Total Usage (mL)', 'Flask Split', 'Total Prepared (mL)',
  'Solute / Stock Used', 'Remaining (mL)', 'Prep Note', 'Included Requests JSON',
  'Status', 'Completed By', 'Completed At', 'Updated At'
];

function createV371bEnv(opts = {}) {
  const activeEmail = opts.activeEmail !== undefined ? opts.activeEmail : SYNTH_ADMIN_EMAIL;
  const effectiveEmail = opts.effectiveEmail !== undefined ? opts.effectiveEmail : SYNTH_ADMIN_EMAIL;
  const logs = [];
  const docDeleteCalls = [];
  const docAddCalls = [];
  let uuidCounter = 0;

  const studentSheets = {
    'Temp': makeSheet('Temp', opts.tempRows || [
      ['Date', 'DayType', 'BellSchedule'],
      ['2026-12-01', 'A', 'Regular'],
      ['2026-12-02', 'B', 'Wed']
    ]),
    'Schedule': makeSheet('Schedule', opts.scheduleRows || [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-12-01', 'A', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P8', '', 'OPEN', '', '', ''],
      ['2026-12-02', 'B', 'Wed', 'P4', '', 'OPEN', '', '', ''],
      ['2026-12-02', 'B', 'Wed', 'P8 (30min)', '', 'OPEN', '', '', '']
    ]),
    'Projects': makeSheet('Projects', opts.projectRows || [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Student Emails', 'Science Teacher', 'Subject', 'Approval', 'Google Doc URL'],
      ['Dummy', 'Test', 'Alice, Bob', '1001', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Biology', 'Approved', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit'],
      ['G11-02', 'No Doc Project', 'Cara', '1102', 'student2@student.mahidol.edu', 'Mr.Turner', 'Chemistry', 'Approved', '']
    ]),
    'Supervisors': makeSheet('Supervisors', opts.supervisorRows || [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', SYNTH_ADMIN_EMAIL, 'Mr.'],
      ['Mai', 'TA', 'ta1@mahidol.ac.th', 'Ms.'],
      ['Fay', 'Teacher', 'fay@mahidol.ac.th', 'Ms.']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', opts.inventoryRows || [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes', 'Min Grade', 'Max Conc Value', 'Max Conc Unit', 'Cabinet Type', 'Molar Mass', 'Stock Conc', 'Formula'],
      ['Equipment', 'Hotplate', 'Electrical', 5, 'pcs', '', '', '', '', '', '', '', ''],
      ['Equipment', 'Beaker 100mL', 'Glassware', 10, 'pcs', '', '', '', '', '', '', '', ''],
      ['Chemical', 'Sodium Hydroxide', 'Base', 500, 'mL', '', '10', 2, 'M', 'Solid', 40, '', 'NaOH']
    ])
  };

  const backendSheets = {
    'Config': makeSheet('Config', opts.configRows || [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.7.1b', 'STRING', 'Active version', '2026-12-22 21:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Lead time', ''],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', 'Lead lock', ''],
      ['MAX_PROJECTS_PER_ROOM', '2', 'NUMBER', 'Cap', ''],
      ['LAB_ROOMS', 'Chem Lab 2,Bio Lab 1,Bio Lab 2', 'COMMA_LIST', 'Rooms', ''],
      ['LAB_CLASS_SUBJECTS', 'Biology,Chemistry,Physics', 'COMMA_LIST', 'Subjects', '']
    ]),
    'Queue': makeSheet('Queue', opts.queueRows || [QUEUE_HEADERS]),
    'Logs': makeSheet('Logs', opts.logsRows || [
      ['Log Timestamp', 'Reviewer', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action', 'Lab Room', 'Supervisor', 'Feedback', 'Booking Tab URL', 'Booking Tab']
    ]),
    'Stats': makeSheet('Stats', [['Timestamp', 'UserEmail', 'UserRole', 'EventType', 'Module', 'Details']]),
    'Outbox': makeSheet('Outbox', opts.outboxRows || [OUTBOX_HEADERS]),
    'BookingOps': makeSheet('BookingOps', opts.bookingOpsRows || [BOOKING_OPS_HEADERS]),
    'ChemicalPrepLog': makeSheet('ChemicalPrepLog', opts.chemPrepRows || [CHEM_PREP_HEADERS])
  };

  const studentWB = makeWorkbook(studentSheets);
  const backendWB = makeWorkbook(backendSheets);
  const propsMock = makeScriptPropertiesMock(Object.assign({
    STUDENT_SHEET_ID: 'STUDENT_ID',
    BACKEND_SHEET_ID: 'BACKEND_ID',
    TEMPLATE_DOC_ID: 'TEMPLATE_ID',
    ADMIN_GATEWAY_PIN: '2026',
    SUPERADMIN_EMAIL: SYNTH_ADMIN_EMAIL
  }, opts.scriptProps || {}));
  const cacheMock = makeScriptCacheMock();
  const lockMock = makeLockServiceMock();

  const mockTabs = opts.docTabs || [
    { id: 't.tab1', title: 'Overview', text: 'Project Overview' },
    { id: 't.existing', title: '2026-12-01 P4', text: 'Booking ID: SCB-REUSE-01' }
  ];

  const makeMockBody = (tabObj) => ({
    getText: () => String(tabObj.text || ''),
    getNumChildren: () => 0,
    getTables: () => [],
    getParagraphs: () => [],
    replaceText: () => {}
  });

  const makeMockTab = (tabObj) => ({
    getId: () => tabObj.id,
    getTitle: () => tabObj.title,
    asDocumentTab: () => ({
      getBody: () => makeMockBody(tabObj),
      getNamedRanges: () => []
    })
  });

  const sandbox = {
    SpreadsheetApp: {
      openById: (id) => {
        if (id === 'STUDENT_ID') return studentWB;
        if (id === 'BACKEND_ID') return backendWB;
        throw new Error('Unknown spreadsheet: ' + id);
      },
      flush: () => {},
      newDataValidation: () => {
        const builder = {
          requireValueInList: () => builder,
          setAllowInvalid: () => builder,
          build: () => ({})
        };
        return builder;
      }
    },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'P', TABLE: 'T', LIST_ITEM: 'L' },
      openById: (docId) => {
        if (opts.docOpenThrowsOnId && docId === opts.docOpenThrowsOnId) {
          throw new Error('Simulated DocumentApp open failure');
        }
        return {
          getTabs: () => mockTabs.map(makeMockTab),
          getTab: (tid) => {
            const m = mockTabs.find(t => t.id === tid);
            return m ? makeMockTab(m) : null;
          },
          saveAndClose: () => {}
        };
      }
    },
    Docs: {
      Documents: {
        batchUpdate: (req, docId) => {
          const r0 = req && req.requests && req.requests[0];
          if (r0 && r0.addDocumentTab) {
            docAddCalls.push({ docId, title: r0.addDocumentTab.tabProperties.title });
            return { replies: [{ addDocumentTab: { tabProperties: { tabId: 't.neworphan1' } } }] };
          }
          if (r0 && r0.deleteTab) {
            docDeleteCalls.push({ docId, tabId: r0.deleteTab.tabId });
            return { replies: [{}] };
          }
          return { replies: [{}] };
        }
      }
    },
    DriveApp: { getFileById: () => ({ addEditor: () => {} }) },
    MailApp: {
      getRemainingDailyQuota: () => 100,
      sendEmail: (arg) => {
        if (opts.failMail) throw new Error('Simulated MailApp quota error');
      }
    },
    GmailApp: {
      sendEmail: () => {
        if (opts.failMail) throw new Error('Simulated GmailApp alias error');
      }
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => effectiveEmail })
    },
    PropertiesService: propsMock,
    CacheService: cacheMock,
    LockService: lockMock,
    Utilities: {
      formatDate: (d, tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        const bkk = new Date(dt.getTime() + 7 * 3600000);
        const pad = (n) => String(n).padStart(2, '0');
        const yyyy = bkk.getUTCFullYear();
        const MM = pad(bkk.getUTCMonth() + 1);
        const dd = pad(bkk.getUTCDate());
        const HH = pad(bkk.getUTCHours());
        const mm = pad(bkk.getUTCMinutes());
        const ss = pad(bkk.getUTCSeconds());
        if (fmt === 'yyyy-MM-dd') return `${yyyy}-${MM}-${dd}`;
        if (fmt === 'yyyy-MM-dd HH:mm') return `${yyyy}-${MM}-${dd} ${HH}:${mm}`;
        if (fmt === 'yyyy-MM-dd HH:mm:ss') return `${yyyy}-${MM}-${dd} ${HH}:${mm}:${ss}`;
        if (fmt === 'yyyyMMdd-HHmmss') return `${yyyy}${MM}${dd}-${HH}${mm}${ss}`;
        if (fmt === 'yyyyMMdd-HHmm') return `${yyyy}${MM}${dd}-${HH}${mm}`;
        if (fmt === 'HH') return HH;
        return `${yyyy}-${MM}-${dd}`;
      },
      getUuid: () => `uuid-${++uuidCounter}-abcd-ef01`,
      sleep: () => {},
      computeDigest: (alg, str) => Array.from(Buffer.from(String(str || ''), 'utf8')).slice(0, 16),
      DigestAlgorithm: { SHA_256: 'SHA_256' }
    },
    Logger: { log: (msg) => logs.push(String(msg)) }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox);

  return { sandbox, studentSheets, backendSheets, propsMock, cacheMock, lockMock, logs, docDeleteCalls, docAddCalls };
}

const results = [];
function test(id, desc, fn) {
  try {
    fn();
    results.push({ id, passed: true });
    console.log(`PASS [${id}]: ${desc}`);
  } catch (err) {
    results.push({ id, passed: false, error: err });
    console.error(`FAIL [${id}]: ${desc}\n  -> ${err && err.stack ? err.stack : err}`);
  }
}

// TC-V371B-01: Read-only apiGetInitialAppData, TOCTOU-safe expireStaleClarificationRows_, Outbox shift recovery, Temp snapshot, Weekly Report +07:00
test('TC-V371B-01', 'apiGetInitialAppData is read-only; expireStaleClarificationRows_ verifies bookingId under lock; finalizeOutboxJob_ recovers shifted jobId; Temp snapshot restores on failure; weekly report validates date with +07:00', () => {
  const pastRow = [
    'SCB-OLD-01', '2026-10-01 08:00', '2026-10-05', 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th',
    'Ms.Fay', '', '', 'NEEDS CLARIFICATION', '[]', '[]', '', 'Check qty', '2026-10-05 P4', 'Proc', 'Waste', '', '[]', '', '[]', '', '', ''
  ];
  const env = createV371bEnv({ queueRows: [QUEUE_HEADERS, pastRow.slice()] });
  const initRes = env.sandbox.apiGetInitialAppData();
  assert.strictEqual(initRes.ok, true, initRes.message);
  assert.strictEqual(env.backendSheets.Queue._rows[1][11], 'NEEDS CLARIFICATION', 'apiGetInitialAppData must NOT mutate Queue status');

  // Simulate row shift between pre-scan and inside lock
  const origWithLock = env.sandbox.withScriptLock_;
  let shiftedOnce = false;
  env.sandbox.withScriptLock_ = (ms, fn) => {
    if (!shiftedOnce) {
      shiftedOnce = true;
      // Insert a new future row at index 1 (row 2), pushing SCB-OLD-01 to index 2 (row 3)
      const inserted = [
        'SCB-NEW-99', '2026-12-20 08:00', '2026-12-28', 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th',
        'Ms.Fay', '', '', 'NEEDS CLARIFICATION', '[]', '[]', '', 'Future', '2026-12-28 P4', 'Proc', 'Waste', '', '[]', '', '[]', '', '', ''
      ];
      env.backendSheets.Queue._rows.splice(1, 0, inserted);
    }
    return origWithLock(ms, fn);
  };
  const expired = env.sandbox.expireStaleClarificationRows_(env.sandbox.getBackendSS_(), '2026-12-22');
  assert.strictEqual(expired, 1);
  assert.strictEqual(env.backendSheets.Queue._rows[1][0], 'SCB-NEW-99');
  assert.strictEqual(env.backendSheets.Queue._rows[1][11], 'NEEDS CLARIFICATION', 'Shifted future row must NOT be expired');
  assert.strictEqual(env.backendSheets.Queue._rows[2][0], 'SCB-OLD-01');
  assert.strictEqual(env.backendSheets.Queue._rows[2][11], 'EXPIRED', 'Original stale bookingId must be resolved and expired at its shifted row');

  // finalizeOutboxJob_ recovers shifted jobId
  const outEnv = createV371bEnv({
    outboxRows: [
      OUTBOX_HEADERS,
      ['J-SHIFTED', '2026-12-22T00:00:00Z', 'SCB-1', 'DOC_SYNC', 'K1', 'RUNNING', 1, '', '', '', '', '{}']
    ]
  });
  // Claimed at rowNum 3, but earlier row was deleted so J-SHIFTED is now at row 2
  const fin = outEnv.sandbox.finalizeOutboxJob_(outEnv.sandbox.getBackendSS_(), { rowNum: 3, jobId: 'J-SHIFTED', attempts: 1 }, { ok: true }, Date.now());
  assert.strictEqual(fin.status, 'DONE', 'finalizeOutboxJob_ must recover shifted jobId instead of returning STALE');
  assert.strictEqual(outEnv.backendSheets.Outbox._rows[1][5], 'DONE');

  // applyAcademicCalendarChanges_ restores Student!Temp snapshot on mid-way rebuild failure
  const calEnv = createV371bEnv();
  const prevTemp = calEnv.studentSheets.Temp._rows.map(r => r.slice());
  const preview = calEnv.sandbox.previewAcademicCalendarChanges_([
    { date: '2026-12-03', dayType: 'C', bellSchedule: 'Regular' }
  ]);
  calEnv.sandbox.rebuildScheduleGridFromTemp_ = () => { throw new Error('Simulated Schedule rebuild failure'); };
  assert.throws(() => {
    calEnv.sandbox.applyAcademicCalendarChanges_({
      entries: [{ date: '2026-12-03', dayType: 'C', bellSchedule: 'Regular' }],
      resolutions: {},
      expectedPreviewHash: preview.previewHash
    }, SYNTH_ADMIN_EMAIL, { role: 'Admin' });
  }, /Simulated Schedule rebuild failure/);
  assert.deepStrictEqual(calEnv.studentSheets.Temp._rows, prevTemp, 'Student!Temp must be restored from snapshot on failure');

  // apiGetWeeklyReport validates requestedStart via isValidIsoDate_
  const badRep = calEnv.sandbox.apiGetWeeklyReport({ weekStart: '2026-02-30' });
  assert.strictEqual(badRep.ok, false);
  assert(badRep.message.includes('VALIDATION_ERROR'), badRep.message);
  const okRep = calEnv.sandbox.apiGetWeeklyReport({ weekStart: '2026-12-01' });
  assert.strictEqual(okRep.ok, true, okRep.message);
  assert.strictEqual(okRep.data.weekStart, '2026-12-01');
  assert.strictEqual(okRep.data.weekEnd, '2026-12-07');
});

// TC-V371B-02: Doc sync throws tagged errors, DOC_CREATE reuse/orphan cleanup, Doc URL preflight, Digest fail-safe
test('TC-V371B-02', 'syncBookingDocTab_ throws DOC_URL_INVALID/DOC_TAB_NOT_FOUND; DOC_CREATE reuses existing tab & cleans orphan on failure; apiSubmitStudentBooking preflights Doc URL; sendDailyTaltDigest preserves unset date on mail error', () => {
  const env = createV371bEnv();
  assert.throws(() => env.sandbox.syncBookingDocTab_('', { bookingId: 'SCB-1' }), /DOC_URL_INVALID/);
  assert.throws(() => env.sandbox.syncBookingDocTab_('https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit', { bookingId: 'SCB-1' }), /DOC_TAB_NOT_FOUND/);
  assert.throws(() => env.sandbox.syncBookingDocTab_('https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.missing99', { bookingId: 'SCB-1', requireTabId: true }), /DOC_TAB_NOT_FOUND/);

  // appendBookingTabToProjectDoc_ reuses existing tab containing bookingId
  const reused = env.sandbox.appendBookingTabToProjectDoc_('SCB-REUSE-01', {
    docUrl: 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit',
    date: '2026-12-01',
    period: 'P4'
  });
  assert.strictEqual(reused.reused, true);
  assert.strictEqual(reused.tabId, 't.existing');
  assert.strictEqual(env.docAddCalls.length, 0, 'Must not create a duplicate tab when bookingId already exists in Doc');

  // appendBookingTabToProjectDoc_ cleans up newly created orphan tab if lookup fails
  assert.throws(() => {
    env.sandbox.appendBookingTabToProjectDoc_('SCB-NEW-ORPHAN', {
      docUrl: 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit',
      date: '2026-12-01',
      period: 'P4'
    });
  }, /Failed to locate newly created Google Doc tab/);
  assert.strictEqual(env.docDeleteCalls.length, 1, 'Must attempt deleteTab cleanup on orphan tab');
  assert.strictEqual(env.docDeleteCalls[0].tabId, 't.neworphan1');

  // apiSubmitStudentBooking rejects blank/invalid Doc URL
  const stuEnv = createV371bEnv({ activeEmail: 'student2@student.mahidol.edu' });
  const badDocRes = stuEnv.sandbox.apiSubmitStudentBooking({
    projectId: 'G11-02',
    date: '2026-12-01',
    period: 'P4',
    equipment: [],
    chemicals: [],
    procedure: 'Test',
    wasteDisposal: 'Sink'
  });
  assert.strictEqual(badDocRes.ok, false);
  assert(badDocRes.message.includes('VALIDATION_ERROR'), badDocRes.message);

  // sendDailyTaltDigest does not write DIGEST_LAST_SENT_DATE when mail fails
  const bkkNow = new Date(Date.now() + 7 * 3600000);
  const digestToday = `${bkkNow.getUTCFullYear()}-${String(bkkNow.getUTCMonth() + 1).padStart(2, '0')}-${String(bkkNow.getUTCDate()).padStart(2, '0')}`;
  const digestEnv = createV371bEnv({
    failMail: true,
    scheduleRows: [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      [digestToday, 'A', 'Regular', 'P4', '', 'OPEN', '', '', '']
    ],
    queueRows: [
      QUEUE_HEADERS,
      ['SCB-DIG-1', '2026-12-20 08:00', digestToday, 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'APPROVED', '[]', '[]', '', '', '', 'Proc', 'Waste', '', '[]', '', '[]', '', '', '']
    ]
  });
  assert.throws(() => digestEnv.sandbox.sendDailyTaltDigest({ force: true }), /Simulated MailApp quota error/);
  assert.strictEqual(digestEnv.propsMock.getScriptProperties().getProperty('DIGEST_LAST_SENT_DATE'), null, 'DIGEST_LAST_SENT_DATE must not be written when delivery fails');
});

// TC-V371B-03: Chemical prep mandatory bookingId & COMPLETED -> COMPLETED guard
test('TC-V371B-03', 'apiSubmitChemicalPrepBatch requires matching bookingId (CONFLICT_RELOAD on missing/shifted); apiUpdateChemicalPrepBatch preserves completedBy/completedAt on COMPLETED -> COMPLETED', () => {
  const prepQueue = [
    QUEUE_HEADERS,
    [
      'SCB-CHEM-01', '2026-12-01 08:00', '2026-12-01', 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th',
      'Ms.Fay', 'Chem Lab 2', 'Mr.Mek', 'APPROVED', '[]',
      JSON.stringify([{ fromLab: 'Yes', name: 'Sodium Hydroxide', state: 'Liquid', desiredConcValue: 1, desiredConcUnit: 'M', qty: 100, unit: 'mL', approval: 'Approved' }]),
      '', '', '', 'Proc', 'Waste', '', '[]', '', '[]', '', '', ''
    ]
  ];
  const env = createV371bEnv({ queueRows: prepQueue });
  const missingBid = env.sandbox.apiSubmitChemicalPrepBatch({
    chemicalName: 'Sodium Hydroxide',
    requests: [{ rowNum: 2, chemIdx: 0 }]
  });
  assert.strictEqual(missingBid.ok, false);
  assert(missingBid.message.includes('CONFLICT_RELOAD'), missingBid.message);

  const wrongBid = env.sandbox.apiSubmitChemicalPrepBatch({
    chemicalName: 'Sodium Hydroxide',
    requests: [{ rowNum: 2, chemIdx: 0, bookingId: 'SCB-WRONG-99' }]
  });
  assert.strictEqual(wrongBid.ok, false);
  assert(wrongBid.message.includes('CONFLICT_RELOAD'), wrongBid.message);

  const staffHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_StaffWorkflows.html'), 'utf8');
  assert(staffHtml.includes('bookingId: it.bookingId'), 'submitChemicalPrepBatchFor must send bookingId: it.bookingId');

  // COMPLETED -> COMPLETED preserves original completedBy and completedAt
  const compEnv = createV371bEnv({
    activeEmail: 'ta1@mahidol.ac.th',
    chemPrepRows: [
      CHEM_PREP_HEADERS,
      ['PREP-01', '2026-12-01 08:00', SYNTH_ADMIN_EMAIL, 'Sodium Hydroxide', 'NaOH', 'Solid', '2 M', 100, '100mL', 100, '8 g', 0, 'Original note', '[]', 'COMPLETED', SYNTH_ADMIN_EMAIL, '2026-12-01 09:00', '2026-12-01 09:00']
    ]
  });
  const reComp = compEnv.sandbox.apiUpdateChemicalPrepBatch({
    batchId: 'PREP-01',
    action: 'COMPLETE',
    prepNote: 'Added follow-up note'
  });
  assert.strictEqual(reComp.ok, true, reComp.message);
  assert.strictEqual(compEnv.backendSheets.ChemicalPrepLog._rows[1][15], SYNTH_ADMIN_EMAIL, 'completedBy must be preserved on COMPLETED -> COMPLETED');
  assert.strictEqual(compEnv.backendSheets.ChemicalPrepLog._rows[1][16], '2026-12-01 09:00', 'completedAt must be preserved on COMPLETED -> COMPLETED');
});

// TC-V371B-04: Stock & room-cap checks on decision/log edit, Wed P8 block normalization, student ops persistence, excludeRowNum
test('TC-V371B-04', 'apiProcessTaltDecision & apiUpdateBookingFromLog enforce stock/room caps; apiBlockLabClassSlots normalizes Wed P8; apiStudentUpdateBooking persists ops; apiGetAvailableStockForSlot honors excludeRowNum', () => {
  const rowA = [
    'SCB-HOLD-1', '2026-12-01 08:00', '2026-12-01', 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th',
    'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'APPROVED',
    JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 4, approval: 'Approved' }]),
    '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.existing', '', '2026-12-01 P4', 'Proc', 'Waste', '', '[]', '', '[]', '', '', 'DOC:OK'
  ];
  const rowB = [
    'SCB-PEND-2', '2026-12-01 08:10', '2026-12-01', 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th',
    'Ms.Fay', '', '', 'PENDING',
    JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 2, approval: 'Approved' }]),
    '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.existing', '', '2026-12-01 P4', 'Proc', 'Waste', '', '[]', '', '[]', '', '', 'DOC:OK'
  ];
  const env = createV371bEnv({ queueRows: [QUEUE_HEADERS, rowA, rowB] });

  // Total stock of Hotplate = 5; rowA holds 4, so approving rowB with qty 2 must fail stock check
  const decOver = env.sandbox.apiProcessTaltDecision({
    rowNum: 3,
    bookingId: 'SCB-PEND-2',
    status: 'APPROVED',
    labRoom: 'Bio Lab 1',
    supervisor: 'Mek',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 2, approval: 'Approved' }],
    chemicals: []
  });
  assert.strictEqual(decOver.ok, false, 'apiProcessTaltDecision must reject over-stock approval');

  const logOver = env.sandbox.apiUpdateBookingFromLog({
    rowNum: 3,
    bookingId: 'SCB-PEND-2',
    adminPin: '2026',
    status: 'APPROVED',
    labRoom: 'Bio Lab 1',
    supervisor: 'Mek',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 2, approval: 'Approved' }],
    chemicals: []
  });
  assert.strictEqual(logOver.ok, false, 'apiUpdateBookingFromLog must reject over-stock update');

  // Room cap check on apiUpdateBookingFromLog (cap = 2; add a 2nd approved row in Bio Lab 1)
  const capEnv = createV371bEnv({
    queueRows: [
      QUEUE_HEADERS,
      rowA,
      ['SCB-HOLD-2', '2026-12-01 08:05', '2026-12-01', 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Ms.Mai', 'APPROVED', '[]', '[]', '', '', '', 'Proc', 'Waste', '', '[]', '', '[]', '', '', ''],
      ['SCB-PEND-3', '2026-12-01 08:15', '2026-12-01', 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', '', '', 'PENDING', '[]', '[]', '', '', '', 'Proc', 'Waste', '', '[]', '', '[]', '', '', '']
    ]
  });
  const capBlocked = capEnv.sandbox.apiUpdateBookingFromLog({
    rowNum: 4,
    bookingId: 'SCB-PEND-3',
    adminPin: '2026',
    status: 'APPROVED',
    labRoom: 'Bio Lab 1',
    supervisor: 'Mek',
    equipment: [],
    chemicals: []
  });
  assert.strictEqual(capBlocked.ok, false);
  assert(capBlocked.message.includes('capacity'), capBlocked.message);

  // apiBlockLabClassSlots validates date/period and normalizes Wed P8 -> P8 (30min)
  const badBlk = env.sandbox.apiBlockLabClassSlots({
    labRoom: 'Bio Lab 1',
    classTitle: 'Bio 10',
    subject: 'Biology',
    slots: [{ date: '2026-02-30', period: 'P4' }]
  });
  assert.strictEqual(badBlk.ok, false);
  const wedBlk = env.sandbox.apiBlockLabClassSlots({
    labRoom: 'Bio Lab 1',
    classTitle: 'Bio Wed',
    subject: 'Biology',
    slots: [{ date: '2026-12-02', period: 'P8' }]
  });
  assert.strictEqual(wedBlk.ok, true, wedBlk.message);
  const lastQueueRow = env.backendSheets.Queue._rows[env.backendSheets.Queue._rows.length - 1];
  assert.strictEqual(lastQueueRow[3], 'P8 (30min)', 'Wednesday P8 block must normalize to P8 (30min)');

  // apiStudentUpdateBooking persists sessionGroup & overnightHold
  const stuEnv = createV371bEnv({
    activeEmail: 'student1@student.mahidol.ac.th',
    queueRows: [
      QUEUE_HEADERS,
      ['SCB-EDIT-1', '2026-12-01 08:00', '2026-12-01', 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', '', '', 'PENDING', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 3, approval: 'Pending' }]), '[]', '', '', '', 'Old Proc', 'Old Waste', '', '[]', '', '[]', '', '', '']
    ]
  });
  const stockSelf = stuEnv.sandbox.apiGetAvailableStockForSlot('2026-12-01', 'P4', 2);
  assert.strictEqual(stockSelf.ok, true);
  assert.strictEqual(stockSelf.data['Hotplate'], 5, 'Owner excludeRowNum must exclude self-held stock');

  const otherStuEnv = createV371bEnv({
    activeEmail: 'student2@student.mahidol.edu',
    queueRows: stuEnv.backendSheets.Queue._rows
  });
  const stockOther = otherStuEnv.sandbox.apiGetAvailableStockForSlot('2026-12-01', 'P4', 2);
  assert.strictEqual(stockOther.data['Hotplate'], 2, 'Non-owner must NOT exclude another project row');

  const updRes = stuEnv.sandbox.apiStudentUpdateBooking({
    rowNum: 2,
    bookingId: 'SCB-EDIT-1',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 3 }],
    chemicals: [],
    procedure: 'Updated Proc',
    wasteDisposal: 'Updated Waste',
    notes: 'Note',
    sessionGroup: 'Enzyme Series #1',
    overnightHold: true
  });
  assert.strictEqual(updRes.ok, true, updRes.message);
  const opsRows = stuEnv.backendSheets.BookingOps._rows;
  assert.strictEqual(opsRows.length, 2, 'BookingOps must persist row on student edit');
  assert.strictEqual(opsRows[1][12], 'Enzyme Series #1');
  assert.strictEqual(String(opsRows[1][13]).toUpperCase(), 'TRUE');
});

// TC-V371B-05: Stock double-spend prevention & per-category JSON isolation
test('TC-V371B-05', 'assertItemsCategoryStock_ blocks duplicate-row stock double-spend; getAvailableStockForSlot_ isolates corrupt JSON per category', () => {
  const env = createV371bEnv();
  // Stock has 5 Hotplates; requesting 3 + 3 in two rows of the same booking must fail
  assert.throws(() => {
    env.sandbox.assertItemsCategoryStock_(
      [
        { fromLab: 'Yes', name: 'Hotplate', qty: 3, approval: 'Pending' },
        { fromLab: 'Yes', name: 'Hotplate', qty: 3, approval: 'Pending' }
      ],
      { Hotplate: 5 },
      'equipment',
      (it, avail) => `INSUFFICIENT:${it.name}:${avail}`
    );
  }, /INSUFFICIENT:Hotplate:2/);

  // Corrupt Equipment JSON in a Queue row must NOT prevent Chemicals JSON from deducting
  const isoEnv = createV371bEnv({
    queueRows: [
      QUEUE_HEADERS,
      [
        'SCB-CORRUPT-1', '2026-12-01 08:00', '2026-12-01', 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th',
        'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'APPROVED',
        '{CORRUPT_JSON',
        JSON.stringify([{ fromLab: 'Yes', name: 'Sodium Hydroxide', qty: 100, unit: 'mL', approval: 'Approved' }]),
        '', '', '', 'Proc', 'Waste', '', '[]', '', '[]', '', '', ''
      ]
    ]
  });
  const stock = isoEnv.sandbox.getAvailableStockForSlot_('2026-12-01', 'P4');
  assert.strictEqual(stock['Sodium Hydroxide'], 400, 'Valid Chemicals JSON must still deduct despite corrupt Equipment JSON');
  assert(isoEnv.logs.some(l => l.includes('SCB-CORRUPT-1') && !l.includes('student1@')), 'Must log bookingId without PII');
});

// TC-V371B-06: Fail-closed inventory defaults
test('TC-V371B-06', 'normalizeEquipmentConditionStatus_, parseMinGradeMeta_, and isDateInMaintenanceWindow_ fail closed on invalid/unrecognized inputs', () => {
  const env = createV371bEnv();
  assert.strictEqual(env.sandbox.normalizeEquipmentConditionStatus_(''), 'Available');
  assert.strictEqual(env.sandbox.normalizeEquipmentConditionStatus_('OutOfOrderTypo'), 'Under Maintenance');
  assert.strictEqual(env.sandbox.isDateInMaintenanceWindow_('2026-12-05', '2026-12-10', '2026-12-01'), true, 'Inverted window start > end must fail closed (true)');
  const badGrade = env.sandbox.parseMinGradeMeta_('UNKNOWN_GRADE_XYZ');
  assert.strictEqual(badGrade.isTtOnly, true, 'Unrecognized nonblank Min Grade must fail closed to isTtOnly=true');
  assert(badGrade.minGrade >= 12, 'Unrecognized nonblank Min Grade must fail closed to minGrade>=12');
});

// TC-V371B-07: Dynamic LAB_ROOMS & LAB_CLASS_SUBJECTS + DailyView dynamic headers & keyboard a11y
test('TC-V371B-07', 'getActiveLabRooms_/getActiveLabClassSubjects_ drive server validators; renderCalendarGrid builds headers dynamically from APP_DATA.rooms with keyboard a11y', () => {
  const env = createV371bEnv({
    configRows: [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.7.1b', 'STRING', '', ''],
      ['LAB_ROOMS', 'Physics Lab 3,Bio Lab 1', 'COMMA_LIST', '', ''],
      ['LAB_CLASS_SUBJECTS', 'Robotics Lab,Biology', 'COMMA_LIST', '', '']
    ],
    queueRows: [
      QUEUE_HEADERS,
      ['SCB-DYN-1', '2026-12-01 08:00', '2026-12-01', 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', '', '', 'PENDING', '[]', '[]', '', '', '', 'Proc', 'Waste', '', '[]', '', '[]', '', '', '']
    ]
  });
  assert.deepStrictEqual(Array.from(env.sandbox.getActiveLabRooms_()), ['Physics Lab 3', 'Bio Lab 1']);
  assert.deepStrictEqual(Array.from(env.sandbox.getActiveLabClassSubjects_()), ['Robotics Lab', 'Biology']);
  const decCustomRoom = env.sandbox.apiProcessTaltDecision({
    rowNum: 2,
    bookingId: 'SCB-DYN-1',
    status: 'APPROVED',
    labRoom: 'Physics Lab 3',
    supervisor: 'Mek',
    equipment: [],
    chemicals: []
  });
  assert.strictEqual(decCustomRoom.ok, true, decCustomRoom.message);

  const calHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_CalendarViews.html'), 'utf8');
  assert(calHtml.includes('APP_DATA.rooms') && calHtml.includes('makeSlotCardInteractive'), 'renderCalendarGrid must build dynamic room headers and interactive keyboard cards');
  assert(calHtml.includes("el.setAttribute('role', 'button')") && calHtml.includes("el.setAttribute('tabindex', '0')"));
});

// TC-V371B-08: Live v3.7.0 UI fixes (Clarify history for students, #blockWeekGrid subgrid, Wed P8, student edit lead-time, template confirm)
test('TC-V371B-08', 'buildClarifyHistoryRowsHtml lives in Script_State.html; #blockWeekGrid subgrid overlap fixed; Wed P8 resolved; student edit injects options & excludeRowNum; template overwrite confirms', () => {
  const stateHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_State.html'), 'utf8');
  const staffHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_StaffWorkflows.html'), 'utf8');
  const stylesHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Styles.html'), 'utf8');
  const calHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_CalendarViews.html'), 'utf8');
  const formHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_BookingForm.html'), 'utf8');

  assert(stateHtml.includes('function buildClarifyHistoryRowsHtml('), 'buildClarifyHistoryRowsHtml must be defined in Script_State.html');
  assert(!staffHtml.includes('function buildClarifyHistoryRowsHtml('), 'buildClarifyHistoryRowsHtml must be removed from Staff-only Script_StaffWorkflows.html');
  assert(stylesHtml.includes('#blockWeekGrid .week-day-col') && stylesHtml.includes('grid-row: auto;'), '#blockWeekGrid .week-day-col must override subgrid');
  assert(staffHtml.includes('APP_DATA.dateMetaMap[dStr]') && staffHtml.includes('dMeta.periods'), 'renderBlockWeekGrid must resolve day periods (P8 vs P8 (30min)) from dateMetaMap');
  assert(calHtml.includes('hasDateOpt') && calHtml.includes('hasPeriodOpt'), 'openStudentEditFromSlot must inject missing date/period options');
  assert(formHtml.includes('window.STUDENT_EDIT_ROW_NUM') && formHtml.includes("callServer('apiGetAvailableStockForSlot', date, period, editRowNum)"), 'refreshSlotStock must pass excludeRowNum in edit mode');
  assert(formHtml.includes('Overwrite Current Items?') && formHtml.includes('showConfirmModal('), 'applySelectedProjectTemplate must prompt via showConfirmModal before overwriting non-empty rows');
});

// TC-V371B-09: sanitizeRawDocUrl preserves '&' & revision hash stripping
test('TC-V371B-09', 'sanitizeRawDocUrl preserves query &; safeDocUrl escapes for HTML; stripRevisionHash & formatActorTimestampMeta strip |rxxxxxxxx and omit blank actor prefix', () => {
  const h = createClientDomHarness({ includeStaff: false });
  const ctx = h.clientCtx;
  const rawUrl = 'https://docs.google.com/document/d/1abc/edit?tab=t.1&usp=sharing';
  assert.strictEqual(ctx.sanitizeRawDocUrl(rawUrl), rawUrl, 'sanitizeRawDocUrl must preserve &');
  assert.strictEqual(ctx.safeDocUrl(rawUrl), 'https://docs.google.com/document/d/1abc/edit?tab=t.1&amp;usp=sharing', 'safeDocUrl must HTML-escape &');
  assert.strictEqual(ctx.sanitizeRawDocUrl('javascript:alert(1)'), '#');

  assert.strictEqual(ctx.stripRevisionHash('2026-12-01 09:30|r1a2b3c4d'), '2026-12-01 09:30');
  const noActor = ctx.formatActorTimestampMeta('', '2026-12-01 09:30|rdeadbeef');
  assert.strictEqual(noActor, '2026-12-01 09:30', 'Blank actor must omit "- • " prefix and strip revision hash');
  assert.strictEqual(typeof ctx.buildClarifyHistoryRowsHtml, 'function', 'Student client context must have buildClarifyHistoryRowsHtml');
});

// TC-V371B-10: Staff/Admin/Dashboard polish, tutorial version key, template sample vars & v3.7.1b version sync
test('TC-V371B-10', 'Staff edit strict validation, printDayOfPrepSheet reuse, AdminCalendar hardening, versioned tutorial key, template sample impactReason, KPI filters & v3.7.1b sync', () => {
  const staffHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_StaffWorkflows.html'), 'utf8');
  const dashHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_StaffDashboard.html'), 'utf8');
  const adminCalHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_AdminCalendar.html'), 'utf8');
  const tplHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_AdminTemplates.html'), 'utf8');
  const tutHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_Tutorial.html'), 'utf8');
  const configJs = fs.readFileSync(path.join(APP_SCRIPT_DIR, '00_Config.js'), 'utf8');
  const footerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Footer.html'), 'utf8');

  assert(staffHtml.includes("collectEquipRows('#editEquipBody', true, selectedPeriod)") && staffHtml.includes("collectChemRows('#editChemBody', true)"));
  assert(staffHtml.includes('buildIndividualBookingPrepHtml(rec)'), 'printDayOfPrepSheet must reuse buildIndividualBookingPrepHtml');
  assert(staffHtml.includes("r.status !== 'UNAVAILABLE (Lab Class)' && r.status !== 'EXPIRED'"), 'renderStatsAndLogs must exclude EXPIRED');
  assert(staffHtml.includes("rawBid.startsWith('PREP-') || rawBid.startsWith('MSG_TEMPLATE_')"), 'renderAuditLogsTable must not show Doc pending on PREP-/MSG_TEMPLATE_');
  assert(staffHtml.includes("String(b.status || 'PLANNED').toUpperCase() !== 'CANCELLED'"), 'renderChemPrepStatsPanel must exclude CANCELLED batches');
  assert(dashHtml.includes("String(r.bookingId || '').startsWith('BLK-')") && dashHtml.includes("r.status !== 'REJECTED'"), 'renderStaffDashboard must exclude REJECTED BLK- rows');

  assert(!adminCalHtml.includes('google.script.run'), 'Script_AdminCalendar.html must route RPCs through callServer()');
  assert(adminCalHtml.includes('invalidateAdminCalendarImpactPreview()') && adminCalHtml.includes('withButtonLock(') && adminCalHtml.includes('showGlobalSpinner('));
  assert(!adminCalHtml.includes('data-booking-id="\' + bid'), 'Must not interpolate bid into querySelector');

  assert(tplHtml.includes('impactReason:') && !tplHtml.includes("P'Mek") && !tplHtml.includes("P'Fern"));
  assert(tutHtml.includes('data.appVersion') && tutHtml.includes('6:45 AM Daily Digest') && tutHtml.includes('Create Prep Batch & Lock Selected'));

  assert(/APP_VERSION:\s*'v3\.7\.\d+[a-z]?'/.test(configJs), '00_Config.js APP_VERSION must match v3.7.x');
  assert(/'v3\.7\.\d+[a-z]?'/.test(footerHtml), 'Footer.html fallback APP_VERSION must match v3.7.x');
});

// TC-V371B-11: Student-mode client harness executes buildClarifyHistoryRowsHtml without Script_StaffWorkflows.html
test('TC-V371B-11', 'Student-mode harness loads only non-staff partials and renders Clarification History rows cleanly', () => {
  const studentFiles = getClientScriptFiles({ roleMode: 'student' });
  assert(!studentFiles.includes('Script_StaffWorkflows.html'), 'Student mode must not load Script_StaffWorkflows.html');
  assert(!studentFiles.includes('Script_StaffDashboard.html'), 'Student mode must not load Script_StaffDashboard.html');
  assert(!studentFiles.includes('Script_AdminTemplates.html'), 'Student mode must not load Script_AdminTemplates.html');
  assert(!studentFiles.includes('Script_AdminCalendar.html'), 'Student mode must not load Script_AdminCalendar.html');

  const h = createClientDomHarness({ roleMode: 'student' });
  assert.strictEqual(typeof h.clientCtx.buildClarifyHistoryRowsHtml, 'function', 'buildClarifyHistoryRowsHtml must be available in student mode');
  const html = h.clientCtx.buildClarifyHistoryRowsHtml([
    {
      round: 1,
      askedAt: '2026-12-01 09:00',
      askedBy: 'Ms.Mai',
      items: [{ key: 'eq:0', label: 'Equipment #1: Hotplate', question: 'Confirm target temp?' }],
      answers: [{ key: 'eq:0', label: 'Equipment #1: Hotplate', answer: '80C max' }],
      generalQuestion: 'Verify fume hood requirement.',
      generalAnswer: 'Updated procedure step 2.',
      answeredAt: '2026-12-01 10:00',
      answeredBy: 'student1@student.mahidol.ac.th'
    }
  ]);
  assert(html.includes('Round 1'), 'Clarification History HTML must include round label');
  assert(html.includes('Confirm target temp?'), 'Clarification History HTML must include staff question');
  assert(html.includes('80C max'), 'Clarification History HTML must include student answer');
  assert(html.includes('Verify fume hood requirement.'), 'Clarification History HTML must include general question');
  assert(html.includes('Updated procedure step 2.'), 'Clarification History HTML must include general answer');
});

// TC-V371B-12: VM execution test for apiAcknowledgeTaltAssignment()
test('TC-V371B-12', 'apiAcknowledgeTaltAssignment succeeds for assigned staff on APPROVED, rejects ASSIGNEE_MISMATCH, and rejects REJECTED/EXPIRED/BLK- rows', () => {
  const ackQueueRows = [
    QUEUE_HEADERS,
    ['BK-ACK-OK', '2026-12-01 08:00', '2026-12-01', 'P4', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'APPROVED', '[]', '[]', '', '', '2026-12-01 P4', 'Proc', 'Waste', '', '[]', '', '[]', '', '', 'DOC:OK'],
    ['BK-ACK-REJ', '2026-12-01 08:05', '2026-12-01', 'P5', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'REJECTED', '[]', '[]', '', '', '2026-12-01 P5', 'Proc', 'Waste', '', '[]', '', '[]', '', '', 'DOC:OK'],
    ['BK-ACK-EXP', '2026-12-01 08:10', '2026-12-01', 'P6', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'EXPIRED', '[]', '[]', '', '', '2026-12-01 P6', 'Proc', 'Waste', '', '[]', '', '[]', '', '', 'DOC:OK'],
    ['BLK-20261201-01', '2026-12-01 08:15', '2026-12-01', 'P7', '[LAB CLASS] Bio 10', 'Class', 'Teacher', 'fay@mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'UNAVAILABLE (Lab Class)', '[]', '[]', '', '', '', '', '', '', '[]', 'Biology', '[]', '', '', '']
  ];

  // 1. Assigned staff succeeds on APPROVED
  const envOk = createV371bEnv({ activeEmail: SYNTH_ADMIN_EMAIL, queueRows: ackQueueRows.map(r => r.slice()) });
  const ackSup = envOk.sandbox.apiAcknowledgeTaltAssignment({ bookingId: 'BK-ACK-OK', ackRole: 'supervise' });
  assert.strictEqual(ackSup.ok, true, ackSup.message);
  const ackPrep = envOk.sandbox.apiAcknowledgeTaltAssignment({ bookingId: 'BK-ACK-OK', ackRole: 'prep' });
  assert.strictEqual(ackPrep.ok, true, ackPrep.message);
  const opsRow = envOk.backendSheets.BookingOps._rows.find(r => r[0] === 'BK-ACK-OK');
  assert(opsRow && opsRow[16] && opsRow[18], 'BookingOps must persist both PrepAckBy and SuperviseAckBy');

  // 2. Wrong assignee fails with ASSIGNEE_MISMATCH
  const envWrong = createV371bEnv({ activeEmail: 'ta1@mahidol.ac.th', queueRows: ackQueueRows.map(r => r.slice()) });
  const ackWrong = envWrong.sandbox.apiAcknowledgeTaltAssignment({ bookingId: 'BK-ACK-OK', ackRole: 'supervise' });
  assert.strictEqual(ackWrong.ok, false, 'Wrong assignee must be rejected');
  assert.strictEqual(ackWrong.code, 'ASSIGNEE_MISMATCH', `Expected ASSIGNEE_MISMATCH code, got: ${JSON.stringify(ackWrong)}`);

  // 3. REJECTED, EXPIRED, and BLK- rows are rejected
  const ackRej = envOk.sandbox.apiAcknowledgeTaltAssignment({ bookingId: 'BK-ACK-REJ', ackRole: 'supervise' });
  assert.strictEqual(ackRej.ok, false, 'REJECTED booking must be rejected');
  assert(ackRej.message.includes('VALIDATION_ERROR'), ackRej.message);

  const ackExp = envOk.sandbox.apiAcknowledgeTaltAssignment({ bookingId: 'BK-ACK-EXP', ackRole: 'supervise' });
  assert.strictEqual(ackExp.ok, false, 'EXPIRED booking must be rejected');
  assert(ackExp.message.includes('VALIDATION_ERROR'), ackExp.message);

  const ackBlk = envOk.sandbox.apiAcknowledgeTaltAssignment({ bookingId: 'BLK-20261201-01', ackRole: 'supervise' });
  assert.strictEqual(ackBlk.ok, false, 'BLK- Lab Class block must be rejected');
  assert(ackBlk.message.includes('VALIDATION_ERROR'), ackBlk.message);
});

const failed = results.filter(r => !r.passed);
console.log(`\n=== Batch 2 (v3.7.1b) Data Integrity & UI Fixes Summary: ${results.length - failed.length}/${results.length} passed ===`);
if (failed.length > 0) process.exit(1);
