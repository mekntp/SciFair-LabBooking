/**
 * v3.7.2c UI/A11y Polish, Security Hygiene & Ops Runbook tests (Bucket C: C-01..C-05)
 * Test IDs: TC-V372C-01 .. TC-V372C-05
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const APP_SCRIPT_DIR = path.join(ROOT, 'App_Script');

function readApp(rel) {
  return fs.readFileSync(path.join(APP_SCRIPT_DIR, rel), 'utf8');
}

function readRoot(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

// TC-V372C-01: WCAG 2.1 AA contrast, focus-visible, semantic nav, modal keyboard & input labels
(function testC01() {
  const styles = readApp('Styles.html');
  assert(styles.includes('.btn-warn { background: #b45309;'), 'btn-warn must use darkened #b45309');
  assert(styles.includes('.btn-nav-green {\r\n    background: #15803d;') || styles.includes('.btn-nav-green {\n    background: #15803d;'), 'btn-nav-green must use darkened #15803d');
  assert(styles.includes('.slot-disabled { background: #f1f5f9; color: #475569;'), 'slot-disabled must use #475569');
  assert(styles.includes('.radio-pill input:focus-visible + span') && styles.includes('.stealth-pill input:focus-visible + span'), 'pill focus-visible outline required');

  const header = readApp('Header.html');
  assert(!header.includes('role="tablist"'), 'Header.html must not wrap nav-group in role="tablist"');
  assert(header.includes('<nav class="tabs"'), 'Header.html must use semantic <nav>');
  assert(header.includes('aria-current="page"'), 'Header.html active item must have aria-current="page"');

  const staffJs = readApp('Script_StaffWorkflows.html');
  assert(staffJs.includes("openModalEl('chemPrepReceiptModal')"), 'openChemPrepReceiptModal must route through openModalEl');

  const daily = readApp('DailyView.html');
  const myBookings = readApp('MyBookings.html');
  assert(daily.includes('for="calDateFilter"'), 'DailyView.html date label must use for="calDateFilter"');
  assert(myBookings.includes('id="myBookingsStatusFilter" aria-label='), 'MyBookings status filter must have aria-label');
  assert(myBookings.includes('id="myBookingsSearch" aria-label='), 'MyBookings search must have aria-label');

  const modals = readApp('Modals.html');
  assert(!modals.includes('editBookingAdminPin'), 'Modals.html #editBookingModal must not render editBookingAdminPin');
  assert(!modals.includes('Admin Password Required to Save Log Edits'), 'Modals.html #editBookingModal must not render Admin Password label');
  console.log('PASS: TC-V372C-01 WCAG contrast, focus-visible, semantic nav, modal keyboard & labels verified');
})();

// TC-V372C-02: Client form & calendar state fixes
(function testC02() {
  const calJs = readApp('Script_CalendarViews.html');
  assert(calJs.includes('cancelStudentEditMode()'), 'quickSelectBook must call cancelStudentEditMode');
  assert(calJs.includes('APP_DATA.rooms'), 'DailyView print buttons must render from APP_DATA.rooms');

  const daily = readApp('DailyView.html');
  assert(daily.includes('id="dailyPrintPrepBtns"') && !daily.includes("printRoomDailyPrepSheet('Chem Lab 2')"), 'DailyView must use dynamic print button container');

  const formJs = readApp('Script_BookingForm.html');
  assert(formJs.includes('REFRESH_STOCK_SEQ_'), 'refreshSlotStock must guard out-of-order responses with REFRESH_STOCK_SEQ_');
  assert(formJs.includes('Doc tab queued (syncing shortly)'), 'showBookingResultModal must show queued copy when !docUrl');
  assert(formJs.includes("showAlertModal('Quantity Required'"), 'Incomplete equip/chem rows must trigger validation alert');

  const stateJs = readApp('Script_State.html');
  assert(stateJs.includes('mailto:') && stateJs.includes('noProjectContactSpan'), 'applyRoleUIState must preserve mailto link in #noProjectContactSpan');
  console.log('PASS: TC-V372C-02 Client booking form & calendar state fixes verified');
})();

// TC-V372C-03: Admin/maintenance security & reset hygiene
(function testC03() {
  const notif = readApp('05_NotificationService.js');
  const authFn = notif.slice(notif.indexOf('function authorizeGmailAliasOnce('), notif.indexOf('function escapeEmailHtml_'));
  assert(authFn.includes('requireAdminAccess_()'), 'authorizeGmailAliasOnce must require Admin');
  assert(authFn.includes('aliasConfigured') && !authFn.includes('return { ok: true, aliases: aliases }'), 'authorizeGmailAliasOnce must return masked status, not raw aliases');

  const db = readApp('02_DatabaseService.js');
  const menuRestr = db.slice(db.indexOf('function menuRestructureSheets('), db.indexOf('function ensureOutboxSheet_'));
  assert(menuRestr.includes('requireAdminAccess_()') && menuRestr.includes('withScriptLock_'), 'menuRestructureSheets must require Admin + ScriptLock');

  const cfg = readApp('00_Config.js');
  const createCfg = cfg.slice(cfg.indexOf('function createConfigSheetIfMissing_('), cfg.indexOf('function createStatsSheetIfMissing_('));
  assert(!createCfg.includes("['SUPERADMIN_EMAIL'"), 'createConfigSheetIfMissing_ must not seed SUPERADMIN_EMAIL');
  assert(createCfg.includes('withScriptLock_(15000,'), 'createConfigSheetIfMissing_ must lock on write');

  const reset = readApp('99_ProductionReset.js');
  assert(!reset.includes('(${superAdmin'), '99_ProductionReset.js AUTH_DENIED must omit SUPERADMIN_EMAIL');
  assert(reset.includes('sanitizeFormulaCell_'), 'resetProductionDatabase must re-sanitize preserved rows');
  assert(reset.includes('invalidateAllAppCaches_()'), 'resetProductionDatabase must call invalidateAllAppCaches_');
  console.log('PASS: TC-V372C-03 Admin/maintenance security & reset hygiene verified');
})();

// TC-V372C-04: Doc NamedRange offset, templateDoc finally, TUT_CACHE_EPOCH, digest filter & template cap
(function testC04() {
  const docJs = readApp('04_DocService.js');
  assert(docJs.includes('while (found && found.getStartOffset() !== offset)'), 'addRangeOnMatchedToken_ must loop to lastIndexOf offset');
  assert(docJs.includes('finally {') && docJs.includes('templateDoc.saveAndClose()'), 'templateDoc must be closed in finally');

  const cfg = readApp('00_Config.js');
  assert(cfg.includes('TUT_CACHE_EPOCH'), '00_Config.js must read TUT_CACHE_EPOCH');
  assert(cfg.includes('Best-effort cache write skipped'), 'setUserTutorialStatus_ cache put must be wrapped in try/catch');

  const router = readApp('06_Router.js');
  assert(router.includes("sp.setProperty('TUT_CACHE_EPOCH'"), 'invalidateAllAppCaches_ must bump TUT_CACHE_EPOCH');

  const notif = readApp('05_NotificationService.js');
  assert(notif.includes("if (status === 'PENDING' && rDate && rDate < todayStr) return;"), 'sendDailyTaltDigest must skip past-dated PENDING rows');
  assert(notif.includes('ALIAS_FALLBACK_USED'), 'sendEmailWithAliasFallback_ must log ALIAS_FALLBACK_USED stat');

  const mut = readApp('07_BookingMutations.js');
  assert(mut.includes('Maximum of 10 saved booking templates'), 'apiSaveBookingTemplate must enforce cap of 10');
  console.log('PASS: TC-V372C-04 Doc NamedRange, cache epoch, digest filter & template cap verified');
})();

// TC-V372C-05: Runbook, governance & version bump to v3.7.2c
(function testC05() {
  const runbook = readRoot('docs/RUNBOOK.md');
  assert(runbook.includes('menuInstallManagedTriggers'), 'RUNBOOK.md must reference menuInstallManagedTriggers');
  assert(runbook.includes('00_Config.js'), 'RUNBOOK.md must reference 00_Config.js for menuInitializeConfigSheet');
  assert(runbook.includes('Owner Transfer'), 'RUNBOOK.md must include Owner Transfer section');
  assert(runbook.includes('@HEAD'), 'RUNBOOK.md must include @HEAD trigger warning');
  assert(runbook.includes('>=20.0.0 <23.0.0'), 'RUNBOOK.md must document Node version requirement');

  const cfg = readApp('00_Config.js');
  const footer = readApp('Footer.html');
  const pkg = JSON.parse(readRoot('package.json'));
  assert(cfg.includes("APP_VERSION: 'v3.7.2c'"), '00_Config.js APP_VERSION must be v3.7.2c');
  assert(footer.includes("'v3.7.2c'"), 'Footer.html fallback version must be v3.7.2c');
  assert.strictEqual(pkg.version, '3.7.2c', 'package.json version must be 3.7.2c');
  console.log('PASS: TC-V372C-05 Runbook, governance & v3.7.2c version sync verified');
})();
