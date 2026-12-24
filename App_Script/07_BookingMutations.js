/**
 * @file 07_BookingMutations.js
 * @purpose Fail-closed write RPC handlers: Student booking/clarification/cancel/edit, Staff lab class block, approval review, log edit, and sandbox cleanup.
 * @exports assertSheetCellBudget_, assertBookingInputCaps_, normalizeBookingItemsPayload_, sanitizeStudentItems_, normalizeRiskAssessmentPayload_, applySourceBookingCarryForward_, apiSubmitStudentBooking, apiBlockLabClassSlots, apiManageLabClassBlock, apiMassUpdateLabClassSubject, apiBulkManageBookingLogs, apiProcessTaltDecision, apiUpdateBookingFromLog, apiSubmitStudentClarification, apiStudentCancelBooking, apiStudentUpdateBooking, apiCleanupDummyTestData, apiSubmitChemicalPrepBatch, apiUpdateChemicalPrepBatch, normalizeWasteDisposalPayload_
 * @dependencies 00_Config.js, 01_AuthService.js, 02_DatabaseService.js, 03_InventoryService.js, 04_DocService.js, 05_NotificationService.js, 06_Router.js, 99_ProductionReset.js
 * @sheets Backend!Queue, Backend!Logs, Backend!Stats, Student!Schedule, Student!Projects
 * @project Lab Oops OS - Project 13: Science Fair Lab Booking & Document Automation System
 */

/**
 * Enforces Google Sheets cell size safety budget (< 45,000 chars) on every serialized JSON / text field
 * before writing to any Spreadsheet cell.
 * @param {Object<string, string>} cellsMap
 */
function assertSheetCellBudget_(cellsMap) {
  const limits = (ECOSYSTEM_CONFIG && ECOSYSTEM_CONFIG.INPUT_LIMITS) || {};
  const maxCellChars = Number(limits.MAX_SHEET_CELL_CHARS) || 45000;
  if (!cellsMap || typeof cellsMap !== 'object') return;
  Object.keys(cellsMap).forEach(label => {
    const str = String(cellsMap[label] == null ? '' : cellsMap[label]);
    if (str.length >= maxCellChars) {
      throw new Error(`VALIDATION_ERROR: ${label} (${str.length} chars) exceeds the ${maxCellChars}-character Google Sheets safety limit`);
    }
  });
}

/**
 * Enforces field-specific length and array-count caps across booking, review, clarification, and log mutations.
 * @param {Object} opts
 */
function assertBookingInputCaps_(opts) {
  if (!opts || typeof opts !== 'object') return;
  const lim = (ECOSYSTEM_CONFIG && ECOSYSTEM_CONFIG.INPUT_LIMITS) || {};
  const maxProc = Number(lim.MAX_PROCEDURE_CHARS) || 12000;
  const maxNotes = Number(lim.MAX_NOTES_CHARS) || 4000;
  const maxFb = Number(lim.MAX_FEEDBACK_CHARS) || 4000;
  const maxClarItems = Number(lim.MAX_CLARIFICATION_ITEMS) || 25;
  const maxClarAns = Number(lim.MAX_CLARIFICATION_ANSWER_CHARS) || 2000;
  const maxWasteRows = Number(lim.MAX_WASTE_ROWS) || 25;
  const maxWasteField = Number(lim.MAX_WASTE_FIELD_CHARS) || 600;
  const maxEqItems = Number(lim.MAX_EQUIPMENT_ITEMS) || 40;
  const maxChItems = Number(lim.MAX_CHEMICAL_ITEMS) || 40;
  const maxItemName = Number(lim.MAX_ITEM_NAME_CHARS) || 200;
  const maxItemRemark = Number(lim.MAX_ITEM_REMARK_CHARS) || 500;
  const maxRiskField = Number(lim.MAX_RISK_FIELD_CHARS) || 1500;
  const maxCellChars = Number(lim.MAX_SHEET_CELL_CHARS) || 45000;

  if (opts.procedure !== undefined && String(opts.procedure || '').length > maxProc) {
    throw new Error(`VALIDATION_ERROR: Experiment Procedure exceeds maximum length (${maxProc} characters)`);
  }
  if (opts.notes !== undefined && String(opts.notes || '').length > maxNotes) {
    throw new Error(`VALIDATION_ERROR: Student Notes exceeds maximum length (${maxNotes} characters)`);
  }
  if (opts.feedback !== undefined && String(opts.feedback || '').length > maxFb) {
    throw new Error(`VALIDATION_ERROR: Feedback / Remark exceeds maximum length (${maxFb} characters)`);
  }
  if (opts.clarificationNote !== undefined && String(opts.clarificationNote || '').length > maxFb) {
    throw new Error(`VALIDATION_ERROR: Clarification note exceeds maximum length (${maxFb} characters)`);
  }
  if (opts.wasteDisposal !== undefined && String(opts.wasteDisposal || '').length >= maxCellChars) {
    throw new Error(`VALIDATION_ERROR: Waste Disposal exceeds maximum length (${maxCellChars} characters)`);
  }
  if (Array.isArray(opts.wasteDisposalItems)) {
    if (opts.wasteDisposalItems.length > maxWasteRows) {
      throw new Error(`VALIDATION_ERROR: Waste Disposal Plan cannot exceed ${maxWasteRows} rows`);
    }
    opts.wasteDisposalItems.forEach((w, idx) => {
      if (
        String((w && w.item) || '').length > maxWasteField ||
        String((w && w.treatment) || '').length > maxWasteField ||
        String((w && w.disposal) || '').length > maxWasteField
      ) {
        throw new Error(`VALIDATION_ERROR: Waste Disposal row #${idx + 1} exceeds ${maxWasteField} characters per field`);
      }
    });
  }
  if (Array.isArray(opts.equipment)) {
    if (opts.equipment.length > maxEqItems) {
      throw new Error(`VALIDATION_ERROR: Equipment list cannot exceed ${maxEqItems} items`);
    }
    opts.equipment.forEach((it, idx) => {
      if (String((it && it.name) || '').length > maxItemName) {
        throw new Error(`VALIDATION_ERROR: Equipment item #${idx + 1} name exceeds ${maxItemName} characters`);
      }
      if (
        String((it && it.remark) || '').length > maxItemRemark ||
        String((it && it.note) || '').length > maxItemRemark ||
        String((it && it.studentNote) || '').length > maxItemRemark
      ) {
        throw new Error(`VALIDATION_ERROR: Equipment item #${idx + 1} remark/note exceeds ${maxItemRemark} characters`);
      }
    });
    assertSheetCellBudget_({ 'Equipment JSON': JSON.stringify(opts.equipment) });
  }
  if (Array.isArray(opts.chemicals)) {
    if (opts.chemicals.length > maxChItems) {
      throw new Error(`VALIDATION_ERROR: Chemicals list cannot exceed ${maxChItems} items`);
    }
    opts.chemicals.forEach((it, idx) => {
      if (String((it && it.name) || '').length > maxItemName) {
        throw new Error(`VALIDATION_ERROR: Chemical item #${idx + 1} name exceeds ${maxItemName} characters`);
      }
      if (
        String((it && it.concentration) || '').length > maxItemRemark ||
        String((it && it.remark) || '').length > maxItemRemark ||
        String((it && it.note) || '').length > maxItemRemark ||
        String((it && it.studentNote) || '').length > maxItemRemark
      ) {
        throw new Error(`VALIDATION_ERROR: Chemical item #${idx + 1} field exceeds ${maxItemRemark} characters`);
      }
    });
    assertSheetCellBudget_({ 'Chemicals JSON': JSON.stringify(opts.chemicals) });
  }
  if (Array.isArray(opts.clarificationItems)) {
    if (opts.clarificationItems.length > maxClarItems) {
      throw new Error(`VALIDATION_ERROR: Clarification items cannot exceed ${maxClarItems} entries`);
    }
    opts.clarificationItems.forEach((it, idx) => {
      if (String((it && it.question) || '').length > maxClarAns || String((it && it.label) || '').length > maxItemName) {
        throw new Error(`VALIDATION_ERROR: Clarification question #${idx + 1} exceeds maximum length (${maxClarAns} characters)`);
      }
    });
  }
  if (Array.isArray(opts.clarificationAnswers)) {
    if (opts.clarificationAnswers.length > maxClarItems) {
      throw new Error(`VALIDATION_ERROR: Clarification answers cannot exceed ${maxClarItems} entries`);
    }
    opts.clarificationAnswers.forEach((it, idx) => {
      if (String((it && it.answer) || '').length > maxClarAns || String((it && it.label) || '').length > maxItemName) {
        throw new Error(`VALIDATION_ERROR: Clarification answer #${idx + 1} exceeds maximum length (${maxClarAns} characters)`);
      }
    });
  }
  if (Array.isArray(opts.riskAssessment)) {
    opts.riskAssessment.forEach((r, idx) => {
      if (String((r && r.risk) || '').length > maxRiskField || String((r && r.measure) || '').length > maxRiskField) {
        throw new Error(`VALIDATION_ERROR: Risk Assessment row #${idx + 1} exceeds ${maxRiskField} characters per field`);
      }
    });
    assertSheetCellBudget_({ 'Risk Assessment JSON': JSON.stringify(opts.riskAssessment) });
  }
}

/**
 * Normalizes equipment/chemical approval fields consistently on booking mutations.
 * @param {Array<Object>} arr
 * @param {boolean} [resetToInitial]
 * @returns {Array<Object>}
 */
function normalizeBookingItemsPayload_(arr, resetToInitial) {
  return (Array.isArray(arr) ? arr : []).map(it => {
    const itemName = String((it && it.name) || '').trim();
    const qtyNum = Number(it && it.qty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      throw new Error(`VALIDATION_ERROR: Invalid item quantity for "${itemName || 'item'}"`);
    }
    const isDistilled = it && typeof isDistilledWaterItem_ === 'function' && isDistilledWaterItem_(itemName);
    const isLab = !isDistilled && isLabRequest_(it);
    const copy = Object.assign({}, it, {
      name: itemName,
      qty: qtyNum,
      fromLab: isLab ? 'Yes' : 'No, Bring your own',
      approval: isDistilled
        ? 'Bring own'
        : (resetToInitial
          ? (isLab ? 'Pending' : 'Bring own')
          : String((it && it.approval) || (isLab ? 'Pending' : 'Bring own')).trim()),
      remark: resetToInitial ? '' : String((it && it.remark) || '').trim()
    });
    if (resetToInitial) {
      delete copy.prepBatchId;
      delete copy.preparedBy;
      delete copy.preparedAt;
    }
    return copy;
  });
}

/**
 * Rebuilds student-submitted equipment/chemical items strictly from a student-editable allowlist,
 * restoring staff-controlled fields (approval, remark, prepBatchId, preparedBy, preparedAt) only
 * from matching unchanged stored items, resetting new/modified items to Pending, and blocking
 * edits or removal of chemicals already locked with a prepBatchId.
 * @param {Array<Object>} clientItems
 * @param {Array<Object>} storedItems
 * @param {string} category ('Equipment' | 'Chemical')
 * @returns {Array<Object>}
 */
function sanitizeStudentItems_(clientItems, storedItems, category) {
  const isChem = String(category || '').toLowerCase() === 'chemical';
  const catLabel = isChem ? 'chemical' : 'equipment';
  const storedList = Array.isArray(storedItems) ? storedItems : [];
  const rawList = Array.isArray(clientItems) ? clientItems : [];

  const isSameStudentFields = (a, b) => {
    if (!a || !b) return false;
    if (String(a.name || '').trim().toLowerCase() !== String(b.name || '').trim().toLowerCase()) return false;
    if (isLabRequest_(a) !== isLabRequest_(b)) return false;
    if (Number(a.qty) !== Number(b.qty)) return false;
    if (String(a.unit || '').trim().toLowerCase() !== String(b.unit || '').trim().toLowerCase()) return false;
    if (String(a.note || '').trim() !== String(b.note || '').trim()) return false;
    if (String(a.studentNote || '').trim() !== String(b.studentNote || '').trim()) return false;
    if (isChem) {
      if (String(a.state || '').trim().toLowerCase() !== String(b.state || '').trim().toLowerCase()) return false;
      if (String(a.concentration || '').trim().toLowerCase() !== String(b.concentration || '').trim().toLowerCase()) return false;
      if (String(a.desiredConcUnit || '').trim().toLowerCase() !== String(b.desiredConcUnit || '').trim().toLowerCase()) return false;
      const aConcVal = (a.desiredConcValue !== undefined && a.desiredConcValue !== null && a.desiredConcValue !== '') ? String(Number(a.desiredConcValue)) : '';
      const bConcVal = (b.desiredConcValue !== undefined && b.desiredConcValue !== null && b.desiredConcValue !== '') ? String(Number(b.desiredConcValue)) : '';
      if (aConcVal !== bConcVal) return false;
    }
    return true;
  };

  const usedStored = new Set();
  const sanitized = rawList.map(raw => {
    const name = String((raw && raw.name) || '').trim();
    if (!name) {
      throw new Error(`VALIDATION_ERROR: ${isChem ? 'Chemical' : 'Equipment'} name is required`);
    }
    const qtyNum = Number(raw && raw.qty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      throw new Error(`VALIDATION_ERROR: Invalid ${catLabel} quantity for "${name}"`);
    }
    const isDistilled = typeof isDistilledWaterItem_ === 'function' && isDistilledWaterItem_(name);
    const isLab = !isDistilled && isLabRequest_(raw);
    const rebuilt = {
      fromLab: isLab ? 'Yes' : 'No, Bring your own',
      name: name,
      qty: qtyNum
    };

    if (raw && raw.unit !== undefined && raw.unit !== null && String(raw.unit).trim() !== '') {
      rebuilt.unit = String(raw.unit).trim();
    }
    if (isChem) {
      if (raw && raw.state !== undefined && raw.state !== null && String(raw.state).trim() !== '') {
        rebuilt.state = String(raw.state).trim();
      }
      if (raw && raw.concentration !== undefined && raw.concentration !== null && String(raw.concentration).trim() !== '') {
        rebuilt.concentration = String(raw.concentration).trim();
      }
      if (raw && raw.desiredConcValue !== undefined && raw.desiredConcValue !== null && raw.desiredConcValue !== '') {
        const dcv = Number(raw.desiredConcValue);
        if (Number.isFinite(dcv) && dcv > 0) rebuilt.desiredConcValue = dcv;
      }
      if (raw && raw.desiredConcUnit !== undefined && raw.desiredConcUnit !== null && String(raw.desiredConcUnit).trim() !== '') {
        rebuilt.desiredConcUnit = String(raw.desiredConcUnit).trim();
      }
    }
    if (raw && raw.note !== undefined && raw.note !== null && String(raw.note).trim() !== '') {
      rebuilt.note = String(raw.note).trim();
    }
    if (raw && raw.studentNote !== undefined && raw.studentNote !== null && String(raw.studentNote).trim() !== '') {
      rebuilt.studentNote = String(raw.studentNote).trim();
    }

    let matchIdx = -1;
    for (let i = 0; i < storedList.length; i++) {
      if (!usedStored.has(i) && isSameStudentFields(rebuilt, storedList[i])) {
        matchIdx = i;
        break;
      }
    }

    if (matchIdx >= 0) {
      usedStored.add(matchIdx);
      const st = storedList[matchIdx];
      rebuilt.approval = isDistilled
        ? 'Bring own'
        : String(st.approval || (isLab ? 'Pending' : 'Bring own')).trim();
      rebuilt.remark = String(st.remark || '').trim();
      if (st.prepBatchId) rebuilt.prepBatchId = String(st.prepBatchId).trim();
      if (st.preparedBy) rebuilt.preparedBy = String(st.preparedBy).trim();
      if (st.preparedAt) rebuilt.preparedAt = String(st.preparedAt).trim();
    } else {
      rebuilt.approval = isDistilled ? 'Bring own' : (isLab ? 'Pending' : 'Bring own');
      rebuilt.remark = '';
    }

    return rebuilt;
  });

  if (isChem) {
    for (let i = 0; i < storedList.length; i++) {
      const st = storedList[i];
      if (st && st.prepBatchId && !usedStored.has(i)) {
        throw new Error(`VALIDATION_ERROR: Cannot edit or remove chemical "${st.name}" because it is already prepared and locked (${st.prepBatchId})`);
      }
    }
  }

  return sanitized;
}

function normalizeWasteDisposalPayload_(rawWaste, rawWasteItems) {
  let rows = null;
  if (Array.isArray(rawWasteItems)) {
    rows = rawWasteItems;
  } else if (typeof rawWaste === 'string' && rawWaste.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(rawWaste.trim());
      if (Array.isArray(parsed)) rows = parsed;
    } catch (e) {}
  }

  if (rows !== null) {
    if (rows.length === 0) {
      throw new Error('VALIDATION_ERROR: Please add at least one Waste Disposal row and fill all 3 columns.');
    }
    const maxWasteRows = (ECOSYSTEM_CONFIG.INPUT_LIMITS && Number(ECOSYSTEM_CONFIG.INPUT_LIMITS.MAX_WASTE_ROWS)) || 25;
    const maxWasteField = (ECOSYSTEM_CONFIG.INPUT_LIMITS && Number(ECOSYSTEM_CONFIG.INPUT_LIMITS.MAX_WASTE_FIELD_CHARS)) || 600;
    if (rows.length > maxWasteRows) {
      throw new Error(`VALIDATION_ERROR: Waste Disposal Plan cannot exceed ${maxWasteRows} rows`);
    }
    const askTeacherRe = /\bask\s+(the\s+)?(teacher|teachers|staff|talt|lab\s*staff|lab\s*tech)\b/i;
    const cleaned = rows.map((r, idx) => {
      const item = String((r && r.item) || '').trim();
      const treatment = String((r && r.treatment) || '').trim();
      const disposal = String((r && r.disposal) || '').trim();
      if (!item || !treatment || !disposal) {
        throw new Error(`VALIDATION_ERROR: Waste Disposal row #${idx + 1} has a blank field. Fill Waste Item, Treatment/Neutralization (write "None" if not needed), and How to Dispose.`);
      }
      if (item.length > maxWasteField || treatment.length > maxWasteField || disposal.length > maxWasteField) {
        throw new Error(`VALIDATION_ERROR: Waste Disposal row #${idx + 1} exceeds ${maxWasteField} characters per field`);
      }
      if (askTeacherRe.test(item) || askTeacherRe.test(treatment) || askTeacherRe.test(disposal)) {
        throw new Error(`VALIDATION_ERROR: Waste Disposal row #${idx + 1}: Do not write "Ask teacher" or "Ask lab staff". Please research and specify the actual treatment and disposal method.`);
      }
      return { item, treatment, disposal };
    });
    return JSON.stringify(cleaned);
  }

  return String(rawWaste || '').trim();
}

