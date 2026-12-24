/**
 * @file 06_Router.js
 * @purpose Web App entry point, HTML includer, shared RPC envelope executor, initial payload builder, tutorial status, stock check & internal workbook audit.
 * @exports escapeServerHtml_, sanitizeClientError_, executeRpc_, doGet, include_, invalidateAllAppCaches_, apiAdminFlushCache, apiVerifyAdminGatewayPin, apiAdminTestGChatWebhook, apiRunInternalSheetAudit, runNightlySelfAudit, apiGetInitialAppData, apiMarkTutorialStatus, apiGetAvailableStockForSlot, apiAdminExportDataCategory, apiAdminPreviewImportData, apiAdminCommitImportData, apiGetMessageTemplates, apiSaveMessageTemplate, apiGetStaffDashboardSummary
 * @dependencies 00_Config.js, 01_AuthService.js, 02_DatabaseService.js, 03_InventoryService.js, 04_DocService.js, 05_NotificationService.js
 * @sheets Student!Projects, Student!Schedule, Student!Supervisors, Student!Lab Inventory, Backend!Config, Backend!Queue, Backend!Logs, Backend!Stats, Backend!TutorialStatus
 * @project Lab Oops OS - Project 13: Science Fair Lab Booking & Document Automation System
 */

/**
 * Escapes HTML entities in server-rendered inline snippets (e.g. Access Denied template).
 * @param {*} str
 * @returns {string}
 */
function escapeServerHtml_(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sanitizes error messages returned to client UI while logging full trace server-side.
 * @param {*} err
 * @param {boolean} [includeDetailForStaff]
 * @returns {string}
 */
function sanitizeClientError_(err, includeDetailForStaff) {
  const raw = String((err && err.message) || err || 'Unknown error');
  Logger.log('[Router] Error trace: ' + (err && err.stack ? err.stack : raw));

  if (
    raw.startsWith('AUTH_DENIED') ||
    raw.startsWith('RATE_LIMITED') ||
    raw.startsWith('LOCK_TIMEOUT') ||
    raw.startsWith('CONFLICT_RELOAD') ||
    raw.startsWith('CONFLICT') ||
    raw.startsWith('STALE_ROW_RELOAD') ||
    raw.startsWith('VALIDATION_ERROR') ||
    raw.startsWith('NOT_FOUND') ||
    raw.startsWith('ASSIGNEE_MISMATCH') ||
    raw.startsWith('PREVIEW_STALE') ||
    raw.startsWith('PROJECTS_SHEET_MISSING') ||
    raw.startsWith('PROJECTS_HEADER_MISMATCH') ||
    raw.startsWith('MAIL_QUOTA_EXCEEDED') ||
    raw.startsWith('OUTBOX_BOOKING_NOT_FOUND') ||
    raw.startsWith('ต้องจอง') ||
    raw.startsWith('สต็อกไม่เพียงพอ') ||
    raw.startsWith('ไม่พบแท็บ') ||
    raw.startsWith('โครงงานนี้ยังไม่มี')
  ) {
    return raw;
  }
  if (
    includeDetailForStaff &&
    (raw.startsWith('CONFIG_MISSING_PROP') || raw.startsWith('SCHEMA_HEADER_MISMATCH'))
  ) {
    return raw;
  }
  if (includeDetailForStaff) {
    return `เกิดข้อผิดพลาดในการดำเนินการ: ${raw}`;
  }
  return 'เกิดข้อผิดพลาดในการดำเนินการ กรุณาลองใหม่อีกครั้งหรือติดต่อเจ้าหน้าที่แล็บ';
}

/**
 * Shared fail-closed RPC execution wrapper producing canonical Result<T> envelopes.
 * @param {Function} fn
 * @param {boolean} [includeStaffErrorDetail=true]
 * @returns {Object}
 */
function executeRpc_(fn, includeStaffErrorDetail) {
  const allowDetail = includeStaffErrorDetail !== false;
  try {
    const out = fn();
    if (out && typeof out === 'object' && Object.prototype.hasOwnProperty.call(out, 'ok')) {
      return out;
    }
    return Object.assign({ ok: true, success: true }, out || {});
  } catch (err) {
    let isStaffCaller = false;
    if (allowDetail) {
      try {
        const email = getActiveEmailOptional_();
        if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
      } catch (e) {}
    }
    const safeMsg = sanitizeClientError_(err, isStaffCaller);
    const knownCodes = [
      'AUTH_DENIED', 'RATE_LIMITED', 'LOCK_TIMEOUT', 'CONFLICT_RELOAD', 'CONFLICT', 'STALE_ROW_RELOAD',
      'VALIDATION_ERROR', 'NOT_FOUND', 'ASSIGNEE_MISMATCH', 'PREVIEW_STALE',
      'SCHEMA_HEADER_MISMATCH', 'PROJECTS_SHEET_MISSING',
      'PROJECTS_HEADER_MISMATCH', 'CONFIG_MISSING_PROP', 'MAIL_QUOTA_EXCEEDED', 'OUTBOX_BOOKING_NOT_FOUND'
    ];
    const code = knownCodes.find(c => safeMsg.startsWith(c)) || 'INTERNAL_ERROR';
    return { ok: false, success: false, code: code, message: safeMsg };
  }
}

/**
 * Web App Entry Point
 */
function doGet(e) {
  const userEmail = getActiveEmailOptional_();

  if (!userEmail || !isEmailAllowed_(userEmail)) {
    const displayAccount = userEmail
      ? `Unknown Account (${escapeServerHtml_(userEmail)})`
      : 'Unknown Account (empty)';
    let signInUrl = 'https://accounts.google.com/AccountChooser';
    try {
      const appUrl = ScriptApp.getService().getUrl();
      if (appUrl) {
        signInUrl = `https://accounts.google.com/AccountChooser?continue=${encodeURIComponent(appUrl)}`;
      }
    } catch (err) {}
    let supportContactEn = 'or please contact the school lab staff.';
    let supportContactTh = 'หรือติดต่อเจ้าหน้าที่แล็บของโรงเรียน';
    try {
      const cfg = getConfigMap_();
      const supEmail = String(cfg.SUPPORT_CONTACT_EMAIL || '').trim();
      if (supEmail) {
        const safeSup = escapeServerHtml_(supEmail);
        const mailLink = `<a href="mailto:${safeSup}" style="color:#0f3d68; font-weight:bold;">${safeSup}</a>`;
        supportContactEn = `or contact lab staff at ${mailLink}`;
        supportContactTh = `หรือติดต่อเจ้าหน้าที่แล็บผ่านทาง ${mailLink}`;
      }
    } catch (err) {}

    return HtmlService.createHtmlOutput(
      `<div style="font-family:'Segoe UI',sans-serif; padding:30px; max-width:600px; margin:40px auto; background:#fff; border-radius:12px; box-shadow:0 4px 12px rgba(0,0,0,0.1); border-top:5px solid #dc2626;">` +
      `<h2 style="color:#991b1b; margin-top:0;">⛔ Access Denied / ปฏิเสธการเข้าถึง</h2>` +
      `<p style="color:#334155; line-height:1.6; margin-bottom:6px;">The email <strong>${displayAccount}</strong> is not authorized to access the Science Fair Lab Booking system.</p>` +
      `<p style="color:#334155; line-height:1.6; margin-top:0;">อีเมล <strong>${displayAccount}</strong> ไม่อยู่ในรายชื่อที่ได้รับอนุญาตสำหรับระบบจองแล็บ Science Fair</p>` +
      `<p style="color:#475569; font-size:13.5px; margin-bottom:6px;">Please sign in with a school Google account (@mahidol.ac.th, @student.mahidol.edu, @student.mahidol.ac.th) ${supportContactEn}</p>` +
      `<p style="color:#475569; font-size:13.5px; margin-top:0;">กรุณาเข้าสู่ระบบด้วยบัญชี Google ของโรงเรียน (@mahidol.ac.th, @student.mahidol.edu, @student.mahidol.ac.th) ${supportContactTh}</p>` +
      `<div style="margin:20px 0;">` +
      `<a href="${escapeServerHtml_(signInUrl)}" target="_top" style="display:inline-block; background:#0f3d68; color:#fff; text-decoration:none; padding:10px 18px; border-radius:8px; font-weight:600; font-size:14px;">Sign in with Google / เข้าสู่ระบบด้วย Google</a>` +
      `</div>` +
      `<hr style="border:none; border-top:1px solid #e2e8f0; margin:20px 0;">` +
      `<div style="font-size:12px; color:#94a3b8; font-family:monospace;">Lab Oops OS • MUIDS Science Department • ${ECOSYSTEM_CONFIG.APP_VERSION}</div>` +
      `</div>`
    ).setTitle('Access Denied — Science Fair Lab Booking');
  }

  let includeStaffUi = false;
  let includeAdminUi = false;
  try {
    const roleInfo = resolveUserRoleAndSupervisors_(userEmail);
    includeStaffUi = Boolean(roleInfo && (roleInfo.isStaff || roleInfo.isObserver));
    includeAdminUi = Boolean(roleInfo && roleInfo.isAdmin);
  } catch (roleErr) {
    includeStaffUi = false;
    includeAdminUi = false;
  }

  const template = HtmlService.createTemplateFromFile('Index');
  template.userEmail = userEmail;
  template.appVersion = ECOSYSTEM_CONFIG.APP_VERSION;
  template.appName = ECOSYSTEM_CONFIG.APP_NAME;
  template.includeStaffUi = includeStaffUi;
  template.includeAdminUi = includeAdminUi;
  const rawAckRole = String((e && e.parameter && e.parameter.ackRole) || '').trim().toLowerCase();
  template.initialBookingId = String((e && e.parameter && e.parameter.bookingId) || '').trim();
  template.initialOpenDoc = String((e && e.parameter && e.parameter.openDoc) || '').trim() === '1' ? '1' : '';
  template.initialAckRole = (rawAckRole === 'prep' || rawAckRole === 'supervise') ? rawAckRole : '';

  return template.evaluate()
    .setTitle('Science Fair Lab Booking — Lab Oops OS')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

const ALLOWED_HTML_PARTIALS_ = Object.freeze([
  'Styles',
  'Header',
  'WeeklyView',
  'DailyView',
  'BookingForm',
  'MyBookings',
  'StaffDashboard',
  'ApprovalQueue',
  'ChemicalPrep',
  'RoomBlocker',
  'BookingLogs',
  'ProjectsDirectory',
  'StatsAndLogs',
  'AdminTemplates',
  'AdminCalendar',
  'Modals',
  'Footer',
  'Script_State',
  'Script_CalendarViews',
  'Script_BookingForm',
  'Script_StaffWorkflows',
  'Script_StaffDashboard',
  'Script_ProjectsDirectory',
  'Script_AdminTemplates',
  'Script_AdminCalendar',
  'Script_Tutorial'
]);

/**
 * Private HTML Partial Inclusion Helper (not callable via google.script.run).
 * Enforces an explicit partial allowlist and evaluates scriptlet templates only for Header/Footer/Modals.
 * @param {string} filename
 * @param {{ includeStaffUi?: boolean, includeAdminUi?: boolean }} [templateVars]
 * @returns {string}
 */
function include_(filename, templateVars) {
  const name = String(filename || '').trim();
  if (!ALLOWED_HTML_PARTIALS_.includes(name)) {
    throw new Error('AUTH_DENIED: Disallowed HTML partial');
  }
  const usesScriptlets = name === 'Header' || name === 'Footer' || name === 'Modals';
  if (!usesScriptlets && typeof HtmlService.createHtmlOutputFromFile === 'function') {
    return HtmlService.createHtmlOutputFromFile(name).getContent();
  }
  const vars = (templateVars && typeof templateVars === 'object') ? templateVars : {};
  const t = HtmlService.createTemplateFromFile(name);
  t.appVersion = ECOSYSTEM_CONFIG.APP_VERSION;
  t.appName = ECOSYSTEM_CONFIG.APP_NAME;
  t.ECOSYSTEM_CONFIG = ECOSYSTEM_CONFIG;
  t.includeStaffUi = Boolean(vars.includeStaffUi);
  t.includeAdminUi = Boolean(vars.includeAdminUi);
  return t.evaluate().getContent();
}

/**
 * Shared internal helper to invalidate all ScriptCache and per-execution memoized app caches.
 */
function invalidateAllAppCaches_() {
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties) {
      const sp = PropertiesService.getScriptProperties();
      const nextEpoch = String((Number(sp.getProperty('TUT_CACHE_EPOCH') || 0) || 0) + 1);
      sp.setProperty('TUT_CACHE_EPOCH', nextEpoch);
    }
  } catch (e) {}
  try {
    const cache = CacheService.getScriptCache();
    if (cache && typeof cache.remove === 'function') {
      cache.remove(ECOSYSTEM_CONFIG.CACHE_KEY_CONFIG);
      cache.remove(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL);
    }
  } catch (e) {}
  if (typeof clearProjectsDirectoryCache_ === 'function') {
    clearProjectsDirectoryCache_();
  }
  if (typeof invalidateSupervisorsCache_ === 'function') {
    invalidateSupervisorsCache_();
  }
  if (typeof invalidateLabInventoryCache_ === 'function') {
    invalidateLabInventoryCache_();
  }
  if (typeof invalidateMessageTemplatesCache_ === 'function') {
    invalidateMessageTemplatesCache_();
  }
}

/**
 * Universal RPC: Admin Cache Flush Endpoint (Staff RBAC enforced)
 */
function apiAdminFlushCache() {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    invalidateAllAppCaches_();
    const refreshed = getConfigMap_(true);
    getTutorialStatusMap_(true);
    recordUsageStat_('FLUSH_CACHE', 'StealthAdminGateway', 'Cache flushed & reloaded', roleInfo.role, email);
    return { data: refreshed, message: 'RAM Cache flushed and refreshed successfully' };
  });
}

/**
 * Admin-Only RPC: Server-side Stealth Admin Gateway PIN verification & dynamic resource link fetch.
 * Requires canonical Admin role and validates ADMIN_GATEWAY_PIN from ScriptProperties.
 * @param {string} pin
 * @returns {Object} Result<T> envelope
 */
