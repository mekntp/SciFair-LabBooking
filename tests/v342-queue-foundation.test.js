/**
 * @file tests/v342-queue-foundation.test.js
 * @purpose Offline Verification Suite for Phase 1.5 (v3.4.2 — Queue Schema Foundation, QUEUE_COL Enum, SyncStatus & BK-yyyyMMdd-xxxxxx IDs):
 *   - TC-V342-M1A: QUEUE_COL derives directly from BACKEND_QUEUE_HEADERS_ (WIDTH === 26, A–Z, Open Slots at Col Y, SyncStatus at Col Z); no leftover Math.max(21|24|25 magic Queue reads
 *   - TC-V342-M1B: Non-destructive migration appends SyncStatus header (Col Z) to a legacy 25-column Queue sheet without altering existing A–Y data
 *   - TC-V342-M1C: Both apiSubmitStudentBooking() and apiBlockLabClassSlots() write exactly 26 columns (QUEUE_COL.WIDTH), setting SyncStatus to DOC:OK vs ''
 *   - TC-V342-ID1: New student bookings generate BK-yyyyMMdd-xxxxxx matching /^BK-\d{8}-[A-Z0-9]{6}$/ (unique across rapid consecutive submits) while BLK- blocks retain BLK-*
 *   - TC-V342-ID2: Legacy t.* booking IDs in existing Queue/Logs still support student edit, clarification, staff decision, log edit, and syncBookingDocTab_() without regressions
 *   - TC-V342-ID3: BK-yyyyMMdd-xxxxxx booking updates/syncs resolve Google Docs tabId from stored docUrl (?tab=t.xxxx) rather than assuming bookingId === tabId
 *   - TC-V342-UI1: Client badge renderer displays "Doc pending" when docUrl is empty / DOC:PENDING, "Doc sync failed" when DOC:FAILED, and valid Docs link for legacy rows; 0 backticks and 0 raw closing tags in <script>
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
  createClientDomHarness
} = require('./helpers/gas-sandbox');

// Dynamic future school dates so tests remain valid regardless of current date
function futureDateStr(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 86400000);
  return d.toISOString().slice(0, 10);
}
const D1 = futureDateStr(7);
const D2 = futureDateStr(8);
const D3 = futureDateStr(9);

function createV342Env(opts = {}) {
  const activeEmail = opts.activeEmail !== undefined ? opts.activeEmail : 'nattapat.poo@mahidol.ac.th';
  const effectiveEmail = opts.effectiveEmail !== undefined ? opts.effectiveEmail : 'nattapat.poo@mahidol.ac.th';
  const cacheStore = opts.cacheStore || {};
  const logs = [];
  const docOpenTabLookups = [];
  let uuidSeq = 0;
  let docTabCounter = 0;

  const scriptProps = Object.assign({
    STUDENT_SHEET_ID: 'SYNTH_STU_SHEET_V342_0000001',
    BACKEND_SHEET_ID: 'SYNTH_BCK_SHEET_V342_0000002',
    TEMPLATE_DOC_ID: 'SYNTH_TPL_DOC_V342_000000003',
    TEST_DOC_ID: 'SYNTH_TST_DOC_V342_000000004',
    PROPOSAL_GENERATOR_SHEET_ID: 'SYNTH_PRP_SHEET_V342_0000005',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/SYNTH_DEV_V342/dev',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '9999',
    SUPPORT_CONTACT_EMAIL: 'support@mahidol.ac.th'
  }, opts.scriptProps || {});

  const studentSheets = {
    'Schedule': makeSheet('Schedule', [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      [D1, 'A', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      [D1, 'A', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      [D1, 'A', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      [D1, 'A', 'Regular', 'P8', '', 'OPEN', '', '', ''],
      [D2, 'B', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      [D2, 'B', 'Regular', 'P8', '', 'OPEN', '', '', ''],
      [D3, 'C', 'Regular', 'P6', '', 'OPEN', '', '', '']
    ]),
    'Temp': makeSheet('Temp', [
      ['Date', 'DayType', 'BellSchedule'],
      [D1, 'A', 'Regular'],
      [D2, 'B', 'Regular'],
      [D3, 'C', 'Regular']
    ]),
    'Projects': makeSheet('Projects', opts.projectRows || [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['Dummy', 'Test', 'Mek Tester', '1001', 'Ms.Fay', 'Approved', 'Biology', 'nattapat.poo@mahidol.ac.th, student1@student.mahidol.ac.th', 'https://docs.google.com/document/d/SYNTH_DUMMY_DOC_V342_0000001/edit']
    ]),
    'Supervisors': makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address'],
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th'],
      ['Mai', 'TA', 'mai@mahidol.ac.th'],
      ['Fern', 'LabTech', 'fern@mahidol.ac.th'],
      ['Ms.Fay', 'Teacher', 'fay@mahidol.ac.th']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', [
      ['Category', 'Item', 'Type', 'Total Stock', 'Unit', 'Notes'],
      ['Equipment', 'Hotplate', 'Tool', 5, 'pcs', ''],
      ['Equipment', 'Beaker 100mL', 'Glassware', 10, 'pcs', ''],
      ['Chemical', 'Sodium Chloride', 'Solid', 500, 'g', '']
    ])
  };

  const defaultQueueHeader26 = [
    'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members',
    'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status',
    'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab',
    'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON',
    'Subject', 'Risk Assessment JSON', 'Source Booking ID', 'Open Slots', 'SyncStatus'
  ];

  const backendSheets = {
    'Config': makeSheet('Config', opts.configRows || [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.4.2', 'STRING', 'Active version', '2026-12-18 14:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Min advance days', '2026-12-18 14:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', 'Lock toggle', '2026-12-18 14:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-12-18 14:00:00'],
      ['WHITELIST_EMAILS', '', 'COMMA_LIST', 'Whitelist', '2026-12-18 14:00:00'],
      ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Soft cap', '2026-12-18 14:00:00'],
      ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Digest', '2026-12-18 14:00:00'],
      ['SUPERADMIN_EMAIL', 'nattapat.poo@mahidol.ac.th', 'STRING', 'SuperAdmin', '2026-12-18 14:00:00']
    ]),
    'Queue': makeSheet('Queue', opts.queueRows || [defaultQueueHeader26]),
    'Logs': makeSheet('Logs', opts.logRows || [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab']
    ])
  };

  const docTabsById = opts.docTabsById || {};

  function makeMockTab(tabId, title) {
    const replacements = [];
    const body = {
      _replacements: replacements,
      getNumChildren: () => 0,
      getChild: () => ({ getText: () => '', copy: () => body }),
      replaceText: (pat, rep) => { replacements.push({ pat, rep }); },
      getTables: () => [],
      getParagraphs: () => []
    };
    return {
      _id: tabId,
      _title: title || 'Tab',
      _body: body,
      getId: () => tabId,
      getTitle: () => title || 'Tab',
      asDocumentTab: () => ({
        getBody: () => body,
        getNamedRanges: () => [],
        newRange: () => ({ addElement: () => {}, build: () => ({}) }),
        addNamedRange: () => {}
      })
    };
  }

  const sandbox = {
    console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, RegExp, Error,
    Logger: { log: (m) => logs.push(String(m)) },
    Utilities: {
      sleep: () => {},
      formatDate: (_d, _tz, fmt) => {
        if (fmt === 'yyyyMMdd') return '20261218';
        if (fmt === 'yyyy-MM-dd') return '2026-12-18';
        if (fmt === 'yyyyMMdd-HHmmss') return '20261218-140000';
        if (fmt === 'MMM-dd') return 'Dec-01';
        if (fmt === 'EEE') return 'Tue';
        return '2026-12-18 14:00:00';
      },
      getUuid: () => `${String(++uuidSeq).padStart(8, '0')}-abcd-4000-8000-000000000000`
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => effectiveEmail })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (Object.prototype.hasOwnProperty.call(cacheStore, k) ? cacheStore[k] : null),
        put: (k, v) => { cacheStore[k] = String(v); },
        remove: (k) => { delete cacheStore[k]; }
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (Object.prototype.hasOwnProperty.call(scriptProps, k) ? scriptProps[k] : null),
        setProperty: (k, v) => { scriptProps[k] = String(v); },
        setProperties: (obj) => Object.assign(scriptProps, obj),
        deleteProperty: (k) => { delete scriptProps[k]; }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        waitLock: () => {},
        releaseLock: () => {}
      })
    },
    SpreadsheetApp: {
      openById: (id) => {
        if (id === 'SYNTH_STU_SHEET_V342_0000001') return makeWorkbook(studentSheets);
        if (id === 'SYNTH_BCK_SHEET_V342_0000002') return makeWorkbook(backendSheets);
        throw new Error('Unexpected Spreadsheet ID: ' + id);
      },
      flush: () => {},
      newDataValidation: () => {
        const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({ _rule: true }) };
        return b;
      },
      getUi: () => ({
        createMenu: () => { const m = { addItem: () => m, addToUi: () => {} }; return m; },
        alert: () => {}
      })
    },
    Docs: {
      Documents: {
        batchUpdate: (resource, docId) => {
          const title = resource.requests[0].addDocumentTab.tabProperties.title;
          const tabId = `t.v342tab${++docTabCounter}`;
          if (!docTabsById[docId]) docTabsById[docId] = [makeMockTab('t.proposal0', 'Proposal')];
          docTabsById[docId].push(makeMockTab(tabId, title));
          return { replies: [{ addDocumentTab: { tabProperties: { tabId, title } } }] };
        }
      }
    },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'PARAGRAPH', TABLE: 'TABLE', LIST_ITEM: 'LIST_ITEM' },
      openById: (docId) => {
        if (!docTabsById[docId]) docTabsById[docId] = [makeMockTab('t.proposal0', 'Proposal')];
        const tabs = docTabsById[docId];
        return {
          getTabs: () => tabs,
          getTab: (tid) => {
            docOpenTabLookups.push({ docId, requestedTabId: tid });
            return tabs.find(t => t.getId() === tid) || null;
          },
          saveAndClose: () => {}
        };
      }
    },
    Drive: {
      Permissions: { create: () => {} }
    },
    DriveApp: {
      getFileById: () => ({ addEditor: () => {}, getEditors: () => [] })
    },
    GmailApp: {
      getAliases: () => ['talt.muids@mahidol.ac.th'],
      sendEmail: () => {}
    },
    MailApp: { sendEmail: () => {} },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{}' }) },
    HtmlService: {
      createTemplateFromFile: () => ({ evaluate: () => ({ setTitle: () => ({ setXFrameOptionsMode: () => ({ addMetaTag: () => ({}) }) }) }) }),
      createHtmlOutputFromFile: () => ({ getContent: () => '' }),
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' }
    },
    ScriptApp: {
      getProjectTriggers: () => [],
      deleteTrigger: () => {},
      newTrigger: () => ({
        forSpreadsheet: () => ({ onEdit: () => ({ create: () => {} }) }),
        timeBased: () => ({ everyDays: () => ({ atHour: () => ({ create: () => {} }) }), onWeekDay: () => ({ atHour: () => ({ create: () => {} }) }) })
      }),
      WeekDay: { SATURDAY: 'SATURDAY' }
    }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox);
  const exportsObj = vm.runInContext(
    '({ BACKEND_QUEUE_HEADERS_, QUEUE_COL, ECOSYSTEM_CONFIG })',
    sandbox
  );
  Object.assign(sandbox, exportsObj);

  return { sandbox, studentSheets, backendSheets, logs, docTabsById, docOpenTabLookups, makeMockTab };
}

let passed = 0;
let failed = 0;
function test(id, desc, fn) {
  try {
    fn();
    console.log(`PASS: ${id} ${desc}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${id} ${desc}\n  -> ${err.stack || err.message}`);
    failed++;
  }
}

console.log('\n--- Running Phase 1.5 (v3.4.2) Queue Schema Foundation & BK- IDs Suite ---');

// TC-V342-M1A: QUEUE_COL derived from BACKEND_QUEUE_HEADERS_ (WIDTH === 26, A–Z) & no leftover magic Math.max(21|24|25
test('TC-V342-M1A', 'QUEUE_COL derives from BACKEND_QUEUE_HEADERS_ (26 cols A–Z, Open Slots=Y, SyncStatus=Z) and no magic Math.max(21|24|25) reads', () => {
  const env = createV342Env();
  const { BACKEND_QUEUE_HEADERS_, QUEUE_COL, ECOSYSTEM_CONFIG } = env.sandbox;

  assert(/^v3\.(?:4|5|[6-9])\.\d+/.test(ECOSYSTEM_CONFIG.APP_VERSION), `APP_VERSION must be v3.4+, got ${ECOSYSTEM_CONFIG.APP_VERSION}`);
  assert.strictEqual(BACKEND_QUEUE_HEADERS_.length, 26, 'BACKEND_QUEUE_HEADERS_ must have 26 columns (A–Z)');
  assert.strictEqual(QUEUE_COL.WIDTH, BACKEND_QUEUE_HEADERS_.length, 'QUEUE_COL.WIDTH must equal BACKEND_QUEUE_HEADERS_.length');
  assert.strictEqual(QUEUE_COL.IDX.BOOKING_ID, 0);
  assert.strictEqual(QUEUE_COL.COL.BOOKING_ID, 1);
  assert.strictEqual(QUEUE_COL.IDX.APPROVAL_STATUS, 11);
  assert.strictEqual(QUEUE_COL.COL.APPROVAL_STATUS, 12);
  assert.strictEqual(QUEUE_COL.IDX.OPEN_SLOTS, 24, 'Open Slots must be at index 24 (Col Y)');
  assert.strictEqual(QUEUE_COL.COL.OPEN_SLOTS, 25);
  assert.strictEqual(BACKEND_QUEUE_HEADERS_[24], 'Open Slots');
  assert.strictEqual(QUEUE_COL.IDX.SYNC_STATUS, 25, 'SyncStatus must be at index 25 (Col Z)');
  assert.strictEqual(QUEUE_COL.COL.SYNC_STATUS, 26);
  assert.strictEqual(BACKEND_QUEUE_HEADERS_[25], 'SyncStatus');

  const serverFiles = fs.readdirSync(APP_SCRIPT_DIR).filter(f => f.endsWith('.js'));
  serverFiles.forEach(file => {
    const src = fs.readFileSync(path.join(APP_SCRIPT_DIR, file), 'utf8');
    assert.strictEqual(/Math\.max\((21|24|25)\b/.test(src), false, `Found leftover magic Queue width Math.max(21|24|25) in ${file}`);
  });
});

// TC-V342-M1B: Non-destructive migration appends SyncStatus header (Col Z) to legacy 25-column Queue without altering A–Y
test('TC-V342-M1B', 'Non-destructive migration appends SyncStatus header to legacy 25-col Queue without altering A–Y rows', () => {
  const legacyHeaders25 = [
    'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members',
    'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status',
    'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab',
    'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON',
    'Subject', 'Risk Assessment JSON', 'Source Booking ID', 'Open Slots'
  ];
  const legacyRow25 = [
    't.legacy001', '2026-11-20 09:00', '2026-12-01', 'P6', 'Dummy: Test', 'G10', 'Mek Tester',
    'nattapat.poo@mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'APPROVED',
    '[]', '[]', 'https://docs.google.com/document/d/SYNTH_DUMMY_DOC_V342_0000001/edit?tab=t.legacy001',
    'Approved note', 'Tue P6, Dec-01', 'Step 1', 'Sink', 'Note 1', '[]', '', '[]', '', ''
  ];
  const env = createV342Env({ queueRows: [legacyHeaders25, legacyRow25] });
  const qSheet = env.sandbox.getValidatedQueueSheet_();

  assert.strictEqual(qSheet._rows[0].length, 26, 'Header row must expand to 26 columns');
  assert.strictEqual(qSheet._rows[0][24], 'Open Slots', 'Col Y header must remain Open Slots');
  assert.strictEqual(qSheet._rows[0][25], 'SyncStatus', 'Col Z header must be appended as SyncStatus');
  assert.deepStrictEqual(qSheet._rows[1].slice(0, 25), legacyRow25, 'Existing A–Y row data must remain untouched');

  const parsed = env.sandbox.parseQueueRow_(qSheet._rows[1], 2);
  assert.strictEqual(parsed.bookingId, 't.legacy001');
  assert.strictEqual(parsed.syncStatus, '', 'Legacy row without Col Z must parse syncStatus as empty string');
});

// TC-V342-M1C: apiSubmitStudentBooking() and apiBlockLabClassSlots() both write exact 26 columns with SyncStatus
test('TC-V342-M1C', 'apiSubmitStudentBooking() and apiBlockLabClassSlots() write exact 26 columns (DOC:OK vs "")', () => {
  const env = createV342Env();
  const subRes = env.sandbox.apiSubmitStudentBooking({
    projectId: 'Dummy',
    date: D1,
    period: 'P6',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }],
    chemicals: [],
    procedure: 'Heat sample gently',
    wasteDisposal: 'Sink'
  });
  assert.strictEqual(subRes.ok, true, `Student submit failed: ${subRes.message}`);
  assert.strictEqual(subRes.data.syncStatus, 'DOC:PENDING');

  const studentRow = env.backendSheets.Queue._rows[1];
  assert.strictEqual(studentRow.length, 26, 'Student booking row must have exactly 26 columns');
  assert.strictEqual(studentRow[24], '', 'Student booking Open Slots (Col Y) must be blank');
  assert.strictEqual(studentRow[25], 'DOC:PENDING', 'Student booking SyncStatus (Col Z) must start as DOC:PENDING before Outbox drain');

  env.sandbox.drainOutbox();
  assert.strictEqual(env.backendSheets.Queue._rows[1][25], 'DOC:OK', 'Student booking SyncStatus (Col Z) must become DOC:OK after Outbox drain');

  const blkRes = env.sandbox.apiBlockLabClassSlots({
    classTitle: 'G10 Bio Setup',
    labRoom: 'Bio Lab 1',
    subject: 'Gen.Bio',
    slots: [{ date: D1, period: 'P8', openSlots: 1 }]
  });
  assert.strictEqual(blkRes.ok, true, `Lab Class block failed: ${blkRes.message}`);

  const blkRow = env.backendSheets.Queue._rows[2];
  assert.strictEqual(blkRow.length, 26, 'Lab Class block row must have exactly 26 columns');
  assert.strictEqual(blkRow[24], 1, 'Partial P8 block must persist Open Slots = 1 in Col Y');
  assert.strictEqual(blkRow[25], '', 'Lab Class block SyncStatus (Col Z) must be empty string');
});

// TC-V342-ID1: New student bookings generate BK-yyyyMMdd-xxxxxx (unique across consecutive submits), BLK- retained
test('TC-V342-ID1', 'New student bookings generate unique BK-yyyyMMdd-xxxxxx IDs while BLK- blocks retain BLK-*', () => {
  const env = createV342Env();
  const idPattern = /^BK-\d{8}-[A-Z0-9]{6}$/;

  const r1 = env.sandbox.apiSubmitStudentBooking({
    projectId: 'Dummy', date: D1, period: 'P6',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }], chemicals: [],
    procedure: 'Run 1', wasteDisposal: 'Sink'
  });
  const r2 = env.sandbox.apiSubmitStudentBooking({
    projectId: 'Dummy', date: D2, period: 'P6',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }], chemicals: [],
    procedure: 'Run 2', wasteDisposal: 'Sink'
  });
  const r3 = env.sandbox.apiSubmitStudentBooking({
    projectId: 'Dummy', date: D3, period: 'P6',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }], chemicals: [],
    procedure: 'Run 3', wasteDisposal: 'Sink'
  });

  env.sandbox.drainOutbox();

  [r1, r2, r3].forEach((res, i) => {
    assert.strictEqual(res.ok, true, `Submit #${i + 1} failed: ${res.message}`);
    assert(idPattern.test(res.data.bookingId), `Expected BK-yyyyMMdd-xxxxxx, got ${res.data.bookingId}`);
    assert.notStrictEqual(res.data.bookingId, res.data.tabId, 'Booking ID must be decoupled from tabId');
    const qRow = env.backendSheets.Queue._rows.find(r => r[0] === res.data.bookingId);
    assert(qRow, `Queue row not found for ${res.data.bookingId}`);
    const docUrl = String(qRow[env.sandbox.QUEUE_COL.IDX.BOOKING_TAB_URL] || '');
    assert(docUrl.includes('?tab='), 'Doc URL must deep-link to tabId');
  });
  assert.strictEqual(new Set([r1.data.bookingId, r2.data.bookingId, r3.data.bookingId]).size, 3, 'Rapid consecutive submits must generate unique IDs');

  const blk = env.sandbox.apiBlockLabClassSlots({
    classTitle: 'AP Chem', labRoom: 'Chem Lab 2', subject: 'AP Chem',
    slots: [{ date: D1, period: 'P4' }]
  });
  assert.strictEqual(blk.ok, true);
  assert(String(env.backendSheets.Queue._rows[4][0]).startsWith('BLK-'), 'Lab Class block must retain BLK-* ID');
});

// TC-V342-ID2: Legacy t.* booking IDs support student edit, clarification, staff decision, log edit & syncBookingDocTab_()
test('TC-V342-ID2', 'Legacy t.* booking IDs still support student edit, clarification, staff decision, log edit & Doc sync', () => {
  const legacyTabId = 't.legacy987';
  const legacyDocUrl = `https://docs.google.com/document/d/SYNTH_DUMMY_DOC_V342_0000001/edit?tab=${legacyTabId}`;
  const env = createV342Env({
    queueRows: [
      [
        'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members',
        'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status',
        'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab',
        'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON',
        'Subject', 'Risk Assessment JSON', 'Source Booking ID', 'Open Slots', 'SyncStatus'
      ],
      [
        legacyTabId, '2026-11-25 09:00', '2026-12-01', 'P6', 'Dummy: Test', 'G10', 'Mek Tester',
        'nattapat.poo@mahidol.ac.th', 'Ms.Fay', '', '', 'PENDING',
        JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 1, approval: 'Pending' }]),
        '[]', legacyDocUrl, '', 'Tue P6, Dec-01',
        'Initial procedure', 'Sink', '', '[]', '', '[]', '', '', ''
      ]
    ]
  });
  env.docTabsById['SYNTH_DUMMY_DOC_V342_0000001'] = [
    env.makeMockTab('t.proposal0', 'Proposal'),
    env.makeMockTab(legacyTabId, 'Tue P6, Dec-01')
  ];

  // 1. Student edit
  const editRes = env.sandbox.apiStudentUpdateBooking({
    rowNum: 2,
    bookingId: legacyTabId,
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 2 }],
    chemicals: [],
    procedure: 'Updated legacy procedure',
    wasteDisposal: 'Sink'
  });
  assert.strictEqual(editRes.ok, true, `Legacy student edit failed: ${editRes.message}`);
  assert.strictEqual(env.backendSheets.Queue._rows[1][25], 'DOC:OK');

  // 2. Staff requests clarification
  const clarReqRes = env.sandbox.apiProcessTaltDecision({
    rowNum: 2,
    bookingId: legacyTabId,
    status: 'NEEDS CLARIFICATION',
    labRoom: 'Bio Lab 1',
    supervisor: 'Mek',
    feedback: 'Please confirm temperature',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 2, approval: 'Pending' }],
    chemicals: []
  });
  assert.strictEqual(clarReqRes.ok, true, `Legacy clarification request failed: ${clarReqRes.message}`);

  // 3. Student submits clarification
  const clarSubRes = env.sandbox.apiSubmitStudentClarification({
    rowNum: 2,
    bookingId: legacyTabId,
    clarificationNote: 'Will hold at 50C'
  });
  assert.strictEqual(clarSubRes.ok, true, `Legacy student clarification failed: ${clarSubRes.message}`);
  assert.strictEqual(env.backendSheets.Queue._rows[1][11], 'PENDING');

  // 4. Staff approves
  const appRes = env.sandbox.apiProcessTaltDecision({
    rowNum: 2,
    bookingId: legacyTabId,
    status: 'APPROVED',
    labRoom: 'Bio Lab 1',
    supervisor: 'Mek',
    feedback: 'Approved!',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 2, approval: 'Approved' }],
    chemicals: []
  });
  assert.strictEqual(appRes.ok, true, `Legacy approve failed: ${appRes.message}`);

  // 5. Staff edits from log
  const logEditRes = env.sandbox.apiUpdateBookingFromLog({
    rowNum: 2,
    bookingId: legacyTabId,
    adminPin: '9999',
    status: 'APPROVED',
    labRoom: 'Chem Lab 2',
    supervisor: 'Mek',
    feedback: 'Moved to Chem Lab 2',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 2, approval: 'Approved' }],
    chemicals: [],
    sendEmail: false
  });
  assert.strictEqual(logEditRes.ok, true, `Legacy log edit failed: ${logEditRes.message}`);
  assert.strictEqual(env.backendSheets.Queue._rows[1][0], legacyTabId, 'Legacy t.* bookingId must never be rewritten');
  assert(env.docOpenTabLookups.some(l => l.requestedTabId === legacyTabId), 'syncBookingDocTab_ must resolve legacy tabId');
});

// TC-V342-ID3: BK-yyyyMMdd-xxxxxx updates resolve tabId from stored docUrl (?tab=t.xxxx), never assuming bookingId === tabId
test('TC-V342-ID3', 'BK-yyyyMMdd-xxxxxx updates resolve Google Docs tabId from docUrl (?tab=t.xxxx), never bookingId', () => {
  const env = createV342Env();
  const sub = env.sandbox.apiSubmitStudentBooking({
    projectId: 'Dummy',
    date: D1,
    period: 'P6',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }],
    chemicals: [],
    procedure: 'Initial BK procedure',
    wasteDisposal: 'Sink'
  });
  assert.strictEqual(sub.ok, true);
  env.sandbox.drainOutbox();
  const bkId = sub.data.bookingId;
  const qRow = env.backendSheets.Queue._rows.find(r => r[0] === bkId);
  assert(qRow, `Queue row not found for ${bkId}`);
  const docUrl = String(qRow[env.sandbox.QUEUE_COL.IDX.BOOKING_TAB_URL] || '');
  const tabMatch = docUrl.match(/[?&]tab=([^&]+)/);
  const tabId = tabMatch ? tabMatch[1] : '';
  assert(tabId, `Expected ?tab= in docUrl after drainOutbox(), got: ${docUrl}`);
  assert(/^BK-\d{8}-[A-Z0-9]{6}$/.test(bkId));
  assert.notStrictEqual(bkId, tabId);

  env.docOpenTabLookups.length = 0;

  const upd = env.sandbox.apiStudentUpdateBooking({
    rowNum: 2,
    bookingId: bkId,
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 2 }],
    chemicals: [],
    procedure: 'Updated BK procedure',
    wasteDisposal: 'Sink'
  });
  assert.strictEqual(upd.ok, true, `BK student edit failed: ${upd.message}`);
  env.sandbox.CacheService.getScriptCache().remove('THROTTLE_DRAIN_OUTBOX');
  env.sandbox.drainOutbox();
  assert(env.docOpenTabLookups.length >= 1, 'Doc sync must open target tab');
  assert(env.docOpenTabLookups.every(l => l.requestedTabId === tabId), 'Doc sync must look up tabId from docUrl, never BK-* bookingId');

  // Verify resolveDocTabId_ fallback: uses legacy ^t. when ?tab= is absent, but NEVER uses BK-*
  const noTabUrl = 'https://docs.google.com/document/d/SYNTH_DUMMY_DOC_V342_0000001/edit';
  const legacyFallback = env.sandbox.resolveDocTabId_(noTabUrl, 't.legacy555');
  assert.strictEqual(legacyFallback.tabId, 't.legacy555', 'Legacy ^t. bookingId allowed as fallback when ?tab= is missing');
  const bkNoFallback = env.sandbox.resolveDocTabId_(noTabUrl, bkId);
  assert.strictEqual(bkNoFallback.tabId, '', 'BK-yyyyMMdd-xxxxxx must NEVER be used as Google Docs tabId');
});

// TC-V342-UI1: Client badge renderer states + HtmlService Safety Rule (0 backticks, 0 raw closing tags in <script>)
test('TC-V342-UI1', 'Client badge renderer shows Doc pending / Doc sync failed / legacy link and obeys HtmlService safety rule', () => {
  const harness = createClientDomHarness({ includeFooter: true });
  const renderBadge = harness.clientCtx.renderBookingIdBadge;
  assert.strictEqual(typeof renderBadge, 'function', 'renderBookingIdBadge must be exposed');

  const pendingNoUrl = renderBadge('BK-20261218-AB12CD', '', 'DOC:PENDING');
  assert(pendingNoUrl.includes('Doc pending'), 'DOC:PENDING must render Doc pending pill');
  assert(!pendingNoUrl.includes('<a '), 'DOC:PENDING must not render a broken link');

  const emptyUrl = renderBadge('BK-20261218-AB12CD', '', '');
  assert(emptyUrl.includes('Doc pending'), 'Empty docUrl on student booking must render Doc pending pill');
  assert(!emptyUrl.includes('<a '), 'Empty docUrl must not render a broken link');

  const failedHtml = renderBadge('BK-20261218-AB12CD', '', 'DOC:FAILED');
  assert(failedHtml.includes('Doc sync failed'), 'DOC:FAILED must render Doc sync failed status pill');

  const legacyUrl = 'https://docs.google.com/document/d/SYNTH_DUMMY_DOC_V342_0000001/edit?tab=t.legacy123';
  const legacyHtml = renderBadge('t.legacy123', legacyUrl, '');
  assert(legacyHtml.includes('<a href="'), 'Legacy row with valid docUrl must render clickable link');
  assert(legacyHtml.includes('t.legacy123'), 'Legacy badge must show booking ID');
  assert(!legacyHtml.includes('Doc pending') && !legacyHtml.includes('Doc sync failed'), 'Legacy valid row must not show error/pending pills');

  const blkHtml = renderBadge('BLK-20261218-01', '', '');
  assert(!blkHtml.includes('Doc pending') && !blkHtml.includes('<a '), 'BLK- badge must remain plain muted badge');

  // HtmlService Safety Rule (v3.3.6d): 0 backticks and 0 raw closing tags inside <script> blocks
  const htmlFiles = ['Script_State.html', 'Script_StaffWorkflows.html', 'Script_CalendarViews.html', 'Script_BookingForm.html', 'Footer.html'];
  htmlFiles.forEach(file => {
    const raw = fs.readFileSync(path.join(APP_SCRIPT_DIR, file), 'utf8');
    const scripts = [...raw.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
    scripts.forEach(js => {
      assert.strictEqual(js.includes('`'), false, `Backtick template literal found in <script> of ${file}`);
      const codeOnly = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\'"])\/\/.*$/gm, '$1');
      assert.strictEqual(/<\/[A-Za-z]{2,}/.test(codeOnly), false, `Unescaped raw closing HTML tag found in <script> of ${file}`);
    });
  });
});

console.log(`\nPhase 1.5 (v3.4.2) Results: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
