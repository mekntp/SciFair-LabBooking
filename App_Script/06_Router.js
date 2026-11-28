/**
 * @file 06_Router.js
 * @purpose Web App entry point, HTML includer, shared RPC envelope executor, initial payload builder, tutorial status, stock check & internal workbook audit.
 * @exports escapeServerHtml_, sanitizeClientError_, executeRpc_, doGet, include, apiAdminFlushCache, apiVerifyAdminGatewayPin, apiAdminSaveGChatWebhook, apiAdminTestGChatWebhook, apiRunInternalSheetAudit, apiGetInitialAppData, apiMarkTutorialStatus, apiGetAvailableStockForSlot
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
    raw.startsWith('LOCK_TIMEOUT') ||
    raw.startsWith('VALIDATION_ERROR') ||
    raw.startsWith('SCHEMA_HEADER_MISMATCH') ||
    raw.startsWith('CONFIG_MISSING_PROP') ||
    raw.startsWith('ต้องจอง') ||
    raw.startsWith('สต็อกไม่เพียงพอ') ||
    raw.startsWith('ไม่พบแท็บ') ||
    raw.startsWith('โครงงานนี้ยังไม่มี')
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
    const code = safeMsg.startsWith('AUTH_DENIED') ? 'AUTH_DENIED' : 'INTERNAL_ERROR';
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

  const template = HtmlService.createTemplateFromFile('Index');
  template.userEmail = userEmail;
  template.appVersion = ECOSYSTEM_CONFIG.APP_VERSION;
  template.appName = ECOSYSTEM_CONFIG.APP_NAME;
  template.initialBookingId = String((e && e.parameter && e.parameter.bookingId) || '').trim();

  return template.evaluate()
    .setTitle('Science Fair Lab Booking — Lab Oops OS')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * HTML Partial Inclusion Helper
 * @param {string} filename
 * @returns {string}
 */
function include(filename) {
  const t = HtmlService.createTemplateFromFile(filename);
  t.appVersion = ECOSYSTEM_CONFIG.APP_VERSION;
  t.appName = ECOSYSTEM_CONFIG.APP_NAME;
  t.ECOSYSTEM_CONFIG = ECOSYSTEM_CONFIG;
  return t.evaluate().getContent();
}

/**
 * Universal RPC: Admin Cache Flush Endpoint (Staff RBAC enforced)
 */
function apiAdminFlushCache() {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    CacheService.getScriptCache().remove(ECOSYSTEM_CONFIG.CACHE_KEY_CONFIG);
    CacheService.getScriptCache().remove(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL);
    const refreshed = getConfigMap_(true);
    getTutorialStatusMap_(true);
    recordUsageStat_('FLUSH_CACHE', 'StealthAdminGateway', 'Cache flushed & reloaded', roleInfo.role, email);
    return { data: refreshed, message: 'RAM Cache flushed and refreshed successfully' };
  });
}

/**
 * Universal RPC: Server-side Stealth Admin Gateway PIN verification & dynamic resource link fetch.
 * Requires active Staff role (TA, LabTech, Admin) and validates ADMIN_GATEWAY_PIN from ScriptProperties.
 * @param {string} pin
 * @returns {Object} Result<T> envelope
 */
function apiVerifyAdminGatewayPin(pin) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    const expectedPin = getScriptProp_('ADMIN_GATEWAY_PIN');
    const submitted = String(pin || '').trim();
    if (!submitted || submitted !== expectedPin) {
      throw new Error('AUTH_DENIED: Invalid security PIN');
    }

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
        ecosystemLinks: links,
        gchatConfigured: Boolean(getTaltChatWebhookUrl_())
      },
      message: 'Gateway unlocked'
    };
  });
}

/**
 * Universal RPC: Saves the TALT Google Chat Space Incoming Webhook URL to ScriptProperties (Staff RBAC enforced).
 * @param {string} webhookUrl
 * @returns {Object} Result<T> envelope
 */