function apiVerifyAdminGatewayPin(pin) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireAdminAccess_();
    verifyAdminGatewayPin_(pin, email);
    const adminToken = issueAdminSessionToken_(email);

    const links = {
      backendSheetUrl: `https://docs.google.com/spreadsheets/d/${ECOSYSTEM_CONFIG.BACKEND_SHEET_ID}/edit`,
      studentSheetUrl: `https://docs.google.com/spreadsheets/d/${ECOSYSTEM_CONFIG.STUDENT_SHEET_ID}/edit`,
      templateDocUrl: `https://docs.google.com/document/d/${ECOSYSTEM_CONFIG.TEMPLATE_DOC_ID}/edit`,
      testDocUrl: `https://docs.google.com/document/d/${ECOSYSTEM_CONFIG.TEST_DOC_ID}/edit`,
      webAppExecUrl: String(getConfigMap_().WEBAPP_EXEC_URL || ECOSYSTEM_CONFIG.DEFAULT_WEBAPP_EXEC_URL || '').trim(),
      webAppDevUrl: ECOSYSTEM_CONFIG.WEBAPP_DEV_URL
    };

    recordUsageStat_('VERIFY_ADMIN_PIN', 'StealthAdminGateway', 'Admin console unlocked', roleInfo.role, email);
    return {
      data: {
        adminToken: adminToken,
        ecosystemLinks: links,
        gchatConfigured: Boolean(getTaltChatWebhookUrl_())
      },
      message: 'Gateway unlocked'
    };
  });
}

/**
 * Universal RPC: Sends a test Card to the configured TALT Google Chat Space (Staff RBAC enforced).
 * @returns {Object} Result<T> envelope
 */
function apiAdminTestGChatWebhook() {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    const cfg = getConfigMap_();
    sendTaltGoogleChatCard_(buildGChatTestCardOpts_(cfg, email, true), cfg);
    recordUsageStat_('TEST_GCHAT_WEBHOOK', 'StealthAdminGateway', 'Sent Google Chat test card', roleInfo.role, email);
    return { data: {}, message: 'Test card delivered to TALT Google Chat Space!' };
  });
}

/**
 * Universal RPC: Self-contained internal cross-sheet health audit strictly between Student & Backend Workbooks.
 * NEVER checks external databases or external APIs. Staff RBAC enforced.
 * @returns {Object} Result<T> envelope
 */
/**
 * Shared internal cross-sheet health audit engine strictly between Student & Backend Workbooks.
 * Used by both apiRunInternalSheetAudit (Staff RPC) and runNightlySelfAudit (daily 03:00 trigger).
 * @returns {{ overallStatus: string, timestamp: string, summary: Object, checks: Array<Object> }}
 */
function runInternalSheetAuditCore_() {
    const cfg = getConfigMap_();
    const maxCap = Number(cfg.MAX_PROJECTS_PER_ROOM) || 3;

    const studentSS = getStudentSS_();
    const backendSS = getBackendSS_();

    const requiredStudentTabs = ['Projects', 'Schedule', 'Supervisors', 'Lab Inventory'];
    const requiredBackendTabs = ['Config', 'Queue', 'Logs', 'Stats', 'TutorialStatus', 'Outbox'];
    const missingTabs = [];
    requiredStudentTabs.forEach(t => { if (!studentSS.getSheetByName(t)) missingTabs.push(`Student!${t}`); });
    requiredBackendTabs.forEach(t => { if (!backendSS.getSheetByName(t)) missingTabs.push(`Backend!${t}`); });

    const projSheet = studentSS.getSheetByName('Projects');
    const schedSheet = studentSS.getSheetByName('Schedule');
    const invSheet = studentSS.getSheetByName('Lab Inventory');
    const queueSheet = backendSS.getSheetByName('Queue');

    const projRows = (projSheet && projSheet.getLastRow() > 0) ? projSheet.getDataRange().getValues() : [];
    const activeProjectMap = {};
    const projectMissingDoc = [];
    if (projRows.length > 1) {
      const pCol = mapHeaders_(projRows[0], {
        projectId: ['project id'],
        projectName: ['project name'],
        approval: ['approval'],
        docUrl: ['google doc url', 'doc url', 'doc link', 'document url', 'document link', 'doc', 'url', 'link']
      });
      for (let i = 1; i < projRows.length; i++) {
        const pid = String(projRows[i][pCol.projectId] || '').trim();
        if (!pid) continue;
        const app = String(projRows[i][pCol.approval] || '').toLowerCase().trim();
        if (app === 'rejected' || app === 'cancelled') continue;
        const pname = String(projRows[i][pCol.projectName] || '').trim();
        const docUrl = String(projRows[i][pCol.docUrl] || '').trim();
        activeProjectMap[pid] = { projectId: pid, name: pname, docUrl: docUrl };
        if (!docUrl) projectMissingDoc.push(`${pid}: ${pname}`);
      }
    }

    const schedRows = (schedSheet && schedSheet.getLastRow() > 0) ? schedSheet.getDataRange().getValues().slice(1) : [];
    const schedSlotMap = {};
    const schedDateSet = new Set();
    schedRows.forEach(r => {
      const d = formatCellDateIso_(r[0]);
      const p = String(r[3] || '').trim();
      const baseP = p.startsWith('P8') ? 'P8' : p;
      if (!d || !baseP) return;
      schedDateSet.add(d);
      schedSlotMap[`${d}|${baseP}`] = String(r[5] || '').trim();
    });

    const queueRows = (queueSheet && queueSheet.getLastRow() > 1)
      ? queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, getQueueReadWidth_(queueSheet)).getValues()
      : [];

    const orphanQueueProjects = [];
    const missingDocQueueRows = [];
    const missingScheduleSlots = [];
    const incompleteApprovedRows = [];
    const roomCounts = {};
    const activeSlotCounts = {};

    const activeProjectIdSet = new Set();
    const activeProjectNameSet = new Set();
    Object.values(activeProjectMap).forEach(p => {
      if (p.projectId) activeProjectIdSet.add(p.projectId);
      if (p.name) activeProjectNameSet.add(p.name);
    });

    queueRows.forEach((r, idx) => {
      const rec = parseQueueRow_(r, idx + 2);
      if (!rec.bookingId) return;
      const isBlock = isLabClassBlock_(rec);
      const isActive = rec.status !== 'REJECTED' && rec.status !== 'EXPIRED';
      const baseP = basePeriod_(rec.period);

      if (!isBlock && isActive) {
        const colonIdx = rec.projectName.indexOf(':');
        const prefixId = colonIdx > 0 ? rec.projectName.slice(0, colonIdx).trim() : '';
        const projExists = (prefixId && activeProjectIdSet.has(prefixId)) || activeProjectNameSet.has(rec.projectName);
        if (!projExists) orphanQueueProjects.push(`Row ${rec.rowNum} (${rec.bookingId}: ${rec.projectName})`);
        if (!rec.docUrl || !rec.tabTitle) missingDocQueueRows.push(`Row ${rec.rowNum} (${rec.bookingId})`);
      }

      if (isActive && rec.date && baseP) {
        const slotKey = `${rec.date}|${baseP}`;
        activeSlotCounts[slotKey] = (activeSlotCounts[slotKey] || 0) + 1;
        if (!schedSlotMap[slotKey]) {
          missingScheduleSlots.push(`${rec.bookingId} (${rec.date} ${rec.period})`);
        }
      }

      if (rec.status === 'APPROVED') {
        if (!rec.labRoom || !rec.supervisor) {
          incompleteApprovedRows.push(`Row ${rec.rowNum} (${rec.bookingId})`);
        }
        if (rec.labRoom && rec.date && rec.period) {
          const rKey = `${rec.date}|${rec.period}|${rec.labRoom}`;
          roomCounts[rKey] = (roomCounts[rKey] || 0) + 1;
        }
      }
    });

    const overCapSlots = Object.keys(roomCounts)
      .filter(k => roomCounts[k] > maxCap)
      .map(k => `${k.replace(/\|/g, ' ')} (${roomCounts[k]}/${maxCap})`);

    const staleOpenSlots = Object.keys(activeSlotCounts)
      .filter(k => schedSlotMap[k] === 'OPEN')
      .map(k => k.replace(/\|/g, ' '));

    const invRows = (invSheet && invSheet.getLastRow() > 0) ? invSheet.getDataRange().getValues() : [];
    const badStockItems = [];
    if (invRows.length > 1) {
      const iCol = mapHeaders_(invRows[0], {
        name: ['item / chemical name', 'item name', 'chemical name', 'name'],
        stock: ['total stock', 'stock', 'qty', 'quantity']
      });
      const iOpt = mapOptionalHeaders_(invRows[0], {
        category: ['category'],
        type: ['type', 'state'],
        molarMass: ['molar mass', 'mm'],
        maxConcVal: ['max conc. value', 'max conc value', 'limited concentration'],
        maxConcUnit: ['max conc. unit', 'max conc unit'],
        stockConcVal: ['stock conc. value', 'stock conc value', 'stock concentration'],
        stockConcUnit: ['stock conc. unit', 'stock conc unit']
      });
      for (let i = 1; i < invRows.length; i++) {
        const itemName = String(invRows[i][iCol.name] || '').trim();
        if (!itemName) continue;
        const rawStock = invRows[i][iCol.stock];
        const parsed = parseInventoryStock_(rawStock);
        const rawNum = Number(String(rawStock == null ? '' : rawStock).trim());
        if (!parsed.isUnlimited && (!Number.isFinite(rawNum) || rawNum < 0)) {
          badStockItems.push(`${itemName} (${rawStock})`);
        }
        if (iOpt.category >= 0 && String(invRows[i][iOpt.category] || '').trim().toLowerCase() === 'chemical' && iOpt.maxConcVal >= 0) {
          const maxVal = parseChemicalMetaNumber_(invRows[i][iOpt.maxConcVal]);
          const rawMaxStr = String(invRows[i][iOpt.maxConcVal] == null ? '' : invRows[i][iOpt.maxConcVal]).trim();
          const maxUnit = iOpt.maxConcUnit >= 0 ? normalizeConcUnit_(invRows[i][iOpt.maxConcUnit]) : '';
          if (rawMaxStr && rawMaxStr !== '-' && rawMaxStr.toLowerCase() !== 'n/a' && maxVal == null) {
            badStockItems.push(`${itemName} (invalid Max Conc: ${rawMaxStr})`);
          }
          if (maxVal != null && !maxUnit) {
            badStockItems.push(`${itemName} (missing Max Conc. Unit)`);
          }
          if (maxVal != null && iOpt.type >= 0) {
            const cType = String(invRows[i][iOpt.type] || '').trim().toLowerCase();
            if (cType === 'solid' && maxUnit === 'M' && iOpt.molarMass >= 0 && parseChemicalMetaNumber_(invRows[i][iOpt.molarMass]) == null) {
              badStockItems.push(`${itemName} (Solid in M requires Molar Mass)`);
            }
            if (cType === 'liquid' && iOpt.stockConcVal >= 0 && parseChemicalMetaNumber_(invRows[i][iOpt.stockConcVal]) == null) {
              badStockItems.push(`${itemName} (Liquid chemical requires Stock Conc.)`);
            }
          }
        }
      }
    }

    const checks = [
      {
        area: 'Workbook Tabs Schema',
        status: missingTabs.length === 0 ? 'OK' : 'ERROR',
        summary: missingTabs.length === 0 ? 'All 10 expected tabs present' : `${missingTabs.length} missing tab(s)`,
        details: missingTabs
      },
      {
        area: 'Projects ↔ Queue Consistency',
        status: (orphanQueueProjects.length === 0 && projectMissingDoc.length === 0 && missingDocQueueRows.length === 0) ? 'OK' : 'WARN',
        summary: `${Object.keys(activeProjectMap).length} active projects • ${orphanQueueProjects.length} unmatched Queue refs • ${projectMissingDoc.length} projects without Doc`,
        details: orphanQueueProjects.concat(projectMissingDoc.map(x => `Project missing Doc URL: ${x}`)).concat(missingDocQueueRows.map(x => `Queue missing Doc/Tab: ${x}`))
      },
      {
        area: 'Schedule ↔ Queue Sync',
        status: (missingScheduleSlots.length === 0 && staleOpenSlots.length === 0) ? 'OK' : 'WARN',
        summary: `${schedDateSet.size} Schedule dates • ${missingScheduleSlots.length} unmapped dates • ${staleOpenSlots.length} stale OPEN slots`,
        details: missingScheduleSlots.concat(staleOpenSlots.map(s => `Schedule shows OPEN despite active Queue entry: ${s}`))
      },
      {
        area: 'Room Assignments & Capacity',
        status: incompleteApprovedRows.length > 0 ? 'ERROR' : (overCapSlots.length > 0 ? 'WARN' : 'OK'),
        summary: `${incompleteApprovedRows.length} incomplete APPROVED rows • ${overCapSlots.length} room slots above soft cap (${maxCap})`,
        details: incompleteApprovedRows.map(x => `Missing room/supervisor: ${x}`).concat(overCapSlots)
      },
      {
        area: 'Lab Inventory Stock Values',
        status: badStockItems.length === 0 ? 'OK' : 'WARN',
        summary: badStockItems.length === 0 ? `${Math.max(0, invRows.length - 1)} inventory rows valid` : `${badStockItems.length} invalid/negative stock row(s)`,
        details: badStockItems
      }
    ];

    const supDir = typeof readSupervisorsDirectory_ === 'function' ? readSupervisorsDirectory_(true) : [];
    const supEmailCounts = {};
    supDir.forEach(entry => {
      const em = String(entry && entry.email || '').toLowerCase().trim();
      if (!em) return;
      if (!supEmailCounts[em]) supEmailCounts[em] = [];
      supEmailCounts[em].push(`${entry.displayName || entry.name} (${entry.role || 'Unknown'})`);
    });
    const duplicateSupervisorEmails = Object.keys(supEmailCounts)
      .filter(em => supEmailCounts[em].length > 1)
      .map(em => `Duplicate supervisor email ${em}: ${supEmailCounts[em].join(', ')}`);
    checks.push({
      area: 'Supervisors Directory Uniqueness',
      status: duplicateSupervisorEmails.length === 0 ? 'OK' : 'WARN',
      summary: duplicateSupervisorEmails.length === 0
        ? `${supDir.length} supervisor row(s) with unique emails`
        : `${duplicateSupervisorEmails.length} duplicate supervisor email(s) found`,
      details: duplicateSupervisorEmails
    });

    const errorCount = checks.filter(c => c.status === 'ERROR').length;
    const warnCount = checks.filter(c => c.status === 'WARN').length;
    const overallStatus = errorCount > 0 ? 'ISSUES' : (warnCount > 0 ? 'WARNINGS' : 'HEALTHY');
    const severityStatus = errorCount > 0 ? 'ERROR' : (warnCount > 0 ? 'WARN' : 'HEALTHY');
    const checkedAt = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');

    return {
      checkedAt: checkedAt,
      status: overallStatus,
      overallStatus: severityStatus,
      errorCount: errorCount,
      warningCount: warnCount,
      counts: {
        projects: Object.keys(activeProjectMap).length,
        scheduleSlots: schedRows.length,
        queueRows: queueRows.length,
        inventoryItems: Math.max(0, invRows.length - 1)
      },
      checks: checks
    };
}

