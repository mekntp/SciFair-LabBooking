/**
 * @file 04_DocService.js
 * @purpose Google Docs Tabs API automation, table parsing, 2-column clarification sync, NamedRange sync & silent Drive sharing.
 * @exports formatBookingTabTitle_, formatBookingDisplayDate_, extractDocAndTabIdFromUrl_, resolveDocTabId_, deleteDocTabsByUrls_, appendBookingTabToProjectDoc_, syncBookingDocTab_, applyReviewFieldsToBody_, updateBookingTabReviewFields_, updateBookingTabClarificationTable_, grantSilentDocEditors_
 * @dependencies 00_Config.js (ECOSYSTEM_CONFIG), 01_AuthService.js, 02_DatabaseService.js
 * @sheets Student!Projects (Google Doc targets)
 * @project Lab Oops OS - Project 13: Science Fair Lab Booking & Document Automation System
 */

const BOOKING_DOC_RANGES_ = {
  STATUS: 'BOOKING_STATUS',
  LAB_ROOM: 'BOOKING_LAB_ROOM',
  SUPERVISOR: 'BOOKING_SUPERVISOR',
  TALT_COMMENTS: 'BOOKING_TALT_COMMENTS',
  PROCEDURE: 'BOOKING_PROCEDURE',
  NOTES: 'BOOKING_NOTES'
};

/**
 * Escapes literal '$' characters so Google Docs Body.replaceText() does not interpret regex group tokens ($1, $$).
 * @param {*} val
 * @returns {string}
 */
function escapeReplacementText_(val) {
  return String(val == null ? '' : val).replace(/\$/g, '$$$$');
}

/**
 * Formats canonical booking tab title: "DDD P$, MMM-dd" (preserving Wednesday "P8 (30min)").
 * Example: "Thu P6, Nov-26", "Wed P8 (30min), Nov-25".
 * @param {string} dateStr yyyy-MM-dd
 * @param {string} period
 * @returns {string}
 */
function formatBookingTabTitle_(dateStr, period) {
  const cleanDate = String(dateStr || '').trim();
  const cleanPeriod = String(period || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return `${cleanPeriod}, ${cleanDate}`.trim();
  }
  const dateObj = new Date(`${cleanDate}T12:00:00+07:00`);
  const weekday = Utilities.formatDate(dateObj, ECOSYSTEM_CONFIG.TIMEZONE, 'EEE');
  const shortDate = Utilities.formatDate(dateObj, ECOSYSTEM_CONFIG.TIMEZONE, 'MMM-dd');
  return `${weekday} ${cleanPeriod}, ${shortDate}`;
}

/**
 * Formats human-readable date for {{Formatted_Date}}, emails, and frontend parity: "DDD, MMM-dd" (e.g., "Thu, Nov-27").
 * @param {string} dateStr yyyy-MM-dd
 * @returns {string}
 */
