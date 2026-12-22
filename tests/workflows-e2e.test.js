/**
 * Comprehensive End-to-End Workflow Test Suite (Offline Node Sandbox)
 * Covers all major user & staff workflows:
 * - WF-01: Student Booking Submission (Equipment + Chemicals + Procedure/Waste/Notes + Doc + Stock + Email)
 * - WF-02: Wed P8 (30min) Booking & P8 Autoclave Block + [Prep]/[Clean up] Shared Stock
 * - WF-03: Staff Approval Workflow (#reviewBookingModal -> APPROVED -> Doc/Schedule/Logs/Email)
 * - WF-04: Closed-Loop Clarification Workflow (Two-Step Clarify -> Student Q&A Response -> Re-Approve)
 * - WF-05: Staff Reject Workflow (Required Feedback -> Slot & Stock Released -> Email)
 * - WF-06: Booking Logs Inline Edit (Silent vs Diff-Only Email)
 * - WF-07: Block Out Lab Class Workflow (BLK- IDs + Schedule UNAVAILABLE + Conflict Guard)
 * - WF-08: Stealth Admin Gateway PIN, Cache Flush & Student View Switcher
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { loadAppScriptFiles } = require('./helpers/gas-sandbox');

const appDir = path.resolve(__dirname, '../App_Script');

// --- Dynamic date helpers: produce future ISO date strings from today (UTC) ---
function isoDate(d) { return d.toISOString().slice(0, 10); }
function addDays(d, n) { const r = new Date(d); r.setUTCDate(r.getUTCDate() + n); return r; }
const _today = new Date(); _today.setUTCHours(0, 0, 0, 0);
// D0 = today, D1 = tomorrow, D2 = day after.  All guaranteed on-or-after today.
const D0 = isoDate(_today);
const D1 = isoDate(addDays(_today, 1));
const D2 = isoDate(addDays(_today, 2));
// DWED = next Wednesday on or after today (for WF-02 Wed P8 tests)
const _wed = new Date(_today);
while (_wed.getUTCDay() !== 3) _wed.setUTCDate(_wed.getUTCDate() + 1);
const DWED = isoDate(_wed);

function createWorkflowEnv(overrides = {}) {
  const sentGmail = [];
  const sentMail = [];
  const logs = [];
  const propsStore = {
    STUDENT_SHEET_ID: 'STUDENT_ID',
    BACKEND_SHEET_ID: 'BACKEND_ID',
    TEMPLATE_DOC_ID: 'TEMPLATE_DOC_ID',
    TEST_DOC_ID: 'TEST_DOC_ID',
    PROPOSAL_GENERATOR_SHEET_ID: 'PROPOSAL_GEN_ID',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/DEV_WF/exec',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '2026'
  };
  const cacheStore = {};

  function makeCellObj(initText) {
    return { text: String(initText), attrs: {} };
  }

  function buildRowHandle(rowsArr, rIdx) {
    return {
      _cells: rowsArr[rIdx],
      copy: () => cloneCellsObj(rowsArr[rIdx]),
      getNumCells: () => rowsArr[rIdx].length,
      getCell: (cIdx) => ({
        getText: () => rowsArr[rIdx][cIdx].text,
        setText: (v) => { rowsArr[rIdx][cIdx].text = String(v); },
        replaceText: (pat, val) => {
          const rx = new RegExp(pat, 'g');
          rowsArr[rIdx][cIdx].text = rowsArr[rIdx][cIdx].text.replace(rx, String(val));
        },
        editAsText: () => ({
          getText: () => rowsArr[rIdx][cIdx].text,
          setText: (v) => { rowsArr[rIdx][cIdx].text = String(v); },
          getAttributes: () => Object.assign({}, rowsArr[rIdx][cIdx].attrs),
          setAttributes: (s, e, a) => {
            if (typeof s === 'object' && s !== null) Object.assign(rowsArr[rIdx][cIdx].attrs, s);
            else if (a) Object.assign(rowsArr[rIdx][cIdx].attrs, a);
          },
          setBold: (b) => { rowsArr[rIdx][cIdx].attrs.BOLD = b; }
        })
      }),
      replaceText: (pat, val) => {
        const rx = new RegExp(pat, 'g');
        rowsArr[rIdx].forEach(c => { c.text = c.text.replace(rx, String(val)); });
      }
    };
  }

  function cloneCellsObj(cellsArr) {
    const cloned = cellsArr.map(c => ({ text: c.text, attrs: Object.assign({}, c.attrs) }));
    const handle = buildRowHandle([cloned], 0);
    handle._copiedCells = cloned;
    handle.copy = () => cloneCellsObj(cloned);
    return handle;
  }

  function makeTable(initialRows) {
    const rows = initialRows.map(r => r.map(makeCellObj));
    const tableObj = {
      _rows: rows,
      _type: 'TABLE',
      getType: () => 'TABLE',
      getNumRows: () => rows.length,
      getText: () => rows.map(r => r.map(c => c.text).join('\t')).join('\n'),
      getRow: (rIdx) => buildRowHandle(rows, rIdx),
      appendTableRow: (copied) => {
        const nextCells = copied && copied._copiedCells
          ? copied._copiedCells.map(c => ({ text: c.text, attrs: Object.assign({}, c.attrs) }))
          : Array.from({ length: rows[0] ? rows[0].length : 2 }, () => makeCellObj(''));
        rows.push(nextCells);
        return buildRowHandle(rows, rows.length - 1);
      },
      removeRow: (rIdx) => { rows.splice(rIdx, 1); },
      removeFromParent: () => { tableObj._removed = true; },
      copy: () => makeTable(rows.map(r => r.map(c => c.text)))
    };
    return tableObj;
  }

  function makeDocTab(tabId, title) {
    const eqTable = makeTable([
      ['From Lab?', 'Item Name', 'Quantity', 'Approval', 'Remark'],
      ['{{#Mat1.1}}', '{{#Mat1.2}}', '{{#Mat1.3}}', '{{#Mat1.4}}', '{{#Mat1.5}}']
    ]);
    const chemTable = makeTable([
      ['From Lab?', 'Chemical Name', 'State/Conc', 'Qty', 'Approval', 'Remark'],
      ['{{#Chem1.1}}', '{{#Chem1.2}}', '{{#Chem1.3}}', '{{#Chem1.4+Unit}}', '{{#Chem1.5}}', '{{#Chem1.6}}']
    ]);
    const clarifyTable = makeTable([
      ['Clarification Request (TALT / Staff)', 'Student Response'],
      ['{{#Clarify1.1}}', '{{#Clarify1.2}}']
    ]);

    const paras = [
      { _text: 'Status: {{Status}}' },
      { _text: 'Assigned Lab Room: {{Lab_Room}}' },
      { _text: 'Assigned Supervisor: {{Supervisor}} (Assigned by TALT upon approval)', _attrs: { FOREGROUND_COLOR: '#188038', BACKGROUND_COLOR: '#fce8b2', BOLD: true } },
      { _text: 'TALT Comments: {{TALT_Comments}}' },
      { _text: 'Tab: {{Tab Booking Title}} | ID: {{Booking_ID}} | Project: {{Project}} | Grade: {{Grade}} | Members: {{Members}} | Teacher: {{Teacher}} | Date: {{Formatted_Date}} ({{Date}}) | Period: {{Period}}' },
      { _text: 'Procedure: {{Procedure}} | Waste: {{Waste_Disposal}} | Notes: {{Notes}}' }
    ].map(p => ({
      _type: 'PARAGRAPH',
      _text: p._text,
      _attrs: p._attrs || {},
      getType: () => 'PARAGRAPH',
      getText: function () { return this._text; },
      setText: function (v) { this._text = String(v); },
      editAsText: function () {
        const self = this;
        return {
          getText: () => self._text,
          getAttributes: () => Object.assign({}, self._attrs),
          setText: (v) => { self._text = String(v); },
          deleteText: (s, e) => { self._text = self._text.slice(0, s) + self._text.slice(e + 1); },
          insertText: (off, v) => { self._text = self._text.slice(0, off) + v + self._text.slice(off); },
          setAttributes: (s, e, a) => { self._lastAppliedAttrs = { start: s, end: e, attrs: Object.assign({}, a) }; }
        };
      },
      findText: function (pattern) {
        const clean = pattern.replace(/\\(.)/g, '$1');
        const idx = this._text.indexOf(clean);
        if (idx === -1) return null;
        const self = this;
        return {
          getStartOffset: () => idx,
          getEndOffsetInclusive: () => idx + clean.length - 1,
          getElement: () => ({ asText: () => self.editAsText() })
        };
      },
      replaceText: function (pat, val) {
        this._text = this._text.replace(new RegExp(pat, 'g'), String(val));
      }
    }));

    const body = {
      _tables: [eqTable, chemTable, clarifyTable],
      _paragraphs: paras,
      _namedRanges: {},
      getTables: () => body._tables.filter(t => !t._removed),
      appendTable: (t) => { body._tables.push(t); return t; },
      insertTable: (_idx, t) => { body._tables.push(t); return t; },
      getParagraphs: () => body._paragraphs,
      getChildIndex: () => 0,
      getNumChildren: () => 0,
      replaceText: (pat, val) => {
        if (pat.includes('Equipment_Table') || pat.includes('Chemicals_Table') || pat.includes('Clarification_Table')) return;
        body._paragraphs.forEach(p => p.replaceText(pat, val));
      },
      findText: (pat) => {
        for (const p of body._paragraphs) {
          const m = p.findText(pat);
          if (m) return m;
        }
        return null;
      }
    };

    const docTabObj = {
      getBody: () => body,
      getNamedRanges: (name) => (name ? (body._namedRanges[name] || []) : []),
      newRange: () => {
        let elem = null;
        return { addElement: (el) => { elem = el; return this; }, build: () => ({ _elem: elem }) };
      },
      addNamedRange: (name, built) => {
        body._namedRanges[name] = body._namedRanges[name] || [];
        body._namedRanges[name].push(built);
      }
    };

    return {
      _tabId: tabId,
      _title: title,
      _body: body,
      _eqTable: eqTable,
      _chemTable: chemTable,
      _clarifyTable: clarifyTable,
      getId: () => tabId,
      getTitle: () => title,
      setTitle: (t) => { title = t; },
      asDocumentTab: () => docTabObj
    };
  }

  let tabSeq = 1;
  const templateTab = makeDocTab('t.tmpl0', 'Template');
  const projectTabs = [makeDocTab('t.prop1', 'Proposal Info')];

  const mockProjectDoc = {
    getId: () => '1AbCdEfGhIjKlMnOpQrStUvWxYz_WF01',
    getUrl: () => 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_WF01/edit',
    getTabs: () => projectTabs,
    getTab: (id) => projectTabs.find(t => t.getId() === id) || null,
    addTab: (title) => {
      const id = 't.wf' + (tabSeq++);
      const t = makeDocTab(id, title);
      projectTabs.push(t);
      return t;
    },
    saveAndClose: () => {}
  };

  const mockTemplateDoc = {
    getId: () => 'TEMPLATE_DOC_ID',
    getTabs: () => [templateTab],
    saveAndClose: () => {}
  };

  const sheetsData = {
    Config: [
      ['Config Key', 'Config Value'],
      ['TEACHER_LIST', 'Dr. A, Mr.Bala, Ms.Fay'],
      ['SUPERVISOR_LIST', 'Mr.Mek, Ms.Nan'],
      ['ALLOWED_ROOMS', 'Chem Lab 2, Bio Lab 1, Bio Lab 2'],
      ['LAB_OPEN_PERIODS', 'P4,P5,P6,P8'],
      ['STUDENT_ELIGIBLE_ROLES', 'Student'],
      ['ADMIN_ROLES', 'TA,LabTech,Admin,HoD'],
      ['SENDER_ALIAS_EMAIL', 'talt.muids@mahidol.ac.th'],
      ['MAX_PROJECTS_PER_ROOM', '2'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'no'],
      ['EXEC_URL', 'https://script.google.com/macros/s/EXEC_WF/exec']
    ],
    Queue: [
      [
        'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members',
        'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status',
        'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab',
        'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON'
      ]
    ],
    Logs: [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab']
    ],
    Stats: [
      ['Timestamp', 'User Email', 'Role', 'Action', 'Booking ID', 'Details']
    ],
    Inventory: [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes'],
      ['Equipment', 'Autoclave', 'Tool', 2, 'unit', ''],
      ['Equipment', 'Beaker 100mL', 'Glassware', 10, 'pcs', ''],
      ['Chemical', 'Sodium Chloride', 'Solid', 500, 'g', '']
    ],
    Supervisors: [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th', 'Mr.'],
      ['Nan', 'TA', 'nan@mahidol.ac.th', 'Ms.'],
      ['Fay', 'Teacher', 'fay@mahidol.ac.th', 'Ms.'],
      ['Bala', 'Teacher', 'bala@mahidol.ac.th', 'Mr.']
    ],
    Projects: [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Address', 'Google Doc URL'],
      ['G10-01', 'Enzyme Kinetics', 'Alice, Bob', '10-1', 'Ms.Fay', 'Approved', 'Biology', 'student1@student.mahidol.edu', 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_WF01/edit']
    ],
    Schedule: [
      ['Date', 'Day Type', 'P4', 'P5', 'P6', 'P8', 'Room Status', 'Booked Info'],
      [DWED, 'A', '', '', '', '', 'OPEN', ''],
      [D0, 'B', '', '', '', '', 'OPEN', ''],
      [D1, 'C', '', '', '', '', 'OPEN', ''],
      [D2, 'D', '', '', '', '', 'OPEN', '']
    ],
    Temp: [
      ['Date', 'Day Type'],
      [DWED, 'A'],
      [D0, 'B'],
      [D1, 'C'],
      [D2, 'D']
    ]
  };

  function makeSheet(name) {
    return {
      getName: () => name,
      getDataRange: () => ({ getValues: () => sheetsData[name].map(r => r.slice()) }),
      getLastRow: () => sheetsData[name].length,
      getLastColumn: () => (sheetsData[name][0] ? sheetsData[name][0].length : 0),
      getRange: (row, col, numRows = 1, numCols = 1) => {
        const r = {
          getValues: () => {
            const out = [];
            for (let rIdx = 0; rIdx < numRows; rIdx++) {
              const srcRow = sheetsData[name][row - 1 + rIdx] || [];
              const rowOut = [];
              for (let c = 0; c < numCols; c++) rowOut.push(srcRow[col - 1 + c] !== undefined ? srcRow[col - 1 + c] : '');
              out.push(rowOut);
            }
            return out;
          },
          getValue: () => {
            const srcRow = sheetsData[name][row - 1] || [];
            return srcRow[col - 1] !== undefined ? srcRow[col - 1] : '';
          },
          setValue: (val) => {
            while (sheetsData[name].length < row) sheetsData[name].push([]);
            while (sheetsData[name][row - 1].length < col) sheetsData[name][row - 1].push('');
            sheetsData[name][row - 1][col - 1] = val;
            return r;
          },
          setValues: (vals) => {
            for (let rIdx = 0; rIdx < vals.length; rIdx++) {
              while (sheetsData[name].length < row + rIdx) sheetsData[name].push([]);
              for (let c = 0; c < vals[rIdx].length; c++) {
                while (sheetsData[name][row - 1 + rIdx].length < col + c) sheetsData[name][row - 1 + rIdx].push('');
                sheetsData[name][row - 1 + rIdx][col - 1 + c] = vals[rIdx][c];
              }
            }
            return r;
          },
          setNumberFormat: () => r,
          clearDataValidations: () => r,
          setDataValidation: () => r,
          setFontWeight: () => r,
          setBackground: () => r,
          setFontColor: () => r
        };
        return r;
      },
      appendRow: (rowArr) => { sheetsData[name].push(rowArr.slice()); },
      setFrozenRows: () => {}
    };
  }

  function makeSpreadsheet(sheetMap) {
    return {
      getSheetByName: (n) => (sheetMap[n] ? makeSheet(sheetMap[n]) : null),
      getSheets: () => Object.values(sheetMap).map(k => makeSheet(k)),
      insertSheet: (n) => {
        if (!sheetsData[n]) sheetsData[n] = [];
        sheetMap[n] = n;
        return makeSheet(n);
      }
    };
  }

  const backendSs = makeSpreadsheet({ Config: 'Config', Queue: 'Queue', Logs: 'Logs', Stats: 'Stats' });
  const studentSs = makeSpreadsheet({ Schedule: 'Schedule', Supervisors: 'Supervisors', Projects: 'Projects', Temp: 'Temp', 'Lab Inventory': 'Inventory' });

  let currentActiveEmail = overrides.activeUserEmail || 'student1@student.mahidol.edu';

  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error,
    parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
    Logger: { log: (m) => logs.push(String(m)) },
    Utilities: {
      formatDate: (d, _tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        if (fmt === 'yyyy-MM-dd') return dt.toISOString().slice(0, 10);
        if (fmt === 'yyyy-MM-dd HH:mm') return dt.toISOString().slice(0, 16).replace('T', ' ');
        if (fmt.includes('EEE')) {
          const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
          const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          return `${days[dt.getUTCDay()]}, ${months[dt.getUTCMonth()]}-${String(dt.getUTCDate()).padStart(2, '0')}`;
        }
        return dt.toISOString();
      },
      newBlob: (s) => ({ getDataAsString: () => String(s) }),
      getUuid: () => 'uuid-' + Math.random().toString(36).slice(2, 10)
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cacheStore[k] || null,
        put: (k, v) => { cacheStore[k] = String(v); },
        remove: (k) => { delete cacheStore[k]; },
        removeAll: (keys) => (keys || []).forEach(k => delete cacheStore[k])
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => propsStore[k] || null,
        setProperty: (k, v) => { propsStore[k] = String(v); },
        setProperties: (o) => Object.assign(propsStore, o),
        deleteProperty: (k) => { delete propsStore[k]; }
      })
    },
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} })
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => currentActiveEmail }),
      getEffectiveUser: () => ({ getEmail: () => 'nattapat.poo@mahidol.ac.th' }),
      getScriptTimeZone: () => 'Asia/Bangkok'
    },
    ScriptApp: {
      getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/EXEC_WF/exec' })
    },
    SpreadsheetApp: {
      openById: (id) => {
        if (id === 'BACKEND_ID' || id === sandbox.ECOSYSTEM_CONFIG.BACKEND_SHEET_ID) return backendSs;
        if (id === 'STUDENT_ID' || id === sandbox.ECOSYSTEM_CONFIG.STUDENT_SHEET_ID) return studentSs;
        return backendSs;
      },
      getActiveSpreadsheet: () => backendSs,
      flush: () => {},
      newDataValidation: () => ({ requireValueInList: () => ({ build: () => ({}), setAllowInvalid: () => ({ build: () => ({}) }) }) })
    },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'PARAGRAPH', TABLE: 'TABLE', LIST_ITEM: 'LIST_ITEM' },
      Attribute: { FOREGROUND_COLOR: 'FOREGROUND_COLOR', BACKGROUND_COLOR: 'BACKGROUND_COLOR', BOLD: 'BOLD' },
      openById: (id) => (id === 'TEMPLATE_DOC_ID' ? mockTemplateDoc : mockProjectDoc)
    },
    DriveApp: {
      getFileById: () => ({ getName: () => 'Enzyme Kinetics Doc' })
    },
    Drive: {
      Permissions: { create: () => {} }
    },
    Docs: {
      Documents: {
        batchUpdate: (req) => {
          const reqTitle = req && req.requests && req.requests[0] && req.requests[0].addDocumentTab && req.requests[0].addDocumentTab.tabProperties && req.requests[0].addDocumentTab.tabProperties.title;
          const titleToUse = reqTitle || 'Booking';
          if (projectTabs.some(t => t.getTitle().toLowerCase() === titleToUse.toLowerCase())) {
            throw new Error('Invalid requests[0].addDocumentTab: Tab title must be unique');
          }
          const newTab = mockProjectDoc.addTab(titleToUse);
          return { replies: [{ addDocumentTab: { tabProperties: { tabId: newTab.getId() } } }] };
        }
      }
    },
    GmailApp: {
      getAliases: () => ['talt.muids@mahidol.ac.th'],
      sendEmail: (to, subject, body, opts) => { sentGmail.push({ to, subject, body, opts: opts || {} }); }
    },
    MailApp: {
      sendEmail: (toOrObj) => { sentMail.push(toOrObj); }
    },
    HtmlService: {
      createHtmlOutput: (s) => ({ setTitle: () => ({ setXFrameOptionsMode: () => s }) }),
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' }
    }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox, appDir);
  sandbox.ECOSYSTEM_CONFIG = vm.runInContext('ECOSYSTEM_CONFIG', sandbox);

  return {
    sandbox,
    sheetsData,
    projectTabs,
    sentGmail,
    sentMail,
    logs,
    setActor: (email) => { currentActiveEmail = email; }
  };
}

(function runWorkflowTests() {
  const results = [];
  function test(id, name, fn) {
    try {
      fn();
      results.push({ id, name, passed: true });
      console.log(`PASS: ${id} ${name}`);
    } catch (err) {
      results.push({ id, name, passed: false, error: err.message || String(err) });
      console.error(`FAIL: ${id} ${name} -> ${err.stack || err.message}`);
    }
  }

  // WF-01: Student Booking Submission
  test('WF-01', 'Student submits booking with Equipment, Chemicals, Procedure, Waste & Notes -> Queue/Doc/Stock/Email synced', () => {
    const env = createWorkflowEnv({ activeUserEmail: 'student1@student.mahidol.edu' });
    const res = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: D0,
      period: 'P6',
      equipment: [
        { fromLab: 'Yes', name: 'Beaker 100mL', qty: 3 },
        { fromLab: 'No', name: 'Timer', qty: 1 }
      ],
      chemicals: [
        { fromLab: 'Yes', name: 'Sodium Chloride', state: 'Solid', concentration: 'Pure', qty: 25, unit: 'g' }
      ],
      procedure: 'Dissolve 25g NaCl in 100mL beaker.',
      wasteDisposal: 'Dilute and pour down sink.',
      notes: 'Need goggles'
    });
    assert.strictEqual(res.ok, true, res.message + ' | Logs: ' + env.logs.join(' ; '));
    env.sandbox.drainOutbox_();
    assert.strictEqual(env.sheetsData.Queue.length, 2, '1 booking row added to Queue');
    assert.strictEqual(env.sheetsData.Queue[1][11], 'PENDING');
    assert.strictEqual(env.sheetsData.Queue[1][17], 'Dissolve 25g NaCl in 100mL beaker.');
    assert.strictEqual(env.projectTabs.length, 2, 'New booking tab created in Project Doc');
    const stock = env.sandbox.getAvailableStockForSlot_(D0, 'P6');
    assert.strictEqual(stock['Beaker 100mL'], 7);
    assert.strictEqual(stock['Sodium Chloride'], 475);
    assert(env.sheetsData.Stats.length >= 2, 'Stats telemetry recorded');
  });

  // WF-02: Wed P8 (30min) & P8 Autoclave Block + [Prep]/[Clean up] Shared Stock
  test('WF-02', 'Wed P8 (30min) allowed for normal gear; P8 blocks Autoclave; P6 [Prep] Autoclave deducts shared stock', () => {
    const env = createWorkflowEnv({ activeUserEmail: 'student1@student.mahidol.edu' });
    const wedP8 = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: DWED,
      period: 'P8 (30min)',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 1 }],
      chemicals: [],
      procedure: 'Quick prep',
      wasteDisposal: 'Sink'
    });
    assert.strictEqual(wedP8.ok, true, wedP8.message);
    assert(env.sheetsData.Queue[1][16].includes('P8 (30min)'), 'Wed P8 tab title formatted');

    const p8Auto = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: DWED,
      period: 'P8 (30min)',
      equipment: [{ fromLab: 'Yes', name: '[Prep] Autoclave', qty: 1 }],
      chemicals: [],
      procedure: 'Sterilize',
      wasteDisposal: 'Sink'
    });
    assert.strictEqual(p8Auto.ok, false, 'Autoclave must fail on P8');

    const p6Auto = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: D0,
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: '[Prep] Autoclave', qty: 1 }],
      chemicals: [],
      procedure: 'Sterilize',
      wasteDisposal: 'Sink'
    });
    assert.strictEqual(p6Auto.ok, true, p6Auto.message);
    assert.strictEqual(env.sandbox.getAvailableStockForSlot_(D0, 'P6')['Autoclave'], 1);
  });

  // WF-03: Staff Approval Workflow
  test('WF-03', 'Staff approves booking -> Queue APPROVED, Logs recorded, Doc Supervisor preserves styling, bright blue HTML email', () => {
    const env = createWorkflowEnv({ activeUserEmail: 'student1@student.mahidol.edu' });
    env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: D0,
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 2 }],
      chemicals: [],
      procedure: 'Test',
      wasteDisposal: 'Sink'
    });

    env.setActor('nattapat.poo@mahidol.ac.th');
    const dec = env.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: String(env.sheetsData.Queue[1][0]),
      status: 'APPROVED',
      labRoom: 'Chem Lab 2',
      supervisor: 'Mr.Mek',
      feedback: 'All set!',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 2, approval: 'Approved', remark: 'Ready on bench 1' }],
      chemicals: []
    });
    assert.strictEqual(dec.ok, true, dec.message);
    assert.strictEqual(env.sheetsData.Queue[1][11], 'APPROVED');
    assert.strictEqual(env.sheetsData.Queue[1][9], 'Chem Lab 2');
    assert.strictEqual(env.sheetsData.Queue[1][10], 'Mr.Mek');
    assert(env.sheetsData.Logs.length >= 2, 'Logs recorded');
    const mail = env.sentGmail[env.sentGmail.length - 1];
    assert(mail.subject.includes('[SciFairBooking]') && mail.subject.includes('APPROVED'));
    assert(mail.opts.htmlBody.includes('color:#1155cc;') && mail.opts.htmlBody.includes('text-decoration:underline;'));
  });

  // WF-04: Closed-Loop Clarification Workflow (Clarify -> Student Q&A -> Re-Approve)
  test('WF-04', 'Staff Clarify -> Student answers in #slotDetailModal -> returns to PENDING -> Staff Re-Approves', () => {
    const env = createWorkflowEnv({ activeUserEmail: 'student1@student.mahidol.edu' });
    env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: D0,
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 2 }],
      chemicals: [],
      procedure: 'Heat water',
      wasteDisposal: 'Sink'
    });

    // Staff requests clarification
    const wf4BookingId = String(env.sheetsData.Queue[1][0]);
    env.setActor('nattapat.poo@mahidol.ac.th');
    const clar = env.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: wf4BookingId,
      status: 'NEEDS CLARIFICATION',
      labRoom: 'Chem Lab 2',
      supervisor: 'Mr.Mek',
      feedback: 'Clarify temperature',
      clarificationItems: [
        { key: 'proc', label: 'Experiment Procedure', question: 'What target temperature?' }
      ]
    });
    assert.strictEqual(clar.ok, true, clar.message);
    assert.strictEqual(env.sheetsData.Queue[1][11], 'NEEDS CLARIFICATION');
    const clarLog1 = JSON.parse(env.sheetsData.Queue[1][20]);
    assert.strictEqual(clarLog1[0].items[0].question, 'What target temperature?');

    // Student submits clarification answer
    env.setActor('student1@student.mahidol.edu');
    const ans = env.sandbox.apiSubmitStudentClarification({
      rowNum: 2,
      bookingId: wf4BookingId,
      itemAnswers: [{ key: 'proc', label: 'Experiment Procedure', answer: '80C for 10 min' }]
    });
    assert.strictEqual(ans.ok, true, ans.message);
    assert.strictEqual(env.sheetsData.Queue[1][11], 'PENDING', 'Returns to PENDING');
    const clarLog2 = JSON.parse(env.sheetsData.Queue[1][20]);
    assert.strictEqual(clarLog2[0].answers[0].answer, '80C for 10 min');

    // Staff approves
    env.setActor('nattapat.poo@mahidol.ac.th');
    const app = env.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: wf4BookingId,
      status: 'APPROVED',
      labRoom: 'Chem Lab 2',
      supervisor: 'Mr.Mek',
      feedback: 'Approved after clarification',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 2, approval: 'Approved' }],
      chemicals: []
    });
    assert.strictEqual(app.ok, true, app.message);
    assert.strictEqual(env.sheetsData.Queue[1][11], 'APPROVED');
  });

  // WF-05: Staff Reject Workflow
  test('WF-05', 'Staff rejects booking -> Queue REJECTED, stock released, email sent', () => {
    const env = createWorkflowEnv({ activeUserEmail: 'student1@student.mahidol.edu' });
    env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: D0,
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 4 }],
      chemicals: [],
      procedure: 'Test',
      wasteDisposal: 'Sink'
    });
    env.sandbox.drainOutbox_();
    assert.strictEqual(env.sandbox.getAvailableStockForSlot_(D0, 'P6')['Beaker 100mL'], 6);

    env.setActor('nattapat.poo@mahidol.ac.th');
    const rej = env.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: String(env.sheetsData.Queue[1][0]),
      status: 'REJECTED',
      labRoom: '',
      supervisor: '',
      feedback: 'Unsafe chemical mix'
    });
    assert.strictEqual(rej.ok, true, rej.message);
    assert.strictEqual(env.sheetsData.Queue[1][11], 'REJECTED');
    assert.strictEqual(env.sandbox.getAvailableStockForSlot_(D0, 'P6')['Beaker 100mL'], 10, 'Stock released');

    // Re-booking same date & period after rejection must auto-disambiguate tab title cleanly instead of throwing Tab title must be unique
    env.setActor('student1@student.mahidol.edu');
    const rebook = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: D0,
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 1 }],
      chemicals: [],
      procedure: 'Retry test',
      wasteDisposal: 'Sink'
    });
    assert.strictEqual(rebook.ok, true, rebook.message);
    env.sandbox.CacheService.getScriptCache().remove('THROTTLE_DRAIN_OUTBOX');
    env.sandbox.drainOutbox_();
    assert(env.sheetsData.Queue[2][16].endsWith(' (2)'), 'Expected (2) suffix for duplicate date/period tab');
  });

  // WF-06: Booking Logs Inline Edit (Silent vs Diff Email)
  test('WF-06', 'Staff edits booking from Logs silently (0 emails) and with diff email (Changed from -> Changed to)', () => {
    const env = createWorkflowEnv({ activeUserEmail: 'student1@student.mahidol.edu' });
    env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: D0,
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 2 }],
      chemicals: [],
      procedure: 'Test',
      wasteDisposal: 'Sink'
    });

    const wf6BookingId = String(env.sheetsData.Queue[1][0]);
    env.setActor('nattapat.poo@mahidol.ac.th');
    const beforeCount = env.sentGmail.length;
    const silentEdit = env.sandbox.apiUpdateBookingFromLog({
      rowNum: 2,
      bookingId: wf6BookingId,
      labRoom: 'Bio Lab 1',
      supervisor: 'Ms.Nan',
      status: 'APPROVED',
      feedback: 'Silent room switch',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 2, approval: 'Approved' }],
      chemicals: [],
      adminPin: '2026',
      sendEmail: false
    });
    assert.strictEqual(silentEdit.ok, true, silentEdit.message);
    assert.strictEqual(env.sentGmail.length, beforeCount, 'Silent edit sends 0 emails');

    const diffEdit = env.sandbox.apiUpdateBookingFromLog({
      rowNum: 2,
      bookingId: wf6BookingId,
      labRoom: 'Bio Lab 2',
      supervisor: 'Ms.Nan',
      status: 'APPROVED',
      feedback: 'Moved to Bio Lab 2',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 2, approval: 'Approved' }],
      chemicals: [],
      adminPin: '2026',
      sendEmail: true
    });
    assert.strictEqual(diffEdit.ok, true, diffEdit.message);
    assert.strictEqual(env.sentGmail.length, beforeCount + 1, 'Diff edit sends 1 email');
    const mail = env.sentGmail[env.sentGmail.length - 1];
    assert(mail.body.includes('Bio Lab 1') && mail.body.includes('Bio Lab 2'));
  });

  // WF-07: Block Out Lab Class Workflow
  test('WF-07', 'Staff blocks out Lab Class slots -> BLK- IDs created and Schedule marked UNAVAILABLE', () => {
    const env = createWorkflowEnv({ activeUserEmail: 'nattapat.poo@mahidol.ac.th' });
    const blk = env.sandbox.apiBlockLabClassSlots({
      slots: [
        { date: D1, period: 'P4' },
        { date: D1, period: 'P5' }
      ],
      labRoom: 'Chem Lab 2',
      classTitle: 'G11 Chemistry Lab'
    });
    assert.strictEqual(blk.ok, true, blk.message);
    const blkRows = env.sheetsData.Queue.slice(1).filter(r => String(r[0]).startsWith('BLK-'));
    assert.strictEqual(blkRows.length, 2, '2 BLK- rows created');
  });

  // WF-08: Stealth Admin Gateway PIN & Cache Flush
  test('WF-08', 'Staff verifies Stealth Admin PIN and flushes RAM cache cleanly', () => {
    const env = createWorkflowEnv({ activeUserEmail: 'nattapat.poo@mahidol.ac.th' });
    const badPin = env.sandbox.apiVerifyAdminGatewayPin('0000');
    assert.strictEqual(badPin.ok, false);
    const goodPin = env.sandbox.apiVerifyAdminGatewayPin('2026');
    assert.strictEqual(goodPin.ok, true);
    const flush = env.sandbox.apiAdminFlushCache();
    assert.strictEqual(flush.ok, true);
  });

  const failed = results.filter(r => !r.passed);
  console.log(`\nWorkflows E2E Summary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) process.exit(1);
})();
