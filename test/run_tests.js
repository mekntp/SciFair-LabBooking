/**
 * Offline GAS Stub Unit Test Suite for Science Fair Lab Booking System (v3.0.0a)
 * Runs completely offline using Node's `vm` sandbox and in-memory Google Workspace stubs.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT_DIR = path.resolve(__dirname, '..');
const APP_SCRIPT_DIR = path.join(ROOT_DIR, 'App_Script');

function makeSheet(name, initialRows = []) {
  const rows = initialRows.map(r => [...r]);
  const validations = {};
  const clearedValidations = [];
  const sheet = {
    _name: name,
    _rows: rows,
    _validations: validations,
    _clearedValidations: clearedValidations,
    _cleared: false,
    _hiddenRows: [],
    getName: () => name,
    getLastRow: () => rows.length,
    getLastColumn: () => (rows[0] ? rows[0].length : 1),
    clear: () => { rows.length = 0; sheet._cleared = true; },
    deleteRow: (rIdx) => { rows.splice(rIdx - 1, 1); },
    setFrozenRows: () => sheet,
    autoResizeColumns: () => sheet,
    appendRow: (row) => { rows.push([...row]); return sheet; },
    hideRows: (rIdx) => { sheet._hiddenRows.push(rIdx); },
    getDataRange: () => ({
      getValues: () => rows.map(r => [...r])
    }),
    getRange: (rowOrA1, col, numRows, numCols) => {
      if (typeof rowOrA1 === 'string') {
        const m = rowOrA1.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
        const colIdx = (c) => c.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        return {
          _a1: rowOrA1,
          setDataValidation: (rule) => { validations[rowOrA1] = rule; },
          clearDataValidations: () => { delete validations[rowOrA1]; clearedValidations.push(rowOrA1); },
          getValues: () => {
            if (!m) return [[]];
            const c1 = colIdx(m[1]), r1 = Number(m[2]) - 1, c2 = colIdx(m[3]), r2 = Math.min(rows.length - 1, Number(m[4]) - 1);
            const out = [];
            for (let r = r1; r <= r2; r++) out.push((rows[r] || []).slice(c1, c2 + 1));
            return out;
          }
        };
      }
      const rStart = rowOrA1 - 1;
      const cStart = col - 1;
      const rCount = numRows || 1;
      const cCount = numCols || 1;
      const rangeObj = {
        getValues: () => {
          const out = [];
          for (let r = 0; r < rCount; r++) {
            const rowArr = [];
            for (let c = 0; c < cCount; c++) {
              rowArr.push((rows[rStart + r] && rows[rStart + r][cStart + c]) ?? '');
            }
            out.push(rowArr);
          }
          return out;
        },
        setValues: (vals) => {
          for (let r = 0; r < vals.length; r++) {
            if (!rows[rStart + r]) rows[rStart + r] = [];
            for (let c = 0; c < vals[r].length; c++) {
              rows[rStart + r][cStart + c] = vals[r][c];
            }
          }
          return rangeObj;
        },
        setValue: (val) => {
          if (!rows[rStart]) rows[rStart] = [];
          rows[rStart][cStart] = val;
          return rangeObj;
        },
        setDataValidation: (rule) => { validations[`R${rowOrA1}C${col}`] = rule; return rangeObj; },
        setFontWeight: () => rangeObj,
        setBackground: () => rangeObj,
        setFontColor: () => rangeObj,
        setNumberFormat: () => rangeObj
      };
      return rangeObj;
    }
  };
  return sheet;
}

function createGasEnv(options = {}) {
  const activeEmail = options.activeEmail !== undefined ? options.activeEmail : 'student1@student.mahidol.ac.th';
  const effectiveEmail = options.effectiveEmail !== undefined ? options.effectiveEmail : 'nattapat.poo@mahidol.ac.th';
  const tryLockSucceeds = options.tryLockSucceeds !== undefined ? options.tryLockSucceeds : true;

  const logs = [];
  const sentEmails = [];
  const flushCalls = [];
  const lockEvents = [];
  const docCalls = [];
  const cacheStore = {};
  const scriptProps = Object.assign({
    STUDENT_SHEET_ID: '1TTiKa7pUucoJRWJfhbU4QKkm1JDEdKUq-kgscZCDqlE',
    BACKEND_SHEET_ID: '1Bdj5O1RgzYusMrTzQLwsquegabgRlqVc9ytuy2grTKs',
    TEMPLATE_DOC_ID: '15t3zceeERnrByaNzc7v2ezr6_fO89ulsTu-4UdeCfy4',
    TEST_DOC_ID: '1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68',
    PROPOSAL_GENERATOR_SHEET_ID: '1i6dYBz6-cuTEbXGVgGDAD1DKYUp-M9Y1PuhAfkQKDQQ',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/STUB_DEV/dev',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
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
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th'],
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
    ['WHITELIST_EMAILS', 'mekntp@gmail.com', 'COMMA_LIST', 'Whitelist', '2026-11-20 10:00:00'],
    ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Soft cap', '2026-11-20 10:00:00'],
    ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Digest', '2026-11-20 10:00:00'],
    ['SUPERADMIN_EMAIL', 'nattapat.poo@mahidol.ac.th', 'STRING', 'SuperAdmin', '2026-11-20 10:00:00']
  ];

  const queueRows = options.initialQueueRows || [
    ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Google Doc URL', 'Feedback'],
    ['SF-SEED-001', '2026-11-25 08:00', '2026-12-01', 'P6', 'G10-01: Team One Enzyme', 'G10', 'Alice, Bob (1001)', 'student1@student.mahidol.ac.th', 'Mr. TeacherA', 'Bio Lab 1', 'Mai', 'NEEDS CLARIFICATION', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 3 }]), '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.1', 'Check temp']
  ];

  const backendSheets = {
    'Config': makeSheet('Config', configRows),
    'Queue': makeSheet('Queue', queueRows),
    'Logs': makeSheet('Logs', [['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Google Doc URL']])
  };

  function makeWorkbook(sheetMap) {
    return {
      getSheetByName: (n) => sheetMap[n] || null,
      insertSheet: (n) => {
        sheetMap[n] = makeSheet(n, []);
        return sheetMap[n];
      }
    };
  }

  const docsCreated = {};
  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Set,
    Array,
    Object,
    String,
    Number,
    RegExp,
    Error,
    Logger: { log: (m) => logs.push(m) },
    Utilities: {
      sleep: () => {},
      formatDate: (d, tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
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
        setProperties: (obj) => Object.assign(scriptProps, obj)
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
        if (id === '1TTiKa7pUucoJRWJfhbU4QKkm1JDEdKUq-kgscZCDqlE') return makeWorkbook(studentSheets);
        if (id === '1Bdj5O1RgzYusMrTzQLwsquegabgRlqVc9ytuy2grTKs') return makeWorkbook(backendSheets);
        throw new Error('Unknown Spreadsheet ID: ' + id);
      },
      flush: () => { flushCalls.push(lockEvents.length); },
      newDataValidation: () => {
        const b = {
          requireValueInList: () => b,
          setAllowInvalid: () => b,
          build: () => ({ _rule: true })
        };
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
    Drive: {
      Permissions: { create: () => {} }
    },
    DriveApp: {
      getFileById: () => ({ addEditor: () => {}, getEditors: () => [], getOwner: () => null })
    },
    MailApp: {
      sendEmail: (obj) => sentEmails.push(obj)
    },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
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
      newTrigger: () => { const b = { forSpreadsheet: () => b, onEdit: () => b, timeBased: () => b, onWeekDay: () => b, everyDays: () => b, atHour: () => b, create: () => {} }; return b; }
    }
  };

  vm.createContext(sandbox);
  const files = [
    '00_Config.js',
    '01_AuthService.js',
    '02_DatabaseService.js',
    '03_InventoryService.js',
    '04_DocService.js',
    '05_NotificationService.js',
    '06_Router.js',
    '99_ProductionReset.js'
  ];
  for (const f of files) {
    const code = fs.readFileSync(path.join(APP_SCRIPT_DIR, f), 'utf8');
    vm.runInContext(code, sandbox, { filename: f });
  }

  return { sandbox, studentSheets, backendSheets, logs, sentEmails, flushCalls, lockEvents, docCalls, docsCreated };
}

function runAllTests() {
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
  test('Version is promoted to v3.3.0a and Config sheet syncs stale v2.4.0a', () => {
    const env = createGasEnv();
    const cfgObj = vm.runInContext('ECOSYSTEM_CONFIG', env.sandbox);
    assert.strictEqual(cfgObj.APP_VERSION, 'v3.3.0a');
    env.sandbox.createConfigSheetIfMissing_(env.sandbox.SpreadsheetApp.openById('1Bdj5O1RgzYusMrTzQLwsquegabgRlqVc9ytuy2grTKs'));
    const cfgRows = env.backendSheets.Config._rows;
    const verRow = cfgRows.find(r => r[0] === 'APP_VERSION');
    assert.strictEqual(verRow[1], 'v3.3.0a');
    const cfg = env.sandbox.getConfigMap_(true);
    assert.strictEqual(cfg.APP_VERSION, 'v3.3.0a');
  });

  // 2. Fail-closed Auth & No EffectiveUser Escalation
  test('Empty active user fails closed (does not escalate to effectiveUser SuperAdmin)', () => {
    const env = createGasEnv({ activeEmail: '', effectiveEmail: 'nattapat.poo@mahidol.ac.th' });
    const res = env.sandbox.apiGetInitialAppData();
    assert.strictEqual(res.ok, false);
    assert(res.message.includes('AUTH_DENIED') || res.code === 'AUTH_DENIED');
    const out = env.sandbox.doGet({});
    assert(out.getContent().includes('Access Denied'));
    assert(!out.getContent().includes('vv3.3.0a'), 'Must not render double v (vv3.3.0a)');
    assert(out.getContent().includes('v3.3.0a'), 'Access Denied should show v3.3.0a');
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
    const env = createGasEnv({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
    const info = env.sandbox.resolveUserRoleAndSupervisors_('nattapat.poo@mahidol.ac.th');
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
      memberEmails: 'evil@gmail.com',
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

    // Valid project but spoofed docUrl / wrong grade period P4 (G10 must be P6 or P8)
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

    // Valid project + valid period uses authoritative server project.docUrl
    const okRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      projectName: 'FakeName',
      docUrl: 'https://docs.google.com/document/d/1evilDocId000000000000000000/edit',
      memberEmails: 'hacker@evil.com',
      date: '2026-12-01',
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }],
      chemicals: [],
      procedure: 'Spend $10 on $1 agar',
      wasteDisposal: '=SUM(1,2)'
    });
    assert.strictEqual(okRes.ok, true, okRes.message);
    assert(okRes.data.docUrl.includes('1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1'), 'Must use server-side Doc URL');
    assert(!env.docCalls.includes('1evilDocId000000000000000000'), 'Must never open client spoofed Doc ID');
    const lastQueueRow = env.backendSheets.Queue._rows[env.backendSheets.Queue._rows.length - 1];
    assert.strictEqual(lastQueueRow[4], 'G10-01: Team One Enzyme');
    assert.strictEqual(lastQueueRow[7], 'student1@student.mahidol.ac.th');
    const docRepls = env.docsCreated['1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1'];
    const procRepl = docRepls.find(r => r.token.includes('Procedure'));
    assert(procRepl && procRepl.val.includes('$$10'), 'replaceText $ must be escaped for GAS regex');
  });

  // 5. LockService & Flush on all 3 Mutations
  test('withScriptLock_ wraps apiProcessTaltDecision, fails on tryLock timeout, and calls flush', () => {
    const busyEnv = createGasEnv({ activeEmail: 'nattapat.poo@mahidol.ac.th', tryLockSucceeds: false });
    busyEnv.sandbox.getConfigMap_(true);
    busyEnv.flushCalls.length = 0; // Isolate mutation lock test from initial config sync
    const busyRes = busyEnv.sandbox.apiProcessTaltDecision({ rowNum: 2, status: 'APPROVED', labRoom: 'Bio Lab 1', supervisor: 'Mai' });
    assert.strictEqual(busyRes.ok, false);
    assert(busyRes.message.includes('LOCK_TIMEOUT') || busyRes.message.includes('busy'));
    assert.strictEqual(busyEnv.flushCalls.length, 0, 'Must not flush when lock failed');

    const okEnv = createGasEnv({ activeEmail: 'nattapat.poo@mahidol.ac.th', tryLockSucceeds: true });
    const okRes = okEnv.sandbox.apiProcessTaltDecision({ rowNum: 2, status: 'APPROVED', labRoom: 'Bio Lab 1', supervisor: 'Mai', feedback: '=1+1' });
    assert.strictEqual(okRes.ok, true, okRes.message);
    assert(okEnv.lockEvents.includes('tryLock'));
    assert(okEnv.lockEvents.includes('releaseLock'));
    assert(okEnv.flushCalls.length >= 1, 'Must call SpreadsheetApp.flush inside lock');
    const logRows = okEnv.backendSheets.Logs._rows;
    assert.strictEqual(logRows[1][9], "'=1+1", 'Feedback formula should be sanitized');
  });

  // 6. NEEDS CLARIFICATION Inventory & Conflict Retention + Unique BLK IDs + Queue Status Validation
  test('NEEDS CLARIFICATION keeps stock deducted & supervisor conflicted; batch BLK IDs are unique', () => {
    const env = createGasEnv({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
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
    const res = env.sandbox.apiGetInitialAppData();
    assert.strictEqual(res.ok, true);
    assert(env.backendSheets['Stats'], 'Stats sheet must be auto-created');
    assert(env.backendSheets['Stats']._rows.length >= 2, 'Stats sheet should record VIEW_APP event');
  });

  // 8. Formula Sanitizer edge cases
  test('sanitizeFormulaCell_ handles =, +, -, @, tab, CR and leading whitespace', () => {
    const env = createGasEnv();
    for (const s of ['=1+1', '+CMD', '-10', '@SUM', '\t=1', '\r=1', '  =1+1']) {
      assert.strictEqual(env.sandbox.sanitizeFormulaCell_(s).startsWith("'"), true, `Failed on ${JSON.stringify(s)}`);
    }
    assert.strictEqual(env.sandbox.sanitizeFormulaCell_('Safe text'), 'Safe text');
  });

  // 9. Client HTML JS checks (escapeHtml, Staff Weekly period dropdown bug, date format, badge, smart Doc link & Wed P8 modal)
  test('Client JS escapeHtml, v3.2.0a formatting, Staff onBookingDateChange & clean fallbacks', () => {
    const apiHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'ApiClient.html'), 'utf8');
    const footerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Footer.html'), 'utf8');
    const queueHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'ApprovalQueue.html'), 'utf8');
    const bookingHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'BookingForm.html'), 'utf8');
    assert.strictEqual(/2\.4\.0[ab]|3\.0\.0[ab]|3\.0\.2|3\.1\.0a|3\.1\.1a|3\.1\.2a/.test(apiHtml + footerHtml), false, 'Stale version literals must not remain in HTML');
    assert(!queueHtml.includes('<th>Doc Tab</th>'), 'ApprovalQueue must omit redundant Doc Tab header');
    assert(queueHtml.includes('Review &amp; Action'), 'ApprovalQueue must render Review & Action header');
    assert(bookingHtml.includes('From Lab?'), 'BookingForm must label column From Lab?');
    assert(apiHtml.includes('apiUpdateBookingFromLog') && apiHtml.includes('apiSubmitStudentClarification') && apiHtml.includes('openReviewBookingModal'));

    const match = apiHtml.match(/<script>([\s\S]*)<\/script>/);
    assert(match, 'ApiClient script tag missing');
    const docEls = {};
    const makeEl = (id) => {
      if (!docEls[id]) {
        docEls[id] = {
          id,
          value: '',
          innerText: '',
          innerHTML: '',
          disabled: false,
          checked: false,
          options: [],
          classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
          add: function (opt) { this.options.push(opt); },
          children: []
        };
      }
      return docEls[id];
    };
    const clientSandbox = {
      window: { scrollTo: () => {}, addEventListener: () => {} },
      navigator: { userAgent: 'Mozilla/5.0', platform: 'Win32', maxTouchPoints: 0 },
      document: {
        getElementById: makeEl,
        querySelectorAll: () => [],
        createElement: () => makeEl('tmp'),
        addEventListener: () => {},
        removeEventListener: () => {}
      },
      Option: function (text, value) { return { text, value }; },
      google: { script: { run: {} } },
      console, Date, Math, Array, Object, String, Number
    };
    vm.createContext(clientSandbox);
    vm.runInContext(match[1], clientSandbox);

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

    // Test Staff Weekly Click -> onBookingDateChange includes P4 even for G10 project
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
    const periodVals = docEls['periodSelect'].options.map(o => o.value);
    assert(periodVals.includes('P4') && periodVals.includes('P5') && periodVals.includes('P6') && periodVals.includes('P8'),
      'Staff mode periodSelect must include all periods (P4, P5, P6, P8), got: ' + periodVals.join(','));
  });

  // 10. Public GAS function allowlist audit
  test('No unintended public (non-underscored) helper functions remain in App_Script/*.js', () => {
    const allowlist = new Set([
      'onOpen', 'menuInitializeConfigSheet', 'menuFlushAndSync',
      'onBackendEdit', 'hidePastWeekRows', 'menuPopulateSchedule', 'menuApplyValidations', 'menuRestructureSheets',
      'sendDailyTaltDigest', 'resetProductionDatabase', 'prepareDummyTestEnvironment',
      'doGet', 'include',
      'apiAdminFlushCache', 'apiVerifyAdminGatewayPin', 'apiAdminSaveGChatWebhook', 'apiAdminTestGChatWebhook', 'apiGetInitialAppData', 'apiGetAvailableStockForSlot', 'apiMarkTutorialStatus',
      'authorizeGmailAliasOnce', 'testTaltChatWebhookOnce',
      'apiSubmitStudentBooking', 'apiStudentCancelBooking', 'apiStudentUpdateBooking', 'apiBlockLabClassSlots', 'apiProcessTaltDecision', 'apiUpdateBookingFromLog',
      'apiSubmitStudentClarification', 'apiCleanupDummyTestData'
    ]);
    const files = fs.readdirSync(APP_SCRIPT_DIR).filter(f => f.endsWith('.js'));
    const unexpected = [];
    for (const f of files) {
      const src = fs.readFileSync(path.join(APP_SCRIPT_DIR, f), 'utf8');
      for (const m of src.matchAll(/^function\s+([A-Za-z0-9_]+)\s*\(/gm)) {
        const fn = m[1];
        if (!fn.endsWith('_') && !allowlist.has(fn)) {
          unexpected.push(`${f}:${fn}`);
        }
      }
    }
    assert.deepStrictEqual(unexpected, [], 'Unexpected browser-callable public functions: ' + unexpected.join(', '));
  });

  // 11. ScriptProperties fail-closed & Server-Side Admin Gateway PIN Verification
  test('getScriptProp_ fails closed on missing key; apiVerifyAdminGatewayPin enforces Staff RBAC & PIN', () => {
    const envMissing = createGasEnv({ scriptProps: { ADMIN_GATEWAY_PIN: '' } });
    assert.throws(() => envMissing.sandbox.getScriptProp_('ADMIN_GATEWAY_PIN'), /CONFIG_MISSING_PROP:ADMIN_GATEWAY_PIN/);

    const envStudent = createGasEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
    const stuRes = envStudent.sandbox.apiVerifyAdminGatewayPin('9999');
    assert.strictEqual(stuRes.ok, false);

    const envAdmin = createGasEnv({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
    const badPin = envAdmin.sandbox.apiVerifyAdminGatewayPin('0000');
    assert.strictEqual(badPin.ok, false);

    const okPin = envAdmin.sandbox.apiVerifyAdminGatewayPin('9999');
    assert.strictEqual(okPin.ok, true, okPin.message);
    assert(okPin.data.ecosystemLinks && okPin.data.ecosystemLinks.backendSheetUrl.includes('1Bdj5O1RgzYusMrTzQLwsquegabgRlqVc9ytuy2grTKs'));
  });

  const failed = results.filter(r => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) process.exit(1);
}

runAllTests();
