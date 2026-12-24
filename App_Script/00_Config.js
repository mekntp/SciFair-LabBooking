/**
 * @file 00_Config.js
 * @purpose Master configuration engine, ScriptProperties loader, 2-tier cache, Config/Stats/TutorialStatus initializers & Sheets menu.
 * @exports ECOSYSTEM_CONFIG, DEFAULT_MESSAGE_TEMPLATES_, getRiskTopics_, openSpreadsheetCached_, getStudentSS_, getBackendSS_, getScriptProp_, setupScriptProperties_, getTaltChatWebhookUrl_, getPortalWebAppUrl_, getConfigMap_, getActiveLabRooms_, getActiveLabClassSubjects_, createConfigSheetIfMissing_, createStatsSheetIfMissing_, ensureChemicalPrepLogSheet_, ensureMessageTemplatesSheet_, getMessageTemplateOverrides_, invalidateMessageTemplatesCache_, extractTemplatePlaceholders_, resolveMessageTemplate_, recordUsageStat_, ensureTutorialStatusSheet_, getTutorialStatusMap_, getUserTutorialStatus_, setUserTutorialStatus_, onOpen, menuInitializeConfigSheet, menuSetupLabInventoryColumns, menuConvertCleapssYearToMinGrade, menuFlushAndSync
 * @dependencies 02_DatabaseService.js (sanitizeFormulaCell_, setupLabInventoryColumns_, convertCleapssYearToMinGrade_)
 * @sheets Backend!Config, Backend!Stats, Backend!TutorialStatus, Backend!ChemicalPrepLog, Backend!MessageTemplates
 * @project Lab Oops OS - Project 13: Science Fair Lab Booking & Document Automation System
 */

const EXEC_SS_CACHE_ = { app: null, openFn: null, byId: {} };

/**
 * Memoizes SpreadsheetApp.openById() within a single GAS execution (or matching Node sandbox mock)
 * to eliminate redundant workbook-open RPC round-trips across helper calls.
 * @param {string} sheetId
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
function openSpreadsheetCached_(sheetId) {
  const id = String(sheetId || '').trim();
  if (!id) throw new Error('CONFIG_MISSING_PROP:SPREADSHEET_ID');
  if (EXEC_SS_CACHE_.app !== SpreadsheetApp || EXEC_SS_CACHE_.openFn !== SpreadsheetApp.openById) {
    EXEC_SS_CACHE_.app = SpreadsheetApp;
    EXEC_SS_CACHE_.openFn = SpreadsheetApp.openById;
    EXEC_SS_CACHE_.byId = {};
  }
  if (!EXEC_SS_CACHE_.byId[id]) {
    EXEC_SS_CACHE_.byId[id] = SpreadsheetApp.openById(id);
  }
  return EXEC_SS_CACHE_.byId[id];
}

function getStudentSS_() { return openSpreadsheetCached_(ECOSYSTEM_CONFIG.STUDENT_SHEET_ID); }
function getBackendSS_() { return openSpreadsheetCached_(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID); }

/**
 * Returns the canonical 6 Risk Assessment hazard topics from ECOSYSTEM_CONFIG.
 * @returns {string[]}
 */
function getRiskTopics_() {
  return (ECOSYSTEM_CONFIG && Array.isArray(ECOSYSTEM_CONFIG.RISK_TOPICS))
    ? ECOSYSTEM_CONFIG.RISK_TOPICS
    : [];
}

/**
 * Splits a raw email-list string on commas, semicolons, or newlines into normalized lowercase unique emails.
 * @param {string} rawEmails
 * @returns {Array<string>}
 */
function parseEmailList_(rawEmails) {
  const seen = new Set();
  const out = [];
  String(rawEmails || '').split(/[,;\n]+/).forEach(part => {
    const e = String(part || '').toLowerCase().trim();
    if (e && !seen.has(e)) {
      seen.add(e);
      out.push(e);
    }
  });
  return out;
}

/**
 * Retrieves a required configuration property from PropertiesService.getScriptProperties().
 * Fails closed with CONFIG_MISSING_PROP:<key> if not configured.
 * @param {string} key
 * @returns {string}
 */
function getScriptProp_(key) {
  const val = PropertiesService.getScriptProperties().getProperty(key);
  if (!val || !String(val).trim()) {
    throw new Error(`CONFIG_MISSING_PROP:${key}`);
  }
  return String(val).trim();
}

/**
 * One-time Owner setup helper to populate ScriptProperties outside source control.
 * Run once from the Apps Script editor with your institutional resource IDs and PIN.
 * @param {Object} configObj
 */
function setupScriptProperties_(configObj) {
  const required = [
    'STUDENT_SHEET_ID',
    'BACKEND_SHEET_ID',
    'TEMPLATE_DOC_ID',
    'TEST_DOC_ID',
    'PROPOSAL_GENERATOR_SHEET_ID',
    'WEBAPP_DEV_URL',
    'SUPERADMIN_EMAIL',
    'ADMIN_GATEWAY_PIN'
  ];
  const propsToSet = {};
  required.forEach(k => {
    const v = configObj && configObj[k] ? String(configObj[k]).trim() : '';
    if (!v) throw new Error(`CONFIG_MISSING_PROP:${k}`);
    propsToSet[k] = v;
  });
  if (configObj.SUPPORT_CONTACT_EMAIL) {
    propsToSet.SUPPORT_CONTACT_EMAIL = String(configObj.SUPPORT_CONTACT_EMAIL).trim();
  }
  if (configObj.GCHAT_TALT_WEBHOOK_URL) {
    propsToSet.GCHAT_TALT_WEBHOOK_URL = String(configObj.GCHAT_TALT_WEBHOOK_URL).trim();
  }
  PropertiesService.getScriptProperties().setProperties(propsToSet, false);
}

/**
 * Resolves the TALT Google Chat Space Incoming Webhook URL strictly from ScriptProperties.
 * Never falls back to the Config sheet. Returns empty string if unconfigured.
 * @returns {string}
 */
function getTaltChatWebhookUrl_() {
  try {
    const propVal = PropertiesService.getScriptProperties().getProperty('GCHAT_TALT_WEBHOOK_URL');
    if (propVal && String(propVal).trim()) return String(propVal).trim();
  } catch (e) {}
  return '';
}

