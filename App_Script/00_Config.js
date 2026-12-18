/**
 * @file 00_Config.js
 * @purpose Master configuration engine, ScriptProperties loader, 2-tier cache, Config/Stats/TutorialStatus initializers & Sheets menu.
 * @exports ECOSYSTEM_CONFIG, getRiskTopics_, openSpreadsheetCached_, getStudentSS_, getBackendSS_, getScriptProp_, setupScriptProperties_, getTaltChatWebhookUrl_, getPortalWebAppUrl_, getConfigMap_, createConfigSheetIfMissing_, createStatsSheetIfMissing_, ensureChemicalPrepLogSheet_, recordUsageStat_, ensureTutorialStatusSheet_, getTutorialStatusMap_, getUserTutorialStatus_, setUserTutorialStatus_, onOpen, menuInitializeConfigSheet, menuSetupLabInventoryColumns, menuConvertCleapssYearToMinGrade, menuFlushAndSync
 * @dependencies 02_DatabaseService.js (sanitizeFormulaCell_, setupLabInventoryColumns_, convertCleapssYearToMinGrade_)
 * @sheets Backend!Config, Backend!Stats, Backend!TutorialStatus, Backend!ChemicalPrepLog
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
  APP_VERSION: 'v3.4.2',
  ORGANIZATION: 'MUIDS — Science Department',
  TIMEZONE: 'Asia/Bangkok',
  DEFAULT_SENDER_ALIAS: 'talt.muids@mahidol.ac.th',
  DEFAULT_WEBAPP_EXEC_URL: 'https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbzWaa1ez665BHL-stpSRCr1vyV3Sk2WqX9b69mrQaq136OCmsmT3nUd7t5irH9ZSsSyiQ/exec',
  AUTOCLAVE_ITEM_NAME: 'Autoclave',
  AUTOCLAVE_PURPOSES: ['Prep', 'Clean up'],
  DOC_ITEM_APPROVALS: ['Pending', 'Approved', 'Declined', 'Bring own'],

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

  CACHE_KEY_CONFIG: 'CONFIG_MAP_V30',
  CACHE_KEY_TUTORIAL: 'TUTORIAL_STATUS_MAP_V335B',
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
    'Prep Recipe Note', 'Included Requests JSON'
  ],
  TUTORIAL_STATUS_HEADERS: [
    'ActorEmail', 'Role', 'StudentCompleted', 'TeacherCompleted',
    'StaffCompleted', 'LastAction', 'UpdatedAt', 'AppVersion'
  ]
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
      try { return JSON.parse(cached); } catch (e) {}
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
    SUPPORT_CONTACT_EMAIL: optionalSupport
  };

  for (let i = 1; i < data.length; i++) {
    const key = String(data[i][0] || '').trim();
    const val = String(data[i][1] || '').trim();
    const type = String(data[i][2] || 'STRING').toUpperCase().trim();
    if (!key || key === 'GCHAT_TALT_WEBHOOK_URL') continue;

    if (type === 'NUMBER') {
      configMap[key] = Number(val) || 0;
    } else if (type === 'BOOLEAN') {
      configMap[key] = val.toLowerCase() === 'true';
    } else if (type === 'COMMA_LIST') {
      configMap[key] = val.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    } else if (type === 'JSON') {
      try { configMap[key] = JSON.parse(val); } catch (e) { configMap[key] = val; }
    } else {
      configMap[key] = val;
    }
  }

  cache.put(ECOSYSTEM_CONFIG.CACHE_KEY_CONFIG, JSON.stringify(configMap), ECOSYSTEM_CONFIG.CACHE_TTL_SECONDS);
  return configMap;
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
    ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Whether to send 7:00 AM daily digest email to lab staff on school days', nowStr],
    ['SENDER_ALIAS_EMAIL', ECOSYSTEM_CONFIG.DEFAULT_SENDER_ALIAS, 'STRING', 'Gmail Send-As alias used for outgoing notifications', nowStr],
    ['WEBAPP_EXEC_URL', ECOSYSTEM_CONFIG.DEFAULT_WEBAPP_EXEC_URL, 'STRING', 'Production Web App /exec URL used in automated emails (falls back to /dev if blank)', nowStr],
    ['SUPERADMIN_EMAIL', ECOSYSTEM_CONFIG.SUPERADMIN_EMAIL, 'STRING', 'Primary architect and emergency fallback email', nowStr],
    ['SUPPORT_CONTACT_EMAIL', optionalSupport, 'STRING', 'Support contact email shown on Access Denied / unregistered notices', nowStr]
  ];

  if (!sheet) {
    sheet = backendSS.insertSheet('Config', 0);
    const headers = ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);

    sheet.getRange(2, 1, defaultRows.length, 5).setValues(defaultRows);
    sheet.autoResizeColumns(1, 5);
    SpreadsheetApp.flush();
    return sheet;
  }

  const existing = sheet.getDataRange().getValues();
  const seenKeys = new Set();
  let updated = false;

  for (let i = 1; i < existing.length; i++) {
    const k = String(existing[i][0] || '').trim();
    if (!k) continue;
    seenKeys.add(k);
    if (k === 'APP_VERSION' && String(existing[i][1] || '').trim() !== ECOSYSTEM_CONFIG.APP_VERSION) {
      sheet.getRange(i + 1, 2).setValue(ECOSYSTEM_CONFIG.APP_VERSION);
      sheet.getRange(i + 1, 5).setValue(nowStr);
      updated = true;
    }
  }

  defaultRows.forEach(defRow => {
    if (!seenKeys.has(defRow[0])) {
      sheet.appendRow(defRow);
      updated = true;
    }
  });

  if (updated) {
    SpreadsheetApp.flush();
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
 * @param {string} eventType
 * @param {string} targetView
 * @param {string} details
 * @param {string} roleLabel
 * @param {string} actorEmail
 */
