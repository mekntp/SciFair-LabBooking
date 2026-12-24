/**
 * @file 03_InventoryService.js
 * @purpose Real-time consumables & equipment stock deduction, Autoclave/Wed P8 validation, CLEAPSS chemical concentration limits, unit conversion, and TALT prep batch math engine.
 * @exports parseInventoryStock_, isLabRequest_, isDistilledWaterItem_, normalizeConcUnit_, parseChemicalMetaNumber_, parseMinGradeMeta_, convertConcentration_, formatChemConcDisplay_, splitVolumetricFlasks_, computeRequestMaxEquivVolume_, formatPrepNum_, calculateChemicalPrepBatch_, parseRequestedChemConc_, findChemicalInventoryMeta_, validateBookingChemicalRules_, isAllowedHazcardUrl_, extractRichTextUrl_, getLabInventoryList_, normalizeItemMultiUnit_, sortItemsByInventoryOrder_, stripEquipmentPurposePrefix_, isAutoclaveItem_, resolveStockKey_, deductSlotItemsFromMap_, assertItemsCategoryStock_, getAvailableStockForSlot_, assertStockAvailable_, validateBookingEquipmentRules_
 * @dependencies 00_Config.js (ECOSYSTEM_CONFIG, getStudentSS_, getBackendSS_), 02_DatabaseService.js (mapHeaders_, mapOptionalHeaders_, parseJsonSafe_, formatCellDateIso_)
 * @sheets Student!Lab Inventory, Backend!Queue
 * @project Lab Oops OS - Project 13: Science Fair Lab Booking & Document Automation System
 */

/**
 * Returns true if an equipment or chemical entry requests borrowing/asking from the lab.
 * Treats both legacy 'Yes' and new UI 'Ask the lab' values identically.
 * @param {Object} item
 * @returns {boolean}
 */
function isLabRequest_(item) {
  if (item && isDistilledWaterItem_(item.name)) return false;
  const v = String((item && item.fromLab) || '').trim().toLowerCase();
  return v === 'yes' || v === 'ask the lab';
}

/**
 * Returns true when an item name refers to distilled water (always treated as BRING OWN).
 * @param {string} rawName
 * @returns {boolean}
 */
function isDistilledWaterItem_(rawName) {
  const clean = String(rawName || '').trim().toLowerCase();
  if (!clean) return false;
  return /\bdistilled\s*(water|h2o)\b/i.test(clean) || clean === 'di water' || clean === 'deionized water';
}

/**
 * Normalizes concentration unit strings ('%' / '%w/v' -> '% w/v', '%v/v' -> '% v/v', 'm' -> 'M').
 * @param {*} rawUnit
 * @returns {string}
 */
function normalizeConcUnit_(rawUnit) {
  const raw = String(rawUnit == null ? '' : rawUnit).trim();
  const lower = raw.toLowerCase().replace(/\s+/g, '');
  if (!raw || lower === '-' || lower === 'n/a' || lower === 'none') return '';
  if (lower === 'm' || lower === 'molar' || lower === 'mol/l' || lower === 'moldm-3') return 'M';
  if (lower === '%' || lower === '%w/v' || lower === 'w/v%') return '% w/v';
  if (lower === '%v/v' || lower === 'v/v%') return '% v/v';
  return raw;
}

/**
 * Parses numeric chemical metadata (Max Conc, Stock Conc, Molar Mass).
 * Returns null for empty, '-', 'N/A', 'Unlimited', or 'Non-hazardous'.
 * @param {*} rawVal
 * @returns {number|null}
 */
function parseChemicalMetaNumber_(rawVal) {
  const raw = String(rawVal == null ? '' : rawVal).trim();
  const lower = raw.toLowerCase();
  if (!raw || lower === '-' || lower === 'n/a' || lower === 'unlimited' || lower.includes('non-hazard') || lower.includes('no limit')) {
    return null;
  }
  const cleaned = raw.replace(/(%?\s*w\/v|%?\s*v\/v|%|m|g\/mol)$/i, '').trim();
  const num = Number(cleaned);
  return (Number.isFinite(num) && num > 0) ? num : null;
}

/**
 * Parses Min Grade column ('10', '11', '12', 'TT', or CLEAPSS strings like '(Y12)').
 * @param {*} rawVal
 * @returns {{ minGrade: number, isTtOnly: boolean }}
 */
function parseMinGradeMeta_(rawVal) {
  const raw = String(rawVal == null ? '' : rawVal).trim().toUpperCase();
  if (!raw || raw === '-' || raw === 'N/A') return { minGrade: 10, isTtOnly: false };
  if (raw === 'TT' || raw === 'TRUE' || raw === 'STAFF') return { minGrade: 99, isTtOnly: true };
  if (raw.includes('Y13') || raw === '12' || raw === 'G12') return { minGrade: 12, isTtOnly: false };
  if (raw.includes('Y12') || raw === '11' || raw === 'G11') return { minGrade: 11, isTtOnly: false };
  const num = Number(raw.replace(/^G/i, ''));
  if (Number.isFinite(num) && num >= 10 && num <= 12) return { minGrade: Math.floor(num), isTtOnly: false };
  Logger.log(`[InventoryService] Unrecognized Min Grade "${raw}" — failing closed to TT/Staff-only (minGrade 12, isTtOnly true).`);
  return { minGrade: 12, isTtOnly: true };
}

/**
 * Converts concentration between 'M' and '% w/v' using Molar Mass (C_%w/v = C_M * MM / 10).
 * @param {number} value
 * @param {string} fromUnit
 * @param {string} toUnit
 * @param {number|null} molarMass
 * @returns {number}
 */
function convertConcentration_(value, fromUnit, toUnit, molarMass) {
  const val = Number(value);
  const uFrom = normalizeConcUnit_(fromUnit);
  const uTo = normalizeConcUnit_(toUnit);
  if (!Number.isFinite(val) || val <= 0) {
    throw new Error('VALIDATION_ERROR: Concentration must be a positive number');
  }
  if (!uFrom || !uTo || uFrom === uTo) return val;

  const mm = Number(molarMass);
  if (!Number.isFinite(mm) || mm <= 0) {
    throw new Error(`VALIDATION_ERROR: Cannot convert between ${uFrom} and ${uTo} without a valid Molar Mass`);
  }
  if (uFrom === 'M' && uTo === '% w/v') return (val * mm) / 10;
  if (uFrom === '% w/v' && uTo === 'M') return (val * 10) / mm;
  throw new Error(`VALIDATION_ERROR: Incompatible concentration units (${uFrom} -> ${uTo})`);
}

/**
 * Formats a booking chemical's concentration cleanly from structured or legacy fields.
 * @param {Object} chem
 * @returns {string}
 */
function formatChemConcDisplay_(chem) {
  if (!chem || typeof chem !== 'object') return '';
  if (chem.desiredConcValue !== undefined && chem.desiredConcValue !== null && chem.desiredConcValue !== '') {
    const u = normalizeConcUnit_(chem.desiredConcUnit);
    return u ? `${chem.desiredConcValue} ${u}` : String(chem.desiredConcValue);
  }
  return String(chem.concentration || '').trim();
}

/**
 * Parses a chemical's requested concentration value and unit from either structured or legacy fields.
 * @param {Object} chem
 * @param {string} [fallbackUnit]
 * @returns {{ value: number|null, unit: string }}
 */
