/**
 * @file tests/v362-prerelease-fixes.test.js
 * @purpose Offline Verification Suite for Phase A (v3.6.2 — Pre-Release Security, Reliability,
 *          Tier 2 Catches, Outbox Col 12 PayloadJson, Small Backend QoL & Client Crash Fixes):
 *   - TC-V362-01: S2 Notifications (Student sees only own project newest 30; Teacher/HoD observer sees only advised projects -> logsTab)
 *   - TC-V362-02: S2 + Prep/Ack (apiGetInitialAppData preserves 5 Prep/Ack fields for Staff; omits all BookingOps from redacted non-owner activeBookings)
 *   - TC-V362-03: Template RBAC (Student saving template for another team's projectKey fails closed with AUTH_DENIED)
 *   - TC-V362-04: Public Trigger Guards (drainOutbox(500) clamps batch <= 10 + 30s throttle; runNightlySelfAudit({ force: true }) does not bypass daily dedupe)
 *   - TC-V362-05: Outbox Col 12 & Doc Sync (DOC_CREATE derives projectId & skips duplicate tab; DOC_SYNC retries on blank docUrl; NOTIFY_CALENDAR_IMPACT reads PayloadJson.impactReason; DEAD alert uses fields/buttons; stale worker rejected; email sent-marker skipped on transport throw)
 *   - TC-V362-06: Calendar & Rollover Guards (isValidIsoDate_('2026-19-45') === false; applyAcademicCalendarChanges_ rejects stale expectedPreviewHash & skips setupTriggers_; apiTermRolloverArchive rejects cutoffDate >= todayStr, redacts answeredBy, rebuilds Schedule, cleans Outbox/BookingOps)
 *   - TC-V362-07: Domain Guards & QoL (apiAcknowledgeTaltAssignment rejects REJECTED/BLK-; buildSpaceStatusCardOpts_ omits Supervise ack for non-staff Teacher; apiUpdateEquipmentCondition returns conflictingBookings[]; apiStudentCancelBooking blocks past/prepped; onBackendEdit rejects multi-row status paste; executeRpc_ preserves NOT_FOUND/CONFLICT)
 *   - TC-V362-08: F15 UTF-8 & Links (Thai rows chunk < 85,000 UTF-8 bytes; cache.putAll throw degrades gracefully; createSafeDocElement renders "No Doc" pill when blank)
 *   - TC-V362-09: Client Crash & Hygiene Sweep (0 undefined currentUser, AdminTemplates .modal-backdrop, taltRadioOrder, computeStaffWasteRollup reads it.item, #chemPrepContainer, 0 backticks / 0 raw closing tags / 0 native alert/confirm)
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

const QUEUE_HEADERS = [
  'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade',
  'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor',
  'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL',
  'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes',
  'Clarification Log JSON', 'Subject', 'Risk Assessment JSON', 'Source Booking ID',
  'Open Slots', 'SyncStatus'
];

const BOOKING_OPS_HEADERS = [
  'BookingId',
  'EquipPreppedAt', 'EquipPreppedBy',
  'ChemPreppedAt', 'ChemPreppedBy',
  'CheckedInAt', 'CheckedInBy',
  'CleanedAt', 'CleanedBy',
  'ReturnedAt', 'ReturnedBy',
  'IncidentNote', 'SessionGroup', 'OvernightHold', 'UpdatedAt',
  'PrepAssignee', 'PrepAckBy', 'PrepAckAt', 'SuperviseAckBy', 'SuperviseAckAt'
];

const OUTBOX_HEADERS_11 = [
  'JobId', 'CreatedAt', 'BookingId', 'JobType', 'DedupeKey', 'Status',
  'Attempts', 'NextAttemptAt', 'LeaseUntil', 'LastError', 'DoneAt'
];

function createV362Env(options = {}) {
  const activeEmail = options.activeEmail !== undefined ? options.activeEmail : 'nattapat.poo@mahidol.ac.th';
  const effectiveEmail = options.effectiveEmail !== undefined ? options.effectiveEmail : 'nattapat.poo@mahidol.ac.th';
  const logs = [];
  const sentEmails = [];
  const chatSent = [];
  const createdTriggers = [];
  const docCreateCalls = [];
  const docSyncCalls = [];
  const cacheStore = options.cacheStore || {};
  let uuidCounter = 0;

  const scriptProps = Object.assign({
    STUDENT_SHEET_ID: 'SYNTH_STU_V362',
    BACKEND_SHEET_ID: 'SYNTH_BACK_V362',
    TEMPLATE_DOC_ID: 'SYNTH_TPL_V362',
    TEST_DOC_ID: 'SYNTH_TEST_V362',
    PROPOSAL_GENERATOR_SHEET_ID: 'SYNTH_PROP_V362',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/STUB_V362/dev',
    GCHAT_TALT_WEBHOOK_URL: 'https://chat.googleapis.com/v1/spaces/V362/messages?key=k&token=t',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '9999',
    SUPPORT_CONTACT_EMAIL: 'support@mahidol.ac.th'
  }, options.scriptProps || {});

  const studentSheets = {
    'Schedule': makeSheet('Schedule', options.scheduleRows || [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2025-11-10', 'A', 'Regular', 'P6', 'G10-01: Team Alpha', 'BOOKED', 'Ms.Mai', 'Bio Lab 1', ''],
      ['2027-02-01', 'A', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2027-02-01', 'A', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      ['2027-02-01', 'A', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2027-02-01', 'A', 'Regular', 'P8', '', 'OPEN', '', '', ''],
      ['2027-02-02', 'B', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2027-02-02', 'B', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      ['2027-02-02', 'B', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2027-02-02', 'B', 'Regular', 'P8', '', 'OPEN', '', '', '']
    ]),
    'Temp': makeSheet('Temp', options.tempRows || [
      ['Date', 'DayType', 'BellSchedule'],
      ['2027-02-01', 'A', 'Regular'],
      ['2027-02-02', 'B', 'Regular']
    ]),
    'Projects': makeSheet('Projects', options.projectRows || [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['G10-01', 'Team Alpha', 'Alice, Bob', '1001', 'Mr. TeacherA', 'Approved', 'Biology', 'student1@student.mahidol.ac.th', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit'],
      ['G11-02', 'Team Beta', 'Cara, Dan', '1102', 'Ms. TeacherB', 'Approved', 'Chemistry', 'student2@student.mahidol.ac.th', 'https://docs.google.com/document/d/1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2/edit']
    ]),
    'Supervisors': makeSheet('Supervisors', options.supervisorRows || [
      ['Supervisor Name', 'Role', 'Email Address', 'Title', 'ChatUserId'],
      ['Mek', 'LabTech', 'nattapat.poo@mahidol.ac.th', 'Mr.', '100001'],
      ['Mai', 'TA', 'ta1@mahidol.ac.th', 'Ms.', '100002'],
      ['Kris', 'LabTech', 'labtech1@mahidol.ac.th', 'Mr.', '100003'],
      ['TeacherA', 'Teacher', 'teachera@mahidol.ac.th', 'Mr.', ''],
      ['TeacherB', 'HoD', 'teacherb@mahidol.ac.th', 'Ms.', '']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', options.inventoryRows || [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes', 'Formula', 'Molar Mass', 'Max Conc. Value', 'Max Conc. Unit', 'Stock Conc. Value', 'Stock Conc. Unit', 'Min Grade', 'ConditionStatus', 'UnavailableQty', 'LastInspectedDate', 'MaintenanceNotes', 'MaintenanceStartDate', 'MaintenanceEndDate'],
      ['Equipment', 'Hotplate', 'Tool', 5, 'pcs', '', '', '', '', '', '', '', '', 'Available', 0, '', '', '', ''],
      ['Equipment', 'Microscope', 'Tool', 4, 'pcs', '', '', '', '', '', '', '', '', 'Available', 0, '', '', '', ''],
      ['Chemical', 'Sodium Chloride', 'Solid', 500, 'g', '', 'NaCl', 58.44, 2, 'M', '', '', 10, '', '', '', '', '', '']
    ])
  };

  const backendSheets = {
    'Config': makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.6.2', 'STRING', 'Active version', '2026-12-22 02:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Min advance days', '2026-12-22 02:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'true', 'BOOLEAN', 'Lock toggle', '2026-12-22 02:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-12-22 02:00:00'],
      ['WHITELIST_EMAILS', '', 'COMMA_LIST', 'Whitelist', '2026-12-22 02:00:00'],
      ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Soft cap', '2026-12-22 02:00:00'],
      ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Digest', '2026-12-22 02:00:00'],
      ['SUPERADMIN_EMAIL', 'nattapat.poo@mahidol.ac.th', 'STRING', 'SuperAdmin', '2026-12-22 02:00:00']
    ]),
    'Queue': makeSheet('Queue', options.queueRows || [
      QUEUE_HEADERS,
      ['BK-20270201-AAA111', '2027-01-28 08:00:00', '2027-02-01', 'P6', 'G10-01: Team Alpha', 'G10', 'Alice, Bob (1001)', 'student1@student.mahidol.ac.th', 'Mr. TeacherA', 'Bio Lab 1', 'Ms.Mai', 'APPROVED', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 1, approval: 'Approved' }]), '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.1', '', 'Mon P6, Feb-01', 'Heat water', '[]', '', '[]', '', '[]', '', '', 'DOC:OK'],
      ['BK-20270202-BBB222', '2027-01-29 08:00:00', '2027-02-02', 'P4', 'G11-02: Team Beta', 'G11', 'Cara, Dan (1102)', 'student2@student.mahidol.ac.th', 'Ms. TeacherB', 'Chem Lab 2', 'Mr.Kris', 'APPROVED', JSON.stringify([{ fromLab: 'Yes', name: 'Microscope', qty: 2, approval: 'Approved' }]), JSON.stringify([{ fromLab: 'Yes', name: 'Sodium Chloride', qty: 50, unit: 'mL', approval: 'Approved', prepBatchId: 'PREP-001' }]), 'https://docs.google.com/document/d/1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2/edit?tab=t.2', '', 'Tue P4, Feb-02', 'Culture prep', '[]', '', '[]', '', '[]', '', '', 'DOC:OK'],
      ['BLK-20270202-CLASS1', '2027-01-25 09:00:00', '2027-02-02', 'P6', 'AP Bio Lab', 'CLASS', '', '', '', 'Bio Lab 1', 'Ms.Mai', 'UNAVAILABLE (Lab Class)', '[]', '[]', '', '', '', '', '', '', '[]', 'AP Bio', '[]', '', '', '']
    ]),
    'Logs': makeSheet('Logs', [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab']
    ]),
    'Stats': makeSheet('Stats', [['Timestamp', 'ActorEmail', 'Role', 'EventType', 'TargetView', 'Details']]),
    'TutorialStatus': makeSheet('TutorialStatus', [['Email', 'StudentDone', 'TeacherDone', 'StaffDone', 'LastTrack', 'CompletedAt', 'UpdatedAt', 'Version']]),
    'Outbox': makeSheet('Outbox', options.outboxRows || [OUTBOX_HEADERS_11]),
    'BookingOps': makeSheet('BookingOps', options.bookingOpsRows || [
      BOOKING_OPS_HEADERS,
      ['BK-20270201-AAA111', '2027-01-31 14:00', 'Ms.Mai', '', '', '', '', '', '', '', '', 'Check power cord', 'Run-1', 'TRUE', '2027-01-31 14:00', 'Mr.Kris', 'Mr.Kris', '2027-01-31 15:00', 'Ms.Mai', '2027-01-31 15:05'],
      ['BK-20270202-BBB222', '', '', '', '', '', '', '', '', '', '', 'Private staff note', 'Run-2', 'TRUE', '2027-01-31 14:00', 'Ms.Mai', 'Ms.Mai', '2027-01-31 16:00', 'Mr.Kris', '2027-01-31 16:05']
    ])
  };

  const studentWb = makeWorkbook(studentSheets);
  const backendWb = makeWorkbook(backendSheets);

  const cacheObj = {
    get: (k) => (Object.prototype.hasOwnProperty.call(cacheStore, k) ? cacheStore[k] : null),
    getAll: (keys) => {
      const out = {};
      (keys || []).forEach(k => {
        if (Object.prototype.hasOwnProperty.call(cacheStore, k)) out[k] = cacheStore[k];
      });
      return out;
    },
    put: (k, v) => {
      if (options.throwOnCachePut) throw new Error('CacheService quota exceeded');
      cacheStore[k] = String(v);
    },
    putAll: (map) => {
      if (options.throwOnCachePut) throw new Error('CacheService putAll value too large');
      Object.keys(map || {}).forEach(k => { cacheStore[k] = String(map[k]); });
    },
    remove: (k) => { delete cacheStore[k]; },
    removeAll: (keys) => { (keys || []).forEach(k => delete cacheStore[k]); }
  };

  const sandbox = {
    console, Date, Math, JSON, Set, Map, Array, String, Number, RegExp, Error, Object,
    Logger: { log: (m) => logs.push(m) },
    Utilities: {
      sleep: () => {},
      newBlob: (s) => ({ getBytes: () => Buffer.from(String(s), 'utf8') }),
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
        if (fmt === 'yyyyMMdd') return `${y}${m}${day}`;
        if (fmt === 'yyyyMMdd-HHmm') return `${y}${m}${day}-${hh}${mm}`;
        if (fmt === 'yyyyMMdd-HHmmss') return `${y}${m}${day}-${hh}${mm}${ss}`;
        if (fmt === 'yyyyMMddHHmmss') return `${y}${m}${day}${hh}${mm}${ss}`;
        if (fmt === 'yyyy-MM-dd HH:mm') return `${y}-${m}-${day} ${hh}:${mm}`;
        if (fmt === 'yyyy-MM-dd HH:mm:ss') return `${y}-${m}-${day} ${hh}:${mm}:${ss}`;
        return `${y}-${m}-${day}T${hh}:${mm}:${ss}+07:00`;
      },
      getUuid: () => `${String(++uuidCounter).padStart(8, '0')}-abcd-4000-8000-000000000000`
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => effectiveEmail })
    },
    CacheService: { getScriptCache: () => cacheObj },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (Object.prototype.hasOwnProperty.call(scriptProps, k) ? scriptProps[k] : null),
        setProperty: (k, v) => { scriptProps[k] = String(v); },
        setProperties: (obj) => { Object.assign(scriptProps, obj); }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {}
      })
    },
    SpreadsheetApp: {
      openById: (id) => (id === scriptProps.STUDENT_SHEET_ID ? studentWb : backendWb),
      flush: () => {},
      getUi: () => ({ alert: () => {} }),
      newDataValidation: () => {
        const builder = {
          requireValueInList: () => builder,
          setAllowInvalid: () => builder,
          build: () => ({ built: true })
        };
        return builder;
      }
    },
    ScriptApp: {
      WeekDay: { SUNDAY: 'SUNDAY', MONDAY: 'MONDAY', TUESDAY: 'TUESDAY', WEDNESDAY: 'WEDNESDAY', THURSDAY: 'THURSDAY', FRIDAY: 'FRIDAY', SATURDAY: 'SATURDAY' },
      getProjectTriggers: () => [],
      newTrigger: (fnName) => ({
        timeBased: () => ({
          everyMinutes: () => ({ create: () => { createdTriggers.push(fnName); } }),
          everyDays: () => ({ atHour: () => ({ nearMinute: () => ({ create: () => { createdTriggers.push(fnName); } }), create: () => { createdTriggers.push(fnName); } }) }),
          onWeekDay: () => ({ atHour: () => ({ nearMinute: () => ({ create: () => { createdTriggers.push(fnName); } }), create: () => { createdTriggers.push(fnName); } }) })
        }),
        forSpreadsheet: () => ({ onEdit: () => ({ create: () => { createdTriggers.push(fnName); } }) })
      }),
      deleteTrigger: () => {},
      getService: () => ({ getUrl: () => scriptProps.WEBAPP_DEV_URL })
    },
    GmailApp: {
      getAliases: () => ['talt.muids@mahidol.ac.th'],
      sendEmail: (to, subj, body, opts) => {
        if (options.throwOnEmail) throw new Error('Simulated GmailApp failure');
        sentEmails.push({ via: 'GmailApp', to, subj, body, opts });
      }
    },
    MailApp: {
      getRemainingDailyQuota: () => (options.mailQuota !== undefined ? options.mailQuota : 50),
      sendEmail: (opts) => {
        if (options.throwOnEmail) throw new Error('Simulated MailApp transport failure');
        sentEmails.push({ via: 'MailApp', to: opts.to, subj: opts.subject, body: opts.body, opts });
      }
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        const parsed = opts && opts.payload ? JSON.parse(opts.payload) : {};
        chatSent.push({ url, payload: parsed });
        const code = options.chatHttpStatus || 200;
        return { getResponseCode: () => code, getContentText: () => (code >= 300 ? 'Webhook error' : '{}') };
      }
    }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox, APP_SCRIPT_DIR);

  // Optional stubs for Doc calls in Outbox tests
  if (options.stubDocHelpers) {
    sandbox.appendBookingTabToProjectDoc_ = (bookingId, payload) => {
      docCreateCalls.push({ bookingId, payload });
      return {
        docUrl: `https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.new_${bookingId}`,
        tabTitle: `${payload.date} ${payload.period}`
      };
    };
    sandbox.syncBookingDocTab_ = (docUrl, opts) => {
      docSyncCalls.push({ docUrl, opts });
    };
  }

  return {
    sandbox,
    studentSheets,
    backendSheets,
    sentEmails,
    chatSent,
    createdTriggers,
    docCreateCalls,
    docSyncCalls,
    cacheStore,
    scriptProps,
    logs
  };
}

let passed = 0;
let failed = 0;
function test(id, desc, fn) {
  try {
    fn();
    console.log(`PASS: ${id} ${desc}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${id} ${desc}\n  -> ${err && err.stack ? err.stack : err}`);
    failed++;
  }
}

console.log('\n--- Running Phase A (v3.6.2) Pre-Release Hardening & Regression Suite ---');

// TC-V362-01 (S2 Notifications)
test('TC-V362-01', 'Student sees only own project notifications (newest 30); Teacher/HoD observer sees only advised projects -> logsTab', () => {
  const queueRows = [QUEUE_HEADERS];
  // Seed 35 Team Alpha bookings + 2 Team Beta bookings
  for (let i = 1; i <= 35; i++) {
    const id = `BK-20270201-A${String(i).padStart(3, '0')}`;
    queueRows.push([id, '2027-01-28 08:00:00', '2027-02-01', 'P6', 'G10-01: Team Alpha', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Mr. TeacherA', 'Bio Lab 1', 'Ms.Mai', 'APPROVED', '[]', '[]', '', '', '', 'Proc', '[]', '', '[]', '', '[]', '', '', 'DOC:OK']);
  }
  queueRows.push(['BK-20270202-B001', '2027-01-29 08:00:00', '2027-02-02', 'P4', 'G11-02: Team Beta', 'G11', 'Cara', 'student2@student.mahidol.ac.th', 'Ms. TeacherB', 'Chem Lab 2', 'Mr.Kris', 'NEEDS CLARIFICATION', '[]', '[]', '', 'Clarify molarity', '', 'Proc', '[]', '', '[]', '', '[]', '', '', 'DOC:OK']);

  const stuEnv = createV362Env({ activeEmail: 'student1@student.mahidol.ac.th', queueRows });
  const stuRes = stuEnv.sandbox.apiGetNotifications();
  assert.strictEqual(stuRes.ok, true);
  assert.strictEqual(stuRes.data.notifications.length, 30, 'Must cap student notifications at 30');
  assert.strictEqual(stuRes.data.notifications[0].bookingId, 'BK-20270201-A035', 'Must reverse before slice so newest notifications are kept');
  assert(stuRes.data.notifications.every(n => n.title.includes('Team Alpha') && !n.title.includes('Team Beta')), 'Student must never see another team notifications');
  assert(stuRes.data.notifications.every(n => n.targetTab === 'myBookingsTab'), 'Student notifications must target myBookingsTab');

  // Teacher/HoD Observer (Ms. TeacherB advises only Team Beta)
  const obsEnv = createV362Env({ activeEmail: 'teacherb@mahidol.ac.th', queueRows });
  const obsRes = obsEnv.sandbox.apiGetNotifications();
  assert.strictEqual(obsRes.ok, true);
  assert.strictEqual(obsRes.data.notifications.length, 1, 'Observer must see only advised project notifications');
  assert.strictEqual(obsRes.data.notifications[0].bookingId, 'BK-20270202-B001');
  assert.strictEqual(obsRes.data.notifications[0].targetTab, 'logsTab', 'Observer notifications must route to logsTab');
});

// TC-V362-02 (S2 + Prep/Ack + SuperAdmin Role Normalization)
test('TC-V362-02', 'apiGetInitialAppData preserves 5 Prep/Ack fields for Staff, omits BookingOps from non-owner activeBookings, and SuperAdmin always resolves to Admin', () => {
  // SuperAdmin listed as LabTech in Supervisors sheet MUST still resolve to canonical 'Admin'
  const adminEnv = createV362Env({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
  const staffData = adminEnv.sandbox.apiGetInitialAppData();
  assert.strictEqual(staffData.ok, true);
  assert.strictEqual(staffData.data.userRoleLabel, 'Admin', 'SUPERADMIN_EMAIL must always resolve to Admin even if listed as LabTech');
  assert.strictEqual(staffData.data.isAdmin, true);
  const staffRec = staffData.data.allQueueRecords.find(r => r.bookingId === 'BK-20270201-AAA111');
  assert.strictEqual(staffRec.prepAssignee, 'Mr.Kris');
  assert.strictEqual(staffRec.prepAckBy, 'Mr.Kris');
  assert.strictEqual(staffRec.prepAckAt, '2027-01-31 15:00');
  assert.strictEqual(staffRec.superviseAckBy, 'Ms.Mai');
  assert.strictEqual(staffRec.superviseAckAt, '2027-01-31 15:05');

  // Student 1: owns AAA111, does NOT own BBB222
  const stuEnv = createV362Env({ activeEmail: 'student1@student.mahidol.ac.th' });
  const stuData = stuEnv.sandbox.apiGetInitialAppData();
  assert.strictEqual(stuData.ok, true);
  const ownMy = stuData.data.myBookings.find(r => r.bookingId === 'BK-20270201-AAA111');
  assert.strictEqual(ownMy.sessionGroup, 'Run-1');
  assert.strictEqual(ownMy.overnightHold, true);
  assert.strictEqual(ownMy.incidentNote, undefined, 'Student myBookings must not expose staff incidentNote');
  assert.strictEqual(ownMy.opsChecklist, undefined, 'Student myBookings must not expose staff opsChecklist');
  assert.strictEqual(ownMy.prepAckBy, undefined, 'Student myBookings must not expose staff ack fields');

  const nonOwnerActive = stuData.data.activeBookings.find(r => r.bookingId === 'BK-20270202-BBB222');
  assert(nonOwnerActive, 'Non-owner active booking should exist in redacted form');
  ['opsChecklist', 'incidentNote', 'sessionGroup', 'overnightHold', 'prepAssignee', 'prepAckBy', 'prepAckAt', 'superviseAckBy', 'superviseAckAt'].forEach(field => {
    assert.strictEqual(nonOwnerActive[field], undefined, `S2 leak: non-owner activeBooking must not include ${field}`);
  });
});

// TC-V362-03 (Template RBAC)
test('TC-V362-03', 'Student saving a template for another team projectKey fails closed with AUTH_DENIED while own project succeeds', () => {
  const stuEnv = createV362Env({ activeEmail: 'student1@student.mahidol.ac.th' });
  const denied = stuEnv.sandbox.apiSaveBookingTemplate({
    projectKey: 'G11-02',
    templateName: 'Stolen Template',
    equipment: [{ name: 'Hotplate', qty: 1 }],
    chemicals: [],
    procedure: 'Test'
  });
  assert.strictEqual(denied.ok, false);
  assert.strictEqual(denied.code, 'AUTH_DENIED', 'Cross-project template save must fail closed with AUTH_DENIED');

  const allowed = stuEnv.sandbox.apiSaveBookingTemplate({
    projectKey: 'G10-01',
    templateName: 'My Team Template',
    equipment: [{ name: 'Hotplate', qty: 1 }],
    chemicals: [],
    procedure: 'Test'
  });
  assert.strictEqual(allowed.ok, true, allowed.message);
});

// TC-V362-04 (Public Trigger Guards)
test('TC-V362-04', 'drainOutbox(500) clamps batch size <= 10 + enforces 30s throttle; runNightlySelfAudit({ force: true }) does not bypass daily dedupe', () => {
  const outboxRows = [OUTBOX_HEADERS_11.concat(['PayloadJson'])];
  const pastIso = new Date(Date.now() - 5000).toISOString();
  for (let i = 1; i <= 15; i++) {
    outboxRows.push([`JOB-${i}`, pastIso, 'BK-20270201-AAA111', 'CHAT_SUBMIT', `DEDUPE-${i}`, 'PENDING', 0, pastIso, '', '', '', '']);
  }
  const env = createV362Env({ outboxRows });
  const sum = env.sandbox.drainOutbox(500);
  assert(sum.processed <= 10, `drainOutbox(500) must clamp batch size <= 10, got ${sum.processed}`);

  // Immediate repeat call is throttled by ScriptCache
  const throttled = env.sandbox.drainOutbox(10);
  assert.strictEqual(throttled.throttled, true, 'Repeated public drainOutbox call within 30s must throttle');
  assert.strictEqual(throttled.processed, 0);

  // runNightlySelfAudit ignores public { force: true } bypass
  const audit1 = env.sandbox.runNightlySelfAudit();
  assert.strictEqual(audit1.ok, true);
  const audit2 = env.sandbox.runNightlySelfAudit({ force: true });
  assert.strictEqual(audit2.skipped, true, 'Public runNightlySelfAudit({ force: true }) must NOT bypass daily LAST_NIGHTLY_AUDIT_DATE dedupe');
});

// TC-V362-05 (Outbox Col 12 & Doc Sync)
test('TC-V362-05', 'Outbox Col 12 PayloadJson, DOC_CREATE projectId & no duplicate tab, DOC_SYNC retry on blank docUrl, DEAD alert schema, stale finalize guard, and no email marker on transport throw', () => {
  // 1. 11-col Outbox auto-appends 12th column PayloadJson
  const env = createV362Env({ stubDocHelpers: true });
  const outboxSheet = env.sandbox.ensureOutboxSheet_(env.sandbox.getBackendSS_());
  assert.strictEqual(outboxSheet._rows[0][11], 'PayloadJson', 'ensureOutboxSheet_ must auto-append Col L PayloadJson');

  // 2. parseQueueRow_ derives projectId from prefix before ':'
  const parsed = env.sandbox.parseQueueRow_(env.backendSheets.Queue._rows[1], 2);
  assert.strictEqual(parsed.projectId, 'G10-01', 'parseQueueRow_ must derive projectId from projectName prefix');

  // 3. DOC_CREATE skips duplicate tab creation when docUrl already has ?tab= and runs DOC_SYNC instead
  env.sandbox.executeOutboxJob_({ jobId: 'J-DUP', bookingId: 'BK-20270201-AAA111', jobType: 'DOC_CREATE', attempts: 1, payloadJson: '' });
  assert.strictEqual(env.docCreateCalls.length, 0, 'DOC_CREATE must skip duplicate tab creation when ?tab= already exists');
  assert.strictEqual(env.docSyncCalls.length, 1, 'DOC_CREATE with existing ?tab= must fall back to syncBookingDocTab_');
  assert.strictEqual(env.docSyncCalls[0].opts.requireTabId, true);

  // 4. DOC_SYNC throws DOC_PENDING_CREATE when docUrl is blank
  const blankUrlQueue = env.backendSheets.Queue._rows.slice();
  const blankRow = blankUrlQueue[1].slice();
  blankRow[0] = 'BK-BLANK-DOC';
  blankRow[14] = '';
  env.backendSheets.Queue._rows.push(blankRow);
  assert.throws(() => {
    env.sandbox.executeOutboxJob_({ jobId: 'J-SYNC', bookingId: 'BK-BLANK-DOC', jobType: 'DOC_SYNC', attempts: 1, payloadJson: '' });
  }, /DOC_PENDING_CREATE/, 'DOC_SYNC must throw DOC_PENDING_CREATE when docUrl is blank');

  // 5. NOTIFY_CALENDAR_IMPACT reads impactReason from PayloadJson (not lastError/feedback)
  env.sandbox.executeOutboxJob_({
    jobId: 'J-CAL',
    bookingId: 'BK-20270201-AAA111',
    jobType: 'NOTIFY_CALENDAR_IMPACT',
    dedupeKey: 'CAL-IMPACT-TEST-1',
    attempts: 1,
    payloadJson: JSON.stringify({ impactReason: 'Day cycle shifted (A -> B), moving Lab Class onto P4' })
  });
  assert(env.sentEmails.some(e => e.body.includes('Day cycle shifted (A -> B), moving Lab Class onto P4')), 'NOTIFY_CALENDAR_IMPACT must read impactReason from PayloadJson');

  // 6. dispatchOutboxDeadJobAlert_ emits valid fields/buttons (not invalid rows/primaryBtn)
  env.chatSent.length = 0;
  env.sandbox.dispatchOutboxDeadJobAlert_({ jobId: 'J-DEAD', jobType: 'DOC_CREATE', bookingId: 'BK-20270201-AAA111', attempts: 6 }, 'Timeout');
  assert.strictEqual(env.chatSent.length, 1);
  const deadWidgets = env.chatSent[0].payload.cardsV2[0].card.sections[0].widgets;
  assert(deadWidgets.some(w => w.decoratedText && w.decoratedText.topLabel === 'Job ID'), 'DEAD alert must render decoratedText fields');
  assert(deadWidgets.some(w => w.buttonList && w.buttonList.buttons.length === 1), 'DEAD alert must render buttonList buttons');

  // 7. finalizeOutboxJob_ rejects stale worker
  const outSheet = env.backendSheets.Outbox;
  outSheet._rows.push(['J-STALE', "'2027-01-01T00:00:00.000Z", 'BK-20270201-AAA111', 'DOC_SYNC', '', 'RUNNING', 2, "'2027-01-01T00:00:00.000Z", "'2027-01-01T00:05:00.000Z", '', '', '']);
  const staleRowNum = outSheet._rows.length;
  const staleRes = env.sandbox.finalizeOutboxJob_(env.sandbox.getBackendSS_(), { rowNum: staleRowNum, jobId: 'J-STALE', attempts: 1 }, { ok: true }, Date.now());
  assert.strictEqual(staleRes.stale, true, 'Stale worker with mismatched attempts must be rejected');
  assert.strictEqual(outSheet._rows[staleRowNum - 1][5], 'RUNNING', 'Stale finalize must not overwrite row');

  // 8. Email sent-marker is NOT written when transport throws
  const errEnv = createV362Env({ throwOnEmail: true });
  assert.throws(() => {
    errEnv.sandbox.executeOutboxJob_({
      jobId: 'J-FAILMAIL',
      bookingId: 'BK-20270201-AAA111',
      jobType: 'NOTIFY_DECISION',
      dedupeKey: 'FAILMAIL-DEDUPE-1',
      attempts: 1,
      payloadJson: ''
    });
  }, /Simulated MailApp transport failure/);
  assert.strictEqual(errEnv.sandbox.hasEmailSentMarker_('FAILMAIL-DEDUPE-1'), false, 'Email sent-marker must NOT be written when transport throws');
});

// TC-V362-06 (Calendar & Rollover Guards)
test('TC-V362-06', 'isValidIsoDate_ rejects 2026-19-45; applyAcademicCalendarChanges_ rejects stale previewHash & skips setupTriggers_; apiTermRolloverArchive guards cutoffDate, redacts answeredBy, rebuilds Schedule & cleans Outbox/BookingOps', () => {
  const env = createV362Env();
  assert.strictEqual(env.sandbox.isValidIsoDate_('2026-19-45'), false, 'Impossible month/day must return false');
  assert.strictEqual(env.sandbox.isValidIsoDate_('2026-02-30'), false, 'Feb 30 must return false');
  assert.strictEqual(env.sandbox.isValidIsoDate_('2026-02-28'), true, 'Valid date must return true');

  const proposed = [
    { date: '2027-02-01', dayType: 'B', bellSchedule: '45min' },
    { date: '2027-02-02', dayType: 'B', bellSchedule: 'Regular' }
  ];
  const prev = env.sandbox.apiPreviewAcademicCalendarChanges({ entries: proposed });
  assert.strictEqual(prev.ok, true);
  assert(prev.data.previewHash, 'Preview must return deterministic previewHash');

  // Stale previewHash -> CONFLICT_RELOAD
  const staleApply = env.sandbox.apiApplyAcademicCalendarChanges({
    entries: proposed,
    expectedPreviewHash: 'STALE_HASH_0000',
    resolutions: {}
  });
  assert.strictEqual(staleApply.ok, false);
  assert.strictEqual(staleApply.code, 'CONFLICT_RELOAD', 'Stale previewHash must fail with CONFLICT_RELOAD');

  // Matching previewHash succeeds WITHOUT calling setupTriggers_()
  const okApply = env.sandbox.apiApplyAcademicCalendarChanges({
    entries: proposed,
    expectedPreviewHash: prev.data.previewHash,
    resolutions: { 'BK-20270201-AAA111': 'NOTIFY' }
  });
  assert.strictEqual(okApply.ok, true, okApply.message);
  assert.strictEqual(env.createdTriggers.length, 0, 'applyAcademicCalendarChanges_ must NOT call setupTriggers_() inside ScriptLock');

  // Term Rollover: reject cutoffDate >= todayStr
  const futureCutoff = env.sandbox.apiTermRolloverArchive({ mode: 'PREVIEW', cutoffDate: '2099-12-31' });
  assert.strictEqual(futureCutoff.ok, false, 'cutoffDate >= todayStr must be rejected');

  // Term Rollover: archive past terminal row, redact answeredBy, rebuild Schedule, clean Outbox/BookingOps
  const archEnv = createV362Env({
    queueRows: [
      QUEUE_HEADERS,
      ['BK-20251110-OLD1', '2025-11-08 08:00:00', '2025-11-10', 'P6', 'G10-01: Team Alpha', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Mr. TeacherA', 'Bio Lab 1', 'Ms.Mai', 'APPROVED', '[]', '[]', '', '', 'Mon P6, Nov-10', 'Old', '[]', '', JSON.stringify([{ round: 1, answeredBy: 'student1@student.mahidol.ac.th', generalAnswer: 'Done' }]), '', '[]', '', '', 'DOC:OK'],
      ['BLK-20251110-CLASS', '2025-11-01 08:00:00', '2025-11-10', 'P4', 'AP Bio', 'CLASS', '', '', '', 'Bio Lab 1', 'Ms.Mai', 'UNAVAILABLE (Lab Class)', '[]', '[]', '', '', '', '', '', '', '[]', 'AP Bio', '[]', '', '', '']
    ],
    outboxRows: [
      OUTBOX_HEADERS_11.concat(['PayloadJson']),
      ['JOB-OLD1', "'2025-11-08T08:00:00.000Z", 'BK-20251110-OLD1', 'DOC_SYNC', '', 'DONE', 1, '', '', '', "'2025-11-08T08:01:00.000Z", '']
    ],
    bookingOpsRows: [
      BOOKING_OPS_HEADERS,
      ['BK-20251110-OLD1', '', '', '', '', '', '', '', '', '', '', 'Note', '', 'FALSE', '', '', '', '', '', '']
    ]
  });
  const archRes = archEnv.sandbox.apiTermRolloverArchive({
    mode: 'EXECUTE',
    cutoffDate: '2025-11-15',
    redactPdpa: true,
    confirmPhrase: 'ARCHIVE_TERM',
    adminPin: '9999'
  });
  assert.strictEqual(archRes.ok, true, archRes.message);
  assert.strictEqual(archRes.data.archivedCount, 1, 'Must archive past terminal student booking while keeping BLK- Lab Class');
  const archSheet = archEnv.backendSheets[archRes.data.archiveSheetName];
  const archivedClar = JSON.parse(archSheet._rows[1][20]);
  assert.strictEqual(archivedClar[0].answeredBy, '[REDACTED_PDPA]', 'Clarification answeredBy email must be PDPA-redacted');
  assert.strictEqual(archEnv.backendSheets.Outbox._rows.slice(1).filter(r => r[2] === 'BK-20251110-OLD1').length, 0, 'Archived bookingId must be cleaned from Outbox');
  assert.strictEqual(archEnv.backendSheets.BookingOps._rows.slice(1).filter(r => r[0] === 'BK-20251110-OLD1').length, 0, 'Archived bookingId must be cleaned from BookingOps');
  assert.strictEqual(archEnv.studentSheets.Schedule._rows[1][5], 'OPEN', 'Archived slot on Student!Schedule must be rebuilt to OPEN');
});

// TC-V362-07 (Domain Guards & QoL)
test('TC-V362-07', 'Domain guards: ack rejects REJECTED/BLK-, Teacher omits Supervise button, equip condition returns conflictingBookings, student cancel blocks past/prepped, multi-row paste guarded, executeRpc_ preserves NOT_FOUND/CONFLICT', () => {
  const env = createV362Env({ activeEmail: 'ta1@mahidol.ac.th' });

  // 1. apiAcknowledgeTaltAssignment rejects BLK- and REJECTED
  const blkAck = env.sandbox.apiAcknowledgeTaltAssignment({ bookingId: 'BLK-20270202-CLASS1', ackRole: 'supervise' });
  assert.strictEqual(blkAck.ok, false, 'Ack must reject BLK- Lab Class blocks');

  const rejRow = env.backendSheets.Queue._rows[1].slice();
  rejRow[0] = 'BK-REJ-01';
  rejRow[11] = 'REJECTED';
  env.backendSheets.Queue._rows.push(rejRow);
  const rejAck = env.sandbox.apiAcknowledgeTaltAssignment({ bookingId: 'BK-REJ-01', ackRole: 'supervise' });
  assert.strictEqual(rejAck.ok, false, 'Ack must reject REJECTED bookings');

  // 2. buildSpaceStatusCardOpts_ omits "I will supervise" button for non-staff Teacher
  const cfg = env.sandbox.getConfigMap_(true);
  const card = env.sandbox.buildSpaceStatusCardOpts_('APPROVED', {
    bookingId: 'BK-20270201-AAA111',
    projectName: 'G10-01: Team Alpha',
    dateStr: '2027-02-01',
    period: 'P6',
    labRoom: 'Bio Lab 1',
    supervisor: 'Mr. TeacherA',
    prepAssignee: 'Ms.Mai'
  }, cfg);
  assert.strictEqual(card.buttons.length, 1, 'Non-staff Teacher supervisor must suppress Supervise ack button');
  assert(card.buttons[0].url.includes('ackRole=prep'), 'Only Prep ack button should remain');

  // 3. apiUpdateEquipmentCondition returns conflictingBookings[]
  const eqRes = env.sandbox.apiUpdateEquipmentCondition({
    itemName: 'Hotplate',
    conditionStatus: 'Under Maintenance',
    unavailableQty: 5,
    maintenanceStartDate: '2027-02-01',
    maintenanceEndDate: '2027-02-03',
    maintenanceNotes: 'Heating coil repair'
  });
  assert.strictEqual(eqRes.ok, true, eqRes.message);
  assert(Array.isArray(eqRes.data.conflictingBookings) && eqRes.data.conflictingBookings.length === 1, 'Must return conflicting active booking in maintenance window');
  assert.strictEqual(eqRes.data.conflictingBookings[0].bookingId, 'BK-20270201-AAA111');

  // 4. apiStudentCancelBooking blocks prepped booking and past booking for non-staff
  const stu2Env = createV362Env({ activeEmail: 'student2@student.mahidol.ac.th' });
  const preppedCancel = stu2Env.sandbox.apiStudentCancelBooking({ bookingId: 'BK-20270202-BBB222', reason: 'Changed mind' });
  assert.strictEqual(preppedCancel.ok, false, 'Student must not cancel booking with prepped chemical batch');
  assert(preppedCancel.message.includes('prepared'), 'Error should direct student to lab staff');

  const pastQueue = [
    QUEUE_HEADERS,
    ['BK-20250101-PAST', '2024-12-20 08:00:00', '2025-01-01', 'P6', 'G10-01: Team Alpha', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Mr. TeacherA', 'Bio Lab 1', 'Ms.Mai', 'APPROVED', '[]', '[]', '', '', '', 'Proc', '[]', '', '[]', '', '[]', '', '', 'DOC:OK']
  ];
  const stu1PastEnv = createV362Env({ activeEmail: 'student1@student.mahidol.ac.th', queueRows: pastQueue });
  const pastCancel = stu1PastEnv.sandbox.apiStudentCancelBooking({ bookingId: 'BK-20250101-PAST', reason: 'Late' });
  assert.strictEqual(pastCancel.ok, false, 'Student must not cancel past booking');

  // 5. onBackendEdit guards multi-row paste into Approval Status
  const pasteRes = env.sandbox.onBackendEdit({
    range: {
      getSheet: () => env.backendSheets.Queue,
      getRow: () => 2,
      getColumn: () => 12,
      getNumRows: () => 2,
      getNumColumns: () => 1
    }
  });
  assert.strictEqual(pasteRes.blocked, true, 'onBackendEdit must guard multi-row pastes');

  // 6. executeRpc_ preserves NOT_FOUND and CONFLICT codes
  const nf = env.sandbox.executeRpc_(() => { throw new Error('NOT_FOUND: Missing item'); });
  assert.strictEqual(nf.code, 'NOT_FOUND');
  const cf = env.sandbox.executeRpc_(() => { throw new Error('CONFLICT: Version mismatch'); });
  assert.strictEqual(cf.code, 'CONFLICT');
  const cr = env.sandbox.executeRpc_(() => { throw new Error('CONFLICT_RELOAD: Reload needed'); });
  assert.strictEqual(cr.code, 'CONFLICT_RELOAD', 'CONFLICT_RELOAD must remain distinct from CONFLICT');
});

// TC-V362-08 (F15 UTF-8 & Links)
test('TC-V362-08', 'F15 Thai rows chunk < 85,000 UTF-8 bytes, cache.putAll throw degrades gracefully, createSafeDocElement renders No Doc pill when blank', () => {
  const thaiProjectRows = [
    ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL']
  ];
  const thaiName = 'การศึกษาประสิทธิภาพของเอนไซม์และสารสกัดสมุนไพรไทยในการยับยั้งแบคทีเรีย '.repeat(12);
  for (let i = 1; i <= 80; i++) {
    thaiProjectRows.push([`G10-${i}`, thaiName, 'สมชาย, สมหญิง', '1001', 'Mr. TeacherA', 'Approved', 'Biology', `s${i}@student.mahidol.ac.th`, '']);
  }
  const env = createV362Env({ projectRows: thaiProjectRows });
  const chunks = env.sandbox.buildProjectDirectoryChunks_(
    env.sandbox.readProjectsTable_({ includeInactive: true }).rows.map(r => env.sandbox.sanitizeProjectDirectoryRow_(r))
  );
  assert(chunks.length >= 2, 'Large Thai dataset must split into multiple UTF-8-safe chunks');
  chunks.forEach((c, idx) => {
    const byteLen = Buffer.byteLength(c, 'utf8');
    assert(byteLen <= 85000, `Chunk ${idx} exceeded 85,000 UTF-8 bytes (${byteLen})`);
  });

  // cache.putAll throw degrades gracefully without failing apiGetProjectsDirectory
  const failCacheEnv = createV362Env({ projectRows: thaiProjectRows, throwOnCachePut: true });
  const dirRes = failCacheEnv.sandbox.apiGetProjectsDirectory({ forceRefresh: false });
  assert.strictEqual(dirRes.ok, true, 'apiGetProjectsDirectory must degrade gracefully when cache.putAll throws');
  assert.strictEqual(dirRes.data.total, 80);

  // createSafeDocElement renders "No Doc" pill when blank (never <a href="#">)
  const dom = createClientDomHarness();
  const blankEl = dom.clientCtx.createSafeDocElement({ projectId: 'G10-01', docUrl: '' });
  assert.strictEqual(blankEl.textContent, 'No Doc', 'Blank docUrl must render "No Doc" pill');
  assert.strictEqual(blankEl.href, undefined, 'Blank docUrl must not render an anchor tag');

  const validUrl = 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.0&usp=sharing';
  const validEl = dom.clientCtx.createSafeDocElement({ projectId: 'G10-01', docUrl: validUrl });
  assert.strictEqual(validEl.href, validUrl, 'Valid Google Doc URL must assign raw validated URL to link.href');
});

// TC-V362-09 (Client Crash & Hygiene Sweep)
test('TC-V362-09', 'Client crash fixes & HtmlService safety sweep (0 undefined currentUser, .modal-backdrop, taltRadioOrder, it.item, #chemPrepContainer, 0 backticks/raw closing tags/alert/confirm)', () => {
  const adminCalHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_AdminCalendar.html'), 'utf8');
  assert.strictEqual(/\bcurrentUser\b/.test(adminCalHtml), false, 'Script_AdminCalendar.html must not reference undefined currentUser');
  assert.strictEqual(/\bloadAppData\s*\(/.test(adminCalHtml), false, 'Script_AdminCalendar.html must not call nonexistent loadAppData()');
  assert(adminCalHtml.includes('loadInitialData()') && adminCalHtml.includes('kickOutboxAsync()'), 'Script_AdminCalendar.html must call loadInitialData() and kickOutboxAsync()');

  const bookingFormHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_BookingForm.html'), 'utf8');
  assert.strictEqual(/\bcurrentUser\b/.test(bookingFormHtml), false, 'Script_BookingForm.html must not reference undefined currentUser');
  assert(bookingFormHtml.includes('activeProj.projectId'), 'Script_BookingForm.html must resolve projectKey from APP_DATA.projects[idx].projectId');

  const adminTplHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'AdminTemplates.html'), 'utf8');
  assert(adminTplHtml.includes('id="adminTemplateEditModal" class="modal-backdrop hidden"'), 'AdminTemplates.html must use .modal-backdrop');
  assert.strictEqual(adminTplHtml.includes('modal-overlay'), false, 'AdminTemplates.html must not use undefined .modal-overlay');

  const staffHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_StaffWorkflows.html'), 'utf8');
  assert.strictEqual(staffHtml.includes('taltRadioList'), false, 'suggestBestSupervisorForSlot must use taltRadioOrder, not taltRadioList');
  assert.strictEqual(staffHtml.includes('chemPrepListContainer'), false, 'Script_StaffWorkflows.html must use #chemPrepContainer');

  // Verify computeStaffWasteRollup reads canonical it.item & respects local 7-day window
  const dom = createClientDomHarness();
  const rollup = dom.clientCtx.computeStaffWasteRollup([
    {
      bookingId: 'BK-1',
      projectId: 'G10-01',
      date: '2027-02-07',
      labRoom: 'Bio Lab 1',
      status: 'APPROVED',
      wasteDisposal: JSON.stringify([{ item: 'Dilute Acid', treatment: 'Neutralize', disposal: 'Sink' }])
    }
  ], '2027-02-01', 'WEEKLY');
  assert.strictEqual(rollup.length, 1, 'computeStaffWasteRollup must include 7th day (+6 days) and read canonical it.item');
  assert.strictEqual(rollup[0].waste, 'Dilute Acid');

  // Universal HtmlService safety across all client <script> blocks
  const { jsCode } = readCombinedClientScripts(APP_SCRIPT_DIR, true);
  assert.strictEqual(jsCode.includes('`'), false, 'Client <script> blocks must contain ZERO backticks');
  const strippedJs = jsCode.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.strictEqual(/(?<![.\w])(window\.)?(alert|confirm)\s*\(/.test(strippedJs), false, 'Client <script> blocks must contain ZERO native alert()/confirm()');
  assert.strictEqual(/<\/(script|style|textarea|option|div|table|tr|td|span|button|select|label|form|p|ul|li|h[1-6])>/i.test(strippedJs), false, 'Client <script> blocks must contain ZERO unescaped raw HTML closing tags');
});

console.log(`\nPhase A (v3.6.2) Results: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
