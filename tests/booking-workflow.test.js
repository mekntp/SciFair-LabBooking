/**
 * gworkspace-qa-suite: Bookings Workflow Unit & Client-Simulation Test Suite
 * Tests Dummy Test group mock bookings (Thu Nov 26 P6 & P8 with equipment + chemical;
 * Fri Nov 27 P6 with equipment and NO chemical) under Student & Simulated-Student modes.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { loadAppScriptFiles, readCombinedClientScripts } = require('./helpers/gas-sandbox');

const ROOT_DIR = path.resolve(__dirname, '..');
const APP_SCRIPT_DIR = path.join(ROOT_DIR, 'App_Script');
const MOCK_PATH = path.join(__dirname, 'mock-bookings.json');

function makeSheet(name, initialRows = []) {
  const rows = initialRows.map(r => [...r]);
  const validations = {};
  const sheet = {
    _name: name,
    _rows: rows,
    _validations: validations,
    getName: () => name,
    getLastRow: () => rows.length,
    getLastColumn: () => (rows[0] ? rows[0].length : 1),
    clear: () => { rows.length = 0; },
    deleteRow: (rIdx) => { rows.splice(rIdx - 1, 1); },
    setFrozenRows: () => sheet,
    autoResizeColumns: () => sheet,
    appendRow: (row) => { rows.push([...row]); return sheet; },
    hideRows: () => {},
    getDataRange: () => ({
      getValues: () => rows.map(r => [...r])
    }),
    getRange: (rowOrA1, col, numRows, numCols) => {
      if (typeof rowOrA1 === 'string') {
        const m = rowOrA1.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
        const colIdx = (c) => c.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        return {
          setDataValidation: (rule) => { validations[rowOrA1] = rule; },
          clearDataValidations: () => { delete validations[rowOrA1]; },
          getValues: () => {
            if (!m) return [[]];
            const c1 = colIdx(m[1]), r1 = Number(m[2]) - 1, c2 = colIdx(m[3]), r2 = Math.min(rows.length - 1, Number(m[4]) - 1);
            const out = [];
            for (let r = r1; r <= r2; r++) out.push((rows[r] || []).slice(c1, c2 + 1));
            return out;
          }
        };
      }
      const rStart = rowOrA1 - 1;
      const cStart = col - 1;
      const rCount = numRows || 1;
      const cCount = numCols || 1;
      const rangeObj = {
        getValues: () => {
          const out = [];
          for (let r = 0; r < rCount; r++) {
            const rowArr = [];
            for (let c = 0; c < cCount; c++) {
              rowArr.push((rows[rStart + r] && rows[rStart + r][cStart + c]) ?? '');
            }
            out.push(rowArr);
          }
          return out;
        },
        setValues: (vals) => {
          for (let r = 0; r < vals.length; r++) {
            if (!rows[rStart + r]) rows[rStart + r] = [];
            for (let c = 0; c < vals[r].length; c++) {
              rows[rStart + r][cStart + c] = vals[r][c];
            }
          }
          return rangeObj;
        },
        setValue: (val) => {
          if (!rows[rStart]) rows[rStart] = [];
          rows[rStart][cStart] = val;
          return rangeObj;
        },
        setDataValidation: (rule) => { validations[`R${rowOrA1}C${col}`] = rule; return rangeObj; },
        setFontWeight: () => rangeObj,
        setBackground: () => rangeObj,
        setFontColor: () => rangeObj,
        setNumberFormat: () => rangeObj
      };
      return rangeObj;
    }
  };
  return sheet;
}

function formatBangkokDate(dateInput, fmt) {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(dt).reduce((acc, p) => { acc[p.type] = p.value; return acc; }, {});
  const monthShort = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', month: 'short' }).format(dt);
  const weekdayShort = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', weekday: 'short' }).format(dt);
  if (fmt === 'yyyy-MM-dd') return `${parts.year}-${parts.month}-${parts.day}`;
  if (fmt === 'yyyyMMdd-HHmmss') return `${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}${parts.second}`;
  if (fmt === 'MMM-dd') return `${monthShort}-${parts.day}`;
  if (fmt === 'EEE') return weekdayShort;
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

function createBookingTestEnv(mockData, options = {}) {
  const activeEmail = options.activeEmail !== undefined ? options.activeEmail : 'dummy.student@student.mahidol.ac.th';
  const minAdvanceDays = options.minAdvanceDays !== undefined ? String(options.minAdvanceDays) : '0';
  const todayFixed = options.todayFixed || '2026-11-25';

  let uuidCounter = 0;
  let tabCounter = 0;
  const cacheStore = {};
  const docTabsByDocId = {};
  const scriptProps = {
    STUDENT_SHEET_ID: 'STUB_STUDENT_SHEET',
    BACKEND_SHEET_ID: 'STUB_BACKEND_SHEET',
    TEMPLATE_DOC_ID: 'STUB_TEMPLATE_DOC',
    TEST_DOC_ID: mockData.project.docId,
    PROPOSAL_GENERATOR_SHEET_ID: 'STUB_PROPOSAL_SHEET',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/STUB_DEV/dev',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '2026',
    SUPPORT_CONTACT_EMAIL: 'support@mahidol.ac.th'
  };

  const inventoryRows = [
    ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes'],
    ...mockData.offlineSeedInventory.map(item => [
      item.category, item.name, item.type, item.totalStock, item.unit, item.notes
    ])
  ];

  const studentSheets = {
    'Schedule': makeSheet('Schedule', [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-11-25', 'C', 'Wed', 'P4', '', 'OPEN', '', '', ''],
      ['2026-11-25', 'C', 'Wed', 'P5', '', 'OPEN', '', '', ''],
      ['2026-11-25', 'C', 'Wed', 'P6', '', 'OPEN', '', '', ''],
      ['2026-11-25', 'C', 'Wed', 'P8 (30min)', '', 'OPEN', '', '', ''],
      ['2026-11-26', 'D', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2026-11-26', 'D', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      ['2026-11-26', 'D', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-11-26', 'D', 'Regular', 'P8', '', 'OPEN', '', '', ''],
      ['2026-11-27', 'E', 'Regular', 'P4', '', 'OPEN', '', '', ''],
      ['2026-11-27', 'E', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      ['2026-11-27', 'E', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-11-27', 'E', 'Regular', 'P8', '', 'OPEN', '', '', '']
    ]),
    'Projects': makeSheet('Projects', [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['G11-02', 'Other Grade Project', 'Cara, Dan', '1102', 'Mr. TeacherA', 'Approved', 'Chemistry', 'other@student.mahidol.edu', 'https://docs.google.com/document/d/1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2/edit'],
      [mockData.project.fallbackProjectId, mockData.project.projectName, 'Dummy Member 1, Dummy Member 2', '1001', 'Ms. Science Teacher', 'Approved', 'General Science', 'dummy.student@student.mahidol.ac.th', mockData.project.docUrl]
    ]),
    'Supervisors': makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address'],
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th'],
      ['Mai', 'TA', 'ta1@mahidol.ac.th'],
      ['Ms. Science Teacher', 'Teacher', 'teacher1@mahidol.ac.th']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', inventoryRows)
  };

  const backendSheets = {
    'Config': makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.1.1a', 'STRING', 'Active version', '2026-11-25 18:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', minAdvanceDays, 'NUMBER', 'Min advance days', '2026-11-25 10:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'true', 'BOOLEAN', 'Lead time lock', '2026-11-25 10:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-11-25 10:00:00'],
      ['WHITELIST_EMAILS', '', 'COMMA_LIST', 'Whitelist', '2026-11-25 10:00:00'],
      ['MAX_PROJECTS_PER_ROOM', '3', 'NUMBER', 'Soft cap', '2026-11-25 10:00:00'],
      ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Digest', '2026-11-25 10:00:00'],
      ['SUPERADMIN_EMAIL', 'nattapat.poo@mahidol.ac.th', 'STRING', 'SuperAdmin', '2026-11-25 10:00:00']
    ]),
    'Queue': makeSheet('Queue', [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Google Doc URL', 'Feedback']
    ]),
    'Logs': makeSheet('Logs', [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Google Doc URL']
    ])
  };

  function makeWorkbook(sheetMap) {
    return {
      getSheetByName: (n) => sheetMap[n] || null,
      insertSheet: (n) => {
        sheetMap[n] = makeSheet(n, []);
        return sheetMap[n];
      }
    };
  }

  // Track realistic Date('2026-11-25T12:00:00+07:00') as "now" while keeping explicit parsed dates intact
  const RealDate = Date;
  function FakeDate(...args) {
    if (args.length === 0) return new RealDate(`${todayFixed}T12:00:00+07:00`);
    return new RealDate(...args);
  }
  FakeDate.now = () => new RealDate(`${todayFixed}T12:00:00+07:00`).getTime();
  FakeDate.UTC = RealDate.UTC;
  FakeDate.parse = RealDate.parse;
  FakeDate.prototype = RealDate.prototype;

  const sandbox = {
    console,
    Date: FakeDate,
    Math,
    JSON,
    Set,
    Array,
    Object,
    String,
    Number,
    RegExp,
    Error,
    Logger: { log: () => {} },
    Utilities: {
      sleep: () => {},
      formatDate: (d, tz, fmt) => formatBangkokDate(d, fmt),
      getUuid: () => `${(++uuidCounter).toString(16).padStart(6, '0')}00-abcd-4000-8000-000000000000`
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => 'nattapat.poo@mahidol.ac.th' })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cacheStore[k] || null,
        put: (k, v) => { cacheStore[k] = v; },
        remove: (k) => { delete cacheStore[k]; }
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (Object.prototype.hasOwnProperty.call(scriptProps, k) ? scriptProps[k] : null),
        setProperty: (k, v) => { scriptProps[k] = String(v); },
        setProperties: (obj) => Object.assign(scriptProps, obj),
        deleteProperty: (k) => { delete scriptProps[k]; }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {}
      })
    },
    SpreadsheetApp: {
      openById: (id) => {
        if (id === 'STUB_STUDENT_SHEET') return makeWorkbook(studentSheets);
        if (id === 'STUB_BACKEND_SHEET') return makeWorkbook(backendSheets);
        throw new Error('Unknown Spreadsheet ID: ' + id);
      },
      flush: () => {},
      newDataValidation: () => {
        const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) };
        return b;
      },
      getUi: () => ({ createMenu: () => ({ addItem: () => ({ addToUi: () => {} }) }), alert: () => {} })
    },
    Docs: {
      Documents: {
        batchUpdate: (resource, docId) => {
          const title = resource.requests[0].addDocumentTab.tabProperties.title;
          const newId = `t.book${++tabCounter}`;
          if (!docTabsByDocId[docId]) {
            docTabsByDocId[docId] = [{ id: mockData.project.docTabId, title: 'Dummy Test Overview', replacements: {} }];
          }
          docTabsByDocId[docId].push({ id: newId, title, replacements: {} });
          return { replies: [{ addDocumentTab: { tabProperties: { tabId: newId, title } } }] };
        }
      }
    },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'PARAGRAPH', TABLE: 'TABLE', LIST_ITEM: 'LIST_ITEM' },
      openById: (id) => {
        if (!docTabsByDocId[id]) {
          docTabsByDocId[id] = [{
            id: id === mockData.project.docId ? mockData.project.docTabId : 't.template2',
            title: id === mockData.project.docId ? 'Dummy Test Overview' : 'Booking Template',
            replacements: {}
          }];
        }
        const wrapTab = (tab) => ({
          getId: () => tab.id,
          getTitle: () => tab.title,
          asDocumentTab: () => ({
            getBody: () => ({
              getNumChildren: () => 0,
              getChild: () => ({ getText: () => '', copy: () => ({}) }),
              replaceText: (token, val) => { tab.replacements[token] = val; }
            })
          })
        });
        return {
          getTabs: () => docTabsByDocId[id].map(wrapTab),
          getTab: (tid) => {
            const found = docTabsByDocId[id].find(t => t.id === tid);
            return found ? wrapTab(found) : null;
          },
          saveAndClose: () => {}
        };
      }
    },
    Drive: {
      Permissions: { create: () => {} }
    },
    DriveApp: {
      getFileById: () => ({ addEditor: () => {}, getEditors: () => [], getOwner: () => null })
    },
    MailApp: { sendEmail: () => {} },
    HtmlService: { XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' } },
    ScriptApp: {
      WeekDay: { SATURDAY: 'SATURDAY' },
      getProjectTriggers: () => [],
      deleteTrigger: () => {},
      newTrigger: () => { const b = { forSpreadsheet: () => b, onEdit: () => b, timeBased: () => b, onWeekDay: () => b, everyDays: () => b, atHour: () => b, nearMinute: () => b, create: () => {} }; return b; }
    }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox, APP_SCRIPT_DIR);

  return { sandbox, studentSheets, backendSheets, docTabsByDocId };
}

function runBookingWorkflowTests() {
  const mockData = JSON.parse(fs.readFileSync(MOCK_PATH, 'utf8'));
  const results = [];

  function test(id, name, fn) {
    try {
      fn();
      results.push({ id, name, passed: true });
      console.log(`PASS: ${id} ${name}`);
    } catch (err) {
      results.push({ id, name, passed: false, error: err.message || String(err) });
      console.error(`FAIL: ${id} ${name} -> ${err.message}`);
    }
  }

  // TC-BOOK-01: JSON Mock Structure Validation
  test('TC-BOOK-01', 'Mock bookings JSON covers Dummy Test Thu Nov 26 P6 & P8 (equip + chem) and Fri Nov 27 P6 (no chem)', () => {
    assert(mockData.project.lookupName.startsWith('Dummy'), 'lookupName must match Dummy / Dummy: Test');
    assert.strictEqual(mockData.project.docId, '1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68');
    assert.strictEqual(mockData.bookings.length, 3);

    const expectedSlots = [
      { date: '2026-11-26', period: 'P6', requiresChemical: true },
      { date: '2026-11-26', period: 'P8', requiresChemical: true },
      { date: '2026-11-27', period: 'P6', requiresChemical: false }
    ];

    expectedSlots.forEach((exp, idx) => {
      const b = mockData.bookings[idx];
      assert.strictEqual(b.date, exp.date);
      assert.strictEqual(b.period, exp.period);
      assert.strictEqual(b.requiresChemical, exp.requiresChemical);

      const hasBorrowedEq = b.equipment.some(e => e.fromLab === 'Yes' && Number(e.qty) > 0);
      const hasOwnEq = b.equipment.some(e => e.fromLab === 'No. Bring your own' && Number(e.qty) > 0);
      assert(hasBorrowedEq, `${b.caseId} must include borrowed equipment (fromLab='Yes')`);
      assert(hasOwnEq, `${b.caseId} must include non-borrowed equipment (fromLab='No. Bring your own')`);

      if (exp.requiresChemical) {
        assert(b.chemicals.length >= 1, `${b.caseId} must include chemical(s)`);
        b.chemicals.forEach(c => {
          assert(['Solid', 'Liquid'].includes(c.state), `${b.caseId} chemical state must be Solid or Liquid`);
          if (c.state === 'Liquid') {
            assert.strictEqual(c.unit, 'mL');
            assert(String(c.concentration || '').trim().length > 0, `${b.caseId} liquid chemical needs concentration`);
          } else {
            assert.strictEqual(c.unit, 'g');
          }
        });
      } else {
        assert.strictEqual(b.chemicals.length, 0, `${b.caseId} (Fri) must NOT request any chemicals`);
      }
    });
  });

  // TC-BOOK-02: Student Account Booking Submission for all 3 slots
  let sharedEnv;
  test('TC-BOOK-02', 'Student submits Dummy Test Thu P6, Thu P8, and Fri P6 bookings leaving Queue PENDING', () => {
    sharedEnv = createBookingTestEnv(mockData, { activeEmail: 'dummy.student@student.mahidol.ac.th', minAdvanceDays: '0' });
    const initRes = sharedEnv.sandbox.apiGetInitialAppData();
    assert.strictEqual(initRes.ok, true);
    assert.strictEqual(initRes.data.isStaff, false);
    assert.strictEqual(initRes.data.projects.length, 1);
    assert.strictEqual(initRes.data.projects[0].name, 'Dummy Test');
    assert.strictEqual(initRes.data.projects[0].allowedLunch, 'P6');
    assert(initRes.data.bookableDates.includes('2026-11-26'), '2026-11-26 must be bookable when lead days=0');
    assert(initRes.data.bookableDates.includes('2026-11-27'), '2026-11-27 must be bookable when lead days=0');

    const submittedIds = [];
    for (const b of mockData.bookings) {
      const res = sharedEnv.sandbox.apiSubmitStudentBooking({
        projectId: initRes.data.projects[0].projectId,
        date: b.date,
        period: b.period,
        equipment: b.equipment,
        chemicals: b.chemicals,
        procedure: b.procedure,
        wasteDisposal: b.wasteDisposal,
        notes: b.notes
      });
      assert.strictEqual(res.ok, true, `${b.caseId} failed: ${res.message}`);
      assert(/^BK-\d{8}-[A-Z0-9]{6}$/.test(res.data.bookingId), `Expected canonical BK-yyyyMMdd-xxxxxx bookingId, got ${res.data.bookingId}`);
      assert.strictEqual(res.data.syncStatus, 'DOC:PENDING', 'New booking must return DOC:PENDING before Outbox drain');
      sharedEnv.sandbox.CacheService.getScriptCache().remove('THROTTLE_DRAIN_OUTBOX');
      sharedEnv.sandbox.drainOutbox_();
      const qRow = sharedEnv.backendSheets.Queue._rows.find(r => r[0] === res.data.bookingId);
      assert(qRow && String(qRow[14]).includes(mockData.project.docId), 'Deep link must target Dummy Test Doc after Outbox drain');
      assert(qRow && String(qRow[14]).includes('?tab=t.'), 'Deep link must include new tab ID after Outbox drain');
      submittedIds.push(res.data.bookingId);
    }

    assert.strictEqual(new Set(submittedIds).size, 3, 'All 3 bookings must have unique Booking IDs');

    const queueRows = sharedEnv.backendSheets.Queue._rows.slice(1);
    assert.strictEqual(queueRows.length, 3);
    queueRows.forEach((row, idx) => {
      assert.strictEqual(row[11], 'PENDING', 'Approval must remain PENDING for manual testing');
      assert.strictEqual(row[9], '', 'Lab room must remain unassigned until manual approval');
      assert.strictEqual(row[10], '', 'Supervisor must remain unassigned until manual approval');
      assert.strictEqual(row[2], mockData.bookings[idx].date);
      assert.strictEqual(row[3], mockData.bookings[idx].period);
      if (idx === 2) {
        assert.strictEqual(row[13], '[]', 'Friday booking Chemicals JSON must be []');
      } else {
        assert(JSON.parse(row[13]).length >= 1, 'Thursday bookings must persist Chemicals JSON');
      }
    });

    // Verify Schedule rows updated to PARTIAL / PENDING only for booked slots
    const schedRows = sharedEnv.studentSheets.Schedule._rows.slice(1);
    const findSchedStatus = (d, p) => schedRows.find(r => r[0] === d && r[3] === p)[5];
    assert.strictEqual(findSchedStatus('2026-11-26', 'P6'), 'PARTIAL / PENDING');
    assert.strictEqual(findSchedStatus('2026-11-26', 'P8'), 'PARTIAL / PENDING');
    assert.strictEqual(findSchedStatus('2026-11-27', 'P6'), 'PARTIAL / PENDING');
    assert.strictEqual(findSchedStatus('2026-11-26', 'P4'), 'OPEN');
    assert.strictEqual(findSchedStatus('2026-11-27', 'P8'), 'OPEN');

    // Stats sheet recorded VIEW_APP + 3 SUBMIT_BOOKING events
    const statsRows = sharedEnv.backendSheets.Stats._rows.slice(1);
    const submitEvents = statsRows.filter(r => r[3] === 'SUBMIT_BOOKING');
    assert.strictEqual(submitEvents.length, 3);
  });

  // TC-BOOK-03: Google Doc Tabs & Formatting (DDD P$, MMM-dd, From-Lab First, Fri Chemicals = None requested)
  test('TC-BOOK-03', 'Doc tabs named DDD P$, MMM-dd, From Lab sorted above Bring Own, Fri Chemicals = None requested', () => {
    const tabs = sharedEnv.docTabsByDocId[mockData.project.docId].slice(1);
    assert.strictEqual(tabs.length, 3);
    assert.strictEqual(tabs[0].title, 'Thu P6, Nov-26');
    assert.strictEqual(tabs[1].title, 'Thu P8, Nov-26');
    assert.strictEqual(tabs[2].title, 'Fri P6, Nov-27');

    tabs.forEach((tab, idx) => {
      const eq = tab.replacements['\\{\\{Equipment_Table\\}\\}'];
      const ch = tab.replacements['\\{\\{Chemicals_Table\\}\\}'];
      assert(eq.includes('[From Lab]'), 'Equipment table must contain borrowed items');
      assert(eq.includes('[Bring Own]'), 'Equipment table must contain non-borrowed items');
      assert(eq.indexOf('[From Lab]') < eq.indexOf('[Bring Own]'), 'From Lab must sort above Bring Own');
      assert.strictEqual(tab.replacements['\\{\\{Status\\}\\}'], 'PENDING');
      assert.strictEqual(tab.replacements['\\{\\{Date\\}\\}'], mockData.bookings[idx].date);
      assert.strictEqual(tab.replacements['\\{\\{Period\\}\\}'], mockData.bookings[idx].period);
      assert.strictEqual(tab.replacements['\\{\\{Tab Booking Title\\}\\}'], tab.title);

      if (idx < 2) {
        assert(ch !== 'None requested', 'Thursday tabs must list requested chemicals');
      } else {
        assert.strictEqual(ch, 'None requested', 'Friday tab must render None requested for Chemicals');
      }
    });
  });

  // TC-BOOK-04: Per-Slot Stock Isolation + 2-Day Lead Time Guard Check
  test('TC-BOOK-04', 'Per-slot stock deducts only borrowed items per date/period; 2-day lead lock blocks student on Nov 26/27', () => {
    const thuP6Stock = sharedEnv.sandbox.getAvailableStockForSlot_('2026-11-26', 'P6');
    const thuP8Stock = sharedEnv.sandbox.getAvailableStockForSlot_('2026-11-26', 'P8');
    const friP6Stock = sharedEnv.sandbox.getAvailableStockForSlot_('2026-11-27', 'P6');

    assert.strictEqual(thuP6Stock['Hotplate stirrer'], 7, 'Thu P6 borrowed 1 of 8 Hotplate stirrers');
    assert.strictEqual(thuP6Stock['Beaker 100mL'], 18, 'Thu P6 borrowed 2 of 20 Beakers');
    assert.strictEqual(thuP6Stock['Hydrochloric Acid (HCl)'], 475, 'Thu P6 borrowed 25 of 500 mL HCl');
    assert.strictEqual(thuP6Stock['Sodium Chloride (NaCl)'], 500, 'Thu P8 NaCl must not deduct from Thu P6');

    assert.strictEqual(thuP8Stock['Hotplate stirrer'], 7, 'Thu P8 borrowed 1 of 8 Hotplate stirrers independently');
    assert.strictEqual(thuP8Stock['Beaker 100mL'], 18, 'Thu P8 borrowed 2 of 20 Beakers independently');
    assert.strictEqual(thuP8Stock['Sodium Chloride (NaCl)'], 490, 'Thu P8 borrowed 10 of 500 g NaCl');

    assert.strictEqual(friP6Stock['Hotplate stirrer'], 7, 'Fri P6 borrowed 1 of 8 Hotplate stirrers independently');
    assert.strictEqual(friP6Stock['Beaker 100mL'], 18, 'Fri P6 borrowed 2 of 20 Beakers independently');
    assert.strictEqual(friP6Stock['Hydrochloric Acid (HCl)'], 500, 'Fri P6 requested no chemicals');
    assert.strictEqual(friP6Stock['Sodium Chloride (NaCl)'], 500, 'Fri P6 requested no chemicals');

    // Lead-time = 2 blocks pure student for tomorrow (2026-11-26) and Friday (2026-11-27)
    const lockedEnv = createBookingTestEnv(mockData, { activeEmail: 'dummy.student@student.mahidol.ac.th', minAdvanceDays: '2' });
    const lockedRes = lockedEnv.sandbox.apiSubmitStudentBooking({
      projectId: mockData.project.fallbackProjectId,
      date: '2026-11-26',
      period: 'P6',
      equipment: mockData.bookings[0].equipment,
      chemicals: mockData.bookings[0].chemicals,
      procedure: mockData.bookings[0].procedure,
      wasteDisposal: mockData.bookings[0].wasteDisposal
    });
    assert.strictEqual(lockedRes.ok, false);
    assert(lockedRes.message.includes('ต้องจองล่วงหน้า'), '2-day lead lock should reject pure student for tomorrow');
  });

  // TC-BOOK-05: Owner Account Simulated as Student (Client VM + Server Submission)
  test('TC-BOOK-05', 'Owner account toggled to Viewing as Student restricts periods to P6/P8 and submits all 3 mock payloads', () => {
    const ownerEnv = createBookingTestEnv(mockData, { activeEmail: 'nattapat.poo@mahidol.ac.th', minAdvanceDays: '0' });
    const initRes = ownerEnv.sandbox.apiGetInitialAppData();
    assert.strictEqual(initRes.ok, true);
    assert.strictEqual(initRes.data.isStaff, true);

    const dummyProjIdx = initRes.data.projects.findIndex(p => p.name === 'Dummy Test');
    assert(dummyProjIdx >= 0, 'Dummy Test must be visible in Owner project list');

    // Client VM simulation
    const { jsCode: clientJsCode } = readCombinedClientScripts(APP_SCRIPT_DIR);
    assert(clientJsCode.length > 0);

    const docEls = {};
    const makeClassList = (el) => ({
      _set: new Set(),
      add: function (...cls) { cls.forEach(c => this._set.add(c)); },
      remove: function (...cls) { cls.forEach(c => this._set.delete(c)); },
      toggle: function (c, force) {
        if (force === undefined) { if (this._set.has(c)) this._set.delete(c); else this._set.add(c); }
        else if (force) this._set.add(c); else this._set.delete(c);
      },
      contains: function (c) { return this._set.has(c); }
    });
    const makeEl = (id) => {
      if (!docEls[id]) {
        const el = {
          id,
          value: '',
          _innerHTML: '',
          get innerHTML() { return this._innerHTML; },
          set innerHTML(v) {
            this._innerHTML = String(v);
            if (v === '') {
              this.options = [];
              this.children = [];
            }
          },
          innerText: '',
          title: '',
          disabled: false,
          options: [],
          children: [],
          style: {},
          selectedIndex: 0,
          setAttribute: () => {},
          removeAttribute: () => {},
          appendChild: function (child) { this.children.push(child); return child; },
          add: function (opt) { this.options.push(opt); this.children.push(opt); if (this.options.length === 1) this.value = opt.value; },
        querySelectorAll: () => [],
        querySelector: () => makeEl(`${id}_q`),
        addEventListener: () => {}
      };
      el.classList = makeClassList(el);
      docEls[id] = el;
    }
    return docEls[id];
  };

  const clientSandbox = {
    window: { scrollTo: () => {}, open: () => {} },
    document: {
      getElementById: makeEl,
      querySelectorAll: () => [],
      createElement: (tag) => makeEl(`dyn_${tag}_${Math.random()}`),
      addEventListener: () => {},
      removeEventListener: () => {}
    },
    Option: function (text, value) { return { text, value: value !== undefined ? value : text }; },
    google: {
      script: {
        run: {
          withSuccessHandler: () => ({ withFailureHandler: () => ({ apiGetAvailableStockForSlot: () => {} }) })
        }
      }
    },
    console, Date, Math, Array, Object, String, Number, Set, Promise
  };

  vm.createContext(clientSandbox);
  vm.runInContext(clientJsCode, clientSandbox);
    clientSandbox.initForm(initRes.data);

    // Switch Owner account into Student View
    clientSandbox.toggleViewMode();
    assert.strictEqual(vm.runInContext('SIMULATE_STUDENT', clientSandbox), true);
    assert(docEls['userBadge'].innerText.includes('Viewing as Student'));
    assert(docEls['navApproveBtn'].classList.contains('hidden'), 'Admin approval tab must hide in Student View');
    assert(docEls['navBlockBtn'].classList.contains('hidden'), 'Admin blocker tab must hide in Student View');
    assert(docEls['navStatsBtn'].classList.contains('hidden'), 'Admin stats tab must hide in Student View');

    // Select Dummy Test & Thu Nov 26 -> verify Student periodSelect only exposes P6 & P8
    docEls['projectSelect'].value = String(dummyProjIdx);
    docEls['dateSelect'].value = '2026-11-26';
    clientSandbox.onProjectChange();

    const thuPeriods = docEls['periodSelect'].options.map(o => o.value);
    assert.deepStrictEqual(thuPeriods, ['P6', 'P8'], `Student view for G10 Dummy Test must show P6 & P8 only, got: ${thuPeriods.join(',')}`);

    // Submit all 3 mock bookings as Owner account
    for (const b of mockData.bookings) {
      const res = ownerEnv.sandbox.apiSubmitStudentBooking({
        projectId: initRes.data.projects[dummyProjIdx].projectId,
        date: b.date,
        period: b.period,
        equipment: b.equipment,
        chemicals: b.chemicals,
        procedure: b.procedure,
        wasteDisposal: b.wasteDisposal,
        notes: b.notes
      });
      assert.strictEqual(res.ok, true, `${b.caseId} failed for Owner account: ${res.message}`);
    }
    assert.strictEqual(ownerEnv.backendSheets.Queue._rows.length - 1, 3);
  });

  const failed = results.filter(r => !r.passed);
  console.log(`Bookings Workflow Summary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) process.exit(1);
}

runBookingWorkflowTests();