function apiAdminSaveGChatWebhook(webhookUrl) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    const cleanUrl = String(webhookUrl || '').trim();
    if (!/^https:\/\/chat\.googleapis\.com\/v1\/spaces\/[^\s]+$/i.test(cleanUrl)) {
      throw new Error('VALIDATION_ERROR: Invalid Google Chat webhook URL (must start with https://chat.googleapis.com/v1/spaces/)');
    }
    PropertiesService.getScriptProperties().setProperty('GCHAT_TALT_WEBHOOK_URL', cleanUrl);
    recordUsageStat_('SAVE_GCHAT_WEBHOOK', 'StealthAdminGateway', 'Google Chat webhook updated', roleInfo.role, email);
    return { data: { gchatConfigured: true }, message: 'Google Chat Space webhook saved securely in ScriptProperties.' };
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
function apiRunInternalSheetAudit() {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    const cfg = getConfigMap_();
    const maxCap = Number(cfg.MAX_PROJECTS_PER_ROOM) || 3;

    const studentSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.STUDENT_SHEET_ID);
    const backendSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID);

    const requiredStudentTabs = ['Projects', 'Schedule', 'Supervisors', 'Lab Inventory'];
    const requiredBackendTabs = ['Config', 'Queue', 'Logs', 'Stats', 'TutorialStatus'];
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
      ? queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, Math.max(21, queueSheet.getLastColumn ? queueSheet.getLastColumn() : 21)).getValues()
      : [];

    const orphanQueueProjects = [];
    const missingDocQueueRows = [];
    const missingScheduleSlots = [];
    const incompleteApprovedRows = [];
    const roomCounts = {};
    const activeSlotCounts = {};

    queueRows.forEach((r, idx) => {
      const rec = parseQueueRow_(r, idx + 2);
      if (!rec.bookingId) return;
      const isBlock = rec.bookingId.startsWith('BLK-');
      const isActive = rec.status !== 'REJECTED';
      const baseP = rec.period.startsWith('P8') ? 'P8' : rec.period;

      if (!isBlock && isActive) {
        const projExists = Object.values(activeProjectMap).some(p =>
          rec.projectName.startsWith(`${p.projectId}:`) || rec.projectName === p.name
        );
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
        summary: missingTabs.length === 0 ? 'All 9 expected tabs present' : `${missingTabs.length} missing tab(s)`,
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

    const errorCount = checks.filter(c => c.status === 'ERROR').length;
    const warnCount = checks.filter(c => c.status === 'WARN').length;
    const overallStatus = errorCount > 0 ? 'ISSUES' : (warnCount > 0 ? 'WARNINGS' : 'HEALTHY');
    const checkedAt = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');

    recordUsageStat_('INTERNAL_SHEET_AUDIT', 'StealthAdminGateway', `${overallStatus} (${errorCount} err / ${warnCount} warn)`, roleInfo.role, email);
    return {
      data: {
        checkedAt: checkedAt,
        status: overallStatus,
        errorCount: errorCount,
        warningCount: warnCount,
        counts: {
          projects: Object.keys(activeProjectMap).length,
          scheduleSlots: schedRows.length,
          queueRows: queueRows.length,
          inventoryItems: Math.max(0, invRows.length - 1)
        },
        checks: checks
      },
      message: `Internal sheet audit completed (${overallStatus})`
    };
  });
}

/**
 * Universal RPC: Loads initial application state with Config parameters & fail-closed RBAC identity.
 * Staff (TA/LabTech/Admin) receive full operational data; Teacher/HoD receive read-only Observer visibility.
 * @returns {Object} Result<T> envelope
 */