function parseRequestedChemConc_(chem, fallbackUnit) {
  if (chem && chem.desiredConcValue !== undefined && chem.desiredConcValue !== null && chem.desiredConcValue !== '') {
    const val = Number(chem.desiredConcValue);
    const unit = normalizeConcUnit_(chem.desiredConcUnit || fallbackUnit);
    return { value: Number.isFinite(val) ? val : null, unit: unit };
  }
  const raw = String((chem && chem.concentration) || '').trim();
  if (!raw) return { value: null, unit: normalizeConcUnit_(fallbackUnit) };
  const m = raw.match(/^([0-9]+(?:\.[0-9]+)?)\s*(.*)$/);
  if (!m) return { value: null, unit: normalizeConcUnit_(fallbackUnit) };
  const val = Number(m[1]);
  const unit = normalizeConcUnit_(m[2] || fallbackUnit);
  return { value: Number.isFinite(val) ? val : null, unit: unit };
}

/**
 * Splits a required solution volume across available volumetric flasks [10, 100, 250, 500, 1000] mL.
 * Volumes > 1000 mL use N x 1000 mL flasks plus the remainder rounded up to the nearest flask size.
 * @param {number} vNeededMl
 * @returns {{ flasks: Array<number>, totalFlaskVolMl: number, flaskSplitLabel: string }}
 */
function splitVolumetricFlasks_(vNeededMl) {
  const sizes = (ECOSYSTEM_CONFIG && ECOSYSTEM_CONFIG.VOLUMETRIC_FLASK_SIZES) || [10, 100, 250, 500, 1000];
  const maxFlask = sizes[sizes.length - 1];
  const eps = 1e-9;
  const needed = Number(vNeededMl);
  if (!Number.isFinite(needed) || needed <= 0) {
    return { flasks: [], totalFlaskVolMl: 0, flaskSplitLabel: '0 mL' };
  }

  const flasks = [];
  let rem = needed;
  while (rem - maxFlask > eps) {
    flasks.push(maxFlask);
    rem -= maxFlask;
  }
  if (rem > eps) {
    const chosen = sizes.find(s => s + eps >= rem) || maxFlask;
    flasks.push(chosen);
  }

  const counts = new Map();
  flasks.forEach(f => counts.set(f, (counts.get(f) || 0) + 1));
  const labelParts = [];
  counts.forEach((cnt, size) => {
    labelParts.push(cnt > 1 ? `${cnt} x ${size}mL` : `${size}mL`);
  });

  return {
    flasks: flasks,
    totalFlaskVolMl: flasks.reduce((sum, f) => sum + f, 0),
    flaskSplitLabel: labelParts.join(' + ')
  };
}

/**
 * Computes equivalent volume of Max Conc. stock solution for a single chemical request.
 * Enforces 0 < desiredConc <= maxConc (with M <-> % w/v conversion when Molar Mass exists).
 * @param {Object} chemMeta
 * @param {number} desiredConcVal
 * @param {string} desiredConcUnit
 * @param {number} requestedVolMl
 * @returns {{ convertedConc: number, maxEqVolMl: number }}
 */
function computeRequestMaxEquivVolume_(chemMeta, desiredConcVal, desiredConcUnit, requestedVolMl) {
  if (!chemMeta || chemMeta.maxConcValue == null || !chemMeta.maxConcUnit) {
    throw new Error(`VALIDATION_ERROR: "${chemMeta ? chemMeta.name : 'Chemical'}" does not define a CLEAPSS concentration limit`);
  }
  const reqVol = Number(requestedVolMl);
  if (!Number.isFinite(reqVol) || reqVol <= 0) {
    throw new Error(`VALIDATION_ERROR: Invalid volume for "${chemMeta.name}"`);
  }
  const reqUnit = normalizeConcUnit_(desiredConcUnit || chemMeta.maxConcUnit);
  const convertedConc = convertConcentration_(desiredConcVal, reqUnit, chemMeta.maxConcUnit, chemMeta.molarMass);
  if (convertedConc > chemMeta.maxConcValue + 1e-9) {
    throw new Error(`VALIDATION_ERROR: Desired concentration (${desiredConcVal} ${reqUnit}) exceeds CLEAPSS limit (${chemMeta.maxConcValue} ${chemMeta.maxConcUnit}) for "${chemMeta.name}"`);
  }
  const maxEqVolMl = (reqVol * convertedConc) / chemMeta.maxConcValue;
  return {
    convertedConc: Math.round(convertedConc * 1000000) / 1000000,
    maxEqVolMl: Math.round(maxEqVolMl * 10000) / 10000
  };
}

/**
 * Formats compact numeric amounts cleanly (e.g. 8 -> "8", 1.5 -> "1.5", 20.1234 -> "20.12").
 * @param {number} val
 * @returns {string}
 */