const ECOSYSTEM_CONFIG = {
  APP_NAME: 'Science Fair Lab Booking & Document Automation System',
  APP_VERSION: 'v3.7.2c',
  ORGANIZATION: 'MUIDS — Science Department',
  TIMEZONE: 'Asia/Bangkok',
  DEFAULT_SENDER_ALIAS: 'talt.muids@mahidol.ac.th',
  get DEFAULT_WEBAPP_EXEC_URL() {
    try {
      const propUrl = PropertiesService.getScriptProperties().getProperty('WEBAPP_EXEC_URL');
      if (propUrl && String(propUrl).trim()) return String(propUrl).trim();
    } catch (e) {}
    try {
      if (typeof ScriptApp !== 'undefined' && typeof ScriptApp.getService === 'function') {
        const svcUrl = ScriptApp.getService().getUrl();
        if (svcUrl && /\/exec(?:\?|$)/i.test(String(svcUrl))) return String(svcUrl).trim();
      }
    } catch (e) {}
    return '';
  },
  AUTOCLAVE_ITEM_NAME: 'Autoclave',
  AUTOCLAVE_PURPOSES: ['Prep', 'Clean up'],
  DOC_ITEM_APPROVALS: ['Pending', 'Approved', 'Declined', 'Bring own'],
  ITEM_AVAILABILITY_LABELS: Object.freeze({
    BRING_OWN: 'Student must bring their own',
    DECLINED: 'Declined — Student must bring their own',
    APPROVED: 'Lab can provide (Approved)',
    PENDING: 'Requested from lab (Pending TALT review)'
  }),

  // Google Workspace Connected Assets (loaded dynamically from ScriptProperties)
  get STUDENT_SHEET_ID() { return getScriptProp_('STUDENT_SHEET_ID'); },
  get BACKEND_SHEET_ID() { return getScriptProp_('BACKEND_SHEET_ID'); },
  get TEMPLATE_DOC_ID() { return getScriptProp_('TEMPLATE_DOC_ID'); },
  get TEST_DOC_ID() { return getScriptProp_('TEST_DOC_ID'); },
  get PROPOSAL_GENERATOR_SHEET_ID() { return getScriptProp_('PROPOSAL_GENERATOR_SHEET_ID'); },
  get WEBAPP_DEV_URL() { return getScriptProp_('WEBAPP_DEV_URL'); },
  get SUPERADMIN_EMAIL() { return getScriptProp_('SUPERADMIN_EMAIL'); },

  // Canonical Lab Rooms
  LAB_ROOMS: ['Chem Lab 2', 'Bio Lab 1', 'Bio Lab 2'],

  // Canonical Grade to Lunch Period Map
  GRADE_LUNCH_MAP: {
    'G10': 'P6',
    'G11': 'P4',
    'G12': 'P5'
  },

  PERIOD_LUNCH_LABELS: {
    'P4': 'P4 (G11 Lunch)',
    'P5': 'P5 (G12 Lunch)',
    'P6': 'P6 (G10 Lunch)'
  },

  LAB_CLASS_SUBJECTS: [
    'Gen.Bio', 'Gen.Chem', 'Gen.Physics', 'Food',
    'Anatomy11', 'Anatomy12', 'Health10', 'Health12',
    'AP Bio', 'Int.Sci', 'Sport.Sci', 'AP Chem', 'AP Physics',
    'SAS', 'Found.Chem', 'Found.Physics', 'Study Hall'
  ],

  RISK_TOPICS: [
    'Chemical Hazards',
    'Thermal (Heat & Cold) Hazards',
    'Sharps & Glassware Hazards',
    'Biological & Microbial Hazards',
    'Electrical Hazards',
    'Mechanical & Physical Hazards'
  ],

  // Canonical Status Sets
  QUEUE_STATUSES: ['PENDING', 'APPROVED', 'NEEDS CLARIFICATION', 'REJECTED', 'EXPIRED', 'UNAVAILABLE (Lab Class)'],
  QUEUE_SYNC_STATUSES: ['DOC:PENDING', 'DOC:OK', 'DOC:FAILED', ''],
  SCHED_STATUSES: ['OPEN', 'PARTIAL / PENDING', 'PARTIAL / SETUP', 'BOOKED', 'UNAVAILABLE (Lab Class)'],

  // Lab Oops OS Canonical RBAC Roles (TALT is strictly an organizational team name, not a role string)
  // HoD resolves to Teacher clearance while appearing in the Teacher/HoD dropdown & CC notifications
  VALID_ROLES: ['TA', 'LABTECH', 'TEACHER', 'ADMIN', 'HOD'],
  STAFF_ROLES: ['TA', 'LABTECH', 'ADMIN'],
  TALT_RADIO_ORDER: ['Fern', 'Kris', 'Mek', 'Win', 'Mai'],

  CACHE_KEY_CONFIG: 'CONFIG_MAP_V343',
  CACHE_KEY_TUTORIAL: 'TUTORIAL_STATUS_MAP_V343',
  CACHE_KEY_TUTORIAL_USER_PREFIX: 'TUT_USER_V343_',
  CACHE_KEY_TUTORIAL_CHUNK_PREFIX: 'TUT_CHUNK_V343_',
  CACHE_CHUNK_MAX_BYTES: 85000,
  CACHE_TTL_SECONDS: 21600, // 6 Hours
  ALLOWED_HAZCARD_HOSTS: [
    'science.cleapss.org.uk',
    'www.cleapss.org.uk',
    'cleapss.org.uk',
    'drive.google.com',
    'docs.google.com',
    'pubchem.ncbi.nlm.nih.gov'
  ],
  INPUT_LIMITS: {
    MAX_SHEET_CELL_CHARS: 45000,
    MAX_PROCEDURE_CHARS: 12000,
    MAX_NOTES_CHARS: 4000,
    MAX_FEEDBACK_CHARS: 4000,
    MAX_CLARIFICATION_ITEMS: 25,
    MAX_CLARIFICATION_ANSWER_CHARS: 2000,
    MAX_WASTE_ROWS: 25,
    MAX_WASTE_FIELD_CHARS: 600,
    MAX_EQUIPMENT_ITEMS: 40,
    MAX_CHEMICAL_ITEMS: 40,
    MAX_ITEM_NAME_CHARS: 200,
    MAX_ITEM_REMARK_CHARS: 500,
    MAX_RISK_FIELD_CHARS: 1500
  },
  VOLUMETRIC_FLASK_SIZES: [10, 100, 250, 500, 1000],
  LAB_INVENTORY_NEW_COLS: [
    'Formula', 'Molar Mass', 'Max Conc. Value', 'Max Conc. Unit',
    'Stock Conc. Value', 'Stock Conc. Unit', 'Min Grade'
  ],
  CHEMICAL_PREP_LOG_HEADERS: [
    'Prep Batch ID', 'Prepared Timestamp', 'Prepared By', 'Chemical Name', 'Formula',
    'Cabinet Type', 'Target Max Conc', 'Total Actual Usage (mL)', 'Flask Split',
    'Total Prepared Vol (mL)', 'Solute / Stock Used', 'Remaining Vol (mL)',
    'Prep Recipe Note', 'Included Requests JSON',
    'Status', 'CompletedBy', 'CompletedAt', 'UpdatedAt'
  ],
  TUTORIAL_STATUS_HEADERS: [
    'ActorEmail', 'Role', 'StudentCompleted', 'TeacherCompleted',
    'StaffCompleted', 'LastAction', 'UpdatedAt', 'AppVersion'
  ],
  MESSAGE_TEMPLATES_HEADERS: [
    'TemplateKey', 'Channel', 'TitleOrSubject', 'Body',
    'AllowedPlaceholders', 'UpdatedBy', 'UpdatedAt'
  ],
  CACHE_KEY_MSG_TEMPLATES: 'SCIFAIR_MSG_TEMPLATES_V1',
  STAFF_ACTIVITY_AUDIT_HEADERS: [
    'Timestamp', 'ActorEmail', 'Action', 'TargetId', 'BeforeJson', 'AfterJson'
  ],
  BOOKING_TEMPLATES_HEADERS: [
    'TemplateId', 'ProjectKey', 'TemplateName', 'OwnerEmail',
    'EquipmentJson', 'ChemicalsJson', 'Procedure', 'WasteJson', 'UpdatedAt'
  ],
  INVENTORY_CONDITION_COLS: [
    'ConditionStatus', 'UnavailableQty', 'LastInspectedDate', 'MaintenanceNotes',
    'MaintenanceStartDate', 'MaintenanceEndDate'
  ],
  INVENTORY_HAZARD_SUGGEST_COLS: [
    'Default_Hazards', 'Default_Control_Measures', 'Default_Disposal'
  ]
};

