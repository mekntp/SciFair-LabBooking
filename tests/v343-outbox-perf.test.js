/**
 * @file tests/v343-outbox-perf.test.js
 * @purpose Offline Verification Suite for Phase 2 (v3.4.3 — Outbox Resilience, Performance, Cleanup & Read-Only CI):
 *   - TC-V343-R1: apiSubmitStudentBooking() & apiSubmitStudentClarification() never call Docs/Gmail/Chat inside withScriptLock_(), set SyncStatus='DOC:PENDING', and enqueue jobs in Backend!Outbox
 *   - TC-V343-R3: Outbox drain claims job (RUNNING + lease), executes outside lock, backs off (1/5/15/60m), marks DEAD after 6 attempts + Chat alert, coalesces DOC_SYNC, checks MailApp.getRemainingDailyQuota(), writes email sent-marker (at-most-once)
 *   - TC-V343-P2P5: applyDataValidations_() not called per submit/block; rebuildScheduleSlotsBatch_() reads sheets once; readSupervisorsDirectory_() & getLabInventoryList_() memoized; Set/Map lookup used for Queue project matching
 *   - TC-V343-P6P7: Tutorial cache keys stay < 90 KB; doGet() omits staff partials/scripts for students
 *   - TC-V343-M3: tests/gas-unit.test.js aggregates all suite results before exiting; test/run_tests.js deleted; package.json & read-only .github/workflows/ci.yml exist; unified item labels & HtmlService safety
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const {
  ROOT_DIR,
  APP_SCRIPT_DIR,
  loadAppScriptFiles,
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

function addDaysYmd(offsetDays) {
  const dt = new Date(Date.now() + offsetDays * 86400000);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const D1 = addDaysYmd(7);
const D2 = addDaysYmd(8);

function createV343Env(opts = {}) {
  const activeEmail = opts.activeEmail || 'nattapat.poo@mahidol.ac.th';
  const callsWhileLocked = [];
  const docCalls = [];
  const gmailSent = [];
  const mailAppSent = [];
  const chatSent = [];
  const lockService = makeLockServiceMock();
  const scriptProps = makeScriptPropertiesMock(opts.props || {});
  const scriptCache = makeScriptCacheMock(opts.cache || {});
  let remainingQuota = opts.remainingQuota !== undefined ? opts.remainingQuota : 100;
  let docShouldThrow = Boolean(opts.docShouldThrow);
  let saveAndCloseCount = 0;

  const studentSheets = {
    Projects: makeSheet('Projects', opts.projectRows || [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Student Emails', 'Science Teacher', 'Subject', 'Approval', 'Google Doc URL'],
      ['Dummy', 'Test', 'Mek Tester', '10-1', 'nattapat.poo@mahidol.ac.th, student1@student.mahidol.ac.th', 'Ms.Fay', 'Biology', 'Approved', 'https://docs.google.com/document/d/DUMMY_DOC_V343_0000000001/edit']
    ]),
    Schedule: makeSheet('Schedule', [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      [D1, 'Day A', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      [D1, 'Day A', 'Regular', 'P8', '', 'OPEN', '', '', ''],
      [D2, 'Day B', 'Regular', 'P6', '', 'OPEN', '', '', '']
    ]),
    Supervisors: makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th', 'Mr.'],
      ['Fay', 'Teacher', 'fay@mahidol.ac.th', 'Ms.']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes'],
      ['Equipment', 'Hotplate', 'Equipment', 10, 'pcs', ''],
      ['Chemical', 'Sodium Chloride', 'Solid', 500, 'g', '']
    ])
  };

  const backendSheets = {
    Config: makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.4.3', 'STRING', 'Active version', '2026-12-18 14:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Lead time', '2026-12-18 14:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', 'Lock', '2026-12-18 14:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-12-18 14:00:00'],
      ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Cap', '2026-12-18 14:00:00'],
      ['SENDER_ALIAS_EMAIL', 'talt.muids@mahidol.ac.th', 'STRING', 'Alias', '2026-12-18 14:00:00'],
      ['WEBAPP_EXEC_URL', 'https://script.google.com/macros/s/EXEC/exec', 'STRING', 'URL', '2026-12-18 14:00:00']
    ]),
    Queue: makeSheet('Queue', opts.queueRows || [
      [
        'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members',
        'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status',
        'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab',
        'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON',
        'Subject', 'Risk Assessment JSON', 'Source Booking ID', 'Open Slots', 'SyncStatus'
      ]
    ]),
    Logs: makeSheet('Logs', [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab']
    ]),
    Stats: makeSheet('Stats', [
      ['Timestamp', 'ActorEmail', 'Role', 'EventType', 'TargetView', 'Details']
    ]),
    TutorialStatus: makeSheet('TutorialStatus', opts.tutorialRows || [
      ['ActorEmail', 'Role', 'StudentCompleted', 'TeacherCompleted', 'StaffCompleted', 'LastAction', 'UpdatedAt', 'AppVersion']
    ])
  };

  // Instrument getDataRange read counts
  const readCounts = { Queue: 0, Schedule: 0, Supervisors: 0, 'Lab Inventory': 0 };
  const wrapReadCounter = (sheet, key) => {
    const orig = sheet.getDataRange;
    sheet.getDataRange = () => {
      readCounts[key]++;
      return orig();
    };
  };
  wrapReadCounter(backendSheets.Queue, 'Queue');
  wrapReadCounter(studentSheets.Schedule, 'Schedule');
  wrapReadCounter(studentSheets.Supervisors, 'Supervisors');
  wrapReadCounter(studentSheets['Lab Inventory'], 'Lab Inventory');

  const studentWB = makeWorkbook(studentSheets);
  const backendWB = makeWorkbook(backendSheets);

  let tabCounter = 1;
  const makeDummyTab = (id, title) => ({
    getId: () => id,
    getTitle: () => title,
    asDocumentTab: () => ({
      getBody: () => ({
        getNumChildren: () => 0,
        getChild: () => ({ getText: () => '', copy: () => ({ getType: () => 'PARAGRAPH', asParagraph: () => ({}) }) }),
        appendParagraph: () => {},
        appendTable: () => {},
        appendListItem: () => {},
        removeChild: () => {},
        replaceText: () => {},
        getTables: () => [],
        getParagraphs: () => []
      }),
      getNamedRanges: () => [],
      newRange: () => ({ addElement: () => ({ build: () => ({}) }) }),
      addNamedRange: () => {}
    })
  });

  const tabsByDoc = {
    DUMMY_DOC_V343_0000000001: [makeDummyTab('t.0', 'Proposal Info')],
    TPL_DOC_ID: [makeDummyTab('t.tpl', 'Template')]
  };

  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map,
    parseInt, parseFloat, isNaN, encodeURIComponent,
    Logger: { log: () => {} },
    Utilities: {
      formatDate: (d, _tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const day = String(dt.getDate()).padStart(2, '0');
        const hh = String(dt.getHours()).padStart(2, '0');
        const mm = String(dt.getMinutes()).padStart(2, '0');
        const ss = String(dt.getSeconds()).padStart(2, '0');
        if (fmt === 'yyyy-MM-dd') return `${y}-${m}-${day}`;
        if (fmt === 'yyyyMMdd') return `${y}${m}${day}`;
        if (fmt === 'yyyyMMddHHmmss') return `${y}${m}${day}${hh}${mm}${ss}`;
        if (fmt === 'yyyyMMdd-HHmmss') return `${y}${m}${day}-${hh}${mm}${ss}`;
        if (fmt === 'yyyy-MM-dd HH:mm') return `${y}-${m}-${day} ${hh}:${mm}`;
        return `${y}-${m}-${day} ${hh}:${mm}:${ss}`;
      },
      getUuid: () => 'abcd1234-5678-90ef-1234-567890abcdef',
      sleep: () => {
        if (lockService._state.locked) callsWhileLocked.push('Utilities.sleep');
      },
      newBlob: (s) => ({ getBytes: () => Buffer.from(String(s), 'utf8') })
    },
    PropertiesService: scriptProps,
    CacheService: scriptCache,
    LockService: lockService,
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => 'nattapat.poo@mahidol.ac.th' })
    },
    SpreadsheetApp: {
      openById: (id) => (id === 'STU_SHEET_ID' ? studentWB : backendWB),
      flush: () => {},
      newDataValidation: () => ({
        requireValueInList: () => ({
          setAllowInvalid: () => ({ build: () => ({}) }),
          build: () => ({})
        })
      })
    },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'PARAGRAPH', TABLE: 'TABLE', LIST_ITEM: 'LIST_ITEM' },
      openById: (docId) => {
        if (lockService._state.locked) callsWhileLocked.push('DocumentApp.openById');
        docCalls.push({ fn: 'DocumentApp.openById', docId, locked: lockService._state.locked });
        if (docShouldThrow && docId !== 'TPL_DOC_ID') {
          return {
            getTabs: () => { throw new Error('Transient Docs API error'); },
            getTab: () => { throw new Error('Transient Docs API error'); },
            saveAndClose: () => { saveAndCloseCount++; }
          };
        }
        const list = tabsByDoc[docId] || [makeDummyTab('t.0', 'Tab 1')];
        return {
          getTabs: () => list,
          getTab: (tid) => list.find(t => t.getId() === tid) || null,
          saveAndClose: () => { saveAndCloseCount++; }
        };
      }
    },
    Docs: {
      Documents: {
        batchUpdate: (body, docId) => {
          if (lockService._state.locked) callsWhileLocked.push('Docs.Documents.batchUpdate');
          docCalls.push({ fn: 'Docs.Documents.batchUpdate', docId, locked: lockService._state.locked });
          if (docShouldThrow) throw new Error('Docs API 503');
          const tid = `t.v343_${tabCounter++}`;
          const title = body.requests[0].addDocumentTab.tabProperties.title;
          if (!tabsByDoc[docId]) tabsByDoc[docId] = [];
          tabsByDoc[docId].push(makeDummyTab(tid, title));
          return { replies: [{ addDocumentTab: { tabProperties: { tabId: tid, title } } }] };
        }
      }
    },
    Drive: {
      Permissions: {
        create: () => {}
      }
    },
    GmailApp: {
      getAliases: () => ['talt.muids@mahidol.ac.th'],
      sendEmail: (to, subject, body, gOpts) => {
        if (lockService._state.locked) callsWhileLocked.push('GmailApp.sendEmail');
        gmailSent.push({ to, subject, body, opts: gOpts, locked: lockService._state.locked });
      }
    },
    MailApp: {
      getRemainingDailyQuota: () => remainingQuota,
      sendEmail: (mOpts) => {
        if (lockService._state.locked) callsWhileLocked.push('MailApp.sendEmail');
        mailAppSent.push(Object.assign({ locked: lockService._state.locked }, mOpts));
      }
    },
    UrlFetchApp: {
      fetch: (url, params) => {
        if (lockService._state.locked) callsWhileLocked.push('UrlFetchApp.fetch');
        chatSent.push({ url, payload: JSON.parse(params.payload), locked: lockService._state.locked });
        return { getResponseCode: () => 200, getContentText: () => '{}' };
      }
    },
    ScriptApp: {
      getService: () => ({ getUrl: () => 'https://script.google.com/dev' }),
      getProjectTriggers: () => [],
      deleteTrigger: () => {},
      newTrigger: () => ({
        forSpreadsheet: () => ({ onEdit: () => ({ create: () => {} }) }),
        timeBased: () => ({
          onWeekDay: () => ({ atHour: () => ({ create: () => {} }) }),
          everyDays: () => ({ atHour: () => ({ nearMinute: () => ({ create: () => {} }), create: () => {} }) }),
          everyMinutes: () => ({ create: () => {} })
        })
      }),
      WeekDay: { SATURDAY: 'SATURDAY' }
    },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' },
      createHtmlOutput: (html) => ({
        _html: html,
        setTitle: function () { return this; },
        getContent: function () { return this._html; }
      }),
      createTemplateFromFile: (name) => {
        const tpl = {
          _file: name,
          evaluate: function () {
            return {
              _template: tpl,
              setTitle: function () { return this; },
              addMetaTag: function () { return this; },
              setXFrameOptionsMode: function () { return this; }
            };
          }
        };
        return tpl;
      }
    }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox);

  return {
    sandbox,
    studentSheets,
    backendSheets,
    callsWhileLocked,
    docCalls,
    gmailSent,
    mailAppSent,
    chatSent,
    lockService,
    scriptCache,
    readCounts,
    setDocShouldThrow: (v) => { docShouldThrow = Boolean(v); },
    setRemainingQuota: (v) => { remainingQuota = Number(v); },
    getSaveAndCloseCount: () => saveAndCloseCount
  };
}

console.log('\n--- Running Phase 2 (v3.4.3) Outbox Resilience, Perf, Cleanup & CI Suite ---');

// TC-V343-R1: Short-lock critical section & Backend!Outbox enqueue
test('TC-V343-R1', 'apiSubmitStudentBooking() & apiSubmitStudentClarification() never call Docs/Gmail/Chat/sleep inside ScriptLock and enqueue Outbox jobs', () => {
  const env = createV343Env({ activeEmail: 'student1@student.mahidol.ac.th' });
  const res = env.sandbox.apiSubmitStudentBooking({
    projectId: 'Dummy',
    date: D1,
    period: 'P6',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }],
    chemicals: [],
    procedure: 'Heat sample',
    wasteDisposal: 'Sink'
  });
  assert.strictEqual(res.ok, true, res.message);
  assert.strictEqual(res.data.syncStatus, 'DOC:PENDING', 'New booking must return DOC:PENDING');
  assert.strictEqual(env.callsWhileLocked.length, 0, `Forbidden calls inside ScriptLock: ${env.callsWhileLocked.join(', ')}`);
  assert.strictEqual(env.docCalls.length, 0, 'Docs API must not be called synchronously during submit');
  assert.strictEqual(env.chatSent.length, 0, 'Google Chat must not be called synchronously during submit');

  const outboxRows = env.backendSheets.Outbox._rows;
  assert.strictEqual(outboxRows[0][0], 'JobId', 'Backend!Outbox must be auto-created with canonical headers');
  const jobTypes = outboxRows.slice(1).map(r => r[3]);
  assert(jobTypes.includes('DOC_CREATE'), 'Backend!Outbox must contain DOC_CREATE job');
  assert(jobTypes.includes('CHAT_SUBMIT'), 'Backend!Outbox must contain CHAT_SUBMIT job');

  // Clarification also stays lock-free for Docs/Gmail
  env.backendSheets.Queue._rows[1][11] = 'NEEDS CLARIFICATION';
  env.backendSheets.Queue._rows[1][14] = 'https://docs.google.com/document/d/DUMMY_DOC_V343_0000000001/edit?tab=t.0';
  const clarRes = env.sandbox.apiSubmitStudentClarification({
    rowNum: 2,
    bookingId: res.data.bookingId,
    clarificationNote: 'Updated to 50C'
  });
  assert.strictEqual(clarRes.ok, true, clarRes.message);
  assert.strictEqual(env.callsWhileLocked.length, 0, `Clarification must not call Docs/Gmail inside lock: ${env.callsWhileLocked.join(', ')}`);
  const postClarTypes = env.backendSheets.Outbox._rows.slice(1).map(r => r[3]);
  assert(postClarTypes.includes('DOC_SYNC'), 'Clarification must enqueue DOC_SYNC');
  assert(postClarTypes.includes('NOTIFY_CLARIFY'), 'Clarification must enqueue NOTIFY_CLARIFY');
});

// TC-V343-R3: Outbox drain lifecycle, backoff (1/5/15/60m), DEAD after 6 attempts + Chat alert, DOC_SYNC coalescing, MailApp quota & at-most-once sent-marker
test('TC-V343-R3', 'Outbox drain executes outside lock, backs off 1/5/15/60m, marks DEAD after 6 attempts, coalesces DOC_SYNC, checks MailApp quota & enforces at-most-once email', () => {
  const env = createV343Env({ activeEmail: 'student1@student.mahidol.ac.th', docShouldThrow: true });
  const sub = env.sandbox.apiSubmitStudentBooking({
    projectId: 'Dummy',
    date: D1,
    period: 'P6',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }],
    chemicals: [],
    procedure: 'Test retry',
    wasteDisposal: 'Sink'
  });
  assert.strictEqual(sub.ok, true);

  // Run 6 failing attempts on DOC_CREATE; verify 1, 5, 15, 60m backoff then DEAD + Chat alert
  const outboxSheet = env.backendSheets.Outbox;
  // Remove CHAT_SUBMIT row so only DOC_CREATE is tested in this loop
  outboxSheet._rows.length = 2;
  const expectedBackoffsMin = [1, 5, 15, 60, 60];
  for (let attempt = 1; attempt <= 6; attempt++) {
    // Force job due now
    outboxSheet._rows[1][7] = new Date(Date.now() - 1000).toISOString();
    const beforeMs = Date.now();
    env.sandbox.CacheService.getScriptCache().remove('THROTTLE_DRAIN_OUTBOX');
    const sum = env.sandbox.drainOutbox_(5);
    assert(sum.processed >= 1, 'Expected at least 1 processed job');
    assert.strictEqual(env.callsWhileLocked.length, 0, 'Outbox execution must run outside ScriptLock');
    if (attempt < 6) {
      assert.strictEqual(outboxSheet._rows[1][5], 'FAILED');
      const nextMs = new Date(String(outboxSheet._rows[1][7]).replace(/^'/, '')).getTime();
      const diffMin = Math.round((nextMs - beforeMs) / 60000);
      assert(Math.abs(diffMin - expectedBackoffsMin[attempt - 1]) <= 1, `Attempt ${attempt} expected ~${expectedBackoffsMin[attempt - 1]}m backoff, got ${diffMin}m`);
    } else {
      assert.strictEqual(outboxSheet._rows[1][5], 'DEAD', 'Job must be marked DEAD after 6 attempts');
      assert(env.chatSent.some(c => c.payload.cardsV2[0].card.header.title.includes('DEAD')), 'DEAD job must post Google Chat alert');
    }
  }
  // Verify try/finally saveAndClose() ran even when DocumentApp threw
  assert(env.getSaveAndCloseCount() >= 6, 'saveAndClose() must execute inside try/finally on error');

  // Coalescing DOC_SYNC: multiple pending DOC_SYNC jobs for same booking -> only 1 runs
  env.setDocShouldThrow(false);
  env.backendSheets.Queue._rows[1][14] = 'https://docs.google.com/document/d/DUMMY_DOC_V343_0000000001/edit?tab=t.0';
  const beforeDocCalls = env.docCalls.length;
  outboxSheet._rows.push(['JOB-S1', new Date().toISOString(), sub.data.bookingId, 'DOC_SYNC', '', 'PENDING', 0, new Date(Date.now() - 1000).toISOString(), '', '', '', '']);
  outboxSheet._rows.push(['JOB-S2', new Date().toISOString(), sub.data.bookingId, 'DOC_SYNC', '', 'PENDING', 0, new Date(Date.now() - 1000).toISOString(), '', '', '', '']);
  env.sandbox.CacheService.getScriptCache().remove('THROTTLE_DRAIN_OUTBOX');
  env.sandbox.drainOutbox_(10);
  assert.strictEqual(outboxSheet._rows[2][9], 'COALESCED', 'Earlier DOC_SYNC row must be marked COALESCED');
  assert.strictEqual(outboxSheet._rows[3][5], 'DONE', 'Latest DOC_SYNC row must be marked DONE');
  assert.strictEqual(env.docCalls.slice(beforeDocCalls).filter(c => c.fn === 'DocumentApp.openById').length, 2, 'Multiple DOC_SYNC jobs for same booking must coalesce into 1 execution');

  // MailApp quota check + at-most-once sent-marker
  env.setRemainingQuota(0);
  outboxSheet._rows.push(['JOB-M1', new Date().toISOString(), sub.data.bookingId, 'NOTIFY_DECISION', `${sub.data.bookingId}|APPROVED|v1`, 'PENDING', 0, new Date(Date.now() - 1000).toISOString(), '', '', '', '']);
  env.sandbox.CacheService.getScriptCache().remove('THROTTLE_DRAIN_OUTBOX');
  env.sandbox.drainOutbox_(10);
  const mailRow = outboxSheet._rows[outboxSheet._rows.length - 1];
  assert.strictEqual(mailRow[5], 'FAILED', 'Zero MailApp quota must fail job for retry');
  assert(String(mailRow[9]).includes('MAIL_QUOTA_EXCEEDED'), 'LastError must record MAIL_QUOTA_EXCEEDED');
  assert.strictEqual(env.gmailSent.length, 0, 'No email should send when quota is 0');

  // Restore quota -> sends once, then duplicate job with same dedupeKey skips send (at-most-once)
  env.setRemainingQuota(50);
  mailRow[7] = new Date(Date.now() - 1000).toISOString();
  env.sandbox.CacheService.getScriptCache().remove('THROTTLE_DRAIN_OUTBOX');
  env.sandbox.drainOutbox_(10);
  assert.strictEqual(mailRow[5], 'DONE');
  const sentAfterFirst = env.gmailSent.length;
  assert.strictEqual(sentAfterFirst, 1, 'Email should send once when quota available');

  outboxSheet._rows.push(['JOB-M2', new Date().toISOString(), sub.data.bookingId, 'NOTIFY_DECISION', `${sub.data.bookingId}|APPROVED|v1`, 'PENDING', 0, new Date(Date.now() - 1000).toISOString(), '', '', '', '']);
  env.sandbox.CacheService.getScriptCache().remove('THROTTLE_DRAIN_OUTBOX');
  env.sandbox.drainOutbox_(10);
  assert.strictEqual(env.gmailSent.length, sentAfterFirst, 'Sent-marker must enforce at-most-once email delivery');
});

// TC-V343-P2P5: No per-submit applyDataValidations_, batched schedule rebuild, memoized directories, Set/Map lookup
test('TC-V343-P2P5', 'No per-submit applyDataValidations_(), batched Schedule rebuild reads sheets once, memoized directories & Set/Map project lookup', () => {
  const env = createV343Env({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
  const res = env.sandbox.apiSubmitStudentBooking({
    projectId: 'Dummy',
    date: D1,
    period: 'P6',
    equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }],
    chemicals: [],
    procedure: 'Fast write',
    wasteDisposal: 'Sink'
  });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(Object.keys(env.backendSheets.Queue._validations).length, 0, 'applyDataValidations_() must NOT run on per-booking submit');

  // Batched schedule rebuild reads Queue and Schedule once for multiple slots
  env.readCounts.Queue = 0;
  env.readCounts.Schedule = 0;
  env.sandbox.rebuildScheduleSlotsBatch_([
    { dateStr: D1, period: 'P6' },
    { dateStr: D1, period: 'P8' },
    { dateStr: D2, period: 'P6' }
  ]);
  assert.strictEqual(env.readCounts.Queue, 1, 'rebuildScheduleSlotsBatch_ must read Queue once');
  assert.strictEqual(env.readCounts.Schedule, 1, 'rebuildScheduleSlotsBatch_ must read Schedule once');

  // Per-execution memoization for readSupervisorsDirectory_() and getLabInventoryList_()
  env.sandbox.invalidateSupervisorsCache_();
  env.sandbox.invalidateLabInventoryCache_();
  env.readCounts.Supervisors = 0;
  env.readCounts['Lab Inventory'] = 0;
  env.sandbox.readSupervisorsDirectory_();
  env.sandbox.readSupervisorsDirectory_();
  env.sandbox.getLabInventoryList_();
  env.sandbox.getLabInventoryList_();
  assert.strictEqual(env.readCounts.Supervisors, 1, 'readSupervisorsDirectory_() must be memoized per execution');
  assert.strictEqual(env.readCounts['Lab Inventory'], 1, 'getLabInventoryList_() must be memoized per execution');

  // Set/Map project lookup
  const idx = env.sandbox.buildProjectLookupIndex_([{ projectId: 'G10-01', name: 'Enzyme Study' }]);
  assert.strictEqual(env.sandbox.matchesProjectLookup_('G10-01: Enzyme Study', idx), true);
  assert.strictEqual(env.sandbox.matchesProjectLookup_('Enzyme Study', idx), true);
  assert.strictEqual(env.sandbox.matchesProjectLookup_('G11-99: Other', idx), false);
});

// TC-V343-P6P7: Tutorial cache < 90 KB chunking & doGet() student payload slimming
test('TC-V343-P6P7', 'Tutorial CacheService keys stay < 90 KB and doGet() omits staff UI partials/scripts for students', () => {
  // Generate enough tutorial rows to exceed 90 KB in a single JSON blob
  const bigRows = [['ActorEmail', 'Role', 'StudentCompleted', 'TeacherCompleted', 'StaffCompleted', 'LastAction', 'UpdatedAt', 'AppVersion']];
  for (let i = 0; i < 1200; i++) {
    bigRows.push([`student_${String(i).padStart(4, '0')}_long_email_address_test@student.mahidol.ac.th`, 'Student', true, false, false, 'COMPLETED', '2026-12-18 10:00:00', 'v3.4.3']);
  }
  const env = createV343Env({ activeEmail: 'student1@student.mahidol.ac.th', tutorialRows: bigRows });
  const map = env.sandbox.getTutorialStatusMap_(true);
  assert.strictEqual(Object.keys(map).length, 1200);
  assert(env.scriptCache._putLog.length >= 2, 'Large tutorial map must be split into multiple cache keys');
  env.scriptCache._putLog.forEach(entry => {
    assert(entry.bytes < 90000, `Cache key ${entry.key} exceeded 90 KB (${entry.bytes} bytes)`);
  });

  // doGet() sets includeStaffUi = false for students, true for staff
  const stuHtmlOut = env.sandbox.doGet({});
  assert.strictEqual(stuHtmlOut._template.includeStaffUi, false, 'doGet() must set includeStaffUi=false for students');

  const staffEnv = createV343Env({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
  const staffHtmlOut = staffEnv.sandbox.doGet({});
  assert.strictEqual(staffHtmlOut._template.includeStaffUi, true, 'doGet() must set includeStaffUi=true for staff');

  const indexSrc = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Index.html'), 'utf8');
  assert(indexSrc.includes('includeStaffUi') && indexSrc.includes("include_('Script_StaffWorkflows')"), 'Index.html must gate Script_StaffWorkflows behind includeStaffUi');
});

// TC-V343-M3: Aggregated runner, deleted legacy test/run_tests.js, package.json, read-only CI, HtmlService safety
test('TC-V343-M3', 'gas-unit.test.js aggregates all failures, test/run_tests.js deleted, package.json & read-only CI exist, HtmlService safety preserved', () => {
  assert.strictEqual(fs.existsSync(path.join(ROOT_DIR, 'test', 'run_tests.js')), false, 'Legacy test/run_tests.js forwarder must be deleted');

  const runnerSrc = fs.readFileSync(path.join(ROOT_DIR, 'tests', 'gas-unit.test.js'), 'utf8');
  assert(runnerSrc.includes('failures.push') && runnerSrc.includes('v343-outbox-perf.test.js'), 'gas-unit.test.js must aggregate all failures and include v343-outbox-perf.test.js');

  const pkgPath = path.join(ROOT_DIR, 'package.json');
  assert(fs.existsSync(pkgPath), 'package.json must exist');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  assert(pkg.engines && pkg.engines.node, 'package.json must pin Node engines');
  assert(pkg.devDependencies['@playwright/test'], 'package.json must include @playwright/test');
  assert(pkg.devDependencies['@types/google-apps-script'], 'package.json must include @types/google-apps-script');
  assert(pkg.devDependencies['eslint-plugin-no-unsanitized'], 'package.json must include eslint-plugin-no-unsanitized');

  const ciPath = path.join(ROOT_DIR, '.github', 'workflows', 'ci.yml');
  assert(fs.existsSync(ciPath), '.github/workflows/ci.yml must exist');
  const ciSrc = fs.readFileSync(ciPath, 'utf8');
  assert(ciSrc.includes('node tests/gas-unit.test.js'), 'CI must run node tests/gas-unit.test.js');
  assert(!/clasp\s+(push|deploy)/i.test(ciSrc), 'CI must be strictly read-only and never run clasp push/deploy');

  // HtmlService Safety Rule: 0 backticks inside <script> blocks
  const htmlFiles = ['Footer.html', 'Script_State.html', 'Script_StaffWorkflows.html', 'Script_BookingForm.html', 'Script_CalendarViews.html'];
  htmlFiles.forEach(f => {
    const raw = fs.readFileSync(path.join(APP_SCRIPT_DIR, f), 'utf8');
    const blocks = [...raw.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
    blocks.forEach(b => {
      assert(!b[1].includes('`'), `${f} <script> block must contain 0 backticks`);
    });
  });
});

console.log(`\nPhase 2 (v3.4.3) Results: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