function formatPrepNum_(val) {
  const n = Math.round(Number(val) * 100) / 100;
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

/**
 * Computes the complete TALT stock preparation batch recipe for a single chemical across selected requests.
 * Supports Solid-Dissolution (M or % w/v) and Liquid-Dilution (M or % w/v or matching % v/v), plus >1000mL flask splitting.
 * @param {Object} chemMeta
 * @param {Array<Object>} requestItems
 * @returns {Object}
 */
function calculateChemicalPrepBatch_(chemMeta, requestItems) {
  if (!chemMeta || chemMeta.maxConcValue == null || !chemMeta.maxConcUnit) {
    throw new Error(`VALIDATION_ERROR: "${chemMeta ? chemMeta.name : 'Chemical'}" has no CLEAPSS max concentration for prep calculations`);
  }
  const items = Array.isArray(requestItems) ? requestItems : [];
  if (items.length === 0) {
    throw new Error('VALIDATION_ERROR: Select at least one chemical request to calculate batch preparation');
  }

  let totalUsageMl = 0;
  const resolvedItems = items.map(it => {
    const parsedConc = parseRequestedChemConc_(it, chemMeta.maxConcUnit);
    if (parsedConc.value == null || parsedConc.value <= 0) {
      throw new Error(`VALIDATION_ERROR: Missing concentration for "${chemMeta.name}" (${it.bookingId || 'request'})`);
    }
    const eq = computeRequestMaxEquivVolume_(chemMeta, parsedConc.value, parsedConc.unit || chemMeta.maxConcUnit, Number(it.qty));
    totalUsageMl += eq.maxEqVolMl;
    return Object.assign({}, it, {
      reqConcValue: parsedConc.value,
      reqConcUnit: parsedConc.unit || chemMeta.maxConcUnit,
      maxEqVolMl: eq.maxEqVolMl
    });
  });

  totalUsageMl = Math.round(totalUsageMl * 10000) / 10000;
  const split = splitVolumetricFlasks_(totalUsageMl);
  const totalPreparedMl = split.totalFlaskVolMl;
  const remainingMl = Math.max(0, Math.round((totalPreparedMl - totalUsageMl) * 10000) / 10000);
  const formulaLabel = chemMeta.formula || chemMeta.name;
  const maxConcLabel = `${chemMeta.maxConcValue}${chemMeta.maxConcUnit}`;
  const isSolidCabinet = String(chemMeta.type || '').toLowerCase() === 'solid';

  const calcSoluteForVol = (volMl) => {
    if (isSolidCabinet) {
      if (chemMeta.maxConcUnit === 'M') {
        const mm = Number(chemMeta.molarMass);
        if (!Number.isFinite(mm) || mm <= 0) {
          throw new Error(`VALIDATION_ERROR: Molar Mass required in Lab Inventory for solid "${chemMeta.name}"`);
        }
        return mm * chemMeta.maxConcValue * (volMl / 1000);
      }
      if (chemMeta.maxConcUnit === '% w/v') {
        return (chemMeta.maxConcValue / 100) * volMl;
      }
      throw new Error(`VALIDATION_ERROR: Unsupported solid Max Conc. Unit "${chemMeta.maxConcUnit}" for "${chemMeta.name}"`);
    }
    const stockVal = Number(chemMeta.stockConcValue);
    const stockUnit = normalizeConcUnit_(chemMeta.stockConcUnit);
    if (!Number.isFinite(stockVal) || stockVal <= 0 || !stockUnit) {
      throw new Error(`VALIDATION_ERROR: Stock Concentration required in Lab Inventory for liquid "${chemMeta.name}"`);
    }
    const maxInStockUnit = convertConcentration_(chemMeta.maxConcValue, chemMeta.maxConcUnit, stockUnit, chemMeta.molarMass);
    if (maxInStockUnit > stockVal + 1e-9) {
      throw new Error(`VALIDATION_ERROR: Max Conc (${maxConcLabel}) exceeds cabinet Stock Conc (${stockVal}${stockUnit}) for "${chemMeta.name}"`);
    }
    return (maxInStockUnit * volMl) / stockVal;
  };

  const totalSolute = Math.round(calcSoluteForVol(totalPreparedMl) * 10000) / 10000;
  const soluteUnit = isSolidCabinet ? 'g' : 'mL';
  const stockTag = isSolidCabinet ? '' : ` (from ${chemMeta.stockConcValue}${chemMeta.stockConcUnit} stock)`;
  const flaskPhrase = split.flasks.length > 1
    ? `${split.flaskSplitLabel} flasks (${totalPreparedMl}mL total)`
    : `${totalPreparedMl}mL flask`;
  const perFlaskBreakdown = split.flasks.map(fVol => {
    const fSolute = formatPrepNum_(calcSoluteForVol(fVol));
    return `${fSolute}${soluteUnit} in ${fVol}mL`;
  });

  const soluteUsedText = `${formatPrepNum_(totalSolute)}${soluteUnit} ${formulaLabel}${stockTag}`;
  const prepNote =
    `${soluteUsedText} in ${flaskPhrase} (=${maxConcLabel} ${formulaLabel}, max conc). ` +
    `Actual usage = ${formatPrepNum_(totalUsageMl)}mL | Remaining = ${formatPrepNum_(remainingMl)}mL` +
    (split.flasks.length > 1 ? ` [${perFlaskBreakdown.join(' + ')}]` : '');

  return {
    chemicalName: chemMeta.name,
    formula: formulaLabel,
    cabinetType: isSolidCabinet ? 'Solid' : 'Liquid',
    maxConcValue: chemMeta.maxConcValue,
    maxConcUnit: chemMeta.maxConcUnit,
    maxConcLabel: maxConcLabel,
    stockConcLabel: isSolidCabinet ? '-' : `${chemMeta.stockConcValue}${chemMeta.stockConcUnit}`,
    totalUsageMl: totalUsageMl,
    flasks: split.flasks,
    flaskSplitLabel: split.flaskSplitLabel,
    totalPreparedMl: totalPreparedMl,
    remainingMl: remainingMl,
    soluteAmount: totalSolute,
    soluteUnit: soluteUnit,
    soluteUsedText: soluteUsedText,
    perFlaskBreakdown: perFlaskBreakdown,
    prepNote: prepNote,
    items: resolvedItems
  };
}

/**
 * Matches a chemical entry in Lab Inventory case-insensitively by exact name or "Name (Formula)".
 * @param {Array<Object>} inventoryList
 * @param {string} rawName
 * @returns {Object|null}
 */
function findChemicalInventoryMeta_(inventoryList, rawName) {
  const clean = String(rawName || '').trim().toLowerCase();
  if (!clean) return null;
  const chems = (inventoryList || []).filter(i => String(i.category || '').toLowerCase() === 'chemical');
  return chems.find(i => {
    const n = String(i.name || '').trim().toLowerCase();
    const f = String(i.formula || '').trim().toLowerCase();
    return n === clean || (f && `${n} (${f})` === clean);
  }) || null;
}

/**
 * Validates booking chemical rows against CLEAPSS limits, grade restrictions, and physical state rules.
 * Attaches normalized desiredConcValue, desiredConcUnit, and calcMaxEqVolMl when matched in Lab Inventory.
 * @param {Array<Object>} chemicals
 * @param {string} gradeLabel
 * @param {boolean} isStaff
 * @returns {Array<Object>}
 */
function validateBookingChemicalRules_(chemicals, gradeLabel, isStaff) {
  const list = Array.isArray(chemicals) ? chemicals : [];
  if (list.length === 0) return list;

  const inventory = getLabInventoryList_();
  const gradeMatch = String(gradeLabel || '').match(/\d+/);
  const teamGradeNum = gradeMatch ? Number(gradeMatch[0]) : 10;

  return list.map(ch => {
    const copy = Object.assign({}, ch);
    const qty = Number(copy.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`VALIDATION_ERROR: Chemical quantity for "${copy.name}" must be greater than 0`);
    }

    const meta = findChemicalInventoryMeta_(inventory, copy.name);
    if (!meta) return copy;

    if (!isStaff) {
      if (meta.isTtOnly) {
        throw new Error(`VALIDATION_ERROR: "${meta.name}" is restricted to Teacher/Technician (TT) use only`);
      }
      if (Number(meta.minGrade || 10) > teamGradeNum) {
        throw new Error(`VALIDATION_ERROR: "${meta.name}" requires Grade ${meta.minGrade}+ under CLEAPSS rules`);
      }
    }

    if (meta.maxConcValue != null && meta.maxConcUnit) {
      copy.state = 'Liquid';
      copy.unit = 'mL';
      const parsedConc = parseRequestedChemConc_(copy, meta.maxConcUnit);
      if (parsedConc.value == null || parsedConc.value <= 0) {
        throw new Error(`VALIDATION_ERROR: Please enter a valid desired concentration (${meta.maxConcUnit}) for "${meta.name}"`);
      }
      const eq = computeRequestMaxEquivVolume_(meta, parsedConc.value, parsedConc.unit || meta.maxConcUnit, qty);
      copy.desiredConcValue = parsedConc.value;
      copy.desiredConcUnit = parsedConc.unit || meta.maxConcUnit;
      copy.concentration = `${copy.desiredConcValue} ${copy.desiredConcUnit}`;
      copy.calcMaxEqVolMl = eq.maxEqVolMl;
    } else if (String(meta.type || '').toLowerCase() === 'solid') {
      copy.state = 'Solid';
      copy.unit = 'g';
      copy.concentration = '';
      delete copy.desiredConcValue;
      delete copy.desiredConcUnit;
      delete copy.calcMaxEqVolMl;
    } else if (String(meta.type || '').toLowerCase() === 'liquid') {
      copy.state = 'Liquid';
      copy.unit = 'mL';
      delete copy.calcMaxEqVolMl;
    }

    return copy;
  });
}

