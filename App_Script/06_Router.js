/**
 * 06_Router.js
 * Web App Entry Point, HTML Partials Includer & Fail-Closed Result<T> RPC Router
 * Lab Oops OS - Project 13: Science Fair Lab Booking & Document Automation System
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
    } catch (e) {}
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
    } catch (e) {}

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
  try {
    const { email, roleInfo } = requireStaffAccess_();
    CacheService.getScriptCache().remove(ECOSYSTEM_CONFIG.CACHE_KEY_CONFIG);
    CacheService.getScriptCache().remove(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL);
    const refreshed = getConfigMap_(true);
    getTutorialStatusMap_(true);
    recordUsageStat_('FLUSH_CACHE', 'StealthAdminGateway', 'Cache flushed & reloaded', roleInfo.role, email);
    return { ok: true, success: true, data: refreshed, message: 'RAM Cache flushed and refreshed successfully' };
  } catch (err) {
    let isStaffCaller = false;
    try {
      const email = getActiveEmailOptional_();
      if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
    } catch (e) {}
    return { ok: false, success: false, message: sanitizeClientError_(err, isStaffCaller) };
  }
}



/**
 * Universal RPC: Server-side Stealth Admin Gateway PIN verification & dynamic resource link fetch.
 * Requires active Staff role (TA, LabTech, Admin, HoD) and validates ADMIN_GATEWAY_PIN from ScriptProperties.
 * @param {string} pin
 * @returns {Object} Result<T> envelope
 */
function apiVerifyAdminGatewayPin(pin) {
  try {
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
      ok: true,
      success: true,
      data: {
        ecosystemLinks: links,
        gchatConfigured: Boolean(getTaltChatWebhookUrl_())
      },
      message: 'Gateway unlocked'
    };
  } catch (err) {
    let isStaffCaller = false;
    try {
      const email = getActiveEmailOptional_();
      if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
    } catch (e) {}
    return { ok: false, success: false, message: sanitizeClientError_(err, isStaffCaller) };
  }
}

/**
 * Universal RPC: Saves the TALT Google Chat Space Incoming Webhook URL to ScriptProperties (Staff RBAC enforced).
 * @param {string} webhookUrl
 * @returns {Object} Result<T> envelope
 */
function apiAdminSaveGChatWebhook(webhookUrl) {
  try {
    const { email, roleInfo } = requireStaffAccess_();
    const cleanUrl = String(webhookUrl || '').trim();
    if (!/^https:\/\/chat\.googleapis\.com\/v1\/spaces\/[^\s]+$/i.test(cleanUrl)) {
      throw new Error('VALIDATION_ERROR: Invalid Google Chat webhook URL (must start with https://chat.googleapis.com/v1/spaces/)');
    }
    PropertiesService.getScriptProperties().setProperty('GCHAT_TALT_WEBHOOK_URL', cleanUrl);
    recordUsageStat_('SAVE_GCHAT_WEBHOOK', 'StealthAdminGateway', 'Google Chat webhook updated', roleInfo.role, email);
    return { ok: true, success: true, data: { gchatConfigured: true }, message: 'Google Chat Space webhook saved securely in ScriptProperties.' };
  } catch (err) {
    let isStaffCaller = false;
    try {
      const email = getActiveEmailOptional_();
      if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
    } catch (e) {}
    return { ok: false, success: false, message: sanitizeClientError_(err, isStaffCaller) };
  }
}

/**
 * Universal RPC: Sends a test Card to the configured TALT Google Chat Space (Staff RBAC enforced).
 * @returns {Object} Result<T> envelope
 */
function apiAdminTestGChatWebhook() {
  try {
    const { email, roleInfo } = requireStaffAccess_();
    const cfg = getConfigMap_();
    sendTaltGoogleChatCard_(buildGChatTestCardOpts_(cfg, email, true), cfg);
    recordUsageStat_('TEST_GCHAT_WEBHOOK', 'StealthAdminGateway', 'Sent Google Chat test card', roleInfo.role, email);
    return { ok: true, success: true, data: {}, message: 'Test card delivered to TALT Google Chat Space!' };
  } catch (err) {
    let isStaffCaller = false;
    try {
      const email = getActiveEmailOptional_();
      if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
    } catch (e) {}
    return { ok: false, success: false, message: sanitizeClientError_(err, isStaffCaller) };
  }
}

/**
 * Universal RPC: Loads initial application state with Config parameters & fail-closed RBAC identity
 * @returns {Object} Result<T> envelope
 */