function normalizeRiskAssessmentPayload_(rawList) {
  const topics = getRiskTopics_();
  const list = Array.isArray(rawList) ? rawList : [];
  return topics.map((topic, idx) => {
    const tLow = topic.toLowerCase();
    const match = list.find(e => e && String(e.topic || '').toLowerCase().trim() === tLow) || list[idx] || {};
    return {
      topic: topic,
      risk: String(match.risk || '').trim(),
      measure: String(match.measure || '').trim()
    };
  });
}

/**
 * Server-authoritative Book Again carry-forward:
 * When sourceBookingId matches a prior booking of the same project, preserves 'Approved' + remark
 * ONLY for unchanged items that were genuinely 'Approved' in that source booking, keeps the source
 * labRoom (unless blocked by an active BLK- Lab Class on the new date/period), and leaves supervisor blank.
 * @param {Object} authorPayload
 * @param {GoogleAppsScript.Spreadsheet.Sheet} queueSheet
 */
function applySourceBookingCarryForward_(authorPayload, queueSheet) {
  const srcId = String((authorPayload && authorPayload.sourceBookingId) || '').trim();
  if (!srcId || !queueSheet || queueSheet.getLastRow() < 2) return;

  const rowWidth = getQueueReadWidth_(queueSheet);
  const allRows = queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, rowWidth).getValues();
  const srcRow = allRows.find(r => String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim() === srcId);
  if (!srcRow) return;
  if (String(srcRow[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim() !== 'APPROVED') return;

  const srcProj = String(srcRow[QUEUE_COL.IDX.PROJECT_NAME] || '').trim();
  const expectedPrefix = `${authorPayload.projectId}:`;
  if (!srcProj.startsWith(expectedPrefix) && srcProj !== authorPayload.projectName) return;

  const srcRoom = String(srcRow[QUEUE_COL.IDX.LAB_ROOM] || '').trim();
  const cfgCarry = getConfigMap_();
  if (srcRoom && getActiveLabRooms_(cfgCarry).includes(srcRoom)) {
    const defaultCap = Number(cfgCarry.MAX_PROJECTS_PER_ROOM) || 3;
    const effCap = getEffectiveRoomCap_(allRows, authorPayload.date, authorPayload.period, srcRoom, defaultCap);
    const approvedCnt = countApprovedRoomBookings_(allRows, authorPayload.date, authorPayload.period, srcRoom);
    if (effCap > 0 && approvedCnt < effCap) authorPayload.labRoom = srcRoom;
  }

  const srcEquip = parseJsonSafe_(srcRow[QUEUE_COL.IDX.EQUIPMENT_JSON], []);
  const srcChem = parseJsonSafe_(srcRow[QUEUE_COL.IDX.CHEMICALS_JSON], []);
  const normKey = (name) => stripEquipmentPurposePrefix_(name).toLowerCase();

  const findApprovedMatch = (srcList, item, isChem) => {
    const targetName = normKey(item && item.name);
    if (!targetName || !isLabRequest_(item)) return null;
    return (Array.isArray(srcList) ? srcList : []).find(s => {
      if (!s || String(s.approval || '').trim() !== 'Approved') return false;
      if (!isLabRequest_(s)) return false;
      if (normKey(s.name) !== targetName) return false;
      if (isChem) {
        if (String(s.state || '') !== String(item.state || '')) return false;
        const srcConc = parseRequestedChemConc_(s);
        const curConc = parseRequestedChemConc_(item);
        if (srcConc.value != null && curConc.value != null && srcConc.unit === curConc.unit && curConc.value > srcConc.value) {
          return false;
        }
      }
      return true;
    }) || null;
  };

  authorPayload.equipment = (authorPayload.equipment || []).map(eq => {
    const match = findApprovedMatch(srcEquip, eq, false);
    if (match) {
      return Object.assign({}, eq, { approval: 'Approved', remark: String(match.remark || '').trim() });
    }
    const isAsk = !isDistilledWaterItem_(eq && eq.name) && isLabRequest_(eq);
    return Object.assign({}, eq, { approval: isAsk ? 'Pending' : 'Bring own', remark: '' });
  });
  authorPayload.chemicals = (authorPayload.chemicals || []).map(ch => {
    const match = findApprovedMatch(srcChem, ch, true);
    const isAsk = !isDistilledWaterItem_(ch && ch.name) && isLabRequest_(ch);
    const out = Object.assign({}, ch, match
      ? { approval: 'Approved', remark: String(match.remark || '').trim() }
      : { approval: isAsk ? 'Pending' : 'Bring own', remark: '' });
    delete out.prepBatchId;
    delete out.preparedBy;
    delete out.preparedAt;
    return out;
  });
}

/**
 * Universal RPC: Student & Staff booking submission (Read-only Teacher/HoD Observers blocked).
 * Verifies user ownership of project server-side and runs under ScriptLock + flush().
 */
function apiSubmitStudentBooking(payload) {
  return executeRpc_(() => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid booking payload');
    }
    const { email: userEmail, roleInfo } = requireBookableAccess_();
    const cfg = getConfigMap_();

    const targetProjectId = String(payload.projectId || '').trim();
    const matchedProjects = getMatchedProjects_(userEmail, roleInfo.isStaff);
    const matchedProj = matchedProjects.find(p => p.projectId === targetProjectId);
    if (!matchedProj) {
      throw new Error('AUTH_DENIED: You are not authorized to submit a booking for this project');
    }

    const preflightDoc = extractDocAndTabIdFromUrl_(matchedProj.docUrl);
    if (!preflightDoc || !preflightDoc.docId) {
      throw new Error('VALIDATION_ERROR: Project Google Doc URL is missing or invalid in Projects sheet. Please contact Lab Staff.');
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

    const rawReqId = String(payload.requestId || '').trim();
    if (rawReqId && !/^[A-Za-z0-9._:-]{8,128}$/.test(rawReqId)) {
      throw new Error('VALIDATION_ERROR: Invalid requestId format');
    }

    assertBookingInputCaps_({
      equipment: payload.equipment,
      chemicals: payload.chemicals,
      procedure: payload.procedure,
      notes: payload.notes,
      wasteDisposal: payload.wasteDisposal,
      wasteDisposalItems: payload.wasteDisposalItems,
      riskAssessment: payload.riskAssessment
    });

    const invList = getLabInventoryList_();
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
      labRoom: '',
      equipment: normalizeItemMultiUnit_(normalizeBookingItemsPayload_(payload.equipment, true), 'Equipment', invList),
      chemicals: normalizeItemMultiUnit_(normalizeBookingItemsPayload_(payload.chemicals, true), 'Chemical', invList),
      procedure: String(payload.procedure || ''),
      wasteDisposal: normalizeWasteDisposalPayload_(payload.wasteDisposal, payload.wasteDisposalItems),
      notes: String(payload.notes || ''),
      riskAssessment: normalizeRiskAssessmentPayload_(payload.riskAssessment),
      sourceBookingId: String(payload.sourceBookingId || '').trim()
    };

    validateBookingEquipmentRules_(authorPayload.period, authorPayload.equipment);
    authorPayload.chemicals = validateBookingChemicalRules_(authorPayload.chemicals, authorPayload.grade, roleInfo.isStaff);

    const resultData = withScriptLock_(15000, () => {
      const scriptCache = CacheService.getScriptCache();
      const idempKey = rawReqId ? `IDEMP:${rawReqId}` : '';
      if (idempKey && scriptCache && typeof scriptCache.get === 'function') {
        const cachedRaw = scriptCache.get(idempKey);
        if (cachedRaw) {
          const cachedObj = parseJsonSafe_(cachedRaw, null);
          if (cachedObj && cachedObj.result) {
            if (
              String(cachedObj.actorEmail || '') !== userEmail.toLowerCase() ||
              String(cachedObj.projectId || '') !== authorPayload.projectId
            ) {
              throw new Error('VALIDATION_ERROR: Idempotency requestId belongs to a different booking context');
            }
            return Object.assign({}, cachedObj.result, { deduplicated: true });
          }
        }
      }

      const studentSS = getStudentSS_();
      const schedSheet = studentSS.getSheetByName('Schedule');
      const todayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
      const uniqueDates = extractUniqueScheduleDates_(schedSheet);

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

      const backendSS = getBackendSS_();
      const queueSheet = backendSS.getSheetByName('Queue');
      if (!queueSheet) throw new Error('ไม่พบแท็บ Queue ใน Backend Workbook');
      ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);

      const existingIdsSet = new Set();
      if (queueSheet.getLastRow() >= 2) {
        const qWidth = getQueueReadWidth_(queueSheet);
        const existingRows = queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, qWidth).getValues();
        existingRows.forEach(r => {
          const idVal = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
          if (idVal) existingIdsSet.add(idVal);
        });
        const targetBaseP = authorPayload.period.startsWith('P8') ? 'P8' : authorPayload.period;
        const fullProjLabel = `${authorPayload.projectId}: ${authorPayload.projectName}`;
        const dupRow = existingRows.find(r => {
          const rStatus = String(r[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim();
          if (rStatus === 'REJECTED' || rStatus === 'EXPIRED') return false;
          const rId = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
          if (!rId || rId.startsWith('BLK-')) return false;
          const rDate = formatCellDateIso_(r[QUEUE_COL.IDX.DATE]);
          const rPeriod = String(r[QUEUE_COL.IDX.PERIOD] || '').trim();
          const rBaseP = rPeriod.startsWith('P8') ? 'P8' : rPeriod;
          const rProj = String(r[QUEUE_COL.IDX.PROJECT_NAME] || '').trim();
          const sameProj = rProj === fullProjLabel || rProj.startsWith(`${authorPayload.projectId}:`) || rProj === authorPayload.projectName;
          return sameProj && rDate === authorPayload.date && rBaseP === targetBaseP;
        });
        if (dupRow) {
          throw new Error(`VALIDATION_ERROR: Project ${authorPayload.projectId} already has an active booking (${String(dupRow[QUEUE_COL.IDX.BOOKING_ID] || '').trim()}) for ${authorPayload.date} (${authorPayload.period})`);
        }
      }

      applySourceBookingCarryForward_(authorPayload, queueSheet);
      authorPayload.equipment = sortItemsByInventoryOrder_(authorPayload.equipment, 'Equipment', invList);
      authorPayload.chemicals = sortItemsByInventoryOrder_(authorPayload.chemicals, 'Chemical', invList);

      const equipJson = JSON.stringify(authorPayload.equipment);
      const chemJson = JSON.stringify(authorPayload.chemicals);
      const riskJson = JSON.stringify(authorPayload.riskAssessment);
      assertSheetCellBudget_({
        'Equipment JSON': equipJson,
        'Chemicals JSON': chemJson,
        'Procedure': authorPayload.procedure,
        'Waste Disposal': authorPayload.wasteDisposal,
        'Student Notes': authorPayload.notes,
        'Risk Assessment JSON': riskJson
      });

      assertStockAvailable_(authorPayload.date, authorPayload.period, authorPayload.equipment, authorPayload.chemicals);

      const bookingId = generateBookingId_(existingIdsSet);
      const tabTitle = formatBookingTabTitle_(authorPayload.date, authorPayload.period);
      const syncStatus = 'DOC:PENDING';

      queueSheet.appendRow(buildQueueRowValues_({
        bookingId: bookingId,
        timestamp: new Date(),
        date: authorPayload.date,
        period: authorPayload.period,
        projectName: sanitizeFormulaCell_(`${authorPayload.projectId}: ${authorPayload.projectName}`),
        grade: authorPayload.grade,
        members: sanitizeFormulaCell_(authorPayload.members || ''),
        memberEmails: sanitizeFormulaCell_(authorPayload.memberEmails || ''),
        teacher: sanitizeFormulaCell_(authorPayload.teacher || ''),
        labRoom: authorPayload.labRoom || '',
        supervisor: '',
        status: 'PENDING',
        equipmentJson: equipJson,
        chemicalsJson: chemJson,
        docUrl: '',
        feedback: '',
        tabTitle: tabTitle,
        procedure: sanitizeFormulaCell_(authorPayload.procedure),
        wasteDisposal: sanitizeFormulaCell_(authorPayload.wasteDisposal),
        notes: sanitizeFormulaCell_(authorPayload.notes),
        clarificationLogJson: '[]',
        subject: '',
        riskAssessmentJson: riskJson,
        sourceBookingId: sanitizeFormulaCell_(authorPayload.sourceBookingId),
        openSlots: '',
        syncStatus: syncStatus
      }));

      rebuildScheduleSlotRow_(authorPayload.date, authorPayload.period);
      if ((payload.sessionGroup && String(payload.sessionGroup).trim()) || payload.overnightHold) {
        upsertBookingOpsRow_(backendSS, bookingId, {
          sessionGroup: String(payload.sessionGroup || '').trim(),
          overnightHold: Boolean(payload.overnightHold),
          actorEmail: userEmail
        });
      }
      enqueueOutboxJob_(backendSS, {
        bookingId: bookingId,
        jobType: 'DOC_CREATE',
        dedupeKey: `DOC_CREATE:${bookingId}`
      });
      enqueueOutboxJob_(backendSS, {
        bookingId: bookingId,
        jobType: 'CHAT_SUBMIT',
        dedupeKey: `CHAT_SUBMIT:${bookingId}`
      });
      SpreadsheetApp.flush();

      const createdOut = { bookingId: bookingId, docUrl: '', tabTitle: tabTitle, tabId: '', syncStatus: syncStatus };
      if (idempKey && scriptCache && typeof scriptCache.put === 'function') {
        scriptCache.put(idempKey, JSON.stringify({
          actorEmail: userEmail.toLowerCase(),
          projectId: authorPayload.projectId,
          date: authorPayload.date,
          period: authorPayload.period,
          result: createdOut
        }), ECOSYSTEM_CONFIG.CACHE_TTL_SECONDS || 21600);
      }
      return createdOut;
    });

    if (!resultData.deduplicated) {
      recordUsageStat_('SUBMIT_BOOKING', 'BookingForm', `${resultData.bookingId} (${authorPayload.projectId})`, roleInfo.role, userEmail);
    }

    return {
      data: resultData,
      bookingId: resultData.bookingId,
      docUrl: resultData.docUrl,
      syncStatus: resultData.syncStatus,
      message: 'บันทึกการจองเรียบร้อยแล้ว ระบบกำลังสร้างแท็บ Google Doc และแจ้งเจ้าหน้าที่ในพื้นหลัง'
    };
  });
}

/**
 * Universal RPC: Block Out Lab Class (Staff RBAC enforced & locked)
 */