/**
 * Canonical code-defined default message templates (v3.5.0).
 * Backend!MessageTemplates overrides any non-blank TitleOrSubject / Body safely.
 */
const DEFAULT_MESSAGE_TEMPLATES_ = {
  WEBAPP_NO_PROJECT_NOTICE: {
    templateKey: 'WEBAPP_NO_PROJECT_NOTICE',
    channel: 'WebApp',
    titleOrSubject: 'Project Not Registered Notice',
    body: 'Your email is not registered under any Science Fair project in the Projects directory. Please contact {{supportEmail}} if this is an error.',
    allowedPlaceholders: ['supportEmail']
  },
  WEBAPP_STUDENT_HEADER_SUBTEXT: {
    templateKey: 'WEBAPP_STUDENT_HEADER_SUBTEXT',
    channel: 'WebApp',
    titleOrSubject: 'Student Header Subtext',
    body: 'Click any open slot to reserve a lab session',
    allowedPlaceholders: ['minDays']
  },
  EMAIL_BOOKING_DECISION: {
    templateKey: 'EMAIL_BOOKING_DECISION',
    channel: 'Email',
    titleOrSubject: '[SciFairBooking] {{status}}: {{projectName}} ({{tabTitle}})',
    body: 'Your lab booking status is now: {{status}}',
    allowedPlaceholders: ['status', 'projectName', 'tabTitle', 'sessionText', 'labRoom', 'supervisor', 'feedback']
  },
  EMAIL_BOOKING_CANCELLED_BY_STUDENT: {
    templateKey: 'EMAIL_BOOKING_CANCELLED_BY_STUDENT',
    channel: 'Email',
    titleOrSubject: '[SciFairBooking] Booking Cancelled by Student: {{projectName}} ({{tabTitle}})',
    body: 'This booking has been cancelled by student ({{actorDisplay}}) and the lab slot/inventory have been released.',
    allowedPlaceholders: ['projectName', 'tabTitle', 'actorDisplay', 'sessionText']
  },
  EMAIL_CLARIFICATION_SUBMITTED: {
    templateKey: 'EMAIL_CLARIFICATION_SUBMITTED',
    channel: 'Email',
    titleOrSubject: '[SciFairBooking] Clarification Submitted: {{projectName}} ({{tabTitle}})',
    body: 'Student ({{actorDisplay}}) has submitted clarification answers for {{projectName}}.',
    allowedPlaceholders: ['projectName', 'tabTitle', 'actorDisplay']
  },
  CHAT_NEW_SUBMISSION: {
    templateKey: 'CHAT_NEW_SUBMISSION',
    channel: 'Chat',
    titleOrSubject: 'New Lab Booking Submitted',
    body: '{{projectName}} ({{bookingId}}) requested {{date}} {{period}}.',
    allowedPlaceholders: ['projectName', 'bookingId', 'date', 'period']
  },
  CHAT_TALT_APPROVED_ASSIGNMENT: {
    templateKey: 'CHAT_TALT_APPROVED_ASSIGNMENT',
    channel: 'Chat',
    titleOrSubject: 'TALT Approved Assignment Line',
    body: 'Prep: {{prepMention}} | Supervise: {{superviseMention}}',
    allowedPlaceholders: ['prepMention', 'superviseMention', 'prepName', 'supervisorName', 'bookingId']
  },
  CHAT_NIGHTLY_AUDIT_ALERT: {
    templateKey: 'CHAT_NIGHTLY_AUDIT_ALERT',
    channel: 'Chat',
    titleOrSubject: 'Nightly Sheet Audit Alert: {{overallStatus}}',
    body: 'Automated nightly sheet audit detected {{overallStatus}} status at {{timestamp}}: {{issueSummary}}',
    allowedPlaceholders: ['overallStatus', 'issueSummary', 'timestamp']
  },
  EMAIL_CALENDAR_IMPACT_NOTICE: {
    templateKey: 'EMAIL_CALENDAR_IMPACT_NOTICE',
    channel: 'Email',
    titleOrSubject: '[SciFairBooking] Schedule Update Impact: {{projectName}} ({{date}} {{period}})',
    body: 'An academic calendar update affects your booking {{bookingId}} ({{date}} {{period}}): {{impactReason}}. Please review your session in the Lab Booking Portal.',
    allowedPlaceholders: ['bookingId', 'projectName', 'date', 'period', 'impactReason', 'labRoom', 'supervisor']
  }
};

/**
 * Resolves the active portal URL from Config!WEBAPP_EXEC_URL with automatic fallback to WEBAPP_DEV_URL.
 * @param {Object} [cfg]
 * @returns {string}
 */
