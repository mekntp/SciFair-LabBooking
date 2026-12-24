/**
 * @file tests/core-security.test.js
 * @purpose Consolidated Offline GAS Security, Config Sync, LockService, Formula Sanitization, Public Function Allowlist & Core Client Formatting Tests.
 * (Consolidated from legacy test/run_tests.js onto tests/helpers/gas-sandbox.js)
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

function createGasEnv(options = {}) {
  const activeEmail = options.activeEmail !== undefined ? options.activeEmail : 'student1@student.mahidol.ac.th';
  const effectiveEmail = options.effectiveEmail !== undefined ? options.effectiveEmail : 'admin.test@mahidol.ac.th';
  const tryLockSucceeds = options.tryLockSucceeds !== undefined ? options.tryLockSucceeds : true;

  const logs = [];
  const sentEmails = [];
  const flushCalls = [];
  const lockEvents = [];
  const docCalls = [];
  const cacheStore = options.cacheStore || {};
  const scriptProps = Object.assign({
    STUDENT_SHEET_ID: 'SYNTH_STUDENT_SHEET_0000000001',
    BACKEND_SHEET_ID: 'SYNTH_BACKEND_SHEET_0000000002',
    TEMPLATE_DOC_ID: 'SYNTH_TEMPLATE_DOC_00000000003',
    TEST_DOC_ID: 'SYNTH_TEST_SANDBOX_DOC_0000004',
    PROPOSAL_GENERATOR_SHEET_ID: 'SYNTH_PROPOSAL_SHEET_000000005',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/STUB_DEV/dev',
    SUPERADMIN_EMAIL: 'admin.test@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '9999',
    SUPPORT_CONTACT_EMAIL: 'support@mahidol.ac.th'
  }, options.scriptProps || {});
  let uuidCounter = 0;

  const studentSheets = {
    'Schedule': makeSheet('Schedule', [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-12-01', 'A', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P8', '', 'OPEN', '', '', ''],
      ['2026-12-05', 'E', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2026-12-05', 'E', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-12-05', 'E', 'Regular', 'P8', '', 'OPEN', '', '', '']
    ]),
    'Temp': makeSheet('Temp', [
      ['Date', 'DayType', 'BellSchedule'],
      ['2026-12-01', 'A', 'Regular'],
      ['2026-12-05', 'E', 'Regular']
    ]),
    'Projects': makeSheet('Projects', [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['G10-01', 'Team One Enzyme', 'Alice, Bob', '1001', 'Mr. TeacherA', 'Approved', 'Biology', 'student1@student.mahidol.ac.th', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit'],
      ['G11-02', 'Team Two Polymer', 'Cara, Dan', '1102', 'Mr. TeacherA', 'Approved', 'Chemistry', 'student2@student.mahidol.edu', 'https://docs.google.com/document/d/1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2/edit']
    ]),
    'Supervisors': makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address'],
      ['Mek', 'Admin', 'admin.test@mahidol.ac.th'],
      ['Mai', 'TA', 'ta1@mahidol.ac.th'],
      ['Mr. TeacherA', 'Teacher', 'teacher1@mahidol.ac.th'],
      ['Dr. HoD', 'HoD', 'hod1@mahidol.ac.th'],
      ['LegacyUser', 'TALT', 'legacy@mahidol.ac.th']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', [
      ['Category', 'Item', 'Type', 'Total Stock', 'Unit', 'Notes'],
      ['Equipment', 'Hotplate', 'Tool', 5, 'pcs', ''],
      ['Chemical', 'HCl', 'Liquid', 100, 'mL', '']
    ])
  };

  const configRows = options.initialConfigRows || [
    ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
    ['APP_VERSION', 'v2.4.0a', 'STRING', 'Old version', '2026-11-20 10:00:00'],
    ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Min advance days', '2026-11-20 10:00:00'],
    ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'true', 'BOOLEAN', 'Lock toggle', '2026-11-20 10:00:00'],
    ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-11-20 10:00:00'],
    ['WHITELIST_EMAILS', 'qa.whitelist.placeholder@example.org', 'COMMA_LIST', 'Whitelist', '2026-11-20 10:00:00'],
    ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Soft cap', '2026-11-20 10:00:00'],
    ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Digest', '2026-11-20 10:00:00'],
    ['SUPERADMIN_EMAIL', 'admin.test@mahidol.ac.th', 'STRING', 'SuperAdmin', '2026-11-20 10:00:00']
  ];

  const queueRows = options.initialQueueRows || [
    ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback'],
    ['SF-SEED-001', '2026-11-25 08:00', '2026-12-01', 'P6', 'G10-01: Team One Enzyme', 'G10', 'Alice, Bob (1001)', 'student1@student.mahidol.ac.th', 'Mr. TeacherA', 'Bio Lab 1', 'Mai', 'NEEDS CLARIFICATION', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 3 }]), '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.1', 'Check temp']
  ];

  const backendSheets = {
    'Config': makeSheet('Config', configRows),
    'Queue': makeSheet('Queue', queueRows),
    'Logs': makeSheet('Logs', [['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL']])
  };

  const docsCreated = {};
  const sandbox = {
    console, Date, Math, JSON, Set, Array, String, Number, RegExp, Error,
    Logger: { log: (m) => logs.push(m) },
    Utilities: {
      sleep: () => {},
      formatDate: (d, tz, fmt) => {
        if (fmt === 'yyyy-MM-dd') return '2026-11-25';
        if (fmt === 'yyyyMMdd-HHmmss') return '20261125-100000';
        if (fmt === 'MMM-dd') return 'Dec-01';
        return '2026-11-25 10:00:00';
      },
      getUuid: () => `${String(++uuidCounter).padStart(8, '0')}-abcd-4000-8000-000000000000`
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => effectiveEmail })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cacheStore[k] || null,
        put: (k, v) => { cacheStore[k] = v; },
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
        waitLock: () => {
          lockEvents.push('waitLock');
          if (!tryLockSucceeds) throw new Error('Lock timeout');
        },
        tryLock: () => {
          lockEvents.push('tryLock');
          return tryLockSucceeds;
        },
        releaseLock: () => { lockEvents.push('releaseLock'); }
      })
    },
    SpreadsheetApp: {
      openById: (id) => {
        if (id === 'SYNTH_STUDENT_SHEET_0000000001') return makeWorkbook(studentSheets);
        if (id === 'SYNTH_BACKEND_SHEET_0000000002') return makeWorkbook(backendSheets);
        throw new Error('Unknown Spreadsheet ID: ' + id);
      },
      flush: () => { flushCalls.push(lockEvents.length); },
      newDataValidation: () => {
        const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({ _rule: true }) };
        return b;
      },
      getUi: () => ({
        createMenu: () => { const m = { addItem: () => m, addToUi: () => {} }; return m; },
        alert: () => {},
        ButtonSet: { OK_CANCEL: 'OK_CANCEL' },
        Button: { OK: 'OK' }
      })
    },
    Docs: {
      Documents: {
        batchUpdate: (resource, docId) => {
          const title = resource.requests[0].addDocumentTab.tabProperties.title;
          const tabId = 't.new123';
          if (!docsCreated[docId]) docsCreated[docId] = [];
          return { replies: [{ addDocumentTab: { tabProperties: { tabId, title } } }] };
        }
      }
    },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'PARAGRAPH', TABLE: 'TABLE', LIST_ITEM: 'LIST_ITEM' },
      openById: (id) => {
        docCalls.push(id);
        const replacements = docsCreated[id] || [];
        docsCreated[id] = replacements;
        const body = {
          getNumChildren: () => 0,
          getChild: () => ({ getText: () => '', copy: () => body }),
          replaceText: (token, val) => { replacements.push({ token, val }); }
        };
        const tabObj = {
          getId: () => 't.new123',
          getTitle: () => 'Proposal',
          asDocumentTab: () => ({ getBody: () => body })
        };
        return {
          getTabs: () => [tabObj],
          getTab: () => tabObj,
          saveAndClose: () => {}
        };
      }
    },
    Drive: { Permissions: { create: () => {} } },
    DriveApp: { getFileById: () => ({ addEditor: () => {}, getEditors: () => [], getOwner: () => null }) },
    MailApp: { sendEmail: (obj) => sentEmails.push(obj) },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' },
      createHtmlOutput: (html) => ({
        _html: html,
        setTitle: function () { return this; },
        getContent: function () { return this._html; }
      }),
      createTemplateFromFile: (fname) => ({
        evaluate: () => ({
          setTitle: function () { return this; },
          addMetaTag: function (name) {
            if (String(name || '').toLowerCase() !== 'viewport') {
              throw new Error('Exception: The meta tag you specified is not allowed in this context.');
            }
            return this;
          },
          setXFrameOptionsMode: function () { return this; },
          getContent: () => `RENDERED:${fname}`
        })
      })
    },
    ScriptApp: {
      WeekDay: { SATURDAY: 'SATURDAY' },
      getProjectTriggers: () => [],
      deleteTrigger: () => {},
      newTrigger: () => { const b = { forSpreadsheet: () => b, onEdit: () => b, timeBased: () => b, onWeekDay: () => b, everyDays: () => b, atHour: () => b, nearMinute: () => b, create: () => {} }; return b; }
    }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox);

  return { sandbox, studentSheets, backendSheets, logs, sentEmails, flushCalls, lockEvents, docCalls, docsCreated, cacheStore, scriptProps };
}

function runCoreSecurityTests() {
  const results = [];
  function test(name, fn) {
    try {
      fn();
      results.push({ name, passed: true });
      console.log(`PASS: ${name}`);
    } catch (err) {
      results.push({ name, passed: false, error: err.message || String(err) });
      console.error(`FAIL: ${name} -> ${err.message}`);
    }
  }

  // 1. Version Synchronization
  test('Version matches 00_Config.js and Config sheet syncs stale v2.4.0a', () => {
    const env = createGasEnv();
    const cfgObj = vm.runInContext('ECOSYSTEM_CONFIG', env.sandbox);
    assert.match(cfgObj.APP_VERSION, /^v\d+\.\d+\.\d+[a-z]?$/);
    env.sandbox.createConfigSheetIfMissing_(env.sandbox.SpreadsheetApp.openById('SYNTH_BACKEND_SHEET_0000000002'));
    const cfgRows = env.backendSheets.Config._rows;
    const verRow = cfgRows.find(r => r[0] === 'APP_VERSION');
    assert.strictEqual(verRow[1], cfgObj.APP_VERSION);
    const cfg = env.sandbox.getConfigMap_(true);
    assert.strictEqual(cfg.APP_VERSION, cfgObj.APP_VERSION);
  });

  // 2. Fail-closed Auth & No EffectiveUser Escalation
  test('Empty active user fails closed (does not escalate to effectiveUser SuperAdmin)', () => {
    const env = createGasEnv({ activeEmail: '', effectiveEmail: 'admin.test@mahidol.ac.th' });
    const appVer = vm.runInContext('ECOSYSTEM_CONFIG.APP_VERSION', env.sandbox);
    const res = env.sandbox.apiGetInitialAppData();
    assert.strictEqual(res.ok, false);
    assert(res.message.includes('AUTH_DENIED') || res.code === 'AUTH_DENIED');
    const out = env.sandbox.doGet({});
    assert(out.getContent().includes('Access Denied'));
    assert(!out.getContent().includes('v' + appVer), `Must not render double v (v${appVer})`);
    assert(out.getContent().includes(appVer), `Access Denied should show ${appVer}`);
  });

  test('Domain check uses exact domain match after last @ (blocks attacker@evilmahidol.ac.th)', () => {
    const env = createGasEnv({ activeEmail: 'attacker@evilmahidol.ac.th' });
    assert.strictEqual(env.sandbox.isEmailAllowed_('attacker@evilmahidol.ac.th'), false);
    assert.strictEqual(env.sandbox.isEmailAllowed_('student1@student.mahidol.ac.th'), true);
  });

  // 3. RPC RBAC Enforcement
  test('Student / Teacher blocked from apiAdminFlushCache, apiBlockLabClassSlots, apiProcessTaltDecision', () => {
    for (const actor of ['student1@student.mahidol.ac.th', 'teacher1@mahidol.ac.th']) {
      const env = createGasEnv({ activeEmail: actor });
      const r1 = env.sandbox.apiAdminFlushCache();
      const r2 = env.sandbox.apiBlockLabClassSlots({ classTitle: 'Hack', labRoom: 'Bio Lab 1', slots: [{ date: '2026-12-01', period: 'P4' }] });
      const r3 = env.sandbox.apiProcessTaltDecision({ rowNum: 2, status: 'APPROVED', labRoom: 'Bio Lab 1', supervisor: 'Mai' });
      assert.strictEqual(r1.ok, false, `${actor} must not flush cache`);
      assert.strictEqual(r2.ok, false, `${actor} must not block rooms`);
      assert.strictEqual(r3.ok, false, `${actor} must not approve bookings`);
    }
  });

  test('Legacy TALT role string does NOT grant staff privileges when REMOVE_LEGACY_TALT_ROLE_CHECK=yes', () => {
    const env = createGasEnv({ activeEmail: 'legacy@mahidol.ac.th' });
    const res = env.sandbox.apiProcessTaltDecision({ rowNum: 2, status: 'APPROVED', labRoom: 'Bio Lab 1', supervisor: 'Mai' });
    assert.strictEqual(res.ok, false);
  });

  test('SuperAdmin email maps to canonical Admin role (never SuperAdmin string)', () => {
    const env = createGasEnv({ activeEmail: 'admin.test@mahidol.ac.th' });
    const info = env.sandbox.resolveUserRoleAndSupervisors_('admin.test@mahidol.ac.th');
    assert.strictEqual(info.isStaff, true);
    assert.strictEqual(info.role, 'Admin');
  });

  // 4. Cross-Project Ownership Check & Server-Authoritative Doc URL
  test('Student cannot submit booking for another project or spoof docUrl/memberEmails', () => {
    const env = createGasEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
    const spoofCross = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G11-02',
      projectName: 'Spoofed',
      grade: 'G11',
      members: 'Hacker',
      memberEmails: 'evil@untrusted-example.org',
      teacher: 'Fake',
      docUrl: 'https://docs.google.com/document/d/1evilDocId000000000000000000/edit',
      date: '2026-12-01',
      period: 'P5',
      equipment: [],
      chemicals: [],
      procedure: 'step 1',
      wasteDisposal: 'sink'
    });
    assert.strictEqual(spoofCross.ok, false);

    const badPeriod = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      docUrl: 'https://docs.google.com/document/d/1evilDocId000000000000000000/edit',
      date: '2026-12-01',
      period: 'P4',
      equipment: [],
      chemicals: [],
      procedure: 'step 1',
      wasteDisposal: 'bin'
    });
    assert.strictEqual(badPeriod.ok, false);

    const okRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      projectName: 'FakeName',
      docUrl: 'https://docs.google.com/document/d/1evilDocId000000000000000000/edit',
      memberEmails: 'hacker@evil.com',
      date: '2026-12-01',
      period: 'P8',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }],
      chemicals: [],
      procedure: 'Spend $10 on $1 agar',
      wasteDisposal: '=SUM(1,2)'
    });
    assert.strictEqual(okRes.ok, true, okRes.message);
    assert.strictEqual(okRes.data.syncStatus, 'DOC:PENDING', 'New booking must persist as DOC:PENDING before Outbox drain');
    env.sandbox.drainOutbox_();
    const lastQueueRow = env.backendSheets.Queue._rows[env.backendSheets.Queue._rows.length - 1];
    assert(String(lastQueueRow[14] || '').includes('1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1'), 'Must use server-side Doc URL after Outbox drain');
    assert(!env.docCalls.includes('1evilDocId000000000000000000'), 'Must never open client spoofed Doc ID');
    assert.strictEqual(lastQueueRow[4], 'G10-01: Team One Enzyme');
    assert.strictEqual(lastQueueRow[7], 'student1@student.mahidol.ac.th');
    const docRepls = env.docsCreated['1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1'];
    const procRepl = docRepls.find(r => r.token.includes('Procedure'));
    assert(procRepl && procRepl.val.includes('$$10'), 'replaceText $ must be escaped for GAS regex');
  });

  // 5. LockService & Flush on Mutations
  test('withScriptLock_ wraps apiProcessTaltDecision, fails on tryLock timeout, and calls flush', () => {
    const busyEnv = createGasEnv({ activeEmail: 'admin.test@mahidol.ac.th', tryLockSucceeds: true });
    busyEnv.sandbox.getConfigMap_(true);
    busyEnv.sandbox.LockService.getScriptLock = () => ({
      tryLock: () => false,
      waitLock: () => { throw new Error('Lock timeout'); },
      releaseLock: () => {}
    });
    busyEnv.flushCalls.length = 0;
    const busyRes = busyEnv.sandbox.apiProcessTaltDecision({ rowNum: 2, status: 'APPROVED', labRoom: 'Bio Lab 1', supervisor: 'Mai' });
    assert.strictEqual(busyRes.ok, false);
    assert(busyRes.message.includes('LOCK_TIMEOUT') || busyRes.message.includes('busy'));
    assert.strictEqual(busyEnv.flushCalls.length, 0, 'Must not flush when lock failed');

    const okEnv = createGasEnv({ activeEmail: 'admin.test@mahidol.ac.th', tryLockSucceeds: true });
    const okRes = okEnv.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: 'SF-SEED-001',
      status: 'APPROVED',
      labRoom: 'Bio Lab 1',
      supervisor: 'Mai',
      feedback: '=1+1',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 3, approval: 'Approved' }]
    });
    assert.strictEqual(okRes.ok, true, okRes.message);
    assert(okEnv.lockEvents.includes('tryLock'));
    assert(okEnv.lockEvents.includes('releaseLock'));
    assert(okEnv.flushCalls.length >= 1, 'Must call SpreadsheetApp.flush inside lock');
    const logRows = okEnv.backendSheets.Logs._rows;
    assert.strictEqual(logRows[1][9], "'=1+1", 'Feedback formula should be sanitized');
  });

  // 6. NEEDS CLARIFICATION Inventory & Conflict Retention + Unique BLK IDs + Queue Status Validation
  test('NEEDS CLARIFICATION keeps stock deducted & supervisor conflicted; batch BLK IDs are unique', () => {
    const env = createGasEnv({ activeEmail: 'admin.test@mahidol.ac.th' });
    const stock = env.sandbox.getAvailableStockForSlot_('2026-12-01', 'P6');
    assert.strictEqual(stock.Hotplate, 2, '3 of 5 Hotplates held by NEEDS CLARIFICATION must stay deducted');

    assert(vm.runInContext('ECOSYSTEM_CONFIG.QUEUE_STATUSES', env.sandbox).includes('UNAVAILABLE (Lab Class)'));
    const blkRes = env.sandbox.apiBlockLabClassSlots({
      classTitle: '+Curriculum Class',
      labRoom: 'Bio Lab 1',
      slots: [
        { date: '2026-12-01', period: 'P4' },
        { date: '2026-12-01', period: 'P5' },
        { date: '2026-12-05', period: 'P4' }
      ],
      equipment: [],
      remark: '-note'
    });
    assert.strictEqual(blkRes.ok, true, blkRes.message);
    const blkIds = env.backendSheets.Queue._rows.slice(2).map(r => r[0]);
    assert.strictEqual(new Set(blkIds).size, 3, 'All batch BLK IDs must be unique even in same ms');
    assert.strictEqual(env.backendSheets.Queue._rows[2][4], "'+Curriculum Class");
    assert.strictEqual(env.backendSheets.Queue._rows[2][15], "'-note");
  });

  // 7. Stats Sheet Creation & Recording
  test('Stats sheet auto-created and records usage telemetry', () => {
    const env = createGasEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
    for (let i = 0; i < 10; i++) {
      const res = env.sandbox.apiGetInitialAppData();
      assert.strictEqual(res.ok, true);
    }
    assert(env.backendSheets['Stats'], 'Stats sheet must be auto-created');
    assert(env.backendSheets['Stats']._rows.length >= 2, 'Stats sheet should record aggregated VIEW_APP_AGG event');
  });

  // 8. Formula Sanitizer edge cases
  test('sanitizeFormulaCell_ handles =, +, -, @, tab, CR and leading whitespace', () => {
    const env = createGasEnv();
    for (const s of ['=1+1', '+CMD', '-10', '@SUM', '\t=1', '\r=1', '  =1+1']) {
      assert.strictEqual(env.sandbox.sanitizeFormulaCell_(s).startsWith("'"), true, `Failed on ${JSON.stringify(s)}`);
    }
    assert.strictEqual(env.sandbox.sanitizeFormulaCell_('Safe text'), 'Safe text');
  });

  // 9. Modular Client JS checks (escapeHtml, Staff Weekly period dropdown, date format, badge, smart Doc link & Wed P8 modal)
  test('Client JS escapeHtml, modular scripts, Staff onBookingDateChange & clean fallbacks', () => {
    const { rawHtml } = readCombinedClientScripts(APP_SCRIPT_DIR, true);
    const queueHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'ApprovalQueue.html'), 'utf8');
    const bookingHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'BookingForm.html'), 'utf8');
    assert.strictEqual(/2\.4\.0[ab]|3\.0\.0[ab]|3\.0\.2|3\.1\.0a|3\.1\.1a|3\.1\.2a|3\.2\.[0-5][a-z]?/.test(rawHtml), false, 'Stale version literals must not remain in HTML scripts');
    assert(!queueHtml.includes('<th>Doc Tab</th>'), 'ApprovalQueue must omit redundant Doc Tab header');
    assert(queueHtml.includes('Review &amp; Action'), 'ApprovalQueue must render Review & Action header');
    assert(bookingHtml.includes('From Lab?'), 'BookingForm must label column From Lab?');
    assert(rawHtml.includes('apiUpdateBookingFromLog') && rawHtml.includes('apiSubmitStudentClarification') && rawHtml.includes('openReviewBookingModal'));

    // Guard against HtmlService mae_html_user.js document.write() truncation & Incident 1 SyntaxError:
    // Never embed backticks (`...`), raw closing tags (</tag>), or unescaped structural/RCDATA HTML tags inside <script> blocks.
    for (const htmlFile of fs.readdirSync(APP_SCRIPT_DIR).filter(f => f.endsWith('.html'))) {
      const content = fs.readFileSync(path.join(APP_SCRIPT_DIR, htmlFile), 'utf8');
      const scriptRe = /<script[^>]*>([\s\S]*?)<\/script>/gi;
      let m;
      while ((m = scriptRe.exec(content)) !== null) {
        assert.strictEqual(m[1].includes('`'), false, `${htmlFile} <script> block contains backtick template literal(s); use single-line quoted concatenation for GAS HtmlService safety`);
        const noComments = m[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\'"])\/\/.*$/gm, '$1');
        const forbidden = noComments.match(/<!doctype|<!--|<\/[A-Za-z]{2,}|<(?:html|head|body|style|script|textarea|title|meta|base)\b/gi);
        assert.strictEqual(forbidden, null, `${htmlFile} <script> block contains unescaped HTML/RCDATA tag(s) (${forbidden && forbidden.join(', ')}) that break GAS HtmlService document.write()`);
      }
    }

    const h = createClientDomHarness();
    const clientSandbox = h.clientCtx;

    assert.strictEqual(typeof clientSandbox.escapeHtml, 'function', 'escapeHtml must exist');
    assert.strictEqual(clientSandbox.escapeHtml('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
    assert.strictEqual(clientSandbox.formatFrontendDate('2026-11-27'), 'Fri, Nov-27');
    const badgeHtml = clientSandbox.renderBookingIdBadge('t.abc123', 'https://docs.google.com/document/d/doc1/edit?tab=t.abc123');
    assert(badgeHtml.includes('<a ') && badgeHtml.includes('booking-id-badge') && badgeHtml.includes('openDocSmart') && badgeHtml.includes('t.abc123'));
    assert.strictEqual(
      clientSandbox.toGoogleDocsAppUrl('https://docs.google.com/document/d/doc1/edit?tab=t.abc123'),
      'googledocs://docs.google.com/document/d/doc1/edit?tab=t.abc123'
    );
    assert.strictEqual(clientSandbox.isWednesdayShortP8Session('2026-11-25', 'P8 (30min)'), true);
    assert.strictEqual(clientSandbox.isWednesdayShortP8Session('2026-11-26', 'P8'), false);

    vm.runInContext(`
      APP_DATA = {
        isStaff: true,
        isTalt: true,
        projects: [{ projectId: 'G10-01', grade: 'G10', allowedLunch: 'P6' }],
        dateMetaMap: { '2026-12-01': { dayType: 'A', bellSchedule: 'Regular', periods: ['P4','P5','P6','P8'] } }
      };
      SIMULATE_STUDENT = false;
      document.getElementById('projectSelect').value = '0';
      document.getElementById('dateSelect').value = '2026-12-01';
      onBookingDateChange();
    `, clientSandbox);
    const periodVals = h.elements['periodSelect'].options.map(o => o.value);
    assert(periodVals.includes('P4') && periodVals.includes('P5') && periodVals.includes('P6') && periodVals.includes('P8'),
      'Staff mode periodSelect must include all periods (P4, P5, P6, P8), got: ' + periodVals.join(','));
  });

  // 10. Public GAS function allowlist & guard audit (2 categories: Web RPCs vs Editor/Menu/Ops/Triggers)
  test('Public GAS functions match two-category allowlist and enforce executeRpc_ / opening guards', () => {
    const webRpcAllowlist = new Set([
      'doGet',
      'apiAdminFlushCache', 'apiVerifyAdminGatewayPin', 'apiAdminTestGChatWebhook', 'apiRunInternalSheetAudit',
      'apiGetInitialAppData', 'apiGetAvailableStockForSlot', 'apiMarkTutorialStatus', 'apiGetProjectsDirectory',
      'apiSubmitStudentBooking', 'apiStudentCancelBooking', 'apiStudentUpdateBooking', 'apiBlockLabClassSlots', 'apiManageLabClassBlock',
      'apiMassUpdateLabClassSubject', 'apiBulkManageBookingLogs', 'apiProcessTaltDecision', 'apiUpdateBookingFromLog',
      'apiSubmitStudentClarification', 'apiSubmitChemicalPrepBatch', 'apiUpdateChemicalPrepBatch', 'apiCleanupDummyTestData',
      'apiAdminExportDataCategory', 'apiAdminPreviewImportData', 'apiAdminCommitImportData',
      'apiKickOutbox', 'apiRetryBookingSync',
      'apiGetMessageTemplates', 'apiSaveMessageTemplate', 'apiGetStaffDashboardSummary',
      'apiGetAcademicCalendar', 'apiPreviewAcademicCalendarChanges', 'apiApplyAcademicCalendarChanges',
      'apiUpdateBookingDayOfOps', 'apiSaveBookingTemplate', 'apiUpdateEquipmentCondition', 'apiAcknowledgeTaltAssignment',
      'apiGetWeeklyReport', 'apiTermRolloverArchive', 'apiGetSystemHealth', 'apiGetNotifications'
    ]);
    const staffMenuOpsAllowlist = new Set([
      'menuInitializeConfigSheet', 'menuFlushAndSync',
      'menuPopulateSchedule', 'menuApplyValidations',
      'testTaltChatWebhookOnce'
    ]);
    const adminMenuOpsAllowlist = new Set([
      'menuInstallManagedTriggers', 'menuSetupLabInventoryColumns',
      'menuConvertCleapssYearToMinGrade', 'menuRestructureSheets',
      'authorizeGmailAliasOnce'
    ]);
    const destructiveOpsAllowlist = new Set([
      'resetProductionDatabase', 'prepareDummyTestEnvironment'
    ]);
    const triggerAllowlist = new Set([
      'onOpen', 'onBackendEdit', 'hidePastWeekRows', 'sendDailyTaltDigest',
      'drainOutbox', 'reconcileOrphanDocTabs', 'runNightlySelfAudit'
    ]);

    const files = fs.readdirSync(APP_SCRIPT_DIR).filter(f => f.endsWith('.js'));
    const unexpected = [];
    const missingGuards = [];
    for (const f of files) {
      const src = fs.readFileSync(path.join(APP_SCRIPT_DIR, f), 'utf8');
      for (const m of src.matchAll(/^function\s+([A-Za-z0-9_]+)\s*\([^)]*\)\s*\{/gm)) {
        const fn = m[1];
        if (fn.endsWith('_')) continue;
        const bodySnippet = src.slice(m.index, m.index + 900);
        if (webRpcAllowlist.has(fn)) {
          if (fn.startsWith('api') && !bodySnippet.includes('executeRpc_(')) {
            missingGuards.push(`${f}:${fn} missing executeRpc_()`);
          }
        } else if (staffMenuOpsAllowlist.has(fn)) {
          const opening = bodySnippet.slice(0, 220);
          if (!opening.includes('requireStaffAccess_()')) {
            missingGuards.push(`${f}:${fn} missing opening requireStaffAccess_()`);
          }
        } else if (adminMenuOpsAllowlist.has(fn)) {
          const opening = bodySnippet.slice(0, 220);
          if (!opening.includes('requireAdminAccess_()')) {
            missingGuards.push(`${f}:${fn} missing opening requireAdminAccess_()`);
          }
        } else if (destructiveOpsAllowlist.has(fn)) {
          if (!bodySnippet.includes('getActiveUserEmailOrThrow_()') || !bodySnippet.includes('ENABLE_DESTRUCTIVE_OPS')) {
            missingGuards.push(`${f}:${fn} missing fail-closed getActiveUserEmailOrThrow_() / ENABLE_DESTRUCTIVE_OPS guard`);
          }
        } else if (triggerAllowlist.has(fn)) {
          if (fn === 'sendDailyTaltDigest' && !bodySnippet.includes('DIGEST_LAST_SENT_DATE')) {
            missingGuards.push(`${f}:${fn} missing DIGEST_LAST_SENT_DATE once-per-day guard`);
          }
          if (fn === 'runNightlySelfAudit' && !bodySnippet.includes('LAST_NIGHTLY_AUDIT_DATE')) {
            missingGuards.push(`${f}:${fn} missing LAST_NIGHTLY_AUDIT_DATE once-per-day guard`);
          }
        } else {
          unexpected.push(`${f}:${fn}`);
        }
      }
    }
    assert.deepStrictEqual(unexpected, [], 'Unexpected browser-callable public functions: ' + unexpected.join(', '));
    assert.deepStrictEqual(missingGuards, [], 'Public functions missing required guards: ' + missingGuards.join(', '));
  });

  // 11. ScriptProperties fail-closed & Server-Side Admin Gateway PIN Verification
  test('getScriptProp_ fails closed on missing key; apiVerifyAdminGatewayPin enforces Staff RBAC & PIN', () => {
    const envMissing = createGasEnv({ scriptProps: { ADMIN_GATEWAY_PIN: '' } });
    assert.throws(() => envMissing.sandbox.getScriptProp_('ADMIN_GATEWAY_PIN'), /CONFIG_MISSING_PROP:ADMIN_GATEWAY_PIN/);

    const envStudent = createGasEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
    const stuRes = envStudent.sandbox.apiVerifyAdminGatewayPin('9999');
    assert.strictEqual(stuRes.ok, false);

    const envAdmin = createGasEnv({ activeEmail: 'admin.test@mahidol.ac.th' });
    const badPin = envAdmin.sandbox.apiVerifyAdminGatewayPin('0000');
    assert.strictEqual(badPin.ok, false);

    const okPin = envAdmin.sandbox.apiVerifyAdminGatewayPin('9999');
    assert.strictEqual(okPin.ok, true, okPin.message);
    assert(okPin.data.adminToken && okPin.data.adminToken.startsWith('ADM-'), 'Must return ephemeral adminToken');
    assert(okPin.data.ecosystemLinks && okPin.data.ecosystemLinks.backendSheetUrl.includes('SYNTH_BACKEND_SHEET_0000000002'));
  });

  // 12. Phase 0 (v3.3.8) Security Hotfix Regression Tests
  test('TC-V338-S1A: student edit cannot forge approval/remark/prepBatchId/preparedBy and cannot edit locked prepBatchId chemical', () => {
    const env = createGasEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
    const forgeRes = env.sandbox.apiStudentUpdateBooking({
      rowNum: 2,
      bookingId: 'SF-SEED-001',
      equipment: [{
        fromLab: 'Yes',
        name: 'Hotplate',
        qty: 2,
        approval: 'Approved',
        remark: 'Forged remark',
        prepBatchId: 'PREP-FORGED',
        preparedBy: 'hacker@evil.com',
        preparedAt: '2026-12-01 09:00'
      }],
      chemicals: [],
      procedure: 'Updated procedure',
      wasteDisposal: 'Standard sink disposal',
      notes: ''
    });
    assert.strictEqual(forgeRes.ok, true, forgeRes.message);
    const savedEq = JSON.parse(env.backendSheets.Queue._rows[1][12]);
    assert.strictEqual(savedEq.length, 1);
    assert.strictEqual(savedEq[0].approval, 'Pending');
    assert.strictEqual(savedEq[0].remark, '');
    assert.strictEqual(savedEq[0].prepBatchId, undefined);
    assert.strictEqual(savedEq[0].preparedBy, undefined);
    assert.strictEqual(savedEq[0].preparedAt, undefined);

    // Seed a booking with a chemical already locked by prepBatchId
    const lockedEnv = createGasEnv({
      activeEmail: 'student1@student.mahidol.ac.th',
      initialQueueRows: [
        ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback'],
        [
          'SF-LOCK-001', '2026-11-25 08:00', '2026-12-01', 'P6', 'G10-01: Team One Enzyme', 'G10', 'Alice, Bob (1001)',
          'student1@student.mahidol.ac.th', 'Mr. TeacherA', 'Bio Lab 1', 'Mai', 'NEEDS CLARIFICATION',
          '[]',
          JSON.stringify([{
            fromLab: 'Yes', name: 'HCl', state: 'Liquid', qty: 10, unit: 'mL',
            approval: 'Approved', remark: 'Ready', prepBatchId: 'PREP-20261201-ABCD', preparedBy: 'ta1@mahidol.ac.th', preparedAt: '2026-12-01 08:00'
          }]),
          'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.1', 'Check'
        ]
      ]
    });
    const editLockedRes = lockedEnv.sandbox.apiStudentUpdateBooking({
      rowNum: 2,
      bookingId: 'SF-LOCK-001',
      equipment: [],
      chemicals: [{ fromLab: 'Yes', name: 'HCl', state: 'Liquid', qty: 20, unit: 'mL' }],
      procedure: 'Updated',
      wasteDisposal: 'Neutralize',
      notes: ''
    });
    assert.strictEqual(editLockedRes.ok, false, 'Student must not edit chemical locked with prepBatchId');
    assert(editLockedRes.message.includes('PREP-20261201-ABCD'), 'Error should reference locked prepBatchId');
  });

  test('TC-V338-S1E: student edit requesting quantity above slot stock is rejected', () => {
    const env = createGasEnv({
      activeEmail: 'student1@student.mahidol.ac.th',
      initialQueueRows: [
        ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback'],
        ['SF-SEED-001', '2026-11-25 08:00', '2026-12-01', 'P6', 'G10-01: Team One Enzyme', 'G10', 'Alice, Bob (1001)', 'student1@student.mahidol.ac.th', 'Mr. TeacherA', 'Bio Lab 1', 'Mai', 'PENDING', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 3 }]), '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.1', ''],
        ['SF-SEED-002', '2026-11-25 08:05', '2026-12-01', 'P6', 'G11-02: Team Two Polymer', 'G11', 'Cara, Dan (1102)', 'student2@student.mahidol.edu', 'Mr. TeacherA', 'Bio Lab 2', 'Mai', 'APPROVED', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 2, approval: 'Approved' }]), '[]', 'https://docs.google.com/document/d/1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2/edit?tab=t.2', '']
      ]
    });
    // Total stock is 5; other booking holds 2 -> max allowed for row 2 is 3. Requesting 4 must fail.
    const overRes = env.sandbox.apiStudentUpdateBooking({
      rowNum: 2,
      bookingId: 'SF-SEED-001',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 4 }],
      chemicals: [],
      procedure: 'Updated',
      wasteDisposal: 'Bin',
      notes: ''
    });
    assert.strictEqual(overRes.ok, false, 'Student edit exceeding remaining slot stock must be rejected');
    assert(overRes.message.includes('สต็อกไม่เพียงพอ'), 'Should return insufficient stock error, got: ' + overRes.message);
  });

  test('TC-V338-S1F: non-numeric qty ("abc") is rejected and getAvailableStockForSlot_ remains finite (no NaN poisoning)', () => {
    const env = createGasEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
    const badSubmit = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: '2026-12-01',
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 'abc' }],
      chemicals: [],
      procedure: 'Step 1',
      wasteDisposal: 'Bin'
    });
    assert.strictEqual(badSubmit.ok, false, 'Non-numeric qty must be rejected');
    assert(badSubmit.code === 'VALIDATION_ERROR' || badSubmit.message.includes('VALIDATION_ERROR'));

    assert.throws(
      () => env.sandbox.deductSlotItemsFromMap_({ Hotplate: 5 }, JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 'abc' }])),
      /VALIDATION_ERROR/
    );

    const stock = env.sandbox.getAvailableStockForSlot_('2026-12-01', 'P6');
    assert.strictEqual(Number.isFinite(stock.Hotplate), true, 'Remaining stock must stay finite');
    assert.strictEqual(stock.Hotplate, 2);
  });

  test('TC-V338-S1G: apiProcessTaltDecision rejects APPROVED when any item is still Pending', () => {
    const env = createGasEnv({ activeEmail: 'admin.test@mahidol.ac.th' });
    const res = env.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: 'SF-SEED-001',
      status: 'APPROVED',
      labRoom: 'Bio Lab 1',
      supervisor: 'Mai',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 3, approval: 'Pending' }],
      chemicals: []
    });
    assert.strictEqual(res.ok, false, 'Must reject APPROVED when item approval is Pending');
    assert((res.code === 'VALIDATION_ERROR' || res.message.includes('VALIDATION_ERROR')) && res.message.includes('Pending'));
  });

  test('TC-V338-S2: student calling apiGetInitialAppData never receives another team PII in activeBookings', () => {
    const env = createGasEnv({
      activeEmail: 'student1@student.mahidol.ac.th',
      initialQueueRows: [
        ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback'],
        ['SF-OWN-001', '2026-11-25 08:00', '2026-12-01', 'P6', 'G10-01: Team One Enzyme', 'G10', 'Alice, Bob (1001)', 'student1@student.mahidol.ac.th', 'Mr. TeacherA', 'Bio Lab 1', 'Mai', 'APPROVED', '[]', '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.1', 'Own feedback'],
        ['SF-OTH-002', '2026-11-25 08:05', '2026-12-01', 'P5', 'G11-02: Team Two Polymer', 'G11', 'Cara, Dan (1102)', 'student2@student.mahidol.edu', 'Mr. TeacherA', 'Bio Lab 2', 'Mai', 'APPROVED', '[]', '[]', 'https://docs.google.com/document/d/1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2/edit?tab=t.2', 'Private staff remark']
      ]
    });
    const res = env.sandbox.apiGetInitialAppData();
    assert.strictEqual(res.ok, true, res.message);
    const otherBooking = res.data.activeBookings.find(b => b.bookingId === 'SF-OTH-002');
    assert(otherBooking, 'Other team slot should appear in activeBookings');
    assert.deepStrictEqual(Object.keys(otherBooking).sort(), ['bookingId', 'date', 'labRoom', 'period', 'projectName', 'status']);
    assert.strictEqual(otherBooking.memberEmails, undefined);
    assert.strictEqual(otherBooking.members, undefined);
    assert.strictEqual(otherBooking.teacher, undefined);
    assert.strictEqual(otherBooking.feedback, undefined);

    const ownBooking = res.data.myBookings.find(b => b.bookingId === 'SF-OWN-001');
    assert(ownBooking, 'Owner booking must remain in myBookings with full fields');
    assert.strictEqual(ownBooking.memberEmails, 'student1@student.mahidol.ac.th');
    assert.strictEqual(ownBooking.feedback, 'Own feedback');
  });

  test('TC-V338-S3: 6th wrong PIN returns RATE_LIMITED without logging PIN; expired or wrong-user admin token is rejected', () => {
    const sharedCache = {};
    const envAdmin = createGasEnv({ activeEmail: 'admin.test@mahidol.ac.th', cacheStore: sharedCache });
    for (let i = 0; i < 5; i++) {
      const failRes = envAdmin.sandbox.apiVerifyAdminGatewayPin('wrong-pin-777');
      assert.strictEqual(failRes.ok, false);
      assert.strictEqual(failRes.code, 'AUTH_DENIED');
    }
    const sixthRes = envAdmin.sandbox.apiVerifyAdminGatewayPin('wrong-pin-777');
    assert.strictEqual(sixthRes.ok, false);
    assert.strictEqual(sixthRes.code, 'RATE_LIMITED');
    assert(sixthRes.message.startsWith('RATE_LIMITED'));

    const allLogsJoined = envAdmin.logs.join('\n') + '\n' + JSON.stringify((envAdmin.backendSheets.Stats && envAdmin.backendSheets.Stats._rows) || []);
    assert(allLogsJoined.includes('ADMIN_PIN_AUTH'), 'Must emit structured PIN audit logs');
    assert(!allLogsJoined.includes('wrong-pin-777'), 'Audit logs must NEVER contain submitted PIN');
    assert(!allLogsJoined.includes('9999'), 'Audit logs must NEVER contain expected PIN');

    // Token issuance + wrong-user & expired rejection
    const tokenCache = {};
    const adminTokenEnv = createGasEnv({ activeEmail: 'admin.test@mahidol.ac.th', cacheStore: tokenCache });
    const unlockRes = adminTokenEnv.sandbox.apiVerifyAdminGatewayPin('9999');
    assert.strictEqual(unlockRes.ok, true, unlockRes.message);
    const token = unlockRes.data.adminToken;
    assert(token, 'Expected ephemeral adminToken');

    const okExport = adminTokenEnv.sandbox.apiAdminExportDataCategory(token, 'student_bookings');
    assert.strictEqual(okExport.ok, true, okExport.message);

    const otherStaffEnv = createGasEnv({ activeEmail: 'ta1@mahidol.ac.th', cacheStore: tokenCache });
    const wrongUserRes = otherStaffEnv.sandbox.apiAdminExportDataCategory(token, 'student_bookings');
    assert.strictEqual(wrongUserRes.ok, false, 'Token bound to another user must be rejected');
    assert.strictEqual(wrongUserRes.code, 'AUTH_DENIED');

    // Simulate expiry by clearing token from cache
    delete tokenCache[`ADMIN_SESSION_${token}`];
    const expiredRes = adminTokenEnv.sandbox.apiAdminExportDataCategory(token, 'student_bookings');
    assert.strictEqual(expiredRes.ok, false, 'Expired token must be rejected');
    assert.strictEqual(expiredRes.code, 'AUTH_DENIED');
  });

  test('TC-V338-S7A: student calling menuPopulateSchedule() is denied', () => {
    const env = createGasEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
    assert.throws(() => env.sandbox.menuPopulateSchedule(), /AUTH_DENIED/);
  });

  test('TC-V338-S7B: blank active user calling resetProductionDatabase() fails closed', () => {
    const env = createGasEnv({
      activeEmail: '',
      effectiveEmail: 'admin.test@mahidol.ac.th',
      scriptProps: { ENABLE_DESTRUCTIVE_OPS: 'true' }
    });
    assert.throws(() => env.sandbox.resetProductionDatabase(), /AUTH_DENIED/);
  });

  test('TC-V338-S7C: apiCleanupDummyTestData() is denied when ENABLE_DESTRUCTIVE_OPS is unset', () => {
    const env = createGasEnv({ activeEmail: 'admin.test@mahidol.ac.th' });
    const res = env.sandbox.apiCleanupDummyTestData();
    assert.strictEqual(res.ok, false);
    assert(res.message.includes('AUTH_DENIED') && res.message.includes('ENABLE_DESTRUCTIVE_OPS'));
  });

  test('TC-V338-S7D: sendDailyTaltDigest() skips duplicate execution on the same day', () => {
    const env = createGasEnv({ activeEmail: 'admin.test@mahidol.ac.th' });
    env.studentSheets.Schedule._rows.push(['2026-11-25', 'A', 'Regular', 'P6', '', 'OPEN', '', '', '']);
    env.sandbox.sendDailyTaltDigest({ force: true });
    assert.strictEqual(env.sentEmails.length, 1, 'First digest run should send 1 email');
    const dupRes = env.sandbox.sendDailyTaltDigest({ force: true });
    assert.strictEqual(env.sentEmails.length, 1, 'Second digest run on same day must be skipped');
    assert(dupRes && dupRes.skipped === true);
  });

  const failed = results.filter(r => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) process.exit(1);
}

runCoreSecurityTests();
