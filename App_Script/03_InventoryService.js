/**
 * @file 03_InventoryService.js
 * @purpose Real-time consumables & equipment stock deduction, Autoclave/Wed P8 validation, and slot availability engine.
 * @exports parseInventoryStock_, getLabInventoryList_, getAvailableStockForSlot_, assertStockAvailable_, validateBookingEquipmentRules_
 * @dependencies 00_Config.js (ECOSYSTEM_CONFIG), 02_DatabaseService.js (mapHeaders_, parseJsonSafe_, formatCellDateIso_)
 * @sheets Student!Lab Inventory, Backend!Queue
 * @project Lab Oops OS - Project 13: Science Fair Lab Booking & Document Automation System
 */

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
 * Loads baseline inventory from Lab Inventory sheet using header mapping.
 * @returns {Array<Object>}
 */
function getLabInventoryList_() {
  const studentSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.STUDENT_SHEET_ID);
  const invSheet = studentSS.getSheetByName('Lab Inventory');
  if (!invSheet) return [];

  const invValues = invSheet.getDataRange().getValues();
  if (invValues.length < 2) return [];

  const col = mapHeaders_(invValues[0], {
    category: ['category'],
    name: ['item / chemical name', 'item name', 'chemical name', 'item', 'name'],
    type: ['type', 'state'],
    totalStock: ['total stock', 'stock', 'quantity', 'qty'],
    unit: ['unit'],
    notes: ['notes', 'note', 'remark']
  });

  return invValues.slice(1).map(r => {
    const stockInfo = parseInventoryStock_(r[col.totalStock]);
    return {
      category: String(r[col.category] || '').trim(),
      name: String(r[col.name] || '').trim(),
      type: String(r[col.type] || '').trim(),
      isUnlimited: stockInfo.isUnlimited,
      totalStock: stockInfo.isUnlimited ? 'Unlimited' : stockInfo.qty,
      unit: String(r[col.unit] || '').trim(),
      notes: String(r[col.notes] || '').trim()
    };
  }).filter(i => i.name);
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

/**
 * Calculates live remaining stock for a specific date and period.
 * Holds stock across PENDING, APPROVED, NEEDS CLARIFICATION, and UNAVAILABLE (Lab Class).
 * @param {string} dateStr
 * @param {string} period
 * @returns {Object<string, number>}
 */
function getAvailableStockForSlot_(dateStr, period) {
  const basePeriod = period.startsWith('P8') ? 'P8' : period;
  const studentSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.STUDENT_SHEET_ID);
  const backendSS = SpreadsheetApp.openById(ECOSYSTEM_CONFIG.BACKEND_SHEET_ID);

  const invSheet = studentSS.getSheetByName('Lab Inventory');
  const stockMap = {};
  if (invSheet) {
    const invValues = invSheet.getDataRange().getValues();
    if (invValues.length >= 2) {
      const col = mapHeaders_(invValues[0], {
        name: ['item / chemical name', 'item name', 'chemical name', 'item', 'name'],
        totalStock: ['total stock', 'stock', 'quantity', 'qty']
      });
      invValues.slice(1).forEach(r => {
        const name = String(r[col.name] || '').trim();
        if (name) {
          const stockInfo = parseInventoryStock_(r[col.totalStock]);
          stockMap[name] = stockInfo.isUnlimited ? 'Unlimited' : stockInfo.qty;
        }
      });
    }
  }

  const queueSheet = backendSS.getSheetByName('Queue');
  if (queueSheet) {
    const queueData = queueSheet.getDataRange().getValues().slice(1);
    const holdStatuses = ['PENDING', 'APPROVED', 'NEEDS CLARIFICATION', 'UNAVAILABLE (Lab Class)'];

    queueData.forEach(row => {
      const rowDate = row[2] instanceof Date ? Utilities.formatDate(row[2], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd') : String(row[2]).trim();
      const rowPeriod = String(row[3]).trim();
      const rowBasePeriod = rowPeriod.startsWith('P8') ? 'P8' : rowPeriod;
      const status = String(row[11]).trim();

      if (rowDate === dateStr && rowBasePeriod === basePeriod && holdStatuses.includes(status)) {
        try {
          JSON.parse(row[12] || '[]').forEach(item => {
            if (item.fromLab === 'Yes') {
              const key = resolveStockKey_(stockMap, item.name);
              if (key && stockMap[key] !== 'Unlimited') {
                stockMap[key] = Math.max(0, stockMap[key] - Number(item.qty));
              }
            }
          });
          JSON.parse(row[13] || '[]').forEach(chem => {
            if (chem.fromLab === 'Yes') {
              const key = resolveStockKey_(stockMap, chem.name);
              if (key && stockMap[key] !== 'Unlimited') {
                stockMap[key] = Math.max(0, stockMap[key] - Number(chem.qty));
              }
            }
          });
        } catch (e) {}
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
 */
function assertStockAvailable_(dateStr, period, equipment, chemicals) {
  const currentStock = getAvailableStockForSlot_(dateStr, period);

  for (const eq of equipment) {
    const qty = Number(eq.qty);
    if (eq.fromLab === 'Yes') {
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error(`VALIDATION_ERROR: Invalid equipment quantity for "${eq.name}"`);
      }
      const key = resolveStockKey_(currentStock, eq.name);
      const avail = key ? currentStock[key] : 0;
      if (avail === 'Unlimited') continue;
      if (qty > (avail ?? 0)) {
        throw new Error(`สต็อกไม่เพียงพอสำหรับอุปกรณ์ "${eq.name}" ในรอบ ${dateStr} (${period}) คงเหลือเพียง ${avail} ชิ้น`);
      }
    }
  }

  for (const ch of chemicals) {
    const qty = Number(ch.qty);
    if (ch.fromLab === 'Yes') {
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error(`VALIDATION_ERROR: Invalid chemical quantity for "${ch.name}"`);
      }
      const key = resolveStockKey_(currentStock, ch.name);
      const avail = key ? currentStock[key] : 0;
      if (avail === 'Unlimited') continue;
      if (qty > (avail ?? 0)) {
        throw new Error(`สต็อกไม่เพียงพอสำหรับสารเคมี "${ch.name}" คงเหลือเพียง ${avail} ${ch.unit || ''}`);
      }
    }
  }
}