function apiGetInitialAppData() {
  return executeRpc_(() => {
    const userEmail = getActiveUserEmailOrThrow_();
    const cfg = getConfigMap_();
    const roleInfo = resolveUserRoleAndSupervisors_(userEmail);
    const hasQueueVisibility = Boolean(roleInfo.isStaff || roleInfo.isObserver);
    const matchedProjects = getMatchedProjects_(userEmail, hasQueueVisibility);

    const studentSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.STUDENT_SHEET_ID);
    const backendSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID);

    const schedSheet = studentSS.getSheetByName('Schedule');
    const queueSheet = backendSS.getSheetByName('Queue');
    const logsSheet = backendSS.getSheetByName('Logs');

    const { dateMetaMap, sortedDates: allSchoolDates } = extractScheduleDateMeta_(schedSheet);
    const lastQueueCol = queueSheet && queueSheet.getLastColumn ? queueSheet.getLastColumn() : 21;
    const queueReadCols = Math.max(16, lastQueueCol);
    const queueData = (queueSheet && queueSheet.getLastRow() > 0)
      ? queueSheet.getRange(1, 1, queueSheet.getLastRow(), queueReadCols).getValues().slice(1)
      : [];
    const todayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');

    const sortedFutureDates = allSchoolDates.filter(d => d >= todayStr);

    // Config-driven Advance Lead Time Rule
    const minAdvanceDays = Number(cfg.MIN_ADVANCE_BOOKING_DAYS) || 0;
    const isLeadTimeLockEnabled = cfg.ENABLE_ADVANCE_LEAD_TIME_LOCK !== false;

    const studentBookableDates = (!isLeadTimeLockEnabled || minAdvanceDays <= 0)
      ? sortedFutureDates
      : sortedFutureDates.filter(d => d > todayStr).slice(minAdvanceDays);

    const activeBookings = [];
    const allQueueRecords = [];
    const pendingQueue = [];
    const myBookings = [];

    queueData.forEach((r, idx) => {
      const rec = parseQueueRow_(r, idx + 2);
      const isOwnerProject = roleInfo.isObserver
        ? false
        : matchedProjects.some(p => rec.projectName.startsWith(`${p.projectId}:`) || rec.projectName === p.name);
      if (isOwnerProject && !String(rec.bookingId || '').startsWith('BLK-')) {
        myBookings.push(rec);
      }

      if (rec.status !== 'REJECTED') {
        const publicItem = {
          rowNum: rec.rowNum,
          bookingId: rec.bookingId,
          timestamp: rec.timestamp,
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
          tabTitle: rec.tabTitle
        };
        if (hasQueueVisibility || isOwnerProject) {
          publicItem.equipment = rec.equipment;
          publicItem.chemicals = rec.chemicals;
          publicItem.procedure = rec.procedure;
          publicItem.wasteDisposal = rec.wasteDisposal;
          publicItem.notes = rec.notes;
          publicItem.clarificationLog = rec.clarificationLog;
        }
        activeBookings.push(publicItem);
      }
      if (hasQueueVisibility) {
        allQueueRecords.push(rec);
        if (rec.status === 'PENDING') {
          pendingQueue.push(rec);
        }
      }
    });

    let auditLogs = [];
    if (hasQueueVisibility && logsSheet) {
      const logRows = logsSheet.getDataRange().getValues().slice(1);
      auditLogs = logRows.map(r => {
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
    const tutorialStatus = getUserTutorialStatus_(userEmail);
    recordUsageStat_('VIEW_APP', 'WeeklyView', `${matchedProjects.length} projects visible`, roleInfo.role, userEmail);

    const dataPayload = {
      userEmail: userEmail,
      isStaff: roleInfo.isStaff,
      isTalt: roleInfo.isStaff,
      isObserver: roleInfo.isObserver,
      isStudent: roleInfo.isStudent,
      canBook: !roleInfo.isObserver,
      canReview: roleInfo.isStaff,
      userRoleLabel: roleInfo.role,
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
      pendingQueue: pendingQueue,
      clarificationCount: hasQueueVisibility ? allQueueRecords.filter(x => x.status === 'NEEDS CLARIFICATION').length : 0,
      auditLogs: auditLogs,
      chemicalPrepLogs: chemicalPrepLogs,
      volumetricFlaskSizes: ECOSYSTEM_CONFIG.VOLUMETRIC_FLASK_SIZES,
      supervisors: roleInfo.supervisors,
      taltRadioOrder: ECOSYSTEM_CONFIG.TALT_RADIO_ORDER,
      inventory: inventory,
      rooms: ECOSYSTEM_CONFIG.LAB_ROOMS,
      webAppUrl: getPortalWebAppUrl_(cfg),
      supportEmail: String(cfg.SUPPORT_CONTACT_EMAIL || '').trim(),
      appVersion: ECOSYSTEM_CONFIG.APP_VERSION
    };

    return { data: dataPayload, message: 'Loaded initial app state' };
  }, false);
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
  return rows.map(r => ({
    batchId: String(r[0] || '').trim(),
    preparedAt: r[1] instanceof Date ? Utilities.formatDate(r[1], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm') : String(r[1] || '').trim(),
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
    includedRequests: parseJsonSafe_(r[13], [])
  })).filter(b => b.batchId).reverse();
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
function apiGetAvailableStockForSlot(dateStr, period) {
  return executeRpc_(() => {
    getActiveUserEmailOrThrow_();
    const stock = getAvailableStockForSlot_(String(dateStr || '').trim(), String(period || '').trim());
    return { data: stock, message: 'Stock retrieved' };
  });
}