/**
 * Universal RPC: Self-contained internal cross-sheet health audit strictly between Student & Backend Workbooks.
 * NEVER checks external databases or external APIs. Staff RBAC enforced.
 * @returns {Object} Result<T> envelope
 */
function apiRunInternalSheetAudit() {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    const auditData = runInternalSheetAuditCore_();
    recordUsageStat_('INTERNAL_SHEET_AUDIT', 'StealthAdminGateway', `${auditData.status} (${auditData.errorCount} err / ${auditData.warningCount} warn)`, roleInfo.role, email);
    return {
      data: auditData,
      message: `Internal sheet audit completed (${auditData.status})`
    };
  });
}

/**
 * Managed Daily Trigger Handler (03:00 AM, v3.5.0): Runs internal cross-sheet health audit
 * and posts a Google Chat cardsV2 alert ONLY when overallStatus is WARN or ERROR (silent on HEALTHY).
 * Guarded by a daily ScriptProperties marker against duplicate trigger fires.
/**
 * Internal nightly self-audit runner (supports optional force bypass for Admin/internal callers only).
 * @param {{ force?: boolean }} [opts]
 * @returns {{ ok: boolean, skipped?: boolean, overallStatus?: string, alerted: boolean }}
 */
function runNightlySelfAuditCore_(opts) {
  const force = Boolean(opts && opts.force);
  const todayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const props = PropertiesService.getScriptProperties();
  const markerKey = 'LAST_NIGHTLY_AUDIT_DATE';
  if (!force && String(props.getProperty(markerKey) || '').trim() === todayStr) {
    return { ok: true, skipped: true, alerted: false };
  }

  const audit = runInternalSheetAuditCore_();
  props.setProperty(markerKey, todayStr);

  const status = String(audit.overallStatus || 'HEALTHY').toUpperCase();
  let alerted = false;
  if (status === 'WARN' || status === 'ERROR') {
    const flagged = (audit.checks || []).filter(c => c && (c.status === 'WARN' || c.status === 'ERROR'));
    const issueSummary = flagged.map(c => `${c.area || c.label || c.id}: ${c.summary || c.detail || c.status}`).join(' | ') || `${status} detected`;
    const ts = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
    const escHtml = (typeof escapeEmailHtml_ === 'function')
      ? escapeEmailHtml_
      : (v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));
    const safeStatus = escHtml(status);
    const safeIssueSummary = escHtml(issueSummary);
    const tpl = typeof resolveMessageTemplate_ === 'function'
      ? resolveMessageTemplate_('CHAT_NIGHTLY_AUDIT_ALERT', {
          overallStatus: status,
          issueSummary: issueSummary,
          timestamp: ts
        }, { escapeHtml: true })
      : {
          titleOrSubject: `Nightly Sheet Audit Alert: ${status}`,
          body: `Automated nightly sheet audit detected ${safeStatus} at ${ts}: ${safeIssueSummary}`
        };
    const cfg = getConfigMap_();
    const portalUrl = typeof getPortalWebAppUrl_ === 'function' ? getPortalWebAppUrl_(cfg) : '';
    if (typeof sendTaltGoogleChatCard_ === 'function') {
      sendTaltGoogleChatCard_({
        cardId: `nightly-audit-${todayStr}`,
        title: tpl.titleOrSubject || `Nightly Sheet Audit Alert: ${status}`,
        subtitle: `Lab Oops OS • ${ECOSYSTEM_CONFIG.APP_VERSION} • ${ts}`,
        paragraphs: [
          `<b>Status:</b> ${safeStatus}`,
          `<b>Flagged Checks:</b> ${flagged.length}`,
          `<b>Details:</b> ${tpl.body}`
        ],
        buttons: portalUrl ? [{ label: 'Open Lab Portal', url: portalUrl }] : []
      }, cfg);
      alerted = true;
    }
  }

  try {
    recordUsageStat_('NIGHTLY_SELF_AUDIT', 'Trigger', `Status: ${status}, Alerted: ${alerted}`, 'Admin', getTriggerActorEmail_());
  } catch (e) {}

  return {
    ok: true,
    overallStatus: status,
    alerted: alerted
  };
}

/**
 * Daily 03:00 managed trigger entrypoint: ignores untrusted external arguments (no public force bypass),
 * enforces a 30s ScriptCache throttle against console spam, and enforces daily LAST_NIGHTLY_AUDIT_DATE dedupe.
 * @returns {{ ok: boolean, skipped?: boolean, throttled?: boolean, overallStatus?: string, alerted: boolean }}
 */
function runNightlySelfAudit() {
  requireTriggerOrStaffCaller_();
  const todayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const props = PropertiesService.getScriptProperties();
  if (String(props.getProperty('LAST_NIGHTLY_AUDIT_DATE') || '').trim() === todayStr) {
    return { ok: true, skipped: true, alerted: false };
  }
  try {
    const cache = CacheService.getScriptCache();
    const throttleKey = 'THROTTLE_NIGHTLY_AUDIT';
    if (cache && cache.get(throttleKey)) {
      return { ok: true, skipped: true, throttled: true, alerted: false };
    }
    if (cache) cache.put(throttleKey, '1', 30);
  } catch (e) {}
  return runNightlySelfAuditCore_({ force: false });
}

/**
 * Builds O(1) Set lookup indexes for matching Queue project names against a projects array.
 * @param {Array<Object>} projects
 * @returns {{ idSet: Set<string>, nameSet: Set<string> }}
 */
function buildProjectLookupIndex_(projects) {
  const idSet = new Set();
  const nameSet = new Set();
  (projects || []).forEach(p => {
    if (p && p.projectId) idSet.add(String(p.projectId).trim());
    if (p && p.name) nameSet.add(String(p.name).trim());
  });
  return { idSet, nameSet };
}

/**
 * Checks if a Queue row projectName belongs to the pre-indexed project lookup Sets.
 * @param {string} projectName
 * @param {{ idSet: Set<string>, nameSet: Set<string> }} index
 * @returns {boolean}
 */
function matchesProjectLookup_(projectName, index) {
  const raw = String(projectName || '').trim();
  if (!raw || !index) return false;
  if (index.nameSet.has(raw)) return true;
  const colonIdx = raw.indexOf(':');
  if (colonIdx > 0) {
    const prefixId = raw.slice(0, colonIdx).trim();
    if (index.idSet.has(prefixId)) return true;
  }
  return false;
}

/**
 * Universal RPC: Loads initial application state with Config parameters & fail-closed RBAC identity.
 * Staff (TA/LabTech/Admin) receive full operational data; Teacher/HoD receive read-only Observer visibility.
 * Supports optional date-windowing and pagination for Queue and Logs payloads.
 * @param {Object} [opts]
 * @returns {Object} Result<T> envelope
 */