/**
 * Parses Lab Inventory Total Stock cell:
 * Empty, "Unlimited", "N/A", "-", or "∞" resolves as non-counting (unlimited).
 * Numeric 0 strictly blocks borrowing as out-of-stock.
 * @param {*} rawVal
 * @returns {{ isUnlimited: boolean, qty: number|null }}
 */
function parseInventoryStock_(rawVal) {
  const raw = String(rawVal == null ? '' : rawVal).trim();
  const lower = raw.toLowerCase();
  if (raw === '' || lower === 'unlimited' || lower === 'n/a' || lower === '-' || raw === '∞') {
    return { isUnlimited: true, qty: null };
  }
  const num = Number(raw);
  return { isUnlimited: false, qty: Number.isFinite(num) ? Math.max(0, num) : 0 };
}

/**
 * Extracts a safe http/https hyperlink URL from a Google Sheets RichTextValue cell (or null/empty).
 * Supports both whole-cell hyperlinks and partial text-run hyperlinks.
 * @param {*} richTextVal
 * @returns {string}
 */
/**
 * Validates that a rich-text CLEAPSS Hazcard / SDS link uses strictly https: and an approved host.
 * @param {*} rawUrl
 * @returns {boolean}
 */
function isAllowedHazcardUrl_(rawUrl) {
  const s = String(rawUrl || '').trim();
  const m = s.match(/^https:\/\/([A-Za-z0-9.-]+)(?:\/[^\s<>"'`]*)?$/);
  if (!m) return false;
  const host = m[1].toLowerCase();
  const allowed = (typeof ECOSYSTEM_CONFIG !== 'undefined' && Array.isArray(ECOSYSTEM_CONFIG.ALLOWED_HAZCARD_HOSTS))
    ? ECOSYSTEM_CONFIG.ALLOWED_HAZCARD_HOSTS
    : ['science.cleapss.org.uk', 'www.cleapss.org.uk', 'cleapss.org.uk', 'drive.google.com', 'docs.google.com', 'pubchem.ncbi.nlm.nih.gov'];
  return allowed.includes(host);
}

function extractRichTextUrl_(richTextVal) {
  if (!richTextVal) return '';
  try {
    if (typeof richTextVal.getLinkUrl === 'function') {
      const direct = String(richTextVal.getLinkUrl() || '').trim();
      if (isAllowedHazcardUrl_(direct)) return direct;
    }
    if (typeof richTextVal.getRuns === 'function') {
      const runs = richTextVal.getRuns() || [];
      for (let i = 0; i < runs.length; i++) {
        if (runs[i] && typeof runs[i].getLinkUrl === 'function') {
          const u = String(runs[i].getLinkUrl() || '').trim();
          if (isAllowedHazcardUrl_(u)) return u;
        }
      }
    }
  } catch (e) {}
  return '';
}

/**
 * Loads baseline inventory from Lab Inventory sheet using header mapping
 * plus optional CLEAPSS chemical columns (Formula, Molar Mass, Max Conc, Stock Conc, Min Grade)
 * and rich-text CLEAPSS Hazcard hyperlinks on chemical names.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [optStudentSS] Optional pre-opened Student spreadsheet
 */
const EXEC_INVENTORY_CACHE_ = { app: null, openFn: null, sheetRef: null, data: null };

/**
 * Invalidates the per-execution memoized Lab Inventory cache.
 */
function invalidateLabInventoryCache_() {
  EXEC_INVENTORY_CACHE_.app = null;
  EXEC_INVENTORY_CACHE_.openFn = null;
  EXEC_INVENTORY_CACHE_.sheetRef = null;
  EXEC_INVENTORY_CACHE_.data = null;
}

/**
 * Reads the Lab Inventory sheet dynamically via header names (supports optional CLEAPSS columns).
 * Memoized per execution (invalidated explicitly via invalidateLabInventoryCache_()).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [optStudentSS]
 * @param {boolean} [forceRefresh]
 * @returns {Array<Object>}
 */
function getLabInventoryList_(optStudentSS, forceRefresh) {
  const studentSS = optStudentSS || getStudentSS_();
  const invSheet = studentSS.getSheetByName('Lab Inventory');
  if (!invSheet) return [];

  if (
    !forceRefresh &&
    EXEC_INVENTORY_CACHE_.data !== null &&
    EXEC_INVENTORY_CACHE_.app === SpreadsheetApp &&
    EXEC_INVENTORY_CACHE_.openFn === SpreadsheetApp.openById &&
    EXEC_INVENTORY_CACHE_.sheetRef === invSheet
  ) {
    return EXEC_INVENTORY_CACHE_.data.map(it => Object.assign({}, it, { units: Array.isArray(it.units) ? it.units.slice() : [] }));
  }

  const invValues = invSheet.getDataRange().getValues();
  if (invValues.length < 2) {
    EXEC_INVENTORY_CACHE_.app = SpreadsheetApp;
    EXEC_INVENTORY_CACHE_.openFn = SpreadsheetApp.openById;
    EXEC_INVENTORY_CACHE_.sheetRef = invSheet;
    EXEC_INVENTORY_CACHE_.data = [];
    return [];
  }

  const col = mapHeaders_(invValues[0], {
    category: ['category'],
    name: ['item / chemical name', 'item name', 'chemical name', 'item', 'name'],
    type: ['type', 'state'],
    totalStock: ['total stock', 'stock', 'quantity', 'qty'],
    unit: ['unit'],
    notes: ['notes', 'note', 'remark']
  });

  const opt = mapOptionalHeaders_(invValues[0], {
    formula: ['formula'],
    molarMass: ['molar mass', 'mm'],
    maxConcVal: ['max conc. value', 'max conc value', 'limited concentration'],
    maxConcUnit: ['max conc. unit', 'max conc unit'],
    stockConcVal: ['stock conc. value', 'stock conc value', 'stock concentration'],
    stockConcUnit: ['stock conc. unit', 'stock conc unit'],
    minGrade: ['min grade', 'min_grade', 'eligible grade'],
    hazcardUrl: ['hazcard', 'hazcard url', 'cleapss hazcard', 'link', 'url'],
    conditionStatus: ['conditionstatus', 'condition status', 'equipment status', 'maintenance status'],
    unavailableQty: ['unavailableqty', 'unavailable qty', 'damaged qty', 'maintenance qty'],
    lastInspectedDate: ['lastinspecteddate', 'last inspected date', 'last inspected'],
    maintenanceNotes: ['maintenancenotes', 'maintenance notes', 'condition notes'],
    maintenanceStartDate: ['maintenancestartdate', 'maintenance start date', 'maintenance start'],
    maintenanceEndDate: ['maintenanceenddate', 'maintenance end date', 'maintenance end'],
    defaultHazards: ['default_hazards', 'default hazards', 'hazards'],
    defaultControlMeasures: ['default_control_measures', 'default control measures', 'control measures'],
    defaultDisposal: ['default_disposal', 'default disposal', 'disposal']
  });

  let nameRichTexts = null;
  if (col.name >= 0) {
    try {
      const nameRange = invSheet.getRange(2, col.name + 1, invValues.length - 1, 1);
      if (nameRange && typeof nameRange.getRichTextValues === 'function') {
        nameRichTexts = nameRange.getRichTextValues();
      }
    } catch (e) {}
  }

  const resultList = invValues.slice(1).map((r, rowIdx) => {
    const stockInfo = parseInventoryStock_(r[col.totalStock]);
    const catStr = String(r[col.category] || '').trim();
    const isChem = catStr.toLowerCase() === 'chemical';
    const isEquip = catStr.toLowerCase() === 'equipment';
    const rawCondition = (isEquip && opt.conditionStatus >= 0) ? String(r[opt.conditionStatus] || '').trim() : '';
    const conditionStatus = isEquip ? normalizeEquipmentConditionStatus_(rawCondition) : '';
    const rawUnavail = (isEquip && opt.unavailableQty >= 0) ? Number(r[opt.unavailableQty]) : 0;
    const unavailableQty = (isEquip && Number.isFinite(rawUnavail) && rawUnavail > 0) ? Math.floor(rawUnavail) : 0;
    const lastInspectedDate = (isEquip && opt.lastInspectedDate >= 0) ? formatCellDateIso_(r[opt.lastInspectedDate]) : '';
    const maintenanceNotes = (isEquip && opt.maintenanceNotes >= 0) ? String(r[opt.maintenanceNotes] || '').trim() : '';
    const maintenanceStartDate = (isEquip && opt.maintenanceStartDate >= 0) ? formatCellDateIso_(r[opt.maintenanceStartDate]) : '';
    const maintenanceEndDate = (isEquip && opt.maintenanceEndDate >= 0) ? formatCellDateIso_(r[opt.maintenanceEndDate]) : '';
    const effectiveStock = computeEffectiveEquipmentStock_(stockInfo, isEquip, conditionStatus, unavailableQty, '', maintenanceStartDate, maintenanceEndDate);

    const maxConcVal = (isChem && opt.maxConcVal >= 0) ? parseChemicalMetaNumber_(r[opt.maxConcVal]) : null;
    const maxConcUnit = (isChem && opt.maxConcUnit >= 0 && maxConcVal != null) ? normalizeConcUnit_(r[opt.maxConcUnit]) : '';
    const stockConcVal = (isChem && opt.stockConcVal >= 0) ? parseChemicalMetaNumber_(r[opt.stockConcVal]) : null;
    const stockConcUnit = (isChem && opt.stockConcUnit >= 0 && stockConcVal != null) ? normalizeConcUnit_(r[opt.stockConcUnit]) : '';
    const molarMass = (isChem && opt.molarMass >= 0) ? parseChemicalMetaNumber_(r[opt.molarMass]) : null;
    const formula = (isChem && opt.formula >= 0) ? String(r[opt.formula] || '').trim() : '';
    const cleanFormula = (formula === '-' || formula.toLowerCase() === 'n/a') ? '' : formula;
    const gradeMeta = (isChem && opt.minGrade >= 0) ? parseMinGradeMeta_(r[opt.minGrade]) : { minGrade: 10, isTtOnly: false };
    const rtUrl = (nameRichTexts && nameRichTexts[rowIdx]) ? extractRichTextUrl_(nameRichTexts[rowIdx][0]) : '';
    const colHazUrl = (opt.hazcardUrl >= 0) ? String(r[opt.hazcardUrl] || '').trim() : '';
    const hazcardUrl = rtUrl || (isAllowedHazcardUrl_(colHazUrl) ? colHazUrl : '');
    const hazcardCode = isChem ? extractHazcardCode_(colHazUrl, hazcardUrl, String(r[col.notes] || '')) : '';
    const defaultHazards = (isChem && opt.defaultHazards >= 0) ? String(r[opt.defaultHazards] || '').trim() : '';
    const defaultControlMeasures = (isChem && opt.defaultControlMeasures >= 0) ? String(r[opt.defaultControlMeasures] || '').trim() : '';
    const defaultDisposal = (isChem && opt.defaultDisposal >= 0) ? String(r[opt.defaultDisposal] || '').trim() : '';

    const rawUnit = String(r[col.unit] || '').trim();
    const units = rawUnit ? rawUnit.split(',').map(u => u.trim()).filter(Boolean) : [];

    return {
      category: catStr,
      name: String(r[col.name] || '').trim(),
      type: String(r[col.type] || '').trim(),
      isUnlimited: effectiveStock.isUnlimited,
      totalStock: effectiveStock.isUnlimited ? 'Unlimited' : effectiveStock.qty,
      rawTotalStock: stockInfo.isUnlimited ? 'Unlimited' : stockInfo.qty,
      unit: units[0] || '',
      units: units,
      sheetOrder: rowIdx,
      notes: String(r[col.notes] || '').trim(),
      conditionStatus: conditionStatus,
      unavailableQty: unavailableQty,
      lastInspectedDate: lastInspectedDate,
      maintenanceNotes: maintenanceNotes,
      maintenanceStartDate: maintenanceStartDate,
      maintenanceEndDate: maintenanceEndDate,
      formula: cleanFormula,
      molarMass: molarMass,
      maxConcValue: maxConcVal,
      maxConcUnit: maxConcUnit,
      stockConcValue: stockConcVal,
      stockConcUnit: stockConcUnit,
      minGrade: gradeMeta.minGrade,
      isTtOnly: gradeMeta.isTtOnly,
      isHazardous: Boolean(isChem && ((maxConcVal != null && maxConcUnit) || defaultHazards || hazcardCode)),
      hazcardUrl: hazcardUrl,
      hazcardCode: hazcardCode,
      defaultHazards: defaultHazards,
      defaultControlMeasures: defaultControlMeasures,
      defaultDisposal: defaultDisposal
    };
  }).filter(i => i.name);

  EXEC_INVENTORY_CACHE_.app = SpreadsheetApp;
  EXEC_INVENTORY_CACHE_.openFn = SpreadsheetApp.openById;
  EXEC_INVENTORY_CACHE_.sheetRef = invSheet;
  EXEC_INVENTORY_CACHE_.data = resultList;
  return resultList.map(it => Object.assign({}, it, { units: Array.isArray(it.units) ? it.units.slice() : [] }));
}

/**
 * Normalizes and validates comma-separated multi-unit choices (e.g. "sheets, box") against Student!Lab Inventory.
 * Keeps CLEAPSS concentration-limited chemicals in mL for volumetric flask prep accuracy.
 * @param {Array<Object>} items
 * @param {string} category ('Equipment' | 'Chemical')
 * @param {Array<Object>} [inventoryList]
 * @returns {Array<Object>}
 */
function normalizeItemMultiUnit_(items, category, inventoryList) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return [];
  const inv = Array.isArray(inventoryList) ? inventoryList : getLabInventoryList_();
  const catLow = String(category || '').toLowerCase();

  return list.map(it => {
    const baseName = stripEquipmentPurposePrefix_(it && it.name).toLowerCase();
    const meta = inv.find(m => {
      if (catLow && String(m.category || '').toLowerCase() !== catLow) return false;
      const mn = String(m.name || '').trim().toLowerCase();
      const mf = String(m.formula || '').trim().toLowerCase();
      return mn === baseName || (mf && `${mn} (${mf})` === baseName);
    });
    const out = Object.assign({}, it);
    const chosenUnit = String(out.unit || '').trim();
    if (meta && Array.isArray(meta.units) && meta.units.length > 1) {
      const isCleapssDiluted = catLow === 'chemical' && meta.maxConcValue != null && meta.maxConcUnit;
      if (!isCleapssDiluted) {
        const matched = meta.units.find(u => u.toLowerCase() === chosenUnit.toLowerCase());
        out.unit = matched || meta.units[0];
      }
    } else if (chosenUnit) {
      out.unit = chosenUnit;
    } else if (catLow === 'equipment') {
      delete out.unit;
    }
    return out;
  });
}

/**
 * Sorts booking items using canonical 4-tier priority + live Student!Lab Inventory Col B row position:
 *   0 = Approved ("Ask the lab")
 *   1 = Pending ("Ask the lab")
 *   2 = Bring own ("No, Bring your own" / Distilled water / Bring own)
 *   3 = Declined
 * Within each tier, listed items follow Student!Lab Inventory Col B row order (sheetOrder),
 * followed by unlisted custom items preserving relative entry order.
 * @param {Array<Object>} items
 * @param {string} [category]
 * @param {Array<Object>} [inventoryList]
 * @returns {Array<Object>}
 */
function sortItemsByInventoryOrder_(items, category, inventoryList) {
  const list = Array.isArray(items) ? items : [];
  if (list.length <= 1) return list.slice();

  let inv = Array.isArray(inventoryList) ? inventoryList : null;
  if (!inv) {
    try { inv = getLabInventoryList_(); } catch (e) { inv = []; }
  }
  const catLow = String(category || '').toLowerCase();
  const orderMap = {};
  (inv || []).forEach((m, idx) => {
    if (catLow && String(m.category || '').toLowerCase() !== catLow) return;
    const ord = Number.isFinite(Number(m.sheetOrder)) ? Number(m.sheetOrder) : idx;
    const mn = String(m.name || '').trim().toLowerCase();
    const mf = String(m.formula || '').trim().toLowerCase();
    if (mn && orderMap[mn] === undefined) orderMap[mn] = ord;
    if (mn && mf && orderMap[`${mn} (${mf})`] === undefined) orderMap[`${mn} (${mf})`] = ord;
  });

  const getRank = (item) => {
    if (item && typeof isDistilledWaterItem_ === 'function' && isDistilledWaterItem_(item.name)) return 2;
    const app = String((item && item.approval) || '').trim();
    if (app === 'Approved') return 0;
    if (app === 'Declined') return 3;
    if (app === 'Bring own') return 2;
    return isLabRequest_(item) ? 1 : 2;
  };
  const getOrder = (item) => {
    const base = stripEquipmentPurposePrefix_(item && item.name).toLowerCase();
    return Object.prototype.hasOwnProperty.call(orderMap, base) ? orderMap[base] : Number.MAX_SAFE_INTEGER;
  };

  return list.map((item, idx) => ({ item, idx, rank: getRank(item), ord: getOrder(item) }))
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.ord !== b.ord) return a.ord - b.ord;
      return a.idx - b.idx;
    })
    .map(w => w.item);
}