function apiBlockLabClassSlots(blockPayload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (!blockPayload || !Array.isArray(blockPayload.slots) || blockPayload.slots.length === 0) {
      throw new Error('VALIDATION_ERROR: At least one date/period slot is required');
    }
    const cfg = getConfigMap_();
    const allowedRooms = getActiveLabRooms_(cfg);
    const allowedSubjects = getActiveLabClassSubjects_(cfg);
    const labRoom = String(blockPayload.labRoom || '').trim();
    if (!allowedRooms.includes(labRoom)) {
      throw new Error('VALIDATION_ERROR: Invalid lab room');
    }
    const classTitle = String(blockPayload.classTitle || '').trim();
    if (!classTitle) {
      throw new Error('VALIDATION_ERROR: Class title is required');
    }
    const subject = String(blockPayload.subject || '').trim();
    if (subject && !allowedSubjects.includes(subject)) {
      throw new Error('VALIDATION_ERROR: Unsupported Lab Class subject: ' + subject);
    }

    const resultCount = withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const queueSheet = backendSS.getSheetByName('Queue');
      if (!queueSheet) throw new Error('ไม่พบแท็บ Queue ใน Backend Workbook');
      ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);

      const normBlockEquip = (Array.isArray(blockPayload.equipment) ? blockPayload.equipment : []).map(it => {
        const eqName = String((it && it.name) || '').trim();
        const qtyNum = Number(it && it.qty);
        if (!eqName) throw new Error('VALIDATION_ERROR: Equipment name is required for Lab Class block');
        if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
          throw new Error(`VALIDATION_ERROR: Invalid equipment quantity for "${eqName}"`);
        }
        return Object.assign({}, it, { name: eqName, qty: qtyNum });
      });

      const studentSS = getStudentSS_();
      const schedSheet = studentSS ? studentSS.getSheetByName('Schedule') : null;
      const dateMetaMap = schedSheet ? extractScheduleDateMeta_(schedSheet).dateMetaMap : {};
      const allowedBlockPeriods = ['P4', 'P5', 'P6', 'P8', 'P8 (30min)'];

      // B-04: requestId idempotency guard
      const requestId = String(blockPayload.requestId || '').trim();
      if (requestId) {
        try {
          const idemCache = CacheService.getScriptCache();
          const cachedRes = idemCache && idemCache.get('REQ_BLK_' + requestId);
          if (cachedRes) {
            return JSON.parse(cachedRes);
          }
        } catch (idemErr) {}
      }

      const seenSlotKeys = new Set();
      const normalizedSlots = [];
      blockPayload.slots.forEach(slot => {
        const slotDate = String((slot && slot.date) || '').trim();
        if (!isValidIsoDate_(slotDate)) {
          throw new Error(`VALIDATION_ERROR: Invalid slot date "${slotDate}" (expected YYYY-MM-DD)`);
        }
        let slotPeriod = String((slot && slot.period) || '').trim();
        if (!allowedBlockPeriods.includes(slotPeriod)) {
          throw new Error(`VALIDATION_ERROR: Unsupported slot period "${slotPeriod}"`);
        }
        const rawOpen = (slot.openSlots !== undefined && slot.openSlots !== null && slot.openSlots !== '')
          ? slot.openSlots
          : blockPayload.openSlots;
        const openSlotsVal = validateOpenSlots_(slotPeriod, rawOpen, 2);
        // B-04: Require every slotDate to exist in active Student!Schedule
        const meta = dateMetaMap[slotDate];
        if (!meta) {
          throw new Error(`VALIDATION_ERROR: Date "${slotDate}" is not in active Student!Schedule`);
        }
        const isWed = Boolean(meta.isWed || (Array.isArray(meta.periods) && meta.periods.includes('P8 (30min)')));
        if (slotPeriod === 'P8' && isWed) {
          slotPeriod = 'P8 (30min)';
        }
        if (Array.isArray(meta.periods) && meta.periods.length > 0 && !meta.periods.includes(slotPeriod)) {
          throw new Error(`VALIDATION_ERROR: Period "${slotPeriod}" is not scheduled on "${slotDate}"`);
        }
        // B-04: Deduplicate submitted slots
        const dedupKey = `${slotDate}|${slotPeriod}`;
        if (seenSlotKeys.has(dedupKey)) return;
        seenSlotKeys.add(dedupKey);
        normalizedSlots.push({ date: slotDate, period: slotPeriod, openSlotsVal: openSlotsVal });
      });

      if (normalizedSlots.length === 0) {
        throw new Error('VALIDATION_ERROR: At least one valid date/period slot is required');
      }

      // B-04: Check under lock for existing BLK- blocks and active student bookings in same (date, period, labRoom)
      const allowOverride = Boolean(blockPayload.allowOverride);
      const existingLastRow = queueSheet.getLastRow();
      if (existingLastRow >= 2) {
        const existingRows = queueSheet.getRange(2, 1, existingLastRow - 1, getQueueReadWidth_(queueSheet)).getValues();
        const conflicts = [];
        normalizedSlots.forEach(slot => {
          existingRows.forEach(r => {
            const rId = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
            const rDate = formatCellDateIso_(r[QUEUE_COL.IDX.DATE]);
            const rPeriod = String(r[QUEUE_COL.IDX.PERIOD] || '').trim();
            const rRoom = String(r[QUEUE_COL.IDX.LAB_ROOM] || '').trim();
            const rStatus = String(r[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim();
            if (rDate === slot.date && rPeriod === slot.period && rRoom === labRoom) {
              if (rId.startsWith('BLK-') && rStatus === 'UNAVAILABLE (Lab Class)') {
                conflicts.push({
                  type: 'EXISTING_BLOCK',
                  bookingId: rId,
                  date: rDate,
                  period: rPeriod,
                  labRoom: rRoom,
                  projectName: String(r[QUEUE_COL.IDX.PROJECT_NAME] || '').trim()
                });
              } else if (!rId.startsWith('BLK-') && ['PENDING', 'APPROVED', 'NEEDS CLARIFICATION'].includes(rStatus)) {
                conflicts.push({
                  type: 'ACTIVE_BOOKING',
                  bookingId: rId,
                  date: rDate,
                  period: rPeriod,
                  labRoom: rRoom,
                  status: rStatus,
                  projectName: String(r[QUEUE_COL.IDX.PROJECT_NAME] || '').trim()
                });
              }
            }
          });
        });
        if (conflicts.length > 0 && !allowOverride) {
          return {
            ok: true,
            success: false,
            needsConfirm: true,
            code: 'SLOT_CONFLICT',
            conflicts: conflicts,
            message: `SLOT_CONFLICT: Found ${conflicts.length} existing block(s)/booking(s) in ${labRoom}. Confirm override to proceed.`
          };
        }
      }

      const tsPart = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyyMMdd-HHmmss');
      const slotsToRebuild = [];
      normalizedSlots.forEach((slot, idx) => {
        const blockId = `BLK-${tsPart}-${String(idx + 1).padStart(2, '0')}${Utilities.getUuid().slice(0, 4).toUpperCase()}`;
        const slotDate = slot.date;
        const slotPeriod = slot.period;
        const openSlotsVal = slot.openSlotsVal;
        const isPartialP8 = openSlotsVal > 0;
        queueSheet.appendRow(buildQueueRowValues_({
          bookingId: blockId,
          timestamp: new Date(),
          date: slotDate,
          period: slotPeriod,
          projectName: sanitizeFormulaCell_(classTitle),
          grade: 'CLASS',
          members: isPartialP8 ? `Partial P8 Setup (${openSlotsVal} open)` : 'Lab Class',
          memberEmails: '',
          teacher: 'Staff',
          labRoom: labRoom,
          supervisor: isPartialP8 ? '' : 'Staff',
          status: 'UNAVAILABLE (Lab Class)',
          equipmentJson: JSON.stringify(normBlockEquip),
          chemicalsJson: '[]',
          docUrl: '',
          feedback: sanitizeFormulaCell_(String(blockPayload.remark || '')),
          tabTitle: '',
          procedure: '',
          wasteDisposal: '',
          notes: '',
          clarificationLogJson: '[]',
          subject: sanitizeFormulaCell_(subject),
          riskAssessmentJson: '[]',
          sourceBookingId: '',
          openSlots: isPartialP8 ? openSlotsVal : '',
          syncStatus: ''
        }));
        slotsToRebuild.push({ dateStr: slotDate, period: slotPeriod });
      });

      rebuildScheduleSlotsBatch_(slotsToRebuild);
      SpreadsheetApp.flush();
      const createdCount = normalizedSlots.length;
      if (requestId) {
        try {
          CacheService.getScriptCache().put('REQ_BLK_' + requestId, JSON.stringify(createdCount), 300);
        } catch (idemPutErr) {}
      }
      return createdCount;
    });

    if (resultCount && typeof resultCount === 'object' && resultCount.needsConfirm) {
      return resultCount;
    }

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

    return { count: resultCount, data: { count: resultCount }, message: 'บล็อกช่วงเวลาเรียบร้อยแล้ว' };
  });
}

/**
 * Staff RPC: Inspect, modify, reschedule, or release an existing Booked Lab Class Slot (BLK-*).
 * Strictly limited to Staff roles and runs under ScriptLock + Schedule rebuild across old/new slots.
 * @param {Object} blockPayload
 * @returns {Object} Result<T> envelope
 */
function apiManageLabClassBlock(blockPayload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (!blockPayload || typeof blockPayload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid lab class block payload');
    }
    const hasRow = blockPayload.rowNum !== undefined && blockPayload.rowNum !== null && blockPayload.rowNum !== '';
    const row = hasRow ? Number(blockPayload.rowNum) : null;
    const reqBookingId = String(blockPayload.bookingId || '').trim();
    if (hasRow && (!Number.isInteger(row) || row < 2)) {
      throw new Error('VALIDATION_ERROR: Invalid target queue row');
    }
    const action = String(blockPayload.action || 'update').toLowerCase().trim();
    if (action !== 'update' && action !== 'release') {
      throw new Error('VALIDATION_ERROR: Unsupported lab class block action');
    }
    assertBookingInputCaps_({
      equipment: blockPayload.equipment,
      feedback: blockPayload.remark || blockPayload.reason
    });

    const out = withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const queueSheet = getValidatedQueueSheet_(backendSS);
      const existingRec = loadOwnedBookingRow_(queueSheet, row, [], true, 'manage', reqBookingId);
      const targetRow = existingRec.rowNum;
      if (!String(existingRec.bookingId || '').startsWith('BLK-')) {
        throw new Error('VALIDATION_ERROR: Only Lab Class blocks (BLK-) can be managed via this action');
      }

      if (action === 'release') {
        const reason = String(blockPayload.reason || '').trim();
        const actorDisplay = resolveActorDisplayName_(email, readSupervisorsDirectory_(), 'Lab Staff');
        const note = reason ? `Lab Class released by ${actorDisplay}: ${reason}` : `Lab Class slot released by ${actorDisplay}`;
        queueSheet.getRange(targetRow, QUEUE_COL.COL.APPROVAL_STATUS).setValue('REJECTED');
        queueSheet.getRange(targetRow, QUEUE_COL.COL.FEEDBACK).setValue(sanitizeFormulaCell_(note));
        rebuildScheduleSlotRow_(existingRec.date, existingRec.period);
        SpreadsheetApp.flush();

        appendAuditLogRow_(backendSS, email, {
          bookingId: existingRec.bookingId,
          dateStr: existingRec.date,
          period: existingRec.period,
          projectName: existingRec.projectName,
          actionLabel: 'LAB_CLASS_RELEASED',
          labRoom: existingRec.labRoom,
          supervisor: existingRec.supervisor,
          feedback: note,
          docUrl: '',
          tabTitle: ''
        });
        recordUsageStat_('RELEASE_LAB_CLASS', 'RoomBlocker', `${existingRec.bookingId} released`, roleInfo.role, email);
        return { bookingId: existingRec.bookingId, released: true };
      }

      const classTitle = String(blockPayload.classTitle || '').trim();
      if (!classTitle) {
        throw new Error('VALIDATION_ERROR: Class title is required');
      }
      const nextDate = String(blockPayload.date || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
        throw new Error('VALIDATION_ERROR: Invalid date format');
      }
      const cfgBlk = getConfigMap_();
      const labRoom = String(blockPayload.labRoom || '').trim();
      if (!getActiveLabRooms_(cfgBlk).includes(labRoom)) {
        throw new Error('VALIDATION_ERROR: Invalid lab room');
      }
      let nextPeriod = String(blockPayload.period || '').trim();
      const baseP = nextPeriod.startsWith('P8') ? 'P8' : nextPeriod;
      if (!['P4', 'P5', 'P6', 'P8'].includes(baseP)) {
        throw new Error('VALIDATION_ERROR: Unsupported period');
      }

      const studentSS = getStudentSS_();
      const schedSheet = studentSS.getSheetByName('Schedule');
      const { dateMetaMap } = extractScheduleDateMeta_(schedSheet);
      if (!dateMetaMap[nextDate]) {
        throw new Error('VALIDATION_ERROR: Selected date does not exist in Student Schedule');
      }
      if (baseP === 'P8') {
        const isWed = dateMetaMap[nextDate].bellSchedule && String(dateMetaMap[nextDate].bellSchedule).toLowerCase() === 'wed';
        nextPeriod = isWed ? 'P8 (30min)' : 'P8';
      }

      let openSlotsVal = 0;
      const rawOpen = (blockPayload.openSlots !== undefined && blockPayload.openSlots !== null && blockPayload.openSlots !== '')
        ? blockPayload.openSlots
        : (baseP === 'P8' && existingRec.openSlots != null ? existingRec.openSlots : 0);
      if (rawOpen !== undefined && rawOpen !== null && rawOpen !== '') {
        const parsedOpen = Number(rawOpen);
        if (!Number.isInteger(parsedOpen) || parsedOpen < 0 || parsedOpen > 2) {
          throw new Error('VALIDATION_ERROR: Open Slots override must be 0, 1, or 2');
        }
        if (parsedOpen > 0 && baseP !== 'P8') {
          throw new Error(`VALIDATION_ERROR: Partial blocking (${parsedOpen} open) is only allowed for Period 8 (P8 / P8 (30min)), not ${nextPeriod}`);
        }
        openSlotsVal = parsedOpen;
      }
      const isPartialP8 = openSlotsVal > 0;

      const rawSup = isPartialP8 ? '' : String(blockPayload.supervisor || '').trim();
      const matchedSup = rawSup && rawSup.toLowerCase() !== 'staff'
        ? findSupervisorDirectoryEntry_(rawSup, readSupervisorsDirectory_())
        : null;
      const supervisor = isPartialP8 ? '' : (matchedSup ? matchedSup.displayName : (rawSup || 'Staff'));
      const subject = String(blockPayload.subject || '').trim();
      if (subject && !getActiveLabClassSubjects_(cfgBlk).includes(subject)) {
        throw new Error('VALIDATION_ERROR: Unsupported Lab Class subject: ' + subject);
      }

      if (!isPartialP8 && supervisor && supervisor.toLowerCase() !== 'staff') {
        const allQ = queueSheet.getDataRange().getValues().slice(1);
        const conflicts = findTaltSlotConflicts_(allQ, nextDate, nextPeriod, supervisor, targetRow);
        if (conflicts.labClassConflicts.length > 0) {
          throw new Error(`VALIDATION_ERROR: ${supervisor} is already supervising a Lab Class (${conflicts.labClassConflicts[0].projectName}) during ${nextDate} (${nextPeriod}) and is unavailable.`);
        }
      }

      const normEquip = (Array.isArray(blockPayload.equipment) ? blockPayload.equipment : [])
        .map(it => {
          const eqName = String((it && it.name) || '').trim();
          if (!eqName) return null;
          const qtyNum = Number(it && it.qty);
          if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
            throw new Error(`VALIDATION_ERROR: Invalid equipment quantity for "${eqName}"`);
          }
          return {
            fromLab: 'Yes',
            name: eqName,
            qty: qtyNum,
            approval: 'Approved',
            remark: String((it && it.remark) || '').trim()
          };
        })
        .filter(Boolean);
      const remark = String(blockPayload.remark || '').trim();
      const equipJson = JSON.stringify(normEquip);
      assertSheetCellBudget_({ 'Equipment JSON': equipJson, 'Feedback': remark });

      queueSheet.getRange(targetRow, QUEUE_COL.COL.DATE, 1, 3).setValues([[nextDate, nextPeriod, sanitizeFormulaCell_(classTitle)]]);
      queueSheet.getRange(targetRow, QUEUE_COL.COL.MEMBERS).setValue(isPartialP8 ? `Partial P8 Setup (${openSlotsVal} open)` : 'Lab Class');
      queueSheet.getRange(targetRow, QUEUE_COL.COL.LAB_ROOM, 1, 2).setValues([[labRoom, supervisor]]);
      queueSheet.getRange(targetRow, QUEUE_COL.COL.EQUIPMENT_JSON).setValue(equipJson);
      queueSheet.getRange(targetRow, QUEUE_COL.COL.FEEDBACK).setValue(sanitizeFormulaCell_(remark));
      queueSheet.getRange(targetRow, QUEUE_COL.COL.SUBJECT).setValue(sanitizeFormulaCell_(subject));
      queueSheet.getRange(targetRow, QUEUE_COL.COL.OPEN_SLOTS).setValue(isPartialP8 ? openSlotsVal : '');
      rebuildScheduleSlotRow_(existingRec.date, existingRec.period);
      if (existingRec.date !== nextDate || existingRec.period !== nextPeriod) {
        rebuildScheduleSlotRow_(nextDate, nextPeriod);
      }
      SpreadsheetApp.flush();

      appendAuditLogRow_(backendSS, email, {
        bookingId: existingRec.bookingId,
        dateStr: nextDate,
        period: nextPeriod,
        projectName: classTitle,
        actionLabel: 'LAB_CLASS_UPDATED',
        labRoom: labRoom,
        supervisor: supervisor,
        feedback: remark || 'Updated Lab Class block',
        docUrl: '',
        tabTitle: ''
      });
      recordUsageStat_('UPDATE_LAB_CLASS', 'RoomBlocker', `${existingRec.bookingId} -> ${nextDate} ${nextPeriod} (${labRoom})`, roleInfo.role, email);
      return { bookingId: existingRec.bookingId, date: nextDate, period: nextPeriod, labRoom, supervisor };
    });

    return {
      data: out,
      message: out.released ? 'Lab Class slot released back to OPEN schedule.' : 'Lab Class slot updated successfully.'
    };
  }, false);
}

/**
 * Universal RPC: Staff Decision Handler (Staff RBAC enforced & locked via withScriptLock_)
 */