function getPortalWebAppUrl_(cfg) {
  const conf = cfg || getConfigMap_();
  const execUrl = String(conf.WEBAPP_EXEC_URL || '').trim();
  if (execUrl) return execUrl;
  try {
    const propExecUrl = PropertiesService.getScriptProperties().getProperty('WEBAPP_EXEC_URL');
    if (propExecUrl && String(propExecUrl).trim()) return String(propExecUrl).trim();
  } catch (e) {}
  try {
    return ECOSYSTEM_CONFIG.WEBAPP_DEV_URL;
  } catch (e) {
    try {
      return ScriptApp.getService().getUrl() || '';
    } catch (inner) {
      return '';
    }
  }
}

/**
 * Retrieves the configuration dictionary, utilizing 2-tier caching:
 * 1. CacheService RAM -> 2. Config Sheet in Backend SS -> 3. Hardcoded / ScriptProperty Fallbacks
 * @param {boolean} forceRefresh
 * @returns {Object}
 */
function getConfigMap_(forceRefresh = false) {
  const cache = CacheService.getScriptCache();
  if (!forceRefresh) {
    const cached = cache.get(ECOSYSTEM_CONFIG.CACHE_KEY_CONFIG);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed && (!parsed.APP_VERSION || String(parsed.APP_VERSION).trim() === ECOSYSTEM_CONFIG.APP_VERSION)) {
          return parsed;
        }
      } catch (e) {}
    }
  }

  const backendSS = getBackendSS_();
  const configSheet = createConfigSheetIfMissing_(backendSS);
  const data = configSheet.getDataRange().getValues();

  const optionalSupport = PropertiesService.getScriptProperties().getProperty('SUPPORT_CONTACT_EMAIL') || '';

  const configMap = {
    APP_VERSION: ECOSYSTEM_CONFIG.APP_VERSION,
    MIN_ADVANCE_BOOKING_DAYS: 0,
    ENABLE_ADVANCE_LEAD_TIME_LOCK: true,
    ALLOWED_DOMAINS: ['mahidol.ac.th', 'student.mahidol.edu', 'student.mahidol.ac.th'],
    WHITELIST_EMAILS: [],
    MAX_PROJECTS_PER_ROOM: 3,
    DAILY_DIGEST_ENABLED: true,
    SENDER_ALIAS_EMAIL: ECOSYSTEM_CONFIG.DEFAULT_SENDER_ALIAS,
    WEBAPP_EXEC_URL: '',
    SUPERADMIN_EMAIL: ECOSYSTEM_CONFIG.SUPERADMIN_EMAIL,
    SUPPORT_CONTACT_EMAIL: optionalSupport,
    LAB_ROOMS: ECOSYSTEM_CONFIG.LAB_ROOMS.slice(),
    LAB_CLASS_SUBJECTS: ECOSYSTEM_CONFIG.LAB_CLASS_SUBJECTS.slice(),
    TALT_RADIO_ORDER: ECOSYSTEM_CONFIG.TALT_RADIO_ORDER.slice(),
    VIEW_APP_SAMPLE_EVERY: 10
  };

  for (let i = 1; i < data.length; i++) {
    const key = String(data[i][0] || '').trim();
    const val = String(data[i][1] || '').trim();
    const type = String(data[i][2] || 'STRING').toUpperCase().trim();
    if (!key || key === 'GCHAT_TALT_WEBHOOK_URL' || key === 'SUPERADMIN_EMAIL') continue;

    if (type === 'NUMBER') {
      configMap[key] = Number(val) || 0;
    } else if (type === 'BOOLEAN') {
      configMap[key] = val.toLowerCase() === 'true';
    } else if (type === 'COMMA_LIST') {
      if (key === 'LAB_ROOMS' || key === 'LAB_CLASS_SUBJECTS' || key === 'TALT_RADIO_ORDER') {
        const parsedList = val.split(',').map(s => s.trim()).filter(Boolean);
        if (parsedList.length > 0) configMap[key] = parsedList;
      } else {
        configMap[key] = val.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
      }
    } else if (type === 'JSON') {
      try { configMap[key] = JSON.parse(val); } catch (e) { configMap[key] = val; }
    } else {
      configMap[key] = val;
    }
  }

  try {
    cache.put(ECOSYSTEM_CONFIG.CACHE_KEY_CONFIG, JSON.stringify(configMap), ECOSYSTEM_CONFIG.CACHE_TTL_SECONDS);
  } catch (cachePutErr) {
    Logger.log('[Config] Cache write warning (degrading gracefully): ' + (cachePutErr && cachePutErr.message ? cachePutErr.message : cachePutErr));
  }
  return configMap;
}

/**
 * Returns the active list of science lab rooms from Backend!Config (falling back to ECOSYSTEM_CONFIG.LAB_ROOMS).
 * @param {Object} [cfg]
 * @returns {Array<string>}
 */
function getActiveLabRooms_(cfg) {
  const conf = cfg || (typeof getConfigMap_ === 'function' ? getConfigMap_() : null);
  if (conf && Array.isArray(conf.LAB_ROOMS) && conf.LAB_ROOMS.length > 0) {
    return conf.LAB_ROOMS.slice();
  }
  return ECOSYSTEM_CONFIG.LAB_ROOMS.slice();
}

/**
 * Returns the active list of Lab Class subjects from Backend!Config (falling back to ECOSYSTEM_CONFIG.LAB_CLASS_SUBJECTS).
 * @param {Object} [cfg]
 * @returns {Array<string>}
 */
function getActiveLabClassSubjects_(cfg) {
  const conf = cfg || (typeof getConfigMap_ === 'function' ? getConfigMap_() : null);
  if (conf && Array.isArray(conf.LAB_CLASS_SUBJECTS) && conf.LAB_CLASS_SUBJECTS.length > 0) {
    return conf.LAB_CLASS_SUBJECTS.slice();
  }
  return ECOSYSTEM_CONFIG.LAB_CLASS_SUBJECTS.slice();
}

