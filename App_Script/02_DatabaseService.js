/**
 * @file 02_DatabaseService.js
 * @purpose Spreadsheet operations, ScriptLock wrapper, header mapping, date/row helpers, Schedule sync & sheet triggers.
 * @exports BACKEND_QUEUE_HEADERS_, QUEUE_COL, BACKEND_LOGS_HEADERS_, MANAGED_TRIGGER_HANDLERS_, parseJsonSafe_, ensureBackendHeaders_, sanitizeFormulaCell_, mapHeaderColumns_, mapHeaders_, mapOptionalHeaders_, getValidatedQueueSheet_, getQueueReadWidth_, getQueueCell_, buildQueueRowValues_, generateBookingId_, logAdminPinAudit_, verifyAdminGatewayPin_, issueAdminSessionToken_, verifyAdminSessionToken_, withScriptLock_, formatCellDateIso_, extractScheduleDateMeta_, extractUniqueScheduleDates_, computeBookingRevision_, assertBookingConcurrency_, loadOwnedBookingRow_, parseOpenSlotsValue_, getEffectiveRoomCap_, countApprovedRoomBookings_, findTaltSlotConflicts_, rebuildScheduleGridFromTemp_, replayActiveQueueToSchedule_, populateScheduleFromTemp_, applyDataValidations_, rebuildScheduleSlotRow_, updateSupervisorDropdownForRow_, summarizeItemsList_, parseQueueRow_, appendAuditLogRow_, finalizeBookingStatusChange_, expireStaleClarificationRows_, validateManualQueueStatusEdit_, setupTriggers_, onBackendEdit, hidePastWeekRows, menuPopulateSchedule, menuInstallManagedTriggers, menuApplyValidations, indexToColumnLetter_, setupLabInventoryColumns_, parseCleapssYearToMinGrade_, convertCleapssYearToMinGrade_, restructureSheetsSchema_, menuRestructureSheets
 * @dependencies 00_Config.js, 01_AuthService.js, 04_DocService.js, 05_NotificationService.js
 * @sheets Student!Temp, Student!Schedule, Backend!Queue, Backend!Logs
 * @project Lab Oops OS - Project 13: Science Fair Lab Booking & Document Automation System
 */

const BACKEND_QUEUE_HEADERS_ = [
  'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members',
  'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status',
  'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab',
  'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON',
  'Subject', 'Risk Assessment JSON', 'Source Booking ID', 'Open Slots', 'SyncStatus'
];

const QUEUE_COL_SPEC_ = [
  ['BOOKING_ID', 'Booking ID'],
  ['TIMESTAMP', 'Timestamp'],
  ['DATE', 'Date'],
  ['PERIOD', 'Period'],
  ['PROJECT_NAME', 'Project Name'],
  ['GRADE', 'Grade'],
  ['MEMBERS', 'Members'],
  ['MEMBER_EMAILS', 'Member Emails'],
  ['SCIENCE_TEACHER', 'Science Teacher'],
  ['LAB_ROOM', 'Lab Room'],
  ['ASSIGNED_SUPERVISOR', 'Assigned Supervisor'],
  ['APPROVAL_STATUS', 'Approval Status'],
  ['EQUIPMENT_JSON', 'Equipment JSON'],
  ['CHEMICALS_JSON', 'Chemicals JSON'],
  ['BOOKING_TAB_URL', 'Booking Tab URL'],
  ['FEEDBACK', 'Feedback'],
  ['BOOKING_TAB', 'Booking Tab'],
  ['PROCEDURE', 'Procedure'],
  ['WASTE_DISPOSAL', 'Waste Disposal'],
  ['STUDENT_NOTES', 'Student Notes'],
  ['CLARIFICATION_LOG_JSON', 'Clarification Log JSON'],
  ['SUBJECT', 'Subject'],
  ['RISK_ASSESSMENT_JSON', 'Risk Assessment JSON'],
  ['SOURCE_BOOKING_ID', 'Source Booking ID'],
  ['OPEN_SLOTS', 'Open Slots'],
  ['SYNC_STATUS', 'SyncStatus']
];

const QUEUE_COL = (function () {
  const IDX = {};
  const COL = {};
  const HEADER = {};
  QUEUE_COL_SPEC_.forEach(([key, header]) => {
    const idx = BACKEND_QUEUE_HEADERS_.indexOf(header);
    if (idx === -1) {
      throw new Error('QUEUE_COL_INIT_ERROR: Missing header "' + header + '" in BACKEND_QUEUE_HEADERS_');
    }
    IDX[key] = idx;
    COL[key] = idx + 1;
    HEADER[key] = header;
  });
  return Object.freeze({
    IDX: Object.freeze(IDX),
    COL: Object.freeze(COL),
    HEADER: Object.freeze(HEADER),
    WIDTH: BACKEND_QUEUE_HEADERS_.length
  });
})();

const BACKEND_LOGS_HEADERS_ = [
  'Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name',
  'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback',
  'Booking Tab URL', 'Booking Tab'
];

const BACKEND_OUTBOX_HEADERS_ = [
  'JobId', 'CreatedAt', 'BookingId', 'JobType', 'DedupeKey', 'Status',
  'Attempts', 'NextAttemptAt', 'LeaseUntil', 'LastError', 'DoneAt', 'PayloadJson'
];

const OUTBOX_COL = Object.freeze({
  IDX: Object.freeze({
    JOB_ID: 0, CREATED_AT: 1, BOOKING_ID: 2, JOB_TYPE: 3, DEDUPE_KEY: 4,
    STATUS: 5, ATTEMPTS: 6, NEXT_ATTEMPT_AT: 7, LEASE_UNTIL: 8, LAST_ERROR: 9, DONE_AT: 10, PAYLOAD_JSON: 11
  }),
  COL: Object.freeze({
    JOB_ID: 1, CREATED_AT: 2, BOOKING_ID: 3, JOB_TYPE: 4, DEDUPE_KEY: 5,
    STATUS: 6, ATTEMPTS: 7, NEXT_ATTEMPT_AT: 8, LEASE_UNTIL: 9, LAST_ERROR: 10, DONE_AT: 11, PAYLOAD_JSON: 12
  }),
  WIDTH: BACKEND_OUTBOX_HEADERS_.length
});

/**
 * Formats an ISO timestamp string with a leading apostrophe so Google Sheets
 * stores it verbatim as plain text and never coerces UTC 'Z' strings into local Date objects.
 * @param {string} isoStr
 * @returns {string}
 */
function formatOutboxIsoCell_(isoStr) {
  const s = String(isoStr || '').trim();
  if (!s) return '';
  return s.startsWith("'") ? s : ("'" + s);
}

/**
 * Parses an Outbox timestamp cell (Date object, apostrophe-prefixed ISO string, or plain ISO string) into epoch ms.
 * @param {*} rawVal
 * @returns {number}
 */
function parseOutboxIsoMs_(rawVal) {
  if (!rawVal) return NaN;
  if (rawVal instanceof Date) return rawVal.getTime();
  const cleaned = String(rawVal).trim().replace(/^'/, '');
  if (!cleaned) return NaN;
  return new Date(cleaned).getTime();
}

const OUTBOX_BACKOFF_MINUTES_ = Object.freeze([1, 5, 15, 60]);
const OUTBOX_MAX_ATTEMPTS_ = 6;
const OUTBOX_LEASE_MS_ = 5 * 60 * 1000;

/**
 * Normalizes a period string to its canonical base period (e.g. 'P8 (30min)' -> 'P8').
 * @param {string} period
 * @returns {string}
 */
function basePeriod_(period) {
  const p = String(period || '').trim();
  return p.startsWith('P8') ? 'P8' : p;
}

/**
 * Returns true if a booking record or (bookingId, status) pair represents a Lab Class block (BLK-).
 * @param {string|Object} bookingIdOrRec
 * @param {string} [optStatus]
 * @returns {boolean}
 */
function isLabClassBlock_(bookingIdOrRec, optStatus) {
  if (bookingIdOrRec && typeof bookingIdOrRec === 'object') {
    const id = String(bookingIdOrRec.bookingId || '').trim();
    const st = String(bookingIdOrRec.status || '').trim();
    return id.startsWith('BLK-') || st === 'UNAVAILABLE (Lab Class)';
  }
  const id = String(bookingIdOrRec || '').trim();
  const st = String(optStatus || '').trim();
  return id.startsWith('BLK-') || st === 'UNAVAILABLE (Lab Class)';
}

/**
 * Validates and normalizes Open Slots for P8 partial setup Lab Class blocks.
 * @param {string} period
 * @param {*} rawOpenSlots
 * @param {number} [maxCap=3]
 * @returns {number}
 */
function validateOpenSlots_(period, rawOpenSlots, maxCap) {
  const cap = Number(maxCap) || 3;
  if (rawOpenSlots === undefined || rawOpenSlots === null || rawOpenSlots === '') return 0;
  const parsed = Number(rawOpenSlots);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > cap) {
    throw new Error(`VALIDATION_ERROR: Open Slots must be an integer between 0 and ${cap}`);
  }
  if (parsed > 0 && basePeriod_(period) !== 'P8') {
    throw new Error('VALIDATION_ERROR: Partial Open Slots are only supported on Period 8 (P8 / P8 (30min))');
  }
  return parsed;
}

/**
 * Safely parses a JSON array/object stored in spreadsheet cells.
 * @param {string} raw
 * @param {*} fallback
 * @returns {*}
 */
function parseJsonSafe_(raw, fallback) {
  try {
    const parsed = JSON.parse(raw || '');
    return parsed == null ? fallback : parsed;
  } catch (e) {
    return fallback;
  }
}

/**
 * Ensures Backend Queue / Logs headers include Booking Tab URL (renamed from Google Doc URL)
 * and Booking Tab without overwriting existing cell data.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {Array<string>} expectedHeaders
 */
function ensureBackendHeaders_(sheet, expectedHeaders) {
  if (!sheet || !Array.isArray(expectedHeaders) || expectedHeaders.length === 0) return;
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
    return;
  }
  const width = Math.max(expectedHeaders.length, sheet.getLastColumn());
  const curHeaders = sheet.getRange(1, 1, 1, width).getValues()[0];
  let changed = false;
  for (let c = 0; c < expectedHeaders.length; c++) {
    const curVal = String(curHeaders[c] || '').trim();
    const wantVal = expectedHeaders[c];
    if (!curVal || (wantVal === 'Booking Tab URL' && curVal.toLowerCase() === 'google doc url')) {
      curHeaders[c] = wantVal;
      changed = true;
    }
  }
  if (changed) {
    sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([curHeaders.slice(0, expectedHeaders.length)]);
  }
}

/**
 * Formula Injection Guard: prefixes dangerous leading characters (=, +, -, @, \t, \r) with a single quote.
 * @param {*} val
 * @returns {*}
 */
function sanitizeFormulaCell_(val) {
  if (typeof val !== 'string') return val;
  return (/^[=+\-@\t\r]/.test(val) || /^[=+\-@\t\r]/.test(val.trim())) ? "'" + val : val;
}

function mapHeaderColumns_(headerRow, specs, isRequired) {
  const normHeaders = (headerRow || []).map(h => String(h || '').toLowerCase().trim());
  const idxMap = {};
  Object.keys(specs).forEach(key => {
    const candidates = specs[key] || [key.toLowerCase()];
    const lowerCands = candidates.map(c => c.toLowerCase());
    let found = -1;
    // Pass 1: exact match, Pass 2: prefix match ("Members (Nickname)"), Pass 3: substring match
    const matchers = [
      c => normHeaders.indexOf(c),
      c => normHeaders.findIndex(h => h.startsWith(c)),
      c => normHeaders.findIndex(h => h.includes(c))
    ];
    for (let m = 0; m < matchers.length && found === -1; m++) {
      for (const c of lowerCands) {
        found = matchers[m](c);
        if (found !== -1) break;
      }
    }
    if (found === -1 && isRequired) {
      throw new Error('SCHEMA_HEADER_MISMATCH:' + key);
    }
    idxMap[key] = found;
  });
  return idxMap;
}

/**
 * Header-based column mapper to avoid fragile positional assumptions across sheets.
 * Accepts candidate prefixes (lowercased) per canonical key; throws SCHEMA_HEADER_MISMATCH if missing.
 * @param {Array} headerRow
 * @param {Object<string, Array<string>>} requiredSpecs
 * @returns {Object<string, number>}
 */
function mapHeaders_(headerRow, requiredSpecs) {
  return mapHeaderColumns_(headerRow, requiredSpecs, true);
}

/**
 * Optional header-based column mapper returning -1 for columns not yet added.
 * Uses the same exact -> prefix -> substring matching hierarchy as mapHeaders_().
 * @param {Array} headerRow
 * @param {Object<string, Array<string>>} optionalSpecs
 * @returns {Object<string, number>}
 */
function mapOptionalHeaders_(headerRow, optionalSpecs) {
  return mapHeaderColumns_(headerRow, optionalSpecs, false);
}

/**
 * Resolves Backend!Queue and ensures canonical 26-column (A–Z) headers before mutations.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [optBackendSS]
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function getValidatedQueueSheet_(optBackendSS) {
  const backendSS = optBackendSS || getBackendSS_();
  const queueSheet = backendSS.getSheetByName('Queue');
  if (!queueSheet) throw new Error('ไม่พบแท็บ Queue ใน Backend Workbook');
  ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);
  return queueSheet;
}

/**
 * Computes canonical read width for Backend!Queue (at least QUEUE_COL.WIDTH = 26).
 * @param {GoogleAppsScript.Spreadsheet.Sheet} queueSheet
 * @returns {number}
 */
function getQueueReadWidth_(queueSheet) {
  const lastCol = (queueSheet && typeof queueSheet.getLastColumn === 'function') ? queueSheet.getLastColumn() : 0;
  return Math.max(QUEUE_COL.WIDTH, lastCol || QUEUE_COL.WIDTH);
}

/**
 * Safely reads a named column from a raw Backend!Queue row array.
 * @param {Array} row
 * @param {string} colKey
 * @returns {*}
 */
function getQueueCell_(row, colKey) {
  const idx = QUEUE_COL.IDX[colKey];
  return (Array.isArray(row) && idx !== undefined) ? row[idx] : '';
}

/**
 * Builds a canonical 26-column (QUEUE_COL.WIDTH) Backend!Queue row array from named fields.
 * @param {Object} fields
 * @returns {Array}
 */
function buildQueueRowValues_(fields) {
  const f = fields || {};
  const row = new Array(QUEUE_COL.WIDTH).fill('');
  const setVal = (key, val) => {
    const idx = QUEUE_COL.IDX[key];
    if (idx !== undefined && val !== undefined && val !== null) row[idx] = val;
  };
  setVal('BOOKING_ID', f.bookingId);
  setVal('TIMESTAMP', f.timestamp !== undefined ? f.timestamp : new Date());
  setVal('DATE', f.date);
  setVal('PERIOD', f.period);
  setVal('PROJECT_NAME', f.projectName);
  setVal('GRADE', f.grade);
  setVal('MEMBERS', f.members);
  setVal('MEMBER_EMAILS', f.memberEmails);
  setVal('SCIENCE_TEACHER', f.teacher);
  setVal('LAB_ROOM', f.labRoom);
  setVal('ASSIGNED_SUPERVISOR', f.supervisor);
  setVal('APPROVAL_STATUS', f.status);
  setVal('EQUIPMENT_JSON', f.equipmentJson !== undefined ? f.equipmentJson : '[]');
  setVal('CHEMICALS_JSON', f.chemicalsJson !== undefined ? f.chemicalsJson : '[]');
  setVal('BOOKING_TAB_URL', f.docUrl);
  setVal('FEEDBACK', f.feedback);
  setVal('BOOKING_TAB', f.tabTitle);
  setVal('PROCEDURE', f.procedure);
  setVal('WASTE_DISPOSAL', f.wasteDisposal);
  setVal('STUDENT_NOTES', f.notes);
  setVal('CLARIFICATION_LOG_JSON', f.clarificationLogJson !== undefined ? f.clarificationLogJson : '[]');
  setVal('SUBJECT', f.subject);
  setVal('RISK_ASSESSMENT_JSON', f.riskAssessmentJson !== undefined ? f.riskAssessmentJson : '[]');
  setVal('SOURCE_BOOKING_ID', f.sourceBookingId);
  setVal('OPEN_SLOTS', f.openSlots);
  setVal('SYNC_STATUS', f.syncStatus);
  return row;
}

/**
 * Generates a collision-checked canonical student Booking ID: BK-yyyyMMdd-xxxxxx
 * (Asia/Bangkok date + 6 uppercase alphanumeric chars). Never rewrites legacy t.* IDs.
 * @param {Set<string>|Array<string>} [existingIdsSet]
 * @returns {string}
 */