function apiGetInitialAppData(opts) {
  return executeRpc_(() => {
    const queryOpts = (opts && typeof opts === 'object') ? opts : {};
    const userEmail = getActiveUserEmailOrThrow_();
    const cfg = getConfigMap_();
    const roleInfo = resolveUserRoleAndSupervisors_(userEmail);
    const hasQueueVisibility = Boolean(roleInfo.isStaff || roleInfo.isObserver);
    const matchedProjects = (roleInfo.isObserver && !roleInfo.isStaff)
      ? []
      : getMatchedProjects_(userEmail, roleInfo.isStaff);
    const projectLookup = buildProjectLookupIndex_(matchedProjects);

    const studentSS = getStudentSS_();
    const backendSS = getBackendSS_();

    const schedSheet = studentSS.getSheetByName('Schedule');
    const queueSheet = backendSS.getSheetByName('Queue');
    const logsSheet = backendSS.getSheetByName('Logs');

    const { dateMetaMap, sortedDates: allSchoolDates } = extractScheduleDateMeta_(schedSheet);
    const todayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
    // ADR-0003 / v3.7.1b: apiGetInitialAppData() is strictly read-only; stale clarification expiry runs from scheduled triggers only.
    const queueReadCols = getQueueReadWidth_(queueSheet);
    const queueData = (queueSheet && queueSheet.getLastRow() > 0)
      ? queueSheet.getRange(1, 1, queueSheet.getLastRow(), queueReadCols).getValues().slice(1)
      : [];

    const sortedFutureDates = allSchoolDates.filter(d => d >= todayStr);

    // Config-driven Advance Lead Time Rule
    const minAdvanceDays = Number(cfg.MIN_ADVANCE_BOOKING_DAYS) || 0;
    const isLeadTimeLockEnabled = cfg.ENABLE_ADVANCE_LEAD_TIME_LOCK !== false;

    const studentBookableDates = (!isLeadTimeLockEnabled || minAdvanceDays <= 0)
      ? sortedFutureDates
      : sortedFutureDates.filter(d => d > todayStr).slice(minAdvanceDays);

    const dateFrom = String(queryOpts.dateFrom || '').trim();
    const dateTo = String(queryOpts.dateTo || '').trim();
    const queuePage = Math.max(1, Number(queryOpts.queuePage) || 1);
    const queuePageSize = Number(queryOpts.queuePageSize) > 0 ? Math.min(500, Number(queryOpts.queuePageSize)) : 0;
    const logsLimit = Number(queryOpts.logsLimit) > 0 ? Math.min(1000, Number(queryOpts.logsLimit)) : 200;

    const activeBookings = [];
    const ownerBookingIds = new Set();
    const allQueueRecordsUnpaged = [];
    const pendingQueue = [];
    const myBookings = [];

    queueData.forEach((r, idx) => {
      const rec = parseQueueRow_(r, idx + 2);
      const isBlk = isLabClassBlock_(rec);
      if (rec.status === 'NEEDS CLARIFICATION' && rec.date && rec.date < todayStr && !isBlk) {
        rec.status = 'EXPIRED';
      }
      const isOwnerProject = roleInfo.isObserver
        ? false
        : matchesProjectLookup_(rec.projectName, projectLookup);
      if (isOwnerProject && !isBlk) {
        myBookings.push(rec);
        if (rec.bookingId) ownerBookingIds.add(rec.bookingId);
      }

      if (!['REJECTED', 'EXPIRED'].includes(rec.status)) {
        let publicItem;
        if (hasQueueVisibility || isOwnerProject) {
          publicItem = {
            rowNum: rec.rowNum,
            bookingId: rec.bookingId,
            timestamp: rec.timestamp,
            updatedAt: rec.updatedAt,
            revision: rec.revision,
            date: rec.date,
            period: rec.period,
            projectName: rec.projectName,
            grade: rec.grade,
            members: rec.members,
            memberEmails: rec.memberEmails,
            teacher: rec.teacher,
            labRoom: rec.labRoom,
            supervisor: rec.supervisor,
            status: rec.status,
            docUrl: rec.docUrl,
            feedback: rec.feedback,
            tabTitle: rec.tabTitle,
            subject: rec.subject,
            openSlots: rec.openSlots,
            equipment: rec.equipment,
            chemicals: rec.chemicals,
            procedure: rec.procedure,
            wasteDisposal: rec.wasteDisposal,
            notes: rec.notes,
            clarificationLog: rec.clarificationLog,
            riskAssessment: rec.riskAssessment,
            sourceBookingId: rec.sourceBookingId,
            syncStatus: rec.syncStatus
          };
        } else {
          publicItem = {
            bookingId: rec.bookingId,
            date: rec.date,
            period: rec.period,
            projectName: rec.projectName,
            status: rec.status,
            labRoom: rec.labRoom
          };
          if (isBlk && rec.openSlots !== null && rec.openSlots !== undefined) {
            publicItem.openSlots = rec.openSlots;
          }
        }
        activeBookings.push(publicItem);
      }
      if (hasQueueVisibility) {
        const inDateWindow = (!dateFrom || !rec.date || rec.date >= dateFrom) && (!dateTo || !rec.date || rec.date <= dateTo);
        if (inDateWindow) {
          allQueueRecordsUnpaged.push(rec);
        }
        if (rec.status === 'PENDING') {
          pendingQueue.push(rec);
        }
      }
    });

    const totalQueueCount = allQueueRecordsUnpaged.length;
    const allQueueRecords = queuePageSize > 0
      ? allQueueRecordsUnpaged.slice((queuePage - 1) * queuePageSize, queuePage * queuePageSize)
      : allQueueRecordsUnpaged;

    let auditLogs = [];
    let auditLogsTotal = 0;
    if (hasQueueVisibility && logsSheet && logsSheet.getLastRow() > 1) {
      const logRows = logsSheet.getDataRange().getValues().slice(1);
      auditLogsTotal = logRows.length;
      const startIdx = Math.max(0, logRows.length - logsLimit);
      auditLogs = logRows.slice(startIdx).map(r => {
        const logDate = formatCellDateIso_(r[3]);
        const logPeriod = String(r[4] || '').trim();
        const logBookingId = String(r[2] || '').trim();
        return {
          logTimestamp: r[0] instanceof Date ? Utilities.formatDate(r[0], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm') : String(r[0] || ''),
          reviewer: String(r[1] || '').trim(),
          bookingId: logBookingId,
          date: logDate,
          period: logPeriod,
          projectName: String(r[5] || '').trim(),
          action: String(r[6] || '').trim(),
          room: String(r[7] || '').trim(),
          supervisor: String(r[8] || '').trim(),
          feedback: String(r[9] || '').trim(),
          docUrl: String(r[10] || '').trim(),
          tabTitle: String(r[11] || '').trim() ||
            (logBookingId && !logBookingId.startsWith('BLK-') && logDate && logPeriod ? formatBookingTabTitle_(logDate, logPeriod) : '')
        };
      }).reverse();
    }

    const rawInventory = getLabInventoryList_(studentSS);
    const inventory = roleInfo.isStaff
      ? rawInventory
      : rawInventory.map(item => Object.assign({}, item, {
        stockConcValue: null,
        stockConcUnit: ''
      }));
    const chemicalPrepLogs = roleInfo.isStaff ? readChemicalPrepLogs_(backendSS) : [];
    const bookingOpsMap = (typeof readBookingOpsMap_ === 'function') ? readBookingOpsMap_(backendSS) : {};
    const attachBookingOps_ = (list, mode) => {
      if (!Array.isArray(list)) return;
      list.forEach(item => {
        if (!item || !item.bookingId) return;
        const ops = bookingOpsMap[item.bookingId];
        if (!ops) return;
        if (mode === 'staff') {
          item.opsChecklist = ops.checklist;
          item.incidentNote = ops.incidentNote;
          item.sessionGroup = ops.sessionGroup;
          item.overnightHold = ops.overnightHold;
          item.prepAssignee = ops.prepAssignee || '';
          item.prepAckBy = ops.prepAckBy || '';
          item.prepAckAt = ops.prepAckAt || '';
          item.superviseAckBy = ops.superviseAckBy || '';
          item.superviseAckAt = ops.superviseAckAt || '';
        } else if (mode === 'owner') {
          item.sessionGroup = ops.sessionGroup;
          item.overnightHold = ops.overnightHold;
        }
      });
    };
    if (roleInfo.isStaff) {
      attachBookingOps_(allQueueRecords, 'staff');
      attachBookingOps_(pendingQueue, 'staff');
      attachBookingOps_(myBookings, 'staff');
      attachBookingOps_(activeBookings, 'staff');
    } else if (roleInfo.isObserver) {
      attachBookingOps_(allQueueRecords, 'owner');
      attachBookingOps_(activeBookings, 'owner');
    } else {
      attachBookingOps_(myBookings, 'owner');
      // S2 invariant: NEVER attach BookingOps fields onto redacted non-owner student activeBookings
      attachBookingOps_(activeBookings.filter(item => item && ownerBookingIds.has(item.bookingId)), 'owner');
    }

    const projectTemplates = [];
    try {
      const tplSheet = backendSS.getSheetByName('BookingTemplates');
      if (tplSheet && tplSheet.getLastRow() >= 2) {
        const allowedProjKeys = new Set(matchedProjects.map(p => String(p.projectId || '').trim()));
        const tplRows = tplSheet.getRange(2, 1, tplSheet.getLastRow() - 1, 9).getValues();
        tplRows.forEach(r => {
          const tid = String(r[0] || '').trim();
          const pKey = String(r[1] || '').trim();
          const owner = String(r[3] || '').trim().toLowerCase();
          if (!tid) return;
          if (!roleInfo.isStaff && !allowedProjKeys.has(pKey) && owner !== userEmail.toLowerCase()) return;
          projectTemplates.push({
            templateId: tid,
            projectKey: pKey,
            templateName: String(r[2] || '').trim(),
            ownerEmail: owner,
            equipment: parseJsonSafe_(r[4], []),
            chemicals: parseJsonSafe_(r[5], []),
            procedure: String(r[6] || ''),
            wasteDisposalItems: parseJsonSafe_(r[7], []),
            updatedAt: String(r[8] || '')
          });
        });
      }
    } catch (tplErr) {}

    const tutorialStatus = getUserTutorialStatus_(userEmail);
    recordUsageStat_('VIEW_APP', 'WeeklyView', `${matchedProjects.length} projects visible`, roleInfo.role, userEmail);

    const roomsList = Array.isArray(cfg.LAB_ROOMS) && cfg.LAB_ROOMS.length ? cfg.LAB_ROOMS : ECOSYSTEM_CONFIG.LAB_ROOMS;
    const subjectsList = Array.isArray(cfg.LAB_CLASS_SUBJECTS) && cfg.LAB_CLASS_SUBJECTS.length ? cfg.LAB_CLASS_SUBJECTS : ECOSYSTEM_CONFIG.LAB_CLASS_SUBJECTS;
    const taltRadioList = Array.isArray(cfg.TALT_RADIO_ORDER) && cfg.TALT_RADIO_ORDER.length ? cfg.TALT_RADIO_ORDER : ECOSYSTEM_CONFIG.TALT_RADIO_ORDER;

    const uiMessages = typeof resolveMessageTemplate_ === 'function' ? {
      noProjectNotice: resolveMessageTemplate_('WEBAPP_NO_PROJECT_NOTICE', {
        supportEmail: cfg.SUPPORT_CONTACT_EMAIL || 'Science Lab staff'
      }, { escapeHtml: false }).body,
      studentHeaderSubtext: resolveMessageTemplate_('WEBAPP_STUDENT_HEADER_SUBTEXT', {
        minDays: String(minAdvanceDays)
      }, { escapeHtml: false }).body
    } : {};

    const dataPayload = {
      userEmail: userEmail,
      isStaff: roleInfo.isStaff,
      isAdmin: String(roleInfo.role || '').trim().toUpperCase() === 'ADMIN',
      isTalt: roleInfo.isStaff,
      isObserver: roleInfo.isObserver,
      isStudent: roleInfo.isStudent,
      canBook: !roleInfo.isObserver,
      canReview: roleInfo.isStaff,
      userRoleLabel: roleInfo.role,
      uiMessages: uiMessages,
      tutorialStatus: tutorialStatus,
      todayStr: todayStr,
      minAdvanceDays: minAdvanceDays,
      isLeadTimeLockEnabled: isLeadTimeLockEnabled,
      projects: matchedProjects,
      dateMetaMap: dateMetaMap,
      allSchoolDates: allSchoolDates,
      sortedDates: sortedFutureDates,
      bookableDates: roleInfo.isObserver ? [] : studentBookableDates,
      taltBookableDates: roleInfo.isStaff ? sortedFutureDates : [],
      activeBookings: activeBookings,
      myBookings: myBookings,
      allQueueRecords: allQueueRecords,
      queueTotalCount: totalQueueCount,
      queuePage: queuePage,
      queuePageSize: queuePageSize,
      pendingQueue: pendingQueue,
      clarificationCount: hasQueueVisibility ? allQueueRecordsUnpaged.filter(x => x.status === 'NEEDS CLARIFICATION').length : 0,
      auditLogs: auditLogs,
      auditLogsTotal: auditLogsTotal,
      hasMoreAuditLogs: auditLogsTotal > auditLogs.length,
      chemicalPrepLogs: chemicalPrepLogs,
      projectTemplates: projectTemplates,
      volumetricFlaskSizes: ECOSYSTEM_CONFIG.VOLUMETRIC_FLASK_SIZES,
      supervisors: roleInfo.isStaff
        ? roleInfo.supervisors
        : (roleInfo.supervisors || []).map(s => ({
            name: s.name,
            title: s.title,
            displayName: s.displayName,
            role: s.role
          })),
      inventory: inventory,
      rooms: roomsList,
      maxProjectsPerRoom: Number(cfg.MAX_PROJECTS_PER_ROOM) || 3,
      labClassSubjects: subjectsList,
      riskTopics: ECOSYSTEM_CONFIG.RISK_TOPICS,
      periodLunchLabels: ECOSYSTEM_CONFIG.PERIOD_LUNCH_LABELS,
      itemAvailabilityLabels: ECOSYSTEM_CONFIG.ITEM_AVAILABILITY_LABELS,
      webAppUrl: getPortalWebAppUrl_(cfg),
      supportEmail: String(cfg.SUPPORT_CONTACT_EMAIL || '').trim(),
      appVersion: ECOSYSTEM_CONFIG.APP_VERSION
    };
    if (roleInfo.isStaff) {
      dataPayload.taltRadioOrder = taltRadioList;
    }

    return { data: dataPayload, message: 'Loaded initial app state' };
  }, false);
}

/**
 * Fire-and-forget RPC: Kicks the Outbox worker immediately after a booking/clarification write
 * so students & staff do not need to wait for the 1-minute managed trigger tick.
 * @returns {Object} Result<T> envelope
 */
function apiKickOutbox() {
  return executeRpc_(() => {
    const userEmail = getActiveUserEmailOrThrow_();
    try {
      const cache = CacheService.getScriptCache();
      if (cache) {
        const userKey = `KICK_OUTBOX_USER_${userEmail}`;
        const globalKey = 'KICK_OUTBOX_GLOBAL';
        if (cache.get(userKey) || cache.get(globalKey)) {
          return {
            data: { processed: 0, done: 0, failed: 0, dead: 0, throttled: true },
            message: 'Outbox drain throttled.'
          };
        }
        cache.put(userKey, '1', 15);
        cache.put(globalKey, '1', 10);
      }
    } catch (e) {}
    const res = drainOutbox_(5);
    return { data: res, message: `Outbox drained (${res.done} done, ${res.failed} failed)` };
  }, false);
}

/**
 * Staff RPC: Manually retries a failed or pending Google Doc sync for a specific booking.
 * Resets SyncStatus to DOC:PENDING, enqueues DOC_CREATE or DOC_SYNC, and immediately kicks drainOutbox().
 * @param {{ bookingId?: string, rowNum?: number }} payload
 * @returns {Object} Result<T> envelope
 */
function apiRetryBookingSync(payload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    const targetId = String((payload && payload.bookingId) || '').trim();
    if (!targetId) {
      throw new Error('VALIDATION_ERROR: bookingId is required to retry Doc sync');
    }
    const backendSS = getBackendSS_();
    const jobInfo = withScriptLock_(15000, () => {
      const queueSheet = backendSS.getSheetByName('Queue');
      const rec = findQueueRowByBookingId_(queueSheet, targetId);
      if (!rec) throw new Error('OUTBOX_BOOKING_NOT_FOUND: Booking not found in Queue');
      if (isLabClassBlock_(rec)) {
        throw new Error('VALIDATION_ERROR: Lab Class blocks do not use Google Doc tabs');
      }
      const hasTab = Boolean(rec.docUrl && rec.docUrl.includes('tab='));
      const jobType = hasTab ? 'DOC_SYNC' : 'DOC_CREATE';
      queueSheet.getRange(rec.rowNum, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:PENDING');
      const enq = enqueueOutboxJob_(backendSS, {
        bookingId: rec.bookingId,
        jobType: jobType,
        dedupeKey: ''
      });
      SpreadsheetApp.flush();
      return { bookingId: rec.bookingId, jobType: jobType, jobId: enq.jobId };
    });

    const drainRes = drainOutbox_(3);
    const refreshed = findQueueRowByBookingId_(backendSS.getSheetByName('Queue'), targetId);
    recordUsageStat_('RETRY_SYNC', 'BookingLogs', `${targetId} (${jobInfo.jobType})`, roleInfo.role, email);
    return {
      data: {
        bookingId: targetId,
        jobType: jobInfo.jobType,
        syncStatus: refreshed ? refreshed.syncStatus : 'DOC:PENDING',
        docUrl: refreshed ? refreshed.docUrl : '',
        drain: drainRes
      },
      message: refreshed && refreshed.syncStatus === 'DOC:OK'
        ? `Google Doc sync succeeded for ${targetId}`
        : `Retry queued for ${targetId} (${refreshed ? refreshed.syncStatus : 'DOC:PENDING'})`
    };
  });
}

/**
 * Reads recorded stock preparation batches from Backend!ChemicalPrepLog (reversed chronological).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @returns {Array<Object>}
 */
