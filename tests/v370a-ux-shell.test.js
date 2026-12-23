/**
 * @file tests/v370a-ux-shell.test.js
 * @purpose Offline Verification Suite for Phase B (v3.7.0a — UX Overhaul Pass 1:
 *          Shell, Grouped Navigation, CSS Tokens, Modals, iPad & Acknowledgment Pill Polish):
 *   - TC-V370A-01: CSS Tokens, 12 Missing Primitives, Contrast, Reduced Motion, ProjectsDirectory <style> removal & 3 aria-labelledby fixes
 *   - TC-V370A-02: Grouped Staff/Admin Navigation (all 13 nav*Btn IDs + 4 badge spans, Student 4 flat tabs, Observer 5 read-only views, Staff/Admin dropdowns)
 *   - TC-V370A-03: Tall Staff Modals (sticky header/footer, explicit Prep assignment, single-step Edit-and-Notify, equipCond auto-disable, focus-restore + Escape overlays), iPad (#blockWeekGrid scroll), BookingLogs heading/labels & HtmlService safety
 *   - TC-V370A-04: Acknowledgment Pills display 👌 right after acknowledged TALT staff name (Prep & Supervise) while keeping pending pills distinct without 👌; APP_VERSION synced across 00_Config.js & Footer.html
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const {
  APP_SCRIPT_DIR,
  createClientDomHarness
} = require('./helpers/gas-sandbox');

const tests = [];
function test(id, desc, fn) {
  tests.push({ id, desc, fn });
}

test('TC-V370A-01', 'CSS :root tokens, 12 utility primitives, contrast/reduced-motion/iPad touch media, zero <style> in ProjectsDirectory.html, and matching aria-labelledby IDs in Modals.html', () => {
  const stylesHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Styles.html'), 'utf8');
  const prjDirHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'ProjectsDirectory.html'), 'utf8');
  const modalsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Modals.html'), 'utf8');
  const calScript = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_CalendarViews.html'), 'utf8');

  // 1. :root custom properties
  [
    '--color-primary:',
    '--color-emerald:',
    '--color-surface:',
    '--color-border:',
    '--z-popover: 900',
    '--z-modal: 1000',
    '--z-loading: 2000',
    '--z-alert: 2500',
    '--z-tutorial: 3000',
    '--z-toast: 3200'
  ].forEach(token => {
    assert(stylesHtml.includes(token), `Styles.html must define :root token ${token}`);
  });

  // 2. All 12 missing utility classes + global .sr-only
  [
    '.badge-chip',
    '.status-pill-btn',
    '.booking-id-pill',
    '.meta-label',
    '.meta-val',
    '.data-table',
    '.modal-close',
    '.sr-only',
    '.st-EXPIRED',
    '.st-UNAVAILABLE',
    '.ack-pill',
    '.rev-legend-chip'
  ].forEach(cls => {
    assert(stylesHtml.includes(cls), `Styles.html must define ${cls}`);
  });

  // 3. Contrast tokens, reduced motion & iPad/touch 44px media query
  assert(stylesHtml.includes('#047857'), 'Styles.html must darken brand emerald token to #047857');
  assert(stylesHtml.includes('#64748b'), 'Styles.html must darken .week-day-holiday to #64748b');
  assert(stylesHtml.includes('#0f766e'), 'Styles.html must darken .stock-hint to #0f766e');
  assert(stylesHtml.includes('@media (prefers-reduced-motion: reduce)'), 'Styles.html must include prefers-reduced-motion rule');
  assert(stylesHtml.includes('@media (max-width: 1024px), (pointer: coarse)'), 'Styles.html must expand 44px touch targets to max-width:1024px / pointer:coarse');

  // 4. ProjectsDirectory.html has zero <style> block (migrated to Styles.html)
  assert.strictEqual(/<style[\s>]/i.test(prjDirHtml), false, 'ProjectsDirectory.html must have zero <style> blocks');
  assert(stylesHtml.includes('.prjdir-table'), 'Styles.html must contain migrated .prjdir-* rules');

  // 5. My Bookings unified onto .status-tag.st-*
  assert(calScript.includes("status-tag \" + (badgeCls)"), 'renderMyBookings must use .status-tag.st-*');
  assert.strictEqual(calScript.includes('badge-approved'), false, 'Legacy badge-approved class should be replaced by st-APPROVED');

  // 6. All aria-labelledby attributes in Modals.html match an existing id="..."
  const labelledMatches = [...modalsHtml.matchAll(/aria-labelledby="([^"]+)"/g)];
  assert(labelledMatches.length >= 8, 'Modals.html should have dialog aria-labelledby attributes');
  labelledMatches.forEach(m => {
    const targetId = m[1];
    assert(modalsHtml.includes(`id="${targetId}"`), `Modals.html aria-labelledby="${targetId}" must match an existing id="${targetId}"`);
  });
  assert(modalsHtml.includes('id="wedP8ModalTitle"'), 'wedP8ModalTitle must be present in Modals.html');
  assert(modalsHtml.includes('id="manageBlkModalTitle"'), 'manageBlkModalTitle must be present in Modals.html');
  assert(modalsHtml.includes('id="stealthModalTitle"'), 'stealthModalTitle must be present in Modals.html');
});

test('TC-V370A-02', 'Grouped Staff/Admin navigation preserves all 13 nav*Btn IDs, 4 badge spans, Student 4 flat tabs & Teacher/HoD 5 read-only views', () => {
  const headerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Header.html'), 'utf8');

  // All 13 original nav*Btn IDs
  const navBtnIds = [
    'navWeekBtn', 'navCalBtn', 'navBookBtn', 'navMyBookingsBtn',
    'navDashboardBtn', 'navApproveBtn', 'navChemPrepBtn', 'navBlockBtn',
    'navLogsBtn', 'navProjectsBtn', 'navStatsBtn', 'navTemplatesBtn', 'navCalendarBtn'
  ];
  navBtnIds.forEach(id => {
    assert(headerHtml.includes(`id="${id}"`), `Header.html must preserve #${id}`);
  });

  // All 4 badge spans
  ['pendingCountBadge', 'chemPrepCountBadge', 'clarifyBadgePill', 'myClarifyBadgePill'].forEach(id => {
    assert(headerHtml.includes(`id="${id}"`), `Header.html must preserve badge span #${id}`);
  });

  // Accessible dropdown triggers
  ['navGroupCalendarBtn', 'navGroupLogsBtn', 'navGroupDirectoryBtn', 'navGroupAdminBtn'].forEach(id => {
    assert(headerHtml.includes(`id="${id}"`), `Header.html must include dropdown trigger #${id}`);
  });
  assert(headerHtml.includes('aria-haspopup="true"'), 'Dropdown triggers must declare aria-haspopup="true"');
  assert(headerHtml.includes('aria-expanded="false"'), 'Dropdown triggers must declare aria-expanded');

  // Dynamic RBAC check in Client VM
  const setupNavHarness = (appData) => {
    const h = createClientDomHarness();
    const allIds = navBtnIds.concat([
      'navGroupCalendar', 'navGroupCalendarBtn', 'navGroupCalendarMenu',
      'navGroupLogs', 'navGroupLogsBtn', 'navGroupLogsMenu',
      'navGroupDirectory', 'navGroupDirectoryBtn', 'navGroupDirectoryMenu',
      'navGroupAdmin', 'navGroupAdminBtn', 'navGroupAdminMenu',
      'userBadge', 'studentSimBanner', 'noProjectAlert', 'headerSubtext', 'bookingDateLabel'
    ]);
    allIds.forEach(id => h.makeEl(id));
    vm.runInContext(`APP_DATA = ${JSON.stringify(appData)}; window.APP_DATA = APP_DATA; SIMULATE_STUDENT = false;`, h.clientCtx);
    h.clientCtx.applyRoleUIState();
    return h;
  };

  // Student: 4 flat tabs, staff/admin groups hidden
  const studentH = setupNavHarness({ userEmail: 'stu@student.mahidol.ac.th', userRoleLabel: 'Student', isStaff: false, isTalt: false, isObserver: false, projects: [{ projectId: 'G10-01', name: 'Test' }] });
  ['navWeekBtn', 'navCalBtn', 'navBookBtn', 'navMyBookingsBtn'].forEach(id => {
    assert.strictEqual(studentH.elements[id].classList.contains('hidden'), false, `Student must see #${id}`);
  });
  ['navDashboardBtn', 'navApproveBtn', 'navChemPrepBtn', 'navBlockBtn', 'navLogsBtn', 'navProjectsBtn', 'navStatsBtn', 'navTemplatesBtn', 'navCalendarBtn'].forEach(id => {
    assert.strictEqual(studentH.elements[id].classList.contains('hidden'), true, `Student must NOT see #${id}`);
  });
  assert.strictEqual(studentH.elements['navGroupCalendar'].classList.contains('nav-group-flat'), true, 'Student Calendar group stays flat');
  assert.strictEqual(studentH.elements['navGroupCalendarBtn'].classList.contains('hidden'), true, 'Student does not see Calendar dropdown trigger');

  // Teacher/HoD Observer: strictly 5 read-only views
  const obsH = setupNavHarness({ userEmail: 'teacher@mahidol.ac.th', userRoleLabel: 'Teacher', isStaff: false, isTalt: false, isObserver: true, projects: [] });
  ['navWeekBtn', 'navCalBtn', 'navApproveBtn', 'navLogsBtn', 'navStatsBtn'].forEach(id => {
    assert.strictEqual(obsH.elements[id].classList.contains('hidden'), false, `Observer must see #${id}`);
  });
  ['navBookBtn', 'navMyBookingsBtn', 'navDashboardBtn', 'navChemPrepBtn', 'navBlockBtn', 'navProjectsBtn', 'navTemplatesBtn', 'navCalendarBtn', 'navGroupAdmin'].forEach(id => {
    assert.strictEqual(obsH.elements[id].classList.contains('hidden'), true, `Observer must NOT see #${id}`);
  });

  // Admin: grouped dropdowns enabled including Admin group
  const adminH = setupNavHarness({ userEmail: 'admin@mahidol.ac.th', userRoleLabel: 'Admin', isStaff: true, isTalt: true, isObserver: false, projects: [] });
  ['navGroupCalendarBtn', 'navGroupLogsBtn', 'navGroupDirectoryBtn', 'navGroupAdminBtn'].forEach(id => {
    assert.strictEqual(adminH.elements[id].classList.contains('hidden'), false, `Admin must see dropdown trigger #${id}`);
  });
  adminH.clientCtx.toggleNavGroupDropdown('navGroupAdmin', {});
  assert.strictEqual(adminH.elements['navGroupAdminMenu'].classList.contains('hidden'), false, 'Admin dropdown menu opens on toggle');
  assert.strictEqual(adminH.elements['navGroupAdminBtn'].getAttribute('aria-expanded'), 'true', 'aria-expanded toggles to true');
  adminH.clientCtx.closeAllNavGroupDropdowns();
  assert.strictEqual(adminH.elements['navGroupAdminMenu'].classList.contains('hidden'), true, 'Admin dropdown closes cleanly');
});

test('TC-V370A-03', 'Sticky modal headers/footers, single-step Edit-and-Notify, equipCond auto-disable, #blockWeekGrid scroll wrapper, BookingLogs heading/labels & HtmlService safety', () => {
  const stylesHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Styles.html'), 'utf8');
  const modalsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Modals.html'), 'utf8');
  const blockerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'RoomBlocker.html'), 'utf8');
  const logsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'BookingLogs.html'), 'utf8');
  const stateHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_State.html'), 'utf8');

  // Sticky header/footer CSS
  assert(stylesHtml.includes('position: sticky;') && stylesHtml.includes('top: -24px;'), 'Styles.html must pin .modal-header sticky at top: -24px');
  assert(stylesHtml.includes('#revFooterDefault') && stylesHtml.includes('#revFooterClarify') && stylesHtml.includes('#editFooterDefault') && stylesHtml.includes('bottom: -24px;'), 'Styles.html must pin modal action footers sticky at bottom: -24px');

  // Explicit Prep assignment + single-step Edit-and-Notify
  assert(modalsHtml.includes('id="revPrepModeBadge"') && modalsHtml.includes('Same as Supervisor'), 'Review modal must display explicit Prep mode badge');
  assert(modalsHtml.includes('id="editSendDiffEmailChk"') && modalsHtml.includes('Send diff email to student &amp; teacher'), 'Edit modal must have single-step diff email checkbox');
  assert.strictEqual(modalsHtml.includes('id="editFooterEmailAsk"'), false, '2-step editFooterEmailAsk must be removed');

  // #blockWeekGrid wrapped in .week-grid-scroll + grid-template-rows: auto
  assert(/class="week-grid-scroll"[\s\S]{0,80}id="blockWeekGrid"/.test(blockerHtml), '#blockWeekGrid must be wrapped inside .week-grid-scroll');
  assert(stylesHtml.includes('#blockWeekGrid') && stylesHtml.includes('grid-template-rows: auto;'), '#blockWeekGrid must override grid-template-rows: auto');

  // BookingLogs heading & explicit label-for bindings
  assert(logsHtml.includes('Status &amp; Edit Audit History'), 'BookingLogs.html heading must be renamed to Status & Edit Audit History');
  assert.strictEqual(logsHtml.includes('Immutable Status'), false, 'BookingLogs.html must not contain legacy Immutable Status heading');
  ['logFilterProject', 'logFilterGrade', 'logFilterPeriod', 'logFilterStatus', 'logSortDate', 'logBookingSearchInput', 'logSearchInput'].forEach(id => {
    assert(logsHtml.includes(`for="${id}"`), `BookingLogs.html must bind <label for="${id}">`);
  });

  // Focus-restore helpers + Escape overlay registrations
  ['function openModalEl', 'function closeModalEl', 'chemPrepEditModal', 'adminTemplateEditModal', 'equipmentConditionModal', 'prjDirCopyModal', 'notificationCenterPopover'].forEach(sym => {
    assert(stateHtml.includes(sym), `Script_State.html must include ${sym}`);
  });

  // Equipment condition auto-disable behavior in Client VM
  const h = createClientDomHarness();
  const stEl = h.makeEl('equipCondStatus', { value: 'Under Maintenance' });
  const qtyEl = h.makeEl('equipCondUnavailQty', { value: '0', disabled: false });
  const hintEl = h.makeEl('equipCondQtyHint');
  h.clientCtx.onEquipmentConditionStatusChange();
  assert.strictEqual(qtyEl.disabled, true, 'Unavailable qty must auto-disable for Under Maintenance');
  assert(hintEl.textContent.includes('Disabled'), 'Helper hint must explain why qty is disabled');
  stEl.value = 'Available';
  h.clientCtx.onEquipmentConditionStatusChange();
  assert.strictEqual(qtyEl.disabled, false, 'Unavailable qty must re-enable for Available');

  // HtmlService safety across ALL App_Script/*.html files
  const htmlFiles = fs.readdirSync(APP_SCRIPT_DIR).filter(f => f.endsWith('.html'));
  htmlFiles.forEach(file => {
    const content = fs.readFileSync(path.join(APP_SCRIPT_DIR, file), 'utf8');
    const scriptMatches = [...content.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
    scriptMatches.forEach((m, idx) => {
      const body = m[1];
      assert.strictEqual(body.includes('`'), false, `${file} <script #${idx}> must have 0 backticks`);
      assert.strictEqual(/<\/[a-z]/i.test(body), false, `${file} <script #${idx}> must have 0 raw closing tags`);
      assert.strictEqual(/\b(?:window\.)?(?:alert|confirm)\s*\(/.test(body), false, `${file} <script #${idx}> must have 0 native alert()/confirm()`);
    });
  });
});

test('TC-V370A-04', 'Acknowledgment pills display 👌 right after acknowledged TALT staff name (Prep & Supervise) while pending pills omit 👌; APP_VERSION stays synced across Config & Footer', () => {
  const configJs = fs.readFileSync(path.join(APP_SCRIPT_DIR, '00_Config.js'), 'utf8');
  const footerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Footer.html'), 'utf8');
  const verMatch = configJs.match(/APP_VERSION:\s*'(v3\.7\.\d+[a-z]?)'/);
  assert(verMatch && verMatch[1], '00_Config.js APP_VERSION must be v3.7.x');
  assert(footerHtml.includes(`'${verMatch[1]}'`), `Footer.html fallback version must match ${verMatch[1]}`);

  // Dynamic verification in Client VM for Slot Detail Modal & Staff Dashboard & Booking Logs
  const h = createClientDomHarness();
  const sampleBooking = {
    rowNum: 34,
    bookingId: 'TAB-DUMMY-1',
    date: '2026-12-23',
    period: 'P6',
    projectId: 'Dummy',
    projectName: 'Test',
    grade: 'G10',
    labRoom: 'Bio Lab 1',
    supervisor: 'Mr.Mek',
    prepAssignee: 'Ms.Fern',
    prepAckBy: 'Ms.Fern',
    prepAckAt: '2026-12-22 09:00',
    superviseAckBy: '',
    superviseAckAt: '',
    status: 'APPROVED',
    equipment: [],
    chemicals: [],
    feedback: ''
  };
  const sampleBothAck = Object.assign({}, sampleBooking, {
    rowNum: 35,
    bookingId: 'TAB-DUMMY-2',
    superviseAckBy: 'Mr.Mek',
    superviseAckAt: '2026-12-22 09:05'
  });

  ['modalTitle', 'modalBodyContent', 'slotDetailModal', 'staffDashKpiStrip', 'staffDashTodayBookings', 'staffDashPendingApprovals', 'staffDashClarifications', 'allBookingsLogBody', 'allBookingsLogPagination'].forEach(id => h.makeEl(id));
  vm.runInContext(`
    APP_DATA = {
      isStaff: true,
      isTalt: true,
      isObserver: false,
      todayStr: '2026-12-23',
      supervisors: [
        { name: 'Mek', displayName: 'Mr.Mek', role: 'LabTech' },
        { name: 'Fern', displayName: 'Ms.Fern', role: 'TA' }
      ],
      allQueueRecords: ${JSON.stringify([sampleBooking, sampleBothAck])},
      activeBookings: ${JSON.stringify([sampleBooking, sampleBothAck])},
      pendingQueue: [],
      chemicalPrepLogs: []
    };
    window.APP_DATA = APP_DATA;
    SIMULATE_STUDENT = false;
  `, h.clientCtx);

  // 1. Slot Detail Modal (Script_CalendarViews.html): Prep acked (👌), Supervise pending (no 👌)
  h.clientCtx.openSlotDetailModal(sampleBooking);
  const slotHtml = h.elements['modalBodyContent'].innerHTML;
  assert(slotHtml.includes('Prep: Ms.Fern 👌'), `Slot modal acknowledged Prep pill must include "Prep: Ms.Fern 👌", got: ${slotHtml}`);
  assert(slotHtml.includes('Supervise: Pending (Mr.Mek)'), 'Slot modal pending Supervise pill must show Pending without 👌');
  assert.strictEqual(slotHtml.includes('Supervise: Mr.Mek 👌'), false, 'Pending Supervise pill must NOT show 👌');

  // 2. Booking Logs (Script_StaffWorkflows.html)
  h.clientCtx.renderAllBookingsLogTable();
  const logsTableHtml = h.elements['allBookingsLogBody'].innerHTML;
  assert(logsTableHtml.includes('Prep: Ms.Fern 👌'), 'Booking Logs acknowledged Prep pill must display "Prep: Ms.Fern 👌"');
  assert(logsTableHtml.includes('Supervise: Mr.Mek 👌'), 'Booking Logs acknowledged Supervise pill must display "Supervise: Mr.Mek 👌"');
  assert(logsTableHtml.includes('Supervise: Pending (Mr.Mek)'), 'Booking Logs pending Supervise pill must stay distinct without 👌');
});

async function run() {
  let passed = 0;
  let failed = 0;
  console.log('\n=== Phase B (v3.7.0a) UX Shell & Acknowledgment Pill Verification ===\n');
  for (const t of tests) {
    try {
      await t.fn();
      console.log(`PASS [${t.id}] ${t.desc}`);
      passed++;
    } catch (err) {
      console.error(`FAIL [${t.id}] ${t.desc}\n  -> ${err.stack || err.message}`);
      failed++;
    }
  }
  console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${tests.length})\n`);
  if (failed > 0) {
    throw new Error(`v370a-ux-shell.test.js: ${failed} test(s) failed`);
  }
}

module.exports = { run };
if (require.main === module) {
  run().catch(err => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
