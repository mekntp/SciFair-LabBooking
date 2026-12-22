/**
 * v3.2.0a Feature Verification Tests (Offline Node Sandbox)
 * Covers:
 * - TC-V320-01: OAuth https://mail.google.com/ scope + uncaught authorizeGmailAliasOnce() + group-only [SciFairBooking] Daily Digest
 * - TC-V320-02: No Docs REST dropdown chips; plain-text sorted Equipment/Chemicals table mirror + {{Supervisor}} attribute preservation
 * - TC-V320-03: 5-column Approval Queue + #reviewBookingModal room/supervisor (N) occupancy counts + Two-Step Clarify mode
 * - TC-V320-04: 21-col Queue R-U + 2-col Doc Clarification table + closed-loop apiSubmitStudentClarification()
 * - TC-V320-05: P8 Autoclave block + [Prep]/[Clean up] radio pills + shared Autoclave stock deduction + 0ms tooltip & touch CSS
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { loadAppScriptFiles, readCombinedClientScripts } = require('./helpers/gas-sandbox');

const appDir = path.resolve(__dirname, '../App_Script');
const rootDir = path.resolve(__dirname, '..');
const skillPath = path.resolve(rootDir, '../.agents/skills/gas-gmail-alias-sender/SKILL.md');

function loadGasEnv(overrides = {}) {
  const sentGmail = [];
  const sentMail = [];
  const sentChats = [];
  const logs = [];
  const bookingUrl = 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_V320/edit?tab=t.tab123';

  const propsStore = {
    STUDENT_SHEET_ID: 'STUDENT_ID',
    BACKEND_SHEET_ID: 'BACKEND_ID',
    TEMPLATE_DOC_ID: 'TEMPLATE_DOC_ID',
    TEST_DOC_ID: 'TEST_DOC_ID',
    PROPOSAL_GENERATOR_SHEET_ID: 'PROPOSAL_GEN_ID',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/DEV_V320/exec',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '2026',
    GCHAT_TALT_WEBHOOK_URL: 'https://chat.googleapis.com/v1/spaces/AAQAE4AUCYk/messages?key=test&token=test'
  };
  const cacheStore = {};

  function makeCellObj(initText) {
    return { text: String(initText), attrs: {} };
  }

  function cloneCellsObj(cellsArr) {
    const cloned = cellsArr.map(c => ({ text: c.text, attrs: Object.assign({}, c.attrs) }));
    const handle = buildRowHandle([cloned], 0);
    handle._copiedCells = cloned;
    handle.copy = () => cloneCellsObj(cloned);
    return handle;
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
        rowsArr[rIdx].forEach(c => {
          c.text = c.text.replace(rx, String(val));
        });
      }
    };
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
      removeFromParent: () => { tableObj._removed = true; }
    };
    return tableObj;
  }

  const supervisorPara = {
    _type: 'PARAGRAPH',
    _text: 'Assigned Supervisor: Pending Staff Assignment (Assigned by TALT upon approval)',
    _attrs: {
      FOREGROUND_COLOR: '#188038',
      BACKGROUND_COLOR: '#fce8b2',
      BOLD: true
    },
    getType: () => 'PARAGRAPH',
    getText: function () { return this._text; },
    editAsText: function () {
      const self = this;
      return {
        getText: () => self._text,
        getAttributes: () => Object.assign({}, self._attrs),
        setText: (v) => { self._text = String(v); },
        deleteText: (s, e) => { self._text = self._text.slice(0, s) + self._text.slice(e + 1); },
        insertText: (off, v) => { self._text = self._text.slice(0, off) + v + self._text.slice(off); },
        setAttributes: (s, e, a) => {
          self._lastAppliedAttrs = { start: s, end: e, attrs: Object.assign({}, a) };
        }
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
        getElement: () => ({
          asText: () => self.editAsText()
        })
      };
    },
    replaceText: function (pat, val) {
      const rx = new RegExp(pat);
      this._text = this._text.replace(rx, String(val));
    }
  };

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

  const docBody = {
    _tables: [eqTable, chemTable, clarifyTable],
    _paragraphs: [supervisorPara],
    _namedRanges: {},
    getTables: () => docBody._tables.filter(t => !t._removed),
    getParagraphs: () => docBody._paragraphs,
    replaceText: (pat, val) => {
      if (pat.includes('Equipment_Table') || pat.includes('Chemicals_Table') || pat.includes('Clarification_Table')) {
        return;
      }
      docBody._paragraphs.forEach(p => p.replaceText(pat, val));
    },
    findText: (pat) => {
      for (const p of docBody._paragraphs) {
        const m = p.findText(pat);
        if (m) return m;
      }
      return null;
    }
  };

  const docTabObj = {
    getBody: () => docBody,
    getNamedRanges: (name) => (name ? (docBody._namedRanges[name] || []) : []),
    newRange: () => {
      let elem = null;
      return {
        addElement: (el) => { elem = el; return this; },
        build: () => ({ _elem: elem })
      };
    },
    addNamedRange: (name, built) => {
      docBody._namedRanges[name] = docBody._namedRanges[name] || [];
      docBody._namedRanges[name].push(built);
    }
  };

  const tabObj = {
    getId: () => 't.tab123',
    asDocumentTab: () => docTabObj
  };

  const mockDoc = {
    getId: () => '1AbCdEfGhIjKlMnOpQrStUvWxYz_V320',
    getUrl: () => 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_V320/edit',
    getTabs: () => [tabObj],
    getTab: (id) => (id === 't.tab123' ? tabObj : tabObj),
    saveAndClose: () => {}
  };

  const sheetsData = {
    Config: [
      ['Config Key', 'Config Value'],
      ['TEACHER_LIST', 'Dr. A, Mr.Bala, Ms.Fay'],
      ['SUPERVISOR_LIST', 'Mr.Mek, Ms.Nan'],
      ['ALLOWED_ROOMS', 'Chem Lab 2, Bio Lab 1'],
      ['LAB_OPEN_PERIODS', 'P1,P2,P3,P4,P5,P6,P7,P8'],
      ['STUDENT_ELIGIBLE_ROLES', 'Student'],
      ['ADMIN_ROLES', 'TA,LabTech,Admin,HoD'],
      ['SENDER_ALIAS_EMAIL', 'talt.muids@mahidol.ac.th'],
      ['MAX_LAB_CAP_PER_PERIOD', '2'],
      ['EXEC_URL', 'https://script.google.com/macros/s/EXEC_V320/exec']
    ],
    Queue: [
      [
        'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members',
        'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status',
        'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab',
        'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON'
      ],
      [
        't.tab123',
        '2026-11-25 09:00',
        '2026-11-27',
        'P6',
        'PRJ-01: Microbio Fermentation',
        'G11',
        'Alice, Bob (11-1)',
        'student1@student.mahidol.edu',
        'Dr. A',
        'Chem Lab 2',
        'Mr.Mek',
        'NEEDS CLARIFICATION',
        JSON.stringify([
          { fromLab: 'Yes', name: '[Prep] Autoclave', qty: 1, approval: 'Pending', remark: '' },
          { fromLab: 'Yes', name: 'Beaker 100mL', qty: 2, approval: 'Pending', remark: '' },
          { fromLab: 'No', name: 'Zebra Sensor', qty: 1, approval: 'Bring own', remark: '' }
        ]),
        JSON.stringify([
          { fromLab: 'Yes', name: 'Sodium Chloride', state: 'Solution', concentration: '1M', qty: 50, unit: 'mL', approval: 'Pending', remark: '' },
          { fromLab: 'No', name: 'Distilled Water', state: 'Liquid', concentration: 'Pure', qty: 100, unit: 'mL', approval: 'Bring own', remark: '' }
        ]),
        bookingUrl,
        'Please specify autoclave cycle temp.',
        '27 Nov - P6',
        '1. Mix solution. 2. Sterilize glassware.',
        'Autoclave liquid waste before sink disposal.',
        'Need 121C for 15 min.',
        JSON.stringify([
          {
            round: 1,
            askedAt: '2026-11-25 10:00',
            askedBy: 'nattapat.poo@mahidol.ac.th',
            items: [
              { key: 'eq:0', label: 'Equipment #1: [Prep] Autoclave (Qty: 1)', question: 'Confirm flask volume matches chamber?', answer: '' },
              { key: 'proc', label: 'Experiment Procedure', question: 'Add holding pressure?', answer: '' }
            ],
            generalQuestion: 'Verify step 2.',
            answeredAt: '',
            answeredBy: '',
            studentNote: ''
          }
        ])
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
      ['Equipment', 'Beaker 100mL', 'Glassware', 10, 'pcs', '']
    ],
    Supervisors: [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th', 'Mr.'],
      ['Nan', 'TA', 'nan@mahidol.ac.th', 'Ms.'],
      ['A', 'Teacher', 'a@mahidol.ac.th', 'Dr.'],
      ['Bala', 'Teacher', 'bala@mahidol.ac.th', 'Mr.'],
      ['Fay', 'Teacher', 'fay@mahidol.ac.th', 'Ms.']
    ],
    Projects: [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Address', 'Google Doc URL'],
      ['PRJ-01', 'Microbio Fermentation', 'Alice, Bob', '11-1', 'Dr. A', 'Approved', 'Biology', 'student1@student.mahidol.edu', 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_V320/edit']
    ],
    Schedule: [
      ['Date', 'Day Type', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'],
      ['2026-11-27', 'B', '', '', '', '', '', '', '', '']
    ],
    Temp: [
      ['Key', 'Value']
    ]
  };

  function makeSheet(name) {
    return {
      getName: () => name,
      getDataRange: () => ({
        getValues: () => sheetsData[name].map(r => r.slice())
      }),
      getLastRow: () => sheetsData[name].length,
      getLastColumn: () => (sheetsData[name][0] ? sheetsData[name][0].length : 0),
      getRange: (row, col, numRows = 1, numCols = 1) => {
        if (typeof row === 'string') {
          return {
            getValues: () => [[]],
            setDataValidation: () => {},
            clearDataValidations: () => {}
          };
        }
        const rangeApi = {
          getValues: () => {
            const out = [];
            for (let r = 0; r < numRows; r++) {
              const srcRow = sheetsData[name][row - 1 + r] || [];
              const rowOut = [];
              for (let c = 0; c < numCols; c++) {
                rowOut.push(srcRow[col - 1 + c] !== undefined ? srcRow[col - 1 + c] : '');
              }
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
            return rangeApi;
          },
          setValues: (vals) => {
            for (let r = 0; r < vals.length; r++) {
              while (sheetsData[name].length < row + r) sheetsData[name].push([]);
              for (let c = 0; c < vals[r].length; c++) {
                while (sheetsData[name][row - 1 + r].length < col + c) sheetsData[name][row - 1 + r].push('');
                sheetsData[name][row - 1 + r][col - 1 + c] = vals[r][c];
              }
            }
            return rangeApi;
          },
          setFontWeight: () => rangeApi,
          setBackground: () => rangeApi,
          setFontColor: () => rangeApi,
          setNumberFormat: () => rangeApi,
          clearDataValidations: () => rangeApi,
          setDataValidation: () => rangeApi
        };
        return rangeApi;
      },
      setFrozenRows: () => {},
      appendRow: (rowArr) => {
        sheetsData[name].push(rowArr.slice());
      }
    };
  }

  function makeSpreadsheet(sheetMap) {
    return {
      getSheetByName: (n) => (sheetMap[n] ? makeSheet(sheetMap[n]) : null),
      insertSheet: (n) => {
        if (!sheetsData[n]) sheetsData[n] = [];
        sheetMap[n] = n;
        return makeSheet(n);
      },
      getSheets: () => Object.values(sheetMap).map(k => makeSheet(k))
    };
  }

  const backendSs = makeSpreadsheet({
    Config: 'Config',
    Queue: 'Queue',
    Logs: 'Logs',
    Stats: 'Stats'
  });
  const studentSs = makeSpreadsheet({
    Schedule: 'Schedule',
    Supervisors: 'Supervisors',
    Projects: 'Projects',
    Temp: 'Temp',
    'Lab Inventory': 'Inventory'
  });

  const ssMap = {
    BACKEND_ID: backendSs,
    STUDENT_ID: studentSs
  };

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    encodeURIComponent,
    decodeURIComponent,
    Logger: {
      log: (msg) => logs.push(String(msg))
    },
    Utilities: {
      formatDate: (d, _tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        if (fmt === 'yyyy-MM-dd') return '2026-11-27';
        if (fmt.includes('EEE')) return 'Fri, Nov-27';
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
      getScriptLock: () => ({
        tryLock: () => true,
        waitLock: () => {},
        releaseLock: () => {}
      })
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => overrides.activeUserEmail || 'nattapat.poo@mahidol.ac.th' }),
      getEffectiveUser: () => ({ getEmail: () => 'nattapat.poo@mahidol.ac.th' }),
      getScriptTimeZone: () => 'Asia/Bangkok'
    },
    ScriptApp: {
      getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/EXEC_V320/exec' })
    },
    SpreadsheetApp: {
      openById: (id) => {
        if (overrides.ssById && overrides.ssById[id]) return overrides.ssById[id];
        if (ssMap[id]) return ssMap[id];
        if (id === sandbox.ECOSYSTEM_CONFIG.BACKEND_SHEET_ID) return backendSs;
        if (id === sandbox.ECOSYSTEM_CONFIG.STUDENT_SHEET_ID) return studentSs;
        return backendSs;
      },
      getActiveSpreadsheet: () => backendSs,
      flush: () => {},
      newDataValidation: () => {
        const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) };
        return b;
      }
    },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'PARAGRAPH', TABLE: 'TABLE', LIST_ITEM: 'LIST_ITEM' },
      Attribute: { FOREGROUND_COLOR: 'FOREGROUND_COLOR', BACKGROUND_COLOR: 'BACKGROUND_COLOR', BOLD: 'BOLD' },
      openById: () => mockDoc
    },
    DriveApp: {
      getFileById: () => ({ getName: () => 'Project Proposal Doc' })
    },
    GmailApp: {
      getAliases: overrides.getAliases || (() => ['talt.muids@mahidol.ac.th']),
      sendEmail: (to, subject, body, opts) => {
        if (overrides.failGmailSend) throw new Error('Gmail send error');
        sentGmail.push({ to, subject, body, opts: opts || {} });
      }
    },
    UrlFetchApp: {
      fetch: (url, params) => {
        sentChats.push({ url, payload: JSON.parse((params && params.payload) || '{}') });
        return { getResponseCode: () => 200, getContentText: () => '{}' };
      }
    },
    MailApp: {
      sendEmail: (toOrObj, subject, body, opts) => {
        if (typeof toOrObj === 'object') sentMail.push(toOrObj);
        else sentMail.push({ to: toOrObj, subject, body, opts: opts || {} });
      }
    },
    HtmlService: {
      createHtmlOutput: (s) => ({ setTitle: () => ({ setXFrameOptionsMode: () => s }) }),
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' }
    },
    Docs: overrides.Docs || undefined
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox, appDir);
  const lexicalExports = vm.runInContext(
    '({ ECOSYSTEM_CONFIG: typeof ECOSYSTEM_CONFIG !== "undefined" ? ECOSYSTEM_CONFIG : undefined, BACKEND_QUEUE_HEADERS_: typeof BACKEND_QUEUE_HEADERS_ !== "undefined" ? BACKEND_QUEUE_HEADERS_ : undefined })',
    sandbox
  );
  sandbox.ECOSYSTEM_CONFIG = lexicalExports.ECOSYSTEM_CONFIG;
  sandbox.BACKEND_QUEUE_HEADERS_ = lexicalExports.BACKEND_QUEUE_HEADERS_;

  return {
    sandbox,
    sheetsData,
    eqTable,
    chemTable,
    clarifyTable,
    supervisorPara,
    docBody,
    sentGmail,
    sentMail,
    sentChats,
    logs,
    bookingUrl
  };
}

function makeClientVm() {
  const { jsCode } = readCombinedClientScripts(appDir);
  const storageMap = {};

  const elements = {};
  function makeEl(id, extra = {}) {
    if (!elements[id]) {
      elements[id] = Object.assign({
        id,
        value: '',
        innerHTML: '',
        innerText: '',
        textContent: '',
        href: '',
        checked: false,
        disabled: false,
        style: {},
        dataset: {},
        classList: {
          _set: new Set(),
          add: function (c) { this._set.add(c); },
          remove: function (c) { this._set.delete(c); },
          toggle: function (c, force) {
            if (force === undefined) {
              if (this._set.has(c)) this._set.delete(c);
              else this._set.add(c);
            } else if (force) this._set.add(c);
            else this._set.delete(c);
          },
          contains: function (c) { return this._set.has(c); }
        },
        children: [],
        options: [],
        _qsCache: {},
        add: function (opt) { this.options.push(opt); },
        setAttribute: () => {},
        removeAttribute: function (k) { delete this[k]; },
        appendChild: function (c) { this.children.push(c); return c; },
        remove: function () {},
        closest: function () { return this._parent || null; },
        querySelector: function (sel) {
          if (sel && sel.includes('[value=')) return null;
          if (!this._qsCache[sel]) {
            this._qsCache[sel] = makeEl(id + '__' + sel, { _parent: this });
          }
          return this._qsCache[sel];
        },
        querySelectorAll: () => [],
        addEventListener: () => {},
        focus: function () { this._focused = true; },
        showPicker: function () { this._pickerOpened = true; },
        click: function () { this._clicked = true; }
      }, extra);
    }
    return elements[id];
  }

  const rpcCalls = [];
  const docObj = {
    getElementById: (id) => makeEl(id),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: (tag) => makeEl('dyn_' + tag + '_' + Math.random()),
    addEventListener: () => {},
    removeEventListener: () => {}
  };

  const clientCtx = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Set,
    Promise,
    Option: function (text, value) { return { text, value }; },
    parseInt,
    parseFloat,
    isNaN,
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(storageMap, k) ? storageMap[k] : null),
      setItem: (k, v) => { storageMap[k] = String(v); },
      removeItem: (k) => { delete storageMap[k]; }
    },
    setTimeout: (fn) => { if (typeof fn === 'function') fn(); return 1; },
    clearTimeout: () => {},
    window: {
      open: () => {},
      scrollTo: () => {},
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener: () => {},
      removeEventListener: () => {}
    },
    document: docObj,
    alert: () => {},
    bootstrap: undefined,
    google: {
      script: {
        run: new Proxy({}, {
          get: (_t, prop) => {
            if (prop === 'withSuccessHandler') return (fn) => clientCtx.google.script.run._with({ onSuccess: fn });
            if (prop === 'withFailureHandler') return (fn) => clientCtx.google.script.run._with({ onFailure: fn });
            if (prop === '_with') {
              return (handlers) => new Proxy(handlers, {
                get: (h, p2) => {
                  if (p2 === 'withSuccessHandler') return (fn) => clientCtx.google.script.run._with({ ...h, onSuccess: fn });
                  if (p2 === 'withFailureHandler') return (fn) => clientCtx.google.script.run._with({ ...h, onFailure: fn });
                  return (...args) => rpcCalls.push({ method: p2, args, handlers: h });
                }
              });
            }
            return (...args) => rpcCalls.push({ method: prop, args });
          }
        })
      }
    }
  };
  clientCtx.window.document = docObj;

  vm.createContext(clientCtx);
  vm.runInContext(jsCode, clientCtx, { filename: 'ClientBundle.html' });

  return {
    clientCtx,
    makeEl,
    elements,
    rpcCalls,
    setAppData: (d) => {
      clientCtx.__NEXT_APP_DATA__ = d;
      vm.runInContext('APP_DATA = __NEXT_APP_DATA__;', clientCtx);
    }
  };
}

(function runV320Tests() {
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

  test('TC-V320-01', 'OAuth https://mail.google.com/ + uncaught authorizeGmailAliasOnce() + group-only [SciFairBooking] Digest', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(appDir, 'appsscript.json'), 'utf8'));
    assert(manifest.oauthScopes.includes('https://mail.google.com/'), 'appsscript.json must include https://mail.google.com/');
    assert(!manifest.oauthScopes.includes('https://www.googleapis.com/auth/gmail.settings.basic'), 'Must remove gmail.settings.basic');
    assert(fs.existsSync(skillPath), 'gas-gmail-alias-sender skill file must exist');
    const skillMd = fs.readFileSync(skillPath, 'utf8');
    assert(skillMd.includes('https://mail.google.com/') && skillMd.includes('authorizeGmailAliasOnce'), 'Skill documents mail.google.com + uncaught Editor helper');

    const envAuthErr = loadGasEnv({
      getAliases: () => { throw new Error('Authorization required for https://mail.google.com/'); }
    });
    assert.throws(() => envAuthErr.sandbox.authorizeGmailAliasOnce(), /Authorization required/, 'authorizeGmailAliasOnce must remain uncaught');

    const env1 = loadGasEnv();
    assert.match(env1.sandbox.ECOSYSTEM_CONFIG.APP_VERSION, /^v\d+\.\d+\.\d+[a-z]?$/);
    const authRes = env1.sandbox.authorizeGmailAliasOnce();
    assert(authRes.ok && authRes.aliases.includes('talt.muids@mahidol.ac.th'));

    env1.sandbox.sendDailyTaltDigest({ force: true });
    assert.strictEqual(env1.sentGmail.length, 1, 'Digest must send 1 email via GmailApp');
    assert.strictEqual(env1.sentGmail[0].to, 'talt.muids@mahidol.ac.th', 'Digest must send ONLY to group alias');
    assert(env1.sentGmail[0].subject.startsWith('[SciFairBooking] Daily Lab Digest:'));
    assert(env1.sentGmail[0].body.startsWith('Hi us,'));
    assert(!env1.sentGmail[0].body.includes('MUIDS Science TALT'));
    assert(env1.sentGmail[0].body.includes('SciFair Lab Booking Portal'));
    assert(env1.sentGmail[0].opts.htmlBody && env1.sentGmail[0].opts.htmlBody.includes('<a href="'));
    assert(env1.sentGmail[0].opts.htmlBody.includes('color:#1155cc;') && env1.sentGmail[0].opts.htmlBody.includes('text-decoration:underline;'));
    assert(env1.sentGmail[0].opts.htmlBody.includes('>SciFair Lab Booking Portal</a>'));
  });

  test('TC-V320-02', 'No Docs REST dropdown chips; plain-text sorted tables + {{Supervisor}} attribute preservation', () => {
    const docSvcCode = fs.readFileSync(path.join(appDir, '04_DocService.js'), 'utf8');
    assert(!docSvcCode.includes('createDropdownDefinition') && !docSvcCode.includes('insertDropdown'));

    const env = loadGasEnv();
    const row = env.sandbox.parseQueueRow_(env.sheetsData.Queue[1], 2);
    const sortedEq = env.sandbox.sortLabItemsFirst_(row.equipment);
    const sortedCh = env.sandbox.sortLabItemsFirst_(row.chemicals);
    env.sandbox.populateEquipmentAndChemicalTables_(env.docBody, sortedEq, sortedCh);

    // Yes rows sorted alphabetically by base name ([Prep] Autoclave -> Autoclave before Beaker 100mL), then No rows
    assert.strictEqual(env.eqTable._rows[1][0].text, 'Yes');
    assert.strictEqual(env.eqTable._rows[1][1].text, '[Prep] Autoclave');
    assert.strictEqual(env.eqTable._rows[1][3].text, 'Pending');
    assert.strictEqual(env.eqTable._rows[3][0].text, 'No (Bring own)');
    assert.strictEqual(env.eqTable._rows[3][3].text, 'Bring own');

    assert.strictEqual(env.chemTable._rows[1][0].text, 'Yes');
    assert.strictEqual(env.chemTable._rows[1][4].text, 'Pending');
    assert.strictEqual(env.chemTable._rows[2][4].text, 'Bring own');

    env.sandbox.updateBookingTabReviewFields_(env.bookingUrl, {
      status: 'APPROVED',
      labRoom: 'Chem Lab 2',
      supervisor: 'Mr.Mek',
      prevSupervisor: 'Pending Staff Assignment',
      feedback: 'Ready'
    });
    assert(env.supervisorPara._text.includes('Mr.Mek'));
    assert.strictEqual(env.supervisorPara._lastAppliedAttrs.attrs.FOREGROUND_COLOR, '#188038');
    assert.strictEqual(env.supervisorPara._lastAppliedAttrs.attrs.BACKGROUND_COLOR, '#fce8b2');
  });

  test('TC-V320-03', '5-col Approval Queue + #reviewBookingModal (N) occupancy counts + sorted bracketless teachers', () => {
    const queueHtml = fs.readFileSync(path.join(appDir, 'ApprovalQueue.html'), 'utf8');
    assert(queueHtml.includes('Date') && queueHtml.includes('Tab ID') && queueHtml.includes('Project') && queueHtml.includes('Members') && queueHtml.includes('Review &amp; Action'));
    assert(!/<th[^>]*>(Lab\s*)?(Room|Supervisor)<\/th>/i.test(queueHtml));

    const modalsHtml = fs.readFileSync(path.join(appDir, 'Modals.html'), 'utf8');
    assert(modalsHtml.includes('id="reviewBookingModal"'));
    assert(modalsHtml.includes('From Lab?'));
    assert(!modalsHtml.includes('Use from Lab'));

    const bookingHtml = fs.readFileSync(path.join(appDir, 'BookingForm.html'), 'utf8');
    assert(bookingHtml.includes('From Lab?'));
    assert(!bookingHtml.includes('Use from Lab?'));

    const env = loadGasEnv();
    const cvm = makeClientVm();
    cvm.setAppData({
      rooms: ['Chem Lab 2', 'Bio Lab 1'],
      supervisors: [
        { name: 'Mek', title: 'Mr.', displayName: 'Mr.Mek', role: 'Admin', roleNorm: 'ADMIN' },
        { name: 'Nan', title: 'Ms.', displayName: 'Ms.Nan', role: 'TA', roleNorm: 'TA' },
        { name: 'A', title: 'Dr.', displayName: 'Dr.A', role: 'Teacher', roleNorm: 'TEACHER' },
        { name: 'Bala', title: 'Mr.', displayName: 'Mr.Bala', role: 'Teacher', roleNorm: 'TEACHER' },
        { name: 'Fay', title: 'Ms.', displayName: 'Ms.Fay', role: 'Teacher', roleNorm: 'TEACHER' }
      ],
      pendingQueue: [
        {
          rowNum: 2,
          bookingId: 't.tab123',
          date: '2026-11-27',
          period: 'P6',
          labRoom: 'Chem Lab 2',
          projectName: 'PRJ-01: Microbio Fermentation',
          grade: 'G11',
          members: 'Alice, Bob',
          teacher: 'Dr. A',
          supervisor: 'Mr.Mek',
          status: 'PENDING',
          docUrl: env.bookingUrl,
          procedure: 'Step 1',
          wasteDisposal: 'Autoclave',
          notes: 'Test note',
          equipment: [{ fromLab: 'Yes', name: '[Prep] Autoclave', qty: 1, approval: 'Pending', remark: '' }],
          chemicals: [{ fromLab: 'Yes', name: 'Sodium Chloride', state: 'Solution', concentration: '1M', qty: 50, unit: 'mL', approval: 'Pending', remark: '' }],
          clarificationLog: []
        }
      ],
      activeBookings: [
        {
          rowNum: 2,
          date: '2026-11-27',
          period: 'P6',
          labRoom: 'Chem Lab 2',
          supervisor: 'Mr.Mek',
          status: 'PENDING'
        },
        {
          rowNum: 3,
          date: '2026-11-27',
          period: 'P6',
          labRoom: 'Chem Lab 2',
          supervisor: 'Mr.Mek',
          status: 'APPROVED'
        }
      ]
    });

    cvm.clientCtx.renderApprovalQueue();
    const tbodyHtml = cvm.elements['approvalQueueBody'].children.map(tr => tr.innerHTML).join('\n');
    assert(tbodyHtml.includes('Review the booking form'), 'Approval Queue renders Review the booking form button');
    assert(!tbodyHtml.includes('Chem Lab 2'), '5-col Approval Queue omits room dropdown');

    const occ = cvm.clientCtx.computeSlotOccupancyCounts('2026-11-27', 'P6', 2);
    assert.strictEqual(occ.roomCounts['Chem Lab 2'], 1);
    assert.strictEqual(occ.supCounts['mr.mek'], 1);

    cvm.clientCtx.openReviewBookingModal(2);
    assert(cvm.elements['revRoomRadios'].innerHTML.includes('Chem Lab 2 (1)'));
    assert(cvm.elements['revSupRadios'].innerHTML.includes('Mek (1)'));
    cvm.clientCtx.onReviewSupRadioChange('__TEACHER__');
    const teacherHtml = cvm.elements['revSupTeacher'].innerHTML;
    assert(teacherHtml.indexOf('Dr.A') > 0 && teacherHtml.indexOf('Dr.A') < teacherHtml.indexOf('Mr.Bala'));
    assert(teacherHtml.indexOf('Mr.Bala') < teacherHtml.indexOf('Ms.Fay'));
  });

  test('TC-V320-04', '21-col Queue R-U + 2-col Doc Clarification table + closed-loop apiSubmitStudentClarification()', () => {
    const envStu = loadGasEnv({ activeUserEmail: 'student1@student.mahidol.edu' });
    assert.strictEqual(envStu.sandbox.BACKEND_QUEUE_HEADERS_.length, 26);
    assert.strictEqual(envStu.sandbox.BACKEND_QUEUE_HEADERS_[24], 'Open Slots');
    assert.strictEqual(envStu.sandbox.BACKEND_QUEUE_HEADERS_[25], 'SyncStatus');
    assert.strictEqual(envStu.sandbox.BACKEND_QUEUE_HEADERS_[17], 'Procedure');
    assert.strictEqual(envStu.sandbox.BACKEND_QUEUE_HEADERS_[20], 'Clarification Log JSON');

    const rounds = envStu.sandbox.parseQueueRow_(envStu.sheetsData.Queue[1], 2).clarificationLog;
    envStu.sandbox.updateBookingTabClarificationTable_(envStu.bookingUrl, rounds);
    assert.strictEqual(envStu.clarifyTable._rows.length, 4, 'Each clarification item + general question must occupy its own Doc row (header + 2 items + 1 general)');
    assert(envStu.clarifyTable._rows[1][0].text.includes('Confirm flask volume'));
    assert(envStu.clarifyTable._rows[2][0].text.includes('Add holding pressure'));
    assert(envStu.clarifyTable._rows[3][0].text.includes('Verify step 2'));

    const ansRes = envStu.sandbox.apiSubmitStudentClarification({
      rowNum: 2,
      bookingId: String(envStu.sheetsData.Queue[1][0]),
      itemAnswers: [
        { key: 'eq:0', label: 'Equipment #1: [Prep] Autoclave (Qty: 1)', answer: 'Yes, 500 mL Pyrex bottle fits.' },
        { key: 'proc', label: 'Experiment Procedure', answer: '15 psi for 15 min.' }
      ]
    });
    assert.strictEqual(ansRes.ok, true, ansRes.message);
    envStu.sandbox.drainOutbox_();
    assert.strictEqual(envStu.sheetsData.Queue[1][11], 'PENDING', 'Booking returns to PENDING after student clarification');
    assert.strictEqual(envStu.clarifyTable._rows.length, 4, 'Doc Clarification table keeps separate rows per checkbox after student answer');
    assert(envStu.clarifyTable._rows[1][1].text.includes('Yes, 500 mL Pyrex bottle fits.'), 'Row 1 records eq:0 student response');
    assert(envStu.clarifyTable._rows[2][1].text.includes('15 psi for 15 min.'), 'Row 2 records proc student response');
    assert.strictEqual(envStu.sentGmail.length, 0, 'Staff supervisor Mr.Mek must NOT receive email when Chat is active (TALT email = digest only)');
    assert.strictEqual(envStu.sentChats.length, 1, 'Clarification submission must post Card to TALT Google Chat Space');
    const clarCard = envStu.sentChats[0].payload.cardsV2[0].card;
    assert.strictEqual(clarCard.header.title, '💬 Clarification Answered');
    assert(clarCard.sections[0].widgets[0].textParagraph.text.includes('PRJ-01: Microbio Fermentation'));
    assert(clarCard.sections[0].widgets[1].textParagraph.text.includes('Alice, Bob | 11-1'));
    assert(clarCard.sections[0].widgets[3].buttonList.buttons[0].onClick.openLink.url.includes('bookingId=t.tab123'));

    // Assigned non-staff Teacher supervisor STILL receives email alongside Google Chat Space card
    envStu.sandbox.dispatchStudentClarificationEmail_({
      bookingId: 't.tab123',
      projectName: 'PRJ-01: Microbio Fermentation',
      dateStr: '2026-11-27',
      period: 'P6',
      supervisor: 'Dr.A',
      actorEmail: 'student1@student.mahidol.edu',
      itemAnswers: [{ key: 'proc', label: 'Experiment Procedure', answer: '15 psi for 15 min.' }],
      docUrl: envStu.bookingUrl
    });
    assert.strictEqual(envStu.sentGmail.length, 1, 'Assigned non-staff Teacher supervisor receives clarification email');
    assert.strictEqual(envStu.sentGmail[0].to, 'a@mahidol.ac.th');
    assert(envStu.sentGmail[0].body.includes('bookingId=t.tab123'), 'Clarification plain email must link to portal booking card');
    assert(envStu.sentGmail[0].opts.htmlBody.includes('bookingId=t.tab123') && !envStu.sentGmail[0].opts.htmlBody.includes('docs.google.com/document'), 'Clarification wrapped URL must point to portal card, not Google Doc tab');

    // UI clarification history table renders separate <tr> per checkbox + general question
    const cvmClar = makeClientVm();
    const clarHtml = cvmClar.clientCtx.buildClarifyHistoryRowsHtml(
      envStu.sandbox.parseQueueRow_(envStu.sheetsData.Queue[1], 2).clarificationLog
    );
    assert.strictEqual((clarHtml.match(/<tr>/g) || []).length, 3, 'UI clarification history must emit 3 separate table rows (2 items + 1 general)');
    assert(clarHtml.includes('Yes, 500 mL Pyrex bottle fits.') && clarHtml.includes('15 psi for 15 min.'));
  });

  test('TC-V320-05', 'P8 Autoclave block + [Prep]/[Clean up] shared stock deduction + 0ms tooltip & touch CSS', () => {
    const env = loadGasEnv();
    assert.strictEqual(env.sandbox.stripEquipmentPurposePrefix_('[Prep] Autoclave'), 'Autoclave');
    assert.strictEqual(env.sandbox.stripEquipmentPurposePrefix_('[Clean up] Autoclave'), 'Autoclave');
    assert.strictEqual(env.sandbox.isAutoclaveItem_('[Prep] Autoclave'), true);

    assert.throws(
      () => env.sandbox.validateBookingEquipmentRules_('P8', [{ fromLab: 'Yes', name: '[Prep] Autoclave', qty: 1 }]),
      /VALIDATION_ERROR/,
      'Autoclave must be blocked during P8'
    );
    assert.throws(
      () => env.sandbox.validateBookingEquipmentRules_('P8 (30min)', [{ fromLab: 'Yes', name: '[Clean up] Autoclave', qty: 1 }]),
      /VALIDATION_ERROR/,
      'Autoclave must be blocked during P8 (30min)'
    );
    assert.throws(
      () => env.sandbox.validateBookingEquipmentRules_('P6', [{ fromLab: 'Yes', name: 'Autoclave', qty: 1 }]),
      /VALIDATION_ERROR/,
      'Autoclave without [Prep]/[Clean up] prefix must be rejected'
    );
    env.sandbox.validateBookingEquipmentRules_('P6', [{ fromLab: 'Yes', name: '[Clean up] Autoclave', qty: 1 }]);

    const stockMap = env.sandbox.getAvailableStockForSlot_('2026-11-27', 'P6');
    assert.strictEqual(stockMap['Autoclave'], 1, 'Shared Autoclave stock deducts [Prep] Autoclave reservation leaving 1 of 2');

    const stylesCss = fs.readFileSync(path.join(appDir, 'Styles.html'), 'utf8');
    assert(stylesCss.includes('.autoclave-tooltip') && stylesCss.includes('.autoclave-pill-opt:hover .autoclave-tooltip'));
    assert(stylesCss.includes('.from-lab-th .autoclave-tooltip') && stylesCss.includes('overflow: visible'));
    assert(stylesCss.includes('visibility: visible') && !stylesCss.includes('transition-delay'));
    assert(stylesCss.includes('@media (hover: none), (pointer: coarse)') && stylesCss.includes('.autoclave-touch-info'));

    const footerHtml = fs.readFileSync(path.join(appDir, 'Footer.html'), 'utf8');
    const appVersion = vm.runInContext('ECOSYSTEM_CONFIG.APP_VERSION', env.sandbox);
    assert(footerHtml.includes(appVersion) || /<\?=\s*appVersion\s*\?>/.test(footerHtml));
  });

  test('TC-V323A-01', 'v3.2.3b Routing & Multi-Link Cards: TALT email receives Daily Digest only; Chat Cards wrap multiple distinct links across fields', () => {
    const envStu = loadGasEnv({ activeUserEmail: 'student1@student.mahidol.edu' });

    // 1. Student Submission Chat card -> multi-link wrapped fields (Portal Booking Card + Google Doc Tab)
    envStu.sandbox.dispatchStudentSubmissionChat_({
      bookingId: 't.tab123',
      docUrl: envStu.bookingUrl,
      dateStr: '2026-11-27',
      period: 'P6',
      tabTitle: 'Fri P6, Nov-27',
      projectName: 'PRJ-01: Microbio Fermentation',
      grade: 'G11',
      members: 'Alice, Bob',
      teacher: 'Dr. A',
      actorEmail: 'student1@student.mahidol.edu',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL <50mL & 100mL>', qty: 1 }],
      chemicals: []
    });
    assert.strictEqual(envStu.sentGmail.length, 0, 'Booking submission sends 0 emails');
    assert.strictEqual(envStu.sentChats.length, 1, 'Booking submission posts to Google Chat Space');
    const subCard = envStu.sentChats[0].payload.cardsV2[0].card;
    assert.strictEqual(subCard.header.title, '📥 Booking Submitted');
    assert(subCard.sections[0].widgets[0].textParagraph.text.includes('PRJ-01: Microbio Fermentation'));
    assert(subCard.sections[0].widgets[3].buttonList.buttons[0].onClick.openLink.url.includes('bookingId=t.tab123'));

    // 2. Student Edit -> Google Chat Space card + Student email ONLY (no TALT email)
    const editRes = envStu.sandbox.apiStudentUpdateBooking({
      rowNum: 2,
      bookingId: String(envStu.sheetsData.Queue[1][0]),
      equipment: [{ fromLab: 'Yes', name: '[Prep] Autoclave', qty: 1 }],
      chemicals: [],
      procedure: 'Updated sterilization procedure',
      wasteDisposal: 'Autoclave then sink',
      notes: 'Edited note'
    });
    assert.strictEqual(editRes.ok, true, editRes.message);
    assert.strictEqual(envStu.sentGmail.length, 1, 'Student edit sends diff email to student team');
    const editMail = envStu.sentGmail[0];
    assert(!editMail.to.includes('talt.muids@mahidol.ac.th'), 'TALT email must NOT receive student edit emails');
    assert(!editMail.to.includes('nattapat.poo@mahidol.ac.th'), 'Staff supervisor must NOT receive student edit email');
    assert(editMail.body.includes('Changed from:') && editMail.body.includes('Procedure'), 'Student edit email shows field labels & diffs');
    assert(!editMail.body.includes('undefined'), 'Must never render undefined field labels');
    assert(editMail.opts.htmlBody.includes('bookingId=t.tab123') && !editMail.opts.htmlBody.includes('docs.google.com/document'), 'Student edit wrapped URL points to portal booking card');
    assert.strictEqual(envStu.sentChats.length, 2, 'Student edit posts to Google Chat Space');
    assert.strictEqual(envStu.sentChats[1].payload.cardsV2[0].card.header.title, '✏️ Booking Updated');

    // 3. Student Cancel -> Google Chat Space card + Student email ONLY (no TALT email)
    const cancelRes = envStu.sandbox.apiStudentCancelBooking({ rowNum: 2, bookingId: String(envStu.sheetsData.Queue[1][0]), reason: 'Schedule conflict' });
    assert.strictEqual(cancelRes.ok, true, cancelRes.message);
    assert.strictEqual(envStu.sheetsData.Queue[1][11], 'REJECTED');
    assert.strictEqual(envStu.sentGmail.length, 2, 'Student cancel notifies student only');
    const cancelMail = envStu.sentGmail[1];
    assert(!cancelMail.to.includes('talt.muids@mahidol.ac.th'), 'TALT email must NOT receive student cancel emails');
    assert(cancelMail.opts.htmlBody.includes('bookingId=t.tab123') && !cancelMail.opts.htmlBody.includes('docs.google.com/document'), 'Student cancel wrapped URL points to portal booking card');
    assert.strictEqual(envStu.sentChats.length, 3, 'Student cancel posts to Google Chat Space');
    assert.strictEqual(envStu.sentChats[2].payload.cardsV2[0].card.header.title, '🚫 Booking Cancelled');

    // 4. Staff Room Block & Webhook RBAC -> Google Chat Space card
    const envStaff = loadGasEnv({ activeUserEmail: 'nattapat.poo@mahidol.ac.th' });
    const blkRes = envStaff.sandbox.apiBlockLabClassSlots({
      classTitle: 'AP Chem Lab',
      labRoom: 'Chem Lab 2',
      slots: [{ date: '2026-11-27', period: 'P4' }]
    });
    assert.strictEqual(blkRes.ok, true, blkRes.message);
    assert.strictEqual(envStaff.sentChats.length, 1, 'Room block posts to Google Chat Space');
    const blkCard = envStaff.sentChats[0].payload.cardsV2[0].card;
    assert.strictEqual(blkCard.header.title, '🔒 Lab Class Blocked');
    assert(blkCard.sections[0].widgets[0].textParagraph.text.includes('AP Chem Lab'));
    assert(blkCard.sections[0].widgets[1].textParagraph.text.includes('Chem Lab 2'));
    assert(blkCard.sections[0].widgets[3].buttonList.buttons[0].onClick.openLink.url.includes('https://script.google.com/'));

    assert.strictEqual(typeof envStaff.sandbox.apiAdminSaveGChatWebhook, 'undefined', 'Dead apiAdminSaveGChatWebhook RPC must be removed');
    envStaff.sandbox.PropertiesService.getScriptProperties().setProperty('GCHAT_TALT_WEBHOOK_URL', 'https://chat.googleapis.com/v1/spaces/NEWSPACE/messages?key=k&token=t');
    const pingRes = envStaff.sandbox.apiAdminTestGChatWebhook();
    assert.strictEqual(pingRes.ok, true, pingRes.message);
    assert.strictEqual(envStaff.sentChats[1].url, 'https://chat.googleapis.com/v1/spaces/NEWSPACE/messages?key=k&token=t');
  });

  test('TC-V324A-01', 'Unlimited & uncounted consumables/chemicals skip stock deduction while numeric 0 stays out-of-stock', () => {
    const env = loadGasEnv();
    env.sheetsData.Inventory.push(
      ['Equipment', 'Disposable Dropper', 'Consumable', 'Unlimited', 'pcs', 'Non-counting'],
      ['Equipment', 'Filter Paper', 'Consumable', 'N/A', 'sheet', ''],
      ['Equipment', 'Broken Centrifuge', 'Device', 0, 'unit', 'Out of order'],
      ['Chemical', 'Hydrochloric Acid (HCl)', 'Liquid', '', 'mL', 'Uncounted chemical'],
      ['Chemical', 'Sodium Hydroxide (NaOH)', 'Solid', '-', 'g', 'Uncounted solid']
    );

    const list = env.sandbox.getLabInventoryList_();
    const dropper = list.find(i => i.name === 'Disposable Dropper');
    const paper = list.find(i => i.name === 'Filter Paper');
    const broken = list.find(i => i.name === 'Broken Centrifuge');
    const hcl = list.find(i => i.name === 'Hydrochloric Acid (HCl)');
    assert.strictEqual(dropper.isUnlimited, true);
    assert.strictEqual(dropper.totalStock, 'Unlimited');
    assert.strictEqual(paper.isUnlimited, true);
    assert.strictEqual(hcl.isUnlimited, true);
    assert.strictEqual(broken.isUnlimited, false);
    assert.strictEqual(broken.totalStock, 0);

    // Existing booking + another request must keep Unlimited items at 'Unlimited' while deducting counted items
    env.sandbox.assertStockAvailable_(
      '2026-11-27',
      'P6',
      [{ fromLab: 'Yes', name: 'Disposable Dropper', qty: 500 }, { fromLab: 'Yes', name: 'Filter Paper', qty: 20 }],
      [{ fromLab: 'Yes', name: 'Hydrochloric Acid (HCl)', state: 'Liquid', concentration: '1M', qty: 250, unit: 'mL' }]
    );
    const slotStock = env.sandbox.getAvailableStockForSlot_('2026-11-27', 'P6');
    assert.strictEqual(slotStock['Disposable Dropper'], 'Unlimited');
    assert.strictEqual(slotStock['Hydrochloric Acid (HCl)'], 'Unlimited');
    assert.strictEqual(slotStock['Beaker 100mL'], 8, 'Counted Beaker 100mL still deducts held Queue row');

    // Out-of-stock numeric 0 must still fail
    assert.throws(
      () => env.sandbox.assertStockAvailable_('2026-11-27', 'P6', [{ fromLab: 'Yes', name: 'Broken Centrifuge', qty: 1 }], []),
      /สต็อกไม่เพียงพอ/,
      'Numeric 0 item must remain blocked'
    );
    // Invalid qty <= 0 on Unlimited item must still fail
    assert.throws(
      () => env.sandbox.assertStockAvailable_('2026-11-27', 'P6', [{ fromLab: 'Yes', name: 'Disposable Dropper', qty: 0 }], []),
      /VALIDATION_ERROR/,
      'Quantity <= 0 must still fail on Unlimited items'
    );

    // Client picker renders (Unlimited) cleanly
    const cvm = makeClientVm();
    cvm.setAppData({ inventory: list, activeBookings: [], pendingQueue: [] });
    const optsHtml = cvm.clientCtx.buildInventoryPickerOptions('Equipment');
    assert(optsHtml.includes('Disposable Dropper (Unlimited)'), 'Picker must show (Unlimited) label');
    assert(!optsHtml.includes('Unlimited undefined'), 'Must not include undefined unit');
  });

  test('TC-V324B-01', 'Client UI: Unlimited stock hint clears max, Student Edit pre-fills form, Approve blocks Pending items, ?bookingId= deep-links', () => {
    const cvm = makeClientVm();
    const alerts = [];
    cvm.clientCtx.alert = (m) => alerts.push(String(m));

    // 1. updateRowStockHint shows Unlimited and removes qtyInput.max
    const qtyInput = { max: '5', removeAttribute: function (k) { if (k === 'max') delete this.max; } };
    const hintEl = { innerText: '' };
    const fakeRow = {
      closest: (sel) => (sel === '#equipBody' ? {} : null),
      querySelector: (sel) => {
        if (sel === '.stock-hint') return hintEl;
        if (sel === '.eq-from') return { value: 'Yes' };
        if (sel === '.eq-qty') return qtyInput;
        if (sel === '.eq-name') return { value: 'Disposable Dropper' };
        return null;
      }
    };
    const fakeInput = { value: 'Disposable Dropper', closest: () => fakeRow };
    vm.runInContext(`LIVE_STOCK = { 'Disposable Dropper': 'Unlimited' };`, cvm.clientCtx);
    cvm.clientCtx.updateRowStockHint(fakeInput);
    assert(hintEl.innerText.includes('Unlimited'), 'Stock hint must display Unlimited');
    assert.strictEqual(qtyInput.max, undefined, 'Unlimited stock must remove max attribute on qty input');

    // 2. openStudentEditFromSlot pre-fills form fields and disables project/date/period selectors
    cvm.setAppData({
      isStaff: false,
      projects: [{ projectId: 'PRJ-01', name: 'Microbio Fermentation', grade: 'G11', members: 'Alice', teacher: 'Dr. A', emails: 'a@m' }],
      dateMetaMap: { '2026-11-27': { dayType: 'B', bellSchedule: 'Regular', periods: ['P4', 'P6', 'P8'] } },
      bookableDates: ['2026-11-27'],
      taltBookableDates: ['2026-11-27'],
      inventory: []
    });
    vm.runInContext(`
      window.SLOT_DETAIL_CURRENT = {
        rowNum: 5,
        bookingId: 't.edit1',
        date: '2026-11-27',
        period: 'P6',
        projectName: 'PRJ-01: Microbio Fermentation',
        equipment: [{ fromLab: 'No', name: 'Timer', qty: 1 }],
        chemicals: [],
        procedure: 'Pre-filled step 1',
        wasteDisposal: 'Pre-filled sink',
        notes: 'Pre-filled note'
      };
      openStudentEditFromSlot(5);
    `, cvm.clientCtx);
    assert.strictEqual(cvm.elements['studentEditBanner'].classList.contains('hidden'), false, 'Student edit banner must become visible');
    assert.strictEqual(cvm.elements['procedureField'].value, 'Pre-filled step 1');
    assert(cvm.elements['wasteBody'].children.length >= 1 && cvm.elements['wasteBody'].children[0].innerHTML.includes('Pre-filled sink'));
    assert.strictEqual(cvm.elements['notesField'].value, 'Pre-filled note');
    assert.strictEqual(cvm.elements['projectSelect'].disabled, true);
    assert.strictEqual(cvm.elements['dateSelect'].disabled, true);
    assert.strictEqual(cvm.elements['periodSelect'].disabled, true);

    // 3. submitReviewDecision blocks APPROVED when any item approval select is still Pending
    const pendingSel = {
      value: 'Pending',
      focused: false,
      classList: { _s: new Set(), add: function (c) { this._s.add(c); }, remove: function (c) { this._s.delete(c); } },
      focus: function () { this.focused = true; }
    };
    const origQsa = cvm.clientCtx.document.querySelectorAll;
    const origQs = cvm.clientCtx.document.querySelector;
    cvm.clientCtx.document.querySelector = (sel) => {
      if (sel === '#revRoomRadios input[name="revRoom"]:checked') return { value: 'Chem Lab 2' };
      if (sel === '#revSupRadios input[name="revSupRadio"]:checked') return { value: 'Mr.Mek' };
      return origQs(sel);
    };
    cvm.clientCtx.document.querySelectorAll = (sel) => {
      if (sel.includes('.rev-item-approval')) return [pendingSel];
      return origQsa(sel);
    };
    vm.runInContext(`APP_DATA.isStaff = true; APP_DATA.isTalt = true; SIMULATE_STUDENT = false; REVIEW_CURRENT_ITEM = { rowNum: 2, equipment: [], chemicals: [] }; APPROVAL_IN_FLIGHT = false;`, cvm.clientCtx);
    cvm.clientCtx.submitReviewDecision('APPROVED', false);
    assert.strictEqual(cvm.elements['appDialogModal'].classList.contains('hidden'), false, 'In-app dialog modal must open when Pending items remain');
    assert(cvm.elements['appDialogBody'].innerText.includes('Pending'), 'Approving with Pending items must show Pending warning dialog');
    cvm.clientCtx.resolveAppDialog(true);
    assert.strictEqual(pendingSel.classList._s.has('input-invalid'), true, 'Pending select must be marked input-invalid');
    assert.strictEqual(pendingSel.focused, true, 'First Pending select must receive focus');

    // 4. Deep-link ?bookingId= opens Review Modal for Staff+PENDING vs Slot Detail Modal otherwise
    cvm.clientCtx.document.querySelectorAll = origQsa;
    cvm.clientCtx.document.querySelector = origQs;
    let openedReviewRow = null;
    let openedSlotBookingId = null;
    cvm.clientCtx.openReviewBookingModal = (r) => { openedReviewRow = r; };
    cvm.clientCtx.openSlotDetailModal = (b) => { openedSlotBookingId = b.bookingId; };
    const initMetaEl = cvm.clientCtx.document.getElementById('appInitMeta');
    initMetaEl.getAttribute = (k) => (k === 'data-booking-id' ? 't.deep1' : '');
    initMetaEl.setAttribute = () => {};
    cvm.clientCtx.initForm({
      isStaff: true,
      userRoleLabel: 'Admin',
      appVersion: 'v3.2.4c',
      projects: [],
      inventory: [],
      rooms: [],
      supervisors: [],
      dateMetaMap: {},
      allQueueRecords: [{ rowNum: 9, bookingId: 't.deep1', status: 'PENDING', projectName: 'PRJ-01: Test', date: '2026-11-27', period: 'P6', members: 'Alice' }],
      pendingQueue: [{ rowNum: 9, bookingId: 't.deep1', status: 'PENDING', projectName: 'PRJ-01: Test', date: '2026-11-27', period: 'P6', members: 'Alice' }],
      activeBookings: [],
      myBookings: [],
      auditLogs: []
    });
    assert.strictEqual(openedReviewRow, 9, 'Staff deep-link on PENDING booking must open Review Booking Modal');

    initMetaEl.getAttribute = (k) => (k === 'data-booking-id' ? 't.deep2' : '');
    cvm.clientCtx.initForm({
      isStaff: false,
      userRoleLabel: 'Student',
      appVersion: 'v3.2.4c',
      projects: [],
      inventory: [],
      rooms: [],
      supervisors: [],
      dateMetaMap: {},
      allQueueRecords: [],
      pendingQueue: [],
      activeBookings: [],
      myBookings: [{ rowNum: 10, bookingId: 't.deep2', status: 'APPROVED', projectName: 'PRJ-01: Test', date: '2026-11-27', period: 'P6', members: 'Alice' }],
      auditLogs: []
    });
    assert.strictEqual(openedSlotBookingId, 't.deep2', 'Student deep-link must open Slot Detail Modal');
  });

  test('TC-V330A-01', 'v3.3.0a Backend!TutorialStatus persistence, RBAC guards, Stats logging & reset preservation', () => {
    const envStu = loadGasEnv({ activeUserEmail: 'student1@student.mahidol.edu' });
    const initStu = envStu.sandbox.apiGetInitialAppData();
    assert.strictEqual(initStu.ok, true, initStu.message);
    assert(envStu.sheetsData.TutorialStatus, 'Backend!TutorialStatus must be lazily created');
    assert.strictEqual(initStu.data.tutorialStatus.studentDone, false);
    assert.strictEqual(initStu.data.tutorialStatus.teacherDone, false);
    assert.strictEqual(initStu.data.tutorialStatus.staffDone, false);

    // Student cannot mark Staff or Teacher tutorial tracks
    const staffSpoof = envStu.sandbox.apiMarkTutorialStatus({ track: 'staff', action: 'COMPLETED' });
    assert.strictEqual(staffSpoof.ok, false);
    assert(staffSpoof.message.includes('AUTH_DENIED'), 'Student blocked from marking staff track');

    const teacherSpoof = envStu.sandbox.apiMarkTutorialStatus({ track: 'teacher', action: 'COMPLETED' });
    assert.strictEqual(teacherSpoof.ok, false);
    assert(teacherSpoof.message.includes('AUTH_DENIED'), 'Student blocked from marking teacher track');

    // Student completes student track -> persists across subsequent init reads & Stats logs
    const markStu = envStu.sandbox.apiMarkTutorialStatus({ track: 'student', action: 'COMPLETED' });
    assert.strictEqual(markStu.ok, true, markStu.message);
    assert.strictEqual(markStu.data.studentDone, true);
    assert.strictEqual(markStu.data.staffDone, false);

    const initStuAfter = envStu.sandbox.apiGetInitialAppData();
    assert.strictEqual(initStuAfter.data.tutorialStatus.studentDone, true, 'Server must remember completed student tutorial');
    assert(envStu.sheetsData.Stats.some(r => r[3] === 'TUTORIAL_COMPLETED'), 'Stats records TUTORIAL_COMPLETED event');

    // Staff marks staff track cleanly & can RESET own tracks
    const envStaff = loadGasEnv({ activeUserEmail: 'nattapat.poo@mahidol.ac.th' });
    const markStaff = envStaff.sandbox.apiMarkTutorialStatus({ track: 'staff', action: 'COMPLETED' });
    assert.strictEqual(markStaff.ok, true, markStaff.message);
    assert.strictEqual(markStaff.data.staffDone, true);
    assert.strictEqual(markStaff.data.studentDone, false);

    // Skipping keeps flag true; RESET clears it cleanly
    const resetRes = envStaff.sandbox.apiMarkTutorialStatus({ track: 'all', action: 'RESET' });
    assert.strictEqual(resetRes.ok, true);
    assert.strictEqual(resetRes.data.studentDone, false);
    assert.strictEqual(resetRes.data.teacherDone, false);
    assert.strictEqual(resetRes.data.staffDone, false);
  });

  test('TC-V330A-02', 'v3.3.0a Client UI: Circled-? trigger, pixel-locked HUD, Student/Staff tracks & auto-launch suppression', () => {
    const headerHtml = fs.readFileSync(path.join(appDir, 'Header.html'), 'utf8');
    const modalsHtml = fs.readFileSync(path.join(appDir, 'Modals.html'), 'utf8');
    const stylesCss = fs.readFileSync(path.join(appDir, 'Styles.html'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(appDir, 'Index.html'), 'utf8');

    assert(headerHtml.includes('id="btnOnboardingGuide"') && headerHtml.includes('tutorial-help-btn'), 'Header must render circled ? button');
    assert(modalsHtml.includes('id="onboarding-tutorial-overlay"') && modalsHtml.includes('id="tutorial-hud-card"'), 'Modals must include spotlight overlay and HUD');
    assert(modalsHtml.includes('id="resetTutorialBtn"') && modalsHtml.includes('resetMyTutorialFromStealth()'), 'Stealth Admin Gateway must include tutorial reset button');
    assert(stylesCss.includes('.tutorial-hud-footer') && stylesCss.includes('flex-shrink: 0'), 'HUD footer must be position-locked');
    assert(stylesCss.includes('.tutorial-help-btn') && stylesCss.includes('border-radius: 9999px'), 'Help button must be circular');
    assert(indexHtml.includes("include_('Script_Tutorial')"), 'Index.html must include Script_Tutorial');

    const cvm = makeClientVm();
    ['slotDetailModal', 'reviewBookingModal', 'editBookingModal', 'bookingResultModal', 'stealthAdminModal', 'onboarding-tutorial-overlay'].forEach(id => {
      cvm.makeEl(id).classList.add('hidden');
    });
    const targetStub = cvm.makeEl('mockTarget', {
      getBoundingClientRect: () => ({ top: 120, left: 40, bottom: 260, width: 500, height: 140 }),
      scrollIntoView: () => {}
    });
    const origQs = cvm.clientCtx.document.querySelector;
    cvm.clientCtx.document.querySelector = (sel) => {
      if (sel && sel.startsWith('#')) return targetStub;
      return origQs(sel);
    };

    // 1. First-time Student -> auto-launches student track, Finish persists locally & via apiMarkTutorialStatus, second boot stays silent
    cvm.clientCtx.initForm({
      isStaff: false,
      userEmail: 'student_new@student.mahidol.ac.th',
      userRoleLabel: 'Student',
      appVersion: 'v3.3.0a',
      tutorialStatus: { studentDone: false, teacherDone: false, staffDone: false },
      projects: [{ projectId: 'G10-01', name: 'Demo', grade: 'G10', allowedLunch: 'P6' }],
      inventory: [],
      rooms: ['Chem Lab 2'],
      supervisors: [],
      dateMetaMap: {},
      allSchoolDates: [],
      sortedDates: [],
      activeBookings: [],
      myBookings: [],
      allQueueRecords: [],
      pendingQueue: [],
      auditLogs: []
    });
    assert.strictEqual(cvm.clientCtx.TUTORIAL_STATE.isActive, true, 'First-time user must auto-start tutorial');
    assert.strictEqual(cvm.clientCtx.TUTORIAL_STATE.track, 'student');
    assert.strictEqual(cvm.clientCtx.TUTORIAL_STATE.steps.length, 7, 'Student track includes all 7 steps when registered');

    // Step to end & Finish
    for (let i = 0; i < 7; i++) cvm.clientCtx.nextTutorialStep();
    assert.strictEqual(cvm.clientCtx.TUTORIAL_STATE.isActive, false, 'Completing last step closes tutorial');
    assert(cvm.rpcCalls.some(c => c.method === 'apiMarkTutorialStatus' && c.args[0].track === 'student' && c.args[0].action === 'COMPLETED'),
      'Finish must persist student tutorial completion to backend');
    assert.strictEqual(cvm.clientCtx.hasCompletedTutorial('student'), true);

    // Next boot with studentDone: true -> does NOT auto-launch
    cvm.clientCtx.initForm({
      isStaff: false,
      userEmail: 'student_new@student.mahidol.ac.th',
      userRoleLabel: 'Student',
      appVersion: 'v3.3.0a',
      tutorialStatus: { studentDone: true, teacherDone: false, staffDone: false },
      projects: [{ projectId: 'G10-01', name: 'Demo', grade: 'G10', allowedLunch: 'P6' }],
      inventory: [],
      rooms: ['Chem Lab 2'],
      supervisors: [],
      dateMetaMap: {},
      allSchoolDates: [],
      sortedDates: [],
      activeBookings: [],
      myBookings: [],
      allQueueRecords: [],
      pendingQueue: [],
      auditLogs: []
    });
    assert.strictEqual(cvm.clientCtx.TUTORIAL_STATE.isActive, false, 'Returning completed user must not auto-start tutorial');

    // Manual '?' click replays Student tour; Close/Skip completes cleanly
    cvm.clientCtx.startGuidedTutorial({ manual: true });
    assert.strictEqual(cvm.clientCtx.TUTORIAL_STATE.isActive, true);
    cvm.clientCtx.closeGuidedTutorial(true, 'SKIPPED');
    assert.strictEqual(cvm.clientCtx.TUTORIAL_STATE.isActive, false);

    // 2. Staff user gets 7-step Staff track, and SIMULATE_STUDENT switches '?' track to Student!
    cvm.clientCtx.initForm({
      isStaff: true,
      isTalt: true,
      userEmail: 'admin_new@mahidol.ac.th',
      userRoleLabel: 'Admin',
      appVersion: 'v3.3.0a',
      tutorialStatus: { studentDone: false, teacherDone: false, staffDone: false },
      projects: [{ projectId: 'G10-01', name: 'Demo', grade: 'G10', allowedLunch: 'P6' }],
      inventory: [],
      rooms: ['Chem Lab 2'],
      supervisors: [],
      dateMetaMap: {},
      allSchoolDates: [],
      sortedDates: [],
      activeBookings: [],
      myBookings: [],
      allQueueRecords: [],
      pendingQueue: [],
      auditLogs: []
    });
    assert.strictEqual(cvm.clientCtx.TUTORIAL_STATE.isActive, true);
    assert.strictEqual(cvm.clientCtx.TUTORIAL_STATE.track, 'staff');
    assert.strictEqual(cvm.clientCtx.TUTORIAL_STATE.steps.length, 9, 'Staff track must have 9 staff workflow steps');
    cvm.clientCtx.closeGuidedTutorial(true, 'SKIPPED');

    vm.runInContext('SIMULATE_STUDENT = true; applyRoleUIState();', cvm.clientCtx);
    cvm.clientCtx.startGuidedTutorial({ manual: true });
    assert.strictEqual(cvm.clientCtx.TUTORIAL_STATE.track, 'student', 'Clicking ? while Viewing as Student must launch Student track');
    cvm.clientCtx.closeGuidedTutorial(false);
  });

  const failed = results.filter(r => !r.passed);
  console.log(`\nv3.2.0a Features Summary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) process.exit(1);
})();