function readChemicalPrepLogs_(backendSS) {
  const sheet = backendSS ? backendSS.getSheetByName('ChemicalPrepLog') : null;
  if (!sheet || sheet.getLastRow() < 2) return [];
  const rows = sheet.getDataRange().getValues().slice(1);
  return rows.map((r, idx) => {
    const preparedAt = r[1] instanceof Date
      ? Utilities.formatDate(r[1], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm')
      : String(r[1] || '').trim();
    const rawStatus = String(r[14] || '').trim().toUpperCase();
    const status = (rawStatus === 'COMPLETED' || rawStatus === 'CANCELLED' || rawStatus === 'PLANNED')
      ? rawStatus
      : 'PLANNED';
    const completedAt = r[16] instanceof Date
      ? Utilities.formatDate(r[16], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm')
      : String(r[16] || '').trim();
    const updatedAt = r[17] instanceof Date
      ? Utilities.formatDate(r[17], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm')
      : (String(r[17] || '').trim() || preparedAt);
    return {
      rowNum: idx + 2,
      batchId: String(r[0] || '').trim(),
      preparedAt: preparedAt,
      preparedBy: String(r[2] || '').trim(),
      chemicalName: String(r[3] || '').trim(),
      formula: String(r[4] || '').trim(),
      cabinetType: String(r[5] || '').trim(),
      targetMaxConc: String(r[6] || '').trim(),
      totalUsageMl: Number(r[7]) || 0,
      flaskSplit: String(r[8] || '').trim(),
      totalPreparedMl: Number(r[9]) || 0,
      soluteUsedText: String(r[10] || '').trim(),
      remainingMl: Number(r[11]) || 0,
      prepNote: String(r[12] || '').trim(),
      includedRequests: parseJsonSafe_(r[13], []),
      status: status,
      completedBy: String(r[15] || '').trim(),
      completedAt: completedAt,
      updatedAt: updatedAt
    };
  }).filter(b => b.batchId).reverse();
}

/**
 * Universal RPC: Persists per-user onboarding tutorial completion / skip / reset
 * inside Backend!TutorialStatus and logs telemetry to Backend!Stats.
 * @param {{ track?: string, action?: string }} trackPayload
 * @returns {Object} Result<T> envelope
 */
function apiMarkTutorialStatus(trackPayload) {
  return executeRpc_(() => {
    const userEmail = getActiveUserEmailOrThrow_();
    const roleInfo = resolveUserRoleAndSupervisors_(userEmail);
    const track = String((trackPayload && trackPayload.track) || '').trim().toLowerCase();
    const action = String((trackPayload && trackPayload.action) || 'COMPLETED').trim().toUpperCase();

    if (!['COMPLETED', 'SKIPPED', 'RESET'].includes(action)) {
      throw new Error('VALIDATION_ERROR: Invalid tutorial action');
    }
    const allowedTracks = action === 'RESET' ? ['student', 'teacher', 'staff', 'all'] : ['student', 'teacher', 'staff'];
    if (!allowedTracks.includes(track)) {
      throw new Error('VALIDATION_ERROR: Invalid tutorial track');
    }
    if (track === 'staff' && !roleInfo.isStaff) {
      throw new Error('AUTH_DENIED: Staff role required for Staff tutorial track');
    }
    if (track === 'teacher' && !roleInfo.isStaff && !roleInfo.isObserver) {
      throw new Error('AUTH_DENIED: Teacher/HoD or Staff role required for Teacher tutorial track');
    }

    const updated = withScriptLock_(15000, () => {
      const nextState = setUserTutorialStatus_(userEmail, roleInfo.role, track, action);
      recordUsageStat_(`TUTORIAL_${action}`, 'OnboardingTutorial', `Track: ${track}`, roleInfo.role, userEmail);
      return nextState;
    });

    return { data: updated, message: 'Tutorial status updated' };
  });
}

/**
 * Universal RPC: Real-time stock for a slot (Authenticated)
 * @param {string} dateStr
 * @param {string} period
 * @returns {Object} Result<T> envelope
 */
function apiGetAvailableStockForSlot(dateStr, period, excludeRowNum) {
  return executeRpc_(() => {
    const userEmail = getActiveUserEmailOrThrow_();
    let validatedExcludeRow;
    const exclNum = Number(excludeRowNum);
    if (excludeRowNum !== undefined && excludeRowNum !== null && excludeRowNum !== '' && Number.isInteger(exclNum) && exclNum >= 2) {
      const roleInfo = resolveUserRoleAndSupervisors_(userEmail);
      if (roleInfo.isStaff) {
        validatedExcludeRow = exclNum;
      } else {
        const matchedProjects = getMatchedProjects_(userEmail, false);
        const backendSS = getBackendSS_();
        const queueSheet = backendSS ? backendSS.getSheetByName('Queue') : null;
        if (queueSheet && exclNum <= queueSheet.getLastRow()) {
          try {
            const rowBookingId = String(queueSheet.getRange(exclNum, QUEUE_COL.IDX.BOOKING_ID + 1, 1, 1).getValues()[0][0] || '').trim();
            loadOwnedBookingRow_(queueSheet, exclNum, matchedProjects, false, 'view', rowBookingId);
            validatedExcludeRow = exclNum;
          } catch (ownErr) {
            validatedExcludeRow = undefined;
          }
        }
      }
    }
    const stock = getAvailableStockForSlot_(String(dateStr || '').trim(), String(period || '').trim(), validatedExcludeRow);
    return { data: stock, message: 'Stock retrieved' };
  });
}

const ADMIN_DATA_CATEGORIES_ = [
  'student_bookings', 'lab_classes', 'chemical_prep',
  'audit_logs', 'inventory', 'projects', 'schedule_temp'
];

function serializeAdminExportCategory_(category) {
  const cat = String(category || '').trim();
  if (!ADMIN_DATA_CATEGORIES_.includes(cat)) {
    throw new Error('VALIDATION_ERROR: Unsupported export category: ' + cat);
  }
  const backendSS = getBackendSS_();
  const studentSS = getStudentSS_();
  let records = [];

  if (cat === 'student_bookings' || cat === 'lab_classes') {
    const qSheet = backendSS.getSheetByName('Queue');
    if (qSheet && qSheet.getLastRow() >= 2) {
      const width = getQueueReadWidth_(qSheet);
      const rows = qSheet.getRange(2, 1, qSheet.getLastRow() - 1, width).getValues();
      records = rows
        .map((r, i) => parseQueueRow_(r, i + 2))
        .filter(rec => cat === 'lab_classes'
          ? String(rec.bookingId || '').startsWith('BLK-')
          : !String(rec.bookingId || '').startsWith('BLK-'));
    }
  } else if (cat === 'chemical_prep') {
    records = readChemicalPrepLogs_(backendSS).slice().reverse();
  } else if (cat === 'audit_logs') {
    const lSheet = backendSS.getSheetByName('Logs');
    if (lSheet && lSheet.getLastRow() >= 2) {
      records = lSheet.getDataRange().getValues().slice(1).map(r => ({
        logTimestamp: r[0] instanceof Date ? Utilities.formatDate(r[0], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm') : String(r[0] || ''),
        reviewer: String(r[1] || '').trim(),
        bookingId: String(r[2] || '').trim(),
        date: formatCellDateIso_(r[3]),
        period: String(r[4] || '').trim(),
        projectName: String(r[5] || '').trim(),
        action: String(r[6] || '').trim(),
        room: String(r[7] || '').trim(),
        supervisor: String(r[8] || '').trim(),
        feedback: String(r[9] || '').trim(),
        docUrl: String(r[10] || '').trim(),
        tabTitle: String(r[11] || '').trim()
      }));
    }
  } else if (cat === 'inventory') {
    records = getLabInventoryList_(studentSS);
  } else if (cat === 'projects') {
    const pSheet = studentSS.getSheetByName('Projects');
    if (pSheet && pSheet.getLastRow() >= 2) {
      const vals = pSheet.getDataRange().getValues();
      const headers = vals[0].map(h => String(h || '').trim());
      records = vals.slice(1).filter(r => r.some(c => String(c || '').trim() !== '')).map(r => {
        const obj = {};
        headers.forEach((h, i) => { if (h) obj[h] = r[i]; });
        return obj;
      });
    }
  } else if (cat === 'schedule_temp') {
    const tSheet = studentSS.getSheetByName('Temp');
    if (tSheet && tSheet.getLastRow() >= 2) {
      records = tSheet.getDataRange().getValues().slice(1)
        .filter(r => String(r[0] || '').trim() !== '')
        .map(r => ({
          date: formatCellDateIso_(r[0]),
          dayType: String(r[1] || '').trim(),
          bellSchedule: String(r[2] || '').trim()
        }));
    }
  }

  return {
    schemaVersion: ECOSYSTEM_CONFIG.APP_VERSION,
    exportedAt: Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX"),
    category: cat,
    recordCount: records.length,
    records: records
  };
}

function evaluateAdminImportCategory_(category, rawJsonText) {
  const cat = String(category || '').trim();
  if (!ADMIN_DATA_CATEGORIES_.includes(cat)) {
    throw new Error('VALIDATION_ERROR: Unsupported import category: ' + cat);
  }
  let parsed = null;
  try {
    parsed = typeof rawJsonText === 'string' ? JSON.parse(rawJsonText) : rawJsonText;
  } catch (e) {
    throw new Error('VALIDATION_ERROR: Invalid JSON file content');
  }
  const records = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.records) ? parsed.records : null);
  if (!records) {
    throw new Error('VALIDATION_ERROR: JSON must be an array or an object with a records[] array');
  }
  if (parsed && parsed.category && String(parsed.category).trim() !== cat) {
    throw new Error(`VALIDATION_ERROR: File category "${parsed.category}" does not match selected category "${cat}"`);
  }

  const backendSS = getBackendSS_();
  const studentSS = getStudentSS_();
  const existingKeys = new Set();

  if (cat === 'student_bookings' || cat === 'lab_classes') {
    const qSheet = backendSS.getSheetByName('Queue');
    if (qSheet && qSheet.getLastRow() >= 2) {
      qSheet.getRange(2, 1, qSheet.getLastRow() - 1, 1).getValues().forEach(r => {
        const k = String(r[0] || '').trim();
        if (k) existingKeys.add(k);
      });
    }
  } else if (cat === 'chemical_prep') {
    readChemicalPrepLogs_(backendSS).forEach(b => { if (b.batchId) existingKeys.add(b.batchId); });
  } else if (cat === 'audit_logs') {
    const lSheet = backendSS.getSheetByName('Logs');
    if (lSheet && lSheet.getLastRow() >= 2) {
      lSheet.getDataRange().getValues().slice(1).forEach(r => {
        const ts = r[0] instanceof Date ? Utilities.formatDate(r[0], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm') : String(r[0] || '');
        existingKeys.add(`${ts}|${String(r[2] || '').trim()}|${String(r[6] || '').trim()}`);
      });
    }
  } else if (cat === 'inventory') {
    getLabInventoryList_(studentSS).forEach(it => {
      if (it.name) existingKeys.add(String(it.name).trim().toLowerCase());
    });
  } else if (cat === 'projects') {
    const pSheet = studentSS.getSheetByName('Projects');
    if (pSheet && pSheet.getLastRow() >= 2) {
      const vals = pSheet.getDataRange().getValues();
      const idx = vals[0].findIndex(h => String(h || '').toLowerCase().includes('project id'));
      if (idx >= 0) {
        vals.slice(1).forEach(r => {
          const id = String(r[idx] || '').trim();
          if (id) existingKeys.add(id);
        });
      }
    }
  } else if (cat === 'schedule_temp') {
    const tSheet = studentSS.getSheetByName('Temp');
    if (tSheet && tSheet.getLastRow() >= 2) {
      tSheet.getDataRange().getValues().slice(1).forEach(r => {
        const d = formatCellDateIso_(r[0]);
        if (d) existingKeys.add(d);
      });
    }
  }

  const toAdd = [];
  const skipped = [];
  const invalid = [];
  const batchSeenKeys = new Set();

  records.forEach((rec, idx) => {
    if (!rec || typeof rec !== 'object') {
      invalid.push({ index: idx, reason: 'Record must be a JSON object' });
      return;
    }
    let key = '';
    let valid = true;
    let reason = '';

    if (cat === 'student_bookings' || cat === 'lab_classes') {
      key = String(rec.bookingId || '').trim();
      const d = formatCellDateIso_(rec.date);
      const p = String(rec.period || '').trim();
      const proj = String(rec.projectName || '').trim();
      if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(d) || !p || !proj) {
        valid = false;
        reason = 'Missing bookingId, valid YYYY-MM-DD date, period, or projectName';
      } else if (cat === 'lab_classes' && !key.startsWith('BLK-')) {
        valid = false;
        reason = 'lab_classes records must start with BLK-';
      } else if (cat === 'student_bookings' && key.startsWith('BLK-')) {
        valid = false;
        reason = 'student_bookings cannot contain BLK- lab class records';
      }
    } else if (cat === 'chemical_prep') {
      key = String(rec.batchId || '').trim();
      if (!key || !String(rec.chemicalName || '').trim()) {
        valid = false;
        reason = 'Missing batchId or chemicalName';
      }
    } else if (cat === 'audit_logs') {
      const ts = String(rec.logTimestamp || '').trim();
      const bId = String(rec.bookingId || '').trim();
      const act = String(rec.action || '').trim();
      key = `${ts}|${bId}|${act}`;
      if (!bId || !act) {
        valid = false;
        reason = 'Missing bookingId or action';
      }
    } else if (cat === 'inventory') {
      key = String(rec.name || '').trim().toLowerCase();
      if (!key || !String(rec.category || '').trim()) {
        valid = false;
        reason = 'Missing item name or category';
      }
    } else if (cat === 'projects') {
      const pId = String(rec['Project ID'] || rec.projectId || '').trim();
      key = pId;
      if (!pId) {
        valid = false;
        reason = 'Missing Project ID';
      }
    } else if (cat === 'schedule_temp') {
      key = formatCellDateIso_(rec.date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !String(rec.dayType || '').trim()) {
        valid = false;
        reason = 'Missing valid YYYY-MM-DD date or dayType';
      }
    }

    if (!valid) {
      invalid.push({ index: idx, key: key || '-', reason: reason });
      return;
    }
    if (existingKeys.has(key) || batchSeenKeys.has(key)) {
      skipped.push(key);
      return;
    }
    batchSeenKeys.add(key);
    toAdd.push({ key: key, record: rec });
  });

  return { category: cat, toAdd, skipped, invalid };
}

/**
 * Admin-Only RPC: Exports a single data category as structured JSON (Admin RBAC + ephemeral Admin session token verified).
 * @param {string} adminToken
 * @param {string} category
 * @returns {Object} Result<T> envelope
 */
function apiAdminExportDataCategory(adminToken, category) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireAdminAccess_();
    verifyAdminSessionToken_(adminToken, email);
    const payload = serializeAdminExportCategory_(category);
    const stamp = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyyMMdd-HHmm');
    const fileName = `scifair_${payload.category}_${stamp}.json`;
    recordUsageStat_('ADMIN_EXPORT', 'StealthAdminGateway', `${payload.category}: ${payload.recordCount} row(s)`, roleInfo.role, email);
    return {
      data: {
        category: payload.category,
        fileName: fileName,
        recordCount: payload.recordCount,
        jsonText: JSON.stringify(payload, null, 2)
      },
      message: `Exported ${payload.recordCount} ${payload.category} record(s)`
    };
  });
}

/**
 * Admin-Only RPC: Dry-run validation & duplicate preview for missing-only JSON import (Admin RBAC + ephemeral Admin session token verified).
 * @param {string} adminToken
 * @param {string} category
 * @param {string} jsonText
 * @returns {Object} Result<T> envelope
 */
function apiAdminPreviewImportData(adminToken, category, jsonText) {
  return executeRpc_(() => {
    const { email } = requireAdminAccess_();
    verifyAdminSessionToken_(adminToken, email);
    const evalRes = evaluateAdminImportCategory_(category, jsonText);
    return {
      data: {
        category: evalRes.category,
        toAddCount: evalRes.toAdd.length,
        skippedCount: evalRes.skipped.length,
        invalidCount: evalRes.invalid.length,
        toAddKeys: evalRes.toAdd.slice(0, 20).map(x => x.key),
        skippedKeys: evalRes.skipped.slice(0, 20),
        invalidSamples: evalRes.invalid.slice(0, 20)
      },
      message: `Preview ready: ${evalRes.toAdd.length} to add, ${evalRes.skipped.length} duplicate(s) skipped, ${evalRes.invalid.length} invalid`
    };
  });
}

/**
 * Admin-Only RPC: Appends missing valid records only from JSON import without overwriting existing rows (Admin RBAC + ephemeral Admin session token verified + locked).
 * @param {string} adminToken
 * @param {string} category
 * @param {string} jsonText
 * @returns {Object} Result<T> envelope
 */