/**
 * Creates the standard Config tab if missing, or synchronizes APP_VERSION & missing default keys on existing Config sheets.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function createConfigSheetIfMissing_(backendSS) {
  let sheet = backendSS.getSheetByName('Config');
  const nowStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  const optionalSupport = PropertiesService.getScriptProperties().getProperty('SUPPORT_CONTACT_EMAIL') || '';

  const defaultRows = [
    ['APP_VERSION', ECOSYSTEM_CONFIG.APP_VERSION, 'STRING', 'Active application version tag', nowStr],
    ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Minimum advance school days required for student bookings (e.g. 0 during testing, 2 in live production)', nowStr],
    ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'true', 'BOOLEAN', 'Whether to enforce lead time lock for students', nowStr],
    ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Permitted Mahidol Google email domains', nowStr],
    ['WHITELIST_EMAILS', '', 'COMMA_LIST', 'Optional external Google accounts granted testing access', nowStr],
    ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Soft capacity limit of approved student projects per room per period', nowStr],
    ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Whether to send 6:45 AM daily digest email to lab staff on school days', nowStr],
    ['SENDER_ALIAS_EMAIL', ECOSYSTEM_CONFIG.DEFAULT_SENDER_ALIAS, 'STRING', 'Gmail Send-As alias used for outgoing notifications', nowStr],
    ['WEBAPP_EXEC_URL', ECOSYSTEM_CONFIG.DEFAULT_WEBAPP_EXEC_URL, 'STRING', 'Production Web App /exec URL used in automated emails (falls back to /dev if blank)', nowStr],
    ['SUPPORT_CONTACT_EMAIL', optionalSupport, 'STRING', 'Support contact email shown on Access Denied / unregistered notices', nowStr],
    ['LAB_ROOMS', ECOSYSTEM_CONFIG.LAB_ROOMS.join(','), 'COMMA_LIST', 'Active science lab rooms available for booking and scheduling', nowStr],
    ['LAB_CLASS_SUBJECTS', ECOSYSTEM_CONFIG.LAB_CLASS_SUBJECTS.join(','), 'COMMA_LIST', 'Valid Lab Class subjects for Room Blocker and bulk assignment', nowStr],
    ['TALT_RADIO_ORDER', ECOSYSTEM_CONFIG.TALT_RADIO_ORDER.join(','), 'COMMA_LIST', 'Preferred display order for TALT supervisor radio buttons', nowStr],
    ['VIEW_APP_SAMPLE_EVERY', '10', 'NUMBER', 'Number of VIEW_APP loads aggregated before flushing a summary row to Backend!Stats', nowStr]
  ];

  if (!sheet) {
    const createFn = function() {
      let s = backendSS.getSheetByName('Config');
      if (s) return s;
      s = backendSS.insertSheet('Config', 0);
      const headers = ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'];
      s.getRange(1, 1, 1, headers.length).setValues([headers])
        .setFontWeight('bold')
        .setBackground('#1e293b')
        .setFontColor('#ffffff');
      s.setFrozenRows(1);
      s.getRange(2, 1, defaultRows.length, 5).setValues(defaultRows);
      s.autoResizeColumns(1, 5);
      SpreadsheetApp.flush();
      return s;
    };
    return typeof withScriptLock_ === 'function' ? withScriptLock_(15000, createFn) : createFn();
  }

  const existing = sheet.getDataRange().getValues();
  const seenKeys = new Set();
  let appVerRowIdx = -1;

  for (let i = 1; i < existing.length; i++) {
    const k = String(existing[i][0] || '').trim();
    if (!k) continue;
    seenKeys.add(k);
    if (k === 'APP_VERSION' && String(existing[i][1] || '').trim() !== ECOSYSTEM_CONFIG.APP_VERSION) {
      appVerRowIdx = i + 1;
    }
  }

  const missingRows = defaultRows.filter(defRow => !seenKeys.has(defRow[0]));
  if (appVerRowIdx > 0 || missingRows.length > 0) {
    const patchFn = function() {
      if (appVerRowIdx > 0) {
        sheet.getRange(appVerRowIdx, 2).setValue(ECOSYSTEM_CONFIG.APP_VERSION);
        sheet.getRange(appVerRowIdx, 5).setValue(nowStr);
      }
      missingRows.forEach(defRow => {
        sheet.appendRow(defRow);
      });
      SpreadsheetApp.flush();
    };
    if (typeof withScriptLock_ === 'function') {
      withScriptLock_(15000, patchFn);
    } else {
      patchFn();
    }
  }

  return sheet;
}

/**
 * Lazily creates the canonical Stats telemetry tab if missing (Config, Logs, Stats parity).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function createStatsSheetIfMissing_(backendSS) {
  let sheet = backendSS.getSheetByName('Stats');
  if (!sheet) {
    sheet = backendSS.insertSheet('Stats');
    const headers = ['Timestamp', 'ActorEmail', 'Role', 'EventType', 'TargetView', 'Details'];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
  }
  return sheet;
}

/**
 * Records a user telemetry event in Backend!Stats with formula injection sanitization.
 * VIEW_APP events are aggregated/sampled in ScriptCache to avoid appending a sheet row on every page load.
 * @param {string} eventType
 * @param {string} targetView
 * @param {string} details
 * @param {string} roleLabel
 * @param {string} actorEmail
 */
function recordUsageStat_(eventType, targetView, details, roleLabel, actorEmail) {
  try {
    const cleanType = String(eventType || '').trim();
    if (cleanType === 'VIEW_APP') {
      const sampleEvery = Math.max(1, Number((getConfigMap_() || {}).VIEW_APP_SAMPLE_EVERY) || 10);
      if (sampleEvery > 1) {
        const cache = CacheService.getScriptCache();
        const dayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
        const roleKey = String(roleLabel || 'Student').trim() || 'Student';
        const aggKey = `VIEW_APP_AGG_${dayStr}_${roleKey}`;
        let count = 0;
        if (cache && typeof cache.get === 'function') {
          count = Number(cache.get(aggKey) || 0) + 1;
          if (count < sampleEvery) {
            cache.put(aggKey, String(count), ECOSYSTEM_CONFIG.CACHE_TTL_SECONDS);
            return;
          }
          cache.put(aggKey, '0', ECOSYSTEM_CONFIG.CACHE_TTL_SECONDS);
        }
        const backendSS = getBackendSS_();
        const statsSheet = createStatsSheetIfMissing_(backendSS);
        statsSheet.appendRow([
          new Date(),
          sanitizeFormulaCell_(String(actorEmail || '')),
          sanitizeFormulaCell_(roleKey),
          'VIEW_APP_AGG',
          sanitizeFormulaCell_(String(targetView || '')),
          sanitizeFormulaCell_(`Aggregated ${count || sampleEvery} page loads (${String(details || '')})`)
        ]);
        return;
      }
    }
    const backendSS = getBackendSS_();
    const statsSheet = createStatsSheetIfMissing_(backendSS);
    statsSheet.appendRow([
      new Date(),
      sanitizeFormulaCell_(String(actorEmail || '')),
      sanitizeFormulaCell_(String(roleLabel || '')),
      sanitizeFormulaCell_(cleanType),
      sanitizeFormulaCell_(String(targetView || '')),
      sanitizeFormulaCell_(String(details || ''))
    ]);
  } catch (err) {
    Logger.log('[Stats] Failed to record telemetry: ' + err.message);
  }
}

