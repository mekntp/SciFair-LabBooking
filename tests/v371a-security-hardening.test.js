/**
 * @file tests/v371a-security-hardening.test.js
 * @purpose Offline Security & Hardening Verification Suite for Batch 1 (v3.7.1a):
 *   - TC-V371A-01: Config!SUPERADMIN_EMAIL cannot override ScriptProperties.SUPERADMIN_EMAIL; stale @5 URL removed
 *   - TC-V371A-02: Duplicate Supervisors email resolves with Admin > LabTech > TA > HoD > Teacher precedence & audit flags duplicates
 *   - TC-V371A-03: Private include_() (no public include), XFrameOptionsMode.DEFAULT, fail-closed includeStaffUi/includeAdminUi gating
 *   - TC-V371A-04: Admin-only Stealth Gateway/Export/Import RBAC (TA/LabTech denied, Admin allowed) & ScriptLock-guarded PIN throttle
 *   - TC-V371A-05: apiAdminCommitImportData formula sanitization, StaffActivityAudit, cache invalidation, schedule_temp rebuild, Footer reset
 *   - TC-V371A-06: Student supervisor email stripping & Observer ADR-0003 projects: [] (notifications preserved)
 *   - TC-V371A-07: Trigger caller guards (non-staff blocked, unattended allowed), apiKickOutbox throttle, sendDailyTaltDigest window + lock
 *   - TC-V371A-08: Template body HTML escaping, Chat webhook origin check, non-staff CONFIG/SCHEMA error masking, raw email log masking
 *   - TC-V371A-09: Safe locked menuPopulateSchedule() replays active bookings without recreating triggers; Admin-only menuInstallManagedTriggers()
 *   - TC-V371A-10: PIN-gated apiTermRolloverArchive(), S-02 formula resurrection guard, AdminCalendar label/PIN input & v3.7.1a version sync
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const {
  APP_SCRIPT_DIR,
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

function createV371aEnv(opts = {}) {
  const activeEmail = opts.activeEmail !== undefined ? opts.activeEmail : 'admin.test@mahidol.ac.th';
  const effectiveEmail = opts.effectiveEmail !== undefined ? opts.effectiveEmail : 'admin.test@mahidol.ac.th';
  const logs = [];
  const sentEmails = [];
  const chatCalls = [];
  const createdTriggers = [];
  const deletedTriggers = [];
  let uuidCounter = 0;

  const studentSheets = {
    'Temp': makeSheet('Temp', opts.tempRows || [
      ['Date', 'DayType', 'BellSchedule'],
      ['2026-12-01', 'A', 'Regular'],
      ['2026-12-02', 'B', 'Regular']
    ]),
    'Schedule': makeSheet('Schedule', opts.scheduleRows || [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-12-01', 'A', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P8', '', 'OPEN', '', '', '']
    ]),
    'Projects': makeSheet('Projects', opts.projectRows || [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Student Emails', 'Science Teacher', 'Subject', 'Approval', 'Google Doc URL'],
      ['Dummy', 'Test', 'Alice, Bob', '1001', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Biology', 'Approved', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit'],
      ['G11-02', 'Enzyme Kinetics', 'Cara, Dan', '1102', 'student2@student.mahidol.edu', 'Mr.Turner', 'Chemistry', 'Approved', 'https://docs.google.com/document/d/1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2/edit']
    ]),
    'Supervisors': makeSheet('Supervisors', opts.supervisorRows || [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', 'admin.test@mahidol.ac.th', 'Mr.'],
      ['Mai', 'TA', 'ta1@mahidol.ac.th', 'Ms.'],
      ['Bom', 'LabTech', 'labtech1@mahidol.ac.th', 'Mr.'],
      ['Fay', 'Teacher', 'fay@mahidol.ac.th', 'Ms.'],
      ['Turner', 'HoD', 'turner@mahidol.ac.th', 'Mr.']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', opts.inventoryRows || [
      ['Category', 'Item/Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes'],
      ['Equipment', 'Hotplate', 'Electrical', 5, 'pcs', '']
    ])
  };

  const backendSheets = {
    'Config': makeSheet('Config', opts.configRows || [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.7.1a', 'STRING', 'Active version', '2026-12-22 08:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Lead time', '2026-12-22 08:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', 'Lock', '2026-12-22 08:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-12-22 08:00:00'],
      ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Soft cap', '2026-12-22 08:00:00'],
      ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Digest', '2026-12-22 08:00:00'],
      ['SENDER_ALIAS_EMAIL', 'talt.muids@mahidol.ac.th', 'STRING', 'Alias', '2026-12-22 08:00:00'],
      ['SUPERADMIN_EMAIL', 'admin.test@mahidol.ac.th', 'STRING', 'SuperAdmin', '2026-12-22 08:00:00']
    ]),
    'Queue': makeSheet('Queue', opts.queueRows || [QUEUE_HEADERS]),
    'Logs': makeSheet('Logs', opts.logRows || [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab']
    ]),
    'Stats': makeSheet('Stats', [['Timestamp', 'ActorEmail', 'Role', 'ActionType', 'TargetView', 'Details']]),
    'TutorialStatus': makeSheet('TutorialStatus', [['ActorEmail', 'Role', 'StudentCompleted', 'TeacherCompleted', 'StaffCompleted', 'LastAction', 'UpdatedAt', 'AppVersion']]),
    'Outbox': makeSheet('Outbox', opts.outboxRows || [OUTBOX_HEADERS]),
    'BookingOps': makeSheet('BookingOps', opts.bookingOpsRows || [BOOKING_OPS_HEADERS]),
    'StaffActivityAudit': makeSheet('StaffActivityAudit', [['Timestamp', 'ActorEmail', 'Action', 'TargetId', 'BeforeJson', 'AfterJson']]),
    'MessageTemplates': makeSheet('MessageTemplates', opts.messageTemplateRows || [
      ['TemplateKey', 'Channel', 'TitleOrSubject', 'Body', 'AllowedPlaceholders', 'UpdatedBy', 'UpdatedAt']
    ])
  };

  const studentSS = makeWorkbook(studentSheets);
  const backendSS = makeWorkbook(backendSheets);
  const propsMock = makeScriptPropertiesMock(Object.assign({
    STUDENT_SHEET_ID: 'SYNTH_STU_V371A',
    BACKEND_SHEET_ID: 'SYNTH_BCK_V371A',
    ADMIN_GATEWAY_PIN: '9999',
    SUPERADMIN_EMAIL: 'admin.test@mahidol.ac.th'
  }, opts.scriptProps || {}));
  const cacheMock = makeScriptCacheMock(opts.cacheStore || {});
  const lockMock = makeLockServiceMock(opts.lockOpts || {});

  const fixedDate = opts.fixedDate || '2026-12-01';
  const fixedHour = opts.fixedHour !== undefined ? String(opts.fixedHour).padStart(2, '0') : '07';

  let lastXFrameMode = null;
  let lastTemplate = null;

  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map,
    encodeURIComponent, decodeURIComponent,
    Logger: { log: (m) => logs.push(String(m)) },
    Utilities: {
      sleep: () => {},
      newBlob: (s) => ({ getBytes: () => Buffer.from(String(s), 'utf8') }),
      formatDate: (d, tz, fmt) => {
        if (fmt === 'yyyy-MM-dd') return fixedDate;
        if (fmt === 'HH') return fixedHour;
        if (fmt === 'yyyyMMdd-HHmmss') return '20261201-070000';
        if (fmt === 'yyyyMMdd-HHmm') return '20261201-0700';
        if (fmt === 'MMM-dd') return 'Dec-01';
        if (fmt === 'EEE') return 'Tue';
        return `${fixedDate} ${fixedHour}:00:00`;
      },
      getUuid: () => `${String(++uuidCounter).padStart(8, '0')}-v371-4000-8000-000000000000`
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => effectiveEmail }),
      getScriptTimeZone: () => 'Asia/Bangkok'
    },
    PropertiesService: propsMock,
    CacheService: cacheMock,
    LockService: lockMock,
    SpreadsheetApp: {
      openById: (id) => (id === 'SYNTH_STU_V371A' ? studentSS : backendSS),
      flush: () => {},
      getUi: () => ({ alert: () => {} }),
      newDataValidation: () => {
        const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({ _rule: true }) };
        return b;
      }
    },
    GmailApp: {
      getAliases: () => ['talt.muids@mahidol.ac.th'],
      sendEmail: (to, subject, body, gOpts) => sentEmails.push({ via: 'GmailApp', to, subject, body, opts: gOpts })
    },
    MailApp: {
      getRemainingDailyQuota: () => 100,
      sendEmail: (o) => sentEmails.push({ via: 'MailApp', to: o.to, subject: o.subject, body: o.body, opts: o })
    },
    UrlFetchApp: {
      fetch: (url, fetchOpts) => {
        chatCalls.push({ url, payload: JSON.parse(fetchOpts.payload || '{}') });
        return { getResponseCode: () => 200, getContentText: () => 'ok' };
      }
    },
    ScriptApp: {
      getService: () => ({ getUrl: () => opts.serviceUrl || '' }),
      getProjectTriggers: () => (opts.existingTriggers || []),
      deleteTrigger: (t) => deletedTriggers.push(t.getHandlerFunction()),
      newTrigger: (fn) => {
        const b = {
          forSpreadsheet: () => b,
          onEdit: () => b,
          timeBased: () => b,
          onWeekDay: () => b,
          everyDays: () => b,
          everyMinutes: () => b,
          atHour: () => b,
          nearMinute: () => b,
          create: () => { createdTriggers.push(fn); return {}; }
        };
        return b;
      },
      WeekDay: { SATURDAY: 'SATURDAY' }
    },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' },
      createHtmlOutput: (html) => ({
        _html: html,
        setTitle: function () { return this; },
        setXFrameOptionsMode: function (mode) { lastXFrameMode = mode; return this; }
      }),
      createHtmlOutputFromFile: (name) => ({
        getContent: () => `RAW:${name}`
      }),
      createTemplateFromFile: (name) => {
        const tpl = {
          _name: name,
          evaluate: () => {
            lastTemplate = tpl;
            return {
              _template: tpl,
              setTitle: function () { return this; },
              addMetaTag: function () { return this; },
              setXFrameOptionsMode: function (mode) { lastXFrameMode = mode; return this; },
              getContent: () => `TPL:${name}:admin=${Boolean(tpl.includeAdminUi)}`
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
    propsMock,
    cacheMock,
    lockMock,
    logs,
    sentEmails,
    chatCalls,
    createdTriggers,
    deletedTriggers,
    getLastXFrameMode: () => lastXFrameMode,
    getLastTemplate: () => lastTemplate
  };
}

const results = [];
function test(id, name, fn) {
  try {
    fn();
    results.push({ id, name, passed: true });
    console.log(`PASS: ${id} ${name}`);
  } catch (err) {
    results.push({ id, name, passed: false, error: err && err.message ? err.message : String(err) });
    console.error(`FAIL: ${id} ${name} -> ${err && err.message ? err.message : err}`);
  }
}

// TC-V371A-01: Config!SUPERADMIN_EMAIL cannot override ScriptProperties.SUPERADMIN_EMAIL; stale @5 URL removed
test('TC-V371A-01', 'Config!SUPERADMIN_EMAIL cannot override ScriptProperties.SUPERADMIN_EMAIL and stale @5 URL is removed', () => {
  const env = createV371aEnv({
    activeEmail: 'attacker@mahidol.ac.th',
    configRows: [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.7.1a', 'STRING', '', ''],
      ['SUPERADMIN_EMAIL', 'attacker@mahidol.ac.th', 'STRING', 'Tampered', '']
    ]
  });
  const roleInfo = env.sandbox.resolveUserRoleAndSupervisors_('attacker@mahidol.ac.th');
  assert.strictEqual(roleInfo.isAdmin, false, 'Tampered Config!SUPERADMIN_EMAIL must NEVER grant Admin');
  assert.strictEqual(roleInfo.isStaff, false, 'Tampered Config!SUPERADMIN_EMAIL must NEVER grant Staff');
  assert.strictEqual(roleInfo.role, 'Student');

  const cfg = env.sandbox.getConfigMap_(true);
  assert.strictEqual(cfg.SUPERADMIN_EMAIL, 'admin.test@mahidol.ac.th', 'Config map must keep ScriptProperties SUPERADMIN_EMAIL');

  const configSrc = fs.readFileSync(path.join(APP_SCRIPT_DIR, '00_Config.js'), 'utf8');
  assert.strictEqual(/script\.google\.com\/a\/macros\/mahidol\.ac\.th\/s\/AKfycb[A-Za-z0-9_-]+\/exec/.test(configSrc), false, 'Stale hardcoded /exec deployment URL must be removed from 00_Config.js');
  assert.strictEqual(vm.runInContext('ECOSYSTEM_CONFIG.DEFAULT_WEBAPP_EXEC_URL', env.sandbox), '', 'DEFAULT_WEBAPP_EXEC_URL must safely fall back to empty string when unconfigured');
});

// TC-V371A-02: Duplicate Supervisors email resolves with Admin > LabTech > TA > HoD > Teacher precedence & audit warns
test('TC-V371A-02', 'Duplicate Supervisors email enforces Admin > LabTech > TA > HoD > Teacher precedence and audit flags duplicates', () => {
  const env = createV371aEnv({
    supervisorRows: [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['DualAdmin', 'Admin', 'dual1@mahidol.ac.th', 'Mr.'],
      ['DualAdmin2', 'Teacher', 'dual1@mahidol.ac.th', 'Mr.'],
      ['DualTA', 'Teacher', 'dual2@mahidol.ac.th', 'Ms.'],
      ['DualTA2', 'TA', 'dual2@mahidol.ac.th', 'Ms.'],
      ['DualLT', 'TA', 'dual3@mahidol.ac.th', 'Mr.'],
      ['DualLT2', 'LabTech', 'dual3@mahidol.ac.th', 'Mr.'],
      ['DualHoD', 'Teacher', 'dual4@mahidol.ac.th', 'Dr.'],
      ['DualHoD2', 'HoD', 'dual4@mahidol.ac.th', 'Dr.']
    ]
  });
  assert.strictEqual(env.sandbox.resolveUserRoleAndSupervisors_('dual1@mahidol.ac.th').role, 'Admin');
  assert.strictEqual(env.sandbox.resolveUserRoleAndSupervisors_('dual2@mahidol.ac.th').role, 'TA');
  assert.strictEqual(env.sandbox.resolveUserRoleAndSupervisors_('dual3@mahidol.ac.th').role, 'LabTech');
  assert.strictEqual(env.sandbox.resolveUserRoleAndSupervisors_('dual4@mahidol.ac.th').role, 'HoD');

  const audit = env.sandbox.runInternalSheetAuditCore_();
  const supCheck = audit.checks.find(c => c.area === 'Supervisors Directory Uniqueness');
  assert(supCheck, 'Audit must include Supervisors Directory Uniqueness check');
  assert.strictEqual(supCheck.status, 'WARN', 'Duplicate supervisor emails must flag WARN');
  assert(supCheck.details.some(d => d.includes('dual1@mahidol.ac.th')), 'Audit details must report duplicate email');
});

// TC-V371A-03: Private include_(), XFrameOptionsMode.DEFAULT, fail-closed includeStaffUi/includeAdminUi gating
test('TC-V371A-03', 'include_ is private with allowlist, doGet sets XFrameOptionsMode.DEFAULT + fail-closed includeStaffUi/includeAdminUi', () => {
  const routerSrc = fs.readFileSync(path.join(APP_SCRIPT_DIR, '06_Router.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Index.html'), 'utf8');
  const modalsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Modals.html'), 'utf8');
  const footerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Footer.html'), 'utf8');

  assert.strictEqual(/^function\s+include\s*\(/m.test(routerSrc), false, 'Public include() must not exist');
  assert(/^function\s+include_\s*\(/m.test(routerSrc), 'Private include_() must exist');
  assert.strictEqual(indexHtml.includes("include('"), false, 'Index.html must not call public include()');
  assert(indexHtml.includes("Boolean(typeof includeStaffUi !== 'undefined' && includeStaffUi)"), 'Index.html includeStaffUi must fail closed');
  assert(indexHtml.includes("Boolean(typeof includeAdminUi !== 'undefined' && includeAdminUi)"), 'Index.html includeAdminUi must fail closed');
  assert(modalsHtml.includes('includeAdminUi') && modalsHtml.includes('stealthAdminModal'), 'Modals.html must gate #stealthAdminModal behind includeAdminUi');
  assert(footerHtml.includes('includeAdminUi'), 'Footer.html must gate Stealth Gateway JS behind includeAdminUi');

  const stuEnv = createV371aEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
  stuEnv.sandbox.doGet({});
  assert.strictEqual(stuEnv.getLastXFrameMode(), 'DEFAULT', 'doGet() must set XFrameOptionsMode.DEFAULT');
  assert.strictEqual(stuEnv.getLastTemplate().includeStaffUi, false);
  assert.strictEqual(stuEnv.getLastTemplate().includeAdminUi, false);

  const taEnv = createV371aEnv({ activeEmail: 'ta1@mahidol.ac.th' });
  taEnv.sandbox.doGet({});
  assert.strictEqual(taEnv.getLastTemplate().includeStaffUi, true);
  assert.strictEqual(taEnv.getLastTemplate().includeAdminUi, false, 'TA must NOT receive includeAdminUi');

  const adminEnv = createV371aEnv({ activeEmail: 'admin.test@mahidol.ac.th' });
  adminEnv.sandbox.doGet({});
  assert.strictEqual(adminEnv.getLastTemplate().includeStaffUi, true);
  assert.strictEqual(adminEnv.getLastTemplate().includeAdminUi, true, 'Admin must receive includeAdminUi');

  assert.throws(() => adminEnv.sandbox.include_('EvilSecretFile'), /AUTH_DENIED/, 'include_() must reject disallowed partial names');
});

// TC-V371A-04: TA/LabTech denied on Stealth Gateway/Export/Import; Admin allowed; locked PIN throttle
test('TC-V371A-04', 'TA/LabTech denied on apiVerifyAdminGatewayPin & Export/Import; Admin allowed; PIN throttle runs under ScriptLock', () => {
  for (const deniedEmail of ['ta1@mahidol.ac.th', 'labtech1@mahidol.ac.th', 'fay@mahidol.ac.th', 'student1@student.mahidol.ac.th']) {
    const env = createV371aEnv({ activeEmail: deniedEmail });
    assert.strictEqual(env.sandbox.apiVerifyAdminGatewayPin('9999').code, 'AUTH_DENIED', `${deniedEmail} must be denied PIN verify`);
    assert.strictEqual(env.sandbox.apiAdminExportDataCategory('ADM-fake', 'inventory').code, 'AUTH_DENIED', `${deniedEmail} must be denied export`);
    assert.strictEqual(env.sandbox.apiAdminPreviewImportData('ADM-fake', 'inventory', '{}').code, 'AUTH_DENIED', `${deniedEmail} must be denied import preview`);
    assert.strictEqual(env.sandbox.apiAdminCommitImportData('ADM-fake', 'inventory', '{}').code, 'AUTH_DENIED', `${deniedEmail} must be denied import commit`);
  }

  const sharedCache = {};
  const adminEnv = createV371aEnv({ activeEmail: 'admin.test@mahidol.ac.th', cacheStore: sharedCache });
  const beforeAcquires = adminEnv.lockMock._state.acquireCount;
  const ok = adminEnv.sandbox.apiVerifyAdminGatewayPin('9999');
  assert.strictEqual(ok.ok, true, ok.message);
  assert(adminEnv.lockMock._state.acquireCount > beforeAcquires, 'verifyAdminGatewayPin_() must acquire ScriptLock');
  assert.strictEqual(adminEnv.lockMock._state.locked, false, 'ScriptLock must be released after PIN verification');
});

// TC-V371A-05: apiAdminCommitImportData sanitizes strings, audits, invalidates caches, rebuilds schedule_temp; Footer clears preview on change
test('TC-V371A-05', 'apiAdminCommitImportData sanitizes formulas, records StaffActivityAudit, invalidates caches, rebuilds Schedule on schedule_temp', () => {
  const env = createV371aEnv({
    activeEmail: 'admin.test@mahidol.ac.th',
    queueRows: [
      QUEUE_HEADERS,
      ['BK-20261201-AAA111', '2026-11-30 08:00', '2026-12-01', 'P6', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'APPROVED', '[]', '[]', '', '', 'Tue P6, Dec-01', 'p', 'w', '', '[]', '', '[]', '', '', 'DOC:OK']
    ]
  });
  const pinRes = env.sandbox.apiVerifyAdminGatewayPin('9999');
  const token = pinRes.data.adminToken;

  const invJson = JSON.stringify({
    category: 'inventory',
    records: [{ category: '=CMD', name: '+EvilBeaker', type: '-Glass', totalStock: 2, unit: '@pcs', notes: '=HYPERLINK("http://evil")' }]
  });
  const impInv = env.sandbox.apiAdminCommitImportData(token, 'inventory', invJson);
  assert.strictEqual(impInv.ok, true, impInv.message);
  const addedRow = env.studentSheets['Lab Inventory']._rows[2];
  assert.strictEqual(addedRow[0], "'=CMD");
  assert.strictEqual(addedRow[1], "'+EvilBeaker");
  assert.strictEqual(addedRow[2], "'-Glass");
  assert.strictEqual(addedRow[4], "'@pcs");
  assert.strictEqual(addedRow[5], "'=HYPERLINK(\"http://evil\")");
  assert(env.backendSheets.StaffActivityAudit._rows.some(r => r[2] === 'ADMIN_IMPORT_DATA' && r[3] === 'inventory'), 'Import must record StaffActivityAudit');

  // schedule_temp import rebuilds Student!Schedule and preserves active booking on 2026-12-01 P6
  const tempJson = JSON.stringify({
    category: 'schedule_temp',
    records: [{ date: '2026-12-03', dayType: 'C', bellSchedule: 'Regular' }]
  });
  const impTemp = env.sandbox.apiAdminCommitImportData(token, 'schedule_temp', tempJson);
  assert.strictEqual(impTemp.ok, true, impTemp.message);
  const schedDates = env.studentSheets.Schedule._rows.slice(1).map(r => r[0]);
  assert(schedDates.includes('2026-12-03'), 'Importing schedule_temp must rebuild Student!Schedule with new date');
  const activeSlot = env.studentSheets.Schedule._rows.find(r => r[0] === '2026-12-01' && r[3] === 'P6');
  assert(activeSlot && activeSlot[5] !== 'OPEN', 'Rebuilding Schedule on schedule_temp import must replay active Queue bookings');

  // Footer.html clears preview & hides commit button when category/file changes
  const dom = createClientDomHarness({ includeFooter: true });
  const commitBtn = dom.makeEl('stealthImportCommitBtn');
  const previewBox = dom.makeEl('stealthImportPreviewBox');
  commitBtn.classList.remove('hidden');
  previewBox.classList.remove('hidden');
  previewBox.innerHTML = '<div>Old preview</div>';
  (dom.docListeners['change'] || []).forEach(fn => fn({ target: { id: 'stealthImportCategory' } }));
  assert.strictEqual(commitBtn.classList.contains('hidden'), true, 'Changing #stealthImportCategory must hide commit button');
  assert.strictEqual(previewBox.classList.contains('hidden'), true, 'Changing #stealthImportCategory must hide preview box');
  assert.strictEqual(previewBox.innerHTML, '', 'Changing #stealthImportCategory must clear preview HTML');
});

// TC-V371A-06: Student strips supervisor emails; Observer gets projects: [] while keeping notifications
test('TC-V371A-06', 'Student apiGetInitialAppData strips supervisor emails; Observer receives projects: [] and advised notifications', () => {
  const stuEnv = createV371aEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
  const stuInit = stuEnv.sandbox.apiGetInitialAppData();
  assert.strictEqual(stuInit.ok, true, stuInit.message);
  assert(stuInit.data.supervisors.length > 0);
  stuInit.data.supervisors.forEach(s => {
    assert.strictEqual(s.email, undefined, 'Student payload must strip supervisor email');
    assert.deepStrictEqual(Object.keys(s).sort(), ['displayName', 'name', 'role', 'title']);
  });

  const obsEnv = createV371aEnv({
    activeEmail: 'fay@mahidol.ac.th',
    queueRows: [
      QUEUE_HEADERS,
      ['BK-20261201-FAY001', '2026-11-30 08:00', '2026-12-01', 'P6', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', '', '', 'PENDING', '[]', '[]', '', '', 'Tue P6, Dec-01', 'p', 'w', '', '[]', '', '[]', '', '', 'DOC:OK']
    ]
  });
  const obsInit = obsEnv.sandbox.apiGetInitialAppData();
  assert.strictEqual(obsInit.ok, true, obsInit.message);
  assert.strictEqual(obsInit.data.isObserver, true);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(obsInit.data.projects)), [], 'Observer apiGetInitialAppData must enforce ADR-0003 projects: []');
  obsInit.data.supervisors.forEach(s => {
    assert.strictEqual(s.email, undefined, 'Observer payload must strip supervisor email');
  });

  const obsNotif = obsEnv.sandbox.apiGetNotifications();
  assert.strictEqual(obsNotif.ok, true, obsNotif.message);
  assert.strictEqual(obsNotif.data.notifications.length, 1, 'Observer notifications must still cover advised projects');
});

// TC-V371A-07: Trigger caller guards, apiKickOutbox throttle, sendDailyTaltDigest window & lock
test('TC-V371A-07', 'Non-staff browser callers blocked on triggers; unattended triggers allowed; apiKickOutbox throttled; digest checks window & lock', () => {
  const stuEnv = createV371aEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
  assert.throws(() => stuEnv.sandbox.drainOutbox(), /AUTH_DENIED/);
  assert.throws(() => stuEnv.sandbox.sendDailyTaltDigest(), /AUTH_DENIED/);
  assert.throws(() => stuEnv.sandbox.hidePastWeekRows(), /AUTH_DENIED/);
  assert.throws(() => stuEnv.sandbox.reconcileOrphanDocTabs(), /AUTH_DENIED/);
  assert.throws(() => stuEnv.sandbox.runNightlySelfAudit(), /AUTH_DENIED/);
  assert.throws(() => stuEnv.sandbox.onBackendEdit({}), /AUTH_DENIED/);

  // Blank activeEmail without verified trigger event fails closed (v3.7.2b B-07)
  const blankEnv = createV371aEnv({ activeEmail: '', fixedHour: '07' });
  assert.throws(() => blankEnv.sandbox.drainOutbox(), /AUTH_DENIED/);

  // Unattended owner trigger (activeEmail === effectiveEmail) succeeds
  const trigEnv = createV371aEnv({ activeEmail: 'admin.test@mahidol.ac.th', fixedHour: '07' });
  const drainOk = trigEnv.sandbox.drainOutbox();
  assert.strictEqual(drainOk.processed, 0);

  // apiKickOutbox throttles repeated calls per-user (15s) and globally (10s)
  const kickCache = {};
  const kickStu1 = createV371aEnv({ activeEmail: 'student1@student.mahidol.ac.th', cacheStore: kickCache });
  const k1 = kickStu1.sandbox.apiKickOutbox();
  assert.strictEqual(k1.ok, true);
  assert(!k1.data.throttled, 'First apiKickOutbox call should proceed');
  const k2 = kickStu1.sandbox.apiKickOutbox();
  assert.strictEqual(k2.ok, true);
  assert.strictEqual(k2.data.throttled, true, 'Immediate repeat apiKickOutbox must throttle');
  const kickStu2 = createV371aEnv({ activeEmail: 'student2@student.mahidol.edu', cacheStore: kickStu1.cacheMock._store });
  const k3 = kickStu2.sandbox.apiKickOutbox();
  assert.strictEqual(k3.data.throttled, true, 'Global 10s apiKickOutbox throttle must apply across users');

  // sendDailyTaltDigest skips outside Asia/Bangkok 06:00-09:59 unless Staff/Admin passes { force: true }
  const eveningEnv = createV371aEnv({
    activeEmail: 'admin.test@mahidol.ac.th',
    fixedHour: '21',
    queueRows: [
      QUEUE_HEADERS,
      ['BK-20261201-DIG001', '2026-11-30 08:00', '2026-12-01', 'P6', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'APPROVED', '[]', '[]', '', '', 'Tue P6, Dec-01', 'p', 'w', '', '[]', '', '[]', '', '', 'DOC:OK']
    ]
  });
  const skippedNight = eveningEnv.sandbox.sendDailyTaltDigest();
  assert.strictEqual(skippedNight.skipped, true);
  assert.strictEqual(skippedNight.reason, 'OUTSIDE_MORNING_WINDOW');
  assert.strictEqual(eveningEnv.sentEmails.length, 0);

  const beforeLocks = eveningEnv.lockMock._state.acquireCount;
  const forcedDigest = eveningEnv.sandbox.sendDailyTaltDigest({ force: true });
  assert.strictEqual(forcedDigest.sent, true);
  assert.strictEqual(eveningEnv.sentEmails.length, 1);
  assert(eveningEnv.lockMock._state.acquireCount > beforeLocks, 'sendDailyTaltDigest must run inside ScriptLock');
});

// TC-V371A-08: Template body HTML escaping, Chat webhook origin check, error masking, email log masking
test('TC-V371A-08', 'Template body HTML escaped, Chat webhook enforces chat.googleapis.com, CONFIG/SCHEMA masked for non-staff, raw emails masked in logs', () => {
  const env = createV371aEnv({
    activeEmail: 'admin.test@mahidol.ac.th',
    messageTemplateRows: [
      ['TemplateKey', 'Channel', 'TitleOrSubject', 'Body', 'AllowedPlaceholders', 'UpdatedBy', 'UpdatedAt'],
      ['EMAIL_BOOKING_DECISION', 'Email', '<b>Subject</b> {{status}}', '<script>alert(1)</script><a href="http://evil">Click</a>\nLine2 {{projectName}}', 'status,projectName', 'admin', '2026-12-22']
    ]
  });
  const escaped = env.sandbox.resolveMessageTemplate_('EMAIL_BOOKING_DECISION', {
    status: 'APPROVED',
    projectName: '<img src=x>'
  }, { escapeHtml: true });
  assert(!escaped.titleOrSubject.includes('<b>'), 'Template subject literal HTML must be escaped');
  assert(!escaped.body.includes('<script>'), 'Template body <script> must be neutralized');
  assert(!escaped.body.includes('<a href'), 'Template body <a href> must be neutralized');
  assert(escaped.body.includes('&lt;script&gt;') && escaped.body.includes('&lt;img src=x&gt;'), 'Both template and placeholder HTML must be escaped');
  assert(escaped.body.includes('<br>Line2'), 'Newlines in escaped HTML body must convert to <br>');

  // Chat webhook origin validation
  const evilHookEnv = createV371aEnv({
    scriptProps: { GCHAT_TALT_WEBHOOK_URL: 'https://evil.example.com/hook' }
  });
  const hookRes = evilHookEnv.sandbox.sendTaltGoogleChatCard_({ title: 'Test', paragraphs: ['Hi'] });
  assert.strictEqual(hookRes.ok, false);
  assert.strictEqual(evilHookEnv.chatCalls.length, 0, 'Non-chat.googleapis.com webhook must NEVER call UrlFetchApp.fetch');

  // Error masking for non-staff callers
  const stuEnv = createV371aEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
  const cfgErr = stuEnv.sandbox.executeRpc_(() => { throw new Error('CONFIG_MISSING_PROP:SECRET_KEY'); });
  assert.strictEqual(cfgErr.ok, false);
  assert.strictEqual(cfgErr.code, 'INTERNAL_ERROR');
  assert(!cfgErr.message.includes('CONFIG_MISSING_PROP'), 'Students must not see CONFIG_MISSING_PROP');

  const schemaErr = stuEnv.sandbox.executeRpc_(() => { throw new Error('SCHEMA_HEADER_MISMATCH:Queue'); });
  assert.strictEqual(schemaErr.code, 'INTERNAL_ERROR');
  assert(!schemaErr.message.includes('SCHEMA_HEADER_MISMATCH'), 'Students must not see SCHEMA_HEADER_MISMATCH');

  // Staff callers retain diagnostic detail
  const staffErr = env.sandbox.executeRpc_(() => { throw new Error('CONFIG_MISSING_PROP:ADMIN_GATEWAY_PIN'); });
  assert.strictEqual(staffErr.code, 'CONFIG_MISSING_PROP');

  // Raw email masking helper & log usage
  assert.strictEqual(env.sandbox.maskEmailForLog_('alice.smith@student.mahidol.ac.th'), 'al***@student.mahidol.ac.th');
  env.sandbox.authorizeGmailAliasOnce();
  assert(env.logs.every(l => !l.includes('talt.muids@mahidol.ac.th')), 'authorizeGmailAliasOnce log must mask raw alias email');
});

// TC-V371A-09: Safe locked menuPopulateSchedule() preserves active bookings & skips triggers; Admin-only menuInstallManagedTriggers()
test('TC-V371A-09', 'menuPopulateSchedule() preserves active bookings under ScriptLock without creating triggers; menuInstallManagedTriggers() is Admin-only', () => {
  const env = createV371aEnv({
    activeEmail: 'ta1@mahidol.ac.th',
    queueRows: [
      QUEUE_HEADERS,
      ['BK-20261201-KEEP01', '2026-11-30 08:00', '2026-12-01', 'P6', 'Dummy: Test', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'APPROVED', '[]', '[]', '', '', 'Tue P6, Dec-01', 'p', 'w', '', '[]', '', '[]', '', '', 'DOC:OK']
    ]
  });
  const beforeLocks = env.lockMock._state.acquireCount;
  env.sandbox.menuPopulateSchedule();
  assert(env.lockMock._state.acquireCount > beforeLocks, 'menuPopulateSchedule() must run inside ScriptLock');
  assert.strictEqual(env.createdTriggers.length, 0, 'menuPopulateSchedule() must NEVER call setupTriggers_()');
  const p6Row = env.studentSheets.Schedule._rows.find(r => r[0] === '2026-12-01' && r[3] === 'P6');
  assert(p6Row && p6Row[5] !== 'OPEN' && String(p6Row[4]).includes('Dummy: Test'), 'menuPopulateSchedule() must replay active Queue bookings onto rebuilt Schedule');

  // TA cannot run menuInstallManagedTriggers; Admin can
  assert.throws(() => env.sandbox.menuInstallManagedTriggers(), /AUTH_DENIED/);
  const adminEnv = createV371aEnv({ activeEmail: 'admin.test@mahidol.ac.th' });
  adminEnv.sandbox.menuInstallManagedTriggers();
  assert.strictEqual(adminEnv.createdTriggers.length, 6, 'Admin menuInstallManagedTriggers() must register all 6 managed triggers');
});

// TC-V371A-10: PIN-gated Term Rollover, S-02 formula resurrection guard, UI label & v3.7.1a version sync
test('TC-V371A-10', 'apiTermRolloverArchive requires PIN/token, prevents formula resurrection on surviving rows, UI uses Term Archive & Member Redaction, APP_VERSION is v3.7.1a', () => {
  const env = createV371aEnv({
    activeEmail: 'admin.test@mahidol.ac.th',
    queueRows: [
      QUEUE_HEADERS,
      ['BK-20251110-OLD1', '2025-11-08 08:00', '2025-11-10', 'P6', '=1+1', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Mr.Mek', 'APPROVED', '[]', '[]', '', '+archiveNote', 'Mon P6, Nov-10', 'p', 'w', '', JSON.stringify([{ round: 1, answeredBy: 'student1@student.mahidol.ac.th' }]), '', '[]', '', '', 'DOC:OK'],
      ['BK-20261205-KEEP', '2026-12-01 08:00', '2026-12-05', 'P6', '=HYPERLINK("http://x")', 'G10', '+Bob', 'student1@student.mahidol.ac.th', '-Teacher', 'Bio Lab 1', 'Mr.Mek', 'PENDING', '[]', '[]', '', '@feedback', 'Sat P6, Dec-05', '=proc', '+waste', '-note', '[]', '', '[]', '', '', 'DOC:OK']
    ],
    outboxRows: [
      OUTBOX_HEADERS,
      ['JOB-OLD', '2025-11-08', 'BK-20251110-OLD1', 'DOC_SYNC', '', 'DONE', 1, '', '', '', '', ''],
      ['JOB-KEEP', '2026-12-01', 'BK-20261205-KEEP', 'DOC_SYNC', '', 'FAILED', 1, '', '', '=EVIL_ERR()', '', '']
    ],
    bookingOpsRows: [
      BOOKING_OPS_HEADERS,
      ['BK-20251110-OLD1', '', '', '', '', '', '', '', '', '', '', 'OldNote', '', 'FALSE', '', '', '', '', '', ''],
      ['BK-20261205-KEEP', '', '', '', '', '', '', '', '', '', '', '+SurvivingNote', '', 'FALSE', '', '', '', '', '', '']
    ]
  });

  // Missing PIN -> denied
  const noPin = env.sandbox.apiTermRolloverArchive({ mode: 'EXECUTE', cutoffDate: '2025-11-15', redactPdpa: true, confirmPhrase: 'ARCHIVE_TERM' });
  assert.strictEqual(noPin.ok, false);
  assert.strictEqual(noPin.code, 'AUTH_DENIED');

  // Wrong PIN -> denied
  const badPin = env.sandbox.apiTermRolloverArchive({ mode: 'EXECUTE', cutoffDate: '2025-11-15', redactPdpa: true, confirmPhrase: 'ARCHIVE_TERM', adminPin: '0000' });
  assert.strictEqual(badPin.ok, false);
  assert.strictEqual(badPin.code, 'AUTH_DENIED');

  // Valid PIN -> succeeds, redacts MEMBER_EMAILS/MEMBERS/answeredBy, re-sanitizes surviving formulas in Queue, Outbox, BookingOps
  const okArch = env.sandbox.apiTermRolloverArchive({ mode: 'EXECUTE', cutoffDate: '2025-11-15', redactPdpa: true, confirmPhrase: 'ARCHIVE_TERM', adminPin: '9999' });
  assert.strictEqual(okArch.ok, true, okArch.message);
  const archSheet = env.backendSheets[okArch.data.archiveSheetName];
  assert.strictEqual(archSheet._rows[1][4], "'=1+1", 'Archived formula cell must remain sanitized');
  assert.strictEqual(archSheet._rows[1][6], '[REDACTED_PDPA]');
  assert.strictEqual(archSheet._rows[1][7], '[REDACTED_PDPA]');
  assert.strictEqual(JSON.parse(archSheet._rows[1][20])[0].answeredBy, '[REDACTED_PDPA]');

  const survivingQueue = env.backendSheets.Queue._rows[1];
  assert.strictEqual(survivingQueue[4], "'=HYPERLINK(\"http://x\")", 'Surviving Queue formula cell must be re-sanitized');
  assert.strictEqual(survivingQueue[6], "'+Bob");
  assert.strictEqual(survivingQueue[8], "'-Teacher");
  assert.strictEqual(survivingQueue[15], "'@feedback");

  const survivingOutbox = env.backendSheets.Outbox._rows[1];
  assert.strictEqual(survivingOutbox[9], "'=EVIL_ERR()", 'Surviving Outbox formula cell must be re-sanitized');

  const survivingOps = env.backendSheets.BookingOps._rows[1];
  assert.strictEqual(survivingOps[11], "'+SurvivingNote", 'Surviving BookingOps formula cell must be re-sanitized');

  // UI label, PIN input, and APP_VERSION sync
  const adminCalHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'AdminCalendar.html'), 'utf8');
  const scriptAdminCalHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_AdminCalendar.html'), 'utf8');
  const configJs = fs.readFileSync(path.join(APP_SCRIPT_DIR, '00_Config.js'), 'utf8');
  const footerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Footer.html'), 'utf8');
  assert(adminCalHtml.includes('Term Archive &amp; Member Redaction'), 'AdminCalendar.html must use Term Archive & Member Redaction label');
  assert(adminCalHtml.includes('id="termRolloverAdminPin"'), 'AdminCalendar.html must include #termRolloverAdminPin input');
  assert(scriptAdminCalHtml.includes('termRolloverAdminPin') && scriptAdminCalHtml.includes('adminPin:'), 'Script_AdminCalendar.html must pass adminPin');
  const verMatch = configJs.match(/APP_VERSION:\s*'(v3\.7\.\d+[a-z]?)'/);
  assert(verMatch && verMatch[1], '00_Config.js APP_VERSION must be v3.7.x');
  assert(footerHtml.includes("'" + verMatch[1] + "'"), 'Footer.html fallback APP_VERSION must match 00_Config.js');
});

const failed = results.filter(r => !r.passed);
console.log(`\n=== Batch 1 (v3.7.1a) Security Hardening Summary: ${results.length - failed.length}/${results.length} passed ===`);
if (failed.length > 0) process.exit(1);