function apiGetInitialAppData() {
  try {
    const userEmail = getActiveUserEmailOrThrow_();
    const cfg = getConfigMap_();
    const roleInfo = resolveUserRoleAndSupervisors_(userEmail);
    const matchedProjects = getMatchedProjects_(userEmail, roleInfo.isStaff);

    const studentSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.STUDENT_SHEET_ID);
    const backendSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID);

    const schedSheet = studentSS.getSheetByName('Schedule');
    const queueSheet = backendSS.getSheetByName('Queue');
    const logsSheet = backendSS.getSheetByName('Logs');

    const schedData = schedSheet ? schedSheet.getDataRange().getValues().slice(1) : [];
    const queueWidth = queueSheet ? Math.max(17, queueSheet.getLastColumn ? queueSheet.getLastColumn() : 17) : 0;
    const queueData = (queueSheet && queueSheet.getLastRow() > 0)
      ? queueSheet.getRange(1, 1, queueSheet.getLastRow(), Math.min(queueWidth, Math.max(16, queueSheet.getLastColumn ? queueSheet.getLastColumn() : 16))).getValues().slice(1)
      : [];
    const todayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');

    const dateMetaMap = {};
    schedData.forEach(r => {
      const d = r[0] instanceof Date ? Utilities.formatDate(r[0], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd') : String(r[0] || '').trim();
      if (!d) return;
      if (!dateMetaMap[d]) {
        dateMetaMap[d] = {
          date: d,
          dayType: String(r[1] || '').trim(),
          bellSchedule: String(r[2] || '').trim(),
          periods: []
        };
      }
      const p = String(r[3] || '').trim();
      if (p && !dateMetaMap[d].periods.includes(p)) {
        dateMetaMap[d].periods.push(p);
      }
    });

    const allSchoolDates = Object.keys(dateMetaMap).sort();
    const sortedFutureDates = allSchoolDates.filter(d => d >= todayStr);

    // Config-driven Advance Lead Time Rule
    const minAdvanceDays = Number(cfg.MIN_ADVANCE_BOOKING_DAYS) || 0;
    const isLeadTimeLockEnabled = cfg.ENABLE_ADVANCE_LEAD_TIME_LOCK !== false;

    let studentBookableDates;
    if (!isLeadTimeLockEnabled || minAdvanceDays <= 0) {
      studentBookableDates = sortedFutureDates;
    } else {
      studentBookableDates = sortedFutureDates.filter(d => d > todayStr).slice(minAdvanceDays);
    }
    const staffBookableDates = sortedFutureDates;

    const activeBookings = [];
    const allQueueRecords = [];
    const pendingQueue = [];
    const myBookings = [];

    queueData.forEach((r, idx) => {
      const rec = parseQueueRow_(r, idx + 2);
      const isOwnerProject = matchedProjects.some(p =>
        rec.projectName.startsWith(`${p.projectId}:`) || rec.projectName === p.name
      );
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
        if (roleInfo.isStaff || isOwnerProject) {
          publicItem.equipment = rec.equipment;
          publicItem.chemicals = rec.chemicals;
          publicItem.procedure = rec.procedure;
          publicItem.wasteDisposal = rec.wasteDisposal;
          publicItem.notes = rec.notes;
          publicItem.clarificationLog = rec.clarificationLog;
        }
        activeBookings.push(publicItem);
      }
      if (roleInfo.isStaff) {
        allQueueRecords.push(rec);
        if (rec.status === 'PENDING') {
          pendingQueue.push(rec);
        }
      }
    });

    let auditLogs = [];
    if (roleInfo.isStaff && logsSheet) {
      const logRows = logsSheet.getDataRange().getValues().slice(1);
      auditLogs = logRows.map(r => {
        const logDate = r[3] instanceof Date ? Utilities.formatDate(r[3], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd') : String(r[3] || '').trim();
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

    const inventory = getLabInventoryList_();
    const tutorialStatus = getUserTutorialStatus_(userEmail);
    recordUsageStat_('VIEW_APP', 'WeeklyView', `${matchedProjects.length} projects visible`, roleInfo.role, userEmail);

    const dataPayload = {
      userEmail: userEmail,
      isStaff: roleInfo.isStaff,
      isTalt: roleInfo.isStaff,
      userRoleLabel: roleInfo.role,
      tutorialStatus: tutorialStatus,
      todayStr: todayStr,
      minAdvanceDays: minAdvanceDays,
      isLeadTimeLockEnabled: isLeadTimeLockEnabled,
      projects: matchedProjects,
      dateMetaMap: dateMetaMap,
      allSchoolDates: allSchoolDates,
      sortedDates: sortedFutureDates,
      bookableDates: studentBookableDates,
      taltBookableDates: staffBookableDates,
      activeBookings: activeBookings,
      myBookings: myBookings,
      allQueueRecords: allQueueRecords,
      pendingQueue: pendingQueue,
      clarificationCount: roleInfo.isStaff ? allQueueRecords.filter(x => x.status === 'NEEDS CLARIFICATION').length : 0,
      auditLogs: auditLogs,
      supervisors: roleInfo.supervisors,
      taltRadioOrder: ECOSYSTEM_CONFIG.TALT_RADIO_ORDER,
      inventory: inventory,
      rooms: ECOSYSTEM_CONFIG.LAB_ROOMS,
      webAppUrl: getPortalWebAppUrl_(cfg),
      supportEmail: String(cfg.SUPPORT_CONTACT_EMAIL || '').trim(),
      appVersion: ECOSYSTEM_CONFIG.APP_VERSION
    };

    return { ok: true, success: true, data: dataPayload, message: 'Loaded initial app state' };
  } catch (err) {
    const safeMsg = sanitizeClientError_(err);
    const code = safeMsg.startsWith('AUTH_DENIED') ? 'AUTH_DENIED' : 'INTERNAL_ERROR';
    return { ok: false, success: false, code: code, message: safeMsg };
  }
}

/**
 * Universal RPC: Persists per-user onboarding tutorial completion / skip / reset
 * inside Backend!TutorialStatus and logs telemetry to Backend!Stats.
 * @param {{ track?: string, action?: string }} trackPayload
 * @returns {Object} Result<T> envelope
 */
function apiMarkTutorialStatus(trackPayload) {
  try {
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
    if (track === 'teacher' && !roleInfo.isStaff && !['TEACHER', 'HOD'].includes(String(roleInfo.role || '').toUpperCase())) {
      throw new Error('AUTH_DENIED: Teacher/HoD or Staff role required for Teacher tutorial track');
    }

    const updated = withScriptLock_(15000, () => {
      const nextState = setUserTutorialStatus_(userEmail, roleInfo.role, track, action);
      recordUsageStat_(`TUTORIAL_${action}`, 'OnboardingTutorial', `Track: ${track}`, roleInfo.role, userEmail);
      return nextState;
    });

    return { ok: true, success: true, data: updated, message: 'Tutorial status updated' };
  } catch (err) {
    let isStaffCaller = false;
    try {
      const email = getActiveEmailOptional_();
      if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
    } catch (e) {}
    return { ok: false, success: false, message: sanitizeClientError_(err, isStaffCaller) };
  }
}

/**
 * Universal RPC: Real-time stock for a slot (Authenticated)
 */
function apiGetAvailableStockForSlot(dateStr, period) {
  try {
    getActiveUserEmailOrThrow_();
    const stock = getAvailableStockForSlot_(String(dateStr || '').trim(), String(period || '').trim());
    return { ok: true, success: true, data: stock, message: 'Stock retrieved' };
  } catch (err) {
    let isStaffCaller = false;
    try {
      const email = getActiveEmailOptional_();
      if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
    } catch (e) {}
    return { ok: false, success: false, message: sanitizeClientError_(err, isStaffCaller) };
  }
}



/**
 * Universal RPC: Student & Staff booking submission.
 * Verifies user ownership of project server-side and runs under ScriptLock + flush().
 */
function apiSubmitStudentBooking(payload) {
  try {
    if (!payload || typeof payload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid booking payload');
    }
    const userEmail = getActiveUserEmailOrThrow_();
    const cfg = getConfigMap_();
    const roleInfo = resolveUserRoleAndSupervisors_(userEmail);

    const targetProjectId = String(payload.projectId || '').trim();
    const matchedProjects = getMatchedProjects_(userEmail, roleInfo.isStaff);
    const matchedProj = matchedProjects.find(p => p.projectId === targetProjectId);
    if (!matchedProj) {
      throw new Error('AUTH_DENIED: You are not authorized to submit a booking for this project');
    }

    const reqDate = String(payload.date || '').trim();
    const reqPeriod = String(payload.period || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(reqDate) || !reqPeriod) {
      throw new Error('VALIDATION_ERROR: Invalid booking date or period format');
    }

    const basePeriod = reqPeriod.startsWith('P8') ? 'P8' : reqPeriod;
    const validBasePeriods = ['P4', 'P5', 'P6', 'P8'];
    if (!validBasePeriods.includes(basePeriod)) {
      throw new Error('VALIDATION_ERROR: Unsupported period');
    }
    if (!roleInfo.isStaff && basePeriod !== matchedProj.allowedLunch && basePeriod !== 'P8') {
      throw new Error(`VALIDATION_ERROR: Grade ${matchedProj.grade} may only book ${matchedProj.allowedLunch} or P8`);
    }

    const normalizeDefaultItems = (arr) => (Array.isArray(arr) ? arr : []).map(it => Object.assign({}, it, {
      approval: it.fromLab === 'Yes' ? 'Pending' : 'Bring own',
      remark: ''
    }));

    const authorPayload = {
      projectId: matchedProj.projectId,
      projectName: matchedProj.name,
      grade: matchedProj.grade,
      members: matchedProj.members,
      memberEmails: matchedProj.emails,
      teacher: matchedProj.teacher,
      docUrl: matchedProj.docUrl,
      date: reqDate,
      period: reqPeriod,
      equipment: normalizeDefaultItems(payload.equipment),
      chemicals: normalizeDefaultItems(payload.chemicals),
      procedure: String(payload.procedure || ''),
      wasteDisposal: String(payload.wasteDisposal || ''),
      notes: String(payload.notes || '')
    };

    validateBookingEquipmentRules_(authorPayload.period, authorPayload.equipment);

    const resultData = withScriptLock_(15000, () => {
      const studentSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.STUDENT_SHEET_ID);
      const schedSheet = studentSS.getSheetByName('Schedule');
      const schedData = schedSheet ? schedSheet.getDataRange().getValues().slice(1) : [];
      const todayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
      const uniqueDates = [...new Set(
        schedData.map(r => r[0] instanceof Date ? Utilities.formatDate(r[0], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd') : String(r[0] || '').trim()).filter(Boolean)
      )].sort();

      if (!uniqueDates.includes(authorPayload.date) || authorPayload.date < todayStr) {
        throw new Error('VALIDATION_ERROR: Selected date is not a valid active or future school date');
      }

      if (!roleInfo.isStaff && cfg.ENABLE_ADVANCE_LEAD_TIME_LOCK !== false) {
        const minDays = Number(cfg.MIN_ADVANCE_BOOKING_DAYS) || 0;
        if (minDays > 0) {
          const allowedStudentDates = uniqueDates.filter(d => d > todayStr).slice(minDays);
          if (!allowedStudentDates.includes(authorPayload.date)) {
            throw new Error(`ต้องจองล่วงหน้าอย่างน้อย ${minDays} วันทำการของโรงเรียน`);
          }
        }
      }

      assertStockAvailable_(authorPayload.date, authorPayload.period, authorPayload.equipment, authorPayload.chemicals);

      const tempRef = 'TAB-' + Utilities.getUuid().slice(0, 8).toUpperCase();
      const docResult = appendBookingTabToProjectDoc_(tempRef, authorPayload);
      const deepLinkedDocUrl = typeof docResult === 'string' ? docResult : docResult.docUrl;
      const tabId = (typeof docResult === 'object' && docResult.tabId) ? String(docResult.tabId).trim() : '';
      const bookingId = (typeof docResult === 'object' && docResult.bookingId) ? String(docResult.bookingId).trim() : (tabId || tempRef);
      const tabTitle = typeof docResult === 'string' ? formatBookingTabTitle_(authorPayload.date, authorPayload.period) : docResult.tabTitle;

      const backendSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID);
      const queueSheet = backendSS.getSheetByName('Queue');
      if (!queueSheet) throw new Error('ไม่พบแท็บ Queue ใน Backend Workbook');
      ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);

      queueSheet.appendRow([
        bookingId,
        new Date(),
        authorPayload.date,
        authorPayload.period,
        sanitizeFormulaCell_(`${authorPayload.projectId}: ${authorPayload.projectName}`),
        authorPayload.grade,
        sanitizeFormulaCell_(authorPayload.members || ''),
        sanitizeFormulaCell_(authorPayload.memberEmails || ''),
        sanitizeFormulaCell_(authorPayload.teacher || ''),
        '',
        '',
        'PENDING',
        JSON.stringify(authorPayload.equipment),
        JSON.stringify(authorPayload.chemicals),
        deepLinkedDocUrl,
        '',
        tabTitle,
        sanitizeFormulaCell_(authorPayload.procedure),
        sanitizeFormulaCell_(authorPayload.wasteDisposal),
        sanitizeFormulaCell_(authorPayload.notes),
        '[]'
      ]);

      applyDataValidations_();
      rebuildScheduleSlotRow_(authorPayload.date, authorPayload.period);
      recordUsageStat_('SUBMIT_BOOKING', 'BookingForm', `${bookingId} (${authorPayload.projectId})`, roleInfo.role, userEmail);

      try {
        dispatchStudentSubmissionChat_({
          bookingId: bookingId,
          docUrl: deepLinkedDocUrl,
          dateStr: authorPayload.date,
          period: authorPayload.period,
          tabTitle: tabTitle,
          projectName: `${authorPayload.projectId}: ${authorPayload.projectName}`,
          grade: authorPayload.grade,
          members: authorPayload.members,
          teacher: authorPayload.teacher,
          actorEmail: userEmail,
          equipment: authorPayload.equipment,
          chemicals: authorPayload.chemicals
        });
      } catch (chatErr) {
        Logger.log('[Router] Submission Chat warning: ' + chatErr.message);
      }

      return { bookingId: bookingId, docUrl: deepLinkedDocUrl, tabTitle: tabTitle, tabId: tabId };
    });

    return {
      ok: true,
      success: true,
      data: resultData,
      bookingId: resultData.bookingId,
      docUrl: resultData.docUrl,
      message: 'สร้างการจองและเพิ่มแท็บใน Google Doc เรียบร้อยแล้ว'
    };
  } catch (err) {
    let isStaffCaller = false;
    try {
      const email = getActiveEmailOptional_();
      if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
    } catch (e) {}
    return { ok: false, success: false, message: sanitizeClientError_(err, isStaffCaller) };
  }
}



/**
 * Universal RPC: Block Out Lab Class (Staff RBAC enforced & locked)
 */
function apiBlockLabClassSlots(blockPayload) {
  try {
    const { email, roleInfo } = requireStaffAccess_();
    if (!blockPayload || !Array.isArray(blockPayload.slots) || blockPayload.slots.length === 0) {
      throw new Error('VALIDATION_ERROR: At least one date/period slot is required');
    }
    const labRoom = String(blockPayload.labRoom || '').trim();
    if (!ECOSYSTEM_CONFIG.LAB_ROOMS.includes(labRoom)) {
      throw new Error('VALIDATION_ERROR: Invalid lab room');
    }
    const classTitle = String(blockPayload.classTitle || '').trim();
    if (!classTitle) {
      throw new Error('VALIDATION_ERROR: Class title is required');
    }

    const resultCount = withScriptLock_(15000, () => {
      const backendSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID);
      const queueSheet = backendSS.getSheetByName('Queue');
      if (!queueSheet) throw new Error('ไม่พบแท็บ Queue ใน Backend Workbook');
      ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);

      const tsPart = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyyMMdd-HHmmss');
      blockPayload.slots.forEach((slot, idx) => {
        const blockId = `BLK-${tsPart}-${String(idx + 1).padStart(2, '0')}${Utilities.getUuid().slice(0, 4).toUpperCase()}`;
        queueSheet.appendRow([
          blockId,
          new Date(),
          String(slot.date || '').trim(),
          String(slot.period || '').trim(),
          sanitizeFormulaCell_(classTitle),
          'CLASS',
          'Lab Class',
          '',
          'Staff',
          labRoom,
          'Staff',
          'UNAVAILABLE (Lab Class)',
          JSON.stringify(blockPayload.equipment || []),
          '[]',
          '',
          sanitizeFormulaCell_(String(blockPayload.remark || '')),
          ''
        ]);
        rebuildScheduleSlotRow_(String(slot.date || '').trim(), String(slot.period || '').trim());
      });

      applyDataValidations_();
      recordUsageStat_('BLOCK_SLOTS', 'RoomBlocker', `${blockPayload.slots.length} slots in ${labRoom}`, roleInfo.role, email);

      try {
        dispatchLabClassBlockedChat_({
          classTitle: classTitle,
          labRoom: labRoom,
          slots: blockPayload.slots,
          remark: String(blockPayload.remark || '').trim(),
          actorEmail: email
        });
      } catch (chatErr) {
        Logger.log('[Router] Lab class block Chat warning: ' + chatErr.message);
      }

      return blockPayload.slots.length;
    });

    return { ok: true, success: true, count: resultCount, data: { count: resultCount }, message: 'บล็อกช่วงเวลาเรียบร้อยแล้ว' };
  } catch (err) {
    let isStaffCaller = false;
    try {
      const email = getActiveEmailOptional_();
      if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
    } catch (e) {}
    return { ok: false, success: false, message: sanitizeClientError_(err, isStaffCaller) };
  }
}



