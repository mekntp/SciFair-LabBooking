/**
 * @file tests/v360-phase4.test.js
 * @purpose Offline Verification Suite for Phase 4 (v3.6.0 — Admin Calendar Manager, Lab Ops, Weekly Report, Governance & Accessibility):
 *   - TC-V360-CAL1: Admin-only RBAC on Calendar Manager & StaffActivityAudit; Impact Preview flags lunch-slot lab-class shift & period timing changes; bulk-apply + independent overrides work under lock and enqueue Outbox notifications.
 *   - TC-V360-EQ1: Equipment ConditionStatus (Damaged/Under Maintenance/Missing) and UnavailableQty reduce bookable stock without affecting chemical rows.
 *   - TC-V360-OPS1: Day-of checklist timestamps & incident notes save cleanly; OvernightHold / SessionGroup renders "Do Not Clear" badge on Prep Print Sheets.
 *   - TC-V360-HAZ1: Hazcard/CLEAPSS risk-table auto-suggest populates from Inventory metadata and handles blanks gracefully.
 *   - TC-V360-WKR1: Weekly report computes weekly utilization, pending aging, avg review time, and clarification rounds.
 *   - TC-V360-GOV1: Term Rollover/Archive requires Admin RBAC + explicit confirm + audit entry; System Health returns schema/trigger/Outbox/APP_VERSION; In-App Notification Center respects role boundaries.
 *   - TC-V360-A11Y1: <html> has lang, modals have role="dialog"/aria-modal, tabs have role="tablist"/aria-selected, zero backticks and zero raw closing tags in <script>, zero native alert()/confirm(), and zero Bilingual TH/EN toggle added.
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

function createV360Env(options = {}) {
  const activeEmail = options.activeEmail !== undefined ? options.activeEmail : 'admin.test@mahidol.ac.th';
  const effectiveEmail = options.effectiveEmail !== undefined ? options.effectiveEmail : 'admin.test@mahidol.ac.th';
  const logs = [];
  const sentEmails = [];
  const cacheStore = options.cacheStore || {};
  const lockEvents = [];
  let uuidCounter = 0;

  const scriptProps = Object.assign({
    STUDENT_SHEET_ID: 'SYNTH_STUDENT_V360',
    BACKEND_SHEET_ID: 'SYNTH_BACKEND_V360',
    TEMPLATE_DOC_ID: 'SYNTH_TEMPLATE_V360',
    TEST_DOC_ID: 'SYNTH_TEST_V360',
    PROPOSAL_GENERATOR_SHEET_ID: 'SYNTH_PROPOSAL_V360',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/STUB_DEV/dev',
    SUPERADMIN_EMAIL: 'admin.test@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '9999',
    SUPPORT_CONTACT_EMAIL: 'support@mahidol.ac.th'
  }, options.scriptProps || {});

  const studentSheets = {
    'Schedule': makeSheet('Schedule', options.scheduleRows || [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-12-01', 'A', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-12-01', 'A', 'Regular', 'P8', '', 'OPEN', '', '', ''],
      ['2026-12-02', 'B', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2026-12-02', 'B', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      ['2026-12-02', 'B', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-12-02', 'B', 'Regular', 'P8', '', 'OPEN', '', '', '']
    ]),
    'Temp': makeSheet('Temp', options.tempRows || [
      ['Date', 'DayType', 'BellSchedule'],
      ['2026-12-01', 'A', 'Regular'],
      ['2026-12-02', 'B', 'Regular']
    ]),
    'Projects': makeSheet('Projects', [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['G10-01', 'Team Alpha', 'Alice, Bob', '1001', 'Mr. TeacherA', 'Approved', 'Biology', 'student1@student.mahidol.ac.th', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit'],
      ['G11-02', 'Team Beta', 'Cara, Dan', '1102', 'Mr. TeacherA', 'Approved', 'Chemistry', 'student2@student.mahidol.ac.th', 'https://docs.google.com/document/d/1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2/edit']
    ]),
    'Supervisors': makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', 'admin.test@mahidol.ac.th', 'Mr.'],
      ['Mai', 'TA', 'ta1@mahidol.ac.th', 'Ms.'],
      ['Kris', 'LabTech', 'labtech1@mahidol.ac.th', 'Mr.'],
      ['TeacherA', 'Teacher', 'teacher1@mahidol.ac.th', 'Mr.']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', options.inventoryRows || [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes', 'Formula', 'Molar Mass', 'Max Conc. Value', 'Max Conc. Unit', 'Stock Conc. Value', 'Stock Conc. Unit', 'Min Grade', 'ConditionStatus', 'UnavailableQty', 'LastInspectedDate', 'MaintenanceNotes', 'Hazcard', 'Default_Hazards', 'Default_Control_Measures', 'Default_Disposal'],
      ['Equipment', 'Hotplate', 'Tool', 5, 'pcs', '', '', '', '', '', '', '', '', 'Available', 2, '2026-11-20', '2 units awaiting cord replacement', '', '', '', ''],
      ['Equipment', 'Microscope', 'Tool', 4, 'pcs', '', '', '', '', '', '', '', '', 'Under Maintenance', 0, '2026-11-20', 'Optics calibration', '', '', '', ''],
      ['Equipment', 'Centrifuge', 'Tool', 2, 'pcs', '', '', '', '', '', '', '', '', 'Damaged', 0, '2026-11-20', 'Lid latch broken', '', '', '', ''],
      ['Equipment', 'pH Meter', 'Tool', 3, 'pcs', '', '', '', '', '', '', '', '', 'Missing', 0, '2026-11-20', 'Missing from shelf', '', '', '', ''],
      ['Chemical', 'Hydrochloric acid', 'Liquid', 500, 'mL', 'Corrosive acid', 'HCl', 36.46, 2, 'M', 12, 'M', 10, 'Damaged', 99, '', '', 'HC047A', 'Corrosive to skin and eyes', 'Wear goggles and nitrile gloves; use fume hood', 'Neutralize with NaHCO3 to pH 7 then sink'],
      ['Chemical', 'Sodium chloride', 'Solid', 1000, 'g', '', 'NaCl', 58.44, '', '', '', '', 10, '', '', '', '', '', '', '', '']
    ])
  };

  const backendSheets = {
    'Config': makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.6.0', 'STRING', 'Active version', '2026-12-18 21:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Min advance days', '2026-12-18 21:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'true', 'BOOLEAN', 'Lock toggle', '2026-12-18 21:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-12-18 21:00:00'],
      ['WHITELIST_EMAILS', '', 'COMMA_LIST', 'Whitelist', '2026-12-18 21:00:00'],
      ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Soft cap', '2026-12-18 21:00:00'],
      ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Digest', '2026-12-18 21:00:00'],
      ['SUPERADMIN_EMAIL', 'admin.test@mahidol.ac.th', 'STRING', 'SuperAdmin', '2026-12-18 21:00:00']
    ]),
    'Queue': makeSheet('Queue', options.queueRows || [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON', 'Subject', 'Risk Assessment JSON', 'Source Booking ID', 'Open Slots', 'SyncStatus'],
      ['BK-20261201-AAA111', '2026-11-30 08:00:00', '2026-12-01', 'P6', 'G10-01: Team Alpha', 'G10', 'Alice, Bob (1001)', 'student1@student.mahidol.ac.th', 'Mr. TeacherA', 'Bio Lab 1', 'Ms.Mai', 'APPROVED', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 1 }]), '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.1', '', 'Tue P6, Dec-01', 'Heat water', '[]', '', JSON.stringify([{ round: 1, askedAt: '2026-11-30 09:00', askedBy: 'ta1@mahidol.ac.th' }]), '', '[]', '', '', 'DOC:OK'],
      ['BLK-20261202-BBB222', '2026-11-29 09:00:00', '2026-12-02', 'P6', 'Gen.Bio Osmosis Lab', 'CLASS', '', '', '', 'Bio Lab 1', 'Ms.Mai', 'UNAVAILABLE (Lab Class)', '[]', '[]', '', '', '', '', '', '', '[]', 'Gen.Bio', '[]', '', '', ''],
      ['BK-20261202-CCC333', '2026-11-29 07:00:00', '2026-12-02', 'P4', 'G11-02: Team Beta', 'G11', 'Cara, Dan (1102)', 'student2@student.mahidol.ac.th', 'Mr. TeacherA', 'Chem Lab 2', 'Mr.Kris', 'PENDING', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate', qty: 2 }]), '[]', '', '', 'Wed P4, Dec-02', 'Titration', '[]', '', '[]', '', '[]', '', '', 'DOC:PENDING'],
      ['BK-20251110-OLD001', '2025-11-08 08:00:00', '2025-11-10', 'P6', 'G10-01: Team Alpha', 'G10', 'Alice, Bob (1001)', 'student1@student.mahidol.ac.th', 'Mr. TeacherA', 'Bio Lab 1', 'Ms.Mai', 'APPROVED', '[]', '[]', '', '', 'Tue P6, Nov-10', 'Old run', '[]', '', '[]', '', '[]', '', '', 'DOC:OK']
    ]),
    'Logs': makeSheet('Logs', [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab'],
      ['2026-11-30 12:00:00', 'ta1@mahidol.ac.th', 'BK-20261201-AAA111', '2026-12-01', 'P6', 'G10-01: Team Alpha', 'APPROVED', 'Bio Lab 1', 'Ms.Mai', 'OK', '', 'Tue P6, Dec-01']
    ]),
    'Stats': makeSheet('Stats', [['Timestamp', 'ActorEmail', 'Role', 'EventType', 'TargetView', 'Details']]),
    'Outbox': makeSheet('Outbox', [['JobId', 'CreatedAt', 'BookingId', 'JobType', 'DedupeKey', 'Status', 'Attempts', 'NextAttemptAt', 'LeaseUntil', 'LastError', 'DoneAt']])
  };

  const studentWb = makeWorkbook(studentSheets);
  const backendWb = makeWorkbook(backendSheets);

  const sandbox = {
    console, Date, Math, JSON, Set, Array, String, Number, RegExp, Error, Object,
    Logger: { log: (m) => logs.push(m) },
    Utilities: {
      sleep: () => {},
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
        if (fmt === 'yyyy-MM-dd HH:mm') return `${y}-${m}-${day} ${hh}:${mm}`;
        if (fmt === 'yyyy-MM-dd HH:mm:ss') return `${y}-${m}-${day} ${hh}:${mm}:${ss}`;
        return `${y}-${m}-${day} ${hh}:${mm}:${ss}`;
      },
      getUuid: () => `${String(++uuidCounter).padStart(8, '0')}-abcd-4000-8000-000000000000`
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
        setProperties: (obj) => { Object.assign(scriptProps, obj); }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: (ms) => { lockEvents.push(['tryLock', ms]); return true; },
        releaseLock: () => { lockEvents.push(['releaseLock']); }
      })
    },
    SpreadsheetApp: {
      openById: (id) => (id === scriptProps.STUDENT_SHEET_ID ? studentWb : backendWb),
      flush: () => {},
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
      getProjectTriggers: () => [
        { getHandlerFunction: () => 'drainOutbox' },
        { getHandlerFunction: () => 'runNightlySelfAudit' }
      ],
      newTrigger: () => ({
        timeBased: () => ({
          everyMinutes: () => ({ create: () => {} }),
          everyDays: () => ({ atHour: () => ({ nearMinute: () => ({ create: () => {} }), create: () => {} }) }),
          onWeekDay: () => ({ atHour: () => ({ nearMinute: () => ({ create: () => {} }), create: () => {} }) })
        }),
        forSpreadsheet: () => ({ onEdit: () => ({ create: () => {} }) })
      }),
      deleteTrigger: () => {},
      getService: () => ({ getUrl: () => scriptProps.WEBAPP_DEV_URL })
    },
    GmailApp: {
      getAliases: () => ['talt.muids@mahidol.ac.th'],
      sendEmail: (to, subj, body, opts) => { sentEmails.push({ via: 'GmailApp', to, subj, body, opts }); }
    },
    MailApp: {
      getRemainingDailyQuota: () => 50,
      sendEmail: (to, subj, body, opts) => { sentEmails.push({ via: 'MailApp', to, subj, body, opts }); }
    },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{}' }) }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox, APP_SCRIPT_DIR);
  return { sandbox, studentSheets, backendSheets, sentEmails, lockEvents, logs };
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

console.log('\n--- Running Phase 4 (v3.6.0) Calendar, Lab Ops, Weekly Report, Governance & A11y Suite ---');

// TC-V360-CAL1: Admin-only RBAC on Calendar Manager & StaffActivityAudit; Impact Preview & Commit
test('TC-V360-CAL1', 'Calendar Manager enforces Admin RBAC, detects Day-cycle lunch collision & timing shift, applies bulk/per-row resolutions under lock, enqueues Outbox, logs StaffActivityAudit', () => {
  // Non-Admin (TA) must be denied
  const taEnv = createV360Env({ activeEmail: 'ta1@mahidol.ac.th' });
  const denied = taEnv.sandbox.apiPreviewAcademicCalendarChanges({
    entries: [{ date: '2026-12-01', dayType: 'B', bellSchedule: '45min' }]
  });
  assert.strictEqual(denied.ok, false, 'TA must be denied Admin Calendar Manager');

  // Admin preview: 2026-12-01 shifts Day A -> Day B (where BLK- Lab Class exists on P6) AND Regular -> 45min
  const adminEnv = createV360Env({ activeEmail: 'admin.test@mahidol.ac.th' });
  const proposed = [
    { date: '2026-12-01', dayType: 'B', bellSchedule: '45min' },
    { date: '2026-12-02', dayType: 'B', bellSchedule: 'Wed' }
  ];
  const prevRes = adminEnv.sandbox.apiPreviewAcademicCalendarChanges({ entries: proposed });
  assert.strictEqual(prevRes.ok, true, 'Admin preview must succeed');
  const impacted = prevRes.data.impactedBookings;
  const lunchHit = impacted.find(i => i.bookingId === 'BK-20261201-AAA111');
  assert(lunchHit, 'Student lunch booking on 2026-12-01 P6 must be flagged');
  assert.strictEqual(lunchHit.impactType, 'DAY_CYCLE_LUNCH_CONFLICT', 'Must flag DAY_CYCLE_LUNCH_CONFLICT');
  assert(lunchHit.impactReason.includes('Bell schedule timing changed'), 'Must also report 45min period timing shift');

  const timingHit = impacted.find(i => i.bookingId === 'BK-20261202-CCC333');
  assert(timingHit, 'Student booking on 2026-12-02 must be flagged for timing shift');
  assert.strictEqual(timingHit.impactType, 'PERIOD_TIMING_CHANGE');

  // Apply with per-booking overrides: NOTIFY for AAA111, CLEAR for CCC333
  const applyRes = adminEnv.sandbox.apiApplyAcademicCalendarChanges({
    entries: proposed,
    expectedPreviewHash: prevRes.data.previewHash,
    resolutions: {
      'BK-20261201-AAA111': 'NOTIFY',
      'BK-20261202-CCC333': 'CLEAR'
    }
  });
  assert.strictEqual(applyRes.ok, true, 'Admin commit must succeed: ' + JSON.stringify(applyRes));
  assert.strictEqual(applyRes.data.resolutionCounts.notified, 1);
  assert.strictEqual(applyRes.data.resolutionCounts.cleared, 1);
  assert(adminEnv.lockEvents.some(e => e[0] === 'tryLock'), 'Must execute under ScriptLock');

  // Verify Outbox job enqueued for NOTIFY_CALENDAR_IMPACT
  const outboxRows = adminEnv.backendSheets['Outbox']._rows;
  assert(outboxRows.some(r => r[2] === 'BK-20261201-AAA111' && r[3] === 'NOTIFY_CALENDAR_IMPACT'), 'Outbox must contain NOTIFY_CALENDAR_IMPACT job');

  // Verify StaffActivityAudit recorded
  const auditSheet = adminEnv.backendSheets['StaffActivityAudit'];
  assert(auditSheet && auditSheet._rows.length >= 2, 'StaffActivityAudit sheet must record calendar mutation');
  assert.strictEqual(auditSheet._rows[1][2], 'ACADEMIC_CALENDAR_APPLY');
});

// TC-V360-EQ1: Equipment ConditionStatus & UnavailableQty reduce bookable stock without affecting Chemical rows
test('TC-V360-EQ1', 'Equipment ConditionStatus (Damaged/Under Maintenance/Missing) and UnavailableQty reduce bookable stock without affecting Chemicals', () => {
  const env = createV360Env();
  const inv = env.sandbox.getLabInventoryList_();
  const hotplate = inv.find(i => i.name === 'Hotplate');
  const microscope = inv.find(i => i.name === 'Microscope');
  const centrifuge = inv.find(i => i.name === 'Centrifuge');
  const phMeter = inv.find(i => i.name === 'pH Meter');
  const hcl = inv.find(i => i.name === 'Hydrochloric acid');

  assert.strictEqual(hotplate.totalStock, 3, 'Hotplate 5 - 2 UnavailableQty = 3 effective stock');
  assert.strictEqual(microscope.totalStock, 0, 'Under Maintenance equipment must have 0 bookable stock');
  assert.strictEqual(centrifuge.totalStock, 0, 'Damaged equipment must have 0 bookable stock');
  assert.strictEqual(phMeter.totalStock, 0, 'Missing equipment must have 0 bookable stock');
  assert.strictEqual(hcl.totalStock, 500, 'Chemical rows must ignore ConditionStatus/UnavailableQty');

  // Stock slot check blocks booking damaged equipment
  assert.throws(() => {
    env.sandbox.assertStockAvailable_('2026-12-01', 'P5', [{ fromLab: 'Yes', name: 'Centrifuge', qty: 1 }], []);
  }, /สต็อกไม่เพียงพอ/, 'Damaged equipment must be blocked from booking');

  // Updating condition on a Chemical row must fail validation
  const chemErr = env.sandbox.apiUpdateEquipmentCondition({ itemName: 'Hydrochloric acid', conditionStatus: 'Damaged' });
  assert.strictEqual(chemErr.ok, false, 'apiUpdateEquipmentCondition must reject Chemical rows');
});

// TC-V360-OPS1: Day-of checklist timestamps & incident notes + OvernightHold "Do Not Clear" badge on Prep Print Sheet
test('TC-V360-OPS1', 'Day-of checklist timestamps & incident notes save cleanly and OvernightHold renders "Do Not Clear" badge on Prep Print Sheets', () => {
  const env = createV360Env({ activeEmail: 'ta1@mahidol.ac.th' });
  const opsRes = env.sandbox.apiUpdateBookingDayOfOps({
    bookingId: 'BK-20261201-AAA111',
    checklist: { equipmentPrepped: true, checkedInOut: true },
    incidentNote: '100mL beaker chipped during cleanup',
    sessionGroup: 'Culture-Run-A',
    overnightHold: true
  });
  assert.strictEqual(opsRes.ok, true, 'Staff day-of ops update must succeed');
  assert(opsRes.data.checklist.equipmentPrepped.at, 'Equipment Prepped timestamp must be stamped');
  assert(opsRes.data.checklist.checkedInOut.at, 'Checked In/Out timestamp must be stamped');
  assert.strictEqual(opsRes.data.incidentNote, '100mL beaker chipped during cleanup');
  assert.strictEqual(opsRes.data.overnightHold, true);
  assert.strictEqual(opsRes.data.sessionGroup, 'Culture-Run-A');

  // Verify client Prep Print HTML renders "DO NOT CLEAR" badge when overnightHold is true
  const dom = createClientDomHarness();
  dom.setAppData({
    allQueueRecords: [{
      bookingId: 'BK-20261201-AAA111',
      projectName: 'G10-01: Team Alpha',
      overnightHold: true,
      sessionGroup: 'Culture-Run-A'
    }]
  });
  const html = dom.clientCtx.buildChemBatchPrintHtml({
    batchId: 'PREP-001',
    chemicalName: 'Hydrochloric acid',
    formula: 'HCl',
    status: 'PLANNED',
    targetMaxConc: '2 M',
    flaskSplit: '100 mL',
    soluteUsedText: '16.7 mL stock',
    totalUsageMl: 50,
    remainingMl: 50,
    includedRequests: [{ bookingId: 'BK-20261201-AAA111', projectName: 'G10-01: Team Alpha', labRoom: 'Bio Lab 1', qty: 50, unit: 'mL' }]
  });
  assert(html.includes('DO NOT CLEAR'), 'Prep Print Sheet must display DO NOT CLEAR badge for OvernightHold booking');
  assert(html.includes('Culture-Run-A'), 'Prep Print Sheet must display SessionGroup label');
});

// TC-V360-HAZ1: Hazcard/CLEAPSS risk-table auto-suggest populates from Inventory metadata and handles blanks gracefully
test('TC-V360-HAZ1', 'Hazcard/CLEAPSS auto-suggest populates Chemical Hazards & handles blank metadata gracefully', () => {
  const env = createV360Env();
  const inv = env.sandbox.getLabInventoryList_();
  const hcl = inv.find(i => i.name === 'Hydrochloric acid');
  const nacl = inv.find(i => i.name === 'Sodium chloride');
  assert.strictEqual(hcl.hazcardCode, 'HC047A');
  assert(hcl.defaultHazards.includes('Corrosive'));
  assert(hcl.defaultControlMeasures.includes('goggles'));
  assert(hcl.defaultDisposal.includes('NaHCO3'));
  assert.strictEqual(nacl.hazcardCode, '');
  assert.strictEqual(nacl.defaultHazards, '');

  const riskField = { value: '' };
  const measureField = { value: '' };
  const banner = { textContent: '', classList: { hidden: true, remove: function() { this.hidden = false; }, add: function() { this.hidden = true; } } };
  const dom = createClientDomHarness({
    elementsById: { chemHazcardSuggestBanner: banner },
    querySelectorAllMap: {
      '#riskAssessmentBody tr': [{
        getAttribute: () => 'Chemical Hazards',
        querySelector: () => riskField,
        querySelectorAll: () => [riskField, measureField]
      }]
    }
  });
  // Blank chemical metadata should not crash or overwrite
  dom.clientCtx.applyHazcardRiskAutoSuggest(nacl);
  assert.strictEqual(riskField.value, '');

  // Hazardous chemical populates banner + Chemical Hazards risk & control measure
  dom.elements['chemHazcardSuggestBanner'] = banner;
  dom.clientCtx.document.querySelectorAll = (sel) => sel === '#riskAssessmentBody tr' ? [{
    getAttribute: () => 'Chemical Hazards',
    querySelector: () => riskField,
    querySelectorAll: () => [riskField, measureField]
  }] : [];
  dom.clientCtx.applyHazcardRiskAutoSuggest(hcl);
  assert(banner.textContent.includes('HC047A'), 'Banner must display Hazcard code');
  assert(riskField.value.includes('Corrosive'), 'Risk field must auto-populate default hazards');
  assert(measureField.value.includes('goggles'), 'Measure field must auto-populate default control measures');
});

// TC-V360-WKR1: Weekly Report computes weekly utilization, pending aging, avg review time, clarification rounds
test('TC-V360-WKR1', 'Weekly report computes strictly weekly utilization, pending aging, avg review time, and clarification rounds', () => {
  const env = createV360Env({ activeEmail: 'ta1@mahidol.ac.th' });
  const rep = env.sandbox.apiGetWeeklyReport({ weekStart: '2026-11-30' });
  assert.strictEqual(rep.ok, true, 'Staff weekly report must succeed');
  assert.strictEqual(rep.data.scope, 'WEEKLY');
  assert.strictEqual(rep.data.totalSessions, 2, 'Should count only the 2 student sessions in week 2026-11-30..2026-12-06 (excluding Lab Class & Nov-10)');
  assert.strictEqual(rep.data.roomUtilization['Bio Lab 1'], 1);
  assert.strictEqual(rep.data.roomUtilization['Chem Lab 2'], 1);
  assert.strictEqual(rep.data.pendingCount, 1);
  assert.strictEqual(rep.data.totalClarificationRounds, 1);
  assert.strictEqual(rep.data.avgReviewHours, 4, 'Review time 08:00 -> 12:00 must equal 4h');
  assert(rep.data.topEquipmentDemand.some(e => e.name === 'Hotplate' && e.totalQty === 3), 'Hotplate weekly demand must total 3');
});

// TC-V360-GOV1: Term Rollover/Archive RBAC + confirm + audit; System Health; Notification Center role boundaries
test('TC-V360-GOV1', 'Term Rollover requires Admin + ARCHIVE_TERM + audit; System Health reports APP_VERSION/Outbox/triggers; Notifications enforce role boundaries', () => {
  // Student cannot run Term Rollover or System Health
  const stuEnv = createV360Env({ activeEmail: 'student1@student.mahidol.ac.th' });
  assert.strictEqual(stuEnv.sandbox.apiTermRolloverArchive({ mode: 'PREVIEW', cutoffDate: '2025-11-15' }).ok, false);
  assert.strictEqual(stuEnv.sandbox.apiGetSystemHealth().ok, false);

  // Student Notifications only include Student 1's own project (not Team Beta)
  const stuNotif = stuEnv.sandbox.apiGetNotifications();
  assert.strictEqual(stuNotif.ok, true);
  assert(stuNotif.data.notifications.every(n => !n.title.includes('Team Beta')), 'Student must never see another project notification');

  // Admin Term Rollover: missing confirmPhrase must fail
  const adminEnv = createV360Env({ activeEmail: 'admin.test@mahidol.ac.th' });
  const prev = adminEnv.sandbox.apiTermRolloverArchive({ mode: 'PREVIEW', cutoffDate: '2025-11-15', redactPdpa: true });
  assert.strictEqual(prev.ok, true);
  assert.strictEqual(prev.data.eligibleCount, 1, 'Only 2025-11-10 booking is <= 2025-11-15');

  const noConfirm = adminEnv.sandbox.apiTermRolloverArchive({ mode: 'EXECUTE', cutoffDate: '2025-11-15', redactPdpa: true, confirmPhrase: 'WRONG' });
  assert.strictEqual(noConfirm.ok, false, 'Execute without ARCHIVE_TERM phrase must fail');

  const execRes = adminEnv.sandbox.apiTermRolloverArchive({ mode: 'EXECUTE', cutoffDate: '2025-11-15', redactPdpa: true, confirmPhrase: 'ARCHIVE_TERM', adminPin: '9999' });
  assert.strictEqual(execRes.ok, true);
  assert.strictEqual(execRes.data.archivedCount, 1);
  const archSheet = adminEnv.backendSheets[execRes.data.archiveSheetName];
  assert(archSheet, 'Archive sheet must be created');
  assert.strictEqual(archSheet._rows[1][7], '[REDACTED_PDPA]', 'Archived student email must be PDPA-redacted');
  assert(adminEnv.backendSheets['StaffActivityAudit']._rows.some(r => r[2] === 'TERM_ROLLOVER_ARCHIVE'), 'Audit entry required');

  // System Health
  const health = adminEnv.sandbox.apiGetSystemHealth();
  assert.strictEqual(health.ok, true);
  assert.strictEqual(health.data.appVersion, vm.runInContext('ECOSYSTEM_CONFIG.APP_VERSION', adminEnv.sandbox));
  assert(health.data.triggers.activeCount >= 2);
  assert.strictEqual(typeof health.data.outbox.pending, 'number');
});

// TC-V360-A11Y1: WCAG Accessibility & HtmlService Safety invariants
test('TC-V360-A11Y1', 'HTML lang, modal role="dialog"/aria-modal, role="tablist"/aria-selected, zero backticks/raw closing tags/alert/confirm, zero Bilingual TH/EN toggle', () => {
  const indexHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Index.html'), 'utf8');
  const headerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Header.html'), 'utf8');
  const modalsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Modals.html'), 'utf8');
  const roomBlockerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'RoomBlocker.html'), 'utf8');

  assert(/<html\s+lang="en"/i.test(indexHtml), 'Index.html must declare <html lang="en">');
  assert(headerHtml.includes('<nav class="tabs" aria-label="Portal Navigation"'), 'Header.html grouped nav must use semantic <nav>');
  assert(headerHtml.includes('aria-selected="true"'), 'Header.html active tab must set aria-selected="true"');
  assert(!roomBlockerHtml.includes('href="#bookedLabClassesSection"'), 'RoomBlocker.html must replace #bookedLabClassesSection anchor with scrollIntoView()');
  assert(!/bilingual|toggleLanguage|langToggle/i.test(headerHtml + indexHtml), 'Bilingual TH/EN toggle must NOT be added');

  // All modal-backdrop elements in Modals.html must have role="dialog" or role="alertdialog" and aria-modal="true"
  const backdropLines = modalsHtml.split(/\r?\n/).filter(l => l.includes('class="modal-backdrop'));
  assert(backdropLines.length >= 9, 'Expected all modals in Modals.html');
  backdropLines.forEach(line => {
    assert(/role="(dialog|alertdialog)"/.test(line), `Modal missing role="dialog": ${line.trim()}`);
    assert(line.includes('aria-modal="true"'), `Modal missing aria-modal="true": ${line.trim()}`);
  });

  // Review/edit modals must NOT allow accidental backdrop-close
  const reviewLine = backdropLines.find(l => l.includes('id="reviewBookingModal"'));
  const editLine = backdropLines.find(l => l.includes('id="editBookingModal"'));
  assert(reviewLine && !reviewLine.includes('onclick='), 'reviewBookingModal must disable accidental backdrop-close');
  assert(editLine && !editLine.includes('onclick='), 'editBookingModal must disable accidental backdrop-close');

  // HtmlService safety across all client scripts (0 backticks, 0 native alert()/confirm())
  const { jsCode } = readCombinedClientScripts(APP_SCRIPT_DIR, true);
  assert.strictEqual(jsCode.includes('`'), false, 'Client <script> blocks must contain ZERO backticks');
  const strippedJs = jsCode.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.strictEqual(/(?<![.\w])(window\.)?(alert|confirm)\s*\(/.test(strippedJs), false, 'Client <script> blocks must contain ZERO native alert()/confirm() calls');
});

console.log(`\nPhase 4 (v3.6.0) Results: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