function generateBookingId_(existingIdsSet) {
  const existing = existingIdsSet instanceof Set
    ? existingIdsSet
    : new Set(Array.isArray(existingIdsSet) ? existingIdsSet.map(v => String(v || '').trim()) : []);
  const rawDatePart = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyyMMdd');
  const datePart = String(rawDatePart || '').replace(/[^0-9]/g, '').slice(0, 8);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  for (let attempt = 0; attempt < 50; attempt++) {
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
    }
    const candidate = `BK-${datePart}-${suffix}`;
    if (!existing.has(candidate)) {
      existing.add(candidate);
      return candidate;
    }
  }
  const fallback = `BK-${datePart}-${Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
  existing.add(fallback);
  return fallback;
}

/**
 * Concurrency lock wrapper with mandatory SpreadsheetApp.flush() prior to lock release.
 * Never swallows lock timeouts or falls back silently.
 * @param {number} timeoutMs
 * @param {Function} fn
 * @returns {*}
 */
var SCRIPT_LOCK_DEPTH_ = 0;

function withScriptLock_(timeoutMs, fn) {
  const lock = LockService.getScriptLock();
  const isOuter = SCRIPT_LOCK_DEPTH_ === 0;
  if (isOuter && !lock.tryLock(timeoutMs)) {
    throw new Error('LOCK_TIMEOUT: Server busy processing another booking request, please retry.');
  }
  SCRIPT_LOCK_DEPTH_++;
  try {
    const result = fn();
    if (isOuter) {
      SpreadsheetApp.flush();
    }
    return result;
  } finally {
    SCRIPT_LOCK_DEPTH_--;
    if (isOuter) {
      lock.releaseLock();
    }
  }
}

/**
 * Formats a spreadsheet cell date value into canonical YYYY-MM-DD in portal timezone.
 * @param {*} rawVal
 * @returns {string}
 */
function formatCellDateIso_(rawVal) {
  if (rawVal instanceof Date) {
    return Utilities.formatDate(rawVal, ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  }
  return String(rawVal || '').trim();
}

/**
 * Reads Student!Schedule rows once and extracts date metadata + sorted unique school dates.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} schedSheet
 * @returns {{ dateMetaMap: Object<string, Object>, sortedDates: Array<string> }}
 */
function extractScheduleDateMeta_(schedSheet) {
  const schedData = (schedSheet && schedSheet.getLastRow() > 0)
    ? schedSheet.getDataRange().getValues().slice(1)
    : [];
  const dateMetaMap = {};
  schedData.forEach(r => {
    const d = formatCellDateIso_(r[0]);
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
  return {
    dateMetaMap: dateMetaMap,
    sortedDates: Object.keys(dateMetaMap).sort()
  };
}

/**
 * Returns sorted unique YYYY-MM-DD school dates from Student!Schedule.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} schedSheet
 * @returns {Array<string>}
 */
function extractUniqueScheduleDates_(schedSheet) {
  return extractScheduleDateMeta_(schedSheet).sortedDates;
}

/**
 * Computes a deterministic FNV-1a 32-bit revision token over mutable booking fields
 * for optimistic concurrency checks without requiring extra Queue columns.
 * @param {Array} fields
 * @returns {string}
 */
function computeBookingRevision_(fields) {
  const raw = JSON.stringify(fields);
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 'r' + h.toString(16).padStart(8, '0');
}

/**
 * Enforces optimistic concurrency preconditions (expectedStatus and/or expectedUpdatedAt)
 * on reviewer/staff booking mutations.
 * @param {Object} existingRec
 * @param {Object} payload
 */
function assertBookingConcurrency_(existingRec, payload) {
  if (!payload || typeof payload !== 'object') return;
  if (payload.expectedStatus !== undefined && payload.expectedStatus !== null && String(payload.expectedStatus).trim() !== '') {
    const expStatus = String(payload.expectedStatus).trim();
    if (existingRec.status !== expStatus) {
      throw new Error(`CONFLICT_RELOAD: Booking ${existingRec.bookingId} status is already "${existingRec.status}" (expected "${expStatus}"). Another reviewer updated it first — please reload.`);
    }
  }
  if (payload.expectedUpdatedAt !== undefined && payload.expectedUpdatedAt !== null && String(payload.expectedUpdatedAt).trim() !== '') {
    const expUpd = String(payload.expectedUpdatedAt).trim();
    if (existingRec.updatedAt !== expUpd && existingRec.revision !== expUpd) {
      throw new Error(`CONFLICT_RELOAD: Booking ${existingRec.bookingId} was modified by another user since it was loaded. Please reload and review the latest changes.`);
    }
  }
}

/**
 * Resolves and verifies a Backend!Queue row by stable bookingId (never trusting rowNum alone),
 * ensures canonical headers, parses the 26-column (A–Z) record, and enforces project ownership unless Staff bypass is granted.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} queueSheet
 * @param {number|null} row
 * @param {Array<Object>} matchedProjects
 * @param {boolean} allowStaffBypass
 * @param {string} [actionVerb]
 * @param {string} expectedBookingId
 * @returns {Object} Parsed booking record (with verified rec.rowNum)
 */
function loadOwnedBookingRow_(queueSheet, row, matchedProjects, allowStaffBypass, actionVerb, expectedBookingId) {
  if (!queueSheet) throw new Error('ไม่พบแท็บ Queue ใน Backend Workbook');
  ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);
  const wantId = String(expectedBookingId || '').trim();
  if (!wantId) {
    throw new Error('STALE_ROW_RELOAD: Booking ID is required to verify row identity. Please reload bookings and try again.');
  }

  const lastRow = queueSheet.getLastRow();
  const rowWidth = getQueueReadWidth_(queueSheet);
  const hasExplicitRow = row !== null && row !== undefined && row !== '' && Number(row) !== 0;

  let rec = null;
  if (hasExplicitRow) {
    const rowInt = Number(row);
    if (!Number.isInteger(rowInt) || rowInt < 2) {
      throw new Error('VALIDATION_ERROR: Invalid booking reference');
    }
    if (rowInt > lastRow) {
      throw new Error(`STALE_ROW_RELOAD: Target booking row ${rowInt} (${wantId}) shifted or was removed. Please reload.`);
    }
    const r = queueSheet.getRange(rowInt, 1, 1, rowWidth).getValues()[0];
    rec = parseQueueRow_(r, rowInt);
    if (!rec.bookingId || rec.bookingId !== wantId) {
      throw new Error(`STALE_ROW_RELOAD: Row ${rowInt} no longer matches booking ${wantId} (found ${rec.bookingId || 'empty'}). Please reload.`);
    }
  } else {
    if (lastRow < 2) {
      throw new Error(`STALE_ROW_RELOAD: Booking ${wantId} was not found in Queue. Please reload.`);
    }
    const allRows = queueSheet.getRange(2, 1, lastRow - 1, rowWidth).getValues();
    let foundIdx = -1;
    for (let i = 0; i < allRows.length; i++) {
      if (String(allRows[i][QUEUE_COL.IDX.BOOKING_ID] || '').trim() === wantId) {
        if (foundIdx !== -1) {
          throw new Error(`STALE_ROW_RELOAD: Duplicate bookingId ${wantId} found in Queue. Please reload.`);
        }
        foundIdx = i;
      }
    }
    if (foundIdx === -1) {
      throw new Error(`STALE_ROW_RELOAD: Booking ${wantId} was not found in Queue. Please reload.`);
    }
    rec = parseQueueRow_(allRows[foundIdx], foundIdx + 2);
  }

  const isOwner = (matchedProjects || []).some(p =>
    rec.projectName.startsWith(`${p.projectId}:`) || rec.projectName === p.name
  );
  if (!isOwner && !allowStaffBypass) {
    const verb = actionVerb || 'modify';
    throw new Error(`AUTH_DENIED: You are not authorized to ${verb} bookings for another project`);
  }
  return rec;
}

/**
 * Parses Backend!Queue Col Y (Open Slots) into an integer >= 0, or null if blank/unset.
 * @param {*} rawVal
 * @returns {number|null}
 */
function parseOpenSlotsValue_(rawVal) {
  if (rawVal === '' || rawVal === null || rawVal === undefined) return null;
  const n = Number(rawVal);
  return (Number.isInteger(n) && n >= 0) ? n : null;
}

/**
 * Computes effective Science Fair project capacity for a (date, period, labRoom) slot.
 * Full Lab Class blocks yield 0; P8 / P8 (30min) partial setup blocks yield their Open Slots cap (1 or 2).
 * @param {Array<Array>} queueRows - Rows excluding header row (row 2+)
 * @param {string} dateStr
 * @param {string} period
 * @param {string} labRoom
 * @param {number} [defaultMaxCap]
 * @returns {number}
 */
function getEffectiveRoomCap_(queueRows, dateStr, period, labRoom, defaultMaxCap) {
  const baseCap = Number(defaultMaxCap) || 3;
  const basePeriod = String(period || '').startsWith('P8') ? 'P8' : String(period || '').trim();
  let effectiveCap = baseCap;

  (queueRows || []).forEach(r => {
    const rDate = formatCellDateIso_(r[QUEUE_COL.IDX.DATE]);
    const rPeriod = String(r[QUEUE_COL.IDX.PERIOD] || '').trim();
    const rBase = rPeriod.startsWith('P8') ? 'P8' : rPeriod;
    const rRoom = String(r[QUEUE_COL.IDX.LAB_ROOM] || '').trim();
    const rStatus = String(r[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim();
    const rId = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
    if (rDate !== dateStr || rBase !== basePeriod || rRoom !== labRoom) return;
    if (rStatus === 'REJECTED' || rStatus === 'EXPIRED') return;
    if (!(rId.startsWith('BLK-') || rStatus === 'UNAVAILABLE (Lab Class)')) return;

    if (basePeriod !== 'P8') {
      effectiveCap = 0;
    } else {
      const ov = parseOpenSlotsValue_(r[QUEUE_COL.IDX.OPEN_SLOTS]);
      const slotCap = ov !== null ? Math.min(baseCap, ov) : 0;
      effectiveCap = Math.min(effectiveCap, slotCap);
    }
  });
  return effectiveCap;
}

/**
 * Counts APPROVED bookings sharing a (date, period, labRoom) slot for soft-cap checks.
 * @param {Array<Array>} queueRows - Rows excluding header row (row 2+)
 * @param {string} dateStr
 * @param {string} period
 * @param {string} labRoom
 * @param {number} [excludeRowNum]
 * @returns {number}
 */
function countApprovedRoomBookings_(queueRows, dateStr, period, labRoom, excludeRowNum) {
  let count = 0;
  (queueRows || []).forEach((r, idx) => {
    const rowNum = idx + 2;
    if (excludeRowNum && rowNum === excludeRowNum) return;
    if (
      formatCellDateIso_(r[QUEUE_COL.IDX.DATE]) === dateStr &&
      String(r[QUEUE_COL.IDX.PERIOD] || '').trim() === period &&
      String(r[QUEUE_COL.IDX.LAB_ROOM] || '').trim() === labRoom &&
      String(r[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim() === 'APPROVED'
    ) {
      count++;
    }
  });
  return count;
}

/**
 * Validates that str is a real calendar date formatted strictly as yyyy-MM-dd
 * (rejects impossible dates such as 2026-19-45 or 2026-02-30).
 * @param {*} str
 * @returns {boolean}
 */
function isValidIsoDate_(str) {
  const s = String(str || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const day = Number(m[3]);
  if (mo < 1 || mo > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(y, mo - 1, day));
  return d.getUTCFullYear() === y && d.getUTCMonth() === mo - 1 && d.getUTCDate() === day;
}

/**
 * 1a. Rebuilds the student-facing Schedule grid from the Temp staging sheet (4 rows/day)
 * and refreshes data validations without re-registering project triggers.
 * Safe to invoke inside withScriptLock_().
 */
function rebuildScheduleGridFromTemp_() {
  const studentSS = getStudentSS_();
  const tempSheet = studentSS.getSheetByName('Temp');
  const schedSheet = studentSS.getSheetByName('Schedule');

  if (!tempSheet) {
    throw new Error('Sheet named "Temp" was not found in the Student Workbook.');
  }

  const tempData = tempSheet.getDataRange().getValues();
  const startRow = (tempData[0][0] instanceof Date || String(tempData[0][0]).match(/^\d{4}-\d{2}-\d{2}/)) ? 0 : 1;

  schedSheet.clear();
  const headers = ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'];
  schedSheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#fff2cc');
  schedSheet.setFrozenRows(1);

  const outputRows = [];
  for (let i = startRow; i < tempData.length; i++) {
    const rawDate = tempData[i][0];
    if (!rawDate) continue;
    const dateVal = formatCellDateIso_(rawDate);
    const dayType = String(tempData[i][1] || '').trim();
    const bellSched = String(tempData[i][2] || '').trim();
    const p8Label = (bellSched.toLowerCase() === 'wed') ? 'P8 (30min)' : 'P8';

    ['P4', 'P5', 'P6', p8Label].forEach(periodLabel => {
      outputRows.push([dateVal, dayType, bellSched, periodLabel, '', 'OPEN', '', '', '']);
    });
  }

  if (outputRows.length > 0) {
    schedSheet.getRange(2, 1, outputRows.length, 9).setValues(outputRows);
    schedSheet.getRange(2, 1, outputRows.length, 1).setNumberFormat('yyyy-mm-dd');
  }

  applyDataValidations_();
  SpreadsheetApp.flush();
}

/**
 * 1b. Replays all active (non-REJECTED, non-EXPIRED) Backend!Queue bookings and Lab Class blocks
 * onto Student!Schedule in a single batch so rebuilding Schedule from Temp never wipes live bookings.
 * Safe to invoke inside withScriptLock_().
 * @returns {number} Count of unique (date, period) slots replayed
 */
function replayActiveQueueToSchedule_() {
  const backendSS = getBackendSS_();
  const queueSheet = backendSS.getSheetByName('Queue');
  if (!queueSheet || queueSheet.getLastRow() < 2) return 0;

  const width = getQueueReadWidth_(queueSheet);
  const rows = queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, width).getValues();
  const pairSet = new Set();
  const pairs = [];
  for (let i = 0; i < rows.length; i++) {
    const status = String(rows[i][QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim().toUpperCase();
    if (status === 'REJECTED' || status === 'EXPIRED') continue;
    const dateStr = formatCellDateIso_(rows[i][QUEUE_COL.IDX.DATE]);
    const period = String(rows[i][QUEUE_COL.IDX.PERIOD] || '').trim();
    if (!dateStr || !period) continue;
    const key = `${dateStr}|${period}`;
    if (!pairSet.has(key)) {
      pairSet.add(key);
      pairs.push({ dateStr, period });
    }
  }
  if (pairs.length > 0 && typeof rebuildScheduleSlotsBatch_ === 'function') {
    rebuildScheduleSlotsBatch_(pairs);
  }
  return pairs.length;
}

/**
 * 1. Populates the student-facing Schedule sheet from the Temp staging sheet (4 rows/day)
 * and replays active Backend!Queue bookings without touching project triggers.
 */
function populateScheduleFromTemp_() {
  rebuildScheduleGridFromTemp_();
  replayActiveQueueToSchedule_();
  SpreadsheetApp.flush();
}

/**
 * 2. Applies Data Validation Rules Across Both Workbooks dynamically beyond row 500.
 * Explicitly removes and clears validations on Student!Schedule columns G and H (Supervisor / Lab Room summaries).
 */
function applyDataValidations_() {
  const studentSS = getStudentSS_();
  const backendSS = getBackendSS_();

  const schedSheet = studentSS.getSheetByName('Schedule');
  const queueSheet = backendSS.getSheetByName('Queue');

  const supNames = [...new Set(
    readSupervisorsDirectory_().map(s => s.displayName).filter(Boolean)
  )];
  const supListRule = SpreadsheetApp.newDataValidation().requireValueInList(supNames, true).setAllowInvalid(true).build();

  const schedLastRow = Math.max(2, schedSheet ? schedSheet.getLastRow() : 2);
  const uniqueDates = (schedSheet && schedSheet.getLastRow() >= 2) ? extractUniqueScheduleDates_(schedSheet) : [];
  const dateListRule = SpreadsheetApp.newDataValidation().requireValueInList(uniqueDates, true).setAllowInvalid(true).build();

  const activeRooms = getActiveLabRooms_();
  const roomRule = SpreadsheetApp.newDataValidation().requireValueInList(activeRooms, true).setAllowInvalid(true).build();
  const queueStatusRule = SpreadsheetApp.newDataValidation().requireValueInList(ECOSYSTEM_CONFIG.QUEUE_STATUSES, true).build();
  const schedStatusRule = SpreadsheetApp.newDataValidation().requireValueInList(ECOSYSTEM_CONFIG.SCHED_STATUSES, true).setAllowInvalid(true).build();

  if (queueSheet) {
    const queueMaxRow = Math.max(500, queueSheet.getLastRow() + 200);
    if (uniqueDates.length > 0) queueSheet.getRange(`C2:C${queueMaxRow}`).setDataValidation(dateListRule);
    queueSheet.getRange(`J2:J${queueMaxRow}`).setDataValidation(roomRule);
    if (supNames.length > 0) queueSheet.getRange(`K2:K${queueMaxRow}`).setDataValidation(supListRule);
    queueSheet.getRange(`L2:L${queueMaxRow}`).setDataValidation(queueStatusRule);
  }

  if (schedSheet && schedLastRow >= 2) {
    schedSheet.getRange(`F2:F${schedLastRow}`).setDataValidation(schedStatusRule);
    schedSheet.getRange(`G2:H${schedLastRow}`).clearDataValidations();
  }
}

/**
 * 3. Rebuilds Multiple (Date + Period) Rows in Student Schedule Sheet in a single read pass.
 * Reads Backend!Queue and Student!Schedule once per batch call.
 * @param {Array<{ dateStr: string, period: string }|Array<string>>} datePeriodPairs
 */
function rebuildScheduleSlotsBatch_(datePeriodPairs) {
  const pairs = Array.isArray(datePeriodPairs) ? datePeriodPairs : [];
  if (pairs.length === 0) return;

  const targetKeys = new Set();
  pairs.forEach(item => {
    const d = Array.isArray(item) ? String(item[0] || '').trim() : String((item && (item.dateStr || item.date)) || '').trim();
    const p = Array.isArray(item) ? String(item[1] || '').trim() : String((item && item.period) || '').trim();
    if (d && p) targetKeys.add(`${d}|${basePeriod_(p)}`);
  });
  if (targetKeys.size === 0) return;

  const studentSS = getStudentSS_();
  const backendSS = getBackendSS_();
  const schedSheet = studentSS.getSheetByName('Schedule');
  const queueSheet = backendSS.getSheetByName('Queue');
  if (!schedSheet || !queueSheet) return;

  const queueData = queueSheet.getDataRange().getValues().slice(1);
  const grouped = {};
  queueData.forEach(r => {
    const st = String(r[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim();
    if (st === 'REJECTED' || st === 'EXPIRED') return;
    const d = formatCellDateIso_(r[QUEUE_COL.IDX.DATE]);
    const pBase = basePeriod_(r[QUEUE_COL.IDX.PERIOD]);
    const key = `${d}|${pBase}`;
    if (!targetKeys.has(key)) return;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(r);
  });

  const schedData = schedSheet.getDataRange().getValues();
  for (let i = 1; i < schedData.length; i++) {
    const d = formatCellDateIso_(schedData[i][0]);
    const pBase = basePeriod_(schedData[i][3]);
    const key = `${d}|${pBase}`;
    if (!targetKeys.has(key)) continue;

    const matchingEntries = grouped[key] || [];
    if (matchingEntries.length === 0) {
      schedSheet.getRange(i + 1, 5, 1, 5).setValues([['', 'OPEN', '', '', '']]);
    } else {
      const titles = matchingEntries.map((m, idx) => `${idx + 1}. ${m[QUEUE_COL.IDX.PROJECT_NAME]} [${m[QUEUE_COL.IDX.APPROVAL_STATUS]}]`).join('\n');
      const sups = matchingEntries.map((m, idx) => `${idx + 1}. ${m[QUEUE_COL.IDX.ASSIGNED_SUPERVISOR] || 'TBD'}`).join('\n');
      const rooms = matchingEntries.map((m, idx) => `${idx + 1}. ${m[QUEUE_COL.IDX.LAB_ROOM] || 'TBD'}`).join('\n');
      const remarks = matchingEntries.map((m, idx) => m[QUEUE_COL.IDX.FEEDBACK] ? `${idx + 1}. ${m[QUEUE_COL.IDX.FEEDBACK]}` : '').filter(Boolean).join('\n');

      const hasPending = matchingEntries.some(m => m[QUEUE_COL.IDX.APPROVAL_STATUS] === 'PENDING' || m[QUEUE_COL.IDX.APPROVAL_STATUS] === 'NEEDS CLARIFICATION');
      const hasFullBlockedClass = matchingEntries.some(m => {
        if (m[QUEUE_COL.IDX.APPROVAL_STATUS] !== 'UNAVAILABLE (Lab Class)') return false;
        if (pBase !== 'P8') return true;
        const ov = parseOpenSlotsValue_(m[QUEUE_COL.IDX.OPEN_SLOTS]);
        return !(ov !== null && ov > 0);
      });
      const hasPartialP8Setup = pBase === 'P8' && matchingEntries.some(m => {
        if (m[QUEUE_COL.IDX.APPROVAL_STATUS] !== 'UNAVAILABLE (Lab Class)') return false;
        const ov = parseOpenSlotsValue_(m[QUEUE_COL.IDX.OPEN_SLOTS]);
        return ov !== null && ov > 0;
      });
      const summaryStatus = hasFullBlockedClass
        ? 'UNAVAILABLE (Lab Class)'
        : (hasPending ? 'PARTIAL / PENDING' : (hasPartialP8Setup ? 'PARTIAL / SETUP' : 'BOOKED'));

      schedSheet.getRange(i + 1, 5, 1, 5).setValues([[titles, summaryStatus, sups, rooms, remarks]]);
    }
  }
}

/**
 * 3b. Rebuilds the Matching (Date + Period) Row in Student Schedule Sheet
 * @param {string} dateStr
 * @param {string} period
 */
function rebuildScheduleSlotRow_(dateStr, period) {
  rebuildScheduleSlotsBatch_([{ dateStr: dateStr, period: period }]);
}

/**
 * 4. Filters Supervisor Dropdown Against Cross-Room Conflicts (includes NEEDS CLARIFICATION holds)
 */
function updateSupervisorDropdownForRow_(queueSheet, targetRow, dateStr, period, selectedRoom) {
  const directory = readSupervisorsDirectory_();
  const allSupervisors = [...new Set(directory.map(s => s.displayName).filter(Boolean))];

  const basePeriod = period.startsWith('P8') ? 'P8' : period;
  const allQueue = queueSheet.getDataRange().getValues().slice(1);
  const conflictedNorms = new Set();

  allQueue.forEach(r => {
    const rDate = formatCellDateIso_(r[QUEUE_COL.IDX.DATE]);
    const rPeriod = String(r[QUEUE_COL.IDX.PERIOD]).trim();
    const rBase = rPeriod.startsWith('P8') ? 'P8' : rPeriod;
    const rRoom = String(r[QUEUE_COL.IDX.LAB_ROOM]).trim();
    const rSup = String(r[QUEUE_COL.IDX.ASSIGNED_SUPERVISOR]).trim();
    const rStatus = String(r[QUEUE_COL.IDX.APPROVAL_STATUS]).trim();

    if (rDate === dateStr && rBase === basePeriod && rSup && rRoom && rRoom !== selectedRoom && ['APPROVED', 'PENDING', 'NEEDS CLARIFICATION'].includes(rStatus)) {
      conflictedNorms.add(rSup.toLowerCase());
      const entry = directory.find(s => s.displayName.toLowerCase() === rSup.toLowerCase() || s.name.toLowerCase() === rSup.toLowerCase());
      if (entry) {
        conflictedNorms.add(entry.displayName.toLowerCase());
        conflictedNorms.add(entry.name.toLowerCase());
      }
    }
  });

  const validList = allSupervisors.filter(supDisplay => {
    const entry = directory.find(s => s.displayName === supDisplay);
    if (conflictedNorms.has(supDisplay.toLowerCase())) return false;
    if (entry && conflictedNorms.has(entry.name.toLowerCase())) return false;
    return true;
  });
  const rule = SpreadsheetApp.newDataValidation().requireValueInList(validList, true).build();
  queueSheet.getRange(targetRow, QUEUE_COL.COL.ASSIGNED_SUPERVISOR).setDataValidation(rule);
}

/**
 * Formats an equipment or chemical list deterministically for change-diff comparisons and email summaries.
 * @param {Array<Object>} items
 * @param {boolean} isChemical
 * @returns {string}
 */
function summarizeItemsList_(items, isChemical) {
  if (!Array.isArray(items) || items.length === 0) return 'None';
  return items.map(item => {
    const src = isLabRequest_(item) ? 'Lab' : 'Own';
    const app = item.approval && item.approval !== 'Pending' && item.approval !== 'Bring own'
      ? ` [${item.approval}${item.remark ? ': ' + item.remark : ''}]`
      : (item.remark ? ` [${item.remark}]` : '');
    if (isChemical) {
      const concStr = formatChemConcDisplay_(item);
      const conc = (item.state === 'Liquid' && concStr) ? ` ${concStr}` : '';
      return `[${src}] ${item.name} (${item.state}${conc}) x ${item.qty}${item.unit || ''}${app}`;
    }
    return `[${src}] ${item.name} x ${item.qty}${app}`;
  }).join('; ');
}

const ADMIN_PIN_MAX_FAILS_ = 5;
const ADMIN_PIN_GLOBAL_MAX_FAILS_ = 15;
const ADMIN_PIN_LOCKOUT_SECONDS_ = 900; // 15 minutes
const ADMIN_SESSION_TOKEN_TTL_SECONDS_ = 600; // 10 minutes

/**
 * Writes a structured security audit entry for Admin PIN verification attempts.
 * NEVER logs the submitted or expected PIN value.
 * @param {string} actorEmail
 * @param {string} outcome ('SUCCESS' | 'FAILURE' | 'RATE_LIMITED')
 * @param {string} detail
 */
function logAdminPinAudit_(actorEmail, outcome, detail) {
  const ts = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  const entry = {
    event: 'ADMIN_PIN_AUTH',
    actorEmail: String(actorEmail || 'unknown').toLowerCase().trim(),
    timestamp: ts,
    outcome: String(outcome || 'UNKNOWN'),
    detail: String(detail || '')
  };
  try {
    Logger.log('[SecurityAudit] ' + JSON.stringify(entry));
  } catch (e) {}
  try {
    if (typeof recordUsageStat_ === 'function') {
      recordUsageStat_(`ADMIN_PIN_${entry.outcome}`, 'StealthAdminGateway', `${entry.outcome}: ${entry.detail}`, 'Staff', entry.actorEmail);
    }
  } catch (e) {}
}

/**
 * Centralized Admin / Stealth Gateway PIN verification against ScriptProperties with locked
 * per-caller (5 fails) and global (15 fails) CacheService throttling (15-minute RATE_LIMITED lockout)
 * and structured audit logging. Runs CacheService read-modify-write inside withScriptLock_(5000)
 * to prevent parallel-guess race conditions. NEVER logs the PIN value.
 * @param {string} pin
 * @param {string} [optActorEmail]
 * @returns {boolean}
 */
function verifyAdminGatewayPin_(pin, optActorEmail) {
  const actorEmail = String(optActorEmail || getActiveUserEmailOrThrow_()).toLowerCase().trim();
  const expectedPin = getScriptProp_('ADMIN_GATEWAY_PIN');
  const submitted = String(pin || '').trim();
  let isAdminCaller = false;
  try {
    const roleInfo = resolveUserRoleAndSupervisors_(actorEmail);
    isAdminCaller = Boolean(roleInfo && roleInfo.isAdmin);
  } catch (roleErr) {
    isAdminCaller = false;
  }

  const checkResult = withScriptLock_(5000, () => {
    const cache = CacheService.getScriptCache();
    const failKey = `ADMIN_PIN_FAILS_${actorEmail}`;
    const lockKey = `ADMIN_PIN_LOCK_${actorEmail}`;
    const globalFailKey = 'ADMIN_PIN_FAILS_GLOBAL';
    const globalLockKey = 'ADMIN_PIN_LOCK_GLOBAL';

    if (cache.get(lockKey)) {
      return { ok: false, outcome: 'RATE_LIMITED', detail: 'Blocked during 15-minute lockout window' };
    }
    if (isAdminCaller && cache.get(globalLockKey)) {
      return { ok: false, outcome: 'RATE_LIMITED', detail: 'Blocked during global 15-minute lockout window' };
    }

    if (!submitted || submitted !== expectedPin) {
      const fails = (Number(cache.get(failKey)) || 0) + 1;
      cache.put(failKey, String(fails), ADMIN_PIN_LOCKOUT_SECONDS_);

      let detail = `Failed attempt ${fails}/${ADMIN_PIN_MAX_FAILS_}`;
      if (fails >= ADMIN_PIN_MAX_FAILS_) {
        cache.put(lockKey, '1', ADMIN_PIN_LOCKOUT_SECONDS_);
        detail = `Locked out after ${fails} failed attempts`;
      }
      // B-06: Only Admin callers contribute to the global lockout counter to prevent non-Admin DoS
      if (isAdminCaller) {
        const globalFails = (Number(cache.get(globalFailKey)) || 0) + 1;
        cache.put(globalFailKey, String(globalFails), ADMIN_PIN_LOCKOUT_SECONDS_);
        if (globalFails >= ADMIN_PIN_GLOBAL_MAX_FAILS_) {
          cache.put(globalLockKey, '1', ADMIN_PIN_LOCKOUT_SECONDS_);
          detail = `Global lockout triggered after ${globalFails} failed attempts`;
        }
      }
      return { ok: false, outcome: 'FAILURE', detail: detail };
    }

    cache.remove(failKey);
    cache.remove(lockKey);
    return { ok: true, outcome: 'SUCCESS', detail: 'Admin PIN verified' };
  });

  logAdminPinAudit_(actorEmail, checkResult.outcome, checkResult.detail);
  if (!checkResult.ok) {
    if (checkResult.outcome === 'RATE_LIMITED') {
      throw new Error('RATE_LIMITED: Too many failed Admin PIN attempts. Please wait 15 minutes before trying again.');
    }
    throw new Error('AUTH_DENIED: Invalid security PIN');
  }
  return true;
}

/**
 * Issues a random short-lived (~10 min) ephemeral Admin session token in CacheService bound to caller email.
 * @param {string} actorEmail
 * @returns {string}
 */
function issueAdminSessionToken_(actorEmail) {
  const cleanEmail = String(actorEmail || getActiveUserEmailOrThrow_()).toLowerCase().trim();
  const token = 'ADM-' + Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const cache = CacheService.getScriptCache();
  cache.put(`ADMIN_SESSION_${token}`, JSON.stringify({ email: cleanEmail, issuedAt: Date.now() }), ADMIN_SESSION_TOKEN_TTL_SECONDS_);
  return token;
}

/**
 * Validates an ephemeral Admin session token from CacheService and verifies it is bound to the caller's email.
 * Throws AUTH_DENIED when missing, expired, or bound to a different user.
 * @param {string} token
 * @param {string} [optExpectedEmail]
 * @returns {boolean}
 */
function verifyAdminSessionToken_(token, optExpectedEmail) {
  const cleanToken = String(token || '').trim();
  const actorEmail = String(optExpectedEmail || getActiveUserEmailOrThrow_()).toLowerCase().trim();
  if (!cleanToken) {
    throw new Error('AUTH_DENIED: Missing Admin session token. Please unlock the Stealth Admin Gateway.');
  }
  const raw = CacheService.getScriptCache().get(`ADMIN_SESSION_${cleanToken}`);
  if (!raw) {
    throw new Error('AUTH_DENIED: Admin session token is invalid or expired. Please re-unlock the Stealth Admin Gateway.');
  }
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {}
  if (!parsed || String(parsed.email || '').toLowerCase().trim() !== actorEmail) {
    throw new Error('AUTH_DENIED: Admin session token is not authorized for this user.');
  }
  return true;
}

/**
 * Detects slot overlaps for a supervisor (displayName, shortName, or email) on (dateStr, period).
 * Separates BLK- Lab Class conflicts (which hard-block selection) from student booking overlaps.
 * @param {Array<Array>} queueRows - Rows excluding header row (row 2+)
 * @param {string} dateStr
 * @param {string} period
 * @param {string} supervisorLabel
 * @param {number} [excludeRowNum]
 * @returns {{ labClassConflicts: Array<Object>, studentConflicts: Array<Object> }}
 */
function findTaltSlotConflicts_(queueRows, dateStr, period, supervisorLabel, excludeRowNum) {
  const cleanSup = String(supervisorLabel || '').trim();
  if (!cleanSup || cleanSup.toLowerCase() === 'staff') {
    return { labClassConflicts: [], studentConflicts: [] };
  }
  const directory = readSupervisorsDirectory_();
  const targetEntry = findSupervisorDirectoryEntry_(cleanSup, directory);
  const targetTokens = new Set([cleanSup.toLowerCase()]);
  if (targetEntry) {
    if (targetEntry.displayName) targetTokens.add(targetEntry.displayName.toLowerCase());
    if (targetEntry.name) targetTokens.add(targetEntry.name.toLowerCase());
    if (targetEntry.email) targetTokens.add(targetEntry.email.toLowerCase());
  }

  const basePeriod = String(period || '').startsWith('P8') ? 'P8' : String(period || '').trim();
  const labClassConflicts = [];
  const studentConflicts = [];

  (queueRows || []).forEach((r, idx) => {
    const rNum = idx + 2;
    if (excludeRowNum && rNum === Number(excludeRowNum)) return;
    const rDate = formatCellDateIso_(r[QUEUE_COL.IDX.DATE]);
    const rPeriod = String(r[QUEUE_COL.IDX.PERIOD] || '').trim();
    const rBase = rPeriod.startsWith('P8') ? 'P8' : rPeriod;
    const rStatus = String(r[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim();
    if (rDate !== dateStr || rBase !== basePeriod) return;
    if (['REJECTED', 'EXPIRED'].includes(rStatus)) return;

    const rSup = String(r[QUEUE_COL.IDX.ASSIGNED_SUPERVISOR] || '').trim();
    if (!rSup || rSup.toLowerCase() === 'staff') return;
    const rEntry = findSupervisorDirectoryEntry_(rSup, directory);
    const matches = targetTokens.has(rSup.toLowerCase()) ||
      (rEntry && (
        (rEntry.displayName && targetTokens.has(rEntry.displayName.toLowerCase())) ||
        (rEntry.name && targetTokens.has(rEntry.name.toLowerCase())) ||
        (rEntry.email && targetTokens.has(rEntry.email.toLowerCase()))
      ));
    if (!matches) return;

    const bId = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
    const info = {
      rowNum: rNum,
      bookingId: bId,
      projectName: String(r[QUEUE_COL.IDX.PROJECT_NAME] || '').trim(),
      labRoom: String(r[QUEUE_COL.IDX.LAB_ROOM] || '').trim(),
      status: rStatus,
      supervisor: rEntry ? rEntry.displayName : rSup
    };
    if (bId.startsWith('BLK-') || rStatus === 'UNAVAILABLE (Lab Class)') {
      const openOv = rBase === 'P8' ? parseOpenSlotsValue_(r[QUEUE_COL.IDX.OPEN_SLOTS]) : null;
      if (openOv !== null && openOv > 0) return;
      labClassConflicts.push(info);
    } else {
      studentConflicts.push(info);
    }
  });

  return { labClassConflicts, studentConflicts };
}

/**
 * Normalizes a 26-column (A–Z) Backend!Queue row into a consistent booking record object.
 * @param {Array} r
 * @param {number} rowNum
 * @returns {Object}
 */
function parseQueueRow_(r, rowNum) {
  const bookingId = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
  const rDate = formatCellDateIso_(r[QUEUE_COL.IDX.DATE]);
  const period = String(r[QUEUE_COL.IDX.PERIOD] || '').trim();
  const equipRaw = parseJsonSafe_(r[QUEUE_COL.IDX.EQUIPMENT_JSON], []);
  const chemRaw = parseJsonSafe_(r[QUEUE_COL.IDX.CHEMICALS_JSON], []);
  const clarifyRaw = parseJsonSafe_(r[QUEUE_COL.IDX.CLARIFICATION_LOG_JSON], []);

  const normItems = (arr) => (Array.isArray(arr) ? arr : []).map(it => {
    const isLab = String(it && it.fromLab || '').trim() === 'Yes' ||
      String(it && it.fromLab || '').trim().toLowerCase() === 'ask the lab';
    return Object.assign({}, it, {
      fromLab: isLab ? 'Yes' : String((it && it.fromLab) || 'No, Bring your own').trim(),
      approval: String((it && it.approval) || (isLab ? 'Pending' : 'Bring own')).trim(),
      remark: String((it && it.remark) || '').trim()
    });
  });

  const rawTs = r[QUEUE_COL.IDX.TIMESTAMP];
  const tsStr = rawTs instanceof Date ? Utilities.formatDate(rawTs, ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm') : String(rawTs || '');
  const labRoomStr = String(r[QUEUE_COL.IDX.LAB_ROOM] || '').trim();
  const supStr = String(r[QUEUE_COL.IDX.ASSIGNED_SUPERVISOR] || '').trim();
  const statusStr = String(r[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim();
  const normEq = normItems(equipRaw);
  const normCh = normItems(chemRaw);
  const fbStr = String(r[QUEUE_COL.IDX.FEEDBACK] || '').trim();
  const procStr = String(r[QUEUE_COL.IDX.PROCEDURE] || '').trim();
  const wasteStr = String(r[QUEUE_COL.IDX.WASTE_DISPOSAL] || '').trim();
  const notesStr = String(r[QUEUE_COL.IDX.STUDENT_NOTES] || '').trim();
  const clarLog = Array.isArray(clarifyRaw) ? clarifyRaw : [];
  const subjStr = String(r[QUEUE_COL.IDX.SUBJECT] || '').trim();
  const riskArr = parseJsonSafe_(r[QUEUE_COL.IDX.RISK_ASSESSMENT_JSON], []);
  const openSlotsVal = parseOpenSlotsValue_(r[QUEUE_COL.IDX.OPEN_SLOTS]);
  const syncStatusStr = String(r[QUEUE_COL.IDX.SYNC_STATUS] || '').trim();
  const revision = computeBookingRevision_([
    bookingId, tsStr, rDate, period, statusStr, labRoomStr, supStr, fbStr,
    normEq, normCh, procStr, wasteStr, notesStr, clarLog, subjStr, riskArr, openSlotsVal
  ]);
  const updatedAt = tsStr ? `${tsStr}|${revision}` : revision;

  const projNameStr = String(r[QUEUE_COL.IDX.PROJECT_NAME] || '').trim();
  const colonIdx = projNameStr.indexOf(':');
  const derivedProjectId = colonIdx > 0 ? projNameStr.slice(0, colonIdx).trim() : projNameStr;

  return {
    rowNum: rowNum,
    bookingId: bookingId,
    timestamp: tsStr,
    updatedAt: updatedAt,
    revision: revision,
    date: rDate,
    period: period,
    projectId: derivedProjectId,
    projectName: projNameStr,
    grade: String(r[QUEUE_COL.IDX.GRADE] || '').trim(),
    members: String(r[QUEUE_COL.IDX.MEMBERS] || '').trim(),
    memberEmails: String(r[QUEUE_COL.IDX.MEMBER_EMAILS] || '').trim(),
    teacher: String(r[QUEUE_COL.IDX.SCIENCE_TEACHER] || '').trim(),
    labRoom: labRoomStr,
    supervisor: supStr,
    status: statusStr,
    equipment: normEq,
    chemicals: normCh,
    docUrl: String(r[QUEUE_COL.IDX.BOOKING_TAB_URL] || '').trim(),
    feedback: fbStr,
    tabTitle: String(r[QUEUE_COL.IDX.BOOKING_TAB] || '').trim() ||
      (bookingId && !bookingId.startsWith('BLK-') && rDate && period ? formatBookingTabTitle_(rDate, period) : ''),
    procedure: procStr,
    wasteDisposal: wasteStr,
    notes: notesStr,
    clarificationLog: clarLog,
    subject: subjStr,
    riskAssessment: riskArr,
    sourceBookingId: String(r[QUEUE_COL.IDX.SOURCE_BOOKING_ID] || '').trim(),
    openSlots: openSlotsVal,
    syncStatus: syncStatusStr
  };
}

/**
 * Shared append-only writer for Backend!Logs.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @param {string} reviewer
 * @param {Object} entry
 */
function appendAuditLogRow_(backendSS, reviewer, entry) {
  let logsSheet = backendSS.getSheetByName('Logs');
  if (!logsSheet) {
    logsSheet = backendSS.insertSheet('Logs');
  }
  ensureBackendHeaders_(logsSheet, BACKEND_LOGS_HEADERS_);

  logsSheet.appendRow([
    new Date(),
    sanitizeFormulaCell_(reviewer),
    entry.bookingId,
    entry.dateStr,
    entry.period,
    sanitizeFormulaCell_(String(entry.projectName || '')),
    entry.actionLabel,
    entry.labRoom || '',
    entry.supervisor || '',
    sanitizeFormulaCell_(String(entry.feedback || '')),
    entry.docUrl || '',
    entry.tabTitle || ''
  ]);
}

/**
 * 5. Finalizes Status Changes, Syncs Doc Tab, Records Audit Log & Dispatches Notifications
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @param {GoogleAppsScript.Spreadsheet.Sheet} queueSheet
 * @param {number} row
 * @param {string} status
 * @param {string} [actorEmail]
 * @param {Object} [prevSnapshot]
 */
function finalizeBookingStatusChange_(backendSS, queueSheet, row, status, actorEmail, prevSnapshot, docSyncExtra) {
  const rowWidth = getQueueReadWidth_(queueSheet);
  const rowValues = queueSheet.getRange(row, 1, 1, rowWidth).getValues()[0];
  const parsedRec = parseQueueRow_(rowValues, row);
  const bookingId = parsedRec.bookingId;
  const period = parsedRec.period;
  const projectName = parsedRec.projectName;
  const memberEmails = parsedRec.memberEmails;
  const labRoom = parsedRec.labRoom;
  const supervisor = parsedRec.supervisor;
  const docUrl = parsedRec.docUrl;
  const feedback = parsedRec.feedback;
  const dateStr = parsedRec.date;
  const tabTitle = parsedRec.tabTitle;

  rebuildScheduleSlotRow_(dateStr, period);

  // B-01/B-02: Enqueue Doc sync, Email, and Chat as distinct Outbox jobs under lock.
  // Never execute Docs/Gmail/Chat I/O synchronously while holding ScriptLock.
  const isBlkRow = String(bookingId || '').startsWith('BLK-');
  const revStamp = String(parsedRec.revision || parsedRec.updatedAt || Date.now());
  if (docUrl && !isBlkRow) {
    try {
      queueSheet.getRange(row, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:PENDING');
      enqueueOutboxJob_(backendSS, {
        jobType: 'DOC_SYNC',
        bookingId: bookingId,
        dedupeKey: `DOC_SYNC|${bookingId}|${status}|${revStamp}`,
        payload: {
          status: status,
          prevSnapshot: prevSnapshot || null,
          syncItems: Boolean(docSyncExtra && docSyncExtra.syncItems),
          syncClarifications: Boolean((docSyncExtra && docSyncExtra.syncClarifications) || (parsedRec.clarificationLog && parsedRec.clarificationLog.length > 0))
        }
      });
    } catch (enqDocErr) {
      Logger.log('[DatabaseService] DOC_SYNC enqueue warning: ' + enqDocErr.message);
    }
  }

  const reviewer = actorEmail || getTriggerActorEmail_() || 'Lab Staff';
  const actionTimestamp = (docSyncExtra && docSyncExtra.actionTimestamp) || '';
  const prepAssignee = (docSyncExtra && docSyncExtra.prepAssignee) || '';
  const cancelledByStudent = Boolean(docSyncExtra && docSyncExtra.cancelledByStudent);
  const clarificationItems = (docSyncExtra && docSyncExtra.clarificationItems) || null;

  appendAuditLogRow_(backendSS, reviewer, {
    bookingId: bookingId,
    dateStr: dateStr,
    period: period,
    projectName: projectName,
    actionLabel: status,
    labRoom: labRoom,
    supervisor: supervisor,
    prepAssignee: prepAssignee,
    actionTimestamp: actionTimestamp,
    feedback: feedback,
    docUrl: docUrl,
    tabTitle: tabTitle
  });
  SpreadsheetApp.flush();

  if (bookingId) {
    try {
      enqueueOutboxJob_(backendSS, {
        jobType: 'NOTIFY_DECISION',
        bookingId: bookingId,
        dedupeKey: `NOTIFY_DECISION|${bookingId}|${status}|${cancelledByStudent ? 'CANCEL' : 'STAFF'}|${revStamp}`,
        payload: {
          status: status,
          prepAssignee: prepAssignee,
          actionTimestamp: actionTimestamp,
          clarificationItems: clarificationItems,
          cancelledByStudent: cancelledByStudent,
          actorEmail: reviewer,
          skipChat: true
        }
      });
      enqueueOutboxJob_(backendSS, {
        jobType: 'CHAT_DECISION',
        bookingId: bookingId,
        dedupeKey: `CHAT_DECISION|${bookingId}|${status}|${cancelledByStudent ? 'CANCEL' : 'STAFF'}|${revStamp}`,
        payload: {
          status: status,
          prepAssignee: prepAssignee,
          actionTimestamp: actionTimestamp,
          clarificationItems: clarificationItems,
          cancelledByStudent: cancelledByStudent,
          actorEmail: reviewer
        }
      });
    } catch (enqNotifErr) {
      Logger.log('[DatabaseService] Decision notification enqueue warning: ' + enqNotifErr.message);
    }
  }
}

/**
 * Marks past-date NEEDS CLARIFICATION rows as EXPIRED ("Expired — no reply"),
 * rebuilds Student!Schedule, updates Doc status best-effort, and logs to Backend!Logs.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [backendSS]
 * @param {string} [todayStr]
 * @returns {number}
 */
function expireStaleClarificationRows_(backendSS, todayStr) {
  const today = todayStr || Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const ss = backendSS || getBackendSS_();
  const queueSheet = ss.getSheetByName('Queue');
  if (!queueSheet || queueSheet.getLastRow() < 2) return 0;

  // Fast pre-check outside lock to avoid lock contention when nothing is stale.
  const preWidth = getQueueReadWidth_(queueSheet);
  const preRows = queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, preWidth).getValues();
  const candidateIds = [];
  preRows.forEach(r => {
    const rDate = formatCellDateIso_(r[QUEUE_COL.IDX.DATE]);
    const st = String(r[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim();
    const bId = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
    if (bId && st === 'NEEDS CLARIFICATION' && rDate && rDate < today && !bId.startsWith('BLK-')) {
      candidateIds.push(bId);
    }
  });
  if (candidateIds.length === 0) return 0;

  const expiredCount = withScriptLock_(15000, () => {
    const liveLastRow = queueSheet.getLastRow();
    if (liveLastRow < 2) return 0;
    const liveWidth = getQueueReadWidth_(queueSheet);
    const liveRows = queueSheet.getRange(2, 1, liveLastRow - 1, liveWidth).getValues();
    const byId = {};
    liveRows.forEach((r, idx) => {
      const bId = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
      if (bId) byId[bId] = { rowNum: idx + 2, rec: parseQueueRow_(r, idx + 2) };
    });

    let expiredCount = 0;
    candidateIds.forEach(bId => {
      const entry = byId[bId];
      if (!entry) return;
      const { rowNum, rec } = entry;
      // Re-verify bookingId, date, and status under lock to eliminate row-shift TOCTOU.
      if (rec.bookingId !== bId || bId.startsWith('BLK-')) return;
      if (rec.status !== 'NEEDS CLARIFICATION') return;
      if (!rec.date || rec.date >= today) return;

      const nextFeedback = rec.feedback ? `${rec.feedback} | Expired — no reply` : 'Expired — no reply';
      queueSheet.getRange(rowNum, QUEUE_COL.COL.APPROVAL_STATUS).setValue('EXPIRED');
      queueSheet.getRange(rowNum, QUEUE_COL.COL.FEEDBACK).setValue(sanitizeFormulaCell_(nextFeedback));
      rebuildScheduleSlotRow_(rec.date, rec.period);
      if (rec.docUrl) {
        try {
          queueSheet.getRange(rowNum, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:PENDING');
          enqueueOutboxJob_(ss, {
            jobType: 'DOC_SYNC',
            bookingId: rec.bookingId,
            dedupeKey: `DOC_SYNC|${rec.bookingId}|EXPIRED|${today}`,
            payload: {
              status: 'EXPIRED',
              prevSnapshot: {
                status: 'NEEDS CLARIFICATION',
                labRoom: rec.labRoom,
                supervisor: rec.supervisor,
                feedback: rec.feedback
              }
            }
          });
        } catch (enqErr) {
          Logger.log('[DatabaseService] EXPIRED DOC_SYNC enqueue warning: ' + enqErr.message);
        }
      }
      appendAuditLogRow_(ss, 'System Auto-Expire', {
        bookingId: rec.bookingId,
        dateStr: rec.date,
        period: rec.period,
        projectName: rec.projectName,
        actionLabel: 'EXPIRED',
        labRoom: rec.labRoom,
        supervisor: rec.supervisor,
        feedback: nextFeedback,
        docUrl: rec.docUrl,
        tabTitle: rec.tabTitle
      });
      expiredCount++;
    });
    if (expiredCount > 0) SpreadsheetApp.flush();
    return expiredCount;
  });

  if (expiredCount > 0 && typeof drainOutbox_ === 'function') {
    try { drainOutbox_(10); } catch (drainErr) { Logger.log('[DatabaseService] EXPIRED drain warning: ' + drainErr.message); }
  }
  return expiredCount;
}

/**
 * 6. Automated Triggers Configuration
 * Explicit allowlist of triggers managed by this application so unrelated project triggers are preserved.
 */
const MANAGED_TRIGGER_HANDLERS_ = Object.freeze([
  'onBackendEdit',
  'hidePastWeekRows',
  'sendDailyTaltDigest',
  'drainOutbox',
  'reconcileOrphanDocTabs',
  'runNightlySelfAudit'
]);

function setupTriggers_() {
  const backendSS = getBackendSS_();
  ScriptApp.getProjectTriggers().forEach(t => {
    const handler = (t && typeof t.getHandlerFunction === 'function')
      ? String(t.getHandlerFunction() || '').trim()
      : '';
    if (MANAGED_TRIGGER_HANDLERS_.includes(handler)) {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger('onBackendEdit').forSpreadsheet(backendSS).onEdit().create();
  ScriptApp.newTrigger('hidePastWeekRows').timeBased().onWeekDay(ScriptApp.WeekDay.SATURDAY).atHour(8).create();
  ScriptApp.newTrigger('sendDailyTaltDigest').timeBased().everyDays(1).atHour(6).nearMinute(45).create();
  ScriptApp.newTrigger('drainOutbox').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('reconcileOrphanDocTabs').timeBased().everyDays(1).atHour(2).create();
  ScriptApp.newTrigger('runNightlySelfAudit').timeBased().everyDays(1).atHour(3).create();
}

/**
 * Validates a manual Queue!L (Approval Status) edit inside withScriptLock_(),
 * enforcing the same transition, pending-item, safety, conflict, stock, and capacity rules as RPC mutations.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {number} row
 * @param {Object} parsedRec
 * @param {string} prevStatus
 */
function validateManualQueueStatusEdit_(sheet, row, parsedRec, prevStatus) {
  const status = parsedRec.status;
  if (!ECOSYSTEM_CONFIG.QUEUE_STATUSES.includes(status)) {
    throw new Error(`VALIDATION_ERROR: Invalid booking status "${status}"`);
  }
  const isBlk = String(parsedRec.bookingId || '').startsWith('BLK-') || prevStatus === 'UNAVAILABLE (Lab Class)';
  if (isBlk && !['UNAVAILABLE (Lab Class)', 'REJECTED'].includes(status)) {
    throw new Error('VALIDATION_ERROR: Lab Class blocks (BLK-) can only be UNAVAILABLE (Lab Class) or REJECTED');
  }
  if (!isBlk && status === 'UNAVAILABLE (Lab Class)') {
    throw new Error('VALIDATION_ERROR: Student bookings cannot be set to UNAVAILABLE (Lab Class)');
  }
  if (status === 'REJECTED' && !parsedRec.feedback) {
    throw new Error('VALIDATION_ERROR: Feedback (Col P) is required when setting status to REJECTED');
  }
  if (status === 'NEEDS CLARIFICATION' && !parsedRec.feedback && parsedRec.clarificationLog.length === 0) {
    throw new Error('VALIDATION_ERROR: Feedback (Col P) is required when setting status to NEEDS CLARIFICATION');
  }
  if (status === 'APPROVED') {
    const cfg = getConfigMap_();
    const activeRooms = getActiveLabRooms_(cfg);
    if (!activeRooms.includes(parsedRec.labRoom) || !parsedRec.supervisor) {
      throw new Error('VALIDATION_ERROR: Approved bookings require a valid Lab Room (Col J) and Assigned Supervisor (Col K)');
    }
    const pendingItems = parsedRec.equipment.concat(parsedRec.chemicals).filter(it => {
      const isDistilled = it && typeof isDistilledWaterItem_ === 'function' && isDistilledWaterItem_(it.name);
      if (isDistilled) return false;
      const app = String((it && it.approval) || (typeof isLabRequest_ === 'function' && isLabRequest_(it) ? 'Pending' : 'Bring own')).trim();
      return app === 'Pending';
    });
    if (pendingItems.length > 0) {
      const names = pendingItems.map(it => it.name || 'Unnamed item').join(', ');
      throw new Error(`VALIDATION_ERROR: Cannot set booking to APPROVED while item(s) still have Pending approval status: ${names}`);
    }
    if (typeof validateBookingEquipmentRules_ === 'function') {
      validateBookingEquipmentRules_(parsedRec.period, parsedRec.equipment);
    }
    const activeChems = parsedRec.chemicals.filter(ch => String(ch.approval || '').trim() !== 'Declined');
    if (activeChems.length > 0 && typeof validateBookingChemicalRules_ === 'function') {
      validateBookingChemicalRules_(activeChems, parsedRec.grade, true);
    }
    if (typeof assertStockAvailable_ === 'function') {
      assertStockAvailable_(parsedRec.date, parsedRec.period, parsedRec.equipment, activeChems, row);
    }
    const allQueue = sheet.getDataRange().getValues().slice(1);
    const conflicts = findTaltSlotConflicts_(allQueue, parsedRec.date, parsedRec.period, parsedRec.supervisor, row);
    if (conflicts.labClassConflicts.length > 0) {
      throw new Error(`VALIDATION_ERROR: ${parsedRec.supervisor} is already supervising a Lab Class (${conflicts.labClassConflicts[0].projectName}) during ${parsedRec.date} (${parsedRec.period})`);
    }
    const defaultCap = Number(cfg.MAX_PROJECTS_PER_ROOM) || 3;
    const maxCap = getEffectiveRoomCap_(allQueue, parsedRec.date, parsedRec.period, parsedRec.labRoom, defaultCap);
    const roomCount = countApprovedRoomBookings_(allQueue, parsedRec.date, parsedRec.period, parsedRec.labRoom, row);
    if (roomCount >= maxCap) {
      throw new Error(`VALIDATION_ERROR: ${parsedRec.labRoom} has reached capacity (${roomCount}/${maxCap}) for ${parsedRec.date} (${parsedRec.period}). Use the Portal Approval Queue to review/override.`);
    }
  }
}

/**
 * Backend Spreadsheet On-Edit Trigger (Locked, caller-guarded, server-validated & fail-safe)
 */
function onBackendEdit(e) {
  requireTriggerOrStaffCaller_();
  try {
    if (!e || !e.range) return;
    const sheet = e.range.getSheet();
    if (!sheet || sheet.getName() !== 'Queue') return;

    const row = e.range.getRow();
    const col = e.range.getColumn();
    if (row < 2) return;

    const numRows = (typeof e.range.getNumRows === 'function') ? e.range.getNumRows() : 1;
    const numCols = (typeof e.range.getNumColumns === 'function') ? e.range.getNumColumns() : 1;
    if (numRows > 1) {
      const endCol = col + numCols - 1;
      if (col <= QUEUE_COL.COL.APPROVAL_STATUS && endCol >= QUEUE_COL.COL.APPROVAL_STATUS) {
        withScriptLock_(15000, () => {
          const lastRow = sheet.getLastRow();
          const rowWidth = getQueueReadWidth_(sheet);
          for (let r = row; r < row + numRows && r <= lastRow; r++) {
            const rowValues = sheet.getRange(r, 1, 1, rowWidth).getValues()[0];
            const parsedRec = parseQueueRow_(rowValues, r);
            try {
              validateManualQueueStatusEdit_(sheet, r, parsedRec, '');
            } catch (valErr) {
              const isBlkRow = String(parsedRec.bookingId || '').startsWith('BLK-');
              const revertVal = isBlkRow ? 'UNAVAILABLE (Lab Class)' : 'PENDING';
              sheet.getRange(r, QUEUE_COL.COL.APPROVAL_STATUS).setValue(revertVal);
              if (parsedRec.date && parsedRec.period) {
                rebuildScheduleSlotRow_(parsedRec.date, parsedRec.period);
              }
              Logger.log('[onBackendEdit] Reverted invalid multi-row status paste on row ' + r + ' to ' + revertVal + ': ' + valErr.message);
            }
          }
          SpreadsheetApp.flush();
        });
        try {
          SpreadsheetApp.getUi().alert('Multi-Row Status Paste Blocked', 'Bulk pasting into Approval Status is disabled. Invalid rows were reverted to PENDING. Please update bookings via the Web Portal.');
        } catch (uiErr) {}
      }
      return { ok: false, blocked: true, reason: 'MULTI_ROW_EDIT_BLOCKED' };
    }

    if (col === QUEUE_COL.COL.LAB_ROOM || col === QUEUE_COL.COL.ASSIGNED_SUPERVISOR) {
      withScriptLock_(10000, () => {
        if (row > sheet.getLastRow()) return;
        const rowValues = sheet.getRange(row, 1, 1, getQueueReadWidth_(sheet)).getValues()[0];
        const dateStr = formatCellDateIso_(rowValues[QUEUE_COL.IDX.DATE]);
        const period = String(rowValues[QUEUE_COL.IDX.PERIOD] || '').trim();
        const labRoom = String(rowValues[QUEUE_COL.IDX.LAB_ROOM] || '').trim();
        if (col === QUEUE_COL.COL.LAB_ROOM) {
          updateSupervisorDropdownForRow_(sheet, row, dateStr, period, labRoom);
        }
        rebuildScheduleSlotRow_(dateStr, period);
      });
      return;
    }

    if (col === QUEUE_COL.COL.APPROVAL_STATUS) {
      const rawOld = (e && e.oldValue !== undefined && e.oldValue !== null) ? String(e.oldValue).trim() : '';
      const revertStatus = ECOSYSTEM_CONFIG.QUEUE_STATUSES.includes(rawOld) ? rawOld : 'PENDING';
      const triggerUser = (e && e.user && typeof e.user.getEmail === 'function') ? e.user.getEmail() : '';

      const outcome = withScriptLock_(15000, () => {
        if (row > sheet.getLastRow()) return { ok: false, skipped: true };
        const rowWidth = getQueueReadWidth_(sheet);
        const rowValues = sheet.getRange(row, 1, 1, rowWidth).getValues()[0];
        const parsedRec = parseQueueRow_(rowValues, row);
        try {
          validateManualQueueStatusEdit_(sheet, row, parsedRec, rawOld);
        } catch (valErr) {
          sheet.getRange(row, QUEUE_COL.COL.APPROVAL_STATUS).setValue(revertStatus);
          Logger.log('[onBackendEdit] Reverted invalid manual status edit on row ' + row + ': ' + valErr.message);
          return { ok: false, revertedTo: revertStatus, reason: valErr.message };
        }
        const prevSnap = {
          status: rawOld,
          labRoom: parsedRec.labRoom,
          supervisor: parsedRec.supervisor,
          feedback: parsedRec.feedback
        };
        finalizeBookingStatusChange_(e.source || getBackendSS_(), sheet, row, parsedRec.status, triggerUser, prevSnap);
        return { ok: true, status: parsedRec.status };
      });

      if (outcome && !outcome.ok && !outcome.skipped && outcome.reason) {
        try {
          SpreadsheetApp.getUi().alert('Status Edit Reverted', outcome.reason + `\n\nReverted to: ${outcome.revertedTo}`);
        } catch (uiErr) {}
      }
    }
  } catch (err) {
    Logger.log('[onBackendEdit] Fail-safe trigger guard caught error: ' + (err && err.message ? err.message : err));
  }
}

/**
 * Saturday Schedule Hygiene
 */
function hidePastWeekRows(e) {
  requireTriggerOrStaffCaller_(e);
  const studentSS = getStudentSS_();
  const schedSheet = studentSS.getSheetByName('Schedule');
  if (!schedSheet) return;

  const data = schedSheet.getDataRange().getValues();
  const todayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');

  let runStart = -1;
  let runCount = 0;
  for (let i = 1; i < data.length; i++) {
    const d = formatCellDateIso_(data[i][0]);
    if (d && d < todayStr) {
      if (runStart < 0) runStart = i + 1;
      runCount++;
    } else if (runCount > 0) {
      schedSheet.hideRows(runStart, runCount);
      runStart = -1;
      runCount = 0;
    }
  }
  if (runCount > 0) {
    schedSheet.hideRows(runStart, runCount);
  }
}

function menuPopulateSchedule() {
  requireStaffAccess_();
  const replayed = withScriptLock_(15000, () => {
    rebuildScheduleGridFromTemp_();
    const count = replayActiveQueueToSchedule_();
    SpreadsheetApp.flush();
    return count;
  });
  try {
    SpreadsheetApp.getUi().alert(`✅ Schedule successfully rebuilt from Temp sheet and replayed ${replayed} active booking slot(s).`);
  } catch (uiErr) {}
}

/**
 * Admin-only Sheet Menu / Editor entrypoint to intentionally register or refresh managed triggers
 * under the deploying Admin account (decoupled from menuPopulateSchedule).
 */
function menuInstallManagedTriggers() {
  requireAdminAccess_();
  setupTriggers_();
  try {
    SpreadsheetApp.getUi().alert('✅ Managed triggers installed/refreshed under the current Admin account.');
  } catch (uiErr) {}
}

function menuApplyValidations() {
  requireStaffAccess_();
  applyDataValidations_();
  SpreadsheetApp.getUi().alert('✅ Data validations refreshed across Queue and Schedule (Schedule G & H cleared).');
}

function indexToColumnLetter_(colOneBased) {
  let num = Number(colOneBased);
  let letters = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    num = Math.floor((num - 1) / 26);
  }
  return letters || 'A';
}

/**
 * Non-destructively standardizes CLEAPSS chemical columns on Student!Lab Inventory into canonical
 * columns G–M (Formula, Molar Mass, Max Conc. Value, Max Conc. Unit, Stock Conc. Value, Stock Conc. Unit, Min Grade),
 * merges legacy aliases (e.g. Limited Concentration / duplicate Stock Concentration) without losing data,
 * backfills '-' on blank cells, re-applies dropdown validations cleanly, and ensures Backend!ChemicalPrepLog exists.
 * @returns {{ addedColumns: Array<string>, cleanedColumns: Array<string>, rowsUpdated: number }}
 */
function setupLabInventoryColumns_() {
  const studentSS = getStudentSS_();
  const backendSS = getBackendSS_();
  ensureChemicalPrepLogSheet_(backendSS);

  const invSheet = studentSS.getSheetByName('Lab Inventory');
  if (!invSheet) {
    throw new Error('ไม่พบแท็บ Lab Inventory ใน Student Workbook');
  }

  const canonicalSpecs = [
    { key: 'formula', name: 'Formula', aliases: ['formula'] },
    { key: 'molarMass', name: 'Molar Mass', aliases: ['molar mass', 'mm'] },
    { key: 'maxConcVal', name: 'Max Conc. Value', aliases: ['max conc. value', 'max conc value', 'limited concentration'] },
    { key: 'maxConcUnit', name: 'Max Conc. Unit', aliases: ['max conc. unit', 'max conc unit'] },
    { key: 'stockConcVal', name: 'Stock Conc. Value', aliases: ['stock conc. value', 'stock conc value', 'stock concentration'] },
    { key: 'stockConcUnit', name: 'Stock Conc. Unit', aliases: ['stock conc. unit', 'stock conc unit'] },
    { key: 'minGrade', name: 'Min Grade', aliases: ['min grade', 'min_grade', 'eligible grade'] }
  ];

  const baseDefaultHeaders = [
    'Category', 'Item / Chemical Name', 'Type (Solid/Liquid)', 'Total Stock', 'Unit', 'Notes'
  ];
  const defaultHeaders = baseDefaultHeaders.concat(canonicalSpecs.map(s => s.name));

  if (invSheet.getLastRow() === 0) {
    invSheet.getRange(1, 1, 1, defaultHeaders.length).setValues([defaultHeaders]).setFontWeight('bold');
    invSheet.setFrozenRows(1);
    const emptyMaxRow = 500;
    const unitRule0 = SpreadsheetApp.newDataValidation().requireValueInList(['M', '% w/v', '% v/v', '-'], true).setAllowInvalid(true).build();
    const gradeRule0 = SpreadsheetApp.newDataValidation().requireValueInList(['10', '11', '12', 'TT', '-'], true).setAllowInvalid(true).build();
    invSheet.getRange(`J2:J${emptyMaxRow}`).setDataValidation(unitRule0);
    invSheet.getRange(`L2:L${emptyMaxRow}`).setDataValidation(unitRule0);
    invSheet.getRange(`M2:M${emptyMaxRow}`).setDataValidation(gradeRule0);
    SpreadsheetApp.flush();
    return { addedColumns: canonicalSpecs.map(s => s.name), cleanedColumns: [], rowsUpdated: 0 };
  }

  const values = invSheet.getDataRange().getValues();
  const lastRow = values.length;
  const oldHeaders = values[0].map(h => String(h || '').trim());
  const oldColCount = oldHeaders.length;

  const matchedIndicesByKey = {};
  canonicalSpecs.forEach(s => { matchedIndicesByKey[s.key] = []; });
  const isCleapssCol = new Array(oldColCount).fill(false);

  for (let c = 0; c < oldColCount; c++) {
    const norm = oldHeaders[c].toLowerCase();
    if (!norm) continue;
    for (let sIdx = 0; sIdx < canonicalSpecs.length; sIdx++) {
      const spec = canonicalSpecs[sIdx];
      if (spec.aliases.includes(norm)) {
        matchedIndicesByKey[spec.key].push(c);
        isCleapssCol[c] = true;
        break;
      }
    }
  }

  // Order matching indices by alias priority (e.g. 'Stock Conc. Value' before 'Stock Concentration')
  canonicalSpecs.forEach(spec => {
    matchedIndicesByKey[spec.key].sort((a, b) => {
      const pa = spec.aliases.indexOf(oldHeaders[a].toLowerCase());
      const pb = spec.aliases.indexOf(oldHeaders[b].toLowerCase());
      return pa - pb;
    });
  });

  // Preserve A–F / non-CLEAPSS non-empty header columns before CLEAPSS columns, and trailing unrecognized non-empty columns after
  const firstCleapssCol = isCleapssCol.indexOf(true);
  const splitBoundary = firstCleapssCol >= 0 ? firstCleapssCol : oldColCount;
  const baseIndices = [];
  const extraTrailingIndices = [];

  for (let c = 0; c < oldColCount; c++) {
    if (isCleapssCol[c]) continue;
    const hasHeader = oldHeaders[c] !== '';
    const hasData = values.slice(1).some(r => String(r[c] == null ? '' : r[c]).trim() !== '');
    if (!hasHeader && !hasData) continue;
    if (c < splitBoundary) {
      baseIndices.push(c);
    } else {
      extraTrailingIndices.push(c);
    }
  }

  const addedColumns = [];
  const cleanedColumns = [];
  let layoutChanged = false;
  const cleapssStartIdx = baseIndices.length;

  canonicalSpecs.forEach((spec, k) => {
    const srcs = matchedIndicesByKey[spec.key];
    if (srcs.length === 0) {
      addedColumns.push(spec.name);
      layoutChanged = true;
    } else {
      const targetPos = cleapssStartIdx + k;
      if (srcs.length > 1 || oldHeaders[srcs[0]] !== spec.name || srcs[0] !== targetPos) {
        layoutChanged = true;
        if (srcs.length > 1 || oldHeaders[srcs[0]] !== spec.name) {
          cleanedColumns.push(`${srcs.map(i => oldHeaders[i]).join(' + ')} -> ${spec.name}`);
        } else {
          cleanedColumns.push(`Reordered ${spec.name}`);
        }
      }
    }
  });

  const targetColCount = baseIndices.length + canonicalSpecs.length + extraTrailingIndices.length;
  if (extraTrailingIndices.length > 0 || oldColCount !== targetColCount) {
    layoutChanged = true;
  }

  // Build normalized trailing block from cleapssStartIdx onward (headers + row values)
  const tailSpecs = canonicalSpecs.map(s => ({ type: 'canonical', spec: s }))
    .concat(extraTrailingIndices.map(idx => ({ type: 'extra', origIdx: idx, name: oldHeaders[idx] })));

  const tailGrid = [];
  const tailHeaders = tailSpecs.map(t => t.type === 'canonical' ? t.spec.name : t.name);
  tailGrid.push(tailHeaders);

  let rowsUpdated = 0;
  for (let r = 1; r < lastRow; r++) {
    const newTailRow = [];
    let rowDataChanged = false;
    for (let tIdx = 0; tIdx < tailSpecs.length; tIdx++) {
      const entry = tailSpecs[tIdx];
      let val = '';
      if (entry.type === 'canonical') {
        const srcs = matchedIndicesByKey[entry.spec.key];
        let picked = '';
        for (let s = 0; s < srcs.length; s++) {
          const candidate = values[r][srcs[s]];
          const strCand = String(candidate == null ? '' : candidate).trim();
          if (strCand !== '' && strCand !== '-') {
            picked = candidate;
            break;
          }
        }
        val = (picked !== '' && picked != null) ? picked : '-';
      } else {
        val = values[r][entry.origIdx] === undefined ? '' : values[r][entry.origIdx];
      }
      newTailRow.push(val);

      const targetColAbs = cleapssStartIdx + tIdx;
      const oldAtPos = targetColAbs < oldColCount ? values[r][targetColAbs] : undefined;
      if (String(oldAtPos == null ? '' : oldAtPos) !== String(val == null ? '' : val)) {
        rowDataChanged = true;
      }
    }
    if (rowDataChanged) rowsUpdated++;
    tailGrid.push(newTailRow);
  }

  const maxRow = Math.max(500, lastRow + 200);
  const startColOneBased = cleapssStartIdx + 1;
  const maxWidthToClean = Math.max(tailSpecs.length, oldColCount - cleapssStartIdx);

  if (layoutChanged || rowsUpdated > 0) {
    if (maxWidthToClean > 0) {
      const clearEndLetter = indexToColumnLetter_(cleapssStartIdx + maxWidthToClean);
      const startLetter = indexToColumnLetter_(startColOneBased);
      invSheet.getRange(`${startLetter}1:${clearEndLetter}${maxRow}`).clearDataValidations();
    }

    if (tailSpecs.length > 0) {
      invSheet.getRange(1, startColOneBased, lastRow, tailSpecs.length).setValues(tailGrid);
      invSheet.getRange(1, startColOneBased, 1, tailSpecs.length).setFontWeight('bold');
    }

    if (oldColCount > targetColCount) {
      const excessCount = oldColCount - targetColCount;
      if (typeof invSheet.deleteColumns === 'function') {
        invSheet.deleteColumns(targetColCount + 1, excessCount);
      } else if (typeof invSheet.deleteColumn === 'function') {
        for (let dc = oldColCount; dc > targetColCount; dc--) {
          invSheet.deleteColumn(dc);
        }
      } else {
        const cleanGrid = Array.from({ length: lastRow }, () => Array(excessCount).fill(''));
        invSheet.getRange(1, targetColCount + 1, lastRow, excessCount).setValues(cleanGrid);
      }
    }
  }

  const unitRule = SpreadsheetApp.newDataValidation().requireValueInList(['M', '% w/v', '% v/v', '-'], true).setAllowInvalid(true).build();
  const gradeRule = SpreadsheetApp.newDataValidation().requireValueInList(['10', '11', '12', 'TT', '-'], true).setAllowInvalid(true).build();
  const maxUnitColLet = indexToColumnLetter_(cleapssStartIdx + 4);
  const stockUnitColLet = indexToColumnLetter_(cleapssStartIdx + 6);
  const minGradeColLet = indexToColumnLetter_(cleapssStartIdx + 7);
  invSheet.getRange(`${maxUnitColLet}2:${maxUnitColLet}${maxRow}`).setDataValidation(unitRule);
  invSheet.getRange(`${stockUnitColLet}2:${stockUnitColLet}${maxRow}`).setDataValidation(unitRule);
  invSheet.getRange(`${minGradeColLet}2:${minGradeColLet}${maxRow}`).setDataValidation(gradeRule);

  SpreadsheetApp.flush();
  return { addedColumns: addedColumns, cleanedColumns: cleanedColumns, rowsUpdated: rowsUpdated };
}

/**
 * Parses a CLEAPSS standard year string (e.g. 'Y7', 'Y9', '(Y9)', 'Y12', '(Y12)', 'Y13', 'TT')
 * into MUIDS Min Grade ('10', '11', '12', 'TT'), or null if blank / '-' / unrecognized.
 * Mapping: UK Y7–Y9 -> MUIDS G10 ('10'), UK Y10–Y12 -> MUIDS G11 ('11'), UK Y13 -> MUIDS G12 ('12'), TT -> 'TT'.
 */
function parseCleapssYearToMinGrade_(rawVal) {
  const s = String(rawVal == null ? '' : rawVal).trim().toUpperCase();
  if (!s || s === '-' || s === 'N/A' || s === 'NONE') return null;
  const cleaned = s.replace(/[()]/g, '').replace(/\s+/g, '');
  if (cleaned === 'TT' || cleaned === 'TALT' || cleaned === 'TEACHER' || cleaned === 'TECH') {
    return 'TT';
  }
  const yMatch = cleaned.match(/^Y(\d+)$/);
  if (yMatch) {
    const yr = Number(yMatch[1]);
    if (yr <= 9) return '10';
    if (yr <= 12) return '11';
    return '12';
  }
  const gMatch = cleaned.match(/^G?(10|11|12)$/);
  if (gMatch) return gMatch[1];
  return null;
}

/**
 * Converts CLEAPSS Year values in Lab Inventory Column N (or header-matched CLEAPSS Year column)
 * into MUIDS Min Grade values ('10', '11', '12', 'TT') in Column M ('Min Grade').
 * Rows with blank or '-' in Column N are skipped so existing Min Grade values are preserved.
 */
function convertCleapssYearToMinGrade_() {
  const ss = getStudentSS_();
  const invSheet = ss.getSheetByName('Lab Inventory');
  if (!invSheet) throw new Error('Lab Inventory sheet not found in Student Spreadsheet.');

  const values = invSheet.getDataRange().getValues();
  if (values.length < 2) return { updatedCount: 0, unchangedCount: 0, skippedCount: 0 };

  const headerMap = mapOptionalHeaders_(values[0], {
    minGrade: ['min grade', 'mingrade'],
    cleapssYear: ['cleapss year', 'cleapss standard', 'cleapss', 'year', 'cleapss std']
  });
  const minGradeIdx = headerMap.minGrade >= 0 ? headerMap.minGrade : 12; // Col M
  const cleapssIdx = headerMap.cleapssYear >= 0 ? headerMap.cleapssYear : 13; // Col N

  if (values[0].length <= cleapssIdx) {
    return { updatedCount: 0, unchangedCount: 0, skippedCount: values.length - 1 };
  }

  let updatedCount = 0;
  let unchangedCount = 0;
  let skippedCount = 0;
  const colMValues = [];

  for (let r = 1; r < values.length; r++) {
    const existingGrade = values[r][minGradeIdx] == null ? '' : values[r][minGradeIdx];
    const itemName = String(values[r][0] == null ? '' : values[r][0]).trim();
    if (!itemName) {
      colMValues.push([existingGrade]);
      continue;
    }

    const mapped = parseCleapssYearToMinGrade_(values[r][cleapssIdx]);
    if (!mapped) {
      skippedCount++;
      colMValues.push([existingGrade]);
      continue;
    }

    if (String(existingGrade).trim() !== mapped) {
      updatedCount++;
    } else {
      unchangedCount++;
    }
    colMValues.push([mapped]);
  }

  if (updatedCount > 0 && colMValues.length > 0) {
    invSheet.getRange(2, minGradeIdx + 1, colMValues.length, 1).setValues(colMValues);
    SpreadsheetApp.flush();
  }

  return {
    updatedCount: updatedCount,
    unchangedCount: unchangedCount,
    skippedCount: skippedCount
  };
}

/**
 * Schema migration helper runnable from Sheets menu:
 * 1) Renames Queue!O1 & Logs!K1 to 'Booking Tab URL' and adds/backfills 'Booking Tab' in Queue!Q & Logs!L
 * 2) Does NOT add Tab URL or Booking Tab columns to Student!Schedule
 * 3) Clears Schedule G & H validations and reapplies clean validations
 * 4) Ensures Lab Inventory CLEAPSS columns and Backend!ChemicalPrepLog exist
 */
function restructureSheetsSchema_() {
  const backendSS = getBackendSS_();
  const queueSheet = backendSS.getSheetByName('Queue');
  const logsSheet = backendSS.getSheetByName('Logs');
  let queueUpdated = 0;
  let logsUpdated = 0;

  if (queueSheet) {
    ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);
    const qRows = queueSheet.getDataRange().getValues();
    for (let i = 1; i < qRows.length; i++) {
      const r = qRows[i];
      const bookingId = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
      if (!bookingId) continue;
      const dateStr = formatCellDateIso_(r[QUEUE_COL.IDX.DATE]);
      const period = String(r[QUEUE_COL.IDX.PERIOD] || '').trim();
      const existingTab = String(r[QUEUE_COL.IDX.BOOKING_TAB] || '').trim();
      if (!existingTab && !bookingId.startsWith('BLK-') && dateStr && period) {
        queueSheet.getRange(i + 1, QUEUE_COL.COL.BOOKING_TAB).setValue(formatBookingTabTitle_(dateStr, period));
        queueUpdated++;
      }
    }
  }

  if (logsSheet) {
    ensureBackendHeaders_(logsSheet, BACKEND_LOGS_HEADERS_);
    const lRows = logsSheet.getDataRange().getValues();
    for (let i = 1; i < lRows.length; i++) {
      const r = lRows[i];
      const bookingId = String(r[2] || '').trim();
      if (!bookingId) continue;
      const dateStr = formatCellDateIso_(r[3]);
      const period = String(r[4] || '').trim();
      const existingTab = String(r[11] || '').trim();
      if (!existingTab && !bookingId.startsWith('BLK-') && dateStr && period) {
        logsSheet.getRange(i + 1, 12).setValue(formatBookingTabTitle_(dateStr, period));
        logsUpdated++;
      }
    }
  }

  setupLabInventoryColumns_();
  applyDataValidations_();
  SpreadsheetApp.flush();
  return { queueBackfilled: queueUpdated, logsBackfilled: logsUpdated };
}

function menuRestructureSheets() {
  requireAdminAccess_();
  const res = typeof withScriptLock_ === 'function'
    ? withScriptLock_(15000, function() { return restructureSheetsSchema_(); })
    : restructureSheetsSchema_();
  SpreadsheetApp.getUi().alert(
    `✅ Sheets restructured cleanly:\n` +
    `• Queue & Logs headers migrated to Booking Tab URL + Booking Tab\n` +
    `• Backfilled Booking Tab on ${res.queueBackfilled} Queue row(s) and ${res.logsBackfilled} Log row(s)\n` +
    `• Removed data validations from Student!Schedule cols G & H (no Tab URL added to Student sheets)`
  );
}

// ============================================================================
// OUTBOX ENGINE (Backend!Outbox) — Short-Lock Resilience & Async Doc/Notify
// ============================================================================

/**
 * Auto-creates Backend!Outbox non-destructively with canonical headers.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [optBackendSS]
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function ensureOutboxSheet_(optBackendSS) {
  const backendSS = optBackendSS || getBackendSS_();
  let sheet = backendSS.getSheetByName('Outbox');
  if (!sheet) {
    sheet = backendSS.insertSheet('Outbox');
    sheet.getRange(1, 1, 1, BACKEND_OUTBOX_HEADERS_.length).setValues([BACKEND_OUTBOX_HEADERS_])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
    return sheet;
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, BACKEND_OUTBOX_HEADERS_.length).setValues([BACKEND_OUTBOX_HEADERS_])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
    return sheet;
  }
  const existingCols = sheet.getLastColumn();
  if (existingCols < BACKEND_OUTBOX_HEADERS_.length) {
    const missingCount = BACKEND_OUTBOX_HEADERS_.length - existingCols;
    const missingHeaders = BACKEND_OUTBOX_HEADERS_.slice(existingCols);
    sheet.getRange(1, existingCols + 1, 1, missingCount).setValues([missingHeaders])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    SpreadsheetApp.flush();
  }
  return sheet;
}

/**
 * Generates a compact unique Outbox JobId.
 * @returns {string}
 */
function generateOutboxJobId_() {
  const stamp = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyyMMddHHmmss');
  const rand = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
  return `JOB-${stamp}-${rand}`;
}

/**
 * Enqueues an ID-only asynchronous job into Backend!Outbox (12 columns A–L, Col L = PayloadJson).
 * Coalesces pending/failed DOC_SYNC jobs per bookingId (latest wins) and dedupes on DedupeKey.
 * Caller should hold ScriptLock when called inside a booking mutation.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @param {{ bookingId: string, jobType: string, dedupeKey?: string, payload?: Object|string, payloadJson?: string }} jobSpec
 * @returns {{ jobId: string, coalesced?: boolean, deduplicated?: boolean }}
 */
function enqueueOutboxJob_(backendSS, jobSpec) {
  const bookingId = String((jobSpec && jobSpec.bookingId) || '').trim();
  const jobType = String((jobSpec && jobSpec.jobType) || '').trim().toUpperCase();
  const dedupeKey = String((jobSpec && jobSpec.dedupeKey) || '').trim();
  if (!bookingId || !jobType) {
    throw new Error('VALIDATION_ERROR: Outbox job requires bookingId and jobType');
  }

  let payloadJson = '';
  if (jobSpec && jobSpec.payloadJson !== undefined && jobSpec.payloadJson !== null) {
    payloadJson = typeof jobSpec.payloadJson === 'string' ? jobSpec.payloadJson : JSON.stringify(jobSpec.payloadJson);
  } else if (jobSpec && jobSpec.payload !== undefined && jobSpec.payload !== null) {
    payloadJson = typeof jobSpec.payload === 'string' ? jobSpec.payload : JSON.stringify(jobSpec.payload);
  }

  const sheet = ensureOutboxSheet_(backendSS);
  const nowIso = formatOutboxIsoCell_(new Date().toISOString());
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const readCols = Math.min(sheet.getLastColumn() || OUTBOX_COL.WIDTH, OUTBOX_COL.WIDTH);
    const rows = sheet.getRange(2, 1, lastRow - 1, readCols).getValues();
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i];
      const rStatus = String(r[OUTBOX_COL.IDX.STATUS] || '').trim().toUpperCase();
      const rBookingId = String(r[OUTBOX_COL.IDX.BOOKING_ID] || '').trim();
      const rType = String(r[OUTBOX_COL.IDX.JOB_TYPE] || '').trim().toUpperCase();
      const rDedupe = String(r[OUTBOX_COL.IDX.DEDUPE_KEY] || '').trim();
      const rJobId = String(r[OUTBOX_COL.IDX.JOB_ID] || '').trim();

      if (dedupeKey && rDedupe === dedupeKey && ['PENDING', 'RUNNING', 'DONE'].includes(rStatus)) {
        return { jobId: rJobId, deduplicated: true };
      }
      if (jobType === 'DOC_SYNC' && rType === 'DOC_SYNC' && rBookingId === bookingId && (rStatus === 'PENDING' || rStatus === 'FAILED')) {
        const rowNum = i + 2;
        sheet.getRange(rowNum, OUTBOX_COL.COL.STATUS).setValue('PENDING');
        sheet.getRange(rowNum, OUTBOX_COL.COL.ATTEMPTS).setValue(0);
        sheet.getRange(rowNum, OUTBOX_COL.COL.NEXT_ATTEMPT_AT).setValue(nowIso);
        sheet.getRange(rowNum, OUTBOX_COL.COL.LAST_ERROR).setValue('');
        if (payloadJson) {
          sheet.getRange(rowNum, OUTBOX_COL.COL.PAYLOAD_JSON).setValue(payloadJson);
        }
        try { CacheService.getScriptCache().put('OUTBOX_HAS_WORK', '1', 21600); } catch (cacheErr) {}
        return { jobId: rJobId, coalesced: true };
      }
    }
  }

  const jobId = generateOutboxJobId_();
  sheet.appendRow([
    jobId,
    nowIso,
    bookingId,
    jobType,
    dedupeKey,
    'PENDING',
    0,
    nowIso,
    '',
    '',
    '',
    payloadJson
  ]);
  try { CacheService.getScriptCache().put('OUTBOX_HAS_WORK', '1', 21600); } catch (cacheErr) {}
  return { jobId: jobId };
}

/**
 * Re-reads a Queue row by canonical Booking ID at Outbox drain time.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} queueSheet
 * @param {string} bookingId
 * @returns {Object|null}
 */
function findQueueRowByBookingId_(queueSheet, bookingId) {
  const target = String(bookingId || '').trim();
  if (!queueSheet || !target || queueSheet.getLastRow() < 2) return null;
  const width = getQueueReadWidth_(queueSheet);
  const rows = queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, width).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][QUEUE_COL.IDX.BOOKING_ID] || '').trim() === target) {
      return parseQueueRow_(rows[i], i + 2);
    }
  }
  return null;
}

/**
 * Claims up to maxJobs eligible Outbox rows under ScriptLock (PENDING, due FAILED, or expired/blank RUNNING lease).
 * Coalesces multiple eligible DOC_SYNC rows for the same bookingId so only the latest executes.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @param {number} [maxJobs=10]
 * @param {number} [nowMs]
 * @returns {Array<Object>}
 */
function claimOutboxJobs_(backendSS, maxJobs, nowMs) {
  const limit = Math.max(1, Number(maxJobs) || 10);
  const now = Number(nowMs) || Date.now();
  const nowIso = formatOutboxIsoCell_(new Date(now).toISOString());
  const leaseIso = formatOutboxIsoCell_(new Date(now + OUTBOX_LEASE_MS_).toISOString());
  const sheet = ensureOutboxSheet_(backendSS);
  if (sheet.getLastRow() < 2) return [];

  const readCols = Math.min(sheet.getLastColumn() || OUTBOX_COL.WIDTH, OUTBOX_COL.WIDTH);
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, readCols).getValues();
  const activeDocSyncBookings = new Set();
  const eligible = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const status = String(r[OUTBOX_COL.IDX.STATUS] || '').trim().toUpperCase();
    const rBookingId = String(r[OUTBOX_COL.IDX.BOOKING_ID] || '').trim();
    const rJobType = String(r[OUTBOX_COL.IDX.JOB_TYPE] || '').trim().toUpperCase();
    const nextAtMs = parseOutboxIsoMs_(r[OUTBOX_COL.IDX.NEXT_ATTEMPT_AT]);
    const leaseMs = parseOutboxIsoMs_(r[OUTBOX_COL.IDX.LEASE_UNTIL]);
    if (status === 'RUNNING' && rJobType === 'DOC_SYNC' && rBookingId && Number.isFinite(leaseMs) && leaseMs >= now) {
      activeDocSyncBookings.add(rBookingId);
    }
    const isDue = status === 'PENDING' ||
      (status === 'FAILED' && (!Number.isFinite(nextAtMs) || nextAtMs <= now)) ||
      (status === 'RUNNING' && (!Number.isFinite(leaseMs) || leaseMs <= 0 || leaseMs < now));
    if (!isDue) continue;
    eligible.push({
      rowNum: i + 2,
      jobId: String(r[OUTBOX_COL.IDX.JOB_ID] || '').trim(),
      bookingId: rBookingId,
      jobType: rJobType,
      dedupeKey: String(r[OUTBOX_COL.IDX.DEDUPE_KEY] || '').trim(),
      attempts: Number(r[OUTBOX_COL.IDX.ATTEMPTS] || 0),
      payloadJson: String(r[OUTBOX_COL.IDX.PAYLOAD_JSON] || '').trim()
    });
  }

  // Coalesce multiple eligible DOC_SYNC jobs per bookingId (latest row wins)
  const latestDocSyncRow = {};
  eligible.forEach(j => {
    if (j.jobType === 'DOC_SYNC' && j.bookingId) {
      latestDocSyncRow[j.bookingId] = j.rowNum;
    }
  });

  const claimed = [];
  for (let i = 0; i < eligible.length; i++) {
    const job = eligible[i];
    if (job.jobType === 'DOC_SYNC' && latestDocSyncRow[job.bookingId] !== job.rowNum) {
      sheet.getRange(job.rowNum, OUTBOX_COL.COL.STATUS).setValue('DONE');
      sheet.getRange(job.rowNum, OUTBOX_COL.COL.LEASE_UNTIL).setValue('');
      sheet.getRange(job.rowNum, OUTBOX_COL.COL.LAST_ERROR).setValue('COALESCED');
      sheet.getRange(job.rowNum, OUTBOX_COL.COL.DONE_AT).setValue(nowIso);
      continue;
    }
    // B-02: Prevent concurrent DOC_SYNC workers from overwriting newer state for the same bookingId
    if (job.jobType === 'DOC_SYNC' && job.bookingId && activeDocSyncBookings.has(job.bookingId)) {
      continue;
    }
    if (claimed.length >= limit) break;
    const nextAttempts = job.attempts + 1;
    sheet.getRange(job.rowNum, OUTBOX_COL.COL.STATUS).setValue('RUNNING');
    sheet.getRange(job.rowNum, OUTBOX_COL.COL.ATTEMPTS).setValue(nextAttempts);
    sheet.getRange(job.rowNum, OUTBOX_COL.COL.LEASE_UNTIL).setValue(leaseIso);
    if (job.jobType === 'DOC_SYNC' && job.bookingId) {
      activeDocSyncBookings.add(job.bookingId);
    }
    claimed.push(Object.assign({}, job, { attempts: nextAttempts }));
  }

  if (claimed.length > 0) SpreadsheetApp.flush();
  return claimed;
}

/**
 * Finalizes an executed Outbox job row under ScriptLock (DONE, FAILED with backoff, or DEAD after 6 attempts).
 * Verifies row ownership (JobId === job.jobId, Status === RUNNING, Attempts === job.attempts) to prevent stale worker overwrites.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @param {Object} job
 * @param {{ ok: boolean, error?: string }} outcome
 * @param {number} [nowMs]
 * @returns {{ status: string, isDead: boolean, nextAttemptAt: string, stale?: boolean }}
 */
function finalizeOutboxJob_(backendSS, job, outcome, nowMs) {
  const now = Number(nowMs) || Date.now();
  const nowIso = formatOutboxIsoCell_(new Date(now).toISOString());
  const sheet = ensureOutboxSheet_(backendSS);
  const targetJobId = String((job && job.jobId) || '').trim();
  const lastRow = sheet.getLastRow();
  if (!job || !targetJobId || lastRow < 2) {
    return { status: 'STALE', isDead: false, nextAttemptAt: '', stale: true };
  }

  const readWidth = Math.min(sheet.getLastColumn() || OUTBOX_COL.WIDTH, OUTBOX_COL.WIDTH);
  let targetRowNum = Number(job.rowNum) || 0;
  let curRow = (targetRowNum >= 2 && targetRowNum <= lastRow)
    ? (sheet.getRange(targetRowNum, 1, 1, readWidth).getValues()[0] || [])
    : [];
  let curJobId = String(curRow[OUTBOX_COL.IDX.JOB_ID] || '').trim();

  // Recover from row shifts caused by earlier row deletions by re-locating job.jobId under lock.
  if (curJobId !== targetJobId) {
    const idCol = sheet.getRange(2, OUTBOX_COL.COL.JOB_ID, lastRow - 1, 1).getValues();
    let relocatedRow = 0;
    for (let i = 0; i < idCol.length; i++) {
      if (String(idCol[i][0] || '').trim() === targetJobId) {
        relocatedRow = i + 2;
        break;
      }
    }
    if (!relocatedRow) {
      Logger.log(`[Outbox] Stale worker finalize skipped for ${targetJobId} (not found; original row ${job.rowNum}).`);
      return { status: 'STALE', isDead: false, nextAttemptAt: '', stale: true };
    }
    targetRowNum = relocatedRow;
    curRow = sheet.getRange(targetRowNum, 1, 1, readWidth).getValues()[0] || [];
    curJobId = String(curRow[OUTBOX_COL.IDX.JOB_ID] || '').trim();
  }

  const curStatus = String(curRow[OUTBOX_COL.IDX.STATUS] || '').trim().toUpperCase();
  const curAttempts = Number(curRow[OUTBOX_COL.IDX.ATTEMPTS] || 0);
  if (curJobId !== targetJobId || curStatus !== 'RUNNING' || curAttempts !== Number(job.attempts || 0)) {
    Logger.log(`[Outbox] Stale worker finalize skipped for ${targetJobId} at row ${targetRowNum} (found ${curJobId}/${curStatus}/att=${curAttempts}).`);
    return { status: 'STALE', isDead: false, nextAttemptAt: '', stale: true };
  }

  if (outcome && outcome.ok) {
    sheet.getRange(targetRowNum, OUTBOX_COL.COL.STATUS).setValue('DONE');
    sheet.getRange(targetRowNum, OUTBOX_COL.COL.LEASE_UNTIL).setValue('');
    sheet.getRange(targetRowNum, OUTBOX_COL.COL.LAST_ERROR).setValue('');
    sheet.getRange(targetRowNum, OUTBOX_COL.COL.DONE_AT).setValue(nowIso);
    SpreadsheetApp.flush();
    return { status: 'DONE', isDead: false, nextAttemptAt: '' };
  }

  const errText = sanitizeFormulaCell_(String((outcome && outcome.error) || 'Unknown outbox error').slice(0, 500));
  if (job.attempts >= OUTBOX_MAX_ATTEMPTS_) {
    sheet.getRange(targetRowNum, OUTBOX_COL.COL.STATUS).setValue('DEAD');
    sheet.getRange(targetRowNum, OUTBOX_COL.COL.LEASE_UNTIL).setValue('');
    sheet.getRange(targetRowNum, OUTBOX_COL.COL.NEXT_ATTEMPT_AT).setValue('');
    sheet.getRange(targetRowNum, OUTBOX_COL.COL.LAST_ERROR).setValue(errText);
    SpreadsheetApp.flush();
    return { status: 'DEAD', isDead: true, nextAttemptAt: '' };
  }

  const backoffIdx = Math.min(Math.max(0, job.attempts - 1), OUTBOX_BACKOFF_MINUTES_.length - 1);
  const backoffMin = OUTBOX_BACKOFF_MINUTES_[backoffIdx];
  const rawNextIso = new Date(now + backoffMin * 60000).toISOString();
  const nextIso = formatOutboxIsoCell_(rawNextIso);
  sheet.getRange(targetRowNum, OUTBOX_COL.COL.STATUS).setValue('FAILED');
  sheet.getRange(targetRowNum, OUTBOX_COL.COL.LEASE_UNTIL).setValue('');
  sheet.getRange(targetRowNum, OUTBOX_COL.COL.NEXT_ATTEMPT_AT).setValue(nextIso);
  sheet.getRange(targetRowNum, OUTBOX_COL.COL.LAST_ERROR).setValue(errText);
  SpreadsheetApp.flush();
  return { status: 'FAILED', isDead: false, nextAttemptAt: rawNextIso };
}

/**
 * Executes a single claimed Outbox job OUTSIDE ScriptLock.
 * Handlers re-read the Queue row by BookingId at drain time.
 * @param {Object} job
 */
function executeOutboxJob_(job) {
  const backendSS = getBackendSS_();
  const queueSheet = backendSS.getSheetByName('Queue');
  const rec = findQueueRowByBookingId_(queueSheet, job.bookingId);
  if (!rec) {
    throw new Error(`OUTBOX_BOOKING_NOT_FOUND: Booking ${job.bookingId} not found in Queue`);
  }

  const jobPayload = parseJsonSafe_(job.payloadJson, {}) || {};
  const jobType = String(job.jobType || '').toUpperCase();
  if (jobType === 'DOC_CREATE') {
    // If tab already exists in docUrl (?tab=), avoid duplicate tab creation and run DOC_SYNC instead
    if (rec.docUrl && /[?&]tab=/.test(rec.docUrl)) {
      try {
        syncBookingDocTab_(rec.docUrl, {
          bookingId: rec.bookingId,
          requireTabId: true,
          reviewUpdates: {
            status: rec.status,
            labRoom: rec.labRoom,
            supervisor: rec.supervisor,
            feedback: rec.feedback
          },
          equipment: rec.equipment,
          chemicals: rec.chemicals,
          clarRounds: rec.clarificationLog,
          wasteDisposal: rec.wasteDisposal,
          riskAssessment: rec.riskAssessment
        });
        withScriptLock_(10000, () => {
          const fresh = findQueueRowByBookingId_(backendSS.getSheetByName('Queue'), rec.bookingId);
          if (fresh) {
            backendSS.getSheetByName('Queue').getRange(fresh.rowNum, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:OK');
            SpreadsheetApp.flush();
          }
        });
      } catch (syncErr) {
        withScriptLock_(10000, () => {
          const fresh = findQueueRowByBookingId_(backendSS.getSheetByName('Queue'), rec.bookingId);
          if (fresh) {
            backendSS.getSheetByName('Queue').getRange(fresh.rowNum, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:FAILED');
            SpreadsheetApp.flush();
          }
        });
        throw syncErr;
      }
      return;
    }

    let baseDocUrl = rec.docUrl;
    if (!baseDocUrl && typeof readProjectsTable_ === 'function') {
      const table = readProjectsTable_({ includeInactive: true });
      const proj = (table && table.rows || []).find(p =>
        (rec.projectId && p.projectId === rec.projectId) ||
        rec.projectName.startsWith(`${p.projectId}:`) ||
        rec.projectName === p.projectName
      );
      if (proj && proj.docUrl) baseDocUrl = proj.docUrl;
    }
    let createdNewTabUrl = '';
    try {
      const docResult = appendBookingTabToProjectDoc_(rec.bookingId, {
        projectId: rec.projectId,
        projectName: rec.projectName.replace(/^[^:]+:\s*/, ''),
        grade: rec.grade,
        members: rec.members,
        memberEmails: rec.memberEmails,
        teacher: rec.teacher,
        docUrl: baseDocUrl,
        date: rec.date,
        period: rec.period,
        labRoom: rec.labRoom,
        equipment: rec.equipment,
        chemicals: rec.chemicals,
        procedure: rec.procedure,
        wasteDisposal: rec.wasteDisposal,
        notes: rec.notes,
        riskAssessment: rec.riskAssessment
      });
      const deepLinkedDocUrl = typeof docResult === 'string' ? docResult : String(docResult.docUrl || '').trim();
      const tabTitle = typeof docResult === 'string' ? formatBookingTabTitle_(rec.date, rec.period) : String(docResult.tabTitle || rec.tabTitle || '').trim();
      const parsedCreated = (typeof extractDocAndTabIdFromUrl_ === 'function')
        ? extractDocAndTabIdFromUrl_(deepLinkedDocUrl || baseDocUrl)
        : { docId: '' };
      const allowedDocId = String(parsedCreated.docId || '').trim();
      if (deepLinkedDocUrl && !(docResult && docResult.reused)) {
        createdNewTabUrl = deepLinkedDocUrl;
      }
      let freshAfterCreate = null;
      let queueUpdated = false;
      withScriptLock_(10000, () => {
        const fresh = findQueueRowByBookingId_(backendSS.getSheetByName('Queue'), rec.bookingId);
        if (fresh) {
          const qSheet = backendSS.getSheetByName('Queue');
          qSheet.getRange(fresh.rowNum, QUEUE_COL.COL.BOOKING_TAB_URL).setValue(deepLinkedDocUrl);
          if (tabTitle) qSheet.getRange(fresh.rowNum, QUEUE_COL.COL.BOOKING_TAB).setValue(tabTitle);
          qSheet.getRange(fresh.rowNum, QUEUE_COL.COL.SYNC_STATUS).setValue(deepLinkedDocUrl ? 'DOC:OK' : 'DOC:FAILED');
          SpreadsheetApp.flush();
          freshAfterCreate = fresh;
          queueUpdated = true;
        }
      });
      if (!queueUpdated) {
        throw new Error(`OUTBOX_BOOKING_NOT_FOUND: Booking ${rec.bookingId} disappeared before Queue write-back.`);
      }
      // Queue write-back succeeded; clear orphan cleanup tracker so the linked tab is preserved.
      createdNewTabUrl = '';
      // If staff reviewed/changed status OR booking was edited (updatedAt changed) while DOC_CREATE was in-flight,
      // immediately re-sync fresh post-edit data onto the newly created tab so it never locks in stale pre-edit state.
      const editedInFlight = Boolean(
        freshAfterCreate &&
        rec.updatedAt &&
        freshAfterCreate.updatedAt &&
        String(freshAfterCreate.updatedAt) !== String(rec.updatedAt)
      );
      if (deepLinkedDocUrl && freshAfterCreate && ((freshAfterCreate.status && freshAfterCreate.status !== 'PENDING') || editedInFlight)) {
        syncBookingDocTab_(deepLinkedDocUrl, {
          bookingId: freshAfterCreate.bookingId,
          requireTabId: true,
          reviewUpdates: {
            status: freshAfterCreate.status,
            labRoom: freshAfterCreate.labRoom,
            supervisor: freshAfterCreate.supervisor,
            feedback: freshAfterCreate.feedback
          },
          equipment: freshAfterCreate.equipment,
          chemicals: freshAfterCreate.chemicals,
          procedure: freshAfterCreate.procedure,
          notes: freshAfterCreate.notes,
          clarRounds: freshAfterCreate.clarificationLog,
          wasteDisposal: freshAfterCreate.wasteDisposal,
          riskAssessment: freshAfterCreate.riskAssessment
        });
      }
    } catch (docErr) {
      if (createdNewTabUrl && typeof deleteDocTabsByUrls_ === 'function') {
        try {
          const parsedCleanup = (typeof extractDocAndTabIdFromUrl_ === 'function')
            ? extractDocAndTabIdFromUrl_(createdNewTabUrl)
            : { docId: '' };
          deleteDocTabsByUrls_([createdNewTabUrl], parsedCleanup.docId || '');
        } catch (cleanupErr) {
          Logger.log('[Outbox] Orphan Doc tab cleanup warning: ' + cleanupErr.message);
        }
      }
      withScriptLock_(10000, () => {
        const fresh = findQueueRowByBookingId_(backendSS.getSheetByName('Queue'), rec.bookingId);
        if (fresh) {
          backendSS.getSheetByName('Queue').getRange(fresh.rowNum, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:FAILED');
          SpreadsheetApp.flush();
        }
      });
      throw docErr;
    }
    return;
  }

  if (jobType === 'DOC_SYNC') {
    if (!rec.docUrl) {
      throw new Error(`DOC_PENDING_CREATE: Booking ${rec.bookingId} has no docUrl yet; retry after DOC_CREATE`);
    }
    try {
      syncBookingDocTab_(rec.docUrl, {
        bookingId: rec.bookingId,
        requireTabId: true,
        reviewUpdates: {
          status: rec.status,
          labRoom: rec.labRoom,
          supervisor: rec.supervisor,
          feedback: rec.feedback
        },
        equipment: rec.equipment,
        chemicals: rec.chemicals,
        clarRounds: rec.clarificationLog,
        wasteDisposal: rec.wasteDisposal,
        riskAssessment: rec.riskAssessment
      });
      withScriptLock_(10000, () => {
        const fresh = findQueueRowByBookingId_(backendSS.getSheetByName('Queue'), rec.bookingId);
        if (fresh) {
          backendSS.getSheetByName('Queue').getRange(fresh.rowNum, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:OK');
          SpreadsheetApp.flush();
        }
      });
    } catch (syncErr) {
      withScriptLock_(10000, () => {
        const fresh = findQueueRowByBookingId_(backendSS.getSheetByName('Queue'), rec.bookingId);
        if (fresh) {
          backendSS.getSheetByName('Queue').getRange(fresh.rowNum, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:FAILED');
          SpreadsheetApp.flush();
        }
      });
      throw syncErr;
    }
    return;
  }

  if (jobType === 'NOTIFY_DECISION' || jobType === 'NOTIFY_DIFF' || jobType === 'NOTIFY_CLARIFY' || jobType === 'NOTIFY_CALENDAR_IMPACT') {
    const dedupeKey = job.dedupeKey || `${rec.bookingId}|${rec.status}|${rec.revision}`;
    if (typeof hasEmailSentMarker_ === 'function' && hasEmailSentMarker_(dedupeKey)) {
      return;
    }
    if (typeof checkMailAppQuota_ === 'function') {
      checkMailAppQuota_(1);
    }
    if (jobType === 'NOTIFY_CALENDAR_IMPACT') {
      if (typeof dispatchCalendarImpactEmail_ === 'function') {
        const impactReason = String(jobPayload.impactReason || 'Academic calendar schedule updated').trim() || 'Academic calendar schedule updated';
        dispatchCalendarImpactEmail_({
          bookingId: rec.bookingId,
          projectName: rec.projectName,
          memberEmails: rec.memberEmails,
          teacher: rec.teacher,
          dateStr: rec.date,
          period: rec.period,
          labRoom: rec.labRoom,
          supervisor: rec.supervisor,
          impactReason: impactReason,
          throwOnError: true
        });
      }
    } else if (jobType === 'NOTIFY_DECISION') {
      dispatchBookingDecisionNotification_({
        bookingId: rec.bookingId,
        projectName: rec.projectName,
        members: rec.members,
        memberEmails: rec.memberEmails,
        teacher: rec.teacher,
        dateStr: rec.date,
        period: rec.period,
        tabTitle: rec.tabTitle,
        status: jobPayload.status || rec.status,
        labRoom: rec.labRoom,
        supervisor: rec.supervisor,
        prepAssignee: jobPayload.prepAssignee || '',
        actionTimestamp: jobPayload.actionTimestamp || '',
        feedback: rec.feedback,
        docUrl: rec.docUrl,
        equipment: rec.equipment,
        chemicals: rec.chemicals,
        clarificationItems: jobPayload.clarificationItems || ((rec.clarificationLog && rec.clarificationLog.length > 0)
          ? rec.clarificationLog[rec.clarificationLog.length - 1].items
          : []),
        cancelledByStudent: Boolean(jobPayload.cancelledByStudent),
        actorEmail: jobPayload.actorEmail || '',
        skipChat: true,
        throwOnError: true
      });
    } else if (jobType === 'NOTIFY_CLARIFY') {
      const latestRound = (rec.clarificationLog && rec.clarificationLog.length > 0)
        ? rec.clarificationLog[rec.clarificationLog.length - 1]
        : {};
      dispatchStudentClarificationEmail_({
        bookingId: rec.bookingId,
        projectName: rec.projectName,
        members: rec.members,
        dateStr: rec.date,
        period: rec.period,
        tabTitle: rec.tabTitle,
        supervisor: rec.supervisor,
        actorEmail: latestRound.answeredBy || '',
        clarificationNote: latestRound.generalAnswer || '',
        itemAnswers: latestRound.answers || [],
        docUrl: rec.docUrl,
        skipChat: true,
        throwOnError: true
      });
    } else if (jobType === 'NOTIFY_DIFF') {
      const structuredChanges = Array.isArray(jobPayload.changes) && jobPayload.changes.length > 0
        ? jobPayload.changes
        : [{ label: 'Booking Details', fromVal: 'Previous', toVal: 'Updated' }];
      dispatchBookingEditDiffEmail_({
        bookingId: rec.bookingId,
        projectName: rec.projectName,
        members: rec.members,
        memberEmails: rec.memberEmails,
        teacher: rec.teacher,
        dateStr: rec.date,
        period: rec.period,
        tabTitle: rec.tabTitle,
        status: rec.status,
        labRoom: rec.labRoom,
        supervisor: rec.supervisor,
        feedback: rec.feedback,
        docUrl: rec.docUrl,
        equipment: rec.equipment,
        chemicals: rec.chemicals,
        changes: structuredChanges,
        editedBy: jobPayload.editedBy || '',
        actorEmail: jobPayload.actorEmail || '',
        skipChat: true,
        throwOnError: true
      });
    }
    if (typeof writeEmailSentMarker_ === 'function') {
      writeEmailSentMarker_(dedupeKey);
    }
    return;
  }

  if (jobType === 'CHAT_SUBMIT') {
    dispatchStudentSubmissionChat_({
      bookingId: rec.bookingId,
      docUrl: rec.docUrl,
      dateStr: rec.date,
      period: rec.period,
      tabTitle: rec.tabTitle,
      projectName: rec.projectName,
      grade: rec.grade,
      members: rec.members,
      teacher: rec.teacher,
      actorEmail: '',
      equipment: rec.equipment,
      chemicals: rec.chemicals,
      throwOnError: true,
      skipIfUnconfigured: true
    });
    return;
  }

  if (jobType === 'CHAT_BLOCK') {
    dispatchLabClassBlockedChat_({
      bookingId: rec.bookingId,
      classTitle: rec.projectName,
      subject: rec.subject,
      labRoom: rec.labRoom,
      supervisor: rec.supervisor,
      remark: rec.feedback,
      slots: [{ date: rec.date, period: rec.period, openSlots: rec.openSlots || 0 }],
      equipment: rec.equipment,
      throwOnError: true,
      skipIfUnconfigured: true
    });
    return;
  }

  if (jobType === 'CHAT_DECISION') {
    const cfg = getConfigMap_();
    const spaceKey = jobPayload.cancelledByStudent ? 'CANCELLED' : (jobPayload.status || rec.status);
    sendTaltGoogleChatCard_(buildSpaceStatusCardOpts_(spaceKey, {
      bookingId: rec.bookingId,
      tabTitle: rec.tabTitle,
      dateStr: rec.date,
      period: rec.period,
      projectName: rec.projectName,
      members: rec.members,
      labRoom: rec.labRoom,
      supervisor: rec.supervisor,
      prepAssignee: jobPayload.prepAssignee || '',
      actionTimestamp: jobPayload.actionTimestamp || '',
      feedback: rec.feedback,
      docUrl: rec.docUrl,
      equipment: rec.equipment,
      chemicals: rec.chemicals,
      clarificationItems: jobPayload.clarificationItems || null,
      cancelledByStudent: Boolean(jobPayload.cancelledByStudent),
      actorEmail: jobPayload.actorEmail || ''
    }, cfg), cfg);
    return;
  }

  if (jobType === 'CHAT_CLARIFY') {
    const latestRound = (rec.clarificationLog && rec.clarificationLog.length > 0)
      ? rec.clarificationLog[rec.clarificationLog.length - 1]
      : {};
    const cfg = getConfigMap_();
    sendTaltGoogleChatCard_(buildSpaceStatusCardOpts_('CLARIFY_ANSWERED', {
      bookingId: rec.bookingId,
      tabTitle: rec.tabTitle,
      dateStr: rec.date,
      period: rec.period,
      projectName: rec.projectName,
      members: rec.members,
      supervisor: rec.supervisor,
      actorEmail: latestRound.answeredBy || '',
      clarificationNote: latestRound.generalAnswer || '',
      itemAnswers: latestRound.answers || [],
      docUrl: rec.docUrl
    }, cfg), cfg);
    return;
  }

  if (jobType === 'CHAT_DIFF') {
    const structuredChanges = Array.isArray(jobPayload.changes) && jobPayload.changes.length > 0
      ? jobPayload.changes
      : [{ label: 'Booking Details', fromVal: 'Previous', toVal: 'Updated' }];
    dispatchBookingEditDiffChat_({
      bookingId: rec.bookingId,
      docUrl: rec.docUrl,
      dateStr: rec.date,
      period: rec.period,
      tabTitle: rec.tabTitle,
      projectName: rec.projectName,
      members: rec.members,
      labRoom: rec.labRoom,
      supervisor: rec.supervisor,
      changes: structuredChanges,
      equipment: rec.equipment,
      chemicals: rec.chemicals,
      editedBy: jobPayload.editedBy || '',
      actorEmail: jobPayload.actorEmail || '',
      throwOnError: true,
      skipIfUnconfigured: true
    });
  }
}

/**
 * Internal Outbox drain runner (private — not directly callable via google.script.run).
 * Claims under short ScriptLock, executes outside lock, and finalizes status under short lock.
 * @param {number} [maxJobs=10]
 * @returns {{ processed: number, done: number, failed: number, dead: number }}
 */
function drainOutbox_(maxJobs) {
  const safeMax = (typeof maxJobs === 'number' && Number.isFinite(maxJobs))
    ? Math.max(1, Math.min(10, Math.floor(maxJobs)))
    : 10;
  const startedAt = Date.now();
  const maxRuntimeMs = 240000; // 4-minute soft budget inside 6-minute GAS execution cap
  const backendSS = getBackendSS_();
  const claimed = withScriptLock_(10000, () => claimOutboxJobs_(backendSS, safeMax, Date.now()));
  const summary = { processed: 0, done: 0, failed: 0, dead: 0 };

  for (let i = 0; i < claimed.length; i++) {
    if (Date.now() - startedAt > maxRuntimeMs) break;
    const job = claimed[i];
    let outcome = { ok: true };
    try {
      executeOutboxJob_(job);
    } catch (err) {
      outcome = { ok: false, error: String((err && err.message) || err || 'Outbox execution error') };
      Logger.log(`[Outbox] Job ${job.jobId} (${job.jobType} ${job.bookingId}) failed attempt ${job.attempts}: ${outcome.error}`);
    }

    let fin = null;
    try {
      fin = withScriptLock_(10000, () => finalizeOutboxJob_(backendSS, job, outcome, Date.now()));
    } catch (finErr) {
      Logger.log(`[Outbox] Finalize lock/write failed for job ${job.jobId}: ${finErr && finErr.message ? finErr.message : finErr}`);
      summary.failed++;
      continue;
    }
    summary.processed++;
    if (fin.status === 'DONE') summary.done++;
    else if (fin.status === 'DEAD') {
      summary.dead++;
      if (typeof dispatchOutboxDeadJobAlert_ === 'function') {
        try { dispatchOutboxDeadJobAlert_(job, outcome.error); } catch (alertErr) {}
      }
    } else {
      summary.failed++;
    }
  }
  if (claimed.length === 0) {
    try { CacheService.getScriptCache().remove('OUTBOX_HAS_WORK'); } catch (cacheErr) {}
  }
  return summary;
}

/**
 * 5-minute managed trigger entrypoint: clamps batch size <= 10, ignores non-numeric trigger objects,
 * short-circuits idle ticks when OUTBOX_HAS_WORK cache flag is absent,
 * and enforces a 30s ScriptCache throttle against browser console spam.
 * @param {number} [maxJobs=10]
 * @returns {{ processed: number, done: number, failed: number, dead: number, throttled?: boolean, idle?: boolean }}
 */
function drainOutbox(maxJobs) {
  requireTriggerOrStaffCaller_();
  const safeMax = (typeof maxJobs === 'number' && Number.isFinite(maxJobs))
    ? Math.max(1, Math.min(10, Math.floor(maxJobs)))
    : 10;
  try {
    const cache = CacheService.getScriptCache();
    const throttleKey = 'THROTTLE_DRAIN_OUTBOX';
    if (cache && cache.get(throttleKey)) {
      return { processed: 0, done: 0, failed: 0, dead: 0, throttled: true };
    }
    if (cache) cache.put(throttleKey, '1', 30);
    if (cache && !cache.get('OUTBOX_HAS_WORK')) {
      return { processed: 0, done: 0, failed: 0, dead: 0, idle: true };
    }
  } catch (e) {}
  return drainOutbox_(safeMax);
}

/**
 * Prunes DONE Outbox rows older than maxAgeDays (default 14 days).
 * Preserves recent DONE, PENDING, FAILED, RUNNING, and DEAD rows.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @param {number} [maxAgeDays=14]
 * @returns {number} count of pruned rows
 */
function pruneDoneOutboxRows_(backendSS, maxAgeDays) {
  const sheet = ensureOutboxSheet_(backendSS);
  if (!sheet || sheet.getLastRow() < 2) return 0;
  const cutoffMs = Date.now() - Math.max(1, Number(maxAgeDays) || 14) * 24 * 60 * 60 * 1000;
  const readCols = Math.min(sheet.getLastColumn() || OUTBOX_COL.WIDTH, OUTBOX_COL.WIDTH);
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, readCols).getValues();
  let pruned = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const status = String(rows[i][OUTBOX_COL.IDX.STATUS] || '').trim().toUpperCase();
    if (status !== 'DONE') continue;
    const doneMs = parseOutboxIsoMs_(rows[i][OUTBOX_COL.IDX.DONE_AT]) || parseOutboxIsoMs_(rows[i][OUTBOX_COL.IDX.CREATED_AT]);
    if (Number.isFinite(doneMs) && doneMs > 0 && doneMs < cutoffMs) {
      sheet.deleteRow(i + 2);
      pruned++;
    }
  }
  return pruned;
}

/**
 * Nightly orphan-tab / failed-sync reconciliation job (registered in setupTriggers_).
 * Ignores untrusted external arguments, enforces caller guard & 30s ScriptCache throttle.
 * Re-enqueues DOC_CREATE or DOC_SYNC for active bookings stuck in DOC:FAILED / stale DOC:PENDING / missing tab.
 * Also prunes DONE Outbox rows older than 14 days.
 * @returns {{ scanned: number, requeued: number, pruned?: number, throttled?: boolean }}
 */
function reconcileOrphanDocTabs() {
  requireTriggerOrStaffCaller_();
  try {
    const cache = CacheService.getScriptCache();
    const throttleKey = 'THROTTLE_RECONCILE_ORPHAN_DOCS';
    if (cache && cache.get(throttleKey)) {
      return { scanned: 0, requeued: 0, throttled: true };
    }
    if (cache) cache.put(throttleKey, '1', 30);
  } catch (e) {}
  const backendSS = getBackendSS_();
  let pruned = 0;
  try {
    pruned = withScriptLock_(10000, () => pruneDoneOutboxRows_(backendSS, 14));
  } catch (pruneErr) {
    Logger.log('[reconcileOrphanDocTabs] Outbox prune warning: ' + (pruneErr && pruneErr.message ? pruneErr.message : pruneErr));
  }
  const queueSheet = backendSS.getSheetByName('Queue');
  if (!queueSheet || queueSheet.getLastRow() < 2) return { scanned: 0, requeued: 0, pruned: pruned };

  const staleThresholdMs = Date.now() - 10 * 60 * 1000;
  let scanned = 0;
  let requeued = 0;

  withScriptLock_(15000, () => {
    const width = getQueueReadWidth_(queueSheet);
    const rows = queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, width).getValues();
    rows.forEach((r, idx) => {
      const rec = parseQueueRow_(r, idx + 2);
      if (!rec.bookingId || isLabClassBlock_(rec)) return;
      if (rec.status === 'REJECTED' || rec.status === 'EXPIRED') return;
      scanned++;
      const syncSt = String(rec.syncStatus || '').toUpperCase();
      const tsMs = r[QUEUE_COL.IDX.TIMESTAMP] ? new Date(r[QUEUE_COL.IDX.TIMESTAMP]).getTime() : 0;
      const isStalePending = syncSt === 'DOC:PENDING' && (!Number.isFinite(tsMs) || tsMs < staleThresholdMs);
      const resolvedTab = (typeof resolveDocTabId_ === 'function')
        ? resolveDocTabId_(rec.docUrl, rec.bookingId)
        : { tabId: '' };
      const hasTabId = Boolean(resolvedTab && resolvedTab.tabId);
      if (syncSt === 'DOC:FAILED' || isStalePending || !rec.docUrl || !hasTabId) {
        const jobType = (!rec.docUrl || !hasTabId) ? 'DOC_CREATE' : 'DOC_SYNC';
        enqueueOutboxJob_(backendSS, {
          bookingId: rec.bookingId,
          jobType: jobType,
          dedupeKey: `RECONCILE:${rec.bookingId}:${jobType}:${Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd')}`
        });
        requeued++;
      }
    });
    if (requeued > 0) SpreadsheetApp.flush();
  });

  if (requeued > 0) {
    recordUsageStat_('OUTBOX_RECONCILE', 'OrphanDocCheck', `Requeued ${requeued} of ${scanned} active bookings`, 'System', 'trigger');
  }
  return { scanned: scanned, requeued: requeued };
}