/**
 * Universal RPC: Staff Decision Handler (Staff RBAC enforced & locked via withScriptLock_)
 */
function apiProcessTaltDecision(decisionPayload) {
  try {
    const { email, roleInfo } = requireStaffAccess_();
    if (!decisionPayload || typeof decisionPayload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid decision payload');
    }
    const row = Number(decisionPayload.rowNum);
    const status = String(decisionPayload.status || '').trim();
    const labRoom = String(decisionPayload.labRoom || '').trim();
    const rawSupervisor = String(decisionPayload.supervisor || '').trim();
    const matchedSup = rawSupervisor ? findSupervisorDirectoryEntry_(rawSupervisor, readSupervisorsDirectory_()) : null;
    const supervisor = matchedSup ? matchedSup.displayName : rawSupervisor;
    let feedback = String(decisionPayload.feedback || '').trim();
    const clarItems = Array.isArray(decisionPayload.clarificationItems)
      ? decisionPayload.clarificationItems.map(it => ({
        key: String(it.key || '').trim(),
        label: String(it.label || '').trim(),
        question: String(it.question || '').trim()
      })).filter(it => it.label && it.question)
      : [];

    if (!Number.isInteger(row) || row < 2) {
      throw new Error('VALIDATION_ERROR: Invalid target queue row');
    }
    if (!['PENDING', 'APPROVED', 'NEEDS CLARIFICATION', 'REJECTED'].includes(status)) {
      throw new Error('VALIDATION_ERROR: Invalid decision status');
    }
    if (status === 'REJECTED' && !feedback) {
      throw new Error('VALIDATION_ERROR: Feedback is required when rejecting a booking');
    }
    if (status === 'NEEDS CLARIFICATION' && clarItems.length === 0 && !feedback) {
      throw new Error('VALIDATION_ERROR: Please select at least one item to clarify or provide general feedback');
    }
    if (status === 'APPROVED' && (!ECOSYSTEM_CONFIG.LAB_ROOMS.includes(labRoom) || !supervisor)) {
      throw new Error('VALIDATION_ERROR: Approved bookings require valid lab room and supervisor');
    }

    const out = withScriptLock_(15000, () => {
      const backendSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID);
      const queueSheet = backendSS.getSheetByName('Queue');
      if (!queueSheet) throw new Error('ไม่พบแท็บ Queue ใน Backend Workbook');
      ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);
      if (row > queueSheet.getLastRow()) {
        throw new Error('VALIDATION_ERROR: Target queue row does not exist');
      }

      const rowWidth = Math.max(21, queueSheet.getLastColumn ? queueSheet.getLastColumn() : 21);
      const rowValues = queueSheet.getRange(row, 1, 1, rowWidth).getValues()[0];
      const existingRec = parseQueueRow_(rowValues, row);
      const dateStr = existingRec.date;
      const period = existingRec.period;
      const prevSnapshot = {
        labRoom: existingRec.labRoom,
        supervisor: existingRec.supervisor,
        status: existingRec.status,
        feedback: existingRec.feedback
      };

      const nextEquip = Array.isArray(decisionPayload.equipment)
        ? decisionPayload.equipment.map(it => Object.assign({}, it, {
          approval: String(it.approval || (it.fromLab === 'Yes' ? 'Pending' : 'Bring own')).trim(),
          remark: String(it.remark || '').trim()
        }))
        : existingRec.equipment;
      const nextChem = Array.isArray(decisionPayload.chemicals)
        ? decisionPayload.chemicals.map(ch => Object.assign({}, ch, {
          approval: String(ch.approval || (ch.fromLab === 'Yes' ? 'Pending' : 'Bring own')).trim(),
          remark: String(ch.remark || '').trim()
        }))
        : existingRec.chemicals;

      if (Array.isArray(decisionPayload.equipment)) {
        validateBookingEquipmentRules_(period, nextEquip);
      }

      if (status === 'APPROVED' && !decisionPayload.forceOverride) {
        const cfg = getConfigMap_();
        const maxCap = Number(cfg.MAX_PROJECTS_PER_ROOM) || 3;
        const allQueue = queueSheet.getDataRange().getValues().slice(1);
        let roomCount = 0;
        allQueue.forEach((r, idx) => {
          const d = r[2] instanceof Date ? Utilities.formatDate(r[2], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd') : String(r[2]).trim();
          if ((idx + 2) !== row && d === dateStr && String(r[3]).trim() === period && String(r[9]).trim() === labRoom && String(r[11]).trim() === 'APPROVED') {
            roomCount++;
          }
        });
        if (roomCount >= maxCap) {
          return {
            ok: true,
            success: false,
            needsConfirm: true,
            message: `${labRoom} มีโครงงานที่อนุมัติแล้ว ${roomCount} โครงงานในรอบ ${dateStr} (${period}) (Soft Cap: ${maxCap}) ยืนยันอนุมัติเพิ่มหรือไม่?`
          };
        }
      }

      const nextClarLog = existingRec.clarificationLog.slice();
      if (status === 'NEEDS CLARIFICATION') {
        const generalQ = feedback;
        const clarSummaryLines = clarItems.map(it => `[${it.label}]: ${it.question}`);
        if (generalQ) clarSummaryLines.push(generalQ);
        feedback = clarSummaryLines.join(' | ');
        nextClarLog.push({
          round: nextClarLog.length + 1,
          askedAt: Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm'),
          askedBy: email,
          items: clarItems,
          generalQuestion: generalQ,
          answeredAt: '',
          answeredBy: '',
          answers: [],
          generalAnswer: ''
        });
      }

      queueSheet.getRange(row, 10, 1, 5).setValues([[
        labRoom,
        supervisor,
        status,
        JSON.stringify(nextEquip),
        JSON.stringify(nextChem)
      ]]);
      queueSheet.getRange(row, 16).setValue(sanitizeFormulaCell_(feedback));
      queueSheet.getRange(row, 21).setValue(JSON.stringify(nextClarLog));

      finalizeBookingStatusChange_(backendSS, queueSheet, row, status, email, prevSnapshot, {
        syncItems: true,
        syncClarifications: status === 'NEEDS CLARIFICATION' || nextClarLog.length > 0,
        clarificationItems: clarItems
      });
      recordUsageStat_('DECISION', 'ApprovalQueue', `Row ${row} -> ${status}`, roleInfo.role, email);

      return { ok: true, success: true, data: {}, message: `อัปเดตสถานะเป็น ${status} เรียบร้อยแล้ว` };
    });

    return out;
  } catch (err) {
    let isStaffCaller = false;
    try {
      const email = getActiveEmailOptional_();
      if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
    } catch (e) {}
    return { ok: false, success: false, message: sanitizeClientError_(err, isStaffCaller) };
  }
}