function apiAdminCommitImportData(adminToken, category, jsonText) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireAdminAccess_();
    verifyAdminSessionToken_(adminToken, email);

    return withScriptLock_(15000, () => {
      const evalRes = evaluateAdminImportCategory_(category, jsonText);
      const cat = evalRes.category;
      const backendSS = getBackendSS_();
      const studentSS = getStudentSS_();
      const sanitizeImportRow_ = row => row.map(v => (typeof v === 'string' ? sanitizeFormulaCell_(v) : v));
      let addedCount = 0;

      if (evalRes.toAdd.length > 0) {
        if (cat === 'student_bookings' || cat === 'lab_classes') {
          const qSheet = getValidatedQueueSheet_(backendSS);
          ensureBackendHeaders_(qSheet, BACKEND_QUEUE_HEADERS_);
          const allowedRooms = getActiveLabRooms_();
          const rebuildPairs = new Set();
          evalRes.toAdd.forEach(({ record: rec }) => {
            const d = formatCellDateIso_(rec.date);
            const p = String(rec.period || '').trim();
            const rawStatus = String(rec.status || (cat === 'lab_classes' ? 'UNAVAILABLE (Lab Class)' : 'PENDING')).trim();
            if (cat === 'student_bookings' && !ECOSYSTEM_CONFIG.QUEUE_STATUSES.includes(rawStatus)) {
              throw new Error(`VALIDATION_ERROR: Invalid booking import status "${rawStatus}".`);
            }
            const rawRoom = String(rec.labRoom || '').trim();
            if (rawRoom && allowedRooms.length > 0 && !allowedRooms.includes(rawRoom)) {
              throw new Error(`VALIDATION_ERROR: Invalid booking import lab room "${rawRoom}".`);
            }
            const rawDocUrl = String(rec.docUrl || '').trim();
            if (rawDocUrl && !/^https:\/\/docs\.google\.com\/document\/d\//i.test(rawDocUrl)) {
              throw new Error(`VALIDATION_ERROR: Invalid booking import Doc URL "${rawDocUrl}".`);
            }
            const qRow = buildQueueRowValues_({
              bookingId: String(rec.bookingId || '').trim(),
              timestamp: rec.timestamp || new Date(),
              date: d,
              period: p,
              projectName: String(rec.projectName || ''),
              grade: String(rec.grade || (cat === 'lab_classes' ? 'CLASS' : 'G10')).trim(),
              members: String(rec.members || ''),
              memberEmails: String(rec.memberEmails || ''),
              teacher: String(rec.teacher || ''),
              labRoom: rawRoom,
              supervisor: String(rec.supervisor || '').trim(),
              status: rawStatus,
              equipmentJson: JSON.stringify(Array.isArray(rec.equipment) ? rec.equipment : []),
              chemicalsJson: JSON.stringify(Array.isArray(rec.chemicals) ? rec.chemicals : []),
              docUrl: rawDocUrl,
              feedback: String(rec.feedback || ''),
              tabTitle: String(rec.tabTitle || '').trim(),
              procedure: String(rec.procedure || ''),
              wasteDisposal: String(rec.wasteDisposal || ''),
              notes: String(rec.notes || ''),
              clarificationLogJson: JSON.stringify(Array.isArray(rec.clarificationLog) ? rec.clarificationLog : []),
              subject: String(rec.subject || ''),
              riskAssessmentJson: JSON.stringify(Array.isArray(rec.riskAssessment) ? rec.riskAssessment : []),
              sourceBookingId: String(rec.sourceBookingId || '').trim(),
              openSlots: (rec.openSlots !== null && rec.openSlots !== undefined && Number(rec.openSlots) > 0) ? Number(rec.openSlots) : '',
              syncStatus: String(rec.syncStatus || '').trim()
            });
            qSheet.appendRow(sanitizeImportRow_(qRow));
            addedCount++;
            rebuildPairs.add(`${d}|${p}`);
          });
          const batchPairs = [];
          rebuildPairs.forEach(pair => {
            const parts = pair.split('|');
            batchPairs.push({ dateStr: parts[0], period: parts[1] });
          });
          rebuildScheduleSlotsBatch_(batchPairs);
        } else if (cat === 'chemical_prep') {
          const prepSheet = ensureChemicalPrepLogSheet_(backendSS);
          evalRes.toAdd.forEach(({ record: b }) => {
            const rawStatus = String(b.status || '').trim().toUpperCase();
            const safeStatus = ['PLANNED', 'COMPLETED', 'CANCELLED'].includes(rawStatus) ? rawStatus : 'PLANNED';
            prepSheet.appendRow(sanitizeImportRow_([
              String(b.batchId || ''), b.preparedAt || '', String(b.preparedBy || ''),
              String(b.chemicalName || ''), String(b.formula || ''),
              String(b.cabinetType || ''), String(b.targetMaxConc || ''), Number(b.totalUsageMl) || 0,
              String(b.flaskSplit || ''), Number(b.totalPreparedMl) || 0,
              String(b.soluteUsedText || ''), Number(b.remainingMl) || 0,
              String(b.prepNote || ''), JSON.stringify(Array.isArray(b.includedRequests) ? b.includedRequests : []),
              safeStatus,
              String(b.completedBy || ''),
              b.completedAt || '',
              b.updatedAt || b.preparedAt || ''
            ]));
            addedCount++;
          });
        } else if (cat === 'audit_logs') {
          let lSheet = backendSS.getSheetByName('Logs');
          if (!lSheet) lSheet = backendSS.insertSheet('Logs');
          ensureBackendHeaders_(lSheet, BACKEND_LOGS_HEADERS_);
          evalRes.toAdd.forEach(({ record: l }) => {
            lSheet.appendRow(sanitizeImportRow_([
              l.logTimestamp || new Date(), String(l.reviewer || ''), String(l.bookingId || ''),
              String(l.date || ''), String(l.period || ''), String(l.projectName || ''),
              String(l.action || ''), String(l.room || ''), String(l.supervisor || ''),
              String(l.feedback || ''), String(l.docUrl || ''), String(l.tabTitle || '')
            ]));
            addedCount++;
          });
        } else if (cat === 'inventory') {
          const invSheet = studentSS.getSheetByName('Lab Inventory');
          if (!invSheet) throw new Error('Lab Inventory sheet not found');
          const lastCol = Math.max(invSheet.getLastColumn(), 6);
          const rawHeaders = invSheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h || '').trim());
          const invFieldVal_ = (it, headerName, colIdx) => {
            const h = String(headerName || '').toLowerCase().trim();
            if (colIdx === 0 || h === 'category') return String(it.category || 'Equipment');
            if (colIdx === 1 || h.includes('name')) return String(it.name || '');
            if (colIdx === 2 || h === 'type') return String(it.type || 'Tool');
            if (colIdx === 3 || h.includes('stock') || h.includes('total')) return it.isUnlimited ? 'Unlimited' : (it.totalStock != null ? it.totalStock : 0);
            if (colIdx === 4 || h === 'unit') return String(it.unit || '');
            if (colIdx === 5 || h === 'notes' || h === 'formula') return String(it.notes || it.formula || '');
            if (h.includes('hazcard')) return String(it.hazcard || '');
            if (h.includes('formula')) return String(it.formula || '');
            if (h.includes('cleapss') && h.includes('max')) return String(it.maxConc || '');
            if (h.includes('max conc')) return String(it.maxConc || '');
            if (h.includes('min grade')) return String(it.minGrade || '');
            if (h.includes('tt only') || h.includes('tt-only') || h.includes('teacher only')) return it.isTtOnly ? 'Yes' : '';
            if (h.includes('cabinet') || h.includes('storage')) return String(it.cabinetType || '');
            if (h.includes('condition') || h.includes('status')) return String(it.condition || '');
            if (h.includes('hazard') || h.includes('ghs')) return String(it.hazard || it.ghs || '');
            if (h.includes('disposal') || h.includes('waste')) return String(it.disposal || '');
            if (h.includes('alt') || h.includes('unit 2')) return String(it.altUnit || '');
            if (h.includes('mw') || h.includes('molar')) return String(it.molarMass || '');
            if (h.includes('density')) return String(it.density || '');
            if (h.includes('sds')) return String(it.sdsUrl || '');
            return (it[headerName] !== undefined && it[headerName] !== null) ? it[headerName] : '';
          };
          const rowsToWrite = evalRes.toAdd.map(({ record: it }) =>
            sanitizeImportRow_(rawHeaders.map((h, idx) => invFieldVal_(it, h, idx)))
          );
          if (rowsToWrite.length > 0) {
            const startRow = invSheet.getLastRow() + 1;
            invSheet.getRange(startRow, 1, rowsToWrite.length, rawHeaders.length).setValues(rowsToWrite);
            addedCount += rowsToWrite.length;
          }
        } else if (cat === 'projects') {
          const pSheet = studentSS.getSheetByName('Projects');
          if (!pSheet) throw new Error('Projects sheet not found');
          const headers = pSheet.getRange(1, 1, 1, pSheet.getLastColumn()).getValues()[0].map(h => String(h || '').trim());
          evalRes.toAdd.forEach(({ record: p }) => {
            pSheet.appendRow(sanitizeImportRow_(headers.map(h => (p[h] !== undefined && p[h] !== null ? String(p[h]) : ''))));
            addedCount++;
          });
        } else if (cat === 'schedule_temp') {
          const tSheet = studentSS.getSheetByName('Temp');
          if (!tSheet) throw new Error('Temp sheet not found');
          evalRes.toAdd.forEach(({ record: t }) => {
            tSheet.appendRow(sanitizeImportRow_([
              formatCellDateIso_(t.date),
              String(t.dayType || '').trim(),
              String(t.bellSchedule || 'Regular').trim()
            ]));
            addedCount++;
          });
          if (addedCount > 0 && typeof rebuildScheduleGridFromTemp_ === 'function') {
            rebuildScheduleGridFromTemp_();
            if (typeof replayActiveQueueToSchedule_ === 'function') {
              replayActiveQueueToSchedule_();
            }
          }
        }
        SpreadsheetApp.flush();
      }

      invalidateAllAppCaches_();
      if (typeof recordStaffActivityAudit_ === 'function') {
        recordStaffActivityAudit_(backendSS, {
          actorEmail: email,
          action: 'ADMIN_IMPORT_DATA',
          targetId: cat,
          before: { category: cat },
          after: { addedCount: addedCount, skippedCount: evalRes.skipped.length, invalidCount: evalRes.invalid.length }
        });
      }
      recordUsageStat_('ADMIN_IMPORT', 'StealthAdminGateway', `${cat}: +${addedCount}, skipped ${evalRes.skipped.length}, invalid ${evalRes.invalid.length}`, roleInfo.role, email);
      return {
        data: {
          category: cat,
          addedCount: addedCount,
          skippedCount: evalRes.skipped.length,
          invalidCount: evalRes.invalid.length
        },
        message: `Imported ${addedCount} missing record(s) into ${cat} (${evalRes.skipped.length} duplicate(s) skipped, ${evalRes.invalid.length} invalid).`
      };
    });
  });
}

/**
 * Admin-Only RPC (v3.5.0): Returns merged list of all registered MessageTemplates
 * (current value, default value, isCustomized, allowedPlaceholders, updatedBy, updatedAt).
 * @returns {Object} Result<T> envelope
 */
function apiGetMessageTemplates() {
  return executeRpc_(() => {
    requireAdminAccess_();
    const overrides = getMessageTemplateOverrides_(true);
    const list = Object.keys(DEFAULT_MESSAGE_TEMPLATES_).map(key => {
      const def = DEFAULT_MESSAGE_TEMPLATES_[key];
      const ov = overrides[key] || null;
      const curTitle = (ov && ov.titleOrSubject) ? ov.titleOrSubject : def.titleOrSubject;
      const curBody = (ov && ov.body) ? ov.body : def.body;
      return {
        templateKey: def.templateKey,
        channel: def.channel,
        titleOrSubject: curTitle,
        body: curBody,
        defaultTitleOrSubject: def.titleOrSubject,
        defaultBody: def.body,
        isCustomized: Boolean(ov && (ov.titleOrSubject || ov.body)),
        allowedPlaceholders: def.allowedPlaceholders.slice(),
        updatedBy: ov ? ov.updatedBy : '',
        updatedAt: ov ? ov.updatedAt : ''
      };
    });
    return {
      data: { templates: list },
      message: `Loaded ${list.length} message template(s).`
    };
  });
}

/**
 * Admin-Only RPC (v3.5.0): Saves or resets a MessageTemplates override in Backend!MessageTemplates.
 * Enforces placeholder allowlist validation, length caps, ScriptLock, cache invalidation, and audit logging.
 * @param {{ templateKey: string, titleOrSubject?: string, body?: string, resetToDefault?: boolean }} payload
 * @returns {Object} Result<T> envelope
 */
function apiSaveMessageTemplate(payload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireAdminAccess_();
    if (!payload || typeof payload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid message template payload');
    }
    const templateKey = String(payload.templateKey || '').trim();
    const def = DEFAULT_MESSAGE_TEMPLATES_[templateKey];
    if (!def) {
      throw new Error(`VALIDATION_ERROR: Unknown templateKey "${templateKey}"`);
    }

    const resetToDefault = Boolean(payload.resetToDefault);
    let nextTitle = '';
    let nextBody = '';
    if (!resetToDefault) {
      nextTitle = String(payload.titleOrSubject || '').trim();
      nextBody = String(payload.body || '').trim();
      if (!nextTitle && !nextBody) {
        throw new Error('VALIDATION_ERROR: Provide Title/Subject or Body text, or use Reset to Default');
      }
      if (nextTitle.length > 300) {
        throw new Error('VALIDATION_ERROR: Title/Subject exceeds maximum length of 300 characters');
      }
      if (nextBody.length > 4000) {
        throw new Error('VALIDATION_ERROR: Body exceeds maximum length of 4000 characters');
      }
      const allowedSet = new Set(def.allowedPlaceholders || []);
      const usedTokens = Array.from(new Set(
        extractTemplatePlaceholders_(nextTitle).concat(extractTemplatePlaceholders_(nextBody))
      ));
      const unknownTokens = usedTokens.filter(t => !allowedSet.has(t));
      if (unknownTokens.length > 0) {
        throw new Error(`VALIDATION_ERROR: Unknown placeholder(s): ${unknownTokens.map(t => '{{' + t + '}}').join(', ')}. Allowed: ${(def.allowedPlaceholders || []).map(t => '{{' + t + '}}').join(', ') || 'none'}`);
      }
    }

    return withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const sheet = ensureMessageTemplatesSheet_(backendSS);
      const nowStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
      const lastRow = sheet.getLastRow();
      let existingRowNum = -1;
      if (lastRow >= 2) {
        const keys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < keys.length; i++) {
          if (String(keys[i][0] || '').trim() === templateKey) {
            existingRowNum = i + 2;
            break;
          }
        }
      }

      const rowValues = [
        templateKey,
        def.channel,
        resetToDefault ? '' : sanitizeFormulaCell_(nextTitle),
        resetToDefault ? '' : sanitizeFormulaCell_(nextBody),
        (def.allowedPlaceholders || []).join(', '),
        sanitizeFormulaCell_(email),
        nowStr
      ];

      if (existingRowNum >= 2) {
        sheet.getRange(existingRowNum, 1, 1, rowValues.length).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }
      SpreadsheetApp.flush();
      invalidateMessageTemplatesCache_();

      const actionLabel = resetToDefault ? 'MSG_TEMPLATE_RESET' : 'MSG_TEMPLATE_SAVE';
      if (typeof recordStaffActivityAudit_ === 'function') {
        recordStaffActivityAudit_(backendSS, {
          actorEmail: email,
          action: actionLabel,
          targetId: templateKey,
          before: { channel: def.channel, defaultTitle: def.titleOrSubject },
          after: { channel: def.channel, titleOrSubject: resetToDefault ? def.titleOrSubject : nextTitle, resetToDefault: resetToDefault }
        });
      }
      appendAuditLogRow_(backendSS, email, {
        bookingId: templateKey,
        dateStr: nowStr.slice(0, 10),
        period: def.channel,
        projectName: templateKey,
        actionLabel: actionLabel,
        labRoom: '',
        supervisor: email,
        feedback: resetToDefault ? `Reset ${templateKey} to default` : `Updated ${templateKey} (${def.channel})`,
        docUrl: '',
        tabTitle: ''
      });
      recordUsageStat_(actionLabel, 'AdminTemplates', `${templateKey} (${def.channel})`, roleInfo.role, email);

      return {
        data: {
          templateKey: templateKey,
          channel: def.channel,
          titleOrSubject: resetToDefault ? def.titleOrSubject : nextTitle,
          body: resetToDefault ? def.body : nextBody,
          isCustomized: !resetToDefault,
          updatedBy: email,
          updatedAt: nowStr
        },
        message: resetToDefault
          ? `Reset template "${templateKey}" to default.`
          : `Saved custom template "${templateKey}".`
      };
    });
  });
}