/**
 * Ensures Backend!TutorialStatus exists with canonical headers (1 row per user email).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function ensureTutorialStatusSheet_(backendSS) {
  let sheet = backendSS.getSheetByName('TutorialStatus');
  const headers = ECOSYSTEM_CONFIG.TUTORIAL_STATUS_HEADERS;
  if (!sheet) {
    sheet = backendSS.insertSheet('TutorialStatus');
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
    return sheet;
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
  }
  return sheet;
}

/**
 * Lazily creates Backend!ChemicalPrepLog with 18 canonical columns if missing,
 * and non-destructively right-appends any missing lifecycle columns on existing sheets.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function ensureChemicalPrepLogSheet_(backendSS) {
  let sheet = backendSS.getSheetByName('ChemicalPrepLog');
  const headers = ECOSYSTEM_CONFIG.CHEMICAL_PREP_LOG_HEADERS;
  if (!sheet) {
    sheet = backendSS.insertSheet('ChemicalPrepLog');
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
    return sheet;
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
    return sheet;
  }
  const existingCols = Math.max(sheet.getLastColumn(), 1);
  if (existingCols < headers.length) {
    const missing = headers.slice(existingCols);
    sheet.getRange(1, existingCols + 1, 1, missing.length).setValues([missing])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    SpreadsheetApp.flush();
  }
  return sheet;
}

/**
 * Lazily creates Backend!MessageTemplates with 7 canonical columns if missing.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function ensureMessageTemplatesSheet_(backendSS) {
  let sheet = backendSS.getSheetByName('MessageTemplates');
  const headers = ECOSYSTEM_CONFIG.MESSAGE_TEMPLATES_HEADERS;
  if (!sheet) {
    sheet = backendSS.insertSheet('MessageTemplates');
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
    return sheet;
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
  }
  return sheet;
}

/**
 * Extracts unique {{placeholder}} token names from a template string.
 * @param {string} text
 * @returns {string[]}
 */
function extractTemplatePlaceholders_(text) {
  const src = String(text || '');
  const found = new Set();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    found.add(m[1]);
  }
  return Array.from(found);
}

/**
 * Invalidates the ScriptCache entry for Backend!MessageTemplates.
 */
function invalidateMessageTemplatesCache_() {
  try {
    CacheService.getScriptCache().remove(ECOSYSTEM_CONFIG.CACHE_KEY_MSG_TEMPLATES);
  } catch (e) {}
}

/**
 * Reads cached MessageTemplates overrides from ScriptCache (< 90 KB), falling back to Backend!MessageTemplates.
 * @param {boolean} [forceRefresh]
 * @returns {Object<string, Object>}
 */
function getMessageTemplateOverrides_(forceRefresh) {
  const cache = CacheService.getScriptCache();
  const cacheKey = ECOSYSTEM_CONFIG.CACHE_KEY_MSG_TEMPLATES;
  if (!forceRefresh) {
    try {
      const cached = cache.get(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) {}
  }

  const map = {};
  try {
    const backendSS = getBackendSS_();
    const sheet = backendSS ? backendSS.getSheetByName('MessageTemplates') : null;
    if (sheet && sheet.getLastRow() >= 2) {
      const rows = sheet.getDataRange().getValues().slice(1);
      rows.forEach(r => {
        const key = String(r[0] || '').trim();
        if (!key) return;
        map[key] = {
          templateKey: key,
          channel: String(r[1] || '').trim(),
          titleOrSubject: String(r[2] || '').trim(),
          body: String(r[3] || '').trim(),
          allowedPlaceholders: String(r[4] || '').trim(),
          updatedBy: String(r[5] || '').trim(),
          updatedAt: r[6] instanceof Date
            ? Utilities.formatDate(r[6], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm')
            : String(r[6] || '').trim()
        };
      });
    }
    const payloadStr = JSON.stringify(map);
    if (utf8ByteLength_(payloadStr) < 90000) {
      cache.put(cacheKey, payloadStr, 3600);
    }
  } catch (e) {
    Logger.log(`[MSG_TEMPLATES] Fallback to code defaults: ${e.message}`);
  }
  return map;
}

/**
 * Resolves a message template by key, merging cached Backend!MessageTemplates overrides
 * with DEFAULT_MESSAGE_TEMPLATES_ fallback, and substituting {{placeholder}} tokens safely.
 * @param {string} templateKey
 * @param {Object} [vars]
 * @param {{ escapeHtml?: boolean }} [opts]
 * @returns {{ templateKey: string, channel: string, titleOrSubject: string, body: string, isCustomized: boolean }}
 */
function resolveMessageTemplate_(templateKey, vars, opts) {
  const def = DEFAULT_MESSAGE_TEMPLATES_[templateKey];
  if (!def) {
    return {
      templateKey: String(templateKey || ''),
      channel: 'WebApp',
      titleOrSubject: '',
      body: '',
      isCustomized: false
    };
  }
  const overrides = getMessageTemplateOverrides_(false);
  const ov = overrides && overrides[templateKey] ? overrides[templateKey] : null;
  const rawTitle = (ov && ov.titleOrSubject) ? ov.titleOrSubject : def.titleOrSubject;
  const rawBody = (ov && ov.body) ? ov.body : def.body;
  const isCustomized = Boolean(ov && (ov.titleOrSubject || ov.body));
  const shouldEscape = Boolean(opts && opts.escapeHtml);
  const values = vars && typeof vars === 'object' ? vars : {};

  const escapeHtmlStr = v => String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const renderStr = (tpl, convertNewlines) => {
    const base = shouldEscape ? escapeHtmlStr(tpl) : String(tpl || '');
    const substituted = base.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, token) => {
      if (Object.prototype.hasOwnProperty.call(values, token)) {
        return shouldEscape
          ? escapeHtmlStr(values[token])
          : String(values[token] === undefined || values[token] === null ? '' : values[token]);
      }
      return '';
    });
    if (shouldEscape && convertNewlines) {
      return substituted.replace(/\r\n|\r|\n/g, '<br>');
    }
    return substituted;
  };

  return {
    templateKey: def.templateKey,
    channel: def.channel,
    titleOrSubject: renderStr(rawTitle, false),
    body: renderStr(rawBody, true),
    isCustomized: isCustomized
  };
}

/**
 * Computes approximate UTF-8 byte length safely in GAS V8 and Node sandboxes.
 * @param {string} str
 * @returns {number}
 */
function utf8ByteLength_(str) {
  const s = String(str || '');
  if (typeof Utilities !== 'undefined' && typeof Utilities.newBlob === 'function') {
    try { return Utilities.newBlob(s).getBytes().length; } catch (e) {}
  }
  let bytes = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    bytes += code < 0x80 ? 1 : (code < 0x800 ? 2 : 3);
  }
  return bytes;
}

