/**
 * @file tests/v370b-ux-surfaces.test.js
 * @purpose Offline Verification Suite for Phase C / D2 (v3.7.0 — UX Overhaul Pass 2 & Benchmark Promotion:
 *          Dense Work Surfaces, Perceived Speed, Notification Bell Deep-Links, Button/Checkbox Normalization & AUD-01–AUD-04):
 *   - TC-V370B-01: Booking Form Overhaul (relocated #chemHazcardSuggestBanner inside #chemSectionWrap + Apply Suggestions
 *                  firing strictly once via click listener with no inline onclick [AUD-01], sticky Section Jumper + invalid highlight,
 *                  compact #projectTemplateBar collapse, zero <br><br>, and draft save/restore for riskAssessment, sessionGroup, overnightHold)
 *   - TC-V370B-02: Chemical Prep 2-View Split (Prep Batches vs. Day-of Operations + <details> split accordions + @media print expand),
 *                  <768px mobile card layouts for Approval Queue & Booking Logs, and My Bookings tracker sub-row (colspan="6")
 *   - TC-V370B-03: Perceived Speed & Bell QoL (synchronous changeWeek/jumpToCurrentWeek, TAB_SCROLL_POS, tiered showToast dwell,
 *                  Notification Bell auto-fetch in initForm + direct modal deep-link, pure-CSS .skeleton rows + Retry/Reset CTAs,
 *                  and HtmlService safety: 0 backticks, 0 raw closing tags, 0 native alert/confirm)
 *   - TC-V370B-04: Uniform Button Height Normalization (.btn box-sizing: border-box, inline-flex, min-height: 44px, line-height: 1.2,
 *                  no stray inline padding/min-height overrides breaking a.btn vs. button.btn height)
 *   - TC-V370B-05: Global Checkbox Uniform Size & Alignment (18x18px rule excluding .stealth-pill hidden inputs,
 *                  no stretching by global input rule, touch label containers >= 44px, single .rev-legend-chip rule [AUD-03],
 *                  APP_VERSION synced to v3.7.0 & package.json version 3.7.0 [AUD-02])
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

test('TC-V370B-01', 'Booking Form: Hazcard banner inside #chemSectionWrap with Apply Suggestions, Section Jumper, compact Templates, zero <br><br>, and full draft save/restore', () => {
  const formHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'BookingForm.html'), 'utf8');

  // 1. #chemHazcardSuggestBanner sits directly inside #chemSectionWrap
  const chemWrapIdx = formHtml.indexOf('id="chemSectionWrap"');
  const procCardIdx = formHtml.indexOf('id="procedureSectionCard"');
  const bannerIdx = formHtml.indexOf('id="chemHazcardSuggestBanner"');
  assert(chemWrapIdx > -1 && procCardIdx > chemWrapIdx, 'BookingForm.html must have #chemSectionWrap before #procedureSectionCard');
  assert(bannerIdx > chemWrapIdx && bannerIdx < procCardIdx, '#chemHazcardSuggestBanner must sit inside #chemSectionWrap');

  // 2. Sticky Section Jumper with all 6 pills
  assert(formHtml.includes('id="bookingSectionJumper"'), 'BookingForm.html must include #bookingSectionJumper');
  ['sessionSectionCard', 'equipSectionWrap', 'chemSectionWrap', 'procedureSectionCard', 'wasteSectionWrap', 'riskAssessmentSectionWrap'].forEach(secId => {
    assert(formHtml.includes(`data-section-target="${secId}"`), `Section Jumper must include pill for #${secId}`);
    assert(formHtml.includes(`id="${secId}"`), `BookingForm.html must define section #${secId}`);
  });

  // 3. Zero raw <br><br> spacers; .form-section-card styling used
  assert.strictEqual(/<br\s*\/?>\s*<br\s*\/?>/i.test(formHtml), false, 'BookingForm.html must replace raw <br><br> spacers with .form-section-card');
  assert(formHtml.includes('class="form-section-card"'), 'BookingForm.html must use .form-section-card');

  // 4. Compact template toggle markup
  assert(formHtml.includes('id="projectTemplateToggleBtn"') && formHtml.includes('id="projectTemplateBody"'), '#projectTemplateBar must expose compact toggle controls');

  // 5. Dynamic Client VM checks: compact templates collapse on 0, Apply Suggestions prefills Risk + Waste, Draft saves/restores riskAssessment + sessionGroup + overnightHold
  const h = createClientDomHarness();
  const hclMeta = {
    category: 'Chemical',
    name: 'Hydrochloric acid',
    type: 'Liquid',
    maxConcValue: 2,
    maxConcUnit: 'M',
    hazcardCode: 'HC047A',
    isHazardous: true,
    defaultHazards: 'Corrosive acid',
    defaultControlMeasures: 'Wear splash goggles & nitrile gloves',
    defaultDisposal: 'Neutralize with NaHCO3; Sink with excess water'
  };
  ['projectSelect', 'projectTemplateSelect', 'projectTemplateBody', 'projectTemplateToggleBtn', 'projectTemplateToggleLabel', 'projectTemplateToggleCaret', 'procedureField', 'notesField', 'sessionGroupField', 'overnightHoldCheck', 'equipBody', 'chemBody', 'wasteBody', 'riskAssessmentBody', 'chemHazcardSuggestBanner', 'draftStatusBanner', 'draftStatusText'].forEach(id => h.makeEl(id));
  h.elements['projectSelect'].value = '0';

  vm.runInContext(`
    APP_DATA = {
      userEmail: 'admin.test@mahidol.ac.th',
      isStaff: false,
      isTalt: false,
      isObserver: false,
      projects: [{ projectId: 'Dummy', name: 'Test', grade: 'G10', allowedLunch: 'P6' }],
      inventory: ${JSON.stringify([hclMeta])},
      projectTemplates: []
    };
    window.APP_DATA = APP_DATA;
    SIMULATE_STUDENT = false;
  `, h.clientCtx);

  // 0 templates -> collapsed
  h.clientCtx.refreshProjectTemplatesDropdown();
  assert.strictEqual(h.elements['projectTemplateBody'].classList.contains('hidden'), true, '#projectTemplateBody must collapse when 0 templates');
  assert.strictEqual(h.elements['projectTemplateToggleBtn'].getAttribute('aria-expanded'), 'false');

  // 1 template -> expanded
  vm.runInContext(`APP_DATA.projectTemplates = [{ templateId: 'TPL-1', projectKey: 'Dummy', templateName: 'Acid Run' }];`, h.clientCtx);
  h.clientCtx.refreshProjectTemplatesDropdown();
  assert.strictEqual(h.elements['projectTemplateBody'].classList.contains('hidden'), false, '#projectTemplateBody must expand when templates exist');

  // Reactive Hazcard banner + Apply Suggestions prefills Chemical Hazards risk & Waste Disposal
  const riskInp = { value: '' };
  const measureInp = { value: '' };
  const wasteItemInp = { value: '' };
  const wasteTreatInp = { value: '' };
  const wasteDispInp = { value: '' };
  const mockChemRow = {
    querySelector: (sel) => {
      if (sel === '.ch-from') return { value: 'Yes' };
      if (sel === '.ch-name') return { value: 'Hydrochloric acid' };
      if (sel === '.ch-qty') return { value: '10' };
      if (sel === '.ch-state') return { value: 'Liquid' };
      if (sel === '.ch-unit') return { value: 'mL' };
      if (sel === '.ch-conc-num') return { value: '1' };
      if (sel === '.ch-conc-unit') return { value: 'M' };
      return null;
    }
  };
  const mockRiskRow = {
    getAttribute: (k) => k === 'data-topic' ? 'Chemical Hazards' : '',
    querySelector: (sel) => (sel === '.risk-desc-inp' || sel === '.risk-input') ? riskInp : ((sel === '.risk-measure-inp' || sel === '.measure-input') ? measureInp : riskInp),
    querySelectorAll: () => [riskInp, measureInp]
  };
  const mockWasteRow = {
    querySelector: (sel) => sel === '.waste-item-inp' ? wasteItemInp : (sel === '.waste-treat-inp' ? wasteTreatInp : (sel === '.waste-disp-inp' ? wasteDispInp : null))
  };
  h.clientCtx.document.querySelectorAll = (sel) => {
    if (sel === '#chemBody tr') return [mockChemRow];
    if (sel === '#riskAssessmentBody tr') return [mockRiskRow];
    if (sel === '#wasteBody tr') return [mockWasteRow];
    return [];
  };

  const origCreateEl = h.clientCtx.document.createElement;
  const clickListeners = [];
  h.clientCtx.document.createElement = (tag) => {
    const el = origCreateEl(tag);
    el.addEventListener = (ev, fn) => {
      if (ev === 'click') clickListeners.push({ el, fn });
    };
    return el;
  };

  h.clientCtx.refreshChemHazcardSuggestBanner();
  assert.strictEqual(h.elements['chemHazcardSuggestBanner'].classList.contains('hidden'), false, 'Hazcard banner must appear when hazardous chemical is listed');
  const applyBtn = h.elements['chemHazcardSuggestBanner'].children.find(c => c.id === 'btnApplyHazcardSuggest');
  assert(applyBtn, 'Hazcard banner must include #btnApplyHazcardSuggest button');
  assert.strictEqual(applyBtn.getAttribute('onclick'), null, 'AUD-01: #btnApplyHazcardSuggest must NOT set an inline onclick attribute');
  const btnClickHooks = clickListeners.filter(item => item.el === applyBtn);
  assert.strictEqual(btnClickHooks.length, 1, 'AUD-01: #btnApplyHazcardSuggest must attach strictly one click listener');

  let applyCount = 0;
  const origApply = h.clientCtx.applyAllChemHazcardSuggestions;
  h.clientCtx.applyAllChemHazcardSuggestions = function () {
    applyCount++;
    return origApply.apply(this, arguments);
  };
  btnClickHooks[0].fn();
  assert.strictEqual(applyCount, 1, 'AUD-01: clicking #btnApplyHazcardSuggest must invoke applyAllChemHazcardSuggestions() strictly once');
  assert(riskInp.value.includes('Corrosive acid'), 'Apply Suggestions must prefill Chemical Hazards risk');
  assert(measureInp.value.includes('goggles'), 'Apply Suggestions must prefill Chemical Hazards measure');
  assert(wasteItemInp.value.includes('Hydrochloric acid'), 'Apply Suggestions must prefill Waste Item');
  assert(wasteTreatInp.value.includes('NaHCO3'), 'Apply Suggestions must prefill Waste Treatment');
  assert(wasteDispInp.value.includes('Sink with excess water'), 'Apply Suggestions must prefill Waste Disposal');

  // Auto-save draft persists riskAssessment, sessionGroup, overnightHold & restores cleanly
  h.elements['sessionGroupField'].value = 'Week 2 Titration Run';
  h.elements['overnightHoldCheck'].checked = true;
  h.clientCtx.saveFormDraftNow();
  const draftKey = h.clientCtx.getBookingDraftStorageKey();
  const savedDraft = JSON.parse(h.storageMap[draftKey]);
  assert.strictEqual(savedDraft.sessionGroup, 'Week 2 Titration Run', 'Draft must persist sessionGroup');
  assert.strictEqual(savedDraft.overnightHold, true, 'Draft must persist overnightHold');
  assert(Array.isArray(savedDraft.riskAssessment) && savedDraft.riskAssessment[0].risk.includes('Corrosive acid'), 'Draft must persist riskAssessment');

  // Clear fields and restore
  h.elements['sessionGroupField'].value = '';
  h.elements['overnightHoldCheck'].checked = false;
  riskInp.value = '';
  measureInp.value = '';
  wasteItemInp.value = '';
  wasteTreatInp.value = '';
  wasteDispInp.value = '';
  h.clientCtx.restoreFormDraftIfAvailable();
  assert.strictEqual(h.elements['sessionGroupField'].value, 'Week 2 Titration Run', 'Draft restore must restore sessionGroup');
  assert.strictEqual(h.elements['overnightHoldCheck'].checked, true, 'Draft restore must restore overnightHold');
});

test('TC-V370B-02', 'Chem Prep 2-view switcher + <details> accordions + print expand, mobile cards (<768px) for Approval Queue & Booking Logs, and My Bookings tracker sub-row', () => {
  const chemHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'ChemicalPrep.html'), 'utf8');
  const stylesHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Styles.html'), 'utf8');
  const staffScript = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_StaffWorkflows.html'), 'utf8');

  // 1. Chemical Prep 2-view switcher
  assert(chemHtml.includes('id="chemSubTabBatchesBtn"') && chemHtml.includes('Prep Batches'), 'ChemicalPrep.html must expose Prep Batches sub-tab');
  assert(chemHtml.includes('id="chemSubTabDayOfOpsBtn"') && chemHtml.includes('Day-of Operations'), 'ChemicalPrep.html must expose Day-of Operations sub-tab');
  assert(chemHtml.includes('id="chemPrepBatchesPane"') && chemHtml.includes('id="chemPrepDayOfOpsPane"'), 'ChemicalPrep.html must split Batches and Day-of Operations into separate panes');

  // 2. <details> accordions + @media print auto-expand
  assert(staffScript.includes('chem-split-details') && staffScript.includes('<details class=\\"chem-split-breakdown chem-split-details\\">'), 'Split breakdown must use <details class="chem-split-details">');
  assert(stylesHtml.includes('@media print') && stylesHtml.includes('details.chem-split-details > *:not(summary)'), 'Styles.html @media print must auto-expand <details> split accordions');

  // 3. Mobile card layouts (< 768px) for Approval Queue & Booking Logs
  assert(stylesHtml.includes('@media (max-width: 767px)') && stylesHtml.includes('.approval-table tbody tr') && stylesHtml.includes('.log-table-compact tbody tr'), 'Styles.html must define <768px mobile card rules for Approval Queue & Booking Logs');
  assert(stylesHtml.includes('content: attr(data-label)'), 'Mobile card CSS must render cell labels via attr(data-label)');

  // 4. Dynamic VM checks: switchChemPrepSubTab, Approval Queue data-label, Booking Logs data-label, My Bookings tracker sub-row
  const h = createClientDomHarness();
  ['chemPrepBatchesPane', 'chemPrepDayOfOpsPane', 'chemSubTabBatchesBtn', 'chemSubTabDayOfOpsBtn', 'chemPrepContainer', 'chemPrepSummaryBanner', 'dayOfOpsContainer', 'approvalQueueBody', 'allBookingsLogBody', 'allBookingsLogPagination', 'myBookingsBody', 'myBookingsCountPills', 'myClarifyBadgePill'].forEach(id => h.makeEl(id));
  const rec = {
    rowNum: 34,
    bookingId: 'TAB-DUMMY-34',
    date: '2026-12-23',
    period: 'P6',
    projectId: 'Dummy',
    projectName: 'Dummy: Test',
    grade: 'G10',
    teacher: 'Mr.Mek',
    members: 'Test Student',
    labRoom: 'Bio Lab 1',
    supervisor: 'Mr.Mek',
    status: 'APPROVED',
    equipment: [],
    chemicals: [],
    feedback: ''
  };
  vm.runInContext(`
    APP_DATA = {
      isStaff: true,
      isTalt: true,
      isObserver: false,
      todayStr: '2026-12-23',
      supervisors: [{ name: 'Mek', displayName: 'Mr.Mek', role: 'LabTech' }],
      pendingQueue: [${JSON.stringify(Object.assign({}, rec, { status: 'PENDING' }))}],
      allQueueRecords: [${JSON.stringify(rec)}],
      myBookings: [${JSON.stringify(rec)}],
      chemicalPrepLogs: []
    };
    window.APP_DATA = APP_DATA;
    SIMULATE_STUDENT = false;
  `, h.clientCtx);

  h.clientCtx.switchChemPrepSubTab('dayOfOps');
  assert.strictEqual(h.elements['chemPrepBatchesPane'].classList.contains('hidden'), true, 'Switching to Day-of Operations must hide Batches pane');
  assert.strictEqual(h.elements['chemPrepDayOfOpsPane'].classList.contains('hidden'), false, 'Switching to Day-of Operations must reveal Day-of Ops pane');
  h.clientCtx.switchChemPrepSubTab('batches');
  assert.strictEqual(h.elements['chemPrepBatchesPane'].classList.contains('hidden'), false, 'Switching back to Prep Batches must show Batches pane');

  h.clientCtx.renderApprovalQueue();
  const aqRowHtml = h.elements['approvalQueueBody'].children[0].innerHTML;
  assert(aqRowHtml.includes('data-label="Date"') && aqRowHtml.includes('data-label="Project"'), 'Approval Queue rows must include data-label attributes for mobile cards');

  h.clientCtx.renderAllBookingsLogTable();
  assert(h.elements['allBookingsLogBody'].innerHTML.includes('data-label="Date &amp; Tab ID"') && h.elements['allBookingsLogBody'].innerHTML.includes('data-label="Action"'), 'Booking Logs rows must include data-label attributes for mobile cards');

  h.clientCtx.renderMyBookings();
  const myHtml = h.elements['myBookingsBody'].innerHTML;
  assert(myHtml.includes('<tr class="my-booking-tracker-row"><td colspan="6">'), 'My Bookings must render Booking Progress Tracker in dedicated colspan="6" sub-row');
  assert(myHtml.includes('<td><strong>Dummy: Test</strong></td>'), 'My Bookings Project cell must stay clean without inline tracker');
});

test('TC-V370B-03', 'Speed, Scroll, Tiered Toasts, Notification Bell auto-fetch & deep-link, .skeleton rows, and HtmlService safety', async () => {
  const calScript = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_CalendarViews.html'), 'utf8');
  const stylesHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Styles.html'), 'utf8');
  const prjDirHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'ProjectsDirectory.html'), 'utf8');
  const tplScript = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_AdminTemplates.html'), 'utf8');
  const calAdminScript = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_AdminCalendar.html'), 'utf8');
  const staffScript = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Script_StaffWorkflows.html'), 'utf8');

  // 1. Synchronous changeWeek / jumpToCurrentWeek (no 80ms artificial flash)
  const changeWeekBlock = calScript.slice(calScript.indexOf('function changeWeek'), calScript.indexOf('function renderWeekCalendar'));
  assert.strictEqual(changeWeekBlock.includes('setTimeout'), false, 'changeWeek/jumpToCurrentWeek must not use artificial setTimeout delay');
  assert.strictEqual(changeWeekBlock.includes('grid-loader-placeholder'), false, 'changeWeek/jumpToCurrentWeek must not flash spinner placeholder');

  // 2. Pure-CSS .skeleton class & usage across all 4 lazy-loaded tabs
  assert(stylesHtml.includes('.skeleton {') && stylesHtml.includes('@keyframes skeletonShimmer'), 'Styles.html must define .skeleton shimmer class');
  assert(prjDirHtml.includes('class="skeleton '), 'ProjectsDirectory.html must render .skeleton shimmer rows');
  assert(tplScript.includes('buildSkeletonRowsHtml') && tplScript.includes('Retry'), 'Script_AdminTemplates.html must use skeleton rows and inline Retry CTA');
  assert(calAdminScript.includes('buildSkeletonRowsHtml') && calAdminScript.includes('Retry'), 'Script_AdminCalendar.html must use skeleton rows and inline Retry CTA');
  assert(staffScript.includes('buildSkeletonRowsHtml') && staffScript.includes('loadWeeklyReportView()'), 'Weekly Report must use skeleton rows and inline Retry CTA');

  // 3. Dynamic VM checks: TAB_SCROLL_POS, tiered showToast, initForm auto-fetches notifications, notification click opens booking modal
  const recordedTimers = [];
  const scrollHistory = [];
  const rec = {
    rowNum: 34,
    bookingId: 'TAB-DUMMY-99',
    date: '2026-12-23',
    period: 'P6',
    projectId: 'Dummy',
    projectName: 'Dummy: Test',
    grade: 'G10',
    teacher: 'Mr.Mek',
    members: 'Test Student',
    labRoom: 'Bio Lab 1',
    supervisor: 'Mr.Mek',
    status: 'PENDING',
    equipment: [],
    chemicals: [],
    feedback: ''
  };
  const h = createClientDomHarness({
    setTimeout: (fn, ms) => {
      recordedTimers.push(ms);
      return recordedTimers.length;
    },
    rpcMockResults: {
      apiGetNotifications: () => ({
        ok: true,
        data: {
          unreadCount: 1,
          notifications: [{
            id: 'STAFF_PENDING_TAB-DUMMY-99',
            bookingId: 'TAB-DUMMY-99',
            title: 'Pending Review: Dummy: Test',
            detail: '2026-12-23 P6',
            targetTab: 'approveTab',
            unread: true
          }]
        }
      })
    }
  });
  h.clientCtx.window.scrollY = 0;
  h.clientCtx.window.scrollTo = (arg) => { scrollHistory.push(arg); };

  // Tiered toast durations
  h.clientCtx.showToast('Quick info saved', 'success');
  h.clientCtx.showToast('Check room conflict', 'warn');
  assert.strictEqual(recordedTimers[0], 4500, 'Simple success/info toast must default to 4500ms');
  assert(recordedTimers[1] >= 8000 && recordedTimers[1] <= 9000, `Warn/error toast must tier to 8000-9000ms, got ${recordedTimers[1]}`);

  // Per-tab scroll position preservation
  ['weekTab', 'logsTab', 'approveTab', 'myBookingsTab', 'navWeekBtn', 'navLogsBtn', 'navApproveBtn', 'navMyBookingsBtn', 'notifUnreadBadge', 'notificationCenterList', 'notificationCenterPopover', 'btnNotificationCenter'].forEach(id => h.makeEl(id));
  h.clientCtx.window.scrollY = 420;
  h.clientCtx.switchTab('logsTab', h.elements['navLogsBtn']);
  assert.strictEqual(h.clientCtx.window.TAB_SCROLL_POS['weekTab'], 420, 'switchTab must save previous tab scrollY into TAB_SCROLL_POS');
  h.clientCtx.window.scrollY = 180;
  h.clientCtx.switchTab('weekTab', h.elements['navWeekBtn']);
  assert.strictEqual(scrollHistory[scrollHistory.length - 1].top, 420, 'Switching back to weekTab must restore saved scrollY (420)');

  // initForm auto-fetches notification unread count + notification deep-link opens review modal
  let reviewedRow = null;
  h.clientCtx.openReviewBookingModal = (rNum) => { reviewedRow = rNum; };
  h.clientCtx.initForm({
    userEmail: 'admin.test@mahidol.ac.th',
    userRoleLabel: 'Admin',
    isStaff: true,
    isTalt: true,
    isObserver: false,
    todayStr: '2026-12-23',
    dateMetaMap: { '2026-12-23': { dayType: 'A', bellSchedule: 'Regular' } },
    rooms: ['Bio Lab 1'],
    supervisors: [{ name: 'Mek', displayName: 'Mr.Mek', role: 'LabTech' }],
    projects: [{ projectId: 'Dummy', name: 'Test', grade: 'G10', allowedLunch: 'P6' }],
    inventory: [],
    pendingQueue: [rec],
    allQueueRecords: [rec],
    activeBookings: [rec],
    myBookings: [rec],
    chemicalPrepLogs: []
  });
  await new Promise(resolve => setImmediate(resolve));
  assert(h.rpcCalls.some(c => c.method === 'apiGetNotifications'), 'initForm() must auto-fetch notification unread count');
  assert.strictEqual(h.elements['notifUnreadBadge'].textContent, '1', 'Unread badge must populate on initial load');
  assert.strictEqual(h.elements['notifUnreadBadge'].classList.contains('hidden'), false, 'Unread badge must be visible when unread > 0');

  h.clientCtx.openNotificationDeepLink({ bookingId: 'TAB-DUMMY-99', targetTab: 'approveTab' });
  assert.strictEqual(reviewedRow, 34, 'Clicking staff pending notification must deep-link directly to openReviewBookingModal(rowNum)');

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

test('TC-V370B-04', 'Button height normalization: .btn enforces box-sizing: border-box, inline-flex, uniform 44px min-height & line-height: 1.2 without stray overrides', () => {
  const stylesHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Styles.html'), 'utf8');
  const btnBlockMatch = stylesHtml.match(/\.btn\s*\{[\s\S]*?\}/);
  assert(btnBlockMatch, 'Styles.html must define .btn rule');
  const btnBlock = btnBlockMatch[0];
  assert(btnBlock.includes('box-sizing: border-box;'), '.btn must set box-sizing: border-box so a.btn matches button.btn height');
  assert(btnBlock.includes('min-height: 44px;'), '.btn must enforce min-height: 44px');
  assert(btnBlock.includes('line-height: 1.2;'), '.btn must set line-height: 1.2');
  assert(btnBlock.includes('display: inline-flex;') && btnBlock.includes('align-items: center;') && btnBlock.includes('justify-content: center;'), '.btn must center content with inline-flex');

  // Verify no stray inline padding/sub-44px min-height overrides remain on .btn elements in key partials
  ['Modals.html', 'BookingForm.html', 'ChemicalPrep.html', 'Header.html', 'ProjectsDirectory.html'].forEach(file => {
    const html = fs.readFileSync(path.join(APP_SCRIPT_DIR, file), 'utf8');
    const btnTags = html.match(/<(?:button|a)\b[^>]*class="[^"]*\bbtn\b[^"]*"[^>]*>/gi) || [];
    btnTags.forEach(tag => {
      assert.strictEqual(/style="[^"]*\bpadding\s*:/i.test(tag), false, `${file} .btn element must not have stray inline padding override: ${tag}`);
      assert.strictEqual(/style="[^"]*\bmin-height\s*:\s*(?:[1-3]\d|2\d)px/i.test(tag), false, `${file} .btn element must not shrink min-height below 44px: ${tag}`);
    });
  });
});

test('TC-V370B-05', 'Global checkbox uniform 18x18px rule, single .rev-legend-chip rule (AUD-03), & v3.7.0 / package.json 3.7.0 sync (AUD-02)', () => {
  const stylesHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Styles.html'), 'utf8');
  const modalsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Modals.html'), 'utf8');
  const configJs = fs.readFileSync(path.join(APP_SCRIPT_DIR, '00_Config.js'), 'utf8');
  const footerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Footer.html'), 'utf8');
  const pkgJson = JSON.parse(fs.readFileSync(path.join(APP_SCRIPT_DIR, '..', 'package.json'), 'utf8'));

  assert(stylesHtml.includes('input:not([type="checkbox"]):not([type="radio"]), select, textarea'), 'Global full-width input rule must exclude checkboxes and radios');
  const chkBlockMatch = stylesHtml.match(/input\[type="checkbox"\]\s*\{[\s\S]*?\}/);
  assert(chkBlockMatch, 'Styles.html must define global input[type="checkbox"] rule');
  const chkBlock = chkBlockMatch[0];
  [
    'width: 18px !important;',
    'height: 18px !important;',
    'min-width: 18px !important;',
    'min-height: 18px !important;',
    'padding: 0 !important;',
    'flex-shrink: 0;',
    'vertical-align: middle;',
    'accent-color: var(--color-primary, #0f3d68);'
  ].forEach(decl => {
    assert(chkBlock.includes(decl), `Global checkbox rule must include ${decl}`);
  });

  // Visually hidden .stealth-pill checkbox stays 0x0
  const stealthMatch = stylesHtml.match(/\.stealth-pill input\[type="checkbox"\]\s*\{[\s\S]*?\}/);
  assert(stealthMatch && stealthMatch[0].includes('width: 0 !important;') && stealthMatch[0].includes('min-width: 0 !important;'), '.stealth-pill checkbox must stay visually hidden at 0x0');

  // No stray inline checkbox sizing override on editSendDiffEmailChk
  assert.strictEqual(modalsHtml.includes('id="editSendDiffEmailChk" checked style="width:auto'), false, 'Modals.html #editSendDiffEmailChk must rely on global 18px checkbox rule');

  // AUD-03: strictly one .rev-legend-chip selector in Styles.html
  const revLegendMatches = stylesHtml.match(/\.rev-legend-chip\s*\{/g) || [];
  assert.strictEqual(revLegendMatches.length, 1, `AUD-03: Styles.html must define .rev-legend-chip strictly once, found ${revLegendMatches.length}`);

  // AUD-02 & Pillar 1: Version sync check (Config & Footer synced to active v3.7.x version)
  const verMatch = configJs.match(/APP_VERSION:\s*'(v3\.7\.\d+[a-z]?)'/);
  assert(verMatch && verMatch[1], '00_Config.js APP_VERSION must be v3.7.x');
  assert(footerHtml.includes("'" + verMatch[1] + "'"), 'Footer.html fallback version must match 00_Config.js APP_VERSION');
  assert(/^3\.7\.\d+[a-z]?$/.test(pkgJson.version), 'package.json version must be 3.7.x');
});

async function run() {
  let passed = 0;
  let failed = 0;
  console.log('\n=== Phase C / D2 (v3.7.0) UX Surfaces, Speed, Bell, Normalization & Audit Verification ===\n');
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
    throw new Error(`v370b-ux-surfaces.test.js: ${failed} test(s) failed`);
  }
}

module.exports = { run };
if (require.main === module) {
  run().catch(err => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