function formatBookingDisplayDate_(dateStr) {
  const cleanDate = String(dateStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return cleanDate;
  const dateObj = new Date(`${cleanDate}T12:00:00+07:00`);
  const weekday = Utilities.formatDate(dateObj, ECOSYSTEM_CONFIG.TIMEZONE, 'EEE');
  const shortDate = Utilities.formatDate(dateObj, ECOSYSTEM_CONFIG.TIMEZONE, 'MMM-dd');
  return `${weekday}, ${shortDate}`;
}

/**
 * Extracts Google Doc ID and optional ?tab= ID strictly from a canonical Google Docs URL.
 * Rejects non-Google-Docs origins and non-document Drive paths.
 * @param {string} docUrl
 * @returns {{ docId: string, tabId: string }}
 */
function extractDocAndTabIdFromUrl_(docUrl) {
  const urlStr = String(docUrl || '').trim();
  const docMatch = urlStr.match(/^https:\/\/docs\.google\.com\/document\/d\/([A-Za-z0-9_-]{25,})(?:[/?#]|$)/);
  if (!docMatch) {
    return { docId: '', tabId: '' };
  }
  const tabMatch = urlStr.match(/[?&]tab=([A-Za-z0-9._-]+)/);
  return {
    docId: docMatch[1],
    tabId: tabMatch ? tabMatch[1] : ''
  };
}

/**
 * Resolves Google Doc ID and tabId strictly from docUrl (?tab=t.xxxx),
 * falling back to bookingId ONLY when docUrl lacks a tab parameter and bookingId is a legacy t.* ID.
 * Never assumes BK-yyyyMMdd-xxxxxx booking IDs equal a Google Docs tabId.
 * @param {string} docUrl
 * @param {string} [bookingId]
 * @returns {{ docId: string, tabId: string }}
 */
function resolveDocTabId_(docUrl, bookingId) {
  const parsed = extractDocAndTabIdFromUrl_(docUrl);
  let resolvedTabId = parsed.tabId || '';
  if (!resolvedTabId && bookingId) {
    const bId = String(bookingId).trim();
    if (/^t\.[A-Za-z0-9._-]+$/.test(bId)) {
      resolvedTabId = bId;
    }
  }
  return {
    docId: parsed.docId,
    tabId: resolvedTabId
  };
}

/**
 * Deletes previously created booking tabs in the designated sandbox Doc using stored Booking Tab URLs,
 * strictly preserving Tab 1 (the initial Proposal Info tab) so at least 1 tab always remains.
 * @param {Array<string>} tabUrls
 * @param {string} allowedDocId
 * @returns {{ deletedTabIds: Array<string>, preservedInitialTabId: string }}
 */
function deleteDocTabsByUrls_(tabUrls, allowedDocId) {
  const targetDocId = String(allowedDocId || '').trim();
  if (!targetDocId || typeof Docs === 'undefined' || !Docs.Documents || typeof Docs.Documents.get !== 'function') {
    return { deletedTabIds: [], preservedInitialTabId: '' };
  }

  const requestedTabIds = new Set();
  (tabUrls || []).forEach(u => {
    const parsed = extractDocAndTabIdFromUrl_(u);
    if (parsed.docId === targetDocId && parsed.tabId) {
      requestedTabIds.add(parsed.tabId);
    }
  });
  if (requestedTabIds.size === 0) {
    return { deletedTabIds: [], preservedInitialTabId: '' };
  }

  const docJson = Docs.Documents.get(targetDocId, { includeTabsContent: false });
  const tabs = (docJson && Array.isArray(docJson.tabs)) ? docJson.tabs : [];
  if (tabs.length <= 1) {
    return {
      deletedTabIds: [],
      preservedInitialTabId: (tabs[0] && tabs[0].tabProperties && tabs[0].tabProperties.tabId) || ''
    };
  }

  const initialTabId = (tabs[0] && tabs[0].tabProperties && tabs[0].tabProperties.tabId) || '';
  const removableTabIds = tabs.slice(1)
    .map(t => t.tabProperties && t.tabProperties.tabId)
    .filter(tid => tid && tid !== initialTabId && requestedTabIds.has(tid));

  if (removableTabIds.length > 0) {
    Docs.Documents.batchUpdate({
      requests: removableTabIds.map(tid => ({ deleteTab: { tabId: tid } }))
    }, targetDocId);
  }

  return {
    deletedTabIds: removableTabIds,
    preservedInitialTabId: initialTabId
  };
}

/**
 * Appends a new standardized booking tab "DDD P$, MMM-dd" from the single-tab Master Template.
 * Preserves the caller-supplied canonical Booking ID (BK-yyyyMMdd-xxxxxx) while keeping tabId
 * decoupled in the returned docUrl (?tab=t.xxxx) and tabId field.
 * Writes plain-text Approval & Remark columns for record keeping (no Docs dropdown chips).
 * @param {string} bookingId
 * @param {Object} payload
 * @returns {{ bookingId: string, docUrl: string, tabTitle: string, tabId: string }}
 */
function resolveUniqueTabTitle_(projectDoc, baseTitle) {
  const cleanBase = String(baseTitle || 'Booking').trim();
  const tabs = (projectDoc && typeof projectDoc.getTabs === 'function') ? projectDoc.getTabs() : [];
  const existing = new Set(
    tabs.map(t => (t && typeof t.getTitle === 'function' ? String(t.getTitle() || '').trim().toLowerCase() : '')).filter(Boolean)
  );
  if (!existing.has(cleanBase.toLowerCase())) return cleanBase;
  let suffix = 2;
  while (existing.has(`${cleanBase} (${suffix})`.toLowerCase())) {
    suffix++;
  }
  return `${cleanBase} (${suffix})`;
}

function appendBookingTabToProjectDoc_(bookingId, payload) {
  const parsedDoc = extractDocAndTabIdFromUrl_(payload.docUrl);
  if (!parsedDoc.docId) {
    throw new Error('DOC_URL_INVALID: โครงงานนี้ยังไม่มีลิงก์ Google Doc ที่ถูกต้องในชีต Projects กรุณาติดต่อเจ้าหน้าที่แล็บ');
  }
  const projectDocId = parsedDoc.docId;
  const requestedBookingId = String(bookingId || '').trim();
  let newTabTitle = '';
  let existingMatchedTab = null;
  const projectDoc = DocumentApp.openById(projectDocId);
  try {
    if (requestedBookingId && typeof projectDoc.getTabs === 'function') {
      const existingTabs = projectDoc.getTabs() || [];
      for (let i = 0; i < existingTabs.length; i++) {
        try {
          const tabObj = existingTabs[i];
          const bodyText = tabObj && typeof tabObj.asDocumentTab === 'function'
            ? String(tabObj.asDocumentTab().getBody().getText() || '')
            : '';
          if (bodyText.includes(requestedBookingId)) {
            existingMatchedTab = {
              tabId: typeof tabObj.getId === 'function' ? String(tabObj.getId() || '').trim() : '',
              tabTitle: typeof tabObj.getTitle === 'function' ? String(tabObj.getTitle() || '').trim() : ''
            };
            break;
          }
        } catch (tabScanErr) {}
      }
    }
    if (!existingMatchedTab) {
      newTabTitle = resolveUniqueTabTitle_(projectDoc, formatBookingTabTitle_(payload.date, payload.period));
    }
  } finally {
    projectDoc.saveAndClose();
  }

  if (existingMatchedTab && existingMatchedTab.tabId) {
    return {
      bookingId: requestedBookingId,
      docUrl: `https://docs.google.com/document/d/${projectDocId}/edit?tab=${existingMatchedTab.tabId}`,
      tabTitle: existingMatchedTab.tabTitle || formatBookingTabTitle_(payload.date, payload.period),
      tabId: existingMatchedTab.tabId,
      reused: true
    };
  }

  const batchResp = Docs.Documents.batchUpdate({
    requests: [{ addDocumentTab: { tabProperties: { title: newTabTitle } } }]
  }, projectDocId);
  const tabId = batchResp && batchResp.replies && batchResp.replies[0] &&
    batchResp.replies[0].addDocumentTab && batchResp.replies[0].addDocumentTab.tabProperties &&
    batchResp.replies[0].addDocumentTab.tabProperties.tabId;
  if (!tabId) {
    throw new Error('Failed to create Google Doc tab via Docs API');
  }

  const canonicalBookingId = String(bookingId || tabId || '').trim();

  const cleanupOrphanTab_ = () => {
    try {
      if (typeof Docs !== 'undefined' && Docs.Documents && typeof Docs.Documents.batchUpdate === 'function') {
        Docs.Documents.batchUpdate({
          requests: [{ deleteTab: { tabId: tabId } }]
        }, projectDocId);
      }
    } catch (cleanupErr) {
      Logger.log('[DocService] Failed to delete orphan tab ' + tabId + ': ' + cleanupErr.message);
    }
  };

  let refreshedDoc = null;
  let newTab = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) Utilities.sleep(400);
    refreshedDoc = DocumentApp.openById(projectDocId);
    newTab = (typeof refreshedDoc.getTab === 'function' ? refreshedDoc.getTab(tabId) : null) ||
      refreshedDoc.getTabs().find(t => t.getId() === tabId);
    if (newTab) break;
    try { refreshedDoc.saveAndClose(); } catch (closeErr) {}
    refreshedDoc = null;
  }
  if (!newTab || !refreshedDoc) {
    cleanupOrphanTab_();
    throw new Error('Failed to locate newly created Google Doc tab: ' + tabId);
  }

  try {
    const docTab = newTab.asDocumentTab();
    const targetBody = docTab.getBody();

    const templateDoc = DocumentApp.openById(ECOSYSTEM_CONFIG.TEMPLATE_DOC_ID);
    try {
      const templateTabs = templateDoc.getTabs();
      const sourceTemplateTab = templateTabs[0];
      const sourceBody = sourceTemplateTab.asDocumentTab().getBody();

      for (let i = 0; i < sourceBody.getNumChildren(); i++) {
        const child = sourceBody.getChild(i).copy();
        const type = child.getType();
        if (type === DocumentApp.ElementType.PARAGRAPH) {
          targetBody.appendParagraph(child.asParagraph());
        } else if (type === DocumentApp.ElementType.TABLE) {
          targetBody.appendTable(child.asTable());
        } else if (type === DocumentApp.ElementType.LIST_ITEM) {
          targetBody.appendListItem(child.asListItem());
        }
      }
    } finally {
      try {
        if (templateDoc && typeof templateDoc.saveAndClose === 'function') templateDoc.saveAndClose();
      } catch (tplCloseErr) {}
    }
    if (targetBody.getNumChildren() > 1 && targetBody.getChild(0).getText() === '') {
      targetBody.removeChild(targetBody.getChild(0));
    }

    // Sort Approved -> Pending (Ask the lab) -> Bring own -> Declined by Student!Lab Inventory Col B row order
    const sortedEquip = sortLabItemsFirst_(payload.equipment || [], 'Equipment');
    const sortedChem = sortLabItemsFirst_(payload.chemicals || [], 'Chemical');

    // Populate Equipment, Chemicals, and Clarification Log tables (or remove empty tables cleanly)
    populateEquipmentAndChemicalTables_(targetBody, sortedEquip, sortedChem);
    populateClarificationTable_(targetBody, []);

    // Replace scalar placeholders
    const formattedDate = formatBookingDisplayDate_(payload.date);
    targetBody.replaceText('\\{\\{Tab Booking Title\\}\\}', escapeReplacementText_(newTabTitle));
    targetBody.replaceText('\\{\\{Booking_ID\\}\\}', escapeReplacementText_(canonicalBookingId));
    targetBody.replaceText('\\{\\{Status\\}\\}', 'PENDING');
    targetBody.replaceText('\\{\\{Project\\}\\}', escapeReplacementText_(`${payload.projectId} - ${payload.projectName}`));
    targetBody.replaceText('\\{\\{Grade\\}\\}', escapeReplacementText_(payload.grade));
    targetBody.replaceText('\\{\\{Members\\}\\}', escapeReplacementText_(payload.members));
    targetBody.replaceText('\\{\\{Teacher\\}\\}', escapeReplacementText_(payload.teacher));
    targetBody.replaceText('\\{\\{Formatted_Date\\}\\}', escapeReplacementText_(formattedDate));
    targetBody.replaceText('\\{\\{Date\\}\\}', escapeReplacementText_(payload.date));
    targetBody.replaceText('\\{\\{Period\\}\\}', escapeReplacementText_(payload.period));
    const initialLabRoomText = String(payload.labRoom || '').trim() || 'Pending Staff Assignment';
    targetBody.replaceText('\\{\\{Lab_Room\\}\\}', escapeReplacementText_(initialLabRoomText));
    targetBody.replaceText('\\{\\{Supervisor\\}\\}', 'Pending Staff Assignment');
    targetBody.replaceText('\\{\\{Procedure\\}\\}', escapeReplacementText_(payload.procedure || '-'));
    populateWasteDisposalTable_(targetBody, payload.wasteDisposal || '');
    targetBody.replaceText('\\{\\{Notes\\}\\}', escapeReplacementText_(payload.notes || '-'));
    targetBody.replaceText('\\{\\{TALT_Comments\\}\\}', '-');

    // Populate 6-row Risk Assessment table ({{#Risk1.1}}..{{#Measure6.2}})
    populateRiskAssessmentTable_(targetBody, payload.riskAssessment || []);

    // Attach tab-scoped NamedRanges for reliable post-approval status, room, supervisor & comment updates
    attachBookingReviewNamedRanges_(docTab, targetBody, initialLabRoomText);
    refreshedDoc.saveAndClose();
    refreshedDoc = null;
  } catch (populateErr) {
    if (refreshedDoc) {
      try { refreshedDoc.saveAndClose(); } catch (closeErr) {}
    }
    cleanupOrphanTab_();
    throw populateErr;
  }

  // Share silently (no Drive share spam emails)
  grantSilentDocEditors_(projectDocId, payload.memberEmails);

  return {
    bookingId: canonicalBookingId,
    docUrl: `https://docs.google.com/document/d/${projectDocId}/edit?tab=${tabId}`,
    tabTitle: newTabTitle,
    tabId: tabId
  };
}

/**
 * Computes sort priority rank for equipment/chemical rows:
 * 0 = Approved (Yes, use from lab -> always sorted to top),
 * 1 = Ask the lab / Pending, 2 = Bring own, 3 = Declined.
 * @param {Object} item
 * @returns {number}
 */
function getItemDocSortRank_(item) {
  const app = String((item && item.approval) || '').trim();
  if (app === 'Approved') return 0;
  if (app === 'Declined') return 3;
  if (app === 'Bring own') return 2;
  return isLabRequest_(item) ? 1 : 2;
}

/**
 * Sorts Approved / Ask-the-lab items before Bring-own and Declined items, then alphabetically by base name.
 * Strips purpose prefix like [Prep] / [Clean up] for intuitive alphabetical order.
 * @param {Array<Object>} items
 * @returns {Array<Object>}
 */
function sortLabItemsFirst_(items, category) {
  if (typeof sortItemsByInventoryOrder_ === 'function') {
    return sortItemsByInventoryOrder_(items || [], category);
  }
  const cleanName = (n) => String(n || '').replace(/^\[(?:Prep|Clean up|Waste Disinfection)\]\s*/i, '').trim();
  return [...(items || [])].sort((a, b) => {
    const rankDiff = getItemDocSortRank_(a) - getItemDocSortRank_(b);
    if (rankDiff !== 0) return rankDiff;
    return cleanName(a.name).localeCompare(cleanName(b.name));
  });
}

function getItemApprovalLabel_(item) {
  if (item && typeof isDistilledWaterItem_ === 'function' && isDistilledWaterItem_(item.name)) {
    return 'Bring own';
  }
  const raw = String((item && item.approval) || '').trim();
  if (raw) return raw;
  return isLabRequest_(item) ? 'Pending' : 'Bring own';
}

function getItemDocAvailabilityStyle_(item) {
  const labels = ECOSYSTEM_CONFIG.ITEM_AVAILABILITY_LABELS || {
    BRING_OWN: 'Student must bring their own',
    DECLINED: 'Declined — Student must bring their own',
    APPROVED: 'Lab can provide (Approved)',
    PENDING: 'Requested from lab (Pending TALT review)'
  };
  const isDistilled = item && typeof isDistilledWaterItem_ === 'function' && isDistilledWaterItem_(item.name);
  const app = getItemApprovalLabel_(item);
  if (isDistilled || !isLabRequest_(item) || app === 'Bring own') {
    return { label: labels.BRING_OWN, bg: '#fce7f3', fg: '#dc2626' };
  }
  if (app === 'Declined') {
    return { label: labels.DECLINED, bg: '#fce7f3', fg: '#dc2626' };
  }
  if (app === 'Approved') {
    return { label: labels.APPROVED, bg: '#dcfce7', fg: '#15803d' };
  }
  return { label: labels.PENDING, bg: '#dcfce7', fg: '#15803d' };
}

function applyDocRowAvailabilityStyle_(row, styleInfo) {
  if (!row || typeof row.getNumCells !== 'function' || !styleInfo) return;
  for (let c = 0; c < row.getNumCells(); c++) {
    const cell = row.getCell(c);
    if (cell && typeof cell.setBackgroundColor === 'function') {
      try { cell.setBackgroundColor(styleInfo.bg); } catch (e) {}
    }
    if ((c === 0 || c === 3 || c === 4) && cell && typeof cell.setForegroundColor === 'function') {
      try { cell.setForegroundColor(styleInfo.fg); } catch (e) {}
    }
  }
}

function fillEquipmentDocRow_(row, item, rowNum) {
  const sourceText = (isLabRequest_(item) && !(typeof isDistilledWaterItem_ === 'function' && isDistilledWaterItem_(item.name)))
    ? 'Yes'
    : 'No (Bring own)';
  const nameText = String(item.name || '').trim();
  const unitText = String(item.unit || '').trim();
  const qtyText = unitText ? `${String(item.qty || '').trim()} ${unitText}`.trim() : String(item.qty || '').trim();
  const availStyle = getItemDocAvailabilityStyle_(item);
  const remarkText = String(item.remark || '').trim() || '-';

  replaceCellRegex_(row, `\\{\\{#Mat(?:1|${rowNum})\\.1\\}\\}`, sourceText, 0);
  replaceCellRegex_(row, `\\{\\{#Mat(?:1|${rowNum})\\.2\\}\\}`, nameText, 1);
  replaceCellRegex_(row, `\\{\\{#Mat(?:1|${rowNum})\\.3\\}\\}`, qtyText, 2);
  replaceCellRegex_(row, `\\{\\{#Mat(?:1|${rowNum})\\.4\\}\\}`, getItemApprovalLabel_(item), 3);
  replaceCellRegex_(row, `\\{\\{#Mat(?:1|${rowNum})\\.5\\}\\}`, remarkText, 4);
  applyDocRowAvailabilityStyle_(row, availStyle);
}

function fillChemicalDocRow_(row, chem, rowNum) {
  const sourceText = (isLabRequest_(chem) && !(typeof isDistilledWaterItem_ === 'function' && isDistilledWaterItem_(chem.name)))
    ? 'Yes'
    : 'No (Bring own)';
  const nameText = String(chem.name || '').trim();
  const concText = formatChemConcDisplay_(chem);
  const stateText = (chem.state === 'Liquid' && concText)
    ? `${chem.state} (${concText})`
    : String(chem.state || '');
  const qtyUnitText = `${chem.qty} ${chem.unit || ''}`.trim();
  const availStyle = getItemDocAvailabilityStyle_(chem);
  const remarkText = String(chem.remark || '').trim() || '-';

  replaceCellRegex_(row, `\\{\\{#Chem(?:1|${rowNum})\\.1\\}\\}`, sourceText, 0);
  replaceCellRegex_(row, `\\{\\{#Chem(?:1|${rowNum})\\.2\\}\\}`, nameText, 1);
  replaceCellRegex_(row, `\\{\\{#Chem(?:1|${rowNum})\\.3\\}\\}`, stateText, 2);
  replaceCellRegex_(row, `\\{\\{#Chem(?:1|${rowNum})\\.4(?:\\+Unit)?\\}\\}`, qtyUnitText, 3);
  replaceCellRegex_(row, `\\{\\{#Chem(?:1|${rowNum})\\.5\\}\\}`, getItemApprovalLabel_(chem), 4);
  replaceCellRegex_(row, `\\{\\{#Chem(?:1|${rowNum})\\.6\\}\\}`, remarkText, 5);
  applyDocRowAvailabilityStyle_(row, availStyle);
}

/**
 * Parses structured Waste Disposal JSON rows or falls back to a legacy single-row entry.
 * @param {string|Array<Object>} rawWaste
 * @returns {Array<{ item: string, treatment: string, disposal: string }>}
 */
function parseWasteDisposalEntries_(rawWaste) {
  if (Array.isArray(rawWaste)) {
    return rawWaste.map(w => ({
      item: String((w && w.item) || '').trim(),
      treatment: String((w && w.treatment) || '').trim(),
      disposal: String((w && w.disposal) || '').trim()
    })).filter(w => w.item || w.treatment || w.disposal);
  }
  const str = String(rawWaste || '').trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return parseWasteDisposalEntries_(parsed);
    } catch (e) {}
  }
  return [{ item: str, treatment: '-', disposal: '-' }];
}