/**
 * Staff-Only RPC (v3.5.0): Returns read-only Applicant Summary counts by Approval state
 * using readProjectsTable_({ includeInactive: true }) so Staff Operational Dashboard
 * keeps project applicant metrics cleanly separated from booking-queue stats.
 * @returns {Object} Result<T> envelope
 */
function apiGetStaffDashboardSummary() {
  return executeRpc_(() => {
    requireStaffAccess_();
    const table = typeof readProjectsTable_ === 'function'
      ? readProjectsTable_({ includeInactive: true })
      : { rows: [] };
    const rows = Array.isArray(table && table.rows) ? table.rows : [];
    const byApproval = {};
    rows.forEach(p => {
      const raw = String((p && p.approval) || '').trim();
      const label = raw || 'Unspecified';
      byApproval[label] = (byApproval[label] || 0) + 1;
    });
    return {
      data: {
        applicantSummary: {
          total: rows.length,
          byApproval: byApproval
        }
      },
      message: `Loaded applicant summary (${rows.length} project(s)).`
    };
  });
}

/**
 * Admin-Only RPC (v3.6.0 — P4-1): Returns current Academic Calendar entries (Student!Temp)
 * and recent StaffActivityAudit records.
 * @returns {Object} Result<T> envelope
 */
function apiGetAcademicCalendar() {
  return executeRpc_(() => {
    requireAdminAccess_();
    const studentSS = getStudentSS_();
    const backendSS = getBackendSS_();
    const entries = readAcademicCalendarTemp_(studentSS);
    const auditSheet = backendSS.getSheetByName('StaffActivityAudit');
    const recentAudit = [];
    if (auditSheet && auditSheet.getLastRow() >= 2) {
      const lastRow = auditSheet.getLastRow();
      const startRow = Math.max(2, lastRow - 49);
      const rows = auditSheet.getRange(startRow, 1, lastRow - startRow + 1, 6).getValues();
      rows.reverse().forEach(r => {
        recentAudit.push({
          timestamp: r[0] instanceof Date ? Utilities.formatDate(r[0], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss') : String(r[0] || ''),
          actorEmail: String(r[1] || ''),
          action: String(r[2] || ''),
          targetId: String(r[3] || ''),
          beforeJson: String(r[4] || ''),
          afterJson: String(r[5] || '')
        });
      });
    }
    return {
      data: { entries: entries, recentAudit: recentAudit },
      message: `Loaded ${entries.length} academic calendar day(s).`
    };
  });
}

/**
 * Admin-Only RPC (v3.6.0 — P4-1): Read-only Impact Preview for proposed Academic Calendar updates.
 * @param {{ entries: Array<Object> }} payload
 * @returns {Object} Result<T> envelope
 */
function apiPreviewAcademicCalendarChanges(payload) {
  return executeRpc_(() => {
    requireAdminAccess_();
    const entries = payload && Array.isArray(payload.entries) ? payload.entries : [];
    const preview = previewAcademicCalendarChanges_(entries);
    return {
      data: preview,
      message: `Preview complete: ${preview.summary.impactedBookingCount} booking(s) impacted.`
    };
  });
}

/**
 * Admin-Only RPC (v3.6.0 — P4-1): Commits Academic Calendar updates under ScriptLock
 * with bulk/per-row resolution actions (NOTIFY / CLEAR / NONE) and StaffActivityAudit log.
 * @param {{ entries: Array<Object>, resolutions?: Object<string, string> }} payload
 * @returns {Object} Result<T> envelope
 */
function apiApplyAcademicCalendarChanges(payload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireAdminAccess_();
    const result = applyAcademicCalendarChanges_(payload, email, roleInfo);
    return {
      data: result,
      message: `Applied ${result.appliedDates} calendar day(s) (notified=${result.resolutionCounts.notified}, cleared=${result.resolutionCounts.cleared}).`
    };
  });
}

/**
 * Staff-Only RPC (v3.6.0 — P4-5): Weekly Utilization & Approval Performance Report (Strictly Weekly Scope).
 * Computes room/project utilization, pending approval aging, average review time, clarification rounds,
 * and equipment demand for a single 7-day school week (Monday..Sunday).
 * @param {{ weekStart?: string }} [payload]
 * @returns {Object} Result<T> envelope
 */