function apiProcessTaltDecision(decisionPayload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (!decisionPayload || typeof decisionPayload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid decision payload');
    }
    const hasRow = decisionPayload.rowNum !== undefined && decisionPayload.rowNum !== null && decisionPayload.rowNum !== '';
    const row = hasRow ? Number(decisionPayload.rowNum) : null;
    const reqBookingId = String(decisionPayload.bookingId || '').trim();
    const status = String(decisionPayload.status || '').trim();
    const labRoom = String(decisionPayload.labRoom || '').trim();
    const rawSupervisor = String(decisionPayload.supervisor || '').trim();
    const matchedSup = rawSupervisor ? findSupervisorDirectoryEntry_(rawSupervisor, readSupervisorsDirectory_()) : null;
    const supervisor = matchedSup ? matchedSup.displayName : rawSupervisor;
    const rawPrepAssignee = String(decisionPayload.prepAssignee || '').trim();
    const matchedPrep = rawPrepAssignee ? findSupervisorDirectoryEntry_(rawPrepAssignee, readSupervisorsDirectory_()) : null;
    const effectivePrepAssignee = (matchedPrep ? matchedPrep.displayName : rawPrepAssignee) || supervisor;
    let feedback = String(decisionPayload.feedback || '').trim();
    const clarItems = Array.isArray(decisionPayload.clarificationItems)
      ? decisionPayload.clarificationItems.map(it => ({
        key: String(it.key || '').trim(),
        label: String(it.label || '').trim(),
        question: String(it.question || '').trim()
      })).filter(it => it.label && it.question)
      : [];

    if (hasRow && (!Number.isInteger(row) || row < 2)) {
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
    if (status === 'APPROVED' && (!getActiveLabRooms_().includes(labRoom) || !supervisor)) {
      throw new Error('VALIDATION_ERROR: Approved bookings require valid lab room and supervisor');
    }
    assertBookingInputCaps_({
      equipment: decisionPayload.equipment,
      chemicals: decisionPayload.chemicals,
      feedback: feedback,
      clarificationItems: clarItems
    });

    const decisionResult = withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const queueSheet = getValidatedQueueSheet_(backendSS);
      const existingRec = loadOwnedBookingRow_(queueSheet, row, [], true, 'review', reqBookingId);
      const targetRow = existingRec.rowNum;
      assertBookingConcurrency_(existingRec, decisionPayload);
      const dateStr = existingRec.date;
      const period = existingRec.period;
      const prevSnapshot = {
        labRoom: existingRec.labRoom,
        supervisor: existingRec.supervisor,
        status: existingRec.status,
        feedback: existingRec.feedback
      };

      const mergePrepLocks_ = (nextItems, existingItems) => {
        if (!Array.isArray(nextItems) || !Array.isArray(existingItems) || existingItems.length === 0) return nextItems;
        return nextItems.map((it, idx) => {
          if (!it || typeof it !== 'object') return it;
          const match = existingItems.find(ex => ex && String(ex.name || '').trim().toLowerCase() === String(it.name || '').trim().toLowerCase() && (ex.prepBatchId || ex.preparedBy || ex.preparedAt)) || existingItems[idx];
          if (!match) return it;
          const outItem = Object.assign({}, it);
          if (!outItem.prepBatchId && match.prepBatchId) outItem.prepBatchId = match.prepBatchId;
          if (!outItem.preparedBy && match.preparedBy) outItem.preparedBy = match.preparedBy;
          if (!outItem.preparedAt && match.preparedAt) outItem.preparedAt = match.preparedAt;
          return outItem;
        });
      };

      const invList = getLabInventoryList_();
      const nextEquip = sortItemsByInventoryOrder_(
        Array.isArray(decisionPayload.equipment)
          ? mergePrepLocks_(normalizeItemMultiUnit_(normalizeBookingItemsPayload_(decisionPayload.equipment, false), 'Equipment', invList), existingRec.equipment)
          : existingRec.equipment,
        'Equipment',
        invList
      );
      let nextChem = Array.isArray(decisionPayload.chemicals)
        ? mergePrepLocks_(normalizeItemMultiUnit_(normalizeBookingItemsPayload_(decisionPayload.chemicals, false), 'Chemical', invList), existingRec.chemicals)
        : existingRec.chemicals;

      if (Array.isArray(decisionPayload.equipment)) {
        validateBookingEquipmentRules_(period, nextEquip);
      }
      if (status !== 'REJECTED' && status !== 'UNAVAILABLE' && (status === 'APPROVED' || Array.isArray(decisionPayload.chemicals))) {
        const activeIdx = [];
        const activeChems = [];
        nextChem.forEach((ch, idx) => {
          if (String(ch.approval || '').trim() !== 'Declined') {
            activeIdx.push(idx);
            activeChems.push(ch);
          }
        });
        if (activeChems.length > 0) {
          const validatedActive = validateBookingChemicalRules_(activeChems, existingRec.grade, true);
          nextChem = nextChem.slice();
          activeIdx.forEach((origIdx, vIdx) => {
            nextChem[origIdx] = validatedActive[vIdx];
          });
        }
      }
      nextChem = sortItemsByInventoryOrder_(nextChem, 'Chemical', invList);

      if (status !== 'REJECTED' && status !== 'EXPIRED' && status !== 'UNAVAILABLE') {
        const activeChemsForStock = nextChem.filter(ch => String((ch && ch.approval) || '').trim() !== 'Declined');
        assertStockAvailable_(dateStr, period, nextEquip, activeChemsForStock, targetRow);
      }

      if (status === 'APPROVED') {
        const pendingItems = nextEquip.concat(nextChem).filter(it => {
          const isDistilled = it && typeof isDistilledWaterItem_ === 'function' && isDistilledWaterItem_(it.name);
          if (isDistilled) return false;
          const app = String((it && it.approval) || (isLabRequest_(it) ? 'Pending' : 'Bring own')).trim();
          return app === 'Pending';
        });
        if (pendingItems.length > 0) {
          const names = pendingItems.map(it => it.name || 'Unnamed item').join(', ');
          throw new Error(`VALIDATION_ERROR: Cannot set booking to APPROVED while item(s) still have Pending approval status: ${names}`);
        }
        const allQueueRows = queueSheet.getDataRange().getValues().slice(1);
        const conflicts = findTaltSlotConflicts_(allQueueRows, dateStr, period, supervisor, targetRow);
        if (conflicts.labClassConflicts.length > 0) {
          throw new Error(`VALIDATION_ERROR: ${supervisor} is already supervising a Lab Class (${conflicts.labClassConflicts[0].projectName}) during ${dateStr} (${period}) and is unavailable for selection.`);
        }
        if (!decisionPayload.forceOverride) {
          const cfg = getConfigMap_();
          const defaultCap = Number(cfg.MAX_PROJECTS_PER_ROOM) || 3;
          const maxCap = getEffectiveRoomCap_(allQueueRows, dateStr, period, labRoom, defaultCap);
          const roomCount = countApprovedRoomBookings_(allQueueRows, dateStr, period, labRoom, targetRow);
          if (roomCount >= maxCap) {
            const capNote = maxCap === 0
              ? 'Full Lab Class Block: 0'
              : (maxCap < defaultCap ? `Partial P8 Cap: ${maxCap}` : `Soft Cap: ${maxCap}`);
            return {
              ok: true,
              success: false,
              needsConfirm: true,
              message: `${labRoom} มีโครงงานที่อนุมัติแล้ว ${roomCount} โครงงานในรอบ ${dateStr} (${period}) (${capNote}) ยืนยันอนุมัติเพิ่มหรือไม่?`
            };
          }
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

      const nextEquipJson = JSON.stringify(nextEquip);
      const nextChemJson = JSON.stringify(nextChem);
      const nextClarJson = JSON.stringify(nextClarLog);
      assertSheetCellBudget_({
        'Equipment JSON': nextEquipJson,
        'Chemicals JSON': nextChemJson,
        'Feedback': feedback,
        'Clarification Log JSON': nextClarJson
      });

      queueSheet.getRange(targetRow, QUEUE_COL.COL.LAB_ROOM, 1, 5).setValues([[
        labRoom,
        supervisor,
        status,
        nextEquipJson,
        nextChemJson
      ]]);
      queueSheet.getRange(targetRow, QUEUE_COL.COL.FEEDBACK).setValue(sanitizeFormulaCell_(feedback));
      queueSheet.getRange(targetRow, QUEUE_COL.COL.CLARIFICATION_LOG_JSON).setValue(nextClarJson);

      if (existingRec.bookingId && (status === 'APPROVED' || rawPrepAssignee) && typeof upsertBookingOpsRow_ === 'function') {
        upsertBookingOpsRow_(backendSS, existingRec.bookingId, {
          prepAssignee: effectivePrepAssignee,
          updatedBy: email
        });
      }

      finalizeBookingStatusChange_(backendSS, queueSheet, targetRow, status, email, prevSnapshot, {
        syncItems: true,
        syncClarifications: status === 'NEEDS CLARIFICATION' || nextClarLog.length > 0,
        clarificationItems: clarItems,
        prepAssignee: effectivePrepAssignee,
        actorEmail: email,
        actionTimestamp: new Date().toISOString()
      });
      if (typeof recordStaffActivityAudit_ === 'function') {
        recordStaffActivityAudit_(backendSS, {
          actorEmail: email,
          action: 'TALT_DECISION',
          targetId: existingRec.bookingId || ('ROW_' + targetRow),
          before: { status: prevSnapshot.status, labRoom: prevSnapshot.labRoom, supervisor: prevSnapshot.supervisor },
          after: { status: status, labRoom: labRoom, supervisor: supervisor }
        });
      }
      recordUsageStat_('DECISION', 'ApprovalQueue', `Row ${targetRow} -> ${status}`, roleInfo.role, email);

      return { data: {}, message: `อัปเดตสถานะเป็น ${status} เรียบร้อยแล้ว` };
    });
    if (decisionResult && !decisionResult.needsConfirm && typeof drainOutbox_ === 'function') {
      try { drainOutbox_(10); } catch (drainErr) { Logger.log('[Router] Decision Outbox drain warning: ' + drainErr.message); }
    }
    return decisionResult;
  });
}

/**
 * Universal RPC: Edit Booking from Booking Logs (Staff RBAC enforced & locked via withScriptLock_).
 * Updates Status, Room, Supervisor, Equipment, Chemicals, Feedback, syncs Doc tab, logs audit row,
 * and optionally dispatches diff-only emails.
 */
function apiUpdateBookingFromLog(editPayload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (!editPayload || typeof editPayload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid booking edit payload');
    }
    // B-06: requireStaffAccess_() governs Booking Log edits; shared ADMIN_GATEWAY_PIN removed.
    if (editPayload.adminToken) {
      verifyAdminSessionToken_(editPayload.adminToken, email);
    }

    const hasRow = editPayload.rowNum !== undefined && editPayload.rowNum !== null && editPayload.rowNum !== '';
    const row = hasRow ? Number(editPayload.rowNum) : null;
    const reqBookingId = String(editPayload.bookingId || '').trim();
    const status = String(editPayload.status || '').trim();
    const labRoom = String(editPayload.labRoom || '').trim();
    const rawSupervisor = String(editPayload.supervisor || '').trim();
    const matchedSup = rawSupervisor ? findSupervisorDirectoryEntry_(rawSupervisor, readSupervisorsDirectory_()) : null;
    const supervisor = matchedSup ? matchedSup.displayName : rawSupervisor;
    const hasPrepField = Object.prototype.hasOwnProperty.call(editPayload, 'prepAssignee');
    const rawPrepAssignee = String(editPayload.prepAssignee || '').trim();
    const matchedPrep = rawPrepAssignee ? findSupervisorDirectoryEntry_(rawPrepAssignee, readSupervisorsDirectory_()) : null;
    const prepAssignee = matchedPrep ? matchedPrep.displayName : rawPrepAssignee;
    const feedback = String(editPayload.feedback || '');
    const equipment = Array.isArray(editPayload.equipment) ? editPayload.equipment : [];
    const chemicals = Array.isArray(editPayload.chemicals) ? editPayload.chemicals : [];
    const sendEmail = Boolean(editPayload.sendEmail);

    if (hasRow && (!Number.isInteger(row) || row < 2)) {
      throw new Error('VALIDATION_ERROR: Invalid target queue row');
    }
    if (!ECOSYSTEM_CONFIG.QUEUE_STATUSES.includes(status)) {
      throw new Error('VALIDATION_ERROR: Invalid booking status');
    }
    if ((status === 'REJECTED' || status === 'NEEDS CLARIFICATION') && !feedback.trim()) {
      throw new Error('VALIDATION_ERROR: Feedback is required when rejecting or requesting clarification');
    }
    if (status === 'APPROVED' && (!getActiveLabRooms_().includes(labRoom) || !supervisor)) {
      throw new Error('VALIDATION_ERROR: Approved bookings require valid lab room and supervisor');
    }
    assertBookingInputCaps_({
      equipment: equipment,
      chemicals: chemicals,
      feedback: feedback
    });

    const out = withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const queueSheet = getValidatedQueueSheet_(backendSS);
      const existingRec = loadOwnedBookingRow_(queueSheet, row, [], true, 'edit', reqBookingId);
      const targetRow = existingRec.rowNum;
      assertBookingConcurrency_(existingRec, editPayload);
      const bookingId = existingRec.bookingId;
      const period = existingRec.period;
      const projectName = existingRec.projectName;
      const prevRoom = existingRec.labRoom;
      const prevSup = existingRec.supervisor;
      const prevStatus = existingRec.status;
      const prevEquip = existingRec.equipment || [];
      const prevChem = existingRec.chemicals || [];
      const docUrl = existingRec.docUrl;
      const prevFeedback = existingRec.feedback;

      const isBlk = isLabClassBlock_(existingRec);
      // B-04: Enforce entity status rules
      if (!isBlk && status === 'UNAVAILABLE (Lab Class)') {
        throw new Error('VALIDATION_ERROR: Student booking (BK-*) cannot be set to UNAVAILABLE (Lab Class)');
      }
      if (isBlk && (status === 'APPROVED' || status === 'PENDING')) {
        throw new Error(`VALIDATION_ERROR: Lab Class block (${bookingId}) cannot be set to ${status}`);
      }
      if (status === 'APPROVED' && !isBlk) {
        const allQueueRows = queueSheet.getDataRange().getValues().slice(1);
        if (supervisor) {
          const conflicts = findTaltSlotConflicts_(allQueueRows, existingRec.date, period, supervisor, targetRow);
          if (conflicts.labClassConflicts.length > 0) {
            throw new Error(`VALIDATION_ERROR: ${supervisor} is already supervising a Lab Class (${conflicts.labClassConflicts[0].projectName}) during ${existingRec.date} (${period}) and is unavailable.`);
          }
        }
        if (!editPayload.forceOverride) {
          const cfg = getConfigMap_();
          const defaultCap = Number(cfg.MAX_PROJECTS_PER_ROOM) || 3;
          const maxCap = getEffectiveRoomCap_(allQueueRows, existingRec.date, period, labRoom, defaultCap);
          const roomCount = countApprovedRoomBookings_(allQueueRows, existingRec.date, period, labRoom, targetRow);
          if (roomCount >= maxCap) {
            throw new Error(`VALIDATION_ERROR: Room ${labRoom} is at capacity (${roomCount}/${maxCap}) for ${existingRec.date} (${period}). Pass forceOverride to override.`);
          }
        }
      }

      const mergePrepLocks_ = (nextItems, existingItems) => {
        if (!Array.isArray(nextItems) || !Array.isArray(existingItems) || existingItems.length === 0) return nextItems;
        return nextItems.map((it, idx) => {
          if (!it || typeof it !== 'object') return it;
          const match = existingItems.find(ex => ex && String(ex.name || '').trim().toLowerCase() === String(it.name || '').trim().toLowerCase() && (ex.prepBatchId || ex.preparedBy || ex.preparedAt)) || existingItems[idx];
          if (!match) return it;
          const outItem = Object.assign({}, it);
          if (!outItem.prepBatchId && match.prepBatchId) outItem.prepBatchId = match.prepBatchId;
          if (!outItem.preparedBy && match.preparedBy) outItem.preparedBy = match.preparedBy;
          if (!outItem.preparedAt && match.preparedAt) outItem.preparedAt = match.preparedAt;
          return outItem;
        });
      };

      const invList = getLabInventoryList_();
      validateBookingEquipmentRules_(period, equipment);
      const normEquip = sortItemsByInventoryOrder_(
        mergePrepLocks_(normalizeItemMultiUnit_(normalizeBookingItemsPayload_(equipment, false), 'Equipment', invList), prevEquip),
        'Equipment',
        invList
      );
      const normChems = mergePrepLocks_(normalizeItemMultiUnit_(normalizeBookingItemsPayload_(chemicals, false), 'Chemical', invList), prevChem);
      const activeChems = normChems.filter(c => c.approval !== 'Declined');
      const declinedChems = normChems.filter(c => c.approval === 'Declined');
      const validatedChems = validateBookingChemicalRules_(activeChems, existingRec.grade, true);
      const finalChems = sortItemsByInventoryOrder_(
        normChems.map(c => c.approval === 'Declined' ? declinedChems.shift() : validatedChems.shift()),
        'Chemical',
        invList
      );

      if (!isBlk && (status === 'APPROVED' || status === 'PENDING' || status === 'NEEDS CLARIFICATION')) {
        const activeChemsForStock = finalChems.filter(c => String((c && c.approval) || '').trim() !== 'Declined');
        assertStockAvailable_(existingRec.date, period, normEquip, activeChemsForStock, targetRow);
      }

      if (status === 'APPROVED') {
        const hasPendingItem = normEquip.concat(finalChems).some(it =>
          it && isLabRequest_(it) && !isDistilledWaterItem_(it.name) && String(it.approval || '').trim() === 'Pending'
        );
        if (hasPendingItem) {
          throw new Error('VALIDATION_ERROR: Cannot approve booking while lab items are still Pending. Set every requested item to Approved or Declined first.');
        }
      }

      const normEquipJson = JSON.stringify(normEquip);
      const finalChemsJson = JSON.stringify(finalChems);
      assertSheetCellBudget_({
        'Equipment JSON': normEquipJson,
        'Chemicals JSON': finalChemsJson,
        'Feedback': feedback
      });

      queueSheet.getRange(targetRow, QUEUE_COL.COL.LAB_ROOM, 1, 5).setValues([[
        labRoom,
        supervisor,
        status,
        normEquipJson,
        finalChemsJson
      ]]);
      queueSheet.getRange(targetRow, QUEUE_COL.COL.FEEDBACK).setValue(sanitizeFormulaCell_(feedback));
      const prevOpsMap = (bookingId && typeof readBookingOpsMap_ === 'function') ? readBookingOpsMap_(backendSS) : {};
      const prevPrep = (bookingId && prevOpsMap[bookingId]) ? String(prevOpsMap[bookingId].prepAssignee || '').trim() : '';
      const nextStoredPrep = hasPrepField ? prepAssignee : prevPrep;
      const prevEffectivePrep = prevPrep || prevSup;
      const nextEffectivePrep = nextStoredPrep || supervisor;
      const prepChanged = Boolean(prevEffectivePrep !== nextEffectivePrep || (hasPrepField && prevPrep !== prepAssignee));
      const supChanged = Boolean(prevSup !== supervisor);
      if (bookingId && (hasPrepField || supChanged || prepChanged) && typeof upsertBookingOpsRow_ === 'function') {
        const opsPatch = { updatedBy: email };
        if (hasPrepField) opsPatch.prepAssignee = prepAssignee;
        if (prepChanged) {
          opsPatch.prepAckBy = '';
          opsPatch.prepAckAt = '';
        }
        if (supChanged) {
          opsPatch.superviseAckBy = '';
          opsPatch.superviseAckAt = '';
        }
        upsertBookingOpsRow_(backendSS, bookingId, opsPatch);
      }
      rebuildScheduleSlotRow_(existingRec.date, period);
      SpreadsheetApp.flush();

      if (docUrl && !isBlk) {
        try {
          queueSheet.getRange(targetRow, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:PENDING');
          enqueueOutboxJob_(backendSS, {
            jobType: 'DOC_SYNC',
            bookingId: bookingId,
            dedupeKey: `DOC_SYNC|${bookingId}|STAFF_EDIT|${Date.now()}`,
            payload: { status: status }
          });
        } catch (enqDocErr) {
          Logger.log('[Router] Staff edit DOC_SYNC enqueue warning: ' + enqDocErr.message);
        }
      }

      const changes = [];
      if (prevStatus !== status) changes.push({ label: 'Approval Status', fromVal: prevStatus || '-', toVal: status });
      if (prevRoom !== labRoom) changes.push({ label: 'Assigned Lab Room', fromVal: prevRoom || '-', toVal: labRoom });
      if (prevSup !== supervisor) changes.push({ label: 'Assigned Supervisor', fromVal: prevSup || '-', toVal: supervisor });
      if (hasPrepField && prevPrep !== prepAssignee) {
        changes.push({ label: 'Assigned Prep', fromVal: prevPrep || '(Same as Supervisor)', toVal: prepAssignee || '(Same as Supervisor)' });
      }
      if ((prevFeedback || '') !== feedback) changes.push({ label: 'Feedback / Comments', fromVal: prevFeedback || '-', toVal: feedback });
      const oldEqStr = summarizeItemsList_(prevEquip, false);
      const newEqStr = summarizeItemsList_(normEquip, false);
      if (oldEqStr !== newEqStr) changes.push({ label: 'Equipment', fromVal: oldEqStr, toVal: newEqStr });
      const oldChStr = summarizeItemsList_(prevChem, true);
      const newChStr = summarizeItemsList_(finalChems, true);
      if (oldChStr !== newChStr) changes.push({ label: 'Chemicals', fromVal: oldChStr, toVal: newChStr });

      if (changes.length > 0 && bookingId) {
        const diffStamp = Date.now();
        try {
          if (sendEmail) {
            enqueueOutboxJob_(backendSS, {
              jobType: 'NOTIFY_DIFF',
              bookingId: bookingId,
              dedupeKey: `NOTIFY_DIFF|${bookingId}|STAFF|${diffStamp}`,
              payload: { changes: changes, editedBy: 'staff', actorEmail: email, skipChat: true }
            });
          }
          enqueueOutboxJob_(backendSS, {
            jobType: 'CHAT_DIFF',
            bookingId: bookingId,
            dedupeKey: `CHAT_DIFF|${bookingId}|STAFF|${diffStamp}`,
            payload: { changes: changes, editedBy: 'staff', actorEmail: email }
          });
          if ((prepChanged || supChanged) && status === 'APPROVED') {
            enqueueOutboxJob_(backendSS, {
              jobType: 'CHAT_DECISION',
              bookingId: bookingId,
              dedupeKey: `CHAT_DECISION|${bookingId}|REASSIGN|${diffStamp}`,
              payload: {
                status: 'APPROVED',
                prepAssignee: hasPrepField ? prepAssignee : (prevPrep || supervisor),
                actionTimestamp: new Date().toISOString(),
                actorEmail: email
              }
            });
          }
        } catch (enqNotifErr) {
          Logger.log('[Router] Staff edit notification enqueue warning: ' + enqNotifErr.message);
        }
      }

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

      if (typeof recordStaffActivityAudit_ === 'function') {
        recordStaffActivityAudit_(backendSS, {
          actorEmail: email,
          action: 'STAFF_EDIT',
          targetId: bookingId || ('ROW_' + targetRow),
          before: { status: prevStatus, labRoom: prevRoom, supervisor: prevSup, prepAssignee: prevPrep },
          after: { status: status, labRoom: labRoom, supervisor: supervisor, prepAssignee: hasPrepField ? prepAssignee : prevPrep }
        });
      }
      recordUsageStat_('STAFF_EDIT', projectName, `${bookingId} updated`, roleInfo.role, email);
      return { bookingId: bookingId, prepAssignee: hasPrepField ? prepAssignee : prevPrep };
    });
    if (typeof drainOutbox_ === 'function') {
      try { drainOutbox_(10); } catch (drainErr) { Logger.log('[Router] Staff edit Outbox drain warning: ' + drainErr.message); }
    }
    return { data: out, message: 'Booking updated successfully.' };
  }, false);
}