/**
 * Builds per-user CacheService key for a single normalized email (well under 250-char key limit).
 * @param {string} cleanEmail
 * @returns {string}
 */
function getTutorialCacheEpoch_() {
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties) {
      return String(PropertiesService.getScriptProperties().getProperty('TUT_CACHE_EPOCH') || '0');
    }
  } catch (e) {}
  return '0';
}

function getTutorialUserCacheKey_(cleanEmail) {
  return ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL_USER_PREFIX + getTutorialCacheEpoch_() + '_' + String(cleanEmail || '').toLowerCase().trim();
}

/**
 * Writes the tutorial status map into chunked CacheService entries (< 90 KB per key).
 * @param {Object} map
 */
function writeTutorialStatusChunksToCache_(map) {
  const cache = CacheService.getScriptCache();
  if (!cache || typeof cache.put !== 'function') return;
  const maxBytes = ECOSYSTEM_CONFIG.CACHE_CHUNK_MAX_BYTES || 85000;
  const entries = Object.entries(map || {});
  const chunks = [];
  let current = {};
  let currentBytes = 2;

  entries.forEach(([email, flags]) => {
    const pairStr = JSON.stringify(email) + ':' + JSON.stringify(flags) + ',';
    const pairBytes = utf8ByteLength_(pairStr);
    if (Object.keys(current).length > 0 && currentBytes + pairBytes > maxBytes) {
      chunks.push(current);
      current = {};
      currentBytes = 2;
    }
    current[email] = flags;
    currentBytes += pairBytes;
  });
  if (Object.keys(current).length > 0 || chunks.length === 0) {
    chunks.push(current);
  }

  const ttl = ECOSYSTEM_CONFIG.CACHE_TTL_SECONDS;
  for (let i = 0; i < chunks.length; i++) {
    cache.put(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL_CHUNK_PREFIX + i, JSON.stringify(chunks[i]), ttl);
  }
  cache.put(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL, JSON.stringify({ chunkCount: chunks.length, version: ECOSYSTEM_CONFIG.APP_VERSION }), ttl);
}

/**
 * Loads per-user tutorial completion flags from chunked CacheService (< 90 KB per key) or Backend!TutorialStatus.
 * @param {boolean} [forceRefresh]
 * @returns {Object<string, { studentDone: boolean, teacherDone: boolean, staffDone: boolean }>}
 */
function getTutorialStatusMap_(forceRefresh = false) {
  const cache = CacheService.getScriptCache();
  if (!forceRefresh && cache && typeof cache.get === 'function') {
    const metaRaw = cache.get(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL);
    if (metaRaw) {
      try {
        const meta = JSON.parse(metaRaw);
        if (meta && Number.isInteger(meta.chunkCount) && meta.chunkCount > 0) {
          const merged = {};
          let complete = true;
          for (let i = 0; i < meta.chunkCount; i++) {
            const chunkRaw = cache.get(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL_CHUNK_PREFIX + i);
            if (!chunkRaw) { complete = false; break; }
            Object.assign(merged, JSON.parse(chunkRaw));
          }
          if (complete) return merged;
        } else if (meta && typeof meta === 'object' && !Object.prototype.hasOwnProperty.call(meta, 'chunkCount')) {
          return meta;
        }
      } catch (e) {}
    }
  }

  const map = {};
  try {
    const backendSS = getBackendSS_();
    const sheet = ensureTutorialStatusSheet_(backendSS);
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const email = String(rows[i][0] || '').replace(/^'/, '').toLowerCase().trim();
      if (!email) continue;
      const rowVer = String(rows[i][7] || '').trim();
      const verMatches = rowVer === ECOSYSTEM_CONFIG.APP_VERSION;
      map[email] = {
        studentDone: verMatches && (rows[i][2] === true || String(rows[i][2]).toUpperCase() === 'TRUE'),
        teacherDone: verMatches && (rows[i][3] === true || String(rows[i][3]).toUpperCase() === 'TRUE'),
        staffDone: verMatches && (rows[i][4] === true || String(rows[i][4]).toUpperCase() === 'TRUE')
      };
    }
    writeTutorialStatusChunksToCache_(map);
  } catch (err) {
    Logger.log('[TutorialStatus] Read warning: ' + err.message);
  }
  return map;
}

/**
 * Returns tutorial completion flags for a specific normalized user email.
 * Checks per-user CacheService key first (< 1 KB) before falling back to chunked map / sheet.
 * @param {string} userEmail
 * @returns {{ studentDone: boolean, teacherDone: boolean, staffDone: boolean }}
 */
function getUserTutorialStatus_(userEmail) {
  const clean = String(userEmail || '').toLowerCase().trim();
  const cache = CacheService.getScriptCache();
  if (clean && cache && typeof cache.get === 'function') {
    const userRaw = cache.get(getTutorialUserCacheKey_(clean));
    if (userRaw) {
      try {
        const parsed = JSON.parse(userRaw);
        return {
          studentDone: Boolean(parsed && parsed.studentDone),
          teacherDone: Boolean(parsed && parsed.teacherDone),
          staffDone: Boolean(parsed && parsed.staffDone)
        };
      } catch (e) {}
    }
  }
  const map = getTutorialStatusMap_(false);
  const entry = (clean && map[clean]) ? map[clean] : null;
  const result = {
    studentDone: Boolean(entry && entry.studentDone),
    teacherDone: Boolean(entry && entry.teacherDone),
    staffDone: Boolean(entry && entry.staffDone)
  };
  if (clean && cache && typeof cache.put === 'function') {
    try { cache.put(getTutorialUserCacheKey_(clean), JSON.stringify(result), ECOSYSTEM_CONFIG.CACHE_TTL_SECONDS); } catch (e) {}
  }
  return result;
}

/**
 * Upserts a user's tutorial completion / skip / reset row inside Backend!TutorialStatus
 * and refreshes the RAM cache. Caller should hold ScriptLock on mutations.
 * @param {string} userEmail
 * @param {string} roleLabel
 * @param {string} track - 'student' | 'teacher' | 'staff' | 'all'
 * @param {string} action - 'COMPLETED' | 'SKIPPED' | 'RESET'
 * @returns {{ studentDone: boolean, teacherDone: boolean, staffDone: boolean }}
 */