/**
 * Maps purpose-prefixed equipment variants (e.g. "[Prep] Autoclave", "[Clean up] Autoclave")
 * back to their canonical Lab Inventory key for shared physical stock calculation.
 * @param {string} rawName
 * @returns {string}
 */
function stripEquipmentPurposePrefix_(rawName) {
  return String(rawName || '').trim().replace(/^\[(?:Prep|Clean up|Waste Disinfection)\]\s*/i, '').trim();
}

/**
 * Checks whether an equipment name refers to the Lab Autoclave.
 * @param {string} rawName
 * @returns {boolean}
 */
function isAutoclaveItem_(rawName) {
  return stripEquipmentPurposePrefix_(rawName).toLowerCase() === 'autoclave';
}

/**
 * Validates period-specific equipment rules (no Autoclave during P8, single Autoclave entry, required [Prep]/[Clean up] tag).
 * Throws VALIDATION_ERROR on invalid configurations.
 * @param {string} period
 * @param {Array<Object>} equipment
 */
function validateBookingEquipmentRules_(period, equipment) {
  const basePeriod = String(period || '').trim().startsWith('P8') ? 'P8' : String(period || '').trim();
  let autoclaveCount = 0;
  for (const eq of (equipment || [])) {
    const rawName = String((eq && eq.name) || '').trim();
    if (!isAutoclaveItem_(rawName)) continue;
    autoclaveCount++;
    if (basePeriod === 'P8') {
      throw new Error('VALIDATION_ERROR: Autoclave cannot be requested for Period 8 (P8) sessions due to sterilization cycle time.');
    }
    if (!/^\[(Prep|Clean up)\]\s*Autoclave$/i.test(rawName)) {
      throw new Error('VALIDATION_ERROR: Please select [Prep] or [Clean up] purpose when booking the Autoclave.');
    }
  }
  if (autoclaveCount > 1) {
    throw new Error('VALIDATION_ERROR: Only one Autoclave purpose ([Prep] or [Clean up]) may be requested per session.');
  }
}