/**
 * Redacts sensitive keys (PINs, tokens, secrets, webhooks) before writing JSON to StaffActivityAudit.
 * @param {*} obj
 * @returns {*}
 */
function redactAuditSensitiveFields_(obj) {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(item => redactAuditSensitiveFields_(item));
  const out = {};
  const sensitiveRe = /(pin|token|secret|password|webhook|auth)/i;
  Object.keys(obj).forEach(k => {
    if (sensitiveRe.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactAuditSensitiveFields_(obj[k]);
    }
  });
  return out;
}

/**
 * Ensures Backend!StaffActivityAudit exists with canonical 6-column headers (v3.6.0).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [optBackendSS]
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function ensureStaffActivityAuditSheet_(optBackendSS) {
  const backendSS = optBackendSS || getBackendSS_();
  let sheet = backendSS.getSheetByName('StaffActivityAudit');
  const headers = ECOSYSTEM_CONFIG.STAFF_ACTIVITY_AUDIT_HEADERS;
  if (!sheet) {
    sheet = backendSS.insertSheet('StaffActivityAudit');
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    return sheet;
  }
  ensureBackendHeaders_(sheet, headers);
  return sheet;
}

/**
 * Appends an immutable Admin/Staff mutation snapshot to Backend!StaffActivityAudit.
 * Never logs PINs, tokens, or secrets.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @param {{ actorEmail: string, action: string, targetId: string, before?: *, after?: * }} entry
 */