function setUserTutorialStatus_(userEmail, roleLabel, track, action) {
  const cleanEmail = String(userEmail || '').toLowerCase().trim();
  if (!cleanEmail) throw new Error('AUTH_DENIED: Missing active user identity');

  const backendSS = getBackendSS_();
  const sheet = ensureTutorialStatusSheet_(backendSS);
  const rows = sheet.getDataRange().getValues();
  const nowStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');

  let targetRowIdx = -1;
  let studentDone = false;
  let teacherDone = false;
  let staffDone = false;

  for (let i = 1; i < rows.length; i++) {
    const rowEmail = String(rows[i][0] || '').replace(/^'/, '').toLowerCase().trim();
    if (rowEmail === cleanEmail) {
      targetRowIdx = i + 1;
      const verMatches = String(rows[i][7] || '').trim() === ECOSYSTEM_CONFIG.APP_VERSION;
      if (verMatches) {
        studentDone = rows[i][2] === true || String(rows[i][2]).toUpperCase() === 'TRUE';
        teacherDone = rows[i][3] === true || String(rows[i][3]).toUpperCase() === 'TRUE';
        staffDone = rows[i][4] === true || String(rows[i][4]).toUpperCase() === 'TRUE';
      }
      break;
    }
  }

  const nextVal = action !== 'RESET';
  if (track === 'all' && action === 'RESET') {
    studentDone = false;
    teacherDone = false;
    staffDone = false;
  } else if (track === 'student') {
    studentDone = nextVal;
  } else if (track === 'teacher') {
    teacherDone = nextVal;
  } else if (track === 'staff') {
    staffDone = nextVal;
  }

  const rowValues = [
    sanitizeFormulaCell_(cleanEmail),
    sanitizeFormulaCell_(String(roleLabel || 'Student')),
    studentDone,
    teacherDone,
    staffDone,
    sanitizeFormulaCell_(String(action || 'COMPLETED')),
    nowStr,
    sanitizeFormulaCell_(ECOSYSTEM_CONFIG.APP_VERSION)
  ];

  if (targetRowIdx >= 2) {
    sheet.getRange(targetRowIdx, 1, 1, rowValues.length).setValues([rowValues]);
  } else {
    sheet.appendRow(rowValues);
  }
  SpreadsheetApp.flush();

  const nextStatus = { studentDone, teacherDone, staffDone };
  try {
    const cache = CacheService.getScriptCache();
    if (cache && typeof cache.remove === 'function') {
      cache.remove(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL);
    }
    if (cache && typeof cache.put === 'function') {
      cache.put(getTutorialUserCacheKey_(cleanEmail), JSON.stringify(nextStatus), ECOSYSTEM_CONFIG.CACHE_TTL_SECONDS);
    }
  } catch (cacheErr) {
    Logger.log('[TutorialCache] Best-effort cache write skipped: ' + cacheErr.message);
  }
  getTutorialStatusMap_(true);
  return nextStatus;
}

/**
 * Spreadsheet OnOpen Menu Hook: Installs Admin controls directly on Google Sheets UI
 */
function onOpen(e) {
  try {
    const ui = SpreadsheetApp.getUi();
    ui.createMenu('⚙️ Lab Oops OS')
      .addItem('Initialize / Refresh Config & Stats Sheets', 'menuInitializeConfigSheet')
      .addItem('Re-Populate Schedule from Temp', 'menuPopulateSchedule')
      .addItem('Install / Refresh Managed Triggers (Admin)', 'menuInstallManagedTriggers')
      .addItem('Re-Apply Data Validations', 'menuApplyValidations')
      .addItem('Restructure Sheets & Migrate Headers', 'menuRestructureSheets')
      .addItem('Setup Lab Inventory Columns (CLEAPSS)', 'menuSetupLabInventoryColumns')
      .addItem('Convert CLEAPSS Year (Col N) → Min Grade (Col M)', 'menuConvertCleapssYearToMinGrade')
      .addItem('Flush RAM Cache', 'menuFlushAndSync')
      .addToUi();
  } catch (err) {
    // onOpen may run in non-UI context
  }
}

function menuInitializeConfigSheet() {
  requireStaffAccess_();
  const backendSS = getBackendSS_();
  createConfigSheetIfMissing_(backendSS);
  createStatsSheetIfMissing_(backendSS);
  ensureTutorialStatusSheet_(backendSS);
  ensureChemicalPrepLogSheet_(backendSS);
  getConfigMap_(true);
  getTutorialStatusMap_(true);
  SpreadsheetApp.getUi().alert('✅ Config, Stats, TutorialStatus & ChemicalPrepLog sheets initialized/refreshed and RAM cache updated.');
}

function menuSetupLabInventoryColumns() {
  requireAdminAccess_();
  const res = typeof withScriptLock_ === 'function'
    ? withScriptLock_(15000, function() { return setupLabInventoryColumns_(); })
    : setupLabInventoryColumns_();
  SpreadsheetApp.getUi().alert(
    `✅ Lab Inventory CLEAPSS Setup Complete:\n` +
    `• Canonical Columns G–M: Formula, Molar Mass, Max Conc. Value, Max Conc. Unit, Stock Conc. Value, Stock Conc. Unit, Min Grade\n` +
    `• Added ${res.addedColumns.length} column(s): ${res.addedColumns.join(', ') || 'None'}\n` +
    `• Consolidated/Cleaned: ${(res.cleanedColumns || []).join('; ') || 'None'}\n` +
    `• Updated/Backfilled '-' across ${res.rowsUpdated} row(s)\n` +
    `• Ensured Backend!ChemicalPrepLog tab & dropdown validations`
  );
}

function menuConvertCleapssYearToMinGrade() {
  requireAdminAccess_();
  const res = typeof withScriptLock_ === 'function'
    ? withScriptLock_(15000, function() { return convertCleapssYearToMinGrade_(); })
    : convertCleapssYearToMinGrade_();
  SpreadsheetApp.getUi().alert(
    `✅ CLEAPSS Year (Col N) → Min Grade (Col M) Conversion Complete:\n` +
    `• Updated: ${res.updatedCount} row(s)\n` +
    `• Already matching: ${res.unchangedCount} row(s)\n` +
    `• Skipped (blank or '-'): ${res.skippedCount} row(s)\n\n` +
    `Mapping: Y7–Y9 → 10 | Y10–Y12 → 11 | Y13 → 12 | TT → TT`
  );
}

function menuFlushAndSync() {
  requireStaffAccess_();
  CacheService.getScriptCache().remove(ECOSYSTEM_CONFIG.CACHE_KEY_CONFIG);
  CacheService.getScriptCache().remove(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL);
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
  getConfigMap_(true);
  getTutorialStatusMap_(true);
  SpreadsheetApp.getUi().alert('⚡ RAM Cache flushed. Fresh configuration loaded from Config & TutorialStatus sheets.');
}