/**
 * Resolves live stockMap key matching rawName (supporting "[Prep] Autoclave" / "[Clean up] Autoclave").
 * @param {Object<string, number>} stockMap
 * @param {string} rawName
 * @returns {string|null}
 */
function resolveStockKey_(stockMap, rawName) {
  const direct = String(rawName || '').trim();
  if (Object.prototype.hasOwnProperty.call(stockMap, direct)) return direct;
  const base = stripEquipmentPurposePrefix_(direct);
  if (Object.prototype.hasOwnProperty.call(stockMap, base)) return base;
  const baseLower = base.toLowerCase();
  return Object.keys(stockMap).find(k => k.toLowerCase() === baseLower) || null;
}

function deductSlotItemsFromMap_(stockMap, rawJson, logCtx, stockMetaMap) {
  const ctxBid = (logCtx && logCtx.bookingId) ? String(logCtx.bookingId).trim() : 'unknown';
  const ctxCat = (logCtx && logCtx.category) ? String(logCtx.category).trim() : 'Items';
  let parsed;
  try {
    parsed = JSON.parse(rawJson || '[]');
  } catch (parseErr) {
    Logger.log(`[InventoryService] Corrupt ${ctxCat} JSON in booking ${ctxBid}: ${parseErr.message}`);
    if (logCtx && logCtx.corruptCategories) logCtx.corruptCategories.push({ bookingId: ctxBid, category: ctxCat, error: parseErr.message });
    if (stockMap && typeof stockMap === 'object' && stockMap.__corruptCategories) {
      stockMap.__corruptCategories.push({ bookingId: ctxBid, category: ctxCat, error: parseErr.message });
    }
    throw new Error(`CORRUPT_RESERVATION_JSON: Corrupt ${ctxCat} JSON in booking ${ctxBid}`);
  }
  if (!Array.isArray(parsed)) {
    Logger.log(`[InventoryService] Non-array ${ctxCat} JSON in booking ${ctxBid}`);
    if (logCtx && logCtx.corruptCategories) logCtx.corruptCategories.push({ bookingId: ctxBid, category: ctxCat, error: 'NON_ARRAY' });
    if (stockMap && typeof stockMap === 'object' && stockMap.__corruptCategories) {
      stockMap.__corruptCategories.push({ bookingId: ctxBid, category: ctxCat, error: 'NON_ARRAY' });
    }
    throw new Error(`CORRUPT_RESERVATION_JSON: Non-array ${ctxCat} JSON in booking ${ctxBid}`);
  }
  const metaMap = stockMetaMap || (stockMap && stockMap.__meta) || null;
  parsed.forEach((item, itemIdx) => {
    try {
      if (isLabRequest_(item) && item.approval !== 'Declined' && item.approval !== 'Bring own') {
        const key = resolveStockKey_(stockMap, item.name);
        if (key && stockMap[key] !== 'Unlimited') {
          const qty = Number(item.qty);
          if (!Number.isFinite(qty) || qty <= 0) {
            throw new Error(`VALIDATION_ERROR: Invalid item quantity for "${String((item && item.name) || '').trim()}"`);
          }
          const meta = metaMap && metaMap[key] ? metaMap[key] : null;
          if (meta) {
            const reqUnit = String((item && item.unit) || '').trim().toLowerCase();
            const baseUnit = String(meta.unit || '').trim().toLowerCase();
            // CLEAPSS diluted chemical: skip raw liquid-volume deduction against solid gram stock
            const isDilutedLiquidVsSolid = meta.maxConcValue !== null && meta.maxConcValue !== undefined &&
              /^(ml|l|milliliter|milliliters|liter|liters)$/i.test(reqUnit) &&
              /^(g|kg|gram|grams)$/i.test(baseUnit);
            if (isDilutedLiquidVsSolid) {
              return;
            }
            // Multi-unit mismatch: only deduct numeric cap when units match
            if (reqUnit && baseUnit && reqUnit !== baseUnit) {
              return;
            }
          }
          const remaining = Math.max(0, stockMap[key] - qty);
          if (!Number.isFinite(remaining)) {
            throw new Error(`Computed remaining stock is NaN for "${key}"`);
          }
          stockMap[key] = remaining;
        }
      }
    } catch (itemErr) {
      if (itemErr && itemErr.message && itemErr.message.startsWith('VALIDATION_ERROR:')) throw itemErr;
      Logger.log(`[InventoryService] Corrupt ${ctxCat} item #${itemIdx} in booking ${ctxBid}: ${itemErr.message}`);
    }
  });
}