/**
 * Universal RPC: Edit Booking from Booking Logs (Staff RBAC enforced & locked via withScriptLock_).
 * Supports updating Status, Room, Supervisor, Equipment, Chemicals, Feedback, syncing Google Doc tab,
 * recording audit log, and optionally emailing ONLY changed ("from -> to") fields.
 */
function apiUpdateBookingFromLog(editPayload) {
  try {
    const { email, roleInfo } = requireStaffAccess_();
    if (!editPayload || typeof editPayload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid booking edit payload');
    }

    const row = Number(editPayload.rowNum);
    const status = String(editPayload.status || '').trim();
    const labRoom = String(editPayload.labRoom || '').trim();
    const rawSupervisor = String(editPayload.supervisor || '').trim();
    const matchedSup = rawSupervisor ? findSupervisorDirectoryEntry_(rawSupervisor, readSupervisorsDirectory_()) : null;
    const supervisor = matchedSup ? matchedSup.displayName : rawSupervisor;
    const feedback = String(editPayload.feedback || '');
    const equipment = Array.isArray(editPayload.equipment) ? editPayload.equipment : [];
    const chemicals = Array.isArray(editPayload.chemicals) ? editPayload.chemicals : [];
    const sendEmail = Boolean(editPayload.sendEmail);

    if (!Number.isInteger(row) || row < 2) {
      throw new Error('VALIDATION_ERROR: Invalid target queue row');
    }
    if (!ECOSYSTEM_CONFIG.QUEUE_STATUSES.includes(status)) {
      throw new Error('VALIDATION_ERROR: Invalid booking status');
    }
    if ((status === 'REJECTED' || status === 'NEEDS CLARIFICATION') && !feedback.trim()) {
      throw new Error('VALIDATION_ERROR: Feedback is required when rejecting or requesting clarification');
    }
    if (status === 'APPROVED' && (!ECOSYSTEM_CONFIG.LAB_ROOMS.includes(labRoom) || !supervisor)) {
      throw new Error('VALIDATION_ERROR: Approved bookings require valid lab room and supervisor');
    }

    const out = withScriptLock_(15000, () => {
      const backendSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID);
      const queueSheet = backendSS.getSheetByName('Queue');
      if (!queueSheet) throw new Error('ไม่พบแท็บ Queue ใน Backend Workbook');
      if (row > queueSheet.getLastRow()) {
        throw new Error('VALIDATION_ERROR: Target queue row does not exist');
      }

      const rowWidth = Math.max(21, queueSheet.getLastColumn ? queueSheet.getLastColumn() : 21);
      const rowValues = queueSheet.getRange(row, 1, 1, rowWidth).getValues()[0];
      const existingRec = parseQueueRow_(rowValues, row);
      const bookingId = existingRec.bookingId;
      const period = existingRec.period;
      const projectName = existingRec.projectName;
      const memberEmails = existingRec.memberEmails;
      const prevRoom = existingRec.labRoom;
      const prevSup = existingRec.supervisor;
      const prevStatus = existingRec.status;
      const prevEquip = existingRec.equipment || [];
      const prevChem = existingRec.chemicals || [];
      const docUrl = existingRec.docUrl;
      const prevFeedback = existingRec.feedback;

      validateBookingEquipmentRules_(period, equipment);

      // Write updated values to Queue sheet
      queueSheet.getRange(row, 10).setValue(labRoom);
      queueSheet.getRange(row, 11).setValue(supervisor);
      queueSheet.getRange(row, 12).setValue(status);
      queueSheet.getRange(row, 13).setValue(JSON.stringify(equipment));
      queueSheet.getRange(row, 14).setValue(JSON.stringify(chemicals));
      queueSheet.getRange(row, 16).setValue(sanitizeFormulaCell_(feedback));
      rebuildScheduleSlotRow_(existingRec.date, period);
      SpreadsheetApp.flush();

      // Sync Doc tab: items (restores/removes equipment & chemicals tables) + review fields
      if (docUrl) {
        try {
          updateBookingTabItems_(docUrl, equipment, chemicals);
          updateBookingTabReviewFields_(docUrl, {
            status, labRoom, supervisor, feedback,
            prevStatus: prevStatus, prevRoom: prevRoom,
            prevSupervisor: prevSup, prevFeedback: prevFeedback
          });
        } catch (docErr) {
          Logger.log('[Router] Staff edit Doc sync warning: ' + docErr.message);
        }
      }

      // Build diff for email (c.label is used by dispatchBookingEditDiffEmail_)
      const changes = [];
      if (prevStatus !== status) changes.push({ label: 'Approval Status', fromVal: prevStatus || '-', toVal: status });
      if (prevRoom !== labRoom) changes.push({ label: 'Assigned Lab Room', fromVal: prevRoom || '-', toVal: labRoom });
      if (prevSup !== supervisor) changes.push({ label: 'Assigned Supervisor', fromVal: prevSup || '-', toVal: supervisor });
      if ((prevFeedback || '') !== feedback) changes.push({ label: 'Feedback / Comments', fromVal: prevFeedback || '-', toVal: feedback });
      const oldEqStr = summarizeItemsList_(prevEquip, false);
      const newEqStr = summarizeItemsList_(equipment, false);
      if (oldEqStr !== newEqStr) changes.push({ label: 'Equipment', fromVal: oldEqStr, toVal: newEqStr });
      const oldChStr = summarizeItemsList_(prevChem, true);
      const newChStr = summarizeItemsList_(chemicals, true);
      if (oldChStr !== newChStr) changes.push({ label: 'Chemicals', fromVal: oldChStr, toVal: newChStr });

      if (changes.length > 0) {
        try {
          const updatedRec = Object.assign({}, existingRec, {
            dateStr: existingRec.date,
            labRoom, supervisor, status, feedback, equipment, chemicals, changes,
            editedBy: 'staff',
            actorEmail: email
          });
          if (sendEmail) {
            dispatchBookingEditDiffEmail_(updatedRec);
          } else {
            dispatchBookingEditDiffChat_(updatedRec);
          }
        } catch (mailErr) {
          Logger.log('[Router] Staff edit notification warning: ' + mailErr.message);
        }
      }

      // Append canonical 12-column row to Logs sheet
      try {
        appendAuditLogRow_(backendSS, email, {
          bookingId: bookingId,
          dateStr: existingRec.date,
          period: period,
          projectName: projectName,
          actionLabel: `STAFF_EDIT (${status})`,
          labRoom: labRoom,
          supervisor: supervisor,
          feedback: feedback || (changes.map(c => c.label).join(', ')),
          docUrl: docUrl,
          tabTitle: existingRec.tabTitle
        });
      } catch (logErr) {
        Logger.log('[Router] Staff edit log warning: ' + logErr.message);
      }

      recordUsageStat_('STAFF_EDIT', projectName, `${bookingId} updated`, roleInfo.role, email);
      return { bookingId };
    });
    return { ok: true, success: true, data: out, message: 'Booking updated successfully.' };
  } catch (err) {
    return { ok: false, success: false, message: sanitizeClientError_(err, false) };
  }
}