/**
 * Universal RPC: Student Clarification Response (Authenticated Project Member/Staff; Observers blocked).
 * Transitions a NEEDS CLARIFICATION booking back to PENDING review and notifies TALT.
 */
function apiSubmitStudentClarification(clarPayload) {
  return executeRpc_(() => {
    if (!clarPayload || typeof clarPayload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid clarification payload');
    }
    const { email: userEmail, roleInfo } = requireBookableAccess_();
    const matchedProjects = getMatchedProjects_(userEmail, roleInfo.isStaff);

    const hasRow = clarPayload.rowNum !== undefined && clarPayload.rowNum !== null && clarPayload.rowNum !== '';
    const row = hasRow ? Number(clarPayload.rowNum) : null;
    const reqBookingId = String(clarPayload.bookingId || '').trim();
    const note = String(clarPayload.clarificationNote || clarPayload.generalAnswer || '').trim();
    const itemAnswers = Array.isArray(clarPayload.itemAnswers)
      ? clarPayload.itemAnswers.map(a => ({
        key: String(a.key || '').trim(),
        label: String(a.label || '').trim(),
        answer: String(a.answer || '').trim()
      })).filter(a => a.label && a.answer)
      : [];

    if (hasRow && (!Number.isInteger(row) || row < 2)) {
      throw new Error('VALIDATION_ERROR: Invalid booking reference');
    }
    if (itemAnswers.length === 0 && !note) {
      throw new Error('VALIDATION_ERROR: Please enter your clarification response(s) before submitting');
    }
    assertBookingInputCaps_({
      clarificationAnswers: itemAnswers,
      clarificationNote: note
    });

    const out = withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const queueSheet = backendSS.getSheetByName('Queue');
      const rec = loadOwnedBookingRow_(queueSheet, row, matchedProjects, roleInfo.isStaff, 'clarify', reqBookingId);
      const targetRow = rec.rowNum;
      if (rec.status !== 'NEEDS CLARIFICATION') {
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
          generalQuestion: rec.feedback,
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

      const updatedFeedback = rec.feedback
        ? `${rec.feedback} | [Student Clarification]: ${joinedAnswers}`
        : `[Student Clarification]: ${joinedAnswers}`;
      const clarLogJson = JSON.stringify(clarLog);
      assertSheetCellBudget_({
        'Feedback': updatedFeedback,
        'Clarification Log JSON': clarLogJson
      });

      queueSheet.getRange(targetRow, QUEUE_COL.COL.APPROVAL_STATUS).setValue('PENDING');
      queueSheet.getRange(targetRow, QUEUE_COL.COL.FEEDBACK).setValue(sanitizeFormulaCell_(updatedFeedback));
      queueSheet.getRange(targetRow, QUEUE_COL.COL.CLARIFICATION_LOG_JSON).setValue(clarLogJson);
      if (rec.docUrl) {
        queueSheet.getRange(targetRow, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:PENDING');
      }

      rebuildScheduleSlotRow_(rec.date, rec.period);

      appendAuditLogRow_(backendSS, userEmail, {
        bookingId: rec.bookingId,
        dateStr: rec.date,
        period: rec.period,
        projectName: rec.projectName,
        actionLabel: 'CLARIFICATION SUBMITTED',
        labRoom: rec.labRoom,
        supervisor: rec.supervisor,
        feedback: joinedAnswers,
        docUrl: rec.docUrl,
        tabTitle: rec.tabTitle
      });

      if (rec.docUrl) {
        enqueueOutboxJob_(backendSS, {
          bookingId: rec.bookingId,
          jobType: 'DOC_SYNC',
          dedupeKey: ''
        });
      }
      enqueueOutboxJob_(backendSS, {
        bookingId: rec.bookingId,
        jobType: 'NOTIFY_CLARIFY',
        dedupeKey: `${rec.bookingId}|PENDING|CLARIFY_R${openRound.round || clarLog.length}`
      });
      enqueueOutboxJob_(backendSS, {
        bookingId: rec.bookingId,
        jobType: 'CHAT_CLARIFY',
        dedupeKey: `${rec.bookingId}|PENDING|CHAT_CLARIFY_R${openRound.round || clarLog.length}`
      });
      SpreadsheetApp.flush();

      return { bookingId: rec.bookingId, status: 'PENDING', syncStatus: rec.docUrl ? 'DOC:PENDING' : rec.syncStatus };
    });

    if (typeof drainOutbox_ === 'function') {
      try { drainOutbox_(10); } catch (drainErr) { Logger.log('[Router] Clarification Outbox drain warning: ' + drainErr.message); }
    }

    recordUsageStat_('SUBMIT_CLARIFICATION', 'SlotDetailModal', `${out.bookingId} returned to PENDING`, roleInfo.role, userEmail);

    return {
      data: out,
      message: 'Clarification submitted! Booking returned to Pending Review queue.'
    };
  });
}

/**
 * Student POV: Cancels an owned PENDING, NEEDS CLARIFICATION, or APPROVED booking (Observers blocked).
 * Marks status REJECTED with student cancellation note, releases Schedule/stock, and notifies staff.
 * @param {{ rowNum: number, reason?: string }} cancelPayload
 */
function apiStudentCancelBooking(cancelPayload) {
  return executeRpc_(() => {
    const { email: userEmail, roleInfo } = requireBookableAccess_();
    const matchedProjects = getMatchedProjects_(userEmail, roleInfo.isStaff);
    const hasRow = cancelPayload && cancelPayload.rowNum !== undefined && cancelPayload.rowNum !== null && cancelPayload.rowNum !== '';
    const row = hasRow ? Number(cancelPayload.rowNum) : null;
    const reqBookingId = String((cancelPayload && cancelPayload.bookingId) || '').trim();
    if (hasRow && (!Number.isInteger(row) || row < 2)) throw new Error('VALIDATION_ERROR: Invalid booking reference');
    const reason = String((cancelPayload && cancelPayload.reason) || 'Cancelled by student').trim();
    assertBookingInputCaps_({ feedback: reason });

    const out = withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const queueSheet = backendSS.getSheetByName('Queue');
      const rec = loadOwnedBookingRow_(queueSheet, row, matchedProjects, roleInfo.isStaff, 'cancel', reqBookingId);
      const targetRow = rec.rowNum;

      if (String(rec.bookingId || '').startsWith('BLK-')) throw new Error('VALIDATION_ERROR: Cannot cancel curriculum Lab Class blocks');
      if (rec.status === 'REJECTED') throw new Error('VALIDATION_ERROR: Booking is already cancelled/rejected');
      if (!roleInfo.isStaff) {
        const todayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
        if (rec.date && rec.date < todayStr) {
          throw new Error('VALIDATION_ERROR: Past bookings cannot be cancelled online. Please contact lab staff.');
        }
        const hasPreppedChem = (rec.chemicals || []).some(ch => ch && String(ch.prepBatchId || '').trim() !== '');
        if (hasPreppedChem) {
          throw new Error('VALIDATION_ERROR: Chemicals for this booking have already been prepared by lab staff. Please contact lab staff to cancel.');
        }
      }

      const actorDisplay = resolveActorDisplayName_(userEmail, readSupervisorsDirectory_(), 'Student');
      const note = `Cancelled by student (${actorDisplay}): ${reason}`;
      assertSheetCellBudget_({ 'Feedback': note });
      queueSheet.getRange(targetRow, QUEUE_COL.COL.APPROVAL_STATUS).setValue('REJECTED');
      queueSheet.getRange(targetRow, QUEUE_COL.COL.FEEDBACK).setValue(sanitizeFormulaCell_(note));
      finalizeBookingStatusChange_(backendSS, queueSheet, targetRow, 'REJECTED', userEmail, {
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
    if (typeof drainOutbox_ === 'function') {
      try { drainOutbox_(10); } catch (drainErr) { Logger.log('[Router] Student cancel Outbox drain warning: ' + drainErr.message); }
    }
    return { data: out, message: 'Booking cancelled and slot released.' };
  }, false);
}

/**
 * Student POV: Edits equipment, chemicals, procedure, waste disposal, and notes on an owned PENDING/NEEDS CLARIFICATION booking (Observers blocked).
 * @param {{ rowNum: number, equipment: Array, chemicals: Array, procedure: string, wasteDisposal: string, notes: string }} editPayload
 */
function apiStudentUpdateBooking(editPayload) {
  return executeRpc_(() => {
    const { email: userEmail, roleInfo } = requireBookableAccess_();
    const matchedProjects = getMatchedProjects_(userEmail, roleInfo.isStaff);
    const hasRow = editPayload && editPayload.rowNum !== undefined && editPayload.rowNum !== null && editPayload.rowNum !== '';
    const row = hasRow ? Number(editPayload.rowNum) : null;
    const reqBookingId = String((editPayload && editPayload.bookingId) || '').trim();
    if (hasRow && (!Number.isInteger(row) || row < 2)) throw new Error('VALIDATION_ERROR: Invalid booking reference');

    const equip = Array.isArray(editPayload.equipment) ? editPayload.equipment : [];
    const chems = Array.isArray(editPayload.chemicals) ? editPayload.chemicals : [];
    const proc = String(editPayload.procedure || '').trim();
    const waste = String(editPayload.wasteDisposal || '').trim();
    const notes = String(editPayload.notes || '').trim();
    const nextWaste = normalizeWasteDisposalPayload_(waste, editPayload.wasteDisposalItems);
    if (!proc || !nextWaste) throw new Error('VALIDATION_ERROR: Procedure and Waste Disposal Plan are required');
    assertBookingInputCaps_({
      equipment: equip,
      chemicals: chems,
      procedure: proc,
      notes: notes,
      wasteDisposal: nextWaste,
      wasteDisposalItems: editPayload.wasteDisposalItems,
      riskAssessment: editPayload.riskAssessment
    });

    const out = withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const queueSheet = backendSS.getSheetByName('Queue');
      const rec = loadOwnedBookingRow_(queueSheet, row, matchedProjects, roleInfo.isStaff, 'edit', reqBookingId);
      const targetRow = rec.rowNum;

      if (rec.status !== 'PENDING' && rec.status !== 'NEEDS CLARIFICATION') {
        throw new Error('VALIDATION_ERROR: Only PENDING or NEEDS CLARIFICATION bookings can be edited');
      }

      const invList = getLabInventoryList_();
      const safeEquip = sanitizeStudentItems_(equip, rec.equipment, 'Equipment');
      const safeChems = sanitizeStudentItems_(chems, rec.chemicals, 'Chemical');
      validateBookingEquipmentRules_(rec.period, safeEquip);
      const normEquip = sortItemsByInventoryOrder_(
        normalizeItemMultiUnit_(safeEquip, 'Equipment', invList),
        'Equipment',
        invList
      );
      const validatedChems = sortItemsByInventoryOrder_(
        validateBookingChemicalRules_(
          normalizeItemMultiUnit_(safeChems, 'Chemical', invList),
          rec.grade,
          roleInfo.isStaff
        ),
        'Chemical',
        invList
      );
      assertStockAvailable_(rec.date, rec.period, normEquip, validatedChems, targetRow);
      const nextRisk = Array.isArray(editPayload.riskAssessment)
        ? normalizeRiskAssessmentPayload_(editPayload.riskAssessment)
        : rec.riskAssessment;
      const normEquipJson = JSON.stringify(normEquip);
      const validChemJson = JSON.stringify(validatedChems);
      const nextRiskJson = JSON.stringify(nextRisk);
      assertSheetCellBudget_({
        'Equipment JSON': normEquipJson,
        'Chemicals JSON': validChemJson,
        'Procedure': proc,
        'Waste Disposal': nextWaste,
        'Student Notes': notes,
        'Risk Assessment JSON': nextRiskJson
      });
      queueSheet.getRange(targetRow, QUEUE_COL.COL.EQUIPMENT_JSON, 1, 2).setValues([[normEquipJson, validChemJson]]);
      queueSheet.getRange(targetRow, QUEUE_COL.COL.PROCEDURE, 1, 3).setValues([[
        sanitizeFormulaCell_(proc),
        sanitizeFormulaCell_(nextWaste),
        sanitizeFormulaCell_(notes)
      ]]);
      queueSheet.getRange(targetRow, QUEUE_COL.COL.RISK_ASSESSMENT_JSON).setValue(nextRiskJson);
      const hasSessionGroup = Object.prototype.hasOwnProperty.call(editPayload, 'sessionGroup');
      const hasOvernightHold = Object.prototype.hasOwnProperty.call(editPayload, 'overnightHold');
      if ((hasSessionGroup || hasOvernightHold) && rec.bookingId && typeof upsertBookingOpsRow_ === 'function') {
        const opsPatch = { updatedBy: userEmail, actorEmail: userEmail };
        if (hasSessionGroup) opsPatch.sessionGroup = String(editPayload.sessionGroup || '').trim();
        if (hasOvernightHold) opsPatch.overnightHold = Boolean(editPayload.overnightHold);
        upsertBookingOpsRow_(backendSS, rec.bookingId, opsPatch);
      }
      SpreadsheetApp.flush();

      if (rec.docUrl) {
        try {
          queueSheet.getRange(targetRow, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:PENDING');
          enqueueOutboxJob_(backendSS, {
            jobType: 'DOC_SYNC',
            bookingId: rec.bookingId,
            dedupeKey: `DOC_SYNC|${rec.bookingId}|STUDENT_EDIT|${Date.now()}`,
            payload: { status: rec.status }
          });
        } catch (enqDocErr) {
          Logger.log('[Router] Student edit DOC_SYNC enqueue warning: ' + enqDocErr.message);
        }
      }

      const changes = [];
      const oldEq = summarizeItemsList_(rec.equipment || [], false);
      const newEq = summarizeItemsList_(normEquip, false);
      if (oldEq !== newEq) changes.push({ label: 'Equipment', fromVal: oldEq, toVal: newEq });
      const oldCh = summarizeItemsList_(rec.chemicals || [], true);
      const newCh = summarizeItemsList_(validatedChems, true);
      if (oldCh !== newCh) changes.push({ label: 'Chemicals', fromVal: oldCh, toVal: newCh });
      if (String(rec.procedure || '').trim() !== proc) changes.push({ label: 'Procedure', fromVal: rec.procedure || '-', toVal: proc });
      if (String(rec.wasteDisposal || '').trim() !== nextWaste) changes.push({ label: 'Waste Disposal', fromVal: rec.wasteDisposal || '-', toVal: nextWaste });
      if (String(rec.notes || '').trim() !== notes) changes.push({ label: 'Student Notes', fromVal: rec.notes || '-', toVal: notes });

      if (changes.length > 0 && rec.bookingId) {
        const stuDiffStamp = Date.now();
        try {
          enqueueOutboxJob_(backendSS, {
            jobType: 'NOTIFY_DIFF',
            bookingId: rec.bookingId,
            dedupeKey: `NOTIFY_DIFF|${rec.bookingId}|STUDENT|${stuDiffStamp}`,
            payload: { changes: changes, editedBy: 'student', actorEmail: userEmail, skipChat: true }
          });
          enqueueOutboxJob_(backendSS, {
            jobType: 'CHAT_DIFF',
            bookingId: rec.bookingId,
            dedupeKey: `CHAT_DIFF|${rec.bookingId}|STUDENT|${stuDiffStamp}`,
            payload: { changes: changes, editedBy: 'student', actorEmail: userEmail }
          });
        } catch (enqNotifErr) {
          Logger.log('[Router] Student edit notification enqueue warning: ' + enqNotifErr.message);
        }
      }
      recordUsageStat_('STUDENT_EDIT', rec.projectName, `${rec.bookingId} updated`, roleInfo.role, userEmail);
      return { bookingId: rec.bookingId };
    });
    if (typeof drainOutbox_ === 'function') {
      try { drainOutbox_(10); } catch (drainErr) { Logger.log('[Router] Student edit Outbox drain warning: ' + drainErr.message); }
    }
    return { data: out, message: 'Booking updated successfully.' };
  }, false);
}

/**
 * Universal RPC: Sandbox Pre-Test Cleanup (Staff RBAC enforced; restricted strictly to Dummy Test & TEST_DOC_ID).
 * Deletes prior Dummy Test Queue rows, matching audit logs, rebuilds Schedule rows, and deletes stored Booking Tabs
 * while preserving Tab 1 (Proposal Info).
 */
function apiCleanupDummyTestData() {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (String(roleInfo.role || '').toUpperCase() !== 'ADMIN') {
      throw new Error('AUTH_DENIED: Admin role required for sandbox cleanup');
    }
    if (PropertiesService.getScriptProperties().getProperty('ENABLE_DESTRUCTIVE_OPS') !== 'true') {
      throw new Error('AUTH_DENIED: Destructive operations are disabled (ENABLE_DESTRUCTIVE_OPS !== "true")');
    }
    const summary = cleanupDummyTestArtifacts_();
    recordUsageStat_('CLEANUP_DUMMY_TEST', 'TestHarness', `Removed ${summary.removedQueueRows} booking(s) & ${summary.deletedTabsCount} Doc tab(s)`, roleInfo.role, email);
    return { data: summary, message: 'Dummy Test environment cleaned up successfully' };
  });
}