/**
 * Formats waste entries as readable plain text for legacy {{Waste_Disposal}} fallback.
 * @param {string|Array<Object>} rawWaste
 * @returns {string}
 */
function formatWasteDisposalPlain_(rawWaste) {
  const str = String(rawWaste || '').trim();
  if (str && !str.startsWith('[') && !Array.isArray(rawWaste)) return str;
  const entries = parseWasteDisposalEntries_(rawWaste);
  if (entries.length === 0) return '-';
  return entries.map(w => `${w.item} — Treatment: ${w.treatment} | Dispose: ${w.disposal}`).join('\n');
}

/**
 * Populates the 3-column Waste Disposal table ({{#Waste1.1}}, {{#Treat1.2}}, {{#Dispose1.3}};
 * also backward-compatible with legacy {{waste1.1}}, {{treat2.1}}, {{dispose3.1}})
 * and/or legacy {{Waste_Disposal}} paragraph token.
 * @param {GoogleAppsScript.Document.Body} body
 * @param {string|Array<Object>} rawWaste
 */
function populateWasteDisposalTable_(body, rawWaste) {
  if (!body) return;
  const entries = parseWasteDisposalEntries_(rawWaste);
  if (typeof body.getTables === 'function') {
    const targetTable = body.getTables().find(t => {
      const txt = t.getText();
      const low = txt.toLowerCase();
      return txt.includes('#Waste1.1') || txt.includes('#Treat1.2') || txt.includes('#Dispose1.3') ||
        txt.includes('{{waste1.1}}') || txt.includes('{{treat2.1}}') || txt.includes('{{dispose3.1}}') ||
        (low.includes('waste') && low.includes('treatment') && low.includes('dispos'));
    });
    if (targetTable && targetTable.getNumRows() >= 2) {
      while (targetTable.getNumRows() > 2) {
        targetTable.removeRow(targetTable.getNumRows() - 1);
      }
      const rowsToWrite = entries.length > 0 ? entries : [{ item: '-', treatment: '-', disposal: '-' }];
      const templateRow = targetTable.getRow(1);
      for (let i = 1; i < rowsToWrite.length; i++) {
        targetTable.appendTableRow(templateRow.copy());
      }
      rowsToWrite.forEach((entry, idx) => {
        const row = targetTable.getRow(idx + 1);
        const rowNum = idx + 1;
        replaceCellRegex_(row, `\\{\\{(?:#Waste(?:1|${rowNum})\\.1|waste1\\.1)\\}\\}`, entry.item || '-', 0);
        replaceCellRegex_(row, `\\{\\{(?:#Treat(?:1|${rowNum})\\.2|treat2\\.1)\\}\\}`, entry.treatment || '-', 1);
        replaceCellRegex_(row, `\\{\\{(?:#Dispose(?:1|${rowNum})\\.3|dispose3\\.1)\\}\\}`, entry.disposal || '-', 2);
      });
    }
  }
  body.replaceText('\\{\\{Waste_Disposal\\}\\}', escapeReplacementText_(formatWasteDisposalPlain_(rawWaste)));
}