function apiGetWeeklyReport(payload) {
  return executeRpc_(() => {
    requireStaffAccess_();
    const now = new Date();
    const requestedStart = payload && payload.weekStart ? String(payload.weekStart).trim() : '';
    let mondayDate;
    if (requestedStart) {
      if (!isValidIsoDate_(requestedStart)) {
        throw new Error('VALIDATION_ERROR: Invalid weekStart date (expected YYYY-MM-DD)');
      }
      mondayDate = new Date(requestedStart + 'T00:00:00+07:00');
    } else {
      const todayIso = Utilities.formatDate(now, ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
      mondayDate = new Date(todayIso + 'T00:00:00+07:00');
      const bkkDow = new Date(mondayDate.getTime() + 7 * 3600000).getUTCDay();
      const diff = (bkkDow === 0 ? -6 : 1 - bkkDow);
      mondayDate = new Date(mondayDate.getTime() + diff * 86400000);
    }
    const sundayDate = new Date(mondayDate.getTime() + 6 * 86400000);
    const weekStart = Utilities.formatDate(mondayDate, ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
    const weekEnd = Utilities.formatDate(sundayDate, ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');

    const backendSS = getBackendSS_();
    const queueSheet = backendSS.getSheetByName('Queue');
    const logsSheet = backendSS.getSheetByName('Logs');

    const firstDecisionMsByBooking = {};
    if (logsSheet && logsSheet.getLastRow() >= 2) {
      const logRows = logsSheet.getRange(2, 1, logsSheet.getLastRow() - 1, 7).getValues();
      logRows.forEach(lr => {
        const bid = String(lr[2] || '').trim();
        const act = String(lr[6] || '').toUpperCase();
        if (!bid) return;
        if (act.includes('APPROVED') || act.includes('REJECTED') || act.includes('CLARIFICATION')) {
          const ts = lr[0] ? new Date(lr[0]).getTime() : NaN;
          if (Number.isFinite(ts) && (!firstDecisionMsByBooking[bid] || ts < firstDecisionMsByBooking[bid])) {
            firstDecisionMsByBooking[bid] = ts;
          }
        }
      });
    }

    const roomUtilization = {};
    const projectUtilization = {};
    const equipmentDemandMap = {};
    let totalSessions = 0;
    let pendingCount = 0;
    let pendingOver24hCount = 0;
    let pendingAgeSumHrs = 0;
    let reviewHoursSum = 0;
    let reviewMeasuredCount = 0;
    let totalClarificationRounds = 0;

    if (queueSheet && queueSheet.getLastRow() >= 2) {
      const width = getQueueReadWidth_(queueSheet);
      const qRows = queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, width).getValues();
      const nowMs = now.getTime();
      qRows.forEach((r, idx) => {
        const rec = parseQueueRow_(r, idx + 2);
        if (!rec.bookingId || isLabClassBlock_(rec)) return;
        if (!rec.date || rec.date < weekStart || rec.date > weekEnd) return;
        totalSessions++;

        if (rec.labRoom && rec.status !== 'REJECTED' && rec.status !== 'EXPIRED') {
          roomUtilization[rec.labRoom] = (roomUtilization[rec.labRoom] || 0) + 1;
        }
        if (rec.projectName) {
          projectUtilization[rec.projectName] = (projectUtilization[rec.projectName] || 0) + 1;
        }
        if (Array.isArray(rec.clarificationLog)) {
          totalClarificationRounds += rec.clarificationLog.length;
        }
        if (Array.isArray(rec.equipment) && rec.status !== 'REJECTED' && rec.status !== 'EXPIRED') {
          rec.equipment.forEach(eq => {
            if (!eq || !eq.name) return;
            const qty = Math.max(1, Number(eq.qty) || 1);
            equipmentDemandMap[eq.name] = (equipmentDemandMap[eq.name] || 0) + qty;
          });
        }

        const createdMs = r[QUEUE_COL.IDX.TIMESTAMP] ? new Date(r[QUEUE_COL.IDX.TIMESTAMP]).getTime() : NaN;
        if (rec.status === 'PENDING' || rec.status === 'NEEDS CLARIFICATION') {
          pendingCount++;
          if (Number.isFinite(createdMs)) {
            const ageHrs = Math.max(0, (nowMs - createdMs) / 3600000);
            pendingAgeSumHrs += ageHrs;
            if (ageHrs >= 24) pendingOver24hCount++;
          }
        }
        if (Number.isFinite(createdMs) && firstDecisionMsByBooking[rec.bookingId]) {
          const revHrs = Math.max(0, (firstDecisionMsByBooking[rec.bookingId] - createdMs) / 3600000);
          reviewHoursSum += revHrs;
          reviewMeasuredCount++;
        }
      });
    }

    const topEquipmentDemand = Object.keys(equipmentDemandMap)
      .map(name => ({ name: name, totalQty: equipmentDemandMap[name] }))
      .sort((a, b) => b.totalQty - a.totalQty)
      .slice(0, 10);

    return {
      data: {
        scope: 'WEEKLY',
        weekStart: weekStart,
        weekEnd: weekEnd,
        totalSessions: totalSessions,
        roomUtilization: roomUtilization,
        projectUtilization: projectUtilization,
        pendingCount: pendingCount,
        pendingOver24hCount: pendingOver24hCount,
        avgPendingAgeHours: pendingCount > 0 ? Math.round((pendingAgeSumHrs / pendingCount) * 10) / 10 : 0,
        avgReviewHours: reviewMeasuredCount > 0 ? Math.round((reviewHoursSum / reviewMeasuredCount) * 10) / 10 : 0,
        totalClarificationRounds: totalClarificationRounds,
        topEquipmentDemand: topEquipmentDemand
      },
      message: `Computed weekly report for ${weekStart} to ${weekEnd}.`
    };
  });
}

/**
 * Admin-Only RPC (v3.6.0 — P4-6): Term Rollover / PDPA Archive tool.
 * Supports mode='PREVIEW' (read-only) and mode='EXECUTE' (requires confirmPhrase === 'ARCHIVE_TERM',
 * copies eligible rows <= cutoffDate to Archive_<timestamp> sheet with optional PDPA email redaction,
 * removes archived rows from Queue under ScriptLock, and records StaffActivityAudit).
 * @param {{ mode: 'PREVIEW'|'EXECUTE', cutoffDate: string, redactPdpa?: boolean, confirmPhrase?: string }} payload
 * @returns {Object} Result<T> envelope
 */
function apiTermRolloverArchive(payload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireAdminAccess_();
    if (!payload || typeof payload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid term rollover payload');
    }
    const mode = String(payload.mode || 'PREVIEW').toUpperCase().trim();
    const cutoffDate = String(payload.cutoffDate || '').trim();
    if (!isValidIsoDate_(cutoffDate)) {
      throw new Error('VALIDATION_ERROR: cutoffDate must be a valid yyyy-MM-dd date');
    }
    const todayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
    if (cutoffDate >= todayStr) {
      throw new Error(`VALIDATION_ERROR: cutoffDate (${cutoffDate}) must be strictly before today (${todayStr})`);
    }
    const redactPdpa = payload.redactPdpa !== false;

    const backendSS = getBackendSS_();
    const queueSheet = backendSS.getSheetByName('Queue');
    if (!queueSheet || queueSheet.getLastRow() < 2) {
      return {
        data: { mode, cutoffDate, redactPdpa, eligibleCount: 0, archivedCount: 0, archiveSheetName: '' },
        message: 'No queue rows available to archive.'
      };
    }

    const scanEligible = (sheet) => {
      const width = getQueueReadWidth_(sheet);
      const data = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues();
      const eligible = [];
      const keep = [];
      data.forEach((r, idx) => {
        const dStr = formatCellDateIso_(r[QUEUE_COL.IDX.DATE]);
        const bId = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
        const st = String(r[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim().toUpperCase();
        const isBlk = isLabClassBlock_(bId, st);
        const isNonTerminal = st === 'PENDING' || st === 'NEEDS CLARIFICATION';
        if (dStr && dStr <= cutoffDate && !isBlk && !isNonTerminal) {
          eligible.push({
            rowNum: idx + 2,
            bookingId: bId,
            dateStr: dStr,
            period: String(r[QUEUE_COL.IDX.PERIOD] || '').trim(),
            values: r.slice()
          });
        } else {
          keep.push(r.slice());
        }
      });
      return { width, eligible, keep };
    };

    const sanitizeRowFormulas_ = row => row.map(v => (typeof v === 'string' ? sanitizeFormulaCell_(v) : v));

    const pruneSheetByBookingIds_ = (sheet, idColIdx, archivedIdSet) => {
      if (!sheet || sheet.getLastRow() < 2 || archivedIdSet.size === 0) return 0;
      const lastRow = sheet.getLastRow();
      const lastCol = Math.max(1, sheet.getLastColumn());
      const rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
      const kept = [];
      let removed = 0;
      for (let i = 0; i < rows.length; i++) {
        const id = String(rows[i][idColIdx] || '').trim();
        if (id && archivedIdSet.has(id)) {
          removed++;
        } else {
          kept.push(sanitizeRowFormulas_(rows[i]));
        }
      }
      if (removed === 0) return 0;
      if (kept.length > 0) {
        sheet.getRange(2, 1, kept.length, lastCol).setValues(kept);
      }
      const tailStart = 2 + kept.length;
      if (tailStart <= lastRow) {
        sheet.getRange(tailStart, 1, lastRow - tailStart + 1, lastCol).clearContent();
      }
      return removed;
    };

    if (mode === 'PREVIEW') {
      const scanned = scanEligible(queueSheet);
      return {
        data: {
          mode: 'PREVIEW',
          cutoffDate: cutoffDate,
          redactPdpa: redactPdpa,
          eligibleCount: scanned.eligible.length,
          remainingCount: scanned.keep.length
        },
        message: `Preview: ${scanned.eligible.length} row(s) eligible for archive on or before ${cutoffDate}.`
      };
    }

    if (mode !== 'EXECUTE') {
      throw new Error('VALIDATION_ERROR: mode must be PREVIEW or EXECUTE');
    }
    if (String(payload.confirmPhrase || '').trim() !== 'ARCHIVE_TERM') {
      throw new Error('VALIDATION_ERROR: Explicit confirmation phrase "ARCHIVE_TERM" is required');
    }
    const submittedToken = String(payload.adminToken || '').trim();
    const submittedPin = String(payload.adminPin || '').trim();
    if (submittedToken) {
      verifyAdminSessionToken_(submittedToken, email);
    } else if (submittedPin) {
      verifyAdminGatewayPin_(submittedPin, email);
    } else {
      throw new Error('AUTH_DENIED: Admin PIN or session token is required to execute term rollover archive');
    }

    return withScriptLock_(15000, () => {
      const freshQueue = backendSS.getSheetByName('Queue');
      if (!freshQueue || freshQueue.getLastRow() < 2) {
        return {
          data: { mode: 'EXECUTE', cutoffDate, redactPdpa, archivedCount: 0, archiveSheetName: '' },
          message: `No bookings found on or before ${cutoffDate}.`
        };
      }
      const scanned = scanEligible(freshQueue);
      if (scanned.eligible.length === 0) {
        return {
          data: { mode: 'EXECUTE', cutoffDate, redactPdpa, archivedCount: 0, archiveSheetName: '' },
          message: `No bookings found on or before ${cutoffDate}.`
        };
      }

      const stamp = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyyMMdd-HHmmss');
      const archiveName = `Archive_${stamp}`;
      const archSheet = backendSS.insertSheet(archiveName);
      const headers = freshQueue.getRange(1, 1, 1, scanned.width).getValues()[0];
      archSheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');

      const archivedIdSet = new Set();
      const affectedSlots = [];
      const archRows = scanned.eligible.map(item => {
        if (item.bookingId) archivedIdSet.add(item.bookingId);
        if (item.dateStr && item.period) {
          affectedSlots.push({ dateStr: item.dateStr, period: item.period });
        }
        const row = item.values.slice();
        if (redactPdpa) {
          row[QUEUE_COL.IDX.MEMBER_EMAILS] = '[REDACTED_PDPA]';
          row[QUEUE_COL.IDX.MEMBERS] = '[REDACTED_PDPA]';
          const rawClar = row[QUEUE_COL.IDX.CLARIFICATION_LOG_JSON];
          if (rawClar) {
            const clarArr = parseJsonSafe_(rawClar, null);
            if (Array.isArray(clarArr) && clarArr.length > 0) {
              const redactedClar = clarArr.map(entry => {
                if (!entry || typeof entry !== 'object') return entry;
                const copy = Object.assign({}, entry);
                if (copy.answeredBy) copy.answeredBy = '[REDACTED_PDPA]';
                return copy;
              });
              row[QUEUE_COL.IDX.CLARIFICATION_LOG_JSON] = JSON.stringify(redactedClar);
            }
          }
        }
        return sanitizeRowFormulas_(row);
      });
      archSheet.getRange(2, 1, archRows.length, scanned.width).setValues(archRows);
      // Commit archive sheet first before mutating Queue to eliminate empty-Queue crash window
      SpreadsheetApp.flush();

      // Safely rewrite remaining rows first (re-sanitized against formula resurrection), then clear only trailing excess rows
      const oldLastRow = freshQueue.getLastRow();
      const safeKeep = scanned.keep.map(sanitizeRowFormulas_);
      if (safeKeep.length > 0) {
        freshQueue.getRange(2, 1, safeKeep.length, scanned.width).setValues(safeKeep);
      }
      const tailStart = 2 + safeKeep.length;
      if (tailStart <= oldLastRow) {
        freshQueue.getRange(tailStart, 1, oldLastRow - tailStart + 1, scanned.width).clearContent();
      }

      // Clean up matching Outbox and BookingOps rows for archived bookingIds
      const removedOutbox = pruneSheetByBookingIds_(backendSS.getSheetByName('Outbox'), OUTBOX_COL.IDX.BOOKING_ID, archivedIdSet);
      const removedOps = pruneSheetByBookingIds_(backendSS.getSheetByName('BookingOps'), 0, archivedIdSet);

      // Rebuild affected Student!Schedule slots in a single batch
      if (affectedSlots.length > 0 && typeof rebuildScheduleSlotsBatch_ === 'function') {
        rebuildScheduleSlotsBatch_(affectedSlots);
      }
      SpreadsheetApp.flush();

      recordStaffActivityAudit_(backendSS, {
        actorEmail: email,
        action: 'TERM_ROLLOVER_ARCHIVE',
        targetId: archiveName,
        before: { queueRowCount: scanned.eligible.length + scanned.keep.length, cutoffDate: cutoffDate },
        after: { archiveSheetName: archiveName, archivedCount: archRows.length, remainingCount: scanned.keep.length, redactPdpa: redactPdpa, removedOutbox: removedOutbox, removedBookingOps: removedOps }
      });
      recordUsageStat_('TERM_ROLLOVER_ARCHIVE', 'AdminCalendar', `Archived ${archRows.length} rows to ${archiveName} (redactPdpa=${redactPdpa})`, roleInfo.role, email);

      return {
        data: {
          mode: 'EXECUTE',
          cutoffDate: cutoffDate,
          redactPdpa: redactPdpa,
          archivedCount: archRows.length,
          remainingCount: scanned.keep.length,
          removedOutboxCount: removedOutbox,
          removedBookingOpsCount: removedOps,
          archiveSheetName: archiveName
        },
        message: `Archived ${archRows.length} booking(s) into "${archiveName}"${redactPdpa ? ' with PDPA redaction' : ''}.`
      };
    });
  });
}

/**
 * Staff/Admin RPC (v3.6.0 — P4-6): System Health Dashboard telemetry
 * (schema audit status, Outbox queue counts, active trigger count, cache status, APP_VERSION).
 * @returns {Object} Result<T> envelope
 */
function apiGetSystemHealth() {
  return executeRpc_(() => {
    requireStaffAccess_();
    const audit = runInternalSheetAuditCore_();
    const backendSS = getBackendSS_();
    const outboxCounts = { pending: 0, running: 0, failed: 0, dead: 0, done: 0 };
    const outboxSheet = backendSS.getSheetByName('Outbox');
    if (outboxSheet && outboxSheet.getLastRow() >= 2) {
      const outboxCols = Math.min(outboxSheet.getLastColumn() || OUTBOX_COL.WIDTH, OUTBOX_COL.WIDTH);
      const rows = outboxSheet.getRange(2, 1, outboxSheet.getLastRow() - 1, outboxCols).getValues();
      rows.forEach(r => {
        const st = String(r[OUTBOX_COL.IDX.STATUS] || '').toUpperCase().trim();
        if (st === 'PENDING') outboxCounts.pending++;
        else if (st === 'RUNNING') outboxCounts.running++;
        else if (st === 'FAILED') outboxCounts.failed++;
        else if (st === 'DEAD') outboxCounts.dead++;
        else if (st === 'DONE') outboxCounts.done++;
      });
    }

    let triggerHandlers = [];
    try {
      if (typeof ScriptApp !== 'undefined' && typeof ScriptApp.getProjectTriggers === 'function') {
        triggerHandlers = ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction());
      }
    } catch (e) {}

    let cacheStatus = 'OK';
    try {
      const c = CacheService.getScriptCache();
      cacheStatus = (c && c.get(ECOSYSTEM_CONFIG.CACHE_KEY_CONFIG)) ? 'WARM' : 'COLD';
    } catch (e) {
      cacheStatus = 'UNAVAILABLE';
    }

    const schemaIssueCount = Array.isArray(audit.issues)
      ? audit.issues.length
      : (Number(audit.errorCount || 0) + Number(audit.warningCount || 0));
    const schemaStatus = schemaIssueCount === 0
      ? 'HEALTHY'
      : (audit.overallStatus || 'WARN');
    const overallStatus = schemaStatus === 'ERROR'
      ? 'ERROR'
      : (outboxCounts.dead > 0 ? 'WARNING' : schemaStatus);

    return {
      data: {
        appVersion: ECOSYSTEM_CONFIG.APP_VERSION,
        overallStatus: overallStatus,
        schemaStatus: schemaStatus,
        schemaIssueCount: schemaIssueCount,
        outbox: outboxCounts,
        triggers: { activeCount: triggerHandlers.length, handlers: triggerHandlers },
        cacheStatus: cacheStatus,
        checkedAt: Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss')
      },
      message: `System health: ${overallStatus} (${ECOSYSTEM_CONFIG.APP_VERSION}).`
    };
  });
}

/**
 * Authenticated User RPC (v3.6.0 — P4-6): Lightweight In-App Notification Center.
 * Strictly enforces role & ownership boundaries:
 *   - Students see ONLY notifications for their own matched projects (NEEDS CLARIFICATION / recent APPROVED / REJECTED).
 *   - Staff/Admin see pending review items & clarification replies.
 *   - Observers (Teacher/HoD) see read-only notifications for their advised projects only.
 * @returns {Object} Result<T> envelope
 */
function apiGetNotifications() {
  return executeRpc_(() => {
    const userEmail = getActiveUserEmailOrThrow_();
    const roleInfo = resolveUserRoleAndSupervisors_(userEmail);
    let matchedProjects = [];
    if (roleInfo.isObserver) {
      const supDisplay = String(roleInfo.supervisorName || '').trim().toLowerCase();
      const supRaw = supDisplay.replace(/^(?:dr|mr|ms|mrs|aj|prof)(?:\.\s*|\s+)/i, '').trim();
      const projTable = readProjectsTable_({ includeInactive: false });
      const rows = (projTable && Array.isArray(projTable.rows)) ? projTable.rows : [];
      matchedProjects = rows.filter(row => {
        const t = String(row.teacher || '').trim().toLowerCase();
        if (!t || !supDisplay) return false;
        const tRaw = t.replace(/^(?:dr|mr|ms|mrs|aj|prof)(?:\.\s*|\s+)/i, '').trim();
        return t === supDisplay || (supRaw && (t === supRaw || tRaw === supRaw));
      }).map(row => ({
        projectId: row.projectId,
        name: row.projectName
      }));
    } else {
      matchedProjects = getMatchedProjects_(userEmail, roleInfo.isStaff);
    }
    const projectIndex = buildProjectLookupIndex_(matchedProjects);
    const backendSS = getBackendSS_();
    const queueSheet = backendSS.getSheetByName('Queue');
    const items = [];

    if (queueSheet && queueSheet.getLastRow() >= 2) {
      const width = getQueueReadWidth_(queueSheet);
      const qRows = queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, width).getValues();
      qRows.forEach((r, idx) => {
        const rec = parseQueueRow_(r, idx + 2);
        if (!rec.bookingId || isLabClassBlock_(rec)) return;
        const isOwned = matchesProjectLookup_(rec.projectName, projectIndex);

        if (roleInfo.isStaff) {
          if (rec.status === 'PENDING') {
            items.push({
              id: `STAFF_PENDING_${rec.bookingId}`,
              bookingId: rec.bookingId,
              type: 'PENDING_REVIEW',
              title: `Pending Review: ${rec.projectName}`,
              detail: `${rec.date} ${rec.period} · Waiting for TALT approval`,
              targetTab: 'approveTab',
              unread: true
            });
          } else if (rec.status === 'NEEDS CLARIFICATION') {
            items.push({
              id: `STAFF_CLARIFY_${rec.bookingId}`,
              bookingId: rec.bookingId,
              type: 'CLARIFICATION_OPEN',
              title: `Awaiting Student Clarification: ${rec.projectName}`,
              detail: `${rec.date} ${rec.period}`,
              targetTab: 'logsTab',
              unread: false
            });
          }
        } else if (roleInfo.isObserver && isOwned) {
          if (rec.status === 'NEEDS CLARIFICATION') {
            items.push({
              id: `OBS_CLARIFY_${rec.bookingId}`,
              bookingId: rec.bookingId,
              type: 'NEEDS_CLARIFICATION',
              title: `Clarification Requested: ${rec.projectName}`,
              detail: `${rec.date} ${rec.period} — ${rec.feedback || 'Awaiting student response'}`,
              targetTab: 'logsTab',
              unread: true
            });
          } else if (rec.status === 'PENDING') {
            items.push({
              id: `OBS_PENDING_${rec.bookingId}`,
              bookingId: rec.bookingId,
              type: 'PENDING_REVIEW',
              title: `Booking Pending: ${rec.projectName}`,
              detail: `${rec.date} ${rec.period} · Waiting for TALT approval`,
              targetTab: 'logsTab',
              unread: false
            });
          } else if (rec.status === 'APPROVED' || rec.status === 'REJECTED') {
            items.push({
              id: `OBS_DECISION_${rec.bookingId}_${rec.status}`,
              bookingId: rec.bookingId,
              type: `DECISION_${rec.status}`,
              title: `Booking ${rec.status}: ${rec.projectName}`,
              detail: `${rec.date} ${rec.period}${rec.labRoom ? ' · ' + rec.labRoom : ''}`,
              targetTab: 'logsTab',
              unread: rec.status === 'REJECTED'
            });
          }
        } else if (!roleInfo.isObserver && isOwned) {
          if (rec.status === 'NEEDS CLARIFICATION') {
            items.push({
              id: `STU_CLARIFY_${rec.bookingId}`,
              bookingId: rec.bookingId,
              type: 'NEEDS_CLARIFICATION',
              title: `Action Required: Clarification Needed (${rec.projectName})`,
              detail: `${rec.date} ${rec.period} — ${rec.feedback || 'Please answer TALT questions'}`,
              targetTab: 'myBookingsTab',
              unread: true
            });
          } else if (rec.status === 'APPROVED' || rec.status === 'REJECTED') {
            items.push({
              id: `STU_DECISION_${rec.bookingId}_${rec.status}`,
              bookingId: rec.bookingId,
              type: `DECISION_${rec.status}`,
              title: `Booking ${rec.status}: ${rec.projectName}`,
              detail: `${rec.date} ${rec.period}${rec.labRoom ? ' · ' + rec.labRoom : ''}`,
              targetTab: 'myBookingsTab',
              unread: rec.status === 'REJECTED'
            });
          }
        }
      });
    }

    const latestItems = items.slice().reverse().slice(0, 30);
    const unreadCount = latestItems.filter(i => i.unread).length;
    return {
      data: {
        role: roleInfo.role,
        unreadCount: unreadCount,
        notifications: latestItems
      },
      message: `Loaded ${latestItems.length} notification(s) (${unreadCount} unread).`
    };
  });
}