function recordStaffActivityAudit_(backendSS, entry) {
  try {
    const ss = backendSS || getBackendSS_();
    const sheet = ensureStaffActivityAuditSheet_(ss);
    const nowStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    const safeBefore = entry && entry.before !== undefined ? JSON.stringify(redactAuditSensitiveFields_(entry.before)) : '';
    const safeAfter = entry && entry.after !== undefined ? JSON.stringify(redactAuditSensitiveFields_(entry.after)) : '';
    const cap = (s) => {
      const str = String(s || '');
      return str.length > 40000 ? str.slice(0, 39990) + '...[TRUNC]' : str;
    };
    sheet.appendRow([
      nowStr,
      sanitizeFormulaCell_(String((entry && entry.actorEmail) || '')),
      sanitizeFormulaCell_(String((entry && entry.action) || '')),
      sanitizeFormulaCell_(String((entry && entry.targetId) || '')),
      sanitizeFormulaCell_(cap(safeBefore)),
      sanitizeFormulaCell_(cap(safeAfter))
    ]);
  } catch (e) {
    Logger.log('[StaffActivityAudit] Warning: ' + (e && e.message ? e.message : e));
  }
}

const BOOKING_OPS_HEADERS_ = [
  'BookingId', 'EquipmentPreppedAt', 'EquipmentPreppedBy',
  'ChemicalsPreppedAt', 'ChemicalsPreppedBy',
  'CheckedInOutAt', 'CheckedInOutBy',
  'LabCleanedAt', 'LabCleanedBy',
  'ReturnedAt', 'ReturnedBy',
  'IncidentNote', 'SessionGroup', 'OvernightHold', 'UpdatedAt',
  'PrepAssignee', 'PrepAckBy', 'PrepAckAt', 'SuperviseAckBy', 'SuperviseAckAt'
];

/**
 * Ensures Backend!BookingOps exists for Day-of Prep/Cleanup checklists, Incident notes,
 * and non-destructive SessionGroup / OvernightHold flags (keeps Queue strictly 26 cols A-Z).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [optBackendSS]
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function ensureBookingOpsSheet_(optBackendSS) {
  const backendSS = optBackendSS || getBackendSS_();
  let sheet = backendSS.getSheetByName('BookingOps');
  if (!sheet) {
    sheet = backendSS.insertSheet('BookingOps');
    sheet.getRange(1, 1, 1, BOOKING_OPS_HEADERS_.length).setValues([BOOKING_OPS_HEADERS_]).setFontWeight('bold').setBackground('#0f3d68').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    return sheet;
  }
  ensureBackendHeaders_(sheet, BOOKING_OPS_HEADERS_);
  return sheet;
}

/**
 * Reads Backend!BookingOps into a map keyed by BookingId.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [optBackendSS]
 * @returns {Object<string, Object>}
 */
function readBookingOpsMap_(optBackendSS) {
  const backendSS = optBackendSS || getBackendSS_();
  const sheet = backendSS.getSheetByName('BookingOps');
  const map = {};
  if (!sheet || sheet.getLastRow() < 2) return map;
  const colWidth = Math.min(sheet.getLastColumn(), BOOKING_OPS_HEADERS_.length);
  if (colWidth < 1) return map;
  const fmtCell = (v) => {
    if (v instanceof Date) {
      try { return Utilities.formatDate(v, ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm'); } catch (e) {}
    }
    return String(v || '').trim();
  };
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, colWidth).getValues();
  rows.forEach(r => {
    const id = String(r[0] || '').trim();
    if (!id) return;
    map[id] = {
      bookingId: id,
      checklist: {
        equipmentPrepped: { at: fmtCell(r[1]), by: String(r[2] || '').trim() },
        chemicalsPrepped: { at: fmtCell(r[3]), by: String(r[4] || '').trim() },
        checkedInOut: { at: fmtCell(r[5]), by: String(r[6] || '').trim() },
        labCleaned: { at: fmtCell(r[7]), by: String(r[8] || '').trim() },
        returned: { at: fmtCell(r[9]), by: String(r[10] || '').trim() }
      },
      incidentNote: String(r[11] || '').trim(),
      sessionGroup: String(r[12] || '').trim(),
      overnightHold: String(r[13] || '').toUpperCase() === 'TRUE' || r[13] === true,
      updatedAt: fmtCell(r[14]),
      prepAssignee: String(r[15] || '').trim(),
      prepAckBy: String(r[16] || '').trim(),
      prepAckAt: fmtCell(r[17]),
      superviseAckBy: String(r[18] || '').trim(),
      superviseAckAt: fmtCell(r[19])
    };
  });
  return map;
}

/**
 * Upserts a BookingOps record for a bookingId. Must be called inside ScriptLock.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} backendSS
 * @param {string} bookingId
 * @param {Object} patch
 * @returns {Object}
 */
function upsertBookingOpsRow_(backendSS, bookingId, patch) {
  const id = String(bookingId || '').trim();
  if (!id) throw new Error('VALIDATION_ERROR: Missing bookingId');
  const sheet = ensureBookingOpsSheet_(backendSS);
  const lastRow = sheet.getLastRow();
  let rowNum = -1;
  let existing = [id, '', '', '', '', '', '', '', '', '', '', '', '', 'FALSE', '', '', '', '', '', ''];
  if (lastRow >= 2) {
    const data = sheet.getRange(2, 1, lastRow - 1, BOOKING_OPS_HEADERS_.length).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0] || '').trim() === id) {
        rowNum = i + 2;
        existing = data[i].slice(0, BOOKING_OPS_HEADERS_.length);
        while (existing.length < BOOKING_OPS_HEADERS_.length) existing.push('');
        break;
      }
    }
  }
  const nowStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
  const stepCols = {
    equipmentPrepped: [1, 2],
    chemicalsPrepped: [3, 4],
    checkedInOut: [5, 6],
    labCleaned: [7, 8],
    returned: [9, 10]
  };
  if (patch && patch.checklist && typeof patch.checklist === 'object') {
    Object.keys(stepCols).forEach(stepKey => {
      if (Object.prototype.hasOwnProperty.call(patch.checklist, stepKey)) {
        const val = patch.checklist[stepKey];
        const [atIdx, byIdx] = stepCols[stepKey];
        if (val === true) {
          existing[atIdx] = nowStr;
          existing[byIdx] = sanitizeFormulaCell_(String(patch.actorDisplay || patch.actorEmail || 'Staff'));
        } else if (val === false || val === null) {
          existing[atIdx] = '';
          existing[byIdx] = '';
        }
      }
    });
  }
  if (patch && patch.incidentNote !== undefined) {
    const note = String(patch.incidentNote || '').trim().slice(0, 2000);
    existing[11] = sanitizeFormulaCell_(note);
  }
  if (patch && patch.sessionGroup !== undefined) {
    existing[12] = sanitizeFormulaCell_(String(patch.sessionGroup || '').trim().slice(0, 120));
  }
  if (patch && patch.overnightHold !== undefined) {
    existing[13] = patch.overnightHold ? 'TRUE' : 'FALSE';
  }
  existing[14] = nowStr;
  if (patch && patch.prepAssignee !== undefined) {
    existing[15] = sanitizeFormulaCell_(String(patch.prepAssignee || '').trim().slice(0, 120));
  }
  if (patch && patch.prepAckBy !== undefined) {
    existing[16] = sanitizeFormulaCell_(String(patch.prepAckBy || '').trim().slice(0, 160));
  }
  if (patch && patch.prepAckAt !== undefined) {
    existing[17] = sanitizeFormulaCell_(String(patch.prepAckAt || '').trim().slice(0, 40));
  }
  if (patch && patch.superviseAckBy !== undefined) {
    existing[18] = sanitizeFormulaCell_(String(patch.superviseAckBy || '').trim().slice(0, 160));
  }
  if (patch && patch.superviseAckAt !== undefined) {
    existing[19] = sanitizeFormulaCell_(String(patch.superviseAckAt || '').trim().slice(0, 40));
  }

  if (rowNum >= 2) {
    sheet.getRange(rowNum, 1, 1, BOOKING_OPS_HEADERS_.length).setValues([existing]);
  } else {
    sheet.appendRow(existing);
  }
  return {
    bookingId: id,
    checklist: {
      equipmentPrepped: { at: String(existing[1] || ''), by: String(existing[2] || '') },
      chemicalsPrepped: { at: String(existing[3] || ''), by: String(existing[4] || '') },
      checkedInOut: { at: String(existing[5] || ''), by: String(existing[6] || '') },
      labCleaned: { at: String(existing[7] || ''), by: String(existing[8] || '') },
      returned: { at: String(existing[9] || ''), by: String(existing[10] || '') }
    },
    incidentNote: String(existing[11] || ''),
    sessionGroup: String(existing[12] || ''),
    overnightHold: String(existing[13] || '').toUpperCase() === 'TRUE',
    updatedAt: nowStr,
    prepAssignee: String(existing[15] || ''),
    prepAckBy: String(existing[16] || ''),
    prepAckAt: String(existing[17] || ''),
    superviseAckBy: String(existing[18] || ''),
    superviseAckAt: String(existing[19] || '')
  };
}

/**
 * Ensures Backend!BookingTemplates exists for Reusable Project Templates (v3.6.0).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [optBackendSS]
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function ensureBookingTemplatesSheet_(optBackendSS) {
  const backendSS = optBackendSS || getBackendSS_();
  let sheet = backendSS.getSheetByName('BookingTemplates');
  const headers = ECOSYSTEM_CONFIG.BOOKING_TEMPLATES_HEADERS;
  if (!sheet) {
    sheet = backendSS.insertSheet('BookingTemplates');
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#0f3d68').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    return sheet;
  }
  ensureBackendHeaders_(sheet, headers);
  return sheet;
}

/**
 * Reads current Student!Temp rows as normalized { date, dayType, bellSchedule } entries.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [optStudentSS]
 * @returns {Array<{ date: string, dayType: string, bellSchedule: string }>}
 */
function readAcademicCalendarTemp_(optStudentSS) {
  const studentSS = optStudentSS || getStudentSS_();
  const tempSheet = studentSS.getSheetByName('Temp');
  if (!tempSheet || tempSheet.getLastRow() < 1) return [];
  const data = tempSheet.getDataRange().getValues();
  const startRow = (data[0][0] instanceof Date || String(data[0][0] || '').match(/^\d{4}-\d{2}-\d{2}/)) ? 0 : 1;
  const out = [];
  for (let i = startRow; i < data.length; i++) {
    const dateVal = formatCellDateIso_(data[i][0]);
    if (!dateVal || !/^\d{4}-\d{2}-\d{2}$/.test(dateVal)) continue;
    out.push({
      date: dateVal,
      dayType: String(data[i][1] || '').trim().toUpperCase(),
      bellSchedule: String(data[i][2] || 'Regular').trim() || 'Regular'
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Normalizes and validates proposed Academic Calendar entries.
 * @param {Array<Object>} rawEntries
 * @returns {Array<{ date: string, dayType: string, bellSchedule: string }>}
 */
function normalizeAcademicCalendarEntries_(rawEntries) {
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    throw new Error('VALIDATION_ERROR: Calendar entries must be a non-empty array');
  }
  const byDate = {};
  rawEntries.forEach((item, idx) => {
    const date = String((item && item.date) || '').trim();
    if (!isValidIsoDate_(date)) {
      throw new Error(`VALIDATION_ERROR: Invalid date "${date}" at row ${idx + 1} (expected valid yyyy-MM-dd)`);
    }
    const dayType = String((item && item.dayType) || '').trim().toUpperCase();
    if (dayType && !['A', 'B', 'C', 'D', 'E'].includes(dayType)) {
      throw new Error(`VALIDATION_ERROR: Invalid DayType "${dayType}" for ${date} (expected A–E or blank)`);
    }
    const bellSchedule = String((item && item.bellSchedule) || 'Regular').trim() || 'Regular';
    byDate[date] = { date, dayType, bellSchedule };
  });
  return Object.keys(byDate).sort().map(d => byDate[d]);
}

/**
 * Read-only Impact Preview for Academic Calendar changes (v3.6.0).
 * Detects pre-existing bookings affected by:
 *   1. Day-cycle shifts moving a BLK- Lab Class onto a student-booked lunch slot (P4/P5/P6)
 *   2. Period timing changes (e.g., Regular 55-min -> 45-min / Wed 30-min)
 *   3. Removed school dates that already have active bookings
 * @param {Array<Object>} proposedEntries
 * @returns {Object}
 */
function previewAcademicCalendarChanges_(proposedEntries) {
  const normalized = normalizeAcademicCalendarEntries_(proposedEntries);
  const studentSS = getStudentSS_();
  const backendSS = getBackendSS_();
  const currentEntries = readAcademicCalendarTemp_(studentSS);

  const curMap = {};
  currentEntries.forEach(e => { curMap[e.date] = e; });
  const nextMap = {};
  normalized.forEach(e => { nextMap[e.date] = e; });

  const dateChanges = [];
  const allDates = Array.from(new Set(Object.keys(curMap).concat(Object.keys(nextMap)))).sort();
  allDates.forEach(d => {
    const oldE = curMap[d] || null;
    const newE = nextMap[d] || null;
    if (!oldE && newE) {
      dateChanges.push({ date: d, changeType: 'ADDED', oldDayType: '', newDayType: newE.dayType, oldBell: '', newBell: newE.bellSchedule });
    } else if (oldE && !newE) {
      dateChanges.push({ date: d, changeType: 'REMOVED', oldDayType: oldE.dayType, newDayType: '', oldBell: oldE.bellSchedule, newBell: '' });
    } else if (oldE.dayType !== newE.dayType || oldE.bellSchedule !== newE.bellSchedule) {
      dateChanges.push({
        date: d,
        changeType: 'MODIFIED',
        oldDayType: oldE.dayType,
        newDayType: newE.dayType,
        oldBell: oldE.bellSchedule,
        newBell: newE.bellSchedule
      });
    }
  });

  const queueSheet = backendSS.getSheetByName('Queue');
  const activeRows = [];
  if (queueSheet && queueSheet.getLastRow() >= 2) {
    const width = getQueueReadWidth_(queueSheet);
    const raw = queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, width).getValues();
    raw.forEach((r, idx) => {
      const rec = parseQueueRow_(r, idx + 2);
      if (!rec.bookingId) return;
      if (rec.status === 'REJECTED' || rec.status === 'EXPIRED') return;
      activeRows.push(rec);
    });
  }

  // Index existing BLK- Lab Class patterns by (dayType|basePeriod) so day-cycle shifts detect lunch collisions
  const labClassesByDayTypePeriod = {};
  activeRows.forEach(rec => {
    if (!isLabClassBlock_(rec)) return;
    const curDateMeta = curMap[rec.date];
    const dt = curDateMeta ? curDateMeta.dayType : '';
    const bp = basePeriod_(rec.period);
    if (dt && bp) {
      const key = `${dt}|${bp}`;
      if (!labClassesByDayTypePeriod[key]) labClassesByDayTypePeriod[key] = [];
      labClassesByDayTypePeriod[key].push(rec);
    }
  });

  const impactedBookings = [];
  const lunchPeriods = new Set(['P4', 'P5', 'P6']);

  activeRows.forEach(rec => {
    const oldE = curMap[rec.date] || null;
    const newE = nextMap[rec.date] || null;
    const bp = basePeriod_(rec.period);
    const reasons = [];
    let impactType = '';

    if (oldE && !newE) {
      impactType = 'DATE_REMOVED';
      reasons.push(`School date ${rec.date} removed from academic calendar`);
    } else if (oldE && newE) {
      // 1. Day-cycle shift moving a BLK- Lab Class onto a student-booked lunch slot
      if (oldE.dayType !== newE.dayType && !isLabClassBlock_(rec) && lunchPeriods.has(bp)) {
        const shiftedBlocks = labClassesByDayTypePeriod[`${newE.dayType}|${bp}`] || [];
        const sameDateBlocks = activeRows.filter(b => isLabClassBlock_(b) && b.date === rec.date && basePeriod_(b.period) === bp);
        if (shiftedBlocks.length > 0 || sameDateBlocks.length > 0) {
          const blkSample = shiftedBlocks[0] || sameDateBlocks[0];
          impactType = 'DAY_CYCLE_LUNCH_CONFLICT';
          reasons.push(`Day cycle shifted (${oldE.dayType || '-'} → ${newE.dayType || '-'}), moving Lab Class "${blkSample.projectName}" onto student lunch slot ${bp}`);
        }
      }
      // 2. Period timing change (e.g., 55-min Regular -> 45-min or Wed 30-min)
      if (oldE.bellSchedule.toLowerCase() !== newE.bellSchedule.toLowerCase()) {
        if (!impactType) impactType = 'PERIOD_TIMING_CHANGE';
        reasons.push(`Bell schedule timing changed (${oldE.bellSchedule} → ${newE.bellSchedule})`);
      }
    }

    if (reasons.length > 0) {
      impactedBookings.push({
        bookingId: rec.bookingId,
        rowNum: rec.rowNum,
        date: rec.date,
        period: rec.period,
        projectName: rec.projectName,
        grade: rec.grade,
        status: rec.status,
        labRoom: rec.labRoom,
        supervisor: rec.supervisor,
        memberEmails: rec.memberEmails,
        isLabClass: isLabClassBlock_(rec),
        impactType: impactType,
        impactReason: reasons.join('; '),
        defaultAction: 'NOTIFY'
      });
    }
  });

  const previewHash = computeBookingRevision_([
    normalized,
    currentEntries,
    impactedBookings.map(b => [b.bookingId, b.date, b.period, b.status, b.impactType, b.impactReason])
  ]);

  return {
    previewHash: previewHash,
    summary: {
      totalProposedDates: normalized.length,
      addedDates: dateChanges.filter(c => c.changeType === 'ADDED').length,
      modifiedDates: dateChanges.filter(c => c.changeType === 'MODIFIED').length,
      removedDates: dateChanges.filter(c => c.changeType === 'REMOVED').length,
      impactedBookingCount: impactedBookings.length
    },
    dateChanges: dateChanges,
    impactedBookings: impactedBookings
  };
}

/**
 * Applies Academic Calendar changes under ScriptLock with per-booking resolutions
 * ('NOTIFY' | 'CLEAR' | 'NONE'), enforces previewHash concurrency guard, and logs a before/after snapshot in Backend!StaffActivityAudit.
 * @param {{ entries: Array<Object>, resolutions?: Object<string, string>, expectedPreviewHash: string }} payload
 * @param {string} actorEmail
 * @param {Object} roleInfo
 * @returns {Object}
 */
function applyAcademicCalendarChanges_(payload, actorEmail, roleInfo) {
  const normalized = normalizeAcademicCalendarEntries_(payload && payload.entries);
  const resolutions = (payload && payload.resolutions && typeof payload.resolutions === 'object') ? payload.resolutions : {};
  const expectedPreviewHash = String((payload && payload.expectedPreviewHash) || '').trim();

  return withScriptLock_(15000, () => {
    const studentSS = getStudentSS_();
    const backendSS = getBackendSS_();
    const beforeEntries = readAcademicCalendarTemp_(studentSS);
    const preview = previewAcademicCalendarChanges_(normalized);

    if (!expectedPreviewHash || expectedPreviewHash !== preview.previewHash) {
      throw new Error('CONFLICT_RELOAD: Academic calendar or bookings changed since preview. Please re-run Preview Impact before applying.');
    }

    // 1. Snapshot Student!Temp before clearing so any mid-way failure restores it cleanly.
    let tempSheet = studentSS.getSheetByName('Temp');
    if (!tempSheet) tempSheet = studentSS.insertSheet('Temp');
    const tempSnapshot = (tempSheet.getLastRow() > 0 && tempSheet.getLastColumn() > 0)
      ? tempSheet.getRange(1, 1, tempSheet.getLastRow(), tempSheet.getLastColumn()).getValues()
      : [];

    try {
      tempSheet.clear();
      tempSheet.getRange(1, 1, 1, 3).setValues([['Date', 'DayType', 'BellSchedule']]).setFontWeight('bold');
      const tempRows = normalized.map(e => [e.date, e.dayType, e.bellSchedule]);
      if (tempRows.length > 0) {
        tempSheet.getRange(2, 1, tempRows.length, 3).setValues(tempRows);
        tempSheet.getRange(2, 1, tempRows.length, 1).setNumberFormat('yyyy-mm-dd');
      }

      // 2. Rebuild Student!Schedule grid from updated Temp (never calls setupTriggers_ inside ScriptLock)
      rebuildScheduleGridFromTemp_();
    } catch (tempApplyErr) {
      try {
        tempSheet.clear();
        if (tempSnapshot.length > 0 && tempSnapshot[0].length > 0) {
          tempSheet.getRange(1, 1, tempSnapshot.length, tempSnapshot[0].length).setValues(tempSnapshot);
          if (tempSnapshot.length > 1) {
            tempSheet.getRange(2, 1, tempSnapshot.length - 1, 1).setNumberFormat('yyyy-mm-dd');
          }
        }
        SpreadsheetApp.flush();
      } catch (restoreErr) {
        Logger.log('[DatabaseService] Failed to restore Student!Temp snapshot: ' + restoreErr.message);
      }
      throw tempApplyErr;
    }

    // 3. Process per-booking resolutions (NOTIFY / CLEAR / NONE)
    const queueSheet = backendSS.getSheetByName('Queue');
    const resolutionCounts = { notified: 0, cleared: 0, ignored: 0 };
    const affectedSlots = [];

    preview.impactedBookings.forEach(item => {
      const action = String(resolutions[item.bookingId] || 'NONE').toUpperCase().trim();
      if (action === 'NOTIFY') {
        enqueueOutboxJob_(backendSS, {
          bookingId: item.bookingId,
          jobType: 'NOTIFY_CALENDAR_IMPACT',
          dedupeKey: `CAL_IMPACT:${item.bookingId}:${Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyyMMdd-HHmm')}`,
          payload: {
            impactReason: String(item.impactReason || 'Academic calendar schedule updated')
          }
        });
        resolutionCounts.notified++;
      } else if (action === 'CLEAR' && queueSheet) {
        const fresh = findQueueRowByBookingId_(queueSheet, item.bookingId);
        if (fresh) {
          const reasonMsg = `Cleared via Academic Calendar update: ${item.impactReason}`;
          queueSheet.getRange(fresh.rowNum, QUEUE_COL.COL.APPROVAL_STATUS).setValue('REJECTED');
          queueSheet.getRange(fresh.rowNum, QUEUE_COL.COL.FEEDBACK).setValue(sanitizeFormulaCell_(reasonMsg));
          if (fresh.docUrl) {
            queueSheet.getRange(fresh.rowNum, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:PENDING');
            enqueueOutboxJob_(backendSS, {
              bookingId: fresh.bookingId,
              jobType: 'DOC_SYNC',
              dedupeKey: `DOC_SYNC:${fresh.bookingId}:CAL_CLEAR`
            });
          }
          appendAuditLogRow_(backendSS, actorEmail, {
            bookingId: fresh.bookingId,
            dateStr: fresh.date,
            period: fresh.period,
            projectName: fresh.projectName,
            actionLabel: 'CALENDAR_IMPACT_CLEAR',
            labRoom: fresh.labRoom,
            supervisor: fresh.supervisor,
            feedback: reasonMsg,
            docUrl: fresh.docUrl,
            tabTitle: fresh.tabTitle
          });
          affectedSlots.push({ dateStr: fresh.date, period: fresh.period });
          resolutionCounts.cleared++;
        }
      } else {
        resolutionCounts.ignored++;
      }
    });

    // 4. Rebuild all Schedule slots for dates that still have active bookings
    if (queueSheet && queueSheet.getLastRow() >= 2) {
      const width = getQueueReadWidth_(queueSheet);
      const qRows = queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, width).getValues();
      qRows.forEach((r, idx) => {
        const rec = parseQueueRow_(r, idx + 2);
        if (rec.date && rec.period && rec.status !== 'REJECTED' && rec.status !== 'EXPIRED') {
          affectedSlots.push({ dateStr: rec.date, period: rec.period });
        }
      });
    }
    if (affectedSlots.length > 0) {
      rebuildScheduleSlotsBatch_(affectedSlots);
    }

    SpreadsheetApp.flush();

    // 5. Record Admin activity audit snapshot
    recordStaffActivityAudit_(backendSS, {
      actorEmail: actorEmail,
      action: 'ACADEMIC_CALENDAR_APPLY',
      targetId: `TEMP_${normalized.length}_DAYS`,
      before: { dateCount: beforeEntries.length, sample: beforeEntries.slice(0, 10) },
      after: { dateCount: normalized.length, dateChanges: preview.dateChanges, resolutionCounts: resolutionCounts }
    });
    recordUsageStat_('ACADEMIC_CALENDAR_APPLY', 'AdminCalendar', `Updated ${normalized.length} dates; notified=${resolutionCounts.notified}, cleared=${resolutionCounts.cleared}`, (roleInfo && roleInfo.role) || 'Admin', actorEmail);

    return {
      appliedDates: normalized.length,
      dateChanges: preview.dateChanges,
      resolutionCounts: resolutionCounts
    };
  });
}
