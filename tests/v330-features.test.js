/**
 * @file tests/v330-features.test.js
 * @purpose Offline Verification Suite for v3.3.0b (Teacher/HoD Read-Only Observer RBAC, Interactive Project Pill, Zero Native alert/confirm, Long-Dwell Toasts, Book Again, Auto-Save Draft, Today & Your Team Highlights, Room Stats, Internal Workbook Health Audit).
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

function createV330Env(options = {}) {
  const activeEmail = options.activeEmail !== undefined ? options.activeEmail : 'admin.test@mahidol.ac.th';
  const cacheStore = {};
  const scriptProps = {
    STUDENT_SHEET_ID: 'STUB_STUDENT_V330',
    BACKEND_SHEET_ID: 'STUB_BACKEND_V330',
    TEMPLATE_DOC_ID: '15t3zceeERnrByaNzc7v2ezr6_fO89ulsTu-4UdeCfy4',
    TEST_DOC_ID: 'SYNTH_TEST_DOC_ID_00000000000001',
    PROPOSAL_GENERATOR_SHEET_ID: 'STUB_PROP',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/STUB_DEV/dev',
    SUPERADMIN_EMAIL: 'admin.test@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '2026',
    SUPPORT_CONTACT_EMAIL: 'support@mahidol.ac.th'
  };

  const studentSheets = {
    'Schedule': makeSheet('Schedule', options.scheduleRows || [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-11-25', 'A', 'Wed', 'P8 (30min)', '', 'PARTIAL / PENDING', '', '', ''],
      ['2026-11-26', 'B', 'Regular', 'P6', 'G10-01: Enzyme Rate [APPROVED]', 'BOOKED', 'Ms.Mai', 'Chem Lab 2', ''],
      ['2026-11-27', 'C', 'Regular', 'P4', 'G11-02: Electrolysis [NEEDS CLARIFICATION]', 'PARTIAL / PENDING', 'Mr.Mek', 'Bio Lab 1', '']
    ]),
    'Projects': makeSheet('Projects', options.projectRows || [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['G10-01', 'Enzyme Rate', 'Alice, Bob', '1001', 'Ms.Fay', 'Approved', 'Biology', 'student1@student.mahidol.ac.th', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit'],
      ['G11-02', 'Electrolysis', 'Cara', '1101', 'Mr.Turner', 'Approved', 'Chemistry', 'student2@student.mahidol.ac.th', 'https://docs.google.com/document/d/1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2/edit']
    ]),
    'Supervisors': makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', 'admin.test@mahidol.ac.th', 'Mr.'],
      ['Mai', 'TA', 'mai@mahidol.ac.th', 'Ms.'],
      ['Fay', 'Teacher', 'teacher@mahidol.ac.th', 'Ms.'],
      ['Turner', 'HoD', 'hod@mahidol.ac.th', 'Mr.']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', options.inventoryRows || [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes'],
      ['Equipment', 'Hotplate stirrer', 'Tool', 8, 'pcs', ''],
      ['Chemical', 'Ethanol', 'Liquid', 500, 'mL', '']
    ])
  };

  const backendSheets = {
    'Config': makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.3.0b', 'STRING', 'Active version', '2026-11-25 10:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Lead', '2026-11-25 10:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', 'Lock', '2026-11-25 10:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-11-25 10:00:00'],
      ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Soft cap', '2026-11-25 10:00:00'],
      ['SUPERADMIN_EMAIL', 'admin.test@mahidol.ac.th', 'STRING', 'Admin', '2026-11-25 10:00:00']
    ]),
    'Queue': makeSheet('Queue', options.queueRows || [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON'],
      ['t.pending1', '2026-11-25 08:00', '2026-11-25', 'P8 (30min)', 'G10-01: Enzyme Rate', 'G10', 'Alice, Bob (1001)', 'student1@student.mahidol.ac.th', 'Ms.Fay', '', '', 'PENDING', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }]), '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.pending1', '', 'Wed P8 (30min), Nov-25', 'Heat water', 'Sink', 'Handle carefully', '[]'],
      ['t.approved1', '2026-11-25 08:15', '2026-11-26', 'P6', 'G10-01: Enzyme Rate', 'G10', 'Alice, Bob (1001)', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Chem Lab 2', 'Ms.Mai', 'APPROVED', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 2 }]), JSON.stringify([{ fromLab: 'Yes', name: 'Ethanol', state: 'Liquid', concentration: '70%', qty: 25, unit: 'mL' }]), 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.approved1', 'Approved!', 'Thu P6, Nov-26', 'Step 1', 'Organic waste', '', '[]'],
      ['t.clar1', '2026-11-25 08:30', '2026-11-27', 'P4', 'G11-02: Electrolysis', 'G11', 'Cara (1101)', 'student2@student.mahidol.ac.th', 'Mr.Turner', 'Bio Lab 1', 'Mr.Mek', 'NEEDS CLARIFICATION', '[]', '[]', 'https://docs.google.com/document/d/1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2/edit?tab=t.clar1', 'Check voltage', 'Fri P4, Nov-27', 'Electrodes', 'Neutralize', '', '[]']
    ]),
    'Logs': makeSheet('Logs', [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab'],
      ['2026-11-25 09:00', 'mai@mahidol.ac.th', 't.approved1', '2026-11-26', 'P6', 'G10-01: Enzyme Rate', 'APPROVED', 'Chem Lab 2', 'Ms.Mai', 'Approved!', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.approved1', 'Thu P6, Nov-26']
    ]),
    'Stats': makeSheet('Stats', [['Timestamp', 'ActorEmail', 'Role', 'EventType', 'TargetView', 'Details']]),
    'TutorialStatus': makeSheet('TutorialStatus', [['ActorEmail', 'Role', 'StudentCompleted', 'TeacherCompleted', 'StaffCompleted', 'LastAction', 'UpdatedAt', 'AppVersion']]),
    'Outbox': makeSheet('Outbox', [['Outbox ID', 'Created At', 'Channel', 'Recipient', 'Subject', 'Payload JSON', 'Status', 'Attempts', 'Last Error', 'Sent At']])
  };

  const sandbox = {
    console, Date, Math, JSON, Set, Array, String, Number, RegExp, Error,
    Logger: { log: () => {} },
    Utilities: {
      sleep: () => {},
      formatDate: (d, _tz, fmt) => {
        if (fmt === 'yyyy-MM-dd') return '2026-11-25';
        if (fmt === 'yyyy-MM-dd HH:mm') return '2026-11-25 09:00';
        if (fmt === 'MMM-dd') return 'Nov-25';
        if (fmt === 'EEE') return 'Wed';
        return '2026-11-25 09:00:00';
      },
      getUuid: () => 'v330uuid-0000-4000-8000-000000000001'
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => 'admin.test@mahidol.ac.th' })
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
        setProperty: (k, v) => { scriptProps[k] = v; },
        setProperties: (o) => Object.assign(scriptProps, o),
        deleteProperty: (k) => { delete scriptProps[k]; }
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    SpreadsheetApp: {
      openById: (id) => {
        if (id === 'STUB_STUDENT_V330') return makeWorkbook(studentSheets);
        if (id === 'STUB_BACKEND_V330') return makeWorkbook(backendSheets);
        throw new Error('Unexpected Spreadsheet ID: ' + id);
      },
      flush: () => {},
      newDataValidation: () => {
        const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) };
        return b;
      },
      getUi: () => ({ createMenu: () => ({ addItem: () => ({ addToUi: () => {} }) }), alert: () => {} })
    },
    DocumentApp: { ElementType: { PARAGRAPH: 'PARAGRAPH', TABLE: 'TABLE' }, openById: () => ({ getTabs: () => [] }) },
    Docs: { Documents: { get: () => ({ tabs: [] }), batchUpdate: () => ({ replies: [{}] }) } },
    Drive: { Permissions: { create: () => {} } },
    DriveApp: { getFileById: () => ({ getOwner: () => null, getEditors: () => [], addEditor: () => {} }) },
    GmailApp: { getAliases: () => ['talt.muids@mahidol.ac.th'], sendEmail: () => {} },
    MailApp: { sendEmail: () => {} },
    HtmlService: { XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' } },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/STUB/exec' }) }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox);
  return { sandbox, studentSheets, backendSheets };
}

async function runV330Tests() {
  const results = [];
  const asyncQueue = [];
  function test(id, name, fn) {
    try {
      const ret = fn();
      if (ret && typeof ret.then === 'function') {
        asyncQueue.push(
          ret.then(
            () => { results.push({ id, name, passed: true }); console.log(`PASS: ${id} ${name}`); },
            (err) => { results.push({ id, name, passed: false, error: err.stack || err.message || String(err) }); console.error(`FAIL: ${id} ${name} -> ${err.message}`); }
          )
        );
      } else {
        results.push({ id, name, passed: true });
        console.log(`PASS: ${id} ${name}`);
      }
    } catch (err) {
      results.push({ id, name, passed: false, error: err.stack || err.message || String(err) });
      console.error(`FAIL: ${id} ${name} -> ${err.message}`);
    }
  }

  test('TC-V330B-01', 'Teacher & HoD Observer RBAC grants read-only queue/logs/stats visibility while blocking all mutations server-side', () => {
    for (const actor of ['teacher@mahidol.ac.th', 'hod@mahidol.ac.th']) {
      const env = createV330Env({ activeEmail: actor });
      const roleInfo = env.sandbox.resolveUserRoleAndSupervisors_(actor);
      assert.strictEqual(roleInfo.isStaff, false, `${actor} isStaff must remain false`);
      assert.strictEqual(roleInfo.isObserver, true, `${actor} isObserver must be true`);

      const init = env.sandbox.apiGetInitialAppData();
      assert.strictEqual(init.ok, true, init.message);
      assert.strictEqual(init.data.isObserver, true);
      assert.strictEqual(init.data.canBook, false);
      assert.strictEqual(init.data.canReview, false);
      assert.strictEqual(init.data.pendingQueue.length, 1);
      assert.strictEqual(init.data.allQueueRecords.length, 3);
      assert.strictEqual(init.data.auditLogs.length, 1);
      assert.strictEqual(init.data.myBookings.length, 0);
      assert.strictEqual(init.data.bookableDates.length, 0);

      // Fail-closed on all write RPCs (booking, clarify, cancel, edit, decision, block, audit, flush)
      const calls = [
        env.sandbox.apiSubmitStudentBooking({ projectId: 'G10-01', date: '2026-11-26', period: 'P6' }),
        env.sandbox.apiSubmitStudentClarification({ rowNum: 4, clarificationNote: 'hi' }),
        env.sandbox.apiStudentCancelBooking({ rowNum: 4 }),
        env.sandbox.apiStudentUpdateBooking({ rowNum: 4, procedure: 'a', wasteDisposal: 'b' }),
        env.sandbox.apiProcessTaltDecision({ rowNum: 2, status: 'APPROVED', labRoom: 'Bio Lab 1', supervisor: 'Mai' }),
        env.sandbox.apiBlockLabClassSlots({ classTitle: 'X', labRoom: 'Bio Lab 1', slots: [{ date: '2026-11-26', period: 'P4' }] }),
        env.sandbox.apiUpdateBookingFromLog({ rowNum: 2, status: 'PENDING' }),
        env.sandbox.apiAdminFlushCache(),
        env.sandbox.apiRunInternalSheetAudit()
      ];
      calls.forEach((res, idx) => {
        assert.strictEqual(res.ok, false, `Write call #${idx} must fail for ${actor}`);
        assert(String(res.message).includes('AUTH_DENIED'), `Write call #${idx} expected AUTH_DENIED, got: ${res.message}`);
      });
    }
  });

  test('TC-V330B-02', 'Observer UI exposes strictly Weekly/Daily/Approval Queue/Booking Logs/Stats (read-only) & Teacher tutorial track', () => {
    const env = createV330Env({ activeEmail: 'teacher@mahidol.ac.th' });
    const appData = env.sandbox.apiGetInitialAppData().data;
    const h = createClientDomHarness();
    h.clientCtx.initForm(appData);

    assert.strictEqual(h.elements['navWeekBtn'].classList.contains('hidden'), true === false); // never hidden unless explicit toggle
    assert.strictEqual(h.elements['navBookBtn'].classList.contains('hidden'), true, 'Lab Booking Form hidden for Teacher');
    assert.strictEqual(h.elements['navMyBookingsBtn'].classList.contains('hidden'), true, 'My Bookings hidden for Teacher');
    assert.strictEqual(h.elements['navBlockBtn'].classList.contains('hidden'), true, 'Block Out hidden for Teacher');
    assert.strictEqual(h.elements['navApproveBtn'].classList.contains('hidden'), false, 'Approval Queue visible for Teacher');
    assert.strictEqual(h.elements['navLogsBtn'].classList.contains('hidden'), false, 'Booking Logs visible for Teacher');
    assert.strictEqual(h.elements['navStatsBtn'].classList.contains('hidden'), false, 'Stats visible for Teacher');
    assert.strictEqual(h.elements['activeProjectBanner'].classList.contains('hidden'), true, 'Project Pill hidden for Teacher');
    assert.strictEqual(h.elements['noProjectAlert'].classList.contains('hidden'), true, 'No-project warning hidden for Teacher');

    const queueHtml = h.elements['approvalQueueBody'].innerHTML ||
      h.elements['approvalQueueBody'].children.map(c => c.innerHTML).join('\n');
    assert(queueHtml.includes('View Details') && !queueHtml.includes('Review the booking form'),
      'Observer Approval Queue must render read-only View Details');

    const logsHtml = h.elements['allBookingsLogBody'].innerHTML;
    assert(logsHtml.includes('View Details') && !logsHtml.includes('openReviewBookingModal'),
      'Observer Booking Logs must render View Details without Edit actions');

    h.clientCtx.startGuidedTutorial({ manual: true });
    assert.strictEqual(h.clientCtx.TUTORIAL_STATE.track, 'teacher');
    assert(h.clientCtx.TUTORIAL_STATE.steps.some(s => s.tabId === 'statsTab'), 'Teacher tutorial covers Stats tab too');
    h.clientCtx.closeGuidedTutorial(false);
  });

  test('TC-V330B-03', 'Project Pill hidden in Admin view, visible in Viewing as Student Simulator with interactive dropdown group switcher', () => {
    const env = createV330Env({ activeEmail: 'admin.test@mahidol.ac.th' });
    const appData = env.sandbox.apiGetInitialAppData().data;
    const h = createClientDomHarness();
    h.clientCtx.initForm(appData);

    assert.strictEqual(h.elements['activeProjectBanner'].classList.contains('hidden'), true,
      'Project pill must be hidden when Staff is in Admin Mode');
    assert.strictEqual(h.elements['activeProjectPillWrap'].classList.contains('hidden'), true);
    assert.strictEqual(h.elements['studentSimBanner'].classList.contains('hidden'), true);

    // Switch to Student Simulator
    h.clientCtx.toggleViewMode();
    assert.strictEqual(h.elements['studentSimBanner'].classList.contains('hidden'), false, 'Simulator banner must appear');
    assert.strictEqual(h.elements['activeProjectBanner'].classList.contains('hidden'), false, 'Project pill must appear in Student Simulator');
    assert(h.elements['activeProjectBanner'].innerText.includes('G10-01:'), 'Project pill shows active group');

    // Click pill to open group selector and switch to G11-02
    h.clientCtx.toggleProjectPillDropdown();
    assert.strictEqual(h.elements['activeProjectDropdown'].classList.contains('hidden'), false);
    assert(h.elements['activeProjectDropdown'].innerHTML.includes('G11-02: Electrolysis'));

    h.clientCtx.selectProjectFromPill(1);
    assert.strictEqual(h.elements['projectSelect'].value, '1');
    assert(h.elements['activeProjectBanner'].innerText.includes('G11-02: Electrolysis'));
    assert.strictEqual(h.elements['activeProjectDropdown'].classList.contains('hidden'), true);
  });

  test('TC-V330B-04', 'Zero native alert/confirm in HTML partials; tiered showToast (>=4500ms info/success, >=8000ms warn/error), showConfirmModal, callServer & withButtonLock', () => {
    const htmlFiles = fs.readdirSync(APP_SCRIPT_DIR).filter(f => f.endsWith('.html'));
    const nativeCalls = [];
    for (const f of htmlFiles) {
      const content = fs.readFileSync(path.join(APP_SCRIPT_DIR, f), 'utf8')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      for (const m of content.matchAll(/\b(alert|confirm)\s*\(/g)) {
        nativeCalls.push(`${f}:${m[0]}`);
      }
    }
    assert.deepStrictEqual(nativeCalls, [], 'Native browser alert/confirm calls found: ' + nativeCalls.join(', '));

    // Verify tiered toast dwell enforces >= 4500ms for info/success and >= 8000ms for warn/error
    const recordedTimers = [];
    const h = createClientDomHarness({
      setTimeout: (fn, ms) => {
        recordedTimers.push(ms);
        return recordedTimers.length;
      }
    });
    const toastEl = h.clientCtx.showToast('Saved cleanly!', 'success', 2000);
    assert(toastEl, 'Toast DOM element created');
    assert(recordedTimers.some(ms => ms >= 4500), 'Success toast duration must enforce >= 4500ms');
    const warnToastEl = h.clientCtx.showToast('Room cap warning!', 'warn', 2000);
    assert(warnToastEl, 'Warn toast DOM element created');
    assert(recordedTimers.some(ms => ms >= 8000), 'Warn/error toast duration must enforce >= 8000ms');

    // Verify in-app confirmation dialog opens & resolves cleanly
    const pConfirm = h.clientCtx.showConfirmModal('Override Room Cap?', 'Confirm override', { isConfirm: true });
    assert.strictEqual(h.elements['appDialogModal'].classList.contains('hidden'), false);
    h.clientCtx.resolveAppDialog(true);
    return pConfirm.then(ans => {
      assert.strictEqual(ans, true);
      assert.strictEqual(h.elements['appDialogModal'].classList.contains('hidden'), true);

      // Verify withButtonLock locks during flight and restores dataset.origHtml cleanly
      const btn = h.makeEl('testLockBtn', { innerHTML: 'Submit Lab Booking', innerText: 'Submit Lab Booking' });
      const lockPromise = h.clientCtx.withButtonLock(btn, 'Working...', () => Promise.resolve('OK'));
      assert.strictEqual(btn.disabled, true);
      assert.strictEqual(btn.innerText, 'Working...');
      return lockPromise.then(v => {
        assert.strictEqual(v, 'OK');
        assert.strictEqual(btn.disabled, false);
        assert.strictEqual(btn.innerHTML, 'Submit Lab Booking');
      });
    });
  });

  test('TC-V330B-05', 'Book Again prefill, Auto-Save Draft persistence, Weekly Today/Your Team highlights, Filter Count Pills & Stats Room Card', () => {
    const env = createV330Env({ activeEmail: 'student1@student.mahidol.ac.th' });
    const appData = env.sandbox.apiGetInitialAppData().data;
    const h = createClientDomHarness();
    h.clientCtx.initForm(appData);

    // 1. Weekly View Today & Your Team highlights
    const weekCols = h.elements['weekGridContainer'].children;
    assert.strictEqual(weekCols.length, 5);
    const weekJoinedHtml = weekCols.map(col =>
      (col.children || []).map(ch => ch.innerHTML + (ch.children || []).map(p => p.innerHTML + (p.children || []).map(x => x.innerHTML).join('')).join('')).join('')
    ).join('\n');
    assert(weekJoinedHtml.includes('Today') && weekJoinedHtml.includes('today-badge'), 'Weekly view must highlight Today');
    assert(weekJoinedHtml.includes('Your Team') && weekJoinedHtml.includes('your-team-badge'), 'Weekly view must badge own project as Your Team');

    // 2. My Bookings Status Count Pills & Book Again button
    assert(h.elements['myBookingsCountPills'].innerHTML.includes('All') && h.elements['myBookingsBody'].innerHTML.includes('Book Again'));
    h.clientCtx.duplicateBookingToForm(3); // t.approved1 rowNum=3
    assert.strictEqual(h.elements['procedureField'].value, 'Step 1');
    assert(h.elements['wasteBody'].children.length >= 1 && h.elements['wasteBody'].children[0].innerHTML.includes('Organic waste'));
    assert.strictEqual(h.elements['dateSelect'].value, '', 'Book Again must clear Date selector');
    assert.strictEqual(h.elements['periodSelect'].value, '', 'Book Again must clear Period selector');
    h.clientCtx.handleStudentSubmit();
    assert(h.elements['appDialogTitle'].innerText.includes('Select Date & Period'), 'Submitting Book Again before choosing Date & Period must show #appDialogModal warning');

    // 3. Auto-save draft saved in localStorage & restored cleanly
    const draftKey = h.clientCtx.getBookingDraftStorageKey();
    assert(draftKey.includes('student1@student.mahidol.ac.th:G10-01'));
    assert(h.storageMap[draftKey] && h.storageMap[draftKey].includes('Step 1'));
    h.elements['procedureField'].value = '';
    h.elements['wasteBody'].innerHTML = '';
    h.elements['wasteBody'].children = [];
    h.clientCtx.restoreFormDraftIfAvailable();
    assert.strictEqual(h.elements['procedureField'].value, 'Step 1');

    // 4. Staff Stats Room Utilization + Top 5 Gear + Booking Logs Count Pills
    const staffEnv = createV330Env({ activeEmail: 'admin.test@mahidol.ac.th' });
    const staffData = staffEnv.sandbox.apiGetInitialAppData().data;
    const hStaff = createClientDomHarness();
    hStaff.clientCtx.initForm(staffData);
    assert(hStaff.elements['roomUtilChartBox'].innerHTML.includes('Chem Lab 2'), 'Stats must render Room Utilization card');
    assert(hStaff.elements['topGearChartBox'].innerHTML.includes('Hotplate stirrer'), 'Stats must render Top 5 Requested Gear card');
    assert(hStaff.elements['logStatusCountPills'].innerHTML.includes('Needs Clarify'), 'Booking Logs must render Status Count Pills');
  });

  test('TC-V330B-06', 'Self-Contained Internal Sheet Audit (Student <-> Backend only) & Non-Staff Stealth Gateway Isolation', () => {
    // Student/Teacher cannot run internal sheet audit
    const stuEnv = createV330Env({ activeEmail: 'student1@student.mahidol.ac.th' });
    assert.strictEqual(stuEnv.sandbox.apiRunInternalSheetAudit().ok, false);

    // Staff runs healthy audit across Student + Backend workbooks (zero external DB calls)
    const staffEnv = createV330Env({ activeEmail: 'admin.test@mahidol.ac.th' });
    const okAudit = staffEnv.sandbox.apiRunInternalSheetAudit();
    assert.strictEqual(okAudit.ok, true, okAudit.message);
    assert.strictEqual(okAudit.data.status, 'HEALTHY');
    assert.strictEqual(okAudit.data.checks.length, 6);

    // Corrupt Inventory negative stock + orphan queue project -> detected cleanly
    const warnEnv = createV330Env({
      activeEmail: 'admin.test@mahidol.ac.th',
      inventoryRows: [
        ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes'],
        ['Equipment', 'Broken Scale', 'Tool', -5, 'pcs', '']
      ]
    });
    const warnAudit = warnEnv.sandbox.apiRunInternalSheetAudit();
    assert.strictEqual(warnAudit.ok, true);
    assert.strictEqual(warnAudit.data.status, 'WARNINGS');
    assert(warnAudit.data.checks.some(c => c.area.includes('Inventory') && c.status === 'WARN'));

    // Client Stealth Gateway footer guard blocks Student from opening PIN prompt
    const hStu = createClientDomHarness({ includeFooter: true });
    hStu.setAppData({ isStaff: false, isTalt: false, userRoleLabel: 'Student', projects: [] });
    hStu.makeEl('stealthAdminModal').classList.add('hidden');
    hStu.clientCtx.openStealthModal();
    assert.strictEqual(hStu.elements['stealthAdminModal'].classList.contains('hidden'), true, 'Student must not open Stealth modal');
  });

  await Promise.all(asyncQueue);
  const failed = results.filter(r => !r.passed);
  console.log(`\nv3.3.0b Features Summary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) {
    throw new Error(`v330-features.test.js: ${failed.length} test(s) failed`);
  }
}

module.exports = { run: runV330Tests };
if (require.main === module) {
  runV330Tests().catch(err => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