/**
 * Staff RPC: Mass-updates Subject (Col V) across Lab Class slots (BLK-) matching a lab title or explicit rows.
 * Sends zero emails or Space notifications.
 * @param {{ subject: string, rowNums?: Array<number>, matchTitle?: string }} payload
 * @returns {Object} Result<T> envelope
 */
function apiMassUpdateLabClassSubject(payload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (!payload || typeof payload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid mass-edit subject payload');
    }
    const subject = String(payload.subject || '').trim();
    if (!getActiveLabClassSubjects_().includes(subject)) {
      throw new Error('VALIDATION_ERROR: Select a valid Lab Class Subject');
    }
    const matchTitle = String(payload.matchTitle || '').trim().toLowerCase();
    const explicitRows = Array.isArray(payload.rowNums)
      ? payload.rowNums.map(Number).filter(n => Number.isInteger(n) && n >= 2)
      : [];
    const explicitIds = Array.isArray(payload.bookingIds)
      ? payload.bookingIds.map(x => String(x || '').trim()).filter(Boolean)
      : [];
    if (!matchTitle && explicitRows.length === 0 && explicitIds.length === 0) {
      throw new Error('VALIDATION_ERROR: Target lab title or slot bookingIds are required');
    }

    const updatedCount = withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const queueSheet = getValidatedQueueSheet_(backendSS);
      ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);
      const rowWidth = getQueueReadWidth_(queueSheet);
      const lastRow = queueSheet.getLastRow();
      if (lastRow < 2) return 0;

      const targets = [];
      if (explicitIds.length > 0) {
        if (explicitRows.length > 0 && explicitRows.length !== explicitIds.length) {
          throw new Error('STALE_ROW_RELOAD: Selected row count does not match bookingIds. Please reload.');
        }
        explicitIds.forEach((bId, idx) => {
          const hintRow = explicitRows.length === explicitIds.length ? explicitRows[idx] : null;
          const rec = loadOwnedBookingRow_(queueSheet, hintRow, [], true, 'update subject', bId);
          if (!String(rec.bookingId || '').startsWith('BLK-')) {
            throw new Error(`VALIDATION_ERROR: Row ${rec.rowNum} (${rec.bookingId}) is a student booking — Subject mass-edit applies to Lab Classes only`);
          }
          targets.push({ rowNum: rec.rowNum, rec: rec });
        });
      } else if (matchTitle) {
        const allRows = queueSheet.getRange(2, 1, lastRow - 1, rowWidth).getValues();
        allRows.forEach((r, idx) => {
          const rec = parseQueueRow_(r, idx + 2);
          if (String(rec.bookingId || '').startsWith('BLK-') && rec.projectName.toLowerCase().trim() === matchTitle) {
            targets.push({ rowNum: idx + 2, rec: rec });
          }
        });
      } else {
        throw new Error('STALE_ROW_RELOAD: Expected bookingIds are required when targeting explicit rows. Please reload.');
      }

      if (targets.length === 0) {
        throw new Error('VALIDATION_ERROR: No matching Lab Class slots found');
      }
      targets.forEach(({ rowNum }) => {
        queueSheet.getRange(rowNum, QUEUE_COL.COL.SUBJECT).setValue(sanitizeFormulaCell_(subject));
      });
      appendAuditLogRow_(backendSS, email, {
        bookingId: targets.map(t => t.rec.bookingId).slice(0, 3).join(', ') + (targets.length > 3 ? ` (+${targets.length - 3})` : ''),
        dateStr: targets[0].rec.date,
        period: targets[0].rec.period,
        projectName: targets[0].rec.projectName,
        actionLabel: 'BULK_SUBJECT_UPDATE',
        labRoom: targets[0].rec.labRoom,
        supervisor: targets[0].rec.supervisor,
        feedback: `Mass-updated Subject to "${subject}" across ${targets.length} Lab Class slot(s)`
      });
      recordUsageStat_('MASS_EDIT_SUBJECT', 'RoomBlocker', `${targets.length} slot(s) -> ${subject}`, roleInfo.role, email);
      return targets.length;
    });

    return { data: { count: updatedCount, subject: subject }, message: `Updated Subject to "${subject}" across ${updatedCount} Lab Class slot(s).` };
  });
}

/**
 * Staff RPC: Bulk actions from Booking Logs (NO Bulk Approve; NEVER deletes student bookings; zero bulk notifications).
 * @param {{ action: string, rowNums: Array<number>, supervisor?: string, subject?: string, feedback?: string, adminPin?: string }} bulkPayload
 * @returns {Object} Result<T> envelope
 */
function apiBulkManageBookingLogs(bulkPayload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (!bulkPayload || typeof bulkPayload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid bulk action payload');
    }
    const action = String(bulkPayload.action || '').trim().toUpperCase();
    const allowedActions = ['ASSIGN_TALT', 'REJECT', 'RELEASE_LAB_CLASS', 'DELETE_FROM_LOGS', 'ASSIGN_SUBJECT'];
    if (!allowedActions.includes(action)) {
      throw new Error('VALIDATION_ERROR: Unsupported bulk action (Bulk Approve is disabled)');
    }
    const bookingIds = Array.isArray(bulkPayload.bookingIds)
      ? [...new Set(bulkPayload.bookingIds.map(x => String(x || '').trim()).filter(Boolean))]
      : [];
    const rowNums = Array.isArray(bulkPayload.rowNums)
      ? bulkPayload.rowNums.map(Number).filter(n => Number.isInteger(n) && n >= 2)
      : [];
    if (bookingIds.length === 0 && rowNums.length === 0) {
      throw new Error('VALIDATION_ERROR: Select at least one Booking Log entry');
    }

    if (action === 'DELETE_FROM_LOGS') {
      // B-06: Restrict DELETE_FROM_LOGS to verified Admin role
      requireAdminAccess_();
      if (bulkPayload.adminToken) {
        verifyAdminSessionToken_(bulkPayload.adminToken, email);
      } else if (bulkPayload.adminPin) {
        verifyAdminGatewayPin_(bulkPayload.adminPin, email);
      }
    }

    const directory = readSupervisorsDirectory_();
    const actorDisplay = resolveActorDisplayName_(email, directory, 'Lab Staff');

    let supervisorDisplay = '';
    if (action === 'ASSIGN_TALT') {
      const rawSup = String(bulkPayload.supervisor || '').trim();
      if (!rawSup) throw new Error('VALIDATION_ERROR: Please choose a supervisor to assign');
      const matched = rawSup.toLowerCase() === 'staff' ? null : findSupervisorDirectoryEntry_(rawSup, directory);
      supervisorDisplay = matched ? matched.displayName : rawSup;
    }

    let subjectVal = '';
    if (action === 'ASSIGN_SUBJECT') {
      subjectVal = String(bulkPayload.subject || '').trim();
      if (!getActiveLabClassSubjects_().includes(subjectVal)) {
        throw new Error('VALIDATION_ERROR: Select a valid Lab Class Subject');
      }
    }

    const feedbackVal = String(bulkPayload.feedback || '').trim();
    if (action === 'REJECT' && !feedbackVal) {
      throw new Error('VALIDATION_ERROR: Rejection reason / feedback is required for Bulk Reject');
    }
    assertBookingInputCaps_({ feedback: feedbackVal });
    if (bookingIds.length === 0) {
      throw new Error('STALE_ROW_RELOAD: Expected bookingIds are required for bulk log actions. Please reload.');
    }
    if (rowNums.length > 0 && rowNums.length !== bookingIds.length) {
      throw new Error('STALE_ROW_RELOAD: Selected row count does not match bookingIds. Please reload.');
    }

    const outCount = withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const queueSheet = getValidatedQueueSheet_(backendSS);
      ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);
      const allQueueRows = queueSheet.getDataRange().getValues().slice(1);

      const records = bookingIds.map((bId, idx) => {
        const hintRow = rowNums.length === bookingIds.length ? rowNums[idx] : null;
        const loaded = loadOwnedBookingRow_(queueSheet, hintRow, [], true, 'bulk manage', bId);
        return {
          rowNum: loaded.rowNum,
          rec: loaded
        };
      });

      // Validate eligibility for every selected row before mutating any row
      records.forEach(({ rowNum, rec }) => {
        const isBlk = String(rec.bookingId || '').startsWith('BLK-');
        if (['ASSIGN_TALT', 'RELEASE_LAB_CLASS', 'DELETE_FROM_LOGS', 'ASSIGN_SUBJECT'].includes(action) && !isBlk) {
          throw new Error(`VALIDATION_ERROR: ${action} applies to Lab Class slots (BLK-) only — student booking ${rec.bookingId} (row ${rowNum}) cannot be modified or deleted`);
        }
        if (action === 'REJECT' && ['REJECTED', 'EXPIRED'].includes(rec.status)) {
          throw new Error(`VALIDATION_ERROR: Booking ${rec.bookingId} is already ${rec.status}`);
        }
        if (action === 'ASSIGN_TALT') {
          if (rec.openSlots !== null && rec.openSlots > 0) {
            throw new Error(`VALIDATION_ERROR: Partial P8 setup block ${rec.bookingId} has no TALT supervision and cannot be assigned a supervisor.`);
          }
          if (supervisorDisplay.toLowerCase() !== 'staff') {
            const conflicts = findTaltSlotConflicts_(allQueueRows, rec.date, rec.period, supervisorDisplay, rowNum);
            if (conflicts.labClassConflicts.length > 0) {
              throw new Error(`VALIDATION_ERROR: ${supervisorDisplay} is already supervising a Lab Class (${conflicts.labClassConflicts[0].projectName}) during ${rec.date} (${rec.period}) and is unavailable.`);
            }
          }
        }
      });

      // B-04: Intra-batch (date, period) TALT double-booking guard for ASSIGN_TALT
      if (action === 'ASSIGN_TALT' && supervisorDisplay.toLowerCase() !== 'staff') {
        const seenAssignSlots = new Set();
        records.forEach(({ rec }) => {
          const slotKey = `${rec.date}|${rec.period}`;
          if (seenAssignSlots.has(slotKey)) {
            throw new Error(`VALIDATION_ERROR: Intra-batch TALT double-booking: ${supervisorDisplay} cannot be assigned to multiple Lab Classes during ${rec.date} (${rec.period}).`);
          }
          seenAssignSlots.add(slotKey);
        });
      }

      const slotsToRebuild = new Set();
      if (action === 'DELETE_FROM_LOGS') {
        records.slice().sort((a, b) => b.rowNum - a.rowNum).forEach(({ rowNum, rec }) => {
          queueSheet.deleteRow(rowNum);
          slotsToRebuild.add(`${rec.date}|${rec.period}`);
          appendAuditLogRow_(backendSS, email, {
            bookingId: rec.bookingId,
            dateStr: rec.date,
            period: rec.period,
            projectName: rec.projectName,
            actionLabel: 'LAB_CLASS_DELETED',
            labRoom: rec.labRoom,
            supervisor: rec.supervisor,
            feedback: `Deleted from logs by ${actorDisplay}`
          });
        });
      } else {
        records.forEach(({ rowNum, rec }) => {
          const isBlk = String(rec.bookingId || '').startsWith('BLK-');
          if (action === 'ASSIGN_TALT') {
            queueSheet.getRange(rowNum, QUEUE_COL.COL.ASSIGNED_SUPERVISOR).setValue(supervisorDisplay);
            slotsToRebuild.add(`${rec.date}|${rec.period}`);
            appendAuditLogRow_(backendSS, email, {
              bookingId: rec.bookingId, dateStr: rec.date, period: rec.period,
              projectName: rec.projectName, actionLabel: 'BULK_ASSIGN_TALT',
              labRoom: rec.labRoom, supervisor: supervisorDisplay,
              feedback: `Supervisor assigned to ${supervisorDisplay} by ${actorDisplay}`
            });
          } else if (action === 'ASSIGN_SUBJECT') {
            queueSheet.getRange(rowNum, QUEUE_COL.COL.SUBJECT).setValue(sanitizeFormulaCell_(subjectVal));
            appendAuditLogRow_(backendSS, email, {
              bookingId: rec.bookingId, dateStr: rec.date, period: rec.period,
              projectName: rec.projectName, actionLabel: 'BULK_SUBJECT_UPDATE',
              labRoom: rec.labRoom, supervisor: rec.supervisor,
              feedback: `Subject set to ${subjectVal} by ${actorDisplay}`
            });
          } else if (action === 'RELEASE_LAB_CLASS') {
            const relNote = `Lab Class slot released by ${actorDisplay}`;
            queueSheet.getRange(rowNum, QUEUE_COL.COL.APPROVAL_STATUS).setValue('REJECTED');
            queueSheet.getRange(rowNum, QUEUE_COL.COL.FEEDBACK).setValue(sanitizeFormulaCell_(relNote));
            slotsToRebuild.add(`${rec.date}|${rec.period}`);
            appendAuditLogRow_(backendSS, email, {
              bookingId: rec.bookingId, dateStr: rec.date, period: rec.period,
              projectName: rec.projectName, actionLabel: 'LAB_CLASS_RELEASED',
              labRoom: rec.labRoom, supervisor: rec.supervisor, feedback: relNote
            });
          } else if (action === 'REJECT') {
            const rejNote = isBlk ? `Lab Class released by ${actorDisplay}: ${feedbackVal}` : feedbackVal;
            queueSheet.getRange(rowNum, QUEUE_COL.COL.APPROVAL_STATUS).setValue('REJECTED');
            queueSheet.getRange(rowNum, QUEUE_COL.COL.FEEDBACK).setValue(sanitizeFormulaCell_(rejNote));
            slotsToRebuild.add(`${rec.date}|${rec.period}`);
            if (!isBlk && rec.docUrl) {
              try {
                queueSheet.getRange(rowNum, QUEUE_COL.COL.SYNC_STATUS).setValue('DOC:PENDING');
                enqueueOutboxJob_(backendSS, {
                  jobType: 'DOC_SYNC',
                  bookingId: rec.bookingId,
                  dedupeKey: `DOC_SYNC|${rec.bookingId}|BULK_REJECT|${Date.now()}`,
                  payload: { status: 'REJECTED' }
                });
              } catch (enqErr) {
                Logger.log('[BulkReject] DOC_SYNC enqueue warning: ' + enqErr.message);
              }
            }
            appendAuditLogRow_(backendSS, email, {
              bookingId: rec.bookingId, dateStr: rec.date, period: rec.period,
              projectName: rec.projectName, actionLabel: 'BULK_REJECT',
              labRoom: rec.labRoom, supervisor: rec.supervisor, feedback: rejNote,
              docUrl: rec.docUrl, tabTitle: rec.tabTitle
            });
          }
        });
      }

      const batchPairs = [];
      slotsToRebuild.forEach(pair => {
        const parts = pair.split('|');
        batchPairs.push({ dateStr: parts[0], period: parts[1] });
      });
      rebuildScheduleSlotsBatch_(batchPairs);
      SpreadsheetApp.flush();
      recordUsageStat_(`BULK_${action}`, 'BookingLogs', `${records.length} row(s)`, roleInfo.role, email);
      return records.length;
    });

    return {
      data: { action: action, count: outCount },
      message: `Bulk ${action} applied to ${outCount} entry/entries (no notifications sent).`
    };
  });
}

/**
 * Staff RPC: Recomputes stock solution preparation batch server-side from selected approved chemical requests,
 * stamps prepBatchId/preparedBy/preparedAt onto Queue!Chemicals JSON (locking checkboxes), appends to
 * Backend!ChemicalPrepLog, and logs telemetry to Backend!Stats.
 * @param {{ chemicalName: string, requests: Array<{ rowNum: number, chemIdx: number }> }} batchPayload
 * @returns {Object} Result<T> envelope
 */