/**
 * Universal RPC: Student Clarification Response (Authenticated Project Member/Staff).
 * Transitions a NEEDS CLARIFICATION booking back to PENDING review and notifies TALT.
 */
function apiSubmitStudentClarification(clarPayload) {
  try {
    if (!clarPayload || typeof clarPayload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid clarification payload');
    }
    const userEmail = getActiveUserEmailOrThrow_();
    const roleInfo = resolveUserRoleAndSupervisors_(userEmail);
    const matchedProjects = getMatchedProjects_(userEmail, roleInfo.isStaff);

    const row = Number(clarPayload.rowNum);
    const note = String(clarPayload.clarificationNote || clarPayload.generalAnswer || '').trim();
    const itemAnswers = Array.isArray(clarPayload.itemAnswers)
      ? clarPayload.itemAnswers.map(a => ({
        key: String(a.key || '').trim(),
        label: String(a.label || '').trim(),
        answer: String(a.answer || '').trim()
      })).filter(a => a.label && a.answer)
      : [];

    if (!Number.isInteger(row) || row < 2) {
      throw new Error('VALIDATION_ERROR: Invalid booking reference');
    }
    if (itemAnswers.length === 0 && !note) {
      throw new Error('VALIDATION_ERROR: Please enter your clarification response(s) before submitting');
    }

    const out = withScriptLock_(15000, () => {
      const backendSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID);
      const queueSheet = backendSS.getSheetByName('Queue');
      if (!queueSheet) throw new Error('ไม่พบแท็บ Queue ใน Backend Workbook');
      ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);
      if (row > queueSheet.getLastRow()) {
        throw new Error('VALIDATION_ERROR: Target booking does not exist');
      }

      const rowWidth = Math.max(21, queueSheet.getLastColumn ? queueSheet.getLastColumn() : 21);
      const rowValues = queueSheet.getRange(row, 1, 1, rowWidth).getValues()[0];
      const rec = parseQueueRow_(rowValues, row);
      const bookingId = rec.bookingId;
      const dateStr = rec.date;
      const period = rec.period;
      const projectNameCol = rec.projectName;
      const labRoom = rec.labRoom;
      const supervisor = rec.supervisor;
      const currentStatus = rec.status;
      const docUrl = rec.docUrl;
      const prevFeedback = rec.feedback;
      const tabTitle = rec.tabTitle;

      const ownsProject = matchedProjects.some(p =>
        projectNameCol.startsWith(`${p.projectId}:`) || projectNameCol === p.name
      );
      if (!ownsProject) {
        throw new Error('AUTH_DENIED: You are not authorized to clarify a booking for another project');
      }
      if (currentStatus !== 'NEEDS CLARIFICATION') {
        throw new Error('VALIDATION_ERROR: Only bookings marked NEEDS CLARIFICATION can be clarified');
      }

      const clarLog = rec.clarificationLog.slice();
      const nowStamp = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
      let openRound = null;
      for (let i = clarLog.length - 1; i >= 0; i--) {
        if (!clarLog[i].answeredAt) {
          openRound = clarLog[i];
          break;
        }
      }
      if (!openRound) {
        openRound = {
          round: clarLog.length + 1,
          askedAt: '',
          askedBy: 'Lab Staff',
          items: [],
          generalQuestion: prevFeedback,
          answeredAt: '',
          answeredBy: '',
          answers: [],
          generalAnswer: ''
        };
        clarLog.push(openRound);
      }
      openRound.answeredAt = nowStamp;
      openRound.answeredBy = userEmail;
      openRound.answers = itemAnswers;
      openRound.generalAnswer = note;

      const answerSummaryParts = itemAnswers.map(a => `[${a.label}]: ${a.answer}`);
      if (note) answerSummaryParts.push(note);
      const joinedAnswers = answerSummaryParts.join(' | ');

      const updatedFeedback = prevFeedback
        ? `${prevFeedback} | [Student Clarification]: ${joinedAnswers}`
        : `[Student Clarification]: ${joinedAnswers}`;

      queueSheet.getRange(row, 12).setValue('PENDING');
      queueSheet.getRange(row, 16).setValue(sanitizeFormulaCell_(updatedFeedback));
      queueSheet.getRange(row, 21).setValue(JSON.stringify(clarLog));

      rebuildScheduleSlotRow_(dateStr, period);

      if (docUrl) {
        try {
          updateBookingTabReviewFields_(docUrl, {
            status: 'PENDING',
            labRoom: labRoom,
            supervisor: supervisor,
            feedback: updatedFeedback,
            prevStatus: currentStatus,
            prevRoom: labRoom,
            prevSupervisor: supervisor,
            prevFeedback: prevFeedback
          });
          updateBookingTabClarificationTable_(docUrl, clarLog);
        } catch (docErr) {
          Logger.log('[Router] Clarification Doc sync warning: ' + docErr.message);
        }
      }

      appendAuditLogRow_(backendSS, userEmail, {
        bookingId: bookingId,
        dateStr: dateStr,
        period: period,
        projectName: projectNameCol,
        actionLabel: 'CLARIFICATION SUBMITTED',
        labRoom: labRoom,
        supervisor: supervisor,
        feedback: joinedAnswers,
        docUrl: docUrl,
        tabTitle: tabTitle
      });
      SpreadsheetApp.flush();

      dispatchStudentClarificationEmail_({
        bookingId: bookingId,
        projectName: projectNameCol,
        dateStr: dateStr,
        period: period,
        tabTitle: tabTitle,
        supervisor: supervisor,
        actorEmail: userEmail,
        clarificationNote: note,
        itemAnswers: itemAnswers,
        docUrl: docUrl
      });

      recordUsageStat_('SUBMIT_CLARIFICATION', 'SlotDetailModal', `${bookingId} returned to PENDING`, roleInfo.role, userEmail);
      return {
        ok: true,
        success: true,
        data: { bookingId: bookingId, status: 'PENDING' },
        message: 'Clarification submitted! Booking returned to Pending Review queue.'
      };
    });

    return out;
  } catch (err) {
    let isStaffCaller = false;
    try {
      const email = getActiveEmailOptional_();
      if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
    } catch (e) {}
    return { ok: false, success: false, message: sanitizeClientError_(err, isStaffCaller) };
  }
}



