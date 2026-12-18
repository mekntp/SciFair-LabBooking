/**
 * @file tests/f15-projects-directory.test.js
 * @purpose Offline Verification Suite for Phase 1b (v3.4.1 — F15: TALT "All Projects / Applicants" Read-Only Tab).
 * Covers TC-F15-01 through TC-F15-16.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const {
  APP_SCRIPT_DIR,
  loadAppScriptFiles,
  readCombinedClientScripts,
  makeSheet,
  makeWorkbook,
  createClientDomHarness
} = require('./helpers/gas-sandbox');

function createF15Env(opts = {}) {
  const activeEmail = opts.activeEmail !== undefined ? opts.activeEmail : 'mek.ta@mahidol.ac.th';
  const cacheStore = opts.cacheStore || {};
  const cacheLog = { puts: [], gets: [], removes: [] };

  const defaultProjectsRows = [
    ['Project ID', 'Project Name', 'Members (Nickname)', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Docs URL'],
    ['G10-01', 'Yeast Fermentation', 'Mint, Beam', '10-1', 'Ms.Fay', 'Approved', 'Biology', 'mint@student.mahidol.ac.th, beam@student.mahidol.ac.th', 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit'],
    ['G11-02', 'Acid-Base Titration', 'Ton, Kao', '11-2', 'Mr.Mek', 'Rejected', 'Chemistry', 'ton@student.mahidol.ac.th', 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP69/edit'],
    ['Dummy', 'Test', 'Test Member', '10-1', 'Ms.Fay', 'Approved', 'Biology', 'nattapat.poo@mahidol.ac.th', 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP70/edit']
  ];

  const studentSheets = {
    'Schedule': makeSheet('Schedule', [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark']
    ]),
    'Supervisors': makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'TA', 'mek.ta@mahidol.ac.th', 'Mr.'],
      ['Lab', 'LabTech', 'lab.tech@mahidol.ac.th', 'Ms.'],
      ['Fay', 'Teacher', 'fay.teacher@mahidol.ac.th', 'Ms.'],
      ['Boss', 'HoD', 'boss.hod@mahidol.ac.th', 'Dr.'],
      ['Admin', 'Admin', 'nattapat.poo@mahidol.ac.th', 'Mr.']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes']
    ]),
    'Temp': makeSheet('Temp', [['Date', 'DayType', 'BellSchedule']])
  };

  if (!opts.omitProjectsSheet) {
    studentSheets['Projects'] = makeSheet('Projects', opts.projectRows || defaultProjectsRows);
  }

  const backendSheets = {
    'Queue': makeSheet('Queue', [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON', 'Subject', 'Risk Assessment JSON', 'Source Booking ID', 'Open Slots']
    ]),
    'Logs': makeSheet('Logs', [['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab']]),
    'Config': makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.4.1', 'STRING', '', ''],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.ac.th', 'COMMA_LIST', '', ''],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', '', ''],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', '', '']
    ]),
    'Stats': makeSheet('Stats', [['Timestamp', 'ActorEmail', 'Role', 'EventType', 'TargetView', 'Details']]),
    'TutorialStatus': makeSheet('TutorialStatus', [['ActorEmail', 'Role', 'StudentCompleted', 'TeacherCompleted', 'StaffCompleted', 'LastAction', 'UpdatedAt', 'AppVersion']])
  };

  const studentWb = makeWorkbook(studentSheets);
  const backendWb = makeWorkbook(backendSheets);

  const scriptProps = {
    STUDENT_SHEET_ID: 'STU_ID',
    BACKEND_SHEET_ID: 'BACK_ID',
    TEMPLATE_DOC_ID: 'TMPL_ID',
    TEST_DOC_ID: 'TEST_ID',
    PROPOSAL_GENERATOR_SHEET_ID: 'PROP_ID',
    WEBAPP_DEV_URL: 'https://script.google.com/a/macros/mahidol.ac.th/s/TEST/dev',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '123456'
  };

  const scriptCache = {
    get: (k) => {
      cacheLog.gets.push(k);
      return Object.prototype.hasOwnProperty.call(cacheStore, k) ? cacheStore[k] : null;
    },
    getAll: (keys) => {
      const out = {};
      (keys || []).forEach(k => {
        cacheLog.gets.push(k);
        if (Object.prototype.hasOwnProperty.call(cacheStore, k)) out[k] = cacheStore[k];
      });
      return out;
    },
    put: (k, v) => {
      cacheLog.puts.push({ k, len: String(v).length });
      cacheStore[k] = String(v);
    },
    putAll: (map) => {
      Object.keys(map || {}).forEach(k => {
        cacheLog.puts.push({ k, len: String(map[k]).length });
        cacheStore[k] = String(map[k]);
      });
    },
    remove: (k) => {
      cacheLog.removes.push(k);
      delete cacheStore[k];
    },
    removeAll: (keys) => {
      (keys || []).forEach(k => {
        cacheLog.removes.push(k);
        delete cacheStore[k];
      });
    }
  };

  const sandbox = vm.createContext({
    console,
    Date,
    Math,
    JSON,
    RegExp,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Set,
    Map,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    encodeURIComponent,
    decodeURIComponent,
    Logger: { log: () => {} },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => activeEmail })
    },
    Utilities: {
      formatDate: (d, tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        if (fmt === 'yyyy-MM-dd') return dt.toISOString().slice(0, 10);
        return dt.toISOString();
      }
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => scriptProps[k] || null,
        setProperty: (k, v) => { scriptProps[k] = String(v); }
      })
    },
    CacheService: {
      getScriptCache: () => scriptCache
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          if (opts.onTryLock) opts.onTryLock();
          return true;
        },
        releaseLock: () => {}
      })
    },
    SpreadsheetApp: {
      openById: (id) => (id === 'STU_ID' ? studentWb : backendWb),
      flush: () => {}
    },
    HtmlService: {
      createHtmlOutputFromFile: () => ({ getContent: () => '' }),
      createTemplateFromFile: () => ({ evaluate: () => ({ getContent: () => '' }) })
    },
    ScriptApp: {
      getService: () => ({ getUrl: () => scriptProps.WEBAPP_DEV_URL })
    }
  });

  loadAppScriptFiles(sandbox, APP_SCRIPT_DIR);
  return { sandbox, studentSheets, backendSheets, cacheStore, cacheLog };
}

(function runF15Tests() {
  const results = [];
  function test(id, desc, fn) {
    try {
      fn();
      results.push({ id, desc, pass: true });
      console.log(`PASS: ${id} - ${desc}`);
    } catch (err) {
      results.push({ id, desc, pass: false, err });
      console.error(`FAIL: ${id} - ${desc}\n  ${err && err.stack ? err.stack : err}`);
    }
  }

  test('TC-F15-01', 'Student, Teacher, HoD, and blank active user denied (AUTH_DENIED); TA/LabTech/Admin allowed', () => {
    ['student@student.mahidol.ac.th', 'fay.teacher@mahidol.ac.th', 'boss.hod@mahidol.ac.th', ''].forEach(em => {
      const env = createF15Env({ activeEmail: em });
      const res = env.sandbox.apiGetProjectsDirectory({});
      assert.strictEqual(res.ok, false, `Expected denial for ${em}`);
      assert.strictEqual(res.code, 'AUTH_DENIED');
    });

    ['mek.ta@mahidol.ac.th', 'lab.tech@mahidol.ac.th', 'nattapat.poo@mahidol.ac.th'].forEach(em => {
      const env = createF15Env({ activeEmail: em });
      const res = env.sandbox.apiGetProjectsDirectory({});
      assert.strictEqual(res.ok, true, `Expected allow for ${em}`);
      assert.strictEqual(res.data.total, 3);
    });
  });

  test('TC-F15-02', 'Exact 9 headers map, shuffled columns map, and legacy Google Doc URL alias works', () => {
    const shuffledRows = [
      ['Google Doc URL', 'Email Address', 'Subject', 'Approval', 'Science Teacher', 'Section', 'Members (Nickname)', 'Project Name', 'Project ID'],
      ['https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit', 'a@student.mahidol.ac.th', 'Physics', 'Pending', 'Mr.Mek', '10-2', 'Ali, Bob', 'Optics', 'G10-09']
    ];
    const env = createF15Env({ projectRows: shuffledRows });
    const res = env.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(res.ok, true);
    const row = res.data.rows[0];
    assert.strictEqual(row.projectId, 'G10-09');
    assert.strictEqual(row.projectName, 'Optics');
    assert.strictEqual(row.members, 'Ali, Bob');
    assert.strictEqual(row.section, '10-2');
    assert.strictEqual(row.teacher, 'Mr.Mek');
    assert.strictEqual(row.approval, 'Pending');
    assert.strictEqual(row.subject, 'Physics');
    assert.strictEqual(row.emails, 'a@student.mahidol.ac.th');
    assert(row.docUrl.includes('1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68'));
  });

  test('TC-F15-03', 'Missing optional column returns warning; missing Project ID fails closed; missing sheet fails closed', () => {
    const noSubjectEnv = createF15Env({
      projectRows: [
        ['Project ID', 'Project Name', 'Members (Nickname)'],
        ['G10-01', 'Test Proj', 'M1']
      ]
    });
    const rWarn = noSubjectEnv.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(rWarn.ok, true);
    assert(rWarn.data.warnings.some(w => w.includes('Subject')));

    const missingReqEnv = createF15Env({
      projectRows: [['Project Name', 'Members (Nickname)'], ['Test Proj', 'M1']]
    });
    const rHeader = missingReqEnv.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(rHeader.ok, false);
    assert.strictEqual(rHeader.code, 'PROJECTS_HEADER_MISMATCH');

    const missingSheetEnv = createF15Env({ omitProjectsSheet: true });
    const rSheet = missingSheetEnv.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(rSheet.ok, false);
    assert.strictEqual(rSheet.code, 'PROJECTS_SHEET_MISSING');
  });

  test('TC-F15-04', 'Zero-write invariant & zero ScriptLock on Projects', () => {
    let lockCalled = false;
    const env = createF15Env({ onTryLock: () => { lockCalled = true; } });
    const mutatingCalls = [];
    const origSheet = env.studentSheets['Projects'];
    const spySheet = new Proxy(origSheet, {
      get(target, prop) {
        if (/^(set|append|clear|delete|insert|sort)/i.test(String(prop))) {
          return function () { mutatingCalls.push(String(prop)); };
        }
        return target[prop];
      }
    });
    env.studentSheets['Projects'] = spySheet;

    const res = env.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(res.ok, true);
    assert.strictEqual(lockCalled, false, 'Must not acquire ScriptLock');
    assert.deepStrictEqual(mutatingCalls, [], 'Must not invoke any mutating methods on Projects');

    const src = fs.readFileSync(path.join(APP_SCRIPT_DIR, '08_ProjectsDirectory.js'), 'utf8');
    assert.strictEqual(/projSheet\.(set|append|clear|delete|insert|sort)/i.test(src), false);
    assert.strictEqual(/LockService|withScriptLock_/.test(src), false);
  });

  test('TC-F15-05', 'URL allowlist keeps valid Docs URL and blanks malicious/non-Docs URLs with docUrlInvalid', () => {
    const urls = [
      ['G10-01', 'Valid', 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit'],
      ['G10-02', 'JS', 'javascript:alert(1)'],
      ['G10-03', 'HTTP', 'http://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit'],
      ['G10-04', 'EvilHost', 'https://docs.google.com.evil.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit'],
      ['G10-05', 'QuerySpoof', 'https://evil.com/?u=https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68'],
      ['G10-06', 'DataURI', 'data:text/html,<script>alert(1)</script>']
    ];
    const rows = [['Project ID', 'Project Name', 'Google Docs URL'], ...urls];
    const env = createF15Env({ projectRows: rows });
    const res = env.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.data.rows[0].docUrlInvalid, false);
    assert(res.data.rows[0].docUrl.startsWith('https://docs.google.com/document/d/'));
    for (let i = 1; i < res.data.rows.length; i++) {
      assert.strictEqual(res.data.rows[i].docUrl, '', `Row ${i} must be blanked`);
      assert.strictEqual(res.data.rows[i].docUrlInvalid, true, `Row ${i} must set docUrlInvalid`);
    }
  });

  test('TC-F15-06', 'XSS payload in name/members renders safely as textContent without HTML injection', () => {
    const h = createClientDomHarness();
    const prjState = vm.runInContext('PRJDIR_STATE', h.clientCtx);
    prjState.rows = [{
      projectId: 'G10-XSS',
      projectName: '<img src=x onerror=alert(1)>',
      members: '<script>evil()</script>',
      section: '10-1',
      teacher: 'Ms.Fay',
      approval: 'Approved',
      subject: 'Bio',
      emails: 'x@student.mahidol.ac.th',
      docUrl: '',
      _haystack: 'g10-xss'
    }];
    h.clientCtx.filterAndSortProjectsDirectory();
    const tbody = h.elements['prjDirTableBody'];
    assert(tbody.children.length === 1);
    const tr = tbody.children[0];
    const nameTd = tr.children[1];
    assert.strictEqual(nameTd.textContent, '<img src=x onerror=alert(1)>');
    assert.strictEqual(nameTd.children.length, 0);
  });

  test('TC-F15-07', 'Formula-like cell (=HYPERLINK(...)) returns as literal display text', () => {
    const env = createF15Env({
      projectRows: [
        ['Project ID', 'Project Name', 'Google Docs URL'],
        ['G10-01', '=HYPERLINK("https://evil.com","Click")', '=HYPERLINK("https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit","Doc")']
      ]
    });
    const res = env.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.data.rows[0].projectName, '=HYPERLINK("https://evil.com","Click")');
    assert.strictEqual(res.data.rows[0].docUrl, '');
    assert.strictEqual(res.data.rows[0].docUrlInvalid, true);
  });

  test('TC-F15-08', 'Chunked cache hits on 2nd call, forceRefresh bypasses, ~1000 rows stay < 90KB/chunk, missing chunk rebuilds', () => {
    const bigRows = [['Project ID', 'Project Name', 'Members (Nickname)', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Docs URL']];
    for (let i = 1; i <= 1000; i++) {
      bigRows.push([`G10-${String(i).padStart(4, '0')}`, `Project Number ${i} Bio Assay`, `Student A${i}, Student B${i}`, '10-1', 'Ms.Fay', 'Approved', 'Biology', `s${i}@student.mahidol.ac.th`, '']);
    }
    const env = createF15Env({ projectRows: bigRows });
    let sheetReads = 0;
    const origGetDataRange = env.studentSheets['Projects'].getDataRange;
    env.studentSheets['Projects'].getDataRange = () => {
      sheetReads++;
      return origGetDataRange();
    };

    const r1 = env.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(r1.ok, true);
    assert.strictEqual(r1.data.fromCache, false);
    assert.strictEqual(r1.data.total, 1000);
    assert.strictEqual(sheetReads, 1);

    const chunkKeys = Object.keys(env.cacheStore).filter(k => k.startsWith('PRJDIR:v1:c'));
    assert(chunkKeys.length >= 10, 'Expected >= 10 chunks for 1000 rows');
    chunkKeys.forEach(k => {
      assert(env.cacheStore[k].length < 90000, `Chunk ${k} exceeded 90KB`);
    });

    const r2 = env.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(r2.data.fromCache, true);
    assert.strictEqual(sheetReads, 1, '2nd call must hit cache without reading sheet');

    // Missing chunk triggers full rebuild
    delete env.cacheStore['PRJDIR:v1:c0'];
    const r3 = env.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(r3.ok, true);
    assert.strictEqual(r3.data.fromCache, false);
    assert.strictEqual(sheetReads, 2);

    // forceRefresh bypasses cache
    const r4 = env.sandbox.apiGetProjectsDirectory({ forceRefresh: true });
    assert.strictEqual(r4.ok, true);
    assert.strictEqual(r4.data.fromCache, false);
    assert.strictEqual(sheetReads, 3);
  });

  test('TC-F15-09', 'forceRefresh called twice within 30s returns RATE_LIMITED', () => {
    const env = createF15Env();
    const r1 = env.sandbox.apiGetProjectsDirectory({ forceRefresh: true });
    assert.strictEqual(r1.ok, true);
    const r2 = env.sandbox.apiGetProjectsDirectory({ forceRefresh: true });
    assert.strictEqual(r2.ok, false);
    assert.strictEqual(r2.code, 'RATE_LIMITED');
  });

  test('TC-F15-10', 'apiAdminFlushCache() clears all PRJDIR:v1:* keys', () => {
    const env = createF15Env();
    env.sandbox.apiGetProjectsDirectory({});
    assert(Object.keys(env.cacheStore).some(k => k.startsWith('PRJDIR:v1:')));
    const flushRes = env.sandbox.apiAdminFlushCache();
    assert.strictEqual(flushRes.ok, true);
    assert.strictEqual(Object.keys(env.cacheStore).some(k => k.startsWith('PRJDIR:v1:')), false);
  });

  test('TC-F15-11', 'offset/limit pagination returns exact slice and total', () => {
    const rows = [['Project ID', 'Project Name']];
    for (let i = 1; i <= 12; i++) rows.push([`P-${i}`, `Name ${i}`]);
    const env = createF15Env({ projectRows: rows });
    const res = env.sandbox.apiGetProjectsDirectory({ offset: 5, limit: 3 });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.data.total, 12);
    assert.strictEqual(res.data.offset, 5);
    assert.strictEqual(res.data.limit, 3);
    assert.strictEqual(res.data.rows.length, 3);
    assert.strictEqual(res.data.rows[0].projectId, 'P-6');
    assert.strictEqual(res.data.rows[2].projectId, 'P-8');
  });

  test('TC-F15-12', 'Blank rows skipped; rejected/cancelled rows included; duplicate Project IDs flagged', () => {
    const rows = [
      ['Project ID', 'Project Name', 'Approval'],
      ['', '', ''],
      ['G10-01', 'Proj A', 'Approved'],
      ['G10-01', 'Proj A Dup', 'Rejected'],
      ['G10-02', 'Proj B', 'Cancelled']
    ];
    const env = createF15Env({ projectRows: rows });
    const res = env.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.data.total, 3);
    assert.strictEqual(res.data.rows[0].isDuplicateId, true);
    assert.strictEqual(res.data.rows[1].isDuplicateId, true);
    assert.strictEqual(res.data.rows[1].approval, 'Rejected');
    assert.strictEqual(res.data.rows[2].approval, 'Cancelled');
    assert.strictEqual(res.data.rows[2].isDuplicateId, false);
  });

  test('TC-F15-13', 'PROJECTS_DIRECTORY_VIEW stat written with row count only (no PII)', () => {
    const env = createF15Env();
    const res = env.sandbox.apiGetProjectsDirectory({});
    assert.strictEqual(res.ok, true);
    const statRows = env.backendSheets['Stats']._rows.slice(1);
    const viewStat = statRows.find(r => r[3] === 'PROJECTS_DIRECTORY_VIEW');
    assert(viewStat, 'Expected PROJECTS_DIRECTORY_VIEW stat row');
    assert(String(viewStat[5]).includes('rows=3'));
    assert.strictEqual(String(viewStat[5]).includes('mint@'), false);
  });

  test('TC-F15-14', 'Public function allowlist includes apiGetProjectsDirectory wrapped in executeRpc_()', () => {
    const src = fs.readFileSync(path.join(APP_SCRIPT_DIR, '08_ProjectsDirectory.js'), 'utf8');
    const m = src.match(/function\s+apiGetProjectsDirectory\s*\([^)]*\)\s*\{[\s\S]{0,180}/);
    assert(m && m[0].includes('executeRpc_('), 'apiGetProjectsDirectory must be wrapped in executeRpc_()');
  });

  test('TC-F15-15', 'Client search/filter/sort, 0 backticks & 0 raw closing tags in <script>, and a11y attributes', () => {
    const html = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'ProjectsDirectory.html'), 'utf8');
    assert(html.includes('<caption class="sr-only">'), 'Missing table caption');
    assert(html.includes('scope="col"'), 'Missing th scope="col"');
    assert(html.includes('aria-live="polite"'), 'Missing aria-live="polite"');
    assert(html.includes('for="prjDirFilterApproval"'), 'Missing label for attribute');

    const scriptHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_ProjectsDirectory.html'), 'utf8');
    const scriptBody = scriptHtml.match(/<script[^>]*>([\s\S]*?)<\/script>/i)[1];
    assert.strictEqual(scriptBody.includes('`'), false, 'Script_ProjectsDirectory.html must have 0 backticks');
    assert.strictEqual(/<\/[a-z]/i.test(scriptBody), false, 'Script_ProjectsDirectory.html must have 0 raw closing tags');

    const { files } = readCombinedClientScripts(APP_SCRIPT_DIR);
    assert(files.includes('Script_ProjectsDirectory.html'), 'Script_ProjectsDirectory.html must be in combined client scripts');

    const h = createClientDomHarness();
    const prjState = vm.runInContext('PRJDIR_STATE', h.clientCtx);
    prjState.rows = [
      { projectId: 'G10-02', projectName: 'Beta', members: 'Bob', section: '10-2', teacher: 'Mr.Mek', approval: 'Pending', subject: 'Chem', emails: '', docUrl: '', _haystack: 'g10-02 beta bob mr.mek' },
      { projectId: 'G10-01', projectName: 'Alpha', members: 'Alice', section: '10-1', teacher: 'Ms.Fay', approval: 'Approved', subject: 'Bio', emails: 'a@m', docUrl: 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit', _haystack: 'g10-01 alpha alice ms.fay a@m' }
    ];
    h.elements['prjDirSearchInput'] = { value: 'alpha' };
    h.clientCtx.filterAndSortProjectsDirectory();
    assert.strictEqual(prjState.filteredRows.length, 1);
    assert.strictEqual(prjState.filteredRows[0].projectId, 'G10-01');
  });

  test('TC-F15-16', 'SIMULATE_STUDENT hides navProjectsBtn; student apiGetInitialAppData() never includes directory', () => {
    const h = createClientDomHarness();
    h.setAppData({ isStaff: true, isTalt: true, userEmail: 'mek.ta@mahidol.ac.th', userRoleLabel: 'TA', projects: [], allSchoolDates: [] });
    vm.runInContext('SIMULATE_STUDENT = false;', h.clientCtx);
    h.clientCtx.applyRoleUIState();
    assert.strictEqual(h.elements['navProjectsBtn'].classList.contains('hidden'), false, 'Staff should see navProjectsBtn');

    vm.runInContext('SIMULATE_STUDENT = true;', h.clientCtx);
    h.clientCtx.applyRoleUIState();
    assert.strictEqual(h.elements['navProjectsBtn'].classList.contains('hidden'), true, 'SIMULATE_STUDENT must hide navProjectsBtn');

    const stuEnv = createF15Env({ activeEmail: 'mint@student.mahidol.ac.th' });
    const initRes = stuEnv.sandbox.apiGetInitialAppData();
    assert.strictEqual(initRes.ok, true);
    assert.strictEqual(initRes.data.projectsDirectory, undefined);
  });

  const failed = results.filter(r => !r.pass);
  console.log(`\n=== F15 Projects Directory Tests Summary: ${results.length - failed.length}/${results.length} passed ===`);
  if (failed.length > 0) process.exit(1);
})();