function recordUsageStat_(eventType, targetView, details, roleLabel, actorEmail) {
  try {
    const backendSS = getBackendSS_();
    const statsSheet = createStatsSheetIfMissing_(backendSS);
    statsSheet.appendRow([
      new Date(),
      sanitizeFormulaCell_(String(actorEmail || '')),
      sanitizeFormulaCell_(String(roleLabel || '')),
      sanitizeFormulaCell_(String(eventType || '')),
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
 * Lazily creates Backend!ChemicalPrepLog with 14 canonical columns if missing.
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
  }
  return sheet;
}

/**
 * Loads per-user tutorial completion flags from CacheService or Backend!TutorialStatus.
 * @param {boolean} [forceRefresh]
 * @returns {Object<string, { studentDone: boolean, teacherDone: boolean, staffDone: boolean }>}
 */
function getTutorialStatusMap_(forceRefresh = false) {
  const cache = CacheService.getScriptCache();
  if (!forceRefresh) {
    const cached = cache.get(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL);
    if (cached) {
      try { return JSON.parse(cached); } catch (e) {}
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
    cache.put(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL, JSON.stringify(map), ECOSYSTEM_CONFIG.CACHE_TTL_SECONDS);
  } catch (err) {
    Logger.log('[TutorialStatus] Read warning: ' + err.message);
  }
  return map;
}

/**
 * Returns tutorial completion flags for a specific normalized user email.
 * @param {string} userEmail
 * @returns {{ studentDone: boolean, teacherDone: boolean, staffDone: boolean }}
 */
function getUserTutorialStatus_(userEmail) {
  const clean = String(userEmail || '').toLowerCase().trim();
  const map = getTutorialStatusMap_(false);
  const entry = (clean && map[clean]) ? map[clean] : null;
  return {
    studentDone: Boolean(entry && entry.studentDone),
    teacherDone: Boolean(entry && entry.teacherDone),
    staffDone: Boolean(entry && entry.staffDone)
  };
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

  CacheService.getScriptCache().remove(ECOSYSTEM_CONFIG.CACHE_KEY_TUTORIAL);
  getTutorialStatusMap_(true);
  return { studentDone, teacherDone, staffDone };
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
  requireStaffAccess_();
  const res = setupLabInventoryColumns_();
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
  requireStaffAccess_();
  const res = convertCleapssYearToMinGrade_();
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
  getConfigMap_(true);
  getTutorialStatusMap_(true);
  SpreadsheetApp.getUi().alert('⚡ RAM Cache flushed. Fresh configuration loaded from Config & TutorialStatus sheets.');
}