/**
 * Universal RPC: Sandbox Pre-Test Cleanup (Staff RBAC enforced; restricted strictly to Dummy Test & TEST_DOC_ID).
 * Deletes prior Dummy Test Queue rows, matching audit logs, rebuilds Schedule rows, and deletes stored Booking Tabs
 * while preserving Tab 1 (Proposal Info).
 */
function apiCleanupDummyTestData() {
  try {
    const { email, roleInfo } = requireStaffAccess_();
    const summary = cleanupDummyTestArtifacts_();
    recordUsageStat_('CLEANUP_DUMMY_TEST', 'TestHarness', `Removed ${summary.removedQueueRows} booking(s) & ${summary.deletedTabsCount} Doc tab(s)`, roleInfo.role, email);
    return { ok: true, success: true, data: summary, message: 'Dummy Test environment cleaned up successfully' };
  } catch (err) {
    let isStaffCaller = false;
    try {
      const email = getActiveEmailOptional_();
      if (email) isStaffCaller = resolveUserRoleAndSupervisors_(email).isStaff;
    } catch (e) {}
    return { ok: false, success: false, message: sanitizeClientError_(err, isStaffCaller) };
  }
}


/**
 * Student POV: Cancels an owned PENDING, NEEDS CLARIFICATION, or APPROVED booking.
 * Marks status REJECTED with student cancellation note, releases Schedule/stock, and notifies staff.
 * @param {{ rowNum: number, reason?: string }} cancelPayload
 */
