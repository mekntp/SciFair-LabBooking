/**
 * @file tests/v340-hardening.test.js
 * @purpose Offline Verification Suite for Phase 1 (v3.4.0 — Integrity, Concurrency, OAuth Hygiene & Client Security):
 *   - TC-V340-S5: Stable bookingId row resolution; shifted row after deleteRow returns STALE_ROW_RELOAD without mutating wrong booking
 *   - TC-V340-R5: Optimistic concurrency (expectedStatus / expectedUpdatedAt) returns CONFLICT_RELOAD on concurrent reviewer updates
 *   - TC-V340-S6: Scoped setupTriggers_() preserves unrelated triggers; onBackendEdit() locks & validates manual Queue!L edits
 *   - TC-V340-S8: Field length / item-count caps & < 45,000-char serialized JSON cell budget guard
 *   - TC-V340-S9: Google Chat webhook resolves exclusively from ScriptProperties (no Config sheet fallback); student payload omits taltRadioOrder
 *   - TC-V340-S10: Hazcard URLs restricted to https: + allowed hosts; no string-interpolated openChemPrepReceiptModalById inline onclick; Footer escapes preview HTML
 *   - TC-V340-S12: Strict Google Doc URL regex in extractDocAndTabIdFromUrl_() & isEmailAllowed_() filter in grantSilentDocEditors_()
 *   - TC-V340-R4: Server-side idempotency (IDEMP:<requestId>) + duplicate slot guard returns original booking without creating a second Queue row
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

function createV340Env(opts = {}) {
  const activeEmail = opts.activeEmail !== undefined ? opts.activeEmail : 'nattapat.poo@mahidol.ac.th';
  const effectiveEmail = opts.effectiveEmail !== undefined ? opts.effectiveEmail : 'nattapat.poo@mahidol.ac.th';
  const cacheStore = opts.cacheStore || {};
  const logs = [];
  const sentEmails = [];
  const sentChats = [];
  const lockEvents = [];
  const sharedEditors = [];
  const deletedTriggers = [];
  const createdTriggers = [];
  let uuidSeq = 0;

  const scriptProps = Object.assign({
    STUDENT_SHEET_ID: 'SYNTH_STU_SHEET_V340_0000001',
    BACKEND_SHEET_ID: 'SYNTH_BCK_SHEET_V340_0000002',
    TEMPLATE_DOC_ID: 'SYNTH_TPL_DOC_V340_000000003',
    TEST_DOC_ID: 'SYNTH_TST_DOC_V340_000000004',
    PROPOSAL_GENERATOR_SHEET_ID: 'SYNTH_PRP_SHEET_V340_0000005',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/SYNTH_DEV_V340/dev',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '9999',
    SUPPORT_CONTACT_EMAIL: 'support@mahidol.ac.th'
  }, opts.scriptProps || {});

  const studentSheets = {
    'Schedule': makeSheet('Schedule', [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-12-01', 'A', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P8', '', 'OPEN', '', '', ''],
      ['2026-12-02', 'B', 'Regular', 'P6', '', 'OPEN', '', '', '']
    ]),
    'Temp': makeSheet('Temp', [
      ['Date', 'DayType', 'BellSchedule'],
      ['2026-12-01', 'A', 'Regular'],
      ['2026-12-02', 'B', 'Regular']
    ]),
    'Projects': makeSheet('Projects', opts.projectRows || [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['G10-01', 'Alpha Enzyme Kinetics', 'Alice, Bob', '1001', 'Ms.Fay', 'Approved', 'Biology', 'student1@student.mahidol.ac.th', 'https://docs.google.com/document/d/SYNTH_PROJ_DOC_ALPHA_0000001/edit'],
      ['G11-02', 'Beta Polymer Gel', 'Cara, Dan', '1102', 'Ms.Fay', 'Approved', 'Chemistry', 'student2@student.mahidol.ac.th', 'https://docs.google.com/document/d/SYNTH_PROJ_DOC_BETA_00000002/edit']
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

  const defaultQueueHeader = [
    'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members',
    'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status',
    'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab',
    'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON',
    'Subject', 'Risk Assessment JSON', 'Source Booking ID', 'Open Slots'
  ];

  const backendSheets = {
    'Config': makeSheet('Config', opts.configRows || [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.4.0', 'STRING', 'Active version', '2026-12-01 08:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Min advance days', '2026-12-01 08:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', 'Lock toggle', '2026-12-01 08:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-12-01 08:00:00'],
      ['WHITELIST_EMAILS', '', 'COMMA_LIST', 'Whitelist', '2026-12-01 08:00:00'],
      ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Soft cap', '2026-12-01 08:00:00'],
      ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Digest', '2026-12-01 08:00:00'],
      ['SUPERADMIN_EMAIL', 'nattapat.poo@mahidol.ac.th', 'STRING', 'SuperAdmin', '2026-12-01 08:00:00']
    ]),
    'Queue': makeSheet('Queue', opts.queueRows || [
      defaultQueueHeader,
      [
        'BLK-SEED-01', '2026-11-25 08:00', '2026-12-01', 'P4', 'G11 Bio Lab', 'CLASS', 'Lab Class',
        '', 'Staff', 'Bio Lab 1', 'Staff', 'UNAVAILABLE (Lab Class)', '[]', '[]', '', '', '', '', '', '', '[]', 'Gen.Bio', '[]', '', ''
      ],
      [
        't.bookAlpha', '2026-11-25 08:10', '2026-12-01', 'P6', 'G10-01: Alpha Enzyme Kinetics', 'G10', 'Alice, Bob',
        'student1@student.mahidol.ac.th', 'Ms.Fay', '', '', 'PENDING',
        JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 1, approval: 'Pending' }]),
        '[]', 'https://docs.google.com/document/d/SYNTH_PROJ_DOC_ALPHA_0000001/edit?tab=t.bookAlpha', '', 'Tue P6, Dec-01',
        'Stir at 40C', 'Sink', '', '[]', '', '[]', '', ''
      ],
      [
        't.bookBeta', '2026-11-25 08:15', '2026-12-01', 'P5', 'G11-02: Beta Polymer Gel', 'G11', 'Cara, Dan',
        'student2@student.mahidol.ac.th', 'Ms.Fay', '', '', 'PENDING',
        JSON.stringify([{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 2, approval: 'Pending' }]),
        '[]', 'https://docs.google.com/document/d/SYNTH_PROJ_DOC_BETA_00000002/edit?tab=t.bookBeta', '', 'Tue P5, Dec-01',
        'Mix gel', 'Bin', '', '[]', '', '[]', '', ''
      ]
    ]),
    'Logs': makeSheet('Logs', [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab']
    ])
  };

  const existingTriggers = opts.existingTriggers || [];
  let docTabCounter = 0;

  const sandbox = {
    console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, RegExp, Error,
    Logger: { log: (m) => logs.push(String(m)) },
    Utilities: {
      sleep: () => {},
      formatDate: (_d, _tz, fmt) => {
        if (fmt === 'yyyy-MM-dd') return '2026-11-25';
        if (fmt === 'yyyyMMdd-HHmmss') return '20261125-090000';
        if (fmt === 'MMM-dd') return 'Dec-01';
        if (fmt === 'EEE') return 'Tue';
        return '2026-11-25 09:00:00';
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
        tryLock: () => { lockEvents.push('tryLock'); return true; },
        waitLock: () => { lockEvents.push('waitLock'); },
        releaseLock: () => { lockEvents.push('releaseLock'); }
      })
    },
    SpreadsheetApp: {
      openById: (id) => {
        if (id === 'SYNTH_STU_SHEET_V340_0000001') return makeWorkbook(studentSheets);
        if (id === 'SYNTH_BCK_SHEET_V340_0000002') return makeWorkbook(backendSheets);
        throw new Error('Unexpected Spreadsheet ID: ' + id);
      },
      flush: () => { lockEvents.push('flush'); },
      newDataValidation: () => {
        const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({ _rule: true }) };
        return b;
      },
      getUi: () => ({
        createMenu: () => { const m = { addItem: () => m, addToUi: () => {} }; return m; },
        alert: (title, msg) => { logs.push(`UI_ALERT:${title}:${msg}`); },
        ButtonSet: { OK_CANCEL: 'OK_CANCEL' },
        Button: { OK: 'OK' }
      })
    },
    Docs: {
      Documents: {
        batchUpdate: (resource) => {
          const title = resource.requests[0].addDocumentTab.tabProperties.title;
          const tabId = `t.gen${++docTabCounter}`;
          return { replies: [{ addDocumentTab: { tabProperties: { tabId, title } } }] };
        }
      }
    },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'PARAGRAPH', TABLE: 'TABLE', LIST_ITEM: 'LIST_ITEM' },
      openById: () => {
        const body = {
          getNumChildren: () => 0,
          getChild: () => ({ getText: () => '', copy: () => body }),
          replaceText: () => {}
        };
        const tabObj = {
          getId: () => `t.gen${docTabCounter || 1}`,
          getTitle: () => 'Proposal',
          asDocumentTab: () => ({ getBody: () => body, getNamedRanges: () => [] })
        };
        return {
          getTabs: () => [tabObj],
          getTab: () => tabObj,
          saveAndClose: () => {}
        };
      }
    },
    Drive: {
      Permissions: {
        create: (perm, fileId) => {
          sharedEditors.push({ email: perm.emailAddress, fileId: fileId, via: 'Drive.Permissions' });
        }
      }
    },
    DriveApp: {
      getFileById: (fileId) => ({
        addEditor: (email) => sharedEditors.push({ email: email, fileId: fileId, via: 'DriveApp' }),
        getEditors: () => [],
        getOwner: () => ({ getEmail: () => 'owner@student.mahidol.ac.th' })
      })
    },
    MailApp: { sendEmail: (obj) => sentEmails.push(obj) },
    UrlFetchApp: {
      fetch: (url, params) => {
        sentChats.push({ url, payload: JSON.parse(params.payload) });
        return { getResponseCode: () => 200, getContentText: () => '{}' };
      }
    },
    ScriptApp: {
      WeekDay: { SATURDAY: 'SATURDAY' },
      getProjectTriggers: () => existingTriggers.slice(),
      deleteTrigger: (t) => { deletedTriggers.push(t.getHandlerFunction()); },
      newTrigger: (handler) => {
        const b = {
          forSpreadsheet: () => b,
          onEdit: () => b,
          timeBased: () => b,
          everyMinutes: () => b,
          onWeekDay: () => b,
          everyDays: () => b,
          atHour: () => b,
          nearMinute: () => b,
          create: () => { createdTriggers.push(handler); }
        };
        return b;
      }
    }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox);

  return {
    sandbox,
    studentSheets,
    backendSheets,
    cacheStore,
    scriptProps,
    logs,
    sentEmails,
    sentChats,
    lockEvents,
    sharedEditors,
    deletedTriggers,
    createdTriggers,
    getDocTabCounter: () => docTabCounter
  };
}

function runV340HardeningTests() {
  const results = [];
  function test(id, desc, fn) {
    try {
      fn();
      results.push({ id, passed: true });
      console.log(`PASS: ${id} ${desc}`);
    } catch (err) {
      results.push({ id, passed: false, err });
      console.error(`FAIL: ${id} ${desc} -> ${err.stack || err.message}`);
    }
  }

  test('TC-V340-S5', 'Shifted row after deleteRow cannot mutate the wrong booking; returns STALE_ROW_RELOAD & SELECTED_LOG_ROWS keys by bookingId', () => {
    const env = createV340Env({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
    // Initially: row 2 = BLK-SEED-01, row 3 = t.bookAlpha, row 4 = t.bookBeta
    const delRes = env.sandbox.apiBulkManageBookingLogs({
      action: 'DELETE_FROM_LOGS',
      bookingIds: ['BLK-SEED-01'],
      rowNums: [2],
      adminPin: '9999'
    });
    assert.strictEqual(delRes.ok, true, delRes.message);
    // Now row 2 = t.bookAlpha, row 3 = t.bookBeta!
    assert.strictEqual(env.backendSheets.Queue._rows[1][0], 't.bookAlpha');
    assert.strictEqual(env.backendSheets.Queue._rows[2][0], 't.bookBeta');

    // Stale reviewer tries to reject t.bookAlpha using stale rowNum: 3 (which now holds t.bookBeta!)
    const staleDecision = env.sandbox.apiProcessTaltDecision({
      rowNum: 3,
      bookingId: 't.bookAlpha',
      status: 'REJECTED',
      labRoom: '',
      supervisor: '',
      feedback: 'Wrong row if not verified'
    });
    assert.strictEqual(staleDecision.ok, false, 'Shifted rowNum mismatch must fail');
    assert(staleDecision.message.includes('STALE_ROW_RELOAD'), 'Expected STALE_ROW_RELOAD, got: ' + staleDecision.message);
    assert.strictEqual(env.backendSheets.Queue._rows[2][11], 'PENDING', 't.bookBeta at shifted row 3 must remain untouched');

    // Missing bookingId on mutation must also fail with STALE_ROW_RELOAD
    const missingIdRes = env.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      status: 'REJECTED',
      labRoom: '',
      supervisor: '',
      feedback: 'No bookingId'
    });
    assert.strictEqual(missingIdRes.ok, false);
    assert(missingIdRes.message.includes('STALE_ROW_RELOAD'));

    // Client SELECTED_LOG_ROWS keys by bookingId and clears on loadInitialData()
    const h = createClientDomHarness({
      includeFooter: true,
      setTimeout: () => 1,
      rpcMockResults: {
        apiGetInitialAppData: () => env.sandbox.apiGetInitialAppData()
      }
    });
    h.clientCtx.initForm(env.sandbox.apiGetInitialAppData().data);
    h.clientCtx.toggleBookingLogRowSelection('t.bookAlpha', true);
    assert.strictEqual(h.clientCtx.window.SELECTED_LOG_ROWS.has('t.bookAlpha'), true);
    assert.strictEqual(h.clientCtx.window.SELECTED_LOG_ROWS.has(2), false, 'Must key by bookingId string, not rowNum integer');
    h.clientCtx.loadInitialData().catch(() => {});
    assert.strictEqual(h.clientCtx.window.SELECTED_LOG_ROWS.size, 0, 'loadInitialData() must clear SELECTED_LOG_ROWS');
  });

  test('TC-V340-R5', 'Stale reviewer decision or log edit with mismatched expectedStatus / expectedUpdatedAt returns CONFLICT_RELOAD', () => {
    const env = createV340Env({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
    const initialSnap = env.sandbox.apiGetInitialAppData().data;
    const loadedRec = initialSnap.pendingQueue.find(r => r.bookingId === 't.bookAlpha');
    assert(loadedRec && loadedRec.updatedAt, 'Initial payload must expose updatedAt revision token');

    // Reviewer A updates t.bookAlpha to NEEDS CLARIFICATION
    const revARes = env.sandbox.apiProcessTaltDecision({
      rowNum: loadedRec.rowNum,
      bookingId: 't.bookAlpha',
      expectedStatus: loadedRec.status,
      expectedUpdatedAt: loadedRec.updatedAt,
      status: 'NEEDS CLARIFICATION',
      labRoom: 'Bio Lab 1',
      supervisor: 'Mai',
      feedback: 'Specify volume'
    });
    assert.strictEqual(revARes.ok, true, revARes.message);

    // Reviewer B (still holding stale PENDING / stale updatedAt) attempts to APPROVE -> blocked with CONFLICT_RELOAD
    const staleStatusRes = env.sandbox.apiProcessTaltDecision({
      rowNum: loadedRec.rowNum,
      bookingId: 't.bookAlpha',
      expectedStatus: 'PENDING',
      status: 'APPROVED',
      labRoom: 'Chem Lab 2',
      supervisor: 'Fern',
      feedback: '',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1, approval: 'Approved' }],
      chemicals: []
    });
    assert.strictEqual(staleStatusRes.ok, false);
    assert(staleStatusRes.message.includes('CONFLICT_RELOAD'), 'Expected CONFLICT_RELOAD on stale status, got: ' + staleStatusRes.message);
    assert.strictEqual(env.backendSheets.Queue._rows[2][11], 'NEEDS CLARIFICATION', 'Concurrent stale decision must not overwrite Reviewer A decision');

    // Stale expectedUpdatedAt on apiUpdateBookingFromLog (even when expectedStatus matches) -> CONFLICT_RELOAD
    const staleLogEditRes = env.sandbox.apiUpdateBookingFromLog({
      rowNum: loadedRec.rowNum,
      bookingId: 't.bookAlpha',
      expectedStatus: 'NEEDS CLARIFICATION',
      expectedUpdatedAt: loadedRec.updatedAt,
      status: 'NEEDS CLARIFICATION',
      labRoom: 'Chem Lab 2',
      supervisor: 'Fern',
      feedback: 'Stale overwrite attempt',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1, approval: 'Pending' }],
      chemicals: [],
      adminPin: '9999',
      sendEmail: false
    });
    assert.strictEqual(staleLogEditRes.ok, false);
    assert(staleLogEditRes.message.includes('CONFLICT_RELOAD'), 'Expected CONFLICT_RELOAD on stale updatedAt, got: ' + staleLogEditRes.message);
  });

  test('TC-V340-S6', 'setupTriggers_() preserves unrelated project triggers; onBackendEdit() runs under lock and reverts invalid status edits', () => {
    const mkTrig = (fn) => ({ getHandlerFunction: () => fn });
    const env = createV340Env({
      existingTriggers: [
        mkTrig('onBackendEdit'),
        mkTrig('customExternalSyncJob'),
        mkTrig('sendDailyTaltDigest'),
        mkTrig('nightlyBackupToVault')
      ]
    });

    env.sandbox.setupTriggers_();
    assert.deepStrictEqual(env.deletedTriggers, ['onBackendEdit', 'sendDailyTaltDigest'], 'Must delete ONLY managed triggers');
    assert(!env.deletedTriggers.includes('customExternalSyncJob'));
    assert(!env.deletedTriggers.includes('nightlyBackupToVault'));
    assert.deepStrictEqual(env.createdTriggers, ['onBackendEdit', 'hidePastWeekRows', 'sendDailyTaltDigest', 'drainOutbox', 'reconcileOrphanDocTabs', 'runNightlySelfAudit']);

    // Manual edit of Queue row 3 (t.bookAlpha) to APPROVED while room/supervisor blank & item still Pending -> reverted under lock!
    env.lockEvents.length = 0;
    const queueSheet = env.backendSheets.Queue;
    queueSheet.getRange(3, 12).setValue('APPROVED');
    env.sandbox.onBackendEdit({
      source: env.sandbox.SpreadsheetApp.openById('SYNTH_BCK_SHEET_V340_0000002'),
      oldValue: 'PENDING',
      user: { getEmail: () => 'nattapat.poo@mahidol.ac.th' },
      range: {
        getSheet: () => queueSheet,
        getRow: () => 3,
        getColumn: () => 12
      }
    });
    assert(env.lockEvents.includes('tryLock') && env.lockEvents.includes('releaseLock'), 'onBackendEdit must acquire and release ScriptLock');
    assert.strictEqual(queueSheet._rows[2][11], 'PENDING', 'Invalid manual APPROVED edit with Pending items/missing room must revert to PENDING');

    // Valid manual edit (room + supervisor assigned, item Approved) succeeds under lock
    queueSheet.getRange(3, 10, 1, 4).setValues([[
      'Bio Lab 1',
      'Ms.Mai',
      'APPROVED',
      JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 1, approval: 'Approved' }])
    ]]);
    env.sandbox.onBackendEdit({
      source: env.sandbox.SpreadsheetApp.openById('SYNTH_BCK_SHEET_V340_0000002'),
      oldValue: 'PENDING',
      user: { getEmail: () => 'nattapat.poo@mahidol.ac.th' },
      range: {
        getSheet: () => queueSheet,
        getRow: () => 3,
        getColumn: () => 12
      }
    });
    assert.strictEqual(queueSheet._rows[2][11], 'APPROVED');
    assert(env.backendSheets.Logs._rows.length >= 2, 'Valid manual edit must record audit log');
  });

  test('TC-V340-S8', 'Oversized procedure/items or >= 45,000-char serialized JSON is rejected before writing to Sheets', () => {
    const env = createV340Env({ activeEmail: 'student1@student.mahidol.ac.th' });
    const initialRowCount = env.backendSheets.Queue._rows.length;

    // 1. Oversized procedure (> 12,000 chars)
    const hugeProcRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: '2026-12-02',
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }],
      chemicals: [],
      procedure: 'P'.repeat(13000),
      wasteDisposal: 'Sink'
    });
    assert.strictEqual(hugeProcRes.ok, false);
    assert(hugeProcRes.message.includes('VALIDATION_ERROR'));
    assert.strictEqual(env.backendSheets.Queue._rows.length, initialRowCount, 'Queue must not gain rows on oversized procedure');

    // 2. Too many equipment items (> 40 items)
    const tooManyItems = Array.from({ length: 45 }, (_, i) => ({ fromLab: 'No', name: `Item ${i + 1}`, qty: 1 }));
    const manyItemsRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: '2026-12-02',
      period: 'P6',
      equipment: tooManyItems,
      chemicals: [],
      procedure: 'Normal',
      wasteDisposal: 'Sink'
    });
    assert.strictEqual(manyItemsRes.ok, false);
    assert(manyItemsRes.message.includes('VALIDATION_ERROR'));
    assert.strictEqual(env.backendSheets.Queue._rows.length, initialRowCount);

    // 3. >= 45,000-char serialized JSON payload rejected before writing to Sheets
    const bloatedEquip = Array.from({ length: 10 }, (_, i) => ({
      fromLab: 'No',
      name: `Custom Gear ${i}`,
      qty: 1,
      extraBlob: 'X'.repeat(5000)
    }));
    const bloatedJsonRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: '2026-12-02',
      period: 'P6',
      equipment: bloatedEquip,
      chemicals: [],
      procedure: 'Normal',
      wasteDisposal: 'Sink'
    });
    assert.strictEqual(bloatedJsonRes.ok, false);
    assert(bloatedJsonRes.message.includes('45000'));
    assert.strictEqual(env.backendSheets.Queue._rows.length, initialRowCount);
  });

  test('TC-V340-S9', 'Missing webhook in ScriptProperties does NOT fall back to Config; student apiGetInitialAppData() omits taltRadioOrder', () => {
    const env = createV340Env({
      activeEmail: 'student1@student.mahidol.ac.th',
      configRows: [
        ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
        ['APP_VERSION', 'v3.4.0', 'STRING', '', ''],
        ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', '', ''],
        ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', '', ''],
        ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.ac.th', 'COMMA_LIST', '', ''],
        ['GCHAT_TALT_WEBHOOK_URL', 'https://chat.googleapis.com/v1/spaces/LEAKED_SHEET_HOOK/messages?key=k&token=t', 'STRING', '', '']
      ]
    });

    const cfg = env.sandbox.getConfigMap_(true);
    assert.strictEqual(cfg.GCHAT_TALT_WEBHOOK_URL, undefined, 'Config map must ignore legacy GCHAT_TALT_WEBHOOK_URL row');
    assert.strictEqual(env.sandbox.getTaltChatWebhookUrl_(cfg), '', 'Webhook resolver must return empty string when ScriptProperties unset');

    const subRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: '2026-12-02',
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }],
      chemicals: [],
      procedure: 'Test chat skip',
      wasteDisposal: 'Sink'
    });
    assert.strictEqual(subRes.ok, true, subRes.message);
    assert.strictEqual(env.sentChats.length, 0, 'Must NOT post to Config sheet webhook fallback');

    const stuInit = env.sandbox.apiGetInitialAppData();
    assert.strictEqual(stuInit.ok, true);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(stuInit.data, 'taltRadioOrder'), false, 'Student payload must omit taltRadioOrder');

    const staffEnv = createV340Env({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
    const staffInit = staffEnv.sandbox.apiGetInitialAppData();
    assert.strictEqual(Array.isArray(staffInit.data.taltRadioOrder), true, 'Staff payload retains taltRadioOrder');
  });

  test('TC-V340-S10', 'Hazcard helper & extractRichTextUrl_() reject javascript:/http:/unapproved hosts; no inline openChemPrepReceiptModalById onclick remains; Footer escapes preview fields', () => {
    const env = createV340Env();
    assert.strictEqual(env.sandbox.extractRichTextUrl_({ getLinkUrl: () => 'javascript:alert(1)' }), '');
    assert.strictEqual(env.sandbox.extractRichTextUrl_({ getLinkUrl: () => 'http://science.cleapss.org.uk/Resource/HC001.pdf' }), '', 'Non-https Hazcard URL must be rejected');
    assert.strictEqual(env.sandbox.extractRichTextUrl_({ getLinkUrl: () => 'https://evil.example.org/HC001.pdf' }), '', 'Unapproved host must be rejected');
    assert.strictEqual(
      env.sandbox.extractRichTextUrl_({ getLinkUrl: () => 'https://science.cleapss.org.uk/Resource/HC001.pdf' }),
      'https://science.cleapss.org.uk/Resource/HC001.pdf'
    );

    const h = createClientDomHarness({ includeFooter: true });
    const ctx = h.clientCtx;
    assert.strictEqual(
      ctx.renderChemNameWithHazcard('HCl', { hazcardUrl: 'javascript:alert(1)' }),
      'HCl'
    );
    assert.strictEqual(
      ctx.renderChemNameWithHazcard('HCl', { hazcardUrl: 'https://attacker.example.com/phish.pdf' }),
      'HCl'
    );
    assert(
      ctx.renderChemNameWithHazcard('HCl', { hazcardUrl: 'https://science.cleapss.org.uk/Resource/HC047a.pdf' }).includes('<a href="https://science.cleapss.org.uk/Resource/HC047a.pdf"'),
      'Approved CLEAPSS https link must render anchor'
    );

    const staffHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_StaffWorkflows.html'), 'utf8');
    assert(!/onclick\s*=\s*\\?"openChemPrepReceiptModalById\(/.test(staffHtml), 'No inline onclick="openChemPrepReceiptModalById(...)" may remain');

    const cardHtml = ctx.renderSingleChemPrepCardHtml({
      chemKey: 'hcl',
      chemicalName: 'Hydrochloric Acid',
      meta: { formula: 'HCl', type: 'Liquid', maxConcValue: 2, maxConcUnit: 'M', stockConcValue: 12, stockConcUnit: 'M' },
      activeItems: [],
      pendingItems: [],
      lockedBatches: [{
        batchId: 'PREP-1',
        soluteUsedText: '16.7 mL',
        flaskSplit: '100mL',
        preparedAt: '2026-12-01 09:00',
        preparedBy: 'Mek',
        prepNote: 'Dilute',
        includedRequests: [{ bookingId: "t.q'\"<img src=x onerror=alert(1)>", rowNum: 3, projectName: 'Alpha', date: '2026-12-01', period: 'P6', reqVolMl: 50, reqConc: 1, reqUnit: 'M', maxEqVolMl: 25 }]
      }]
    }, 0);
    assert(!cardHtml.includes('openChemPrepReceiptModalById('), 'Rendered chem prep card must use data-action delegation');
    assert(cardHtml.includes('data-action="open-chem-prep-receipt"'));
    assert(!cardHtml.includes('<img src=x'), 'Injected HTML in bookingId must be escaped');

    const footerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Footer.html'), 'utf8');
    assert(footerHtml.includes('esc(d.category)') && footerHtml.includes('esc(d.invalidSamples[0].reason)'), 'Footer previewStealthJsonImport must HTML-escape category and invalid reason');
    assert(!footerHtml.includes('stealthGChatStatus'), 'Dead #stealthGChatStatus lookup must be removed');
  });

  test('TC-V340-S12', 'extractDocAndTabIdFromUrl_() rejects non-Google-Docs URLs and grantSilentDocEditors_() skips disallowed email domains', () => {
    const env = createV340Env();
    const sheetUrlRes = env.sandbox.extractDocAndTabIdFromUrl_('https://docs.google.com/spreadsheets/d/SYNTH_SHEET_ID_123456789012345/edit');
    assert.strictEqual(sheetUrlRes.docId, '', 'Spreadsheet URL must be rejected');
    assert.strictEqual(sheetUrlRes.tabId, '', 'Spreadsheet URL tabId must be empty');

    const lookalikeRes = env.sandbox.extractDocAndTabIdFromUrl_('https://evil.example.org/docs.google.com/document/d/SYNTH_DOC_ID_123456789012345/edit');
    assert.strictEqual(lookalikeRes.docId, '', 'Lookalike origin must be rejected');
    assert.strictEqual(lookalikeRes.tabId, '', 'Lookalike origin tabId must be empty');

    const httpRes = env.sandbox.extractDocAndTabIdFromUrl_('http://docs.google.com/document/d/SYNTH_DOC_ID_123456789012345/edit');
    assert.strictEqual(httpRes.docId, '', 'Non-HTTPS Doc URL must be rejected');
    assert.strictEqual(httpRes.tabId, '', 'Non-HTTPS Doc URL tabId must be empty');

    const validParsed = env.sandbox.extractDocAndTabIdFromUrl_('https://docs.google.com/document/d/SYNTH_PROJ_DOC_ALPHA_0000001/edit?tab=t.abc_12');
    assert.strictEqual(validParsed.docId, 'SYNTH_PROJ_DOC_ALPHA_0000001');
    assert.strictEqual(validParsed.tabId, 't.abc_12');

    env.sandbox.grantSilentDocEditors_(
      'SYNTH_PROJ_DOC_ALPHA_0000001',
      'student1@student.mahidol.ac.th, attacker@untrusted-domain.org, exfil@external-mail.example'
    );
    const grantedEmails = env.sharedEditors.map(e => e.email.toLowerCase());
    assert(grantedEmails.includes('student1@student.mahidol.ac.th'), 'Allowed student domain must receive silent editor access');
    assert(!grantedEmails.includes('attacker@untrusted-domain.org'), 'Disallowed external domain must be skipped');
    assert(!grantedEmails.includes('exfil@external-mail.example'), 'Disallowed external domain must be skipped');
  });

  test('TC-V340-R4', 'Duplicate requestId submission returns original booking without creating a second Queue row or second Doc tab', () => {
    const env = createV340Env({ activeEmail: 'student1@student.mahidol.ac.th' });
    const beforeRows = env.backendSheets.Queue._rows.length;

    const payload = {
      projectId: 'G10-01',
      date: '2026-12-02',
      period: 'P6',
      requestId: 'req-v340-idemp-0001',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }],
      chemicals: [],
      procedure: 'First attempt',
      wasteDisposal: 'Sink'
    };

    const firstRes = env.sandbox.apiSubmitStudentBooking(payload);
    assert.strictEqual(firstRes.ok, true, firstRes.message);
    assert.strictEqual(env.backendSheets.Queue._rows.length, beforeRows + 1);
    env.sandbox.drainOutbox_();
    assert.strictEqual(env.getDocTabCounter(), 1);

    // Retry with identical requestId -> returns original booking without creating a 2nd Queue row or Doc tab
    const retryRes = env.sandbox.apiSubmitStudentBooking(payload);
    assert.strictEqual(retryRes.ok, true, retryRes.message);
    assert.strictEqual(retryRes.data.bookingId, firstRes.data.bookingId);
    assert.strictEqual(retryRes.data.deduplicated, true);
    assert.strictEqual(env.backendSheets.Queue._rows.length, beforeRows + 1, 'Idempotent retry must not append a duplicate Queue row');
    assert.strictEqual(env.getDocTabCounter(), 1, 'Idempotent retry must not create a duplicate Google Doc tab');

    // Distinct requestId targeting the same active (project, date, period) slot is blocked by duplicate slot guard
    const dupSlotRes = env.sandbox.apiSubmitStudentBooking(Object.assign({}, payload, {
      requestId: 'req-v340-idemp-0002'
    }));
    assert.strictEqual(dupSlotRes.ok, false, 'Second distinct booking on same active project/date/period must be rejected');
    assert(dupSlotRes.message.includes('already has an active booking'));
    assert.strictEqual(env.backendSheets.Queue._rows.length, beforeRows + 1);
  });

  const failed = results.filter(r => !r.passed);
  console.log(`\n=== v3.4.0 Hardening Tests Summary: ${results.length - failed.length}/${results.length} passed ===`);
  if (failed.length > 0) process.exit(1);
}

runV340HardeningTests();