/**
 * Populates the 6-row Risk Assessment table ({{#Risk1.1}}..{{#Measure6.2}}).
 * Empty risk/measure entries default to distinct student-not-identified messages.
 * @param {GoogleAppsScript.Document.Body} body
 * @param {Array<Object>} riskAssessment
 */
function populateRiskAssessmentTable_(body, riskAssessment) {
  if (!body) return;
  const BLANK_RISK_TEXT = "Students haven't identified the relevant risk";
  const BLANK_MEASURE_TEXT = "Students haven't identified a safety measure";
  const topics = getRiskTopics_();
  const entries = Array.isArray(riskAssessment) ? riskAssessment : [];

  const getEntryFor = (topic, idx) => {
    const tLow = String(topic || '').toLowerCase().trim();
    return entries.find(e => e && String(e.topic || '').toLowerCase().trim() === tLow) || entries[idx] || {};
  };

  if (typeof body.getTables === 'function') {
    const targetTable = body.getTables().find(t => {
      const txt = t.getText();
      return txt.includes('#Risk1.1') || txt.includes('#Measure1.2') ||
        ((txt.includes('Topic') || txt.includes('Hazards')) && txt.includes('Risk') && txt.includes('Measure'));
    });
    if (targetTable) {
      topics.forEach((topic, idx) => {
        const rowNum = idx + 1;
        const entry = getEntryFor(topic, idx);
        const riskVal = String(entry.risk || '').trim() || BLANK_RISK_TEXT;
        const measureVal = String(entry.measure || '').trim() || BLANK_MEASURE_TEXT;
        if (targetTable.getNumRows() > rowNum) {
          const row = targetTable.getRow(rowNum);
          replaceCellRegex_(row, `\\{\\{#Risk${rowNum}\\.1\\}\\}`, riskVal, 1);
          replaceCellRegex_(row, `\\{\\{#Measure${rowNum}\\.2\\}\\}`, measureVal, 2);
        }
      });
    }
  }

  topics.forEach((topic, idx) => {
    const rowNum = idx + 1;
    const entry = getEntryFor(topic, idx);
    const riskVal = escapeReplacementText_(String(entry.risk || '').trim() || BLANK_RISK_TEXT);
    const measureVal = escapeReplacementText_(String(entry.measure || '').trim() || BLANK_MEASURE_TEXT);
    body.replaceText(`\\{\\{#Risk${rowNum}\\.1\\}\\}`, riskVal);
    body.replaceText(`\\{\\{#Measure${rowNum}\\.2\\}\\}`, measureVal);
  });
}

function flattenClarificationRows_(clarRounds) {
  const rounds = Array.isArray(clarRounds) ? clarRounds : [];
  const flat = [];
  rounds.forEach((roundObj, idx) => {
    const roundNum = roundObj.round || (idx + 1);
    const askedHdr = `[Round ${roundNum}${roundObj.askedAt ? ' — ' + roundObj.askedAt : ''}]`;
    const ansHdr = roundObj.answeredAt ? `[Answered${roundObj.answeredAt ? ' — ' + roundObj.answeredAt : ''}]` : '';
    const items = Array.isArray(roundObj.items) ? roundObj.items : [];
    const answers = Array.isArray(roundObj.answers) ? roundObj.answers : [];

    items.forEach(it => {
      const matchedAns = answers.find(a => (it.key && a.key === it.key) || a.label === it.label);
      const askText = `${askedHdr} ${it.label || 'Item'}:\n${it.question || ''}`.trim();
      const ansText = roundObj.answeredAt
        ? `${ansHdr}\n${matchedAns ? matchedAns.answer : '-'}`
        : 'Awaiting student response...';
      flat.push({ askText: askText, ansText: ansText });
    });

    if (roundObj.generalQuestion || roundObj.generalAnswer || items.length === 0) {
      const genTitle = roundObj.generalQuestion ? 'General Question' : 'Additional Note';
      const genBody = roundObj.generalQuestion || '(Optional student clarification note)';
      const askText = `${askedHdr} ${genTitle}:\n${genBody}`;
      const ansText = roundObj.answeredAt
        ? `${ansHdr}\n${roundObj.generalAnswer || '-'}`
        : 'Awaiting student response...';
      flat.push({ askText: askText, ansText: ansText });
    }
  });
  return flat;
}

function formatClarifyAskCell_(roundObj) {
  if (roundObj && typeof roundObj.askText === 'string') return roundObj.askText;
  const items = Array.isArray(roundObj.items) ? roundObj.items : [];
  const lines = [`[Round ${roundObj.round || 1}${roundObj.askedAt ? ' — ' + roundObj.askedAt : ''}]`];
  items.forEach(it => {
    lines.push(`• ${it.label}: ${it.question}`);
  });
  if (roundObj.generalQuestion) {
    lines.push(`• General Note: ${roundObj.generalQuestion}`);
  }
  return lines.join('\n');
}

function formatClarifyAnswerCell_(roundObj) {
  if (roundObj && typeof roundObj.ansText === 'string') return roundObj.ansText;
  if (!roundObj.answeredAt) {
    return 'Awaiting student response...';
  }
  const answers = Array.isArray(roundObj.answers) ? roundObj.answers : [];
  const lines = [`[Answered${roundObj.answeredAt ? ' — ' + roundObj.answeredAt : ''}]`];
  answers.forEach(a => {
    lines.push(`• ${a.label}: ${a.answer}`);
  });
  if (roundObj.generalAnswer) {
    lines.push(`• Note: ${roundObj.generalAnswer}`);
  }
  return lines.join('\n');
}

function fillClarifyDocRow_(row, roundObj, rowNum) {
  const askText = formatClarifyAskCell_(roundObj);
  const ansText = formatClarifyAnswerCell_(roundObj);
  replaceCellRegex_(row, `\\{\\{#Clarify(?:Question)?(?:1|${rowNum})\\.1\\}\\}`, askText, 0);
  replaceCellRegex_(row, `\\{\\{#Clarify(?:Answer)?(?:1|${rowNum})\\.2\\}\\}`, ansText, 1);
}

/**
 * Populates Equipment ({{#Mat1.1..1.5}}) and Chemicals ({{#Chem1.1..1.6}}) Google Docs tables.
 * Deletes empty tables completely while replacing {{Equipment_Table}} / {{Chemicals_Table}}
 * with "None requested".
 * @param {GoogleAppsScript.Document.Body} body
 * @param {Array<Object>} sortedEquip
 * @param {Array<Object>} sortedChem
 */
function populateEquipmentAndChemicalTables_(body, sortedEquip, sortedChem) {
  const hasTablesApi = typeof body.getTables === 'function';
  if (!hasTablesApi) {
    const eqFallback = sortedEquip.length
      ? sortedEquip.map((e, idx) => `${idx + 1}. [${isLabRequest_(e) ? 'From Lab' : 'Bring Own'}] ${e.name} — Qty: ${e.qty}`).join('\n')
      : 'None requested';
    const chFallback = sortedChem.length
      ? sortedChem.map((c, idx) => {
        const concText = formatChemConcDisplay_(c);
        return `${idx + 1}. [${isLabRequest_(c) ? 'From Lab' : 'Bring Own'}] ${c.name} (${c.state}${concText ? ', ' + concText : ''}) — Qty: ${c.qty} ${c.unit || ''}`;
      }).join('\n')
      : 'None requested';
    body.replaceText('\\{\\{Equipment_Table\\}\\}', escapeReplacementText_(eqFallback));
    body.replaceText('\\{\\{Chemicals_Table\\}\\}', escapeReplacementText_(chFallback));
    return;
  }

  populateSingleSectionTable_(body, {
    markerPattern: '\\{\\{Equipment_Table\\}\\}',
    emptyLabel: 'None requested',
    rowMatchText: '#Mat',
    fallbackHeaderText: 'Item Name',
    items: sortedEquip,
    dataColsCount: 3,
    bindRow: fillEquipmentDocRow_
  });

  populateSingleSectionTable_(body, {
    markerPattern: '\\{\\{Chemicals_Table\\}\\}',
    emptyLabel: 'None requested',
    rowMatchText: '#Chem',
    fallbackHeaderText: 'Chemical Name',
    items: sortedChem,
    dataColsCount: 4,
    bindRow: fillChemicalDocRow_
  });
}

/**
 * Populates the 2-column Clarification & Student Response Log table ({{Clarification_Table}} / #Clarify).
 * @param {GoogleAppsScript.Document.Body} body
 * @param {Array<Object>} clarRounds
 */
function populateClarificationTable_(body, clarRounds) {
  if (typeof body.getTables !== 'function') return;
  const tables = body.getTables();
  const hasClarSection = tables.some(t => {
    const txt = t.getText();
    return txt.includes('#Clarify') || txt.toLowerCase().includes('clarification');
  }) || (typeof body.findText === 'function' && body.findText('\\{\\{Clarification_Table\\}\\}'));
  if (!hasClarSection) return;

  const flatRows = flattenClarificationRows_(clarRounds);
  populateSingleSectionTable_(body, {
    markerPattern: '\\{\\{Clarification_Table\\}\\}',
    emptyLabel: 'No clarifications requested',
    rowMatchText: '#Clarify',
    fallbackHeaderText: 'Clarification Request',
    items: flatRows,
    dataColsCount: 2,
    keepEmptyTable: true,
    bindRow: fillClarifyDocRow_
  });
}

/**
 * Populates a single template table by cloning Row 1 for each item, deleting empty rows,
 * or removing the table entirely if zero content rows exist.
 * @param {GoogleAppsScript.Document.Body} body
 * @param {Object} spec
 */
function populateSingleSectionTable_(body, spec) {
  const tables = body.getTables();
  const targetTable = tables.find(t => t.getText().includes(spec.rowMatchText) || (spec.fallbackHeaderText && t.getText().includes(spec.fallbackHeaderText)));

  if (!spec.items || spec.items.length === 0) {
    if (spec.keepEmptyTable && targetTable) {
      while (targetTable.getNumRows() > 2) {
        targetTable.removeRow(2);
      }
      const dataRow = targetTable.getNumRows() >= 2 ? targetTable.getRow(1) : targetTable.getRow(0);
      replaceCellRegex_(dataRow, '\\{\\{#Clarify(?:Question)?1\\.1\\}\\}', 'No clarifications requested yet', 0);
      replaceCellRegex_(dataRow, '\\{\\{#Clarify(?:Answer)?1\\.2\\}\\}', '-', 1);
      body.replaceText(spec.markerPattern, '');
      return;
    }
    if (targetTable) {
      targetTable.removeFromParent();
    }
    body.replaceText(spec.markerPattern, escapeReplacementText_(spec.emptyLabel || 'None requested'));
    return;
  }

  body.replaceText(spec.markerPattern, '');
  if (!targetTable || targetTable.getNumRows() < 2) return;

  const rowTemplate = targetTable.getRow(1).copy();
  while (targetTable.getNumRows() > 2) {
    targetTable.removeRow(2);
  }

  spec.bindRow(targetTable.getRow(1), spec.items[0], 1);
  for (let i = 1; i < spec.items.length; i++) {
    targetTable.appendTableRow(rowTemplate.copy());
    const appendedLiveRow = targetTable.getRow(targetTable.getNumRows() - 1);
    spec.bindRow(appendedLiveRow, spec.items[i], i + 1);
  }

  for (let r = targetTable.getNumRows() - 1; r >= 1; r--) {
    const row = targetTable.getRow(r);
    let hasContent = false;
    const checkCols = Math.min(spec.dataColsCount, row.getNumCells());
    for (let c = 0; c < checkCols; c++) {
      const txt = row.getCell(c).getText().trim();
      if (txt && !/^\{\{#.*\}\}$/.test(txt)) {
        hasContent = true;
        break;
      }
    }
    if (!hasContent) {
      targetTable.removeRow(r);
    }
  }

  if (targetTable.getNumRows() <= 1) {
    targetTable.removeFromParent();
  }
}

/**
 * Replaces a placeholder regex inside a TableRow cell while preserving styling,
 * or sets targetColIdx directly if placeholder tokens are already replaced or absent.
 * @param {GoogleAppsScript.Document.TableRow} row
 * @param {string} pattern
 * @param {string} replacement
 * @param {number} [targetColIdx]
 */
function replaceCellRegex_(row, pattern, replacement, targetColIdx) {
  const safeVal = escapeReplacementText_(replacement);
  const plainVal = String(replacement == null ? '' : replacement);
  const re = new RegExp(pattern);
  let matched = false;
  for (let c = 0; c < row.getNumCells(); c++) {
    const cell = row.getCell(c);
    const before = cell.getText();
    if (re.test(before)) {
      matched = true;
      cell.replaceText(pattern, safeVal);
      if (re.test(cell.getText()) && typeof cell.setText === 'function') {
        cell.setText(plainVal);
      }
    }
  }
  if (!matched && typeof targetColIdx === 'number' && targetColIdx >= 0 && targetColIdx < row.getNumCells()) {
    const targetCell = row.getCell(targetColIdx);
    if (typeof targetCell.setText === 'function') {
      targetCell.setText(plainVal);
    }
  }
}

/**
 * Shared helper that updates or restores (from Master Template) a Doc table inside an existing booking tab.
 * @param {GoogleAppsScript.Document.Body} body
 * @param {Object} opts
 */
function syncOrRestoreDocTable_(body, opts) {
  if (!body || typeof body.getTables !== 'function') return;
  const isTargetTbl = opts.matchTable || (t => t.getText().includes(opts.headerNeedle));
  let tbl = body.getTables().find(isTargetTbl);
  const items = opts.items || [];

  if (!tbl) {
    if (items.length === 0) return;
    let tmplDoc = null;
    try {
      tmplDoc = DocumentApp.openById(ECOSYSTEM_CONFIG.TEMPLATE_DOC_ID);
      const tmplBody = tmplDoc.getTabs()[0].asDocumentTab().getBody();
      const tmplTbl = tmplBody.getTables().find(isTargetTbl);
      if (!tmplTbl) return;
      const tCopy = tmplTbl.copy();
      const paras = body.getParagraphs();
      const anchorIdx = opts.findAnchorIdx(paras);
      if (anchorIdx >= 0) {
        paras[anchorIdx].setText('');
        tbl = body.insertTable(body.getChildIndex(paras[anchorIdx]) + 1, tCopy);
      } else {
        tbl = body.appendTable(tCopy);
      }
    } catch (e) {
      Logger.log('[DocService] Table restore warning: ' + e.message);
      return;
    } finally {
      if (tmplDoc && typeof tmplDoc.saveAndClose === 'function') {
        try { tmplDoc.saveAndClose(); } catch (closeErr) {}
      }
    }
  }
  if (!tbl || tbl.getNumRows() < 1) return;
  if (items.length === 0) {
    tbl.removeFromParent();
    return;
  }

  const rowProto = (tbl.getNumRows() >= 2 ? tbl.getRow(1) : tbl.getRow(0)).copy();
  while (tbl.getNumRows() > 1) {
    tbl.removeRow(tbl.getNumRows() - 1);
  }
  items.forEach((item, idx) => {
    const cloned = rowProto.copy();
    for (let c = 0; c < cloned.getNumCells(); c++) {
      if (typeof cloned.getCell(c).setText === 'function') cloned.getCell(c).setText('');
    }
    tbl.appendTableRow(cloned);
    const liveRow = tbl.getRow(tbl.getNumRows() - 1);
    opts.bindRow(liveRow, item, idx + 1);
  });
}

/**
 * Single-pass Google Doc tab updater: opens the project Doc once, applies any requested
 * review fields, sorted Equipment/Chemicals tables, and/or Clarification table updates, and saves once.
 * Resolves tabId strictly from docUrl (?tab=t.xxxx), falling back to opts.bookingId only for legacy ^t. IDs.
 * @param {string} docUrl
 * @param {{ bookingId?: string, reviewUpdates?: Object, equipment?: Array<Object>, chemicals?: Array<Object>, clarRounds?: Array<Object>, requireTabId?: boolean }} opts
 */
function syncBookingDocTab_(docUrl, opts) {
  const parsed = resolveDocTabId_(docUrl, opts && opts.bookingId);
  if (!parsed.docId) {
    throw new Error('DOC_URL_INVALID: Booking Doc URL is missing or invalid.');
  }
  if (!parsed.tabId) {
    throw new Error('DOC_TAB_NOT_FOUND: Booking Doc URL is missing a valid tab ID (refusing to overwrite Tab 1).');
  }

  const doc = DocumentApp.openById(parsed.docId);
  try {
    const targetTab = (typeof doc.getTab === 'function' ? doc.getTab(parsed.tabId) : null) ||
      doc.getTabs().find(t => t.getId() === parsed.tabId);
    if (!targetTab) {
      throw new Error(`DOC_TAB_NOT_FOUND: Google Doc tab '${parsed.tabId}' was not found.`);
    }

    const docTab = targetTab.asDocumentTab();
    const body = docTab.getBody();

    if (opts && opts.reviewUpdates) {
      applyReviewFieldsToBody_(docTab, body, opts.reviewUpdates);
    }
    if (opts && (opts.equipment !== undefined || opts.chemicals !== undefined)) {
      const sortedEquip = sortLabItemsFirst_(opts.equipment || [], 'Equipment');
      const sortedChem = sortLabItemsFirst_(opts.chemicals || [], 'Chemical');
      syncOrRestoreDocTable_(body, {
        headerNeedle: 'Item Name',
        items: sortedEquip,
        findAnchorIdx: (paras) => paras.findIndex(p => p.getText().trim() === 'None requested'),
        bindRow: fillEquipmentDocRow_
      });
      syncOrRestoreDocTable_(body, {
        headerNeedle: 'Chemical Name',
        items: sortedChem,
        findAnchorIdx: (paras) => paras.findLastIndex(p => p.getText().trim() === 'None requested'),
        bindRow: fillChemicalDocRow_
      });
    }
    if (opts && opts.clarRounds !== undefined) {
      const flatRows = flattenClarificationRows_(opts.clarRounds);
      syncOrRestoreDocTable_(body, {
        headerNeedle: 'Clarification',
        matchTable: (t) => {
          const txt = t.getText();
          return txt.includes('#Clarify') || txt.toLowerCase().includes('clarification');
        },
        items: flatRows,
        findAnchorIdx: (paras) => paras.findIndex(p => {
          const t = p.getText().trim();
          return t === 'No clarifications requested' || t === '{{Clarification_Table}}';
        }),
        bindRow: fillClarifyDocRow_
      });
    }
    if (opts && opts.procedure !== undefined) {
      const nextProc = String(opts.procedure || '').trim() || '-';
      if (!replaceNamedRangeText_(docTab, BOOKING_DOC_RANGES_.PROCEDURE, nextProc)) {
        replaceFieldByContextFallback_(body, 'Procedure:', '', nextProc);
      }
    }
    if (opts && opts.notes !== undefined) {
      const nextNotes = String(opts.notes || '').trim() || '-';
      if (!replaceNamedRangeText_(docTab, BOOKING_DOC_RANGES_.NOTES, nextNotes)) {
        replaceFieldByContextFallback_(body, 'Notes:', '', nextNotes);
      }
    }
    if (opts && opts.wasteDisposal !== undefined) {
      populateWasteDisposalTable_(body, opts.wasteDisposal);
    }
    if (opts && opts.riskAssessment !== undefined) {
      populateRiskAssessmentTable_(body, opts.riskAssessment || []);
    }
  } finally {
    doc.saveAndClose();
  }
}

/**
 * Updates or restores the 2-column Clarification & Student Response Log table in an existing booking Doc tab.
 * @param {string} docUrl
 * @param {Array<Object>} clarRounds
 */
function updateBookingTabClarificationTable_(docUrl, clarRounds, bookingId) {
  syncBookingDocTab_(docUrl, { bookingId: bookingId, clarRounds: clarRounds, requireTabId: true });
}

/**
 * Attaches tab-scoped NamedRanges onto Status, Assigned Lab Room, Assigned Supervisor,
 * and TALT Comments right after initial placeholder replacement.
 * @param {GoogleAppsScript.Document.DocumentTab} docTab
 * @param {GoogleAppsScript.Document.Body} body
 */
function attachBookingReviewNamedRanges_(docTab, body, initialLabRoomText) {
  if (!docTab || typeof docTab.newRange !== 'function' || typeof docTab.addNamedRange !== 'function') {
    return;
  }
  const roomToken = String(initialLabRoomText || 'Pending Staff Assignment').trim() || 'Pending Staff Assignment';
  try {
    const paragraphs = body.getParagraphs();
    let commentsHeadingIdx = -1;

    paragraphs.forEach((p, idx) => {
      const txt = p.getText();
      if (txt.includes('Booking ID:') && txt.includes('Status:')) {
        addRangeOnMatchedToken_(docTab, p, 'PENDING', BOOKING_DOC_RANGES_.STATUS);
      } else if (txt.includes('Assigned Lab Room:')) {
        addRangeOnMatchedToken_(docTab, p, roomToken, BOOKING_DOC_RANGES_.LAB_ROOM);
      } else if (txt.includes('Assigned Supervisor:')) {
        addRangeOnMatchedToken_(docTab, p, 'Pending Staff Assignment', BOOKING_DOC_RANGES_.SUPERVISOR);
      } else if (txt.includes('TALT Comments:')) {
        commentsHeadingIdx = idx;
        if (txt.replace('TALT Comments:', '').trim() === '-') {
          addRangeOnMatchedToken_(docTab, p, '-', BOOKING_DOC_RANGES_.TALT_COMMENTS);
        }
      }
    });

    if (commentsHeadingIdx >= 0 && commentsHeadingIdx + 1 < paragraphs.length) {
      const nextP = paragraphs[commentsHeadingIdx + 1];
      if (nextP.getText().trim() === '-') {
        addRangeOnMatchedToken_(docTab, nextP, '-', BOOKING_DOC_RANGES_.TALT_COMMENTS);
      }
    }
  } catch (err) {
    Logger.log('[DocService] NamedRange attach warning: ' + err.message);
  }
}

function addRangeOnMatchedToken_(docTab, paragraph, token, rangeName) {
  const txt = paragraph.getText();
  const offset = txt.lastIndexOf(token);
  if (offset < 0) return;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let found = paragraph.findText(escaped);
  while (found && found.getStartOffset() !== offset) {
    found = paragraph.findText(escaped, found);
  }
  if (!found) return;
  const builder = docTab.newRange();
  builder.addElement(found.getElement(), found.getStartOffset(), found.getEndOffsetInclusive());
  docTab.addNamedRange(rangeName, builder.build());
}

/**
 * Applies review field updates (Status, Assigned Room, Supervisor, TALT Comments) onto a resolved DocumentTab body.
 */
function applyReviewFieldsToBody_(docTab, body, updates) {
  const nextStatus = String(updates.status || 'PENDING').trim();
  const nextRoom = String(updates.labRoom || '').trim() || 'Pending Staff Assignment';
  const nextSup = String(updates.supervisor || '').trim() || 'Pending Staff Assignment';
  const nextComments = String(updates.feedback || '').trim() || '-';

  const fieldTargets = [
    { rangeName: BOOKING_DOC_RANGES_.STATUS, value: nextStatus, prefix: '| Status: ', prevVal: updates.prevStatus },
    { rangeName: BOOKING_DOC_RANGES_.LAB_ROOM, value: nextRoom, prefix: 'Assigned Lab Room: ', prevVal: updates.prevRoom },
    { rangeName: BOOKING_DOC_RANGES_.SUPERVISOR, value: nextSup, prefix: 'Assigned Supervisor: ', prevVal: updates.prevSupervisor },
    { rangeName: BOOKING_DOC_RANGES_.TALT_COMMENTS, value: nextComments, prefix: 'TALT Comments:', prevVal: updates.prevFeedback }
  ];

  fieldTargets.forEach(ft => {
    const updatedViaRange = replaceNamedRangeText_(docTab, ft.rangeName, ft.value);
    if (!updatedViaRange) {
      replaceFieldByContextFallback_(body, ft.prefix, ft.prevVal, ft.value);
    }
  });
}

/**
 * Updates Status, Assigned Lab Room, Assigned Supervisor, and TALT Comments in an existing
 * booking tab when TALT reviews or edits a Queue entry.
 * Uses tab-scoped NamedRanges first, preserving text color/highlight (e.g., #188038 + yellow on Supervisor).
 * @param {string} docUrl
 * @param {Object} updates
 */
function updateBookingTabReviewFields_(docUrl, updates, bookingId) {
  syncBookingDocTab_(docUrl, { bookingId: bookingId, reviewUpdates: updates });
}

function replaceNamedRangeText_(docTab, rangeName, newValue) {
  if (typeof docTab.getNamedRanges !== 'function') return false;
  const ranges = docTab.getNamedRanges(rangeName);
  if (!ranges || ranges.length === 0) return false;

  const nr = ranges[0];
  const elems = nr.getRange().getRangeElements();
  if (!elems || elems.length === 0) return false;

  const re = elems[0];
  const el = re.getElement();
  if (!el || typeof el.asText !== 'function') return false;

  const textEl = el.asText();
  const start = re.isPartial() ? re.getStartOffset() : 0;
  const end = re.isPartial() ? re.getEndOffsetInclusive() : Math.max(0, textEl.getText().length - 1);
  const safeVal = String(newValue || '-');

  const existingAttrs = start < textEl.getText().length ? textEl.getAttributes(start) : null;
  textEl.insertText(start, safeVal);
  if (end >= start) {
    textEl.deleteText(start + safeVal.length, end + safeVal.length);
  }
  if (existingAttrs && safeVal.length > 0 && typeof textEl.setAttributes === 'function') {
    textEl.setAttributes(start, start + safeVal.length - 1, existingAttrs);
  }

  try { nr.remove(); } catch (e) {}
  const builder = docTab.newRange();
  builder.addElement(textEl, start, start + Math.max(0, safeVal.length - 1));
  docTab.addNamedRange(rangeName, builder.build());
  return true;
}

function replaceFieldByContextFallback_(body, prefix, prevVal, newVal) {
  if (typeof body.getParagraphs === 'function') {
    const paragraphs = body.getParagraphs();
    for (let i = 0; i < paragraphs.length; i++) {
      const txt = paragraphs[i].getText();
      if (prefix.startsWith('TALT Comments:') && txt.includes('TALT Comments:')) {
        const inlineComment = txt.replace(/^.*?TALT Comments:/, '').trim();
        if (inlineComment) {
          paragraphs[i].setText('TALT Comments: ' + String(newVal || '-'));
          return;
        }
        if (i + 1 < paragraphs.length) {
          paragraphs[i + 1].setText(String(newVal || '-'));
          return;
        }
        paragraphs[i].setText('TALT Comments: ' + String(newVal || '-'));
        return;
      } else if (txt.includes(prefix)) {
        const idx = txt.indexOf(prefix);
        const startOffset = idx + prefix.length;
        const pText = paragraphs[i].editAsText();
        const suffixEnd = txt.indexOf(' (Assigned by TALT', startOffset);
        const replaceEnd = suffixEnd >= 0 ? suffixEnd - 1 : txt.length - 1;
        const preservedAttrs = (startOffset < txt.length && typeof pText.getAttributes === 'function')
          ? pText.getAttributes(startOffset)
          : null;
        if (replaceEnd >= startOffset) {
          pText.deleteText(startOffset, replaceEnd);
        }
        const safeStr = String(newVal || '');
        pText.insertText(startOffset, safeStr);
        if (preservedAttrs && safeStr.length > 0 && typeof pText.setAttributes === 'function') {
          pText.setAttributes(startOffset, startOffset + safeStr.length - 1, preservedAttrs);
        }
        return;
      }
    }
  }
  const cleanNew = escapeReplacementText_(newVal);
  if (prevVal) {
    const escapedFull = (prefix + prevVal).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const found = body.findText(escapedFull);
    if (found) {
      body.replaceText(escapedFull, escapeReplacementText_(prefix) + cleanNew);
    }
  }
}

/**
 * Grants Editor access silently to student team members and canonical Staff roles (TA, LabTech, Admin)
 * without triggering Gmail "Shared with you" notification emails.
 * @param {string} projectDocId
 * @param {string} memberEmailsCsv
 */
function grantSilentDocEditors_(projectDocId, memberEmailsCsv) {
  const result = { ok: true, granted: [], failed: [] };
  try {
    const docFile = DriveApp.getFileById(projectDocId);
    const existingSet = new Set();

    if (typeof docFile.getOwner === 'function') {
      try {
        const owner = docFile.getOwner();
        if (owner && owner.getEmail()) existingSet.add(owner.getEmail().toLowerCase().trim());
      } catch (e) {}
    }
    if (typeof docFile.getEditors === 'function') {
      docFile.getEditors().forEach(u => {
        if (u && u.getEmail()) existingSet.add(u.getEmail().toLowerCase().trim());
      });
    }

    const targets = new Set(
      typeof parseEmailList_ === 'function'
        ? parseEmailList_(memberEmailsCsv)
        : String(memberEmailsCsv || '').split(/[,;\n]+/).map(e => e.toLowerCase().trim()).filter(Boolean)
    );
    readSupervisorsDirectory_().forEach(s => {
      if (ECOSYSTEM_CONFIG.STAFF_ROLES.includes(s.roleNorm) && s.email) {
        targets.add(s.email);
      }
    });

    const missing = [...targets].filter(email => {
      const norm = String(email || '').toLowerCase().trim();
      if (!norm || existingSet.has(norm)) return false;
      if (typeof isEmailAllowed_ !== 'function' || !isEmailAllowed_(norm)) {
        const maskedNorm = typeof maskEmailForLog_ === 'function' ? maskEmailForLog_(norm) : '[redacted]';
        Logger.log(`[DocService] Blocked silent Doc share for disallowed domain/email: ${maskedNorm}`);
        result.failed.push({ email: norm, reason: 'DISALLOWED_DOMAIN' });
        return false;
      }
      return true;
    });
    if (missing.length === 0) {
      result.ok = result.failed.length === 0;
      return result;
    }

    const useSilentDriveApi = typeof Drive !== 'undefined' && Drive.Permissions && typeof Drive.Permissions.create === 'function';
    missing.forEach(email => {
      try {
        if (useSilentDriveApi) {
          Drive.Permissions.create(
            { role: 'writer', type: 'user', emailAddress: email },
            projectDocId,
            { sendNotificationEmail: false, supportsAllDrives: true }
          );
        } else {
          docFile.addEditor(email);
        }
        result.granted.push(email);
      } catch (e) {
        const maskedEmail = typeof maskEmailForLog_ === 'function' ? maskEmailForLog_(email) : '[redacted]';
        const maskedErr = typeof maskEmailForLog_ === 'function' ? maskEmailForLog_(e.message) : String(e.message || '');
        Logger.log(`[DocService] Skipped adding editor (${maskedEmail}): ${maskedErr}`);
        result.failed.push({ email: email, reason: String(e.message || 'SHARE_FAILED') });
      }
    });
    result.ok = result.failed.length === 0;
    if (!result.ok) {
      Logger.log(`[DocService] Partial sharing warning for ${projectDocId}: granted=${result.granted.length}, failed=${result.failed.length}`);
    }
    return result;
  } catch (err) {
    const maskedErr = typeof maskEmailForLog_ === 'function' ? maskEmailForLog_(err.message) : String(err.message || '');
    Logger.log('[DocService] Auto-share warning: ' + maskedErr);
    return { ok: false, granted: result.granted, failed: result.failed.concat([{ email: '*', reason: String(err.message || 'AUTO_SHARE_ERROR') }]) };
  }
}