/**
 * Validates requested Equipment or Chemical rows against live slot stock.
 * Clones the stock map and decrements remaining quantity per row to prevent duplicate-row double-spend.
 * Skips Unlimited / unlisted ("Ask the lab") items while failing closed on insufficient stock.
 * @param {Array<Object>} items
 * @param {Object<string, number|string>} currentStock
 * @param {string} nounLabel
 * @param {Function} insufficientMsgFn
 * @param {Object<string, Object>} [stockMetaMap]
 */
function assertItemsCategoryStock_(items, currentStock, nounLabel, insufficientMsgFn, stockMetaMap) {
  const remainingStock = Object.assign({}, currentStock || {});
  const metaMap = stockMetaMap || (currentStock && currentStock.__meta) || null;
  if (currentStock && Array.isArray(currentStock.__corruptCategories) && currentStock.__corruptCategories.length > 0) {
    const match = currentStock.__corruptCategories.find(c => String(c.category || '').toLowerCase() === String(nounLabel || '').toLowerCase());
    if (match) {
      throw new Error(`CORRUPT_RESERVATION_JSON: Cannot verify ${nounLabel} stock due to corrupt record in booking ${match.bookingId}`);
    }
  }
  for (const item of items) {
    const qty = Number(item && item.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`VALIDATION_ERROR: Invalid ${nounLabel} quantity for "${String((item && item.name) || '').trim()}"`);
    }
    if (isLabRequest_(item) && item.approval !== 'Declined' && item.approval !== 'Bring own') {
      const key = resolveStockKey_(remainingStock, item.name);
      if (!key) continue; // Custom/unlisted item -> reviewed via "Ask the lab"
      const avail = remainingStock[key];
      if (avail === 'Unlimited') continue;
      const meta = metaMap && metaMap[key] ? metaMap[key] : null;
      if (meta) {
        const reqUnit = String((item && item.unit) || '').trim().toLowerCase();
        const baseUnit = String(meta.unit || '').trim().toLowerCase();
        const isDilutedLiquidVsSolid = meta.maxConcValue !== null && meta.maxConcValue !== undefined &&
          /^(ml|l|milliliter|milliliters|liter|liters)$/i.test(reqUnit) &&
          /^(g|kg|gram|grams)$/i.test(baseUnit);
        if (isDilutedLiquidVsSolid) continue;
        if (reqUnit && baseUnit && reqUnit !== baseUnit) continue;
      }
      const availNum = avail ?? 0;
      if (qty > availNum) {
        throw new Error(insufficientMsgFn(item, availNum));
      }
      remainingStock[key] = availNum - qty;
    }
  }
}

/**
 * Calculates live remaining stock for a specific date and period.
 * Holds stock across PENDING, APPROVED, NEEDS CLARIFICATION, and UNAVAILABLE (Lab Class),
 * excluding individual items marked Declined or Bring own and optionally an excluded Queue row.
 * @param {string} dateStr
 * @param {string} period
 * @param {number} [excludeRowNum]
 * @returns {Object<string, number>}
 */
function getAvailableStockForSlot_(dateStr, period, excludeRowNum) {
  const basePeriod = period.startsWith('P8') ? 'P8' : period;
  const studentSS = getStudentSS_();
  const backendSS = getBackendSS_();

  const invSheet = studentSS.getSheetByName('Lab Inventory');
  const stockMap = {};
  if (invSheet) {
    const invValues = invSheet.getDataRange().getValues();
    if (invValues.length >= 2) {
      const col = mapHeaders_(invValues[0], {
        name: ['item / chemical name', 'item name', 'chemical name', 'item', 'name'],
        totalStock: ['total stock', 'stock', 'quantity', 'qty']
      });
      const optSlot = mapOptionalHeaders_(invValues[0], {
        category: ['category'],
        conditionStatus: ['conditionstatus', 'condition status', 'equipment status', 'maintenance status'],
        unavailableQty: ['unavailableqty', 'unavailable qty', 'damaged qty', 'maintenance qty'],
        maintenanceStartDate: ['maintenancestartdate', 'maintenance start date', 'maintenance start'],
        maintenanceEndDate: ['maintenanceenddate', 'maintenance end date', 'maintenance end']
      });
      invValues.slice(1).forEach(r => {
        const name = String(r[col.name] || '').trim();
        if (name) {
          const stockInfo = parseInventoryStock_(r[col.totalStock]);
          const isEquip = optSlot.category >= 0 && String(r[optSlot.category] || '').trim().toLowerCase() === 'equipment';
          const cond = (isEquip && optSlot.conditionStatus >= 0) ? normalizeEquipmentConditionStatus_(r[optSlot.conditionStatus]) : 'Available';
          const unavail = (isEquip && optSlot.unavailableQty >= 0) ? Number(r[optSlot.unavailableQty]) : 0;
          const mStart = (isEquip && optSlot.maintenanceStartDate >= 0) ? formatCellDateIso_(r[optSlot.maintenanceStartDate]) : '';
          const mEnd = (isEquip && optSlot.maintenanceEndDate >= 0) ? formatCellDateIso_(r[optSlot.maintenanceEndDate]) : '';
          const eff = computeEffectiveEquipmentStock_(stockInfo, isEquip, cond, Number.isFinite(unavail) && unavail > 0 ? Math.floor(unavail) : 0, dateStr, mStart, mEnd);
          stockMap[name] = eff.isUnlimited ? 'Unlimited' : eff.qty;
        }
      });
    }
  }

  const queueSheet = backendSS.getSheetByName('Queue');
  if (queueSheet) {
    const queueData = queueSheet.getDataRange().getValues().slice(1);
    const holdStatuses = ['PENDING', 'APPROVED', 'NEEDS CLARIFICATION', 'UNAVAILABLE (Lab Class)'];

    queueData.forEach((row, idx) => {
      const rowNum = idx + 2;
      if (excludeRowNum && rowNum === Number(excludeRowNum)) return;
      const rowDate = formatCellDateIso_(row[QUEUE_COL.IDX.DATE]);
      const rowPeriod = String(row[QUEUE_COL.IDX.PERIOD]).trim();
      const rowBasePeriod = rowPeriod.startsWith('P8') ? 'P8' : rowPeriod;
      const status = String(row[QUEUE_COL.IDX.APPROVAL_STATUS]).trim();

      if (rowDate === dateStr && rowBasePeriod === basePeriod && holdStatuses.includes(status)) {
        const safeBid = String(row[QUEUE_COL.IDX.BOOKING_ID] || `row-${rowNum}`).trim();
        try {
          deductSlotItemsFromMap_(stockMap, row[QUEUE_COL.IDX.EQUIPMENT_JSON], { bookingId: safeBid, category: 'Equipment' });
        } catch (eqErr) {
          Logger.log(`[InventoryService] Equipment stock deduction warning for ${safeBid}: ${eqErr.message}`);
        }
        try {
          deductSlotItemsFromMap_(stockMap, row[QUEUE_COL.IDX.CHEMICALS_JSON], { bookingId: safeBid, category: 'Chemical' });
        } catch (chErr) {
          Logger.log(`[InventoryService] Chemical stock deduction warning for ${safeBid}: ${chErr.message}`);
        }
      }
    });
  }

  return stockMap;
}