function apiStudentCancelBooking(cancelPayload) {
  try {
    const userEmail = getActiveUserEmailOrThrow_();
    const roleInfo = resolveUserRoleAndSupervisors_(userEmail);
    const matchedProjects = getMatchedProjects_(userEmail, roleInfo.isStaff);
    const row = Number(cancelPayload && cancelPayload.rowNum);
    if (!Number.isInteger(row) || row < 2) throw new Error('VALIDATION_ERROR: Invalid booking reference');
    const reason = String((cancelPayload && cancelPayload.reason) || 'Cancelled by student').trim();

    const out = withScriptLock_(15000, () => {
      const backendSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID);
      const queueSheet = backendSS.getSheetByName('Queue');
      if (!queueSheet || row > queueSheet.getLastRow()) throw new Error('VALIDATION_ERROR: Target booking does not exist');
      const rowWidth = Math.max(21, queueSheet.getLastColumn ? queueSheet.getLastColumn() : 21);
      const r = queueSheet.getRange(row, 1, 1, rowWidth).getValues()[0];
      const rec = parseQueueRow_(r, row);

      const isOwner = matchedProjects.some(p => rec.projectName.startsWith(`${p.projectId}:`) || rec.projectName === p.name);
      if (!isOwner && !roleInfo.isStaff) throw new Error('AUTH_DENIED: You can only cancel bookings for your own project');
      if (String(rec.bookingId || '').startsWith('BLK-')) throw new Error('VALIDATION_ERROR: Cannot cancel curriculum Lab Class blocks');
      if (rec.status === 'REJECTED') throw new Error('VALIDATION_ERROR: Booking is already cancelled/rejected');

      const note = `Cancelled by student (${userEmail}): ${reason}`;
      queueSheet.getRange(row, 12).setValue('REJECTED');
      queueSheet.getRange(row, 16).setValue(sanitizeFormulaCell_(note));
      finalizeBookingStatusChange_(backendSS, queueSheet, row, 'REJECTED', userEmail, {
        status: rec.status,
        labRoom: rec.labRoom,
        supervisor: rec.supervisor,
        feedback: rec.feedback
      }, {
        cancelledByStudent: true
      });
      recordUsageStat_('STUDENT_CANCEL', rec.projectName, `${rec.bookingId} cancelled`, roleInfo.role, userEmail);
      return { bookingId: rec.bookingId, date: rec.date, period: rec.period, projectName: rec.projectName };
    });
    return { ok: true, success: true, data: out, message: 'Booking cancelled and slot released.' };
  } catch (err) {
    return { ok: false, success: false, message: sanitizeClientError_(err, false) };
  }
}