function apiSubmitChemicalPrepBatch(batchPayload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (!batchPayload || typeof batchPayload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid chemical preparation batch payload');
    }
    const chemicalName = String(batchPayload.chemicalName || '').trim();
    const rawRequests = Array.isArray(batchPayload.requests) ? batchPayload.requests : [];
    if (!chemicalName || rawRequests.length === 0) {
      throw new Error('VALIDATION_ERROR: Select a chemical and at least one approved request');
    }

    const dedupMap = new Map();
    rawRequests.forEach(req => {
      const rowNum = Number(req && req.rowNum);
      const chemIdx = Number(req && req.chemIdx);
      const reqBookingId = String((req && req.bookingId) || '').trim();
      if (!Number.isInteger(rowNum) || rowNum < 2 || !Number.isInteger(chemIdx) || chemIdx < 0) {
        throw new Error('VALIDATION_ERROR: Invalid request reference in chemical prep batch');
      }
      if (!reqBookingId) {
        throw new Error('CONFLICT_RELOAD: Missing bookingId reference in chemical prep batch. Please refresh and retry.');
      }
      dedupMap.set(`${rowNum}:${chemIdx}`, { rowNum, chemIdx, bookingId: reqBookingId });
    });
    const targets = Array.from(dedupMap.values());

    const chemMeta = findChemicalInventoryMeta_(getLabInventoryList_(), chemicalName);
    if (!chemMeta || chemMeta.maxConcValue == null || !chemMeta.maxConcUnit) {
      throw new Error(`VALIDATION_ERROR: "${chemicalName}" is not configured with CLEAPSS concentration limits in Lab Inventory`);
    }

    return withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const queueSheet = backendSS.getSheetByName('Queue');
      if (!queueSheet) throw new Error('ไม่พบแท็บ Queue ใน Backend Workbook');
      ensureBackendHeaders_(queueSheet, BACKEND_QUEUE_HEADERS_);
      const prepSheet = ensureChemicalPrepLogSheet_(backendSS);

      const rowWidth = getQueueReadWidth_(queueSheet);
      const lastRow = queueSheet.getLastRow();
      const rowRecCache = {};
      const matchedItems = [];

      targets.forEach(t => {
        if (t.rowNum > lastRow) {
          throw new Error(`VALIDATION_ERROR: Queue row ${t.rowNum} does not exist`);
        }
        if (!rowRecCache[t.rowNum]) {
          const rVals = queueSheet.getRange(t.rowNum, 1, 1, rowWidth).getValues()[0];
          rowRecCache[t.rowNum] = parseQueueRow_(rVals, t.rowNum);
        }
        const rec = rowRecCache[t.rowNum];
        if (!t.bookingId || rec.bookingId !== t.bookingId) {
          throw new Error(`CONFLICT_RELOAD: Queue row ${t.rowNum} no longer matches booking ${t.bookingId || '(missing)'} (found ${rec.bookingId || 'empty'}). Please refresh and retry.`);
        }
        if (!rec.bookingId || String(rec.bookingId).startsWith('BLK-') || rec.status !== 'APPROVED') {
          throw new Error(`VALIDATION_ERROR: Booking ${rec.bookingId || t.rowNum} must be APPROVED before prepping`);
        }
        const ch = rec.chemicals[t.chemIdx];
        if (!ch) {
          throw new Error(`VALIDATION_ERROR: Chemical entry #${t.chemIdx + 1} not found in ${rec.bookingId}`);
        }
        if (String(ch.name || '').trim().toLowerCase() !== chemMeta.name.toLowerCase()) {
          throw new Error(`VALIDATION_ERROR: Chemical mismatch in ${rec.bookingId} (${ch.name} vs ${chemMeta.name})`);
        }
        if (!isLabRequest_(ch) || ch.approval !== 'Approved') {
          throw new Error(`VALIDATION_ERROR: ${chemMeta.name} in ${rec.bookingId} is not Approved from lab`);
        }
        if (ch.prepBatchId) {
          throw new Error(`VALIDATION_ERROR: ${chemMeta.name} in ${rec.bookingId} is already prepared and locked (${ch.prepBatchId})`);
        }
        matchedItems.push(Object.assign({}, ch, {
          rowNum: t.rowNum,
          chemIdx: t.chemIdx,
          bookingId: rec.bookingId,
          projectId: rec.projectId || '',
          projectName: rec.projectName,
          labRoom: rec.labRoom || '',
          date: rec.date,
          period: rec.period
        }));
      });

      const batch = calculateChemicalPrepBatch_(chemMeta, matchedItems);
      const nowDate = new Date();
      const tsPart = Utilities.formatDate(nowDate, ECOSYSTEM_CONFIG.TIMEZONE, 'yyyyMMdd-HHmmss');
      const prepBatchId = `PREP-${tsPart}-${Utilities.getUuid().slice(0, 4).toUpperCase()}`;
      const preparedAt = Utilities.formatDate(nowDate, ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');

      const touchedRows = new Set();
      batch.items.forEach(it => {
        const rec = rowRecCache[it.rowNum];
        rec.chemicals[it.chemIdx] = Object.assign({}, rec.chemicals[it.chemIdx], {
          prepBatchId: prepBatchId,
          preparedBy: email,
          preparedAt: preparedAt,
          calcMaxEqVolMl: it.maxEqVolMl
        });
        touchedRows.add(it.rowNum);
      });

      touchedRows.forEach(rNum => {
        queueSheet.getRange(rNum, QUEUE_COL.COL.CHEMICALS_JSON).setValue(JSON.stringify(rowRecCache[rNum].chemicals));
      });

      const includedRequestsJson = batch.items.map(it => ({
        bookingId: it.bookingId,
        rowNum: it.rowNum,
        chemIdx: it.chemIdx,
        projectId: it.projectId || '',
        projectName: it.projectName,
        labRoom: it.labRoom || '',
        date: it.date,
        period: it.period,
        reqConc: it.reqConcValue,
        reqUnit: it.reqConcUnit,
        reqVolMl: Number(it.qty) || 0,
        maxEqVolMl: it.maxEqVolMl
      }));

      prepSheet.appendRow([
        prepBatchId,
        nowDate,
        sanitizeFormulaCell_(email),
        sanitizeFormulaCell_(batch.chemicalName),
        sanitizeFormulaCell_(batch.formula),
        batch.cabinetType,
        batch.maxConcLabel,
        batch.totalUsageMl,
        batch.flaskSplitLabel,
        batch.totalPreparedMl,
        sanitizeFormulaCell_(batch.soluteUsedText),
        batch.remainingMl,
        sanitizeFormulaCell_(batch.prepNote),
        JSON.stringify(includedRequestsJson),
        'PLANNED',
        '',
        '',
        preparedAt
      ]);

      recordUsageStat_(
        'CHEM_PREP_BATCH',
        'ChemicalPrep',
        `${prepBatchId} | ${batch.chemicalName}: ${batch.soluteUsedText} in ${batch.flaskSplitLabel} (Used ${formatPrepNum_(batch.totalUsageMl)}mL, Rem ${formatPrepNum_(batch.remainingMl)}mL)`,
        roleInfo.role,
        email
      );

      return {
        data: {
          batchId: prepBatchId,
          batchRecord: {
            batchId: prepBatchId,
            preparedAt: preparedAt,
            preparedBy: email,
            chemicalName: batch.chemicalName,
            formula: batch.formula,
            cabinetType: batch.cabinetType,
            targetMaxConc: batch.maxConcLabel,
            totalUsageMl: batch.totalUsageMl,
            flaskSplit: batch.flaskSplitLabel,
            totalPreparedMl: batch.totalPreparedMl,
            soluteUsedText: batch.soluteUsedText,
            remainingMl: batch.remainingMl,
            prepNote: batch.prepNote,
            includedRequests: includedRequestsJson,
            status: 'PLANNED',
            completedBy: '',
            completedAt: '',
            updatedAt: preparedAt
          }
        },
        message: `Recorded preparation batch ${prepBatchId} (${batch.chemicalName}) and locked ${batch.items.length} request(s).`
      };
    });
  });
}

/**
 * Staff RPC (v3.5.0): Lifecycle management for a recorded Backend!ChemicalPrepLog batch.
 * Supports COMPLETE (confirm prepared), EDIT (notes/quantities/prep details), and CANCEL
 * (marks CANCELLED and cleanly unlocks linked Queue!Chemicals prepBatchId entries).
 * Enforces optimistic concurrency via expectedStatus / expectedUpdatedAt under ScriptLock.
 * Logs to Backend!Logs and Backend!Stats without firing student emails.
 * @param {{ batchId: string, action: string, expectedStatus?: string, expectedUpdatedAt?: string, prepNote?: string, soluteUsedText?: string, flaskSplit?: string, totalPreparedMl?: number, totalUsageMl?: number, remainingMl?: number, reason?: string }} payload
 * @returns {Object} Result<T> envelope
 */
function apiUpdateChemicalPrepBatch(payload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (!payload || typeof payload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid chemical prep update payload');
    }
    const batchId = String(payload.batchId || '').trim();
    const action = String(payload.action || '').trim().toUpperCase();
    if (!batchId) {
      throw new Error('VALIDATION_ERROR: batchId is required');
    }
    if (!['COMPLETE', 'EDIT', 'CANCEL'].includes(action)) {
      throw new Error('VALIDATION_ERROR: Unsupported action (must be COMPLETE, EDIT, or CANCEL)');
    }

    return withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const prepSheet = ensureChemicalPrepLogSheet_(backendSS);
      const lastRow = prepSheet.getLastRow();
      if (lastRow < 2) {
        throw new Error(`NOT_FOUND: Chemical prep batch ${batchId} not found`);
      }

      const colCount = ECOSYSTEM_CONFIG.CHEMICAL_PREP_LOG_HEADERS.length;
      const rows = prepSheet.getRange(2, 1, lastRow - 1, colCount).getValues();
      let matchIdx = -1;
      for (let i = 0; i < rows.length; i++) {
        if (String(rows[i][0] || '').trim() === batchId) {
          matchIdx = i;
          break;
        }
      }
      if (matchIdx === -1) {
        throw new Error(`NOT_FOUND: Chemical prep batch ${batchId} not found`);
      }

      const targetSheetRow = matchIdx + 2;
      const row = rows[matchIdx].slice();
      const preparedAt = row[1] instanceof Date
        ? Utilities.formatDate(row[1], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm')
        : String(row[1] || '').trim();
      const rawCurrentStatus = String(row[14] || '').trim().toUpperCase();
      const currentStatus = (rawCurrentStatus === 'COMPLETED' || rawCurrentStatus === 'CANCELLED' || rawCurrentStatus === 'PLANNED')
        ? rawCurrentStatus
        : 'PLANNED';
      const currentUpdatedAt = row[17] instanceof Date
        ? Utilities.formatDate(row[17], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm')
        : (String(row[17] || '').trim() || preparedAt);

      if (payload.expectedStatus !== undefined && payload.expectedStatus !== null && String(payload.expectedStatus).trim() !== '') {
        const expStatus = String(payload.expectedStatus).trim().toUpperCase();
        if (expStatus !== currentStatus) {
          throw new Error(`CONFLICT: Batch ${batchId} status changed (${currentStatus}). Please refresh and retry.`);
        }
      }
      if (payload.expectedUpdatedAt !== undefined && payload.expectedUpdatedAt !== null && String(payload.expectedUpdatedAt).trim() !== '') {
        const expUpd = String(payload.expectedUpdatedAt).trim();
        if (expUpd !== currentUpdatedAt) {
          throw new Error(`CONFLICT: Batch ${batchId} was updated by another staff member (${currentUpdatedAt}). Please refresh and retry.`);
        }
      }

      if (currentStatus === 'CANCELLED') {
        throw new Error(`VALIDATION_ERROR: Batch ${batchId} is already CANCELLED and cannot be modified`);
      }

      const nowDate = new Date();
      const nowStr = Utilities.formatDate(nowDate, ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
      let nextStatus = currentStatus;
      let completedBy = String(row[15] || '').trim();
      let completedAt = row[16] instanceof Date
        ? Utilities.formatDate(row[16], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm')
        : String(row[16] || '').trim();
      let unlockedCount = 0;

      if (action === 'COMPLETE') {
        nextStatus = 'COMPLETED';
        if (currentStatus !== 'COMPLETED') {
          completedBy = sanitizeFormulaCell_(email);
          completedAt = nowStr;
        } else {
          if (!completedBy) completedBy = sanitizeFormulaCell_(email);
          if (!completedAt) completedAt = nowStr;
        }
        if (typeof payload.prepNote === 'string' && payload.prepNote.trim() !== '') {
          const cleanNote = payload.prepNote.trim().slice(0, 1500);
          row[12] = sanitizeFormulaCell_(cleanNote);
        }
      } else if (action === 'EDIT') {
        if (typeof payload.prepNote === 'string') {
          row[12] = sanitizeFormulaCell_(payload.prepNote.trim().slice(0, 1500));
        }
        if (typeof payload.soluteUsedText === 'string' && payload.soluteUsedText.trim() !== '') {
          row[10] = sanitizeFormulaCell_(payload.soluteUsedText.trim().slice(0, 300));
        }
        if (typeof payload.flaskSplit === 'string' && payload.flaskSplit.trim() !== '') {
          row[8] = sanitizeFormulaCell_(payload.flaskSplit.trim().slice(0, 200));
        }
        if (payload.totalPreparedMl !== undefined && payload.totalPreparedMl !== null && payload.totalPreparedMl !== '') {
          const val = Number(payload.totalPreparedMl);
          if (!Number.isFinite(val) || val <= 0) {
            throw new Error('VALIDATION_ERROR: totalPreparedMl must be a positive number');
          }
          row[9] = Math.round(val * 10000) / 10000;
        }
        if (payload.totalUsageMl !== undefined && payload.totalUsageMl !== null && payload.totalUsageMl !== '') {
          const val = Number(payload.totalUsageMl);
          if (!Number.isFinite(val) || val < 0) {
            throw new Error('VALIDATION_ERROR: totalUsageMl must be a non-negative number');
          }
          row[7] = Math.round(val * 10000) / 10000;
        }
        if (payload.remainingMl !== undefined && payload.remainingMl !== null && payload.remainingMl !== '') {
          const val = Number(payload.remainingMl);
          if (!Number.isFinite(val) || val < 0) {
            throw new Error('VALIDATION_ERROR: remainingMl must be a non-negative number');
          }
          row[11] = Math.round(val * 10000) / 10000;
        }
      } else if (action === 'CANCEL') {
        nextStatus = 'CANCELLED';
        const reason = String(payload.reason || '').trim().slice(0, 500);
        const existingNote = String(row[12] || '').trim();
        const cancelTag = reason ? `[CANCELLED by ${email}: ${reason}]` : `[CANCELLED by ${email}]`;
        row[12] = sanitizeFormulaCell_(existingNote ? `${existingNote} | ${cancelTag}` : cancelTag);

        const queueSheet = backendSS.getSheetByName('Queue');
        if (queueSheet && queueSheet.getLastRow() >= 2) {
          const qLastRow = queueSheet.getLastRow();
          const qWidth = getQueueReadWidth_(queueSheet);
          const qRows = queueSheet.getRange(2, 1, qLastRow - 1, qWidth).getValues();
          for (let qIdx = 0; qIdx < qRows.length; qIdx++) {
            const rawChems = qRows[qIdx][QUEUE_COL.IDX.CHEMICALS_JSON];
            if (!rawChems || String(rawChems).indexOf(batchId) === -1) continue;
            const chems = parseJsonSafe_(rawChems, []);
            if (!Array.isArray(chems) || chems.length === 0) continue;
            let rowModified = false;
            const nextChems = chems.map(ch => {
              if (ch && String(ch.prepBatchId || '').trim() === batchId) {
                const copy = Object.assign({}, ch);
                delete copy.prepBatchId;
                delete copy.preparedBy;
                delete copy.preparedAt;
                delete copy.calcMaxEqVolMl;
                rowModified = true;
                unlockedCount++;
                return copy;
              }
              return ch;
            });
            if (rowModified) {
              queueSheet.getRange(qIdx + 2, QUEUE_COL.COL.CHEMICALS_JSON).setValue(JSON.stringify(nextChems));
            }
          }
        }
      }

      row[14] = nextStatus;
      row[15] = completedBy;
      row[16] = completedAt;
      row[17] = nowStr;

      prepSheet.getRange(targetSheetRow, 1, 1, colCount).setValues([row]);
      SpreadsheetApp.flush();

      const chemName = String(row[3] || '').trim();
      const actionLabel = `CHEM_PREP_${action}`;
      const detailSummary = action === 'CANCEL'
        ? `${batchId} (${chemName}) CANCELLED; unlocked ${unlockedCount} Queue item(s)`
        : `${batchId} (${chemName}) -> ${nextStatus}`;

      appendAuditLogRow_(backendSS, email, {
        bookingId: batchId,
        dateStr: nowStr.slice(0, 10),
        period: 'ChemPrep',
        projectName: chemName,
        actionLabel: actionLabel,
        labRoom: String(row[5] || ''),
        supervisor: email,
        feedback: detailSummary,
        docUrl: '',
        tabTitle: ''
      });

      recordUsageStat_(
        actionLabel,
        'ChemicalPrep',
        detailSummary,
        roleInfo.role,
        email
      );

      return {
        data: {
          batchId: batchId,
          status: nextStatus,
          completedBy: completedBy,
          completedAt: completedAt,
          updatedAt: nowStr,
          unlockedCount: unlockedCount,
          batchRecord: {
            rowNum: targetSheetRow,
            batchId: batchId,
            preparedAt: preparedAt,
            preparedBy: String(row[2] || '').trim(),
            chemicalName: chemName,
            formula: String(row[4] || '').trim(),
            cabinetType: String(row[5] || '').trim(),
            targetMaxConc: String(row[6] || '').trim(),
            totalUsageMl: Number(row[7]) || 0,
            flaskSplit: String(row[8] || '').trim(),
            totalPreparedMl: Number(row[9]) || 0,
            soluteUsedText: String(row[10] || '').trim(),
            remainingMl: Number(row[11]) || 0,
            prepNote: String(row[12] || '').trim(),
            includedRequests: parseJsonSafe_(row[13], []),
            status: nextStatus,
            completedBy: completedBy,
            completedAt: completedAt,
            updatedAt: nowStr
          }
        },
        message: action === 'CANCEL'
          ? `Cancelled batch ${batchId} and unlocked ${unlockedCount} request(s) for re-batching.`
          : action === 'COMPLETE'
            ? `Confirmed completion of batch ${batchId} (${chemName}).`
            : `Updated preparation details for batch ${batchId} (${chemName}).`
      };
    });
  });
}

/**
 * Staff-Only RPC (v3.6.0 — P4-3): Updates Day-of Prep/Cleanup/Check-In/Returned timestamp toggles,
 * Breakage/Incident note, and optional SessionGroup / OvernightHold ("Do Not Clear") flags.
 * Stored in Backend!BookingOps so Backend!Queue remains strictly 26 columns (A–Z).
 * @param {{ bookingId: string, checklist?: Object, incidentNote?: string, sessionGroup?: string, overnightHold?: boolean }} payload
 * @returns {Object} Result<T> envelope
 */
function apiUpdateBookingDayOfOps(payload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (!payload || typeof payload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid day-of ops payload');
    }
    const bookingId = String(payload.bookingId || '').trim();
    if (!bookingId) {
      throw new Error('VALIDATION_ERROR: Missing bookingId');
    }
    const actorDisplay = resolveActorDisplayName_(email, null, email);

    return withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const queueSheet = backendSS.getSheetByName('Queue');
      const rec = findQueueRowByBookingId_(queueSheet, bookingId);
      if (!rec) {
        throw new Error(`VALIDATION_ERROR: Booking ${bookingId} not found`);
      }
      const beforeMap = readBookingOpsMap_(backendSS);
      const beforeOps = beforeMap[bookingId] || null;
      const updated = upsertBookingOpsRow_(backendSS, bookingId, {
        checklist: payload.checklist,
        incidentNote: payload.incidentNote,
        sessionGroup: payload.sessionGroup,
        overnightHold: payload.overnightHold,
        actorEmail: email,
        actorDisplay: actorDisplay
      });
      SpreadsheetApp.flush();

      recordStaffActivityAudit_(backendSS, {
        actorEmail: email,
        action: 'DAY_OF_OPS_UPDATE',
        targetId: bookingId,
        before: beforeOps,
        after: updated
      });
      recordUsageStat_('DAY_OF_OPS_UPDATE', 'ChemicalPrep', bookingId, roleInfo.role, email);

      return {
        data: updated,
        message: `Updated day-of operations checklist for ${bookingId}.`
      };
    });
  });
}

/**
 * Bookable Student/Staff RPC (v3.6.0 — P4-3): Saves a Reusable Project Template
 * (equipment, chemicals, procedure, waste) to Backend!BookingTemplates.
 * @param {{ projectKey: string, templateName: string, equipment?: Array, chemicals?: Array, procedure?: string, wasteDisposalItems?: Array }} payload
 * @returns {Object} Result<T> envelope
 */
function apiSaveBookingTemplate(payload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireBookableAccess_();
    if (!payload || typeof payload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid template payload');
    }
    const templateName = String(payload.templateName || '').trim().slice(0, 80);
    if (!templateName) {
      throw new Error('VALIDATION_ERROR: Template name is required');
    }
    const projectKey = String(payload.projectKey || '').trim().slice(0, 120);
    if (!roleInfo.isStaff) {
      const matched = getMatchedProjects_(email, false);
      const isOwnedProject = Boolean(projectKey) && matched.some(p => {
        const pid = String((p && p.projectId) || '').trim();
        const pname = String((p && p.name) || '').trim();
        return (pid && pid === projectKey) || (pname && pname === projectKey);
      });
      if (!isOwnedProject) {
        throw new Error('AUTH_DENIED: You can only save booking templates for your own assigned project');
      }
    }
    const equipment = Array.isArray(payload.equipment) ? payload.equipment.slice(0, 40) : [];
    const chemicals = Array.isArray(payload.chemicals) ? payload.chemicals.slice(0, 40) : [];
    const procedure = String(payload.procedure || '').trim().slice(0, 12000);
    const wasteItems = Array.isArray(payload.wasteDisposalItems) ? payload.wasteDisposalItems.slice(0, 25) : [];

    return withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const sheet = ensureBookingTemplatesSheet_(backendSS);
      const existingRows = sheet.getLastRow() > 1 ? sheet.getDataRange().getValues().slice(1) : [];
      const projCount = existingRows.filter(r => String(r[2] || '').trim() === projectKey).length;
      if (projCount >= 10) {
        throw new Error('VALIDATION_ERROR: Maximum of 10 saved booking templates reached for this project. Delete an existing template first.');
      }
      const templateId = 'TPL-' + Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyyMMdd') + '-' +
        String(Utilities.getUuid() || Math.random().toString(36).slice(2)).replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase();
      const nowStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
      const eqJson = JSON.stringify(equipment);
      const chJson = JSON.stringify(chemicals);
      const wJson = JSON.stringify(wasteItems);
      assertSheetCellBudget_({
        EquipmentJson: eqJson,
        ChemicalsJson: chJson,
        Procedure: procedure,
        WasteJson: wJson
      });

      sheet.appendRow([
        templateId,
        sanitizeFormulaCell_(projectKey),
        sanitizeFormulaCell_(templateName),
        sanitizeFormulaCell_(email),
        eqJson,
        chJson,
        sanitizeFormulaCell_(procedure),
        wJson,
        nowStr
      ]);
      SpreadsheetApp.flush();
      recordUsageStat_('SAVE_BOOKING_TEMPLATE', 'BookingForm', `${templateId}: ${templateName}`, roleInfo.role, email);

      return {
        data: {
          templateId: templateId,
          projectKey: projectKey,
          templateName: templateName,
          ownerEmail: email,
          equipment: equipment,
          chemicals: chemicals,
          procedure: procedure,
          wasteDisposalItems: wasteItems,
          updatedAt: nowStr
        },
        message: `Saved reusable project template "${templateName}".`
      };
    });
  });
}

/**
 * Staff-Only RPC (v3.6.0 — P4-2): Updates Equipment ConditionStatus, UnavailableQty,
 * LastInspectedDate, and MaintenanceNotes on Student!Lab Inventory (Equipment rows ONLY).
 * Non-destructively right-appends missing condition columns. Never modifies Chemical rows.
 * @param {{ itemName: string, conditionStatus: string, unavailableQty?: number, lastInspectedDate?: string, maintenanceNotes?: string }} payload
 * @returns {Object} Result<T> envelope
 */
function apiUpdateEquipmentCondition(payload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (!payload || typeof payload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid equipment condition payload');
    }
    const itemName = String(payload.itemName || '').trim();
    if (!itemName) {
      throw new Error('VALIDATION_ERROR: Equipment itemName is required');
    }
    const conditionStatus = normalizeEquipmentConditionStatus_(payload.conditionStatus);
    const unavailableQty = Math.max(0, Math.floor(Number(payload.unavailableQty) || 0));
    const lastInspectedDate = String(payload.lastInspectedDate || Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd')).trim();
    const maintenanceNotes = String(payload.maintenanceNotes || '').trim().slice(0, 1000);
    const maintenanceStartDate = String(payload.maintenanceStartDate || '').trim();
    const maintenanceEndDate = String(payload.maintenanceEndDate || '').trim();
    if (lastInspectedDate && !isValidIsoDate_(lastInspectedDate)) {
      throw new Error('VALIDATION_ERROR: Last Inspected Date must be a valid yyyy-MM-dd date');
    }
    if (maintenanceStartDate && !isValidIsoDate_(maintenanceStartDate)) {
      throw new Error('VALIDATION_ERROR: Maintenance Start Date must be a valid yyyy-MM-dd date');
    }
    if (maintenanceEndDate && !isValidIsoDate_(maintenanceEndDate)) {
      throw new Error('VALIDATION_ERROR: Maintenance End Date must be a valid yyyy-MM-dd date');
    }
    if (maintenanceStartDate && maintenanceEndDate && maintenanceEndDate < maintenanceStartDate) {
      throw new Error('VALIDATION_ERROR: Maintenance End Date must be on or after Start Date');
    }

    return withScriptLock_(15000, () => {
      const studentSS = getStudentSS_();
      const backendSS = getBackendSS_();
      const invSheet = studentSS.getSheetByName('Lab Inventory');
      if (!invSheet || invSheet.getLastRow() < 2) {
        throw new Error('VALIDATION_ERROR: Lab Inventory sheet is empty');
      }

      // Non-destructively right-append missing condition headers
      const headerRow = invSheet.getRange(1, 1, 1, invSheet.getLastColumn()).getValues()[0];
      const existingLower = headerRow.map(h => String(h || '').trim().toLowerCase());
      const toAppend = ECOSYSTEM_CONFIG.INVENTORY_CONDITION_COLS.filter(c => !existingLower.includes(c.toLowerCase()));
      if (toAppend.length > 0) {
        invSheet.getRange(1, headerRow.length + 1, 1, toAppend.length).setValues([toAppend]).setFontWeight('bold');
      }

      const fullData = invSheet.getDataRange().getValues();
      const col = mapHeaders_(fullData[0], {
        category: ['category'],
        name: ['item / chemical name', 'item name', 'chemical name', 'item', 'name']
      });
      const condCols = mapHeaders_(fullData[0], {
        conditionStatus: ['conditionstatus', 'condition status'],
        unavailableQty: ['unavailableqty', 'unavailable qty'],
        lastInspectedDate: ['lastinspecteddate', 'last inspected date'],
        maintenanceNotes: ['maintenancenotes', 'maintenance notes'],
        maintenanceStartDate: ['maintenancestartdate', 'maintenance start date'],
        maintenanceEndDate: ['maintenanceenddate', 'maintenance end date']
      });

      let targetRow = -1;
      let beforeState = null;
      for (let i = 1; i < fullData.length; i++) {
        const nameVal = String(fullData[i][col.name] || '').trim();
        if (nameVal.toLowerCase() === itemName.toLowerCase()) {
          const catVal = String(fullData[i][col.category] || '').trim().toLowerCase();
          if (catVal !== 'equipment') {
            throw new Error('VALIDATION_ERROR: Condition tracking applies to Equipment rows only (not Chemicals)');
          }
          targetRow = i + 1;
          beforeState = {
            conditionStatus: String(fullData[i][condCols.conditionStatus] || ''),
            unavailableQty: Number(fullData[i][condCols.unavailableQty]) || 0,
            lastInspectedDate: formatCellDateIso_(fullData[i][condCols.lastInspectedDate]),
            maintenanceNotes: String(fullData[i][condCols.maintenanceNotes] || ''),
            maintenanceStartDate: formatCellDateIso_(fullData[i][condCols.maintenanceStartDate]),
            maintenanceEndDate: formatCellDateIso_(fullData[i][condCols.maintenanceEndDate])
          };
          break;
        }
      }
      if (targetRow < 2) {
        throw new Error(`VALIDATION_ERROR: Equipment "${itemName}" not found in Lab Inventory`);
      }

      invSheet.getRange(targetRow, condCols.conditionStatus + 1).setValue(conditionStatus);
      invSheet.getRange(targetRow, condCols.unavailableQty + 1).setValue(unavailableQty);
      invSheet.getRange(targetRow, condCols.lastInspectedDate + 1).setValue(sanitizeFormulaCell_(lastInspectedDate));
      invSheet.getRange(targetRow, condCols.maintenanceNotes + 1).setValue(sanitizeFormulaCell_(maintenanceNotes));
      invSheet.getRange(targetRow, condCols.maintenanceStartDate + 1).setValue(sanitizeFormulaCell_(maintenanceStartDate));
      invSheet.getRange(targetRow, condCols.maintenanceEndDate + 1).setValue(sanitizeFormulaCell_(maintenanceEndDate));
      SpreadsheetApp.flush();
      if (typeof invalidateLabInventoryCache_ === 'function') {
        invalidateLabInventoryCache_();
      }

      const afterState = { conditionStatus, unavailableQty, lastInspectedDate, maintenanceNotes, maintenanceStartDate, maintenanceEndDate };

      // Scan active (APPROVED/PENDING) bookings using this equipment inside the maintenance window
      const conflictingBookings = [];
      if (conditionStatus !== 'Available' || unavailableQty > 0) {
        const qSheet = backendSS.getSheetByName('Queue');
        if (qSheet && qSheet.getLastRow() >= 2) {
          const todayIso = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
          const targetBase = stripEquipmentPurposePrefix_(itemName).toLowerCase();
          const qWidth = getQueueReadWidth_(qSheet);
          const qRows = qSheet.getRange(2, 1, qSheet.getLastRow() - 1, qWidth).getValues();
          qRows.forEach((r, idx) => {
            const rec = parseQueueRow_(r, idx + 2);
            if (!rec.bookingId || isLabClassBlock_(rec)) return;
            if (rec.status !== 'APPROVED' && rec.status !== 'PENDING') return;
            if (rec.date && rec.date < todayIso && !maintenanceStartDate) return;
            if (!isDateInMaintenanceWindow_(rec.date, maintenanceStartDate, maintenanceEndDate)) return;
            const matchedEq = (rec.equipment || []).find(eq =>
              eq && isLabRequest_(eq) && eq.approval !== 'Declined' && eq.approval !== 'Bring own' &&
              stripEquipmentPurposePrefix_(eq.name).toLowerCase() === targetBase
            );
            if (matchedEq) {
              conflictingBookings.push({
                bookingId: rec.bookingId,
                date: rec.date,
                period: rec.period,
                projectName: rec.projectName,
                status: rec.status,
                qty: Number(matchedEq.qty) || 1
              });
            }
          });
        }
      }

      recordStaffActivityAudit_(backendSS, {
        actorEmail: email,
        action: 'EQUIPMENT_CONDITION_UPDATE',
        targetId: itemName,
        before: beforeState,
        after: afterState
      });
      recordUsageStat_('EQUIPMENT_CONDITION_UPDATE', 'Inventory', `${itemName}: ${conditionStatus} (unavail=${unavailableQty})`, roleInfo.role, email);

      return {
        data: Object.assign({ itemName: itemName, conflictingBookings: conflictingBookings }, afterState),
        message: conflictingBookings.length > 0
          ? `Updated equipment condition for "${itemName}" to ${conditionStatus}. Warning: ${conflictingBookings.length} active booking(s) use this equipment in the maintenance window.`
          : `Updated equipment condition for "${itemName}" to ${conditionStatus}.`
      };
    });
  });
}

/**
 * Staff RPC (v3.6.1a): Acknowledges a split Prep or Supervise task assignment from a Google Chat
 * deep-link button (`?bookingId=<id>&ackRole=prep|supervise`) with strict fail-closed assignee verification.
 * @param {{ bookingId: string, ackRole: 'prep'|'supervise' }} payload
 * @returns {Object} Result<T> envelope
 */
function apiAcknowledgeTaltAssignment(payload) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    if (!payload || typeof payload !== 'object') {
      throw new Error('VALIDATION_ERROR: Invalid acknowledgment payload');
    }
    const bookingId = String(payload.bookingId || '').trim();
    const ackRole = String(payload.ackRole || '').trim().toLowerCase();
    if (!bookingId) {
      throw new Error('VALIDATION_ERROR: bookingId is required');
    }
    if (ackRole !== 'prep' && ackRole !== 'supervise') {
      throw new Error('VALIDATION_ERROR: ackRole must be "prep" or "supervise"');
    }

    return withScriptLock_(15000, () => {
      const backendSS = getBackendSS_();
      const qSheet = backendSS.getSheetByName('Queue');
      if (!qSheet || qSheet.getLastRow() < 2) {
        throw new Error('NOT_FOUND: Queue sheet is empty');
      }
      const rec = findQueueRowByBookingId_(qSheet, bookingId);
      if (!rec) {
        throw new Error('NOT_FOUND: Booking not found: ' + bookingId);
      }
      if (isLabClassBlock_(rec)) {
        throw new Error('VALIDATION_ERROR: Lab Class blocks cannot be acknowledged as student prep/supervise assignments');
      }
      if (rec.status !== 'APPROVED') {
        throw new Error(`VALIDATION_ERROR: Only APPROVED bookings can be acknowledged (current status: ${rec.status || 'UNKNOWN'})`);
      }
      const queueSupervisor = String(rec.supervisor || '').trim();

      const opsMap = readBookingOpsMap_(backendSS);
      const currentOps = opsMap[bookingId] || {};
      const expectedName = ackRole === 'prep'
        ? (String(currentOps.prepAssignee || '').trim() || queueSupervisor)
        : queueSupervisor;
      const directory = readSupervisorsDirectory_();
      const matched = expectedName ? findSupervisorDirectoryEntry_(expectedName, directory) : null;
      const expectedEmail = matched && matched.email ? String(matched.email).toLowerCase().trim() : '';
      const callerEmail = String(email || '').toLowerCase().trim();
      const roleLabel = ackRole === 'prep' ? 'Prep' : 'Supervise';
      const displayAssignee = (matched && matched.displayName) || expectedName || 'Unassigned';

      if (!expectedEmail || callerEmail !== expectedEmail) {
        return {
          ok: false,
          success: false,
          code: 'ASSIGNEE_MISMATCH',
          message: `${roleLabel} is assigned to ${displayAssignee}. Only the assigned staff member can acknowledge this task.`
        };
      }

      const nowStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
      const actorDisplay = resolveActorDisplayName_(callerEmail, directory) || callerEmail;
      if (ackRole === 'prep' && currentOps.prepAckAt) {
        return {
          data: {
            bookingId,
            ackRole,
            alreadyAcknowledged: true,
            prepAckBy: currentOps.prepAckBy,
            prepAckAt: currentOps.prepAckAt
          },
          message: `Prep for ${bookingId} was already acknowledged by ${currentOps.prepAckBy} at ${currentOps.prepAckAt}.`
        };
      }
      if (ackRole === 'supervise' && currentOps.superviseAckAt) {
        return {
          data: {
            bookingId,
            ackRole,
            alreadyAcknowledged: true,
            superviseAckBy: currentOps.superviseAckBy,
            superviseAckAt: currentOps.superviseAckAt
          },
          message: `Supervise for ${bookingId} was already acknowledged by ${currentOps.superviseAckBy} at ${currentOps.superviseAckAt}.`
        };
      }

      const patch = ackRole === 'prep'
        ? { prepAckBy: actorDisplay, prepAckAt: nowStr }
        : { superviseAckBy: actorDisplay, superviseAckAt: nowStr };
      const updated = upsertBookingOpsRow_(backendSS, bookingId, patch);

      recordStaffActivityAudit_(backendSS, {
        actorEmail: callerEmail,
        action: ackRole === 'prep' ? 'ACK_PREP_ASSIGNMENT' : 'ACK_SUPERVISE_ASSIGNMENT',
        targetId: bookingId,
        before: currentOps,
        after: updated
      });
      recordUsageStat_('TALT_ACK_' + ackRole.toUpperCase(), 'BookingOps', `${bookingId}: ${actorDisplay}`, roleInfo.role, callerEmail);

      return {
        data: Object.assign({ bookingId, ackRole, alreadyAcknowledged: false }, updated),
        message: `${roleLabel} task acknowledged for ${bookingId} by ${actorDisplay} (${nowStr}).`
      };
    });
  });
}