/**
 * Validates requested items against live stock for a slot.
 * Skips stock cap checks for items marked Unlimited / non-counting.
 * @param {string} dateStr
 * @param {string} period
 * @param {Array<Object>} equipment
 * @param {Array<Object>} chemicals
 * @param {number} [excludeRowNum]
 */
function assertStockAvailable_(dateStr, period, equipment, chemicals, excludeRowNum) {
  const currentStock = getAvailableStockForSlot_(dateStr, period, excludeRowNum);
  assertItemsCategoryStock_(equipment, currentStock, 'equipment', (eq, avail) =>
    `สต็อกไม่เพียงพอสำหรับอุปกรณ์ "${eq.name}" ในรอบ ${dateStr} (${period}) คงเหลือเพียง ${avail} ชิ้น`
  );
  assertItemsCategoryStock_(chemicals, currentStock, 'chemical', (ch, avail) =>
    `สต็อกไม่เพียงพอสำหรับสารเคมี "${ch.name}" คงเหลือเพียง ${avail} ${ch.unit || ''}`
  );
}

/**
 * Normalizes equipment ConditionStatus to canonical values (v3.6.0, Equipment only).
 * @param {*} rawVal
 * @returns {'Available'|'Under Maintenance'|'Damaged'|'Missing'}
 */
function normalizeEquipmentConditionStatus_(rawVal) {
  const s = String(rawVal || '').trim().toLowerCase();
  if (!s || s === 'available' || s === 'ok' || s === 'good') return 'Available';
  if (s === 'under maintenance' || s === 'maintenance' || s === 'repair') return 'Under Maintenance';
  if (s === 'damaged' || s === 'broken') return 'Damaged';
  if (s === 'missing' || s === 'lost') return 'Missing';
  Logger.log(`[InventoryService] Unrecognized ConditionStatus "${String(rawVal).trim()}" — failing closed to Under Maintenance.`);
  return 'Under Maintenance';
}

/**
 * Checks whether a target booking date (yyyy-MM-dd) falls within an optional inclusive
 * maintenance date window [maintenanceStartDate, maintenanceEndDate].
 * When both bounds are blank, returns true (applies to all dates).
 * Fails closed (returns true / unavailable) if a manual sheet typo yields start > end.
 * @param {string} [dateStr]
 * @param {string} [maintenanceStartDate]
 * @param {string} [maintenanceEndDate]
 * @returns {boolean}
 */
function isDateInMaintenanceWindow_(dateStr, maintenanceStartDate, maintenanceEndDate) {
  const start = String(maintenanceStartDate || '').trim();
  const end = String(maintenanceEndDate || '').trim();
  if (!start && !end) return true;
  if (start && end && start > end) {
    Logger.log(`[InventoryService] Inverted maintenance window (${start} > ${end}) — failing closed (unavailable).`);
    return true;
  }
  let target = String(dateStr || '').trim();
  if (!target) {
    try {
      target = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE || 'Asia/Bangkok', 'yyyy-MM-dd');
    } catch (e) {
      target = new Date().toISOString().slice(0, 10);
    }
  }
  if (start && target < start) return false;
  if (end && target > end) return false;
  return true;
}

/**
 * Computes effective bookable stock for Equipment taking ConditionStatus, UnavailableQty,
 * and optional date-only multi-day maintenance window [maintenanceStartDate, maintenanceEndDate] into account.
 * Never alters Chemical rows.
 * @param {{ isUnlimited: boolean, qty: number }} stockInfo
 * @param {boolean} isEquipment
 * @param {string} conditionStatus
 * @param {number} unavailableQty
 * @param {string} [dateStr]
 * @param {string} [maintenanceStartDate]
 * @param {string} [maintenanceEndDate]
 * @returns {{ isUnlimited: boolean, qty: number }}
 */
function computeEffectiveEquipmentStock_(stockInfo, isEquipment, conditionStatus, unavailableQty, dateStr, maintenanceStartDate, maintenanceEndDate) {
  if (!isEquipment) return stockInfo;
  if (!isDateInMaintenanceWindow_(dateStr, maintenanceStartDate, maintenanceEndDate)) {
    return stockInfo;
  }
  const blockedStatuses = ['Damaged', 'Under Maintenance', 'Missing'];
  if (blockedStatuses.includes(conditionStatus)) {
    return { isUnlimited: false, qty: 0 };
  }
  if (stockInfo.isUnlimited) return stockInfo;
  const deducted = Math.max(0, Number(stockInfo.qty || 0) - Math.max(0, Number(unavailableQty || 0)));
  return { isUnlimited: false, qty: deducted };
}

/**
 * Extracts a CLEAPSS Hazcard code (e.g. HC047A, HC091) from optional column text, URL, or notes.
 * @param {string} colVal
 * @param {string} urlVal
 * @param {string} notesVal
 * @returns {string}
 */
function extractHazcardCode_(colVal, urlVal, notesVal) {
  const sources = [colVal, urlVal, notesVal];
  for (let i = 0; i < sources.length; i++) {
    const s = String(sources[i] || '').trim();
    if (!s) continue;
    const m = s.match(/\b(HC\s*\d{2,3}[A-Z]?)\b/i);
    if (m) return m[1].replace(/\s+/g, '').toUpperCase();
  }
  return '';
}