/**
 * Student POV: Edits equipment, chemicals, procedure, waste disposal, and notes on an owned PENDING/NEEDS CLARIFICATION booking.
 * @param {{ rowNum: number, equipment: Array, chemicals: Array, procedure: string, wasteDisposal: string, notes: string }} editPayload
 */
function apiStudentUpdateBooking(editPayload) {
  try {
    const userEmail = getActiveUserEmailOrThrow_();
    const roleInfo = resolveUserRoleAndSupervisors_(userEmail);
    const matchedProjects = getMatchedProjects_(userEmail, roleInfo.isStaff);
    const row = Number(editPayload && editPayload.rowNum);
    if (!Number.isInteger(row) || row < 2) throw new Error('VALIDATION_ERROR: Invalid booking reference');

    const equip = Array.isArray(editPayload.equipment) ? editPayload.equipment : [];
    const chems = Array.isArray(editPayload.chemicals) ? editPayload.chemicals : [];
    const proc = String(editPayload.procedure || '').trim();
    const waste = String(editPayload.wasteDisposal || '').trim();
    const notes = String(editPayload.notes || '').trim();
    if (!proc || !waste) throw new Error('VALIDATION_ERROR: Procedure and Waste Disposal Plan are required');

    const out = withScriptLock_(15000, () => {
      const backendSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID);
      const queueSheet = backendSS.getSheetByName('Queue');
      if (!queueSheet || row > queueSheet.getLastRow()) throw new Error('VALIDATION_ERROR: Target booking does not exist');
      const rowWidth = Math.max(21, queueSheet.getLastColumn ? queueSheet.getLastColumn() : 21);
      const r = queueSheet.getRange(row, 1, 1, rowWidth).getValues()[0];
      const rec = parseQueueRow_(r, row);

      const isOwner = matchedProjects.some(p => rec.projectName.startsWith(`${p.projectId}:`) || rec.projectName === p.name);
      if (!isOwner && !roleInfo.isStaff) throw new Error('AUTH_DENIED: You can only edit bookings for your own project');
      if (rec.status !== 'PENDING' && rec.status !== 'NEEDS CLARIFICATION') {
        throw new Error('VALIDATION_ERROR: Only PENDING or NEEDS CLARIFICATION bookings can be edited');
      }

      validateBookingEquipmentRules_(rec.period, equip);
      queueSheet.getRange(row, 13).setValue(JSON.stringify(equip));
      queueSheet.getRange(row, 14).setValue(JSON.stringify(chems));
      queueSheet.getRange(row, 18).setValue(sanitizeFormulaCell_(proc));
      queueSheet.getRange(row, 19).setValue(sanitizeFormulaCell_(waste));
      queueSheet.getRange(row, 20).setValue(sanitizeFormulaCell_(notes));
      SpreadsheetApp.flush();

      if (rec.docUrl) {
        try {
          updateBookingTabItems_(rec.docUrl, equip, chems);
        } catch (docErr) {
          Logger.log('[Router] Student edit Doc sync warning: ' + docErr.message);
        }
      }

      const changes = [];
      const oldEq = summarizeItemsList_(rec.equipment || [], false);
      const newEq = summarizeItemsList_(equip, false);
      if (oldEq !== newEq) changes.push({ label: 'Equipment', fromVal: oldEq, toVal: newEq });
      const oldCh = summarizeItemsList_(rec.chemicals || [], true);
      const newCh = summarizeItemsList_(chems, true);
      if (oldCh !== newCh) changes.push({ label: 'Chemicals', fromVal: oldCh, toVal: newCh });
      if (String(rec.procedure || '').trim() !== proc) changes.push({ label: 'Procedure', fromVal: rec.procedure || '-', toVal: proc });
      if (String(rec.wasteDisposal || '').trim() !== waste) changes.push({ label: 'Waste Disposal', fromVal: rec.wasteDisposal || '-', toVal: waste });
      if (String(rec.notes || '').trim() !== notes) changes.push({ label: 'Student Notes', fromVal: rec.notes || '-', toVal: notes });

      if (changes.length > 0) {
        try {
          const updatedRec = Object.assign({}, rec, {
            dateStr: rec.date,
            equipment: equip,
            chemicals: chems,
            procedure: proc,
            wasteDisposal: waste,
            notes: notes,
            changes: changes,
            editedBy: 'student',
            actorEmail: userEmail
          });
          dispatchBookingEditDiffEmail_(updatedRec);
        } catch (mailErr) {
          Logger.log('[Router] Student edit diff email warning: ' + mailErr.message);
        }
      }
      recordUsageStat_('STUDENT_EDIT', rec.projectName, `${rec.bookingId} updated`, roleInfo.role, userEmail);
      return { bookingId: rec.bookingId };
    });
    return { ok: true, success: true, data: out, message: 'Booking updated successfully.' };
  } catch (err) {
    return { ok: false, success: false, message: sanitizeClientError_(err, false) };
  }
}