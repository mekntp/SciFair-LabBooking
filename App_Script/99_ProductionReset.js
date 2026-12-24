/**
 * @file 99_ProductionReset.js
 * @purpose Manual production reset & isolated Dummy Test cleanup utilities (never exposed on Sheets menu or student routes).
 * @exports clearSheetDataRows_, cleanupDummyTestArtifacts_, prepareDummyTestEnvironment, resetProductionDatabase
 * @dependencies 00_Config.js (ECOSYSTEM_CONFIG, ensureTutorialStatusSheet_), 02_DatabaseService.js, 04_DocService.js
 * @sheets Backend!Queue, Backend!Logs, Backend!Stats, Backend!TutorialStatus, Student!Schedule
 * @project Lab Oops OS - Project 13: Science Fair Lab Booking & Document Automation System
 */

/**
 * Clears data rows (row 2+) in a sheet while preserving row 1 headers, formatting, and validations.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @returns {number} Count of cleared rows
 */
function clearSheetDataRows_(sheet) {
  if (!sheet) return 0;
  const lastRow = sheet.getLastRow();
  const lastCol = Math.max(1, sheet.getLastColumn());
  if (lastRow <= 1) return 0;
  const count = lastRow - 1;
  sheet.getRange(2, 1, count, lastCol).clearContent();
  return count;
}

/**
 * Sets or appends a single key-value row in Backend!Config without altering other keys.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} configSheet
 * @param {string} key
 * @param {string} value
 * @param {string} dataType
 * @param {string} nowStr
 */
function upsertConfigKeyValue_(configSheet, key, value, dataType, nowStr) {
  const rows = configSheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === key) {
      configSheet.getRange(i + 1, 2).setValue(String(value));
      configSheet.getRange(i + 1, 5).setValue(nowStr);
      return;
    }
  }
  configSheet.appendRow([key, String(value), dataType, `Production default for ${key}`, nowStr]);
}

/**
 * Removes prior Dummy: Test bookings from Backend!Queue & Backend!Logs, deletes their
 * stored Booking Tab URLs from ECOSYSTEM_CONFIG.TEST_DOC_ID (strictly keeping Tab 1 Proposal Info),
 * and rebuilds affected Student!Schedule slot rows. Never alters real student projects.
 * @returns {{ removedQueueRows: number, removedLogRows: number, deletedTabsCount: number, preservedInitialTabId: string }}
 */
function cleanupDummyTestArtifacts_() {
  return withScriptLock_(15000, () => {
    const testDocId = ECOSYSTEM_CONFIG.TEST_DOC_ID;
    const backendSS = getBackendSS_();
    const queueSheet = backendSS.getSheetByName('Queue');
    const logsSheet = backendSS.getSheetByName('Logs');

    const storedTabUrls = [];
    const removedBookingIds = new Set();
    const affectedSlots = new Map();
    const queueRowsToDelete = [];

    if (queueSheet && queueSheet.getLastRow() > 1) {
      const qValues = queueSheet.getDataRange().getValues();
      for (let i = 1; i < qValues.length; i++) {
        const r = qValues[i];
        const bId = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
        const projLabel = String(r[QUEUE_COL.IDX.PROJECT_NAME] || '').trim();
        const docUrl = String(r[QUEUE_COL.IDX.BOOKING_TAB_URL] || '').trim();
        const parsed = extractDocAndTabIdFromUrl_(docUrl);
        const isExactDummyLabel = projLabel.toLowerCase() === 'dummy: test';
        const isDummyEntry = !bId.startsWith('BLK-') &&
          ((Boolean(testDocId) && parsed.docId === testDocId) || isExactDummyLabel);

        if (!isDummyEntry) continue;
        queueRowsToDelete.push(i + 1);
        if (bId) removedBookingIds.add(bId);
        if (docUrl) storedTabUrls.push(docUrl);

        const dateStr = formatCellDateIso_(r[QUEUE_COL.IDX.DATE]);
        const period = String(r[QUEUE_COL.IDX.PERIOD] || '').trim();
        if (dateStr && period) {
          affectedSlots.set(`${dateStr}|${period}`, { dateStr, period });
        }
      }
    }

    if (logsSheet && logsSheet.getLastRow() > 1) {
      const lValues = logsSheet.getDataRange().getValues();
      const logRowsToDelete = [];
      for (let i = 1; i < lValues.length; i++) {
        const r = lValues[i];
        const bId = String(r[2] || '').trim();
        const projLabel = String(r[5] || '').trim();
        const docUrl = String(r[10] || '').trim();
        const parsed = extractDocAndTabIdFromUrl_(docUrl);
        const isExactDummyLabel = projLabel.toLowerCase() === 'dummy: test';
        if (removedBookingIds.has(bId) || (Boolean(testDocId) && parsed.docId === testDocId) || isExactDummyLabel) {
          logRowsToDelete.push(i + 1);
          if (docUrl) storedTabUrls.push(docUrl);
        }
      }
      for (let j = logRowsToDelete.length - 1; j >= 0; j--) {
        logsSheet.deleteRow(logRowsToDelete[j]);
      }
      var removedLogCount = logRowsToDelete.length;
    } else {
      var removedLogCount = 0;
    }

    const docCleanup = deleteDocTabsByUrls_(storedTabUrls, testDocId);

    for (let j = queueRowsToDelete.length - 1; j >= 0; j--) {
      queueSheet.deleteRow(queueRowsToDelete[j]);
    }

    const pruneDummyRows_ = (sheet, idColIdx) => {
      if (!sheet || sheet.getLastRow() < 2 || removedBookingIds.size === 0) return 0;
      const vals = sheet.getDataRange().getValues();
      const toDel = [];
      for (let i = 1; i < vals.length; i++) {
        const bId = String(vals[i][idColIdx] || '').trim();
        if (bId && removedBookingIds.has(bId)) toDel.push(i + 1);
      }
      for (let j = toDel.length - 1; j >= 0; j--) {
        sheet.deleteRow(toDel[j]);
      }
      return toDel.length;
    };
    const removedOutboxCount = pruneDummyRows_(backendSS.getSheetByName('Outbox'), OUTBOX_COL.IDX.BOOKING_ID);
    const removedBookingOpsCount = pruneDummyRows_(backendSS.getSheetByName('BookingOps'), 0);

    affectedSlots.forEach(slot => {
      rebuildScheduleSlotRow_(slot.dateStr, slot.period);
    });
    if (queueRowsToDelete.length > 0) {
      applyDataValidations_();
    }

    return {
      removedQueueRows: queueRowsToDelete.length,
      removedLogRows: removedLogCount,
      removedOutboxRows: removedOutboxCount,
      removedBookingOpsRows: removedBookingOpsCount,
      deletedTabsCount: docCleanup.deletedTabIds.length,
      preservedInitialTabId: docCleanup.preservedInitialTabId
    };
  });
}

/**
 * MANUAL CONSOLE / TEST PRE-CLEANUP ENTRY POINT:
 * SuperAdmin console trigger for wiping prior Dummy: Test bookings and Doc tabs before testing.
 */
function prepareDummyTestEnvironment() {
  const actorEmail = getActiveUserEmailOrThrow_();
  const superAdmin = String(ECOSYSTEM_CONFIG.SUPERADMIN_EMAIL || '').toLowerCase().trim();
  if (!superAdmin || actorEmail !== superAdmin) {
    throw new Error('AUTH_DENIED: Only configured SuperAdmin may run prepareDummyTestEnvironment().');
  }
  if (PropertiesService.getScriptProperties().getProperty('ENABLE_DESTRUCTIVE_OPS') !== 'true') {
    throw new Error('AUTH_DENIED: Destructive operations are disabled (ENABLE_DESTRUCTIVE_OPS !== "true").');
  }
  const summary = cleanupDummyTestArtifacts_();
  Logger.log('[DummyTestCleanup] Completed: ' + JSON.stringify(summary));
  return summary;
}

/**
 * MANUAL CONSOLE ENTRY POINT:
 * Clears all student booking rows from Backend!Queue while strictly PRESERVING active
 * Lab Class blocks (`UNAVAILABLE (Lab Class)` / `BLK-*`), clears non-block Logs and Stats telemetry,
 * removes leftover Dummy sandbox Doc tabs (`TEST_DOC_ID`, keeping Tab 1 Proposal Info),
 * rebuilds Student!Schedule from Student!Temp and re-applies preserved Lab Class blocks,
 * resets Config!MIN_ADVANCE_BOOKING_DAYS=2 and Config!ENABLE_ADVANCE_LEAD_TIME_LOCK=true,
 * and flushes RAM cache. Keeps Student!Projects (including Dummy: Test) & Backend!TutorialStatus intact.
 *
 * Run directly from the Apps Script Editor toolbar: Select `resetProductionDatabase` -> Run.
 */
function resetProductionDatabase() {
  const actorEmail = getActiveUserEmailOrThrow_();
  const superAdmin = String(ECOSYSTEM_CONFIG.SUPERADMIN_EMAIL || '').toLowerCase().trim();
  if (!superAdmin || actorEmail !== superAdmin) {
    throw new Error('AUTH_DENIED: Only configured SuperAdmin may run resetProductionDatabase().');
  }
  if (PropertiesService.getScriptProperties().getProperty('ENABLE_DESTRUCTIVE_OPS') !== 'true') {
    throw new Error('AUTH_DENIED: Destructive operations are disabled (ENABLE_DESTRUCTIVE_OPS !== "true").');
  }

  return withScriptLock_(15000, () => {
    const backendSS = getBackendSS_();
    const configSheet = createConfigSheetIfMissing_(backendSS);
    const statsSheet = createStatsSheetIfMissing_(backendSS);
    const queueSheet = backendSS.getSheetByName('Queue');
    const logsSheet = backendSS.getSheetByName('Logs');
    const testDocId = ECOSYSTEM_CONFIG.TEST_DOC_ID;

    const preservedBlocks = [];
    const preservedBlockIds = new Set();
    const preservedBlockSlots = new Map();
    const dummyTabUrls = [];
    let clearedQueue = 0;

    if (queueSheet && queueSheet.getLastRow() > 1) {
      const qValues = queueSheet.getDataRange().getValues();
      const qWidth = Math.max(QUEUE_COL.WIDTH, qValues[0].length);
      for (let i = 1; i < qValues.length; i++) {
        const row = qValues[i];
        const bId = String(row[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
        const status = String(row[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim();
        const isActiveLabBlock = status === 'UNAVAILABLE (Lab Class)' || (bId.startsWith('BLK-') && status !== 'REJECTED');
        if (isActiveLabBlock) {
          const normalized = new Array(qWidth).fill('');
          for (let c = 0; c < Math.min(qWidth, row.length); c++) normalized[c] = row[c];
          preservedBlocks.push(normalized);
          if (bId) preservedBlockIds.add(bId);
          const dateStr = formatCellDateIso_(row[QUEUE_COL.IDX.DATE]);
          const period = String(row[QUEUE_COL.IDX.PERIOD] || '').trim();
          if (dateStr && period) {
            preservedBlockSlots.set(`${dateStr}|${period}`, { dateStr, period });
          }
        } else {
          clearedQueue++;
          const docUrl = String(row[QUEUE_COL.IDX.BOOKING_TAB_URL] || '').trim();
          if (docUrl) dummyTabUrls.push(docUrl);
        }
      }
      clearSheetDataRows_(queueSheet);
      if (preservedBlocks.length > 0) {
        queueSheet.getRange(2, 1, preservedBlocks.length, qWidth).setValues(preservedBlocks);
      }
    }

    const preservedBlockLogs = [];
    let clearedLogs = 0;
    if (logsSheet && logsSheet.getLastRow() > 1) {
      const lValues = logsSheet.getDataRange().getValues();
      const lWidth = Math.max(1, lValues[0].length);
      for (let i = 1; i < lValues.length; i++) {
        const row = lValues[i];
        const bId = String(row[2] || '').trim();
        if (bId && preservedBlockIds.has(bId)) {
          const normalized = new Array(lWidth).fill('');
          for (let c = 0; c < Math.min(lWidth, row.length); c++) normalized[c] = row[c];
          preservedBlockLogs.push(normalized);
        } else {
          clearedLogs++;
          const docUrl = String(row[10] || '').trim();
          if (docUrl) dummyTabUrls.push(docUrl);
        }
      }
      clearSheetDataRows_(logsSheet);
      if (preservedBlockLogs.length > 0) {
        const sanitizedLogs = preservedBlockLogs.map(r => r.map(v => typeof sanitizeFormulaCell_ === 'function' ? sanitizeFormulaCell_(v) : v));
        logsSheet.getRange(2, 1, sanitizedLogs.length, lWidth).setValues(sanitizedLogs);
      }
    }

    const clearedStats = clearSheetDataRows_(statsSheet);
    const prepLogSheet = backendSS.getSheetByName('ChemicalPrepLog');
    const clearedPrepLogs = prepLogSheet ? clearSheetDataRows_(prepLogSheet) : 0;

    const filterKeepBlockRows_ = (sheet, idColIdx) => {
      if (!sheet || sheet.getLastRow() <= 1) return 0;
      const vals = sheet.getDataRange().getValues();
      const width = Math.max(1, vals[0].length);
      const kept = [];
      let cleared = 0;
      for (let i = 1; i < vals.length; i++) {
        const bId = String(vals[i][idColIdx] || '').trim();
        if (bId && preservedBlockIds.has(bId)) {
          const norm = new Array(width).fill('');
          for (let c = 0; c < Math.min(width, vals[i].length); c++) norm[c] = vals[i][c];
          kept.push(norm);
        } else {
          cleared++;
        }
      }
      clearSheetDataRows_(sheet);
      if (kept.length > 0) {
        const sanitizedKept = kept.map(r => r.map(v => typeof sanitizeFormulaCell_ === 'function' ? sanitizeFormulaCell_(v) : v));
        sheet.getRange(2, 1, sanitizedKept.length, width).setValues(sanitizedKept);
      }
      return cleared;
    };
    const clearedOutboxRows = filterKeepBlockRows_(backendSS.getSheetByName('Outbox'), OUTBOX_COL.IDX.BOOKING_ID);
    const clearedBookingOpsRows = filterKeepBlockRows_(backendSS.getSheetByName('BookingOps'), 0);
    const bookingTemplatesSheet = backendSS.getSheetByName('BookingTemplates');
    const clearedTemplateRows = bookingTemplatesSheet ? clearSheetDataRows_(bookingTemplatesSheet) : 0;

    let deletedDummyTabsCount = 0;
    if (testDocId && dummyTabUrls.length > 0) {
      try {
        const docCleanup = deleteDocTabsByUrls_(dummyTabUrls, testDocId);
        deletedDummyTabsCount = docCleanup.deletedTabIds.length;
      } catch (docErr) {
        Logger.log('[ProductionReset] Dummy Doc tab cleanup skipped: ' + docErr.message);
      }
    }

    const nowStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    upsertConfigKeyValue_(configSheet, 'MIN_ADVANCE_BOOKING_DAYS', '2', 'NUMBER', nowStr);
    upsertConfigKeyValue_(configSheet, 'ENABLE_ADVANCE_LEAD_TIME_LOCK', 'true', 'BOOLEAN', nowStr);

    populateScheduleFromTemp_();

    preservedBlockSlots.forEach(slot => {
      rebuildScheduleSlotRow_(slot.dateStr, slot.period);
    });
    applyDataValidations_();
    SpreadsheetApp.flush();

    if (typeof invalidateAllAppCaches_ === 'function') {
      invalidateAllAppCaches_();
    } else {
      CacheService.getScriptCache().remove(ECOSYSTEM_CONFIG.CACHE_KEY_CONFIG);
    }
    const refreshedCfg = getConfigMap_(true);

    const summary = {
      clearedQueueRows: clearedQueue,
      preservedLabBlockRows: preservedBlocks.length,
      clearedLogRows: clearedLogs,
      preservedBlockLogRows: preservedBlockLogs.length,
      clearedStatRows: clearedStats,
      clearedPrepLogRows: clearedPrepLogs,
      clearedOutboxRows: clearedOutboxRows,
      clearedBookingOpsRows: clearedBookingOpsRows,
      clearedTemplateRows: clearedTemplateRows,
      deletedDummyTabsCount: deletedDummyTabsCount,
      minAdvanceBookingDays: refreshedCfg.MIN_ADVANCE_BOOKING_DAYS,
      enableAdvanceLeadTimeLock: refreshedCfg.ENABLE_ADVANCE_LEAD_TIME_LOCK,
      dummyProjectPreserved: true,
      executedAt: nowStr
    };

    Logger.log('[ProductionReset] Completed: ' + JSON.stringify(summary));
    return summary;
  });
}
