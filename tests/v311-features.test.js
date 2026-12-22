/**
 * gworkspace-qa-suite: v3.1.1a Feature Verification Suite (tests/v311-features.test.js)
 * Verifies:
 * - TC-V311-01: Supervisors Col D Title (Mr.Mek without space), conflict filter, Email CC & bracketless Teacher dropdown
 * - TC-V311-02: Unified "Thu, Nov-27" frontend & Doc dates, Daily View all-dates navigation, Schedule Col G/H validation removal
 * - TC-V311-03: tabId canonical student Booking ID (BLK- retained for lab class), compact badge HTML, Queue/Logs Booking Tab URL + Booking Tab menu migration
 * - TC-V311-04: GmailApp alias sending (talt.muids@mahidol.ac.th) with MailApp fallback & Lab Portal URL under email signature
 * - TC-V311-05: Isolated Dummy: Test pre-test cleanup using stored Tab URL (keeping Tab 1 Proposal Info), Wed P8 (30min) checkbox modal, Stealth PIN Enter key
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { loadAppScriptFiles, readCombinedClientScripts } = require('./helpers/gas-sandbox');

const ROOT_DIR = path.resolve(__dirname, '..');
const APP_SCRIPT_DIR = path.join(ROOT_DIR, 'App_Script');

function createV311Env(options = {}) {
  const activeEmail = options.activeEmail !== undefined ? options.activeEmail : 'nattapat.poo@mahidol.ac.th';
  const todayFixed = options.todayFixed || '2026-11-25';
  const gmailSent = [];
  const mailAppSent = [];
  const gmailShouldFail = Boolean(options.gmailShouldFail);
  const docsBatchCalls = [];
  const cacheStore = {};

  const scriptProps = {
    STUDENT_SHEET_ID: 'STUB_STUDENT',
    BACKEND_SHEET_ID: 'STUB_BACKEND',
    TEMPLATE_DOC_ID: '15t3zceeERnrByaNzc7v2ezr6_fO89ulsTu-4UdeCfy4',
    TEST_DOC_ID: '1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68',
    PROPOSAL_GENERATOR_SHEET_ID: 'STUB_PROP',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/STUB_DEV/dev',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '2026',
    SUPPORT_CONTACT_EMAIL: 'support@mahidol.ac.th'
  };

  function makeSheet(name, initialRows = []) {
    const rows = initialRows.map(r => [...r]);
    const validations = {};
    const clearedValidations = [];
    return {
      _rows: rows,
      _validations: validations,
      _clearedValidations: clearedValidations,
      getName: () => name,
      getLastRow: () => rows.length,
      getLastColumn: () => (rows[0] ? rows[0].length : 1),
      clear: () => { rows.length = 0; },
      deleteRow: (rIdx) => { rows.splice(rIdx - 1, 1); },
      setFrozenRows: function () { return this; },
      autoResizeColumns: function () { return this; },
      appendRow: function (r) { rows.push([...r]); return this; },
      getDataRange: () => ({ getValues: () => rows.map(r => [...r]) }),
      getRange: (rOrA1, c, nr, nc) => {
        if (typeof rOrA1 === 'string') {
          const m = rOrA1.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
          const colIdx = (col) => col.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
          return {
            setDataValidation: (rule) => { validations[rowOrA1From(rOrA1)] = rule; },
            clearDataValidations: () => { delete validations[rOrA1]; clearedValidations.push(rOrA1); },
            getValues: () => {
              if (!m) return [[]];
              const c1 = colIdx(m[1]), r1 = Number(m[2]) - 1, c2 = colIdx(m[3]), r2 = Math.min(rows.length - 1, Number(m[4]) - 1);
              const out = [];
              for (let r = r1; r <= r2; r++) out.push((rows[r] || []).slice(c1, c2 + 1));
              return out;
            }
          };
          function rowOrA1From(s) { return s; }
        }
        const r0 = rOrA1 - 1, c0 = c - 1, rc = nr || 1, cc = nc || 1;
        const obj = {
          getValues: () => {
            const out = [];
            for (let r = 0; r < rc; r++) {
              const row = [];
              for (let k = 0; k < cc; k++) row.push((rows[r0 + r] && rows[r0 + r][c0 + k]) ?? '');
              out.push(row);
            }
            return out;
          },
          setValues: (vals) => {
            for (let r = 0; r < vals.length; r++) {
              if (!rows[r0 + r]) rows[r0 + r] = [];
              for (let k = 0; k < vals[r].length; k++) rows[r0 + r][c0 + k] = vals[r][k];
            }
            return obj;
          },
          setValue: (v) => {
            if (!rows[r0]) rows[r0] = [];
            rows[r0][c0] = v;
            return obj;
          },
          clearContent: () => { rows.splice(r0, rc); return obj; },
          setDataValidation: (rule) => { validations[`R${rOrA1}C${c}`] = rule; return obj; },
          clearDataValidations: () => obj,
          setFontWeight: () => obj,
          setBackground: () => obj,
          setFontColor: () => obj,
          setNumberFormat: () => obj
        };
        return obj;
      }
    };
  }

  const studentSheets = {
    'Schedule': makeSheet('Schedule', [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-11-24', 'E', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-11-25', 'A', 'Wed', 'P8 (30min)', '', 'OPEN', '', '', ''],
      ['2026-11-26', 'B', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-11-27', 'C', 'Regular', 'P6', '', 'OPEN', '', '', '']
    ]),
    'Projects': makeSheet('Projects', [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['Dummy', 'Test', 'Mek, Mai', '1301', 'Mr.Turner', 'Approved', 'Science', 'student@student.mahidol.ac.th', 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit?tab=t.7dvdqppgj5gm'],
      ['G10-01', 'Real Enzyme Project', 'Alice', '1001', 'Ms.Fay', 'Approved', 'Bio', 'alice@student.mahidol.ac.th', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.init1']
    ]),
    'Supervisors': makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th', 'Mr.'],
      ['Mai', 'TA', 'mai@mahidol.ac.th', 'Ms.'],
      ['Fern', 'TA', 'fern@mahidol.ac.th', 'Ms.'],
      ['Kris', 'TA', 'kris@mahidol.ac.th', 'Mr.'],
      ['Win', 'LabTech', 'win@mahidol.ac.th', 'Mr.'],
      ['Fay', 'Teacher', 'fay@mahidol.ac.th', 'Ms.'],
      ['Turner', 'HoD', 'turner@mahidol.ac.th', 'Mr.']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes'],
      ['Equipment', 'Hotplate stirrer', 'Tool', 8, 'pcs', '']
    ])
  };

  const backendSheets = {
    'Config': makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.1.1a', 'STRING', 'Active version', '2026-11-25 19:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Lead days', '2026-11-25 19:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', 'Lead lock', '2026-11-25 19:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-11-25 19:00:00'],
      ['SENDER_ALIAS_EMAIL', 'talt.muids@mahidol.ac.th', 'STRING', 'Alias', '2026-11-25 19:00:00'],
      ['WEBAPP_EXEC_URL', options.execUrl !== undefined ? options.execUrl : 'https://script.google.com/macros/s/STUB_EXEC/exec', 'STRING', 'Exec URL', '2026-11-25 19:00:00'],
      ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Digest', '2026-11-25 19:00:00'],
      ['SUPERADMIN_EMAIL', 'nattapat.poo@mahidol.ac.th', 'STRING', 'SuperAdmin', '2026-11-25 19:00:00']
    ]),
    'Queue': makeSheet('Queue', options.initialQueueRows || [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Google Doc URL', 'Feedback']
    ]),
    'Logs': makeSheet('Logs', options.initialLogRows || [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Google Doc URL']
    ]),
    'Stats': makeSheet('Stats', [
      ['Timestamp', 'ActorEmail', 'Role', 'EventType', 'TargetView', 'Details']
    ])
  };

  function makeParagraph(initialText) {
    let text = initialText;
    const obj = {
      _type: 'PARAGRAPH',
      getType: () => 'PARAGRAPH',
      getText: () => text,
      setText: (v) => { text = String(v); },
      copy: () => makeParagraph(text),
      replaceText: (pat, repl) => { text = text.replace(new RegExp(pat, 'g'), String(repl).replace(/\$\$/g, '$')); },
      findText: (pat) => {
        const m = text.match(new RegExp(pat));
        return m ? { getElement: () => obj, getStartOffset: () => m.index, getEndOffsetInclusive: () => m.index + m[0].length - 1 } : null;
      },
      editAsText: () => obj,
      asText: () => obj,
      asParagraph: () => obj,
      getAttributes: () => ({}),
      setAttributes: () => {},
      insertText: (idx, str) => { text = text.slice(0, idx) + str + text.slice(idx); },
      deleteText: (s, e) => { text = text.slice(0, s) + text.slice(e + 1); }
    };
    return obj;
  }

  const docsStore = {
    '15t3zceeERnrByaNzc7v2ezr6_fO89ulsTu-4UdeCfy4': [
      { id: 't.tmpl', title: 'Booking Template', children: [
        makeParagraph('{{Tab Booking Title}}'),
        makeParagraph('Booking ID: {{Booking_ID}} | Status: {{Status}}'),
        makeParagraph('Booking Date & Period: {{Formatted_Date}} — {{Period}}'),
        makeParagraph('Assigned Lab Room: {{Lab_Room}}'),
        makeParagraph('Assigned Supervisor: {{Supervisor}} (Assigned by TALT upon approval)'),
        makeParagraph('{{Equipment_Table}}'),
        makeParagraph('{{Chemicals_Table}}'),
        makeParagraph('TALT Comments:'),
        makeParagraph('{{TALT_Comments}}')
      ], namedRanges: {} }
    ],
    '1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68': options.dummyDocTabs || [
      { id: 't.7dvdqppgj5gm', title: 'Proposal Info', children: [makeParagraph('Initial Proposal Info Tab')], namedRanges: {} }
    ],
    '1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1': [
      { id: 't.init1', title: 'Proposal Info', children: [makeParagraph('Real Project Proposal')], namedRanges: {} }
    ]
  };

  let tabCounter = 0;
  function wrapTab(tabRec) {
    const body = {
      getNumChildren: () => tabRec.children.length,
      getChild: (idx) => tabRec.children[idx],
      removeChild: (c) => { const idx = tabRec.children.indexOf(c); if (idx >= 0) tabRec.children.splice(idx, 1); },
      appendParagraph: (p) => tabRec.children.push(p),
      appendTable: (t) => tabRec.children.push(t),
      appendListItem: (l) => tabRec.children.push(l),
      getParagraphs: () => tabRec.children.filter(c => c._type === 'PARAGRAPH'),
      replaceText: (pat, repl) => tabRec.children.forEach(c => c._type === 'PARAGRAPH' && c.replaceText(pat, repl)),
      findText: (pat) => {
        for (const c of tabRec.children) { if (c._type === 'PARAGRAPH') { const f = c.findText(pat); if (f) return f; } }
        return null;
      }
    };
    return {
      getId: () => tabRec.id,
      getTitle: () => tabRec.title,
      asDocumentTab: () => ({ getBody: () => body })
    };
  }

  const RealDate = Date;
  function FakeDate(...args) {
    if (args.length === 0) return new RealDate(`${todayFixed}T07:05:00+07:00`);
    return new RealDate(...args);
  }
  FakeDate.now = () => new RealDate(`${todayFixed}T07:05:00+07:00`).getTime();
  FakeDate.UTC = RealDate.UTC;
  FakeDate.parse = RealDate.parse;
  FakeDate.prototype = RealDate.prototype;

  let uuidCounter = 0;
  const sandbox = {
    console, Date: FakeDate, Math, JSON, Set, Map, Array, Object, String, Number, RegExp, Error,
    Logger: { log: () => {} },
    Utilities: {
      sleep: () => {},
      formatDate: (d, tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
        }).formatToParts(dt).reduce((a, p) => { a[p.type] = p.value; return a; }, {});
        const mon = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', month: 'short' }).format(dt);
        const wk = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', weekday: 'short' }).format(dt);
        if (fmt === 'yyyy-MM-dd') return `${parts.year}-${parts.month}-${parts.day}`;
        if (fmt === 'yyyyMMdd-HHmmss') return `${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}${parts.second}`;
        if (fmt === 'MMM-dd') return `${mon}-${parts.day}`;
        if (fmt === 'EEE') return wk;
        return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
      },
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
        setProperties: (o) => Object.assign(scriptProps, o),
        deleteProperty: (k) => { delete scriptProps[k]; }
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    SpreadsheetApp: {
      openById: (id) => {
        if (id === 'STUB_STUDENT') return { getSheetByName: n => studentSheets[n] || null, insertSheet: n => (studentSheets[n] = makeSheet(n, [])) };
        if (id === 'STUB_BACKEND') return { getSheetByName: n => backendSheets[n] || null, insertSheet: n => (backendSheets[n] = makeSheet(n, [])) };
        throw new Error('Unknown SS: ' + id);
      },
      flush: () => {},
      newDataValidation: () => {
        const b = {
          _list: null,
          requireValueInList: (lst) => { b._list = lst; return b; },
          setAllowInvalid: () => b,
          build: () => ({ _list: b._list })
        };
        return b;
      },
      getUi: () => ({ createMenu: () => ({ addItem: () => ({ addToUi: () => {} }) }), alert: () => {} })
    },
    Docs: {
      Documents: {
        get: (docId) => ({
          tabs: (docsStore[docId] || []).map(t => ({
            tabProperties: { tabId: t.id, title: t.title },
            documentTab: { dropdownDefinitions: {}, body: { content: [] } }
          }))
        }),
        batchUpdate: (resource, docId) => {
          docsBatchCalls.push({ docId, requests: resource.requests });
          const req0 = resource.requests[0];
          if (req0 && req0.addDocumentTab) {
            const tabId = `t.tab${++tabCounter}`;
            docsStore[docId].push({ id: tabId, title: req0.addDocumentTab.tabProperties.title, children: [], namedRanges: {} });
            return { replies: [{ addDocumentTab: { tabProperties: { tabId } } }] };
          }
          if (req0 && req0.deleteTab) {
            resource.requests.forEach(r => {
              if (r.deleteTab && r.deleteTab.tabId) {
                docsStore[docId] = (docsStore[docId] || []).filter(t => t.id !== r.deleteTab.tabId);
              }
            });
            return { replies: [] };
          }
          return { replies: [] };
        }
      }
    },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'PARAGRAPH', TABLE: 'TABLE', LIST_ITEM: 'LIST_ITEM' },
      openById: (id) => ({
        getTabs: () => (docsStore[id] || []).map(wrapTab),
        getTab: (tid) => { const f = (docsStore[id] || []).find(t => t.id === tid); return f ? wrapTab(f) : null; },
        saveAndClose: () => {}
      })
    },
    Drive: { Permissions: { create: () => {} } },
    DriveApp: { getFileById: () => ({ getOwner: () => ({ getEmail: () => 'nattapat.poo@mahidol.ac.th' }), getEditors: () => [], addEditor: () => {} }) },
    GmailApp: {
      sendEmail: (to, subject, body, opts) => {
        if (gmailShouldFail) throw new Error('Invalid from alias');
        gmailSent.push({ to, subject, body, opts });
      }
    },
    MailApp: { sendEmail: (m) => mailAppSent.push(m) },
    HtmlService: { XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' } },
    ScriptApp: {
      WeekDay: { SATURDAY: 'SATURDAY' },
      getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/STUB_SVC/exec' }),
      getProjectTriggers: () => [],
      deleteTrigger: () => {},
      newTrigger: () => { const b = { forSpreadsheet: () => b, onEdit: () => b, timeBased: () => b, onWeekDay: () => b, everyDays: () => b, atHour: () => b, nearMinute: () => b, create: () => {} }; return b; }
    }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox, APP_SCRIPT_DIR);

  return { sandbox, studentSheets, backendSheets, docsStore, gmailSent, mailAppSent, docsBatchCalls };
}

function makeClientVm() {
  const { jsCode: clientJsCode } = readCombinedClientScripts(APP_SCRIPT_DIR);
  const modalsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Modals.html'), 'utf8');
  assert(clientJsCode);

  const docEls = {};
  const makeClassList = () => ({
    _set: new Set(['hidden']),
    add: function (...c) { c.forEach(x => this._set.add(x)); },
    remove: function (...c) { c.forEach(x => this._set.delete(x)); },
    toggle: function (c, force) {
      if (force === undefined) { if (this._set.has(c)) this._set.delete(c); else this._set.add(c); }
      else if (force) this._set.add(c); else this._set.delete(c);
    },
    contains: function (c) { return this._set.has(c); }
  });
  const makeEl = (id) => {
    if (!docEls[id]) {
      const el = {
        id, _value: '', _innerHTML: '', innerText: '', title: '', disabled: false, checked: false,
        options: [], children: [], style: {}, _selectedIndex: -1,
        get value() {
          if (this.options.length > 0 && this._selectedIndex >= 0 && this.options[this._selectedIndex]) {
            return this.options[this._selectedIndex].value;
          }
          return this._value;
        },
        set value(v) {
          this._value = String(v == null ? '' : v);
          const idx = this.options.findIndex(o => o.value === this._value);
          if (idx >= 0) this._selectedIndex = idx;
        },
        get selectedIndex() { return this._selectedIndex; },
        set selectedIndex(idx) {
          this._selectedIndex = Number(idx);
          if (this.options[this._selectedIndex]) this._value = this.options[this._selectedIndex].value;
        },
        get innerHTML() { return this._innerHTML; },
        set innerHTML(v) { this._innerHTML = String(v); if (v === '') { this.options = []; this.children = []; this._value = ''; this._selectedIndex = -1; } },
        setAttribute: () => {}, removeAttribute: () => {},
        appendChild: function (child) { this.children.push(child); return child; },
        add: function (opt) {
          this.options.push(opt); this.children.push(opt);
          if (this.options.length === 1 && !opt.disabled) { this._value = opt.value; this._selectedIndex = 0; }
        },
        querySelectorAll: () => [], querySelector: () => makeEl(`${id}_q`), addEventListener: () => {}
      };
      el.classList = makeClassList();
      docEls[id] = el;
    }
    return docEls[id];
  };
  let rpcSubmittedPayload = null;
  const alerts = [];
  const clientSandbox = {
    window: { scrollTo: () => {} },
    alert: (m) => alerts.push(m),
    document: {
      getElementById: makeEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: (tag) => makeEl(`dyn_${tag}_${Math.random()}`),
      addEventListener: () => {},
      removeEventListener: () => {}
    },
    Option: function (text, value) { return { text, value: value !== undefined ? value : text, disabled: false }; },
    google: {
      script: {
        run: {
          withSuccessHandler: function () { return this; },
          withFailureHandler: function () { return this; },
          apiGetAvailableStockForSlot: () => {},
          apiSubmitStudentBooking: (p) => { rpcSubmittedPayload = p; }
        }
      }
    },
    console, Date, Math, Array, Object, String, Number, Set, Promise,
    setTimeout: (fn) => { if (typeof fn === 'function') fn(); return 1; },
    clearTimeout: () => {}
  };
  vm.createContext(clientSandbox);
  vm.runInContext(clientJsCode, clientSandbox);
  return { clientSandbox, docEls, alerts, modalsHtml, getSubmittedPayload: () => rpcSubmittedPayload, resetSubmitted: () => { rpcSubmittedPayload = null; } };
}

function runV311Tests() {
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

  test('TC-V311-01', 'Supervisors Title column (Mr.Mek without space), conflict matching, Email CC & bracketless Teacher dropdown', () => {
    const env = createV311Env({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
    const init = env.sandbox.apiGetInitialAppData();
    assert.strictEqual(init.ok, true);
    const mekEntry = init.data.supervisors.find(s => s.name === 'Mek');
    const fayEntry = init.data.supervisors.find(s => s.name === 'Fay');
    const turnerEntry = init.data.supervisors.find(s => s.name === 'Turner');
    assert.strictEqual(mekEntry.displayName, 'Mr.Mek');
    assert.strictEqual(fayEntry.displayName, 'Ms.Fay');
    assert.strictEqual(turnerEntry.displayName, 'Mr.Turner');

    // Submit & approve with short or titled Teacher name -> stored with Title and CCs Teacher email
    const sub = env.sandbox.apiSubmitStudentBooking({
      projectId: 'Dummy', date: '2026-11-26', period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }],
      chemicals: [], procedure: 'Test', wasteDisposal: 'Sink'
    });
    assert.strictEqual(sub.ok, true);
    const dec = env.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: sub.data.bookingId,
      status: 'APPROVED',
      labRoom: 'Chem Lab 2',
      supervisor: 'Fay',
      feedback: '',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1, approval: 'Approved' }],
      chemicals: []
    });
    assert.strictEqual(dec.ok, true);
    assert.strictEqual(env.backendSheets.Queue._rows[1][10], 'Ms.Fay', 'Queue Supervisor column must normalize with Title');
    assert(env.gmailSent[0].to.includes('fay@mahidol.ac.th'), 'Must CC Teacher matching titled or short name');
    assert(env.gmailSent[0].body.includes('Supervisor: Ms.Fay'));

    // Client Approval Queue renders short TALT pills (saving titled values) & bracketless '-- Select Teacher --' dropdown
    const ui = makeClientVm();
    const refreshedInit = env.sandbox.apiGetInitialAppData();
    ui.clientSandbox.initForm(refreshedInit.data);
    vm.runInContext(`APP_DATA.pendingQueue = ${JSON.stringify([{
      rowNum: 2, bookingId: sub.data.bookingId, date: '2026-11-26', period: 'P6', projectName: 'Dummy: Test',
      members: 'Mek', labRoom: '', supervisor: 'Ms.Fay', status: 'PENDING', docUrl: sub.data.docUrl, feedback: ''
    }])};`, ui.clientSandbox);
    if (!ui.clientSandbox.document.querySelectorAll) ui.clientSandbox.document.querySelectorAll = () => [];
    ui.clientSandbox.renderApprovalQueue();
    const queueHtml = ui.docEls['approvalQueueBody'].children.map(tr => tr.innerHTML).join('\n');
    assert(queueHtml.includes('Review the booking form'), 'Approval Queue renders Review the booking form button');
    ui.clientSandbox.openReviewBookingModal(2);
    const supHtml = ui.docEls['revSupRadios'].innerHTML;
    const teacherHtml = ui.docEls['revSupTeacher'].innerHTML;
    assert(supHtml.includes('Fern') && supHtml.includes('Mek'), 'Radio pill labels stay short');
    assert(supHtml.includes('value="Mr.Mek"'), 'Selecting Mek pill submits Mr.Mek');
    assert(teacherHtml.includes('-- Select Teacher --') && !teacherHtml.includes('/ HoD'), 'Dropdown header removes / HoD');
    assert(teacherHtml.includes('Ms.Fay') && teacherHtml.includes('Mr.Turner'), 'Teachers render with Title and no brackets');
    assert(!teacherHtml.includes('(Teacher)') && !teacherHtml.includes('(HoD)'), 'No role brackets in dropdown');
  });

  test('TC-V311-02', 'Unified Thu, Nov-27 frontend dates, Daily View all-dates navigation & Schedule Col G/H validations removed', () => {
    const env = createV311Env({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
    const init = env.sandbox.apiGetInitialAppData();
    assert(init.data.allSchoolDates.includes('2026-11-24'), 'allSchoolDates must include past date for Daily View < navigation');
    assert.strictEqual(env.sandbox.formatBookingDisplayDate_('2026-11-27'), 'Fri, Nov-27');

    // applyDataValidations_ clears G2:H on Student!Schedule while preserving F2:F
    env.sandbox.applyDataValidations_();
    const sched = env.studentSheets.Schedule;
    assert(sched._validations['F2:F5'], 'Status validation F2:F must remain');
    assert(sched._clearedValidations.some(r => r.startsWith('G2:H')), 'Schedule cols G & H validations must be cleared');

    // Client UI Daily View navigation across allSchoolDates & Thu, Nov-27 formatting
    const ui = makeClientVm();
    ui.clientSandbox.initForm(init.data);
    const calOpts = ui.docEls['calDateFilter'].options.map(o => o.text);
    assert(calOpts[0].startsWith('Tue, Nov-24'), 'Past date must be available in Daily View dropdown with Thu, Nov-27 format');
    assert(calOpts.every(t => !/\(2026-/.test(t)), 'Must not append (YYYY-MM-DD) in dropdown');

    // Jump to Today lands on Wed, Nov-25, Prev steps back to Tue, Nov-24, Next steps to Thu, Nov-26
    ui.clientSandbox.jumpToDailyToday();
    assert.strictEqual(ui.docEls['calDateFilter'].value, '2026-11-25');
    ui.clientSandbox.navigateDailyDate(-1);
    assert.strictEqual(ui.docEls['calDateFilter'].value, '2026-11-24');
    ui.clientSandbox.navigateDailyDate(2);
    assert.strictEqual(ui.docEls['calDateFilter'].value, '2026-11-26');

    ui.clientSandbox.openSlotDetailModal({
      bookingId: 't.tab1', date: '2026-11-27', period: 'P6', projectName: 'Dummy: Test',
      status: 'PENDING', labRoom: '', supervisor: 'Mek', members: 'Mai', teacher: 'Mr.Turner',
      feedback: '', docUrl: 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit?tab=t.tab1'
    });
    const modalHtml = ui.docEls['modalBodyContent'].innerHTML;
    assert(modalHtml.includes('Fri, Nov-27 — P6') && !modalHtml.includes('(2026-11-27)'), 'Slot modal Date & Period must format as Fri, Nov-27');
    assert(modalHtml.includes('Mr.Mek'), 'Slot modal displays Supervisor with Title');
  });

  test('TC-V311-03', 'tabId canonical Booking ID (BLK- kept for Lab Class), Queue/Logs Booking Tab URL + Booking Tab menu migration', () => {
    const legacyEnv = createV311Env({
      activeEmail: 'nattapat.poo@mahidol.ac.th',
      initialQueueRows: [
        ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Google Doc URL', 'Feedback'],
        ['t.old1', '2026-11-25 10:00', '2026-11-26', 'P6', 'Dummy: Test', 'G10', 'Mek', 'a@b.c', 'Mr.Turner', '', '', 'PENDING', '[]', '[]', 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit?tab=t.old1', '']
      ],
      initialLogRows: [
        ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Google Doc URL'],
        ['2026-11-25 10:05', 'nattapat.poo@mahidol.ac.th', 't.old1', '2026-11-26', 'P6', 'Dummy: Test', 'APPROVED', 'Chem Lab 2', 'Mr.Mek', '', 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit?tab=t.old1']
      ]
    });

    legacyEnv.sandbox.menuRestructureSheets();
    const qHeaders = legacyEnv.backendSheets.Queue._rows[0];
    const lHeaders = legacyEnv.backendSheets.Logs._rows[0];
    assert.strictEqual(qHeaders[14], 'Booking Tab URL');
    assert.strictEqual(qHeaders[16], 'Booking Tab');
    assert.strictEqual(legacyEnv.backendSheets.Queue._rows[1][16], 'Thu P6, Nov-26');
    assert.strictEqual(lHeaders[10], 'Booking Tab URL');
    assert.strictEqual(lHeaders[11], 'Booking Tab');
    assert.strictEqual(legacyEnv.backendSheets.Logs._rows[1][11], 'Thu P6, Nov-26');
    assert.strictEqual(legacyEnv.studentSheets.Schedule._rows[0].length, 9, 'Student!Schedule must NOT gain any Tab URL column');

    // New student booking generates canonical BK-yyyyMMdd-xxxxxx Booking ID (decoupled from Doc tabId in v3.4.2) while Lab Class keeps BLK- ID
    const subRes = legacyEnv.sandbox.apiSubmitStudentBooking({
      projectId: 'Dummy', date: '2026-11-27', period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }],
      chemicals: [], procedure: 'Test', wasteDisposal: 'None'
    });
    assert.strictEqual(subRes.ok, true);
    assert(/^BK-\d{8}-[A-Z0-9]{6}$/.test(subRes.data.bookingId), 'Student Booking ID must match BK-yyyyMMdd-xxxxxx');
    legacyEnv.sandbox.drainOutbox();
    assert(String(legacyEnv.backendSheets.Queue._rows[2][14] || '').includes('?tab=t.tab'), 'Created Google Doc tabId must be preserved in Queue after Outbox drain');
    assert.strictEqual(legacyEnv.backendSheets.Queue._rows[2][0], subRes.data.bookingId);
    assert.strictEqual(legacyEnv.backendSheets.Queue._rows[2][16], 'Fri P6, Nov-27');

    const blkRes = legacyEnv.sandbox.apiBlockLabClassSlots({
      classTitle: 'Bio Lab', labRoom: 'Bio Lab 1', slots: [{ date: '2026-11-26', period: 'P4' }]
    });
    assert.strictEqual(blkRes.ok, true);
    assert(legacyEnv.backendSheets.Queue._rows[3][0].startsWith('BLK-'), 'Lab Class keeps generated BLK- ID');
  });

  test('TC-V311-04', 'GmailApp alias sending from talt.muids@mahidol.ac.th, MailApp fallback & Lab Portal below signature', () => {
    const env = createV311Env({ activeEmail: 'nattapat.poo@mahidol.ac.th', execUrl: 'https://script.google.com/macros/s/EXEC/exec' });
    const sub = env.sandbox.apiSubmitStudentBooking({
      projectId: 'Dummy', date: '2026-11-26', period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }],
      chemicals: [], procedure: 'Test', wasteDisposal: 'Sink'
    });
    assert.strictEqual(sub.ok, true);
    env.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: sub.data.bookingId,
      status: 'APPROVED',
      labRoom: 'Chem Lab 2',
      supervisor: 'Mek',
      feedback: '',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1, approval: 'Approved' }],
      chemicals: []
    });

    assert.strictEqual(env.gmailSent.length, 1, 'Should send via GmailApp when alias active');
    assert.strictEqual(env.mailAppSent.length, 0);
    assert.strictEqual(env.gmailSent[0].opts.from, 'talt.muids@mahidol.ac.th');
    assert(env.gmailSent[0].body.endsWith('Cheers,\nSciFair Lab Booking Portal (https://script.google.com/macros/s/EXEC/exec)'));

    // Digest also uses alias and places Lab Portal below signature (seed pending booking so digest isn't empty)
    env.sandbox.apiSubmitStudentBooking({
      projectId: 'Dummy', date: '2026-11-25', period: 'P8 (30min)',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }],
      chemicals: [], procedure: 'Digest test', wasteDisposal: 'Sink'
    });
    env.sandbox.sendDailyTaltDigest({ force: true });
    assert.strictEqual(env.gmailSent.length, 2);
    assert.strictEqual(env.gmailSent[1].to, 'talt.muids@mahidol.ac.th', 'Daily Digest must send only to TALT group alias');
    assert(env.gmailSent[1].subject.startsWith('[SciFairBooking] Daily Lab Digest:'));
    assert(env.gmailSent[1].body.startsWith('Hi us,'));
    assert(env.gmailSent[1].body.endsWith('Cheers,\nSciFair Lab Booking Portal (https://script.google.com/macros/s/EXEC/exec)'));
    assert(!env.gmailSent[1].body.split('Cheers,')[0].includes('Lab Portal:'));

    // Graceful MailApp fallback when GmailApp alias call throws
    const fbEnv = createV311Env({ activeEmail: 'nattapat.poo@mahidol.ac.th', gmailShouldFail: true });
    const fbSub = fbEnv.sandbox.apiSubmitStudentBooking({
      projectId: 'Dummy', date: '2026-11-26', period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }],
      chemicals: [], procedure: 'Test', wasteDisposal: 'Sink'
    });
    fbEnv.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: fbSub.data.bookingId,
      status: 'APPROVED',
      labRoom: 'Chem Lab 2',
      supervisor: 'Mek',
      feedback: '',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1, approval: 'Approved' }],
      chemicals: []
    });
    assert.strictEqual(fbEnv.gmailSent.length, 0);
    assert.strictEqual(fbEnv.mailAppSent.length, 1);
    assert.strictEqual(fbEnv.mailAppSent[0].replyTo, 'talt.muids@mahidol.ac.th');
  });

  test('TC-V311-05', 'Dummy Test cleanup removes stored tabs keeping Tab 1 Proposal Info, plus Wed P8 checkbox modal & PIN Enter listener', () => {
    const env = createV311Env({
      activeEmail: 'nattapat.poo@mahidol.ac.th',
      dummyDocTabs: [
        { id: 't.7dvdqppgj5gm', title: 'Proposal Info', children: [], namedRanges: {} },
        { id: 't.olddummy1', title: 'Thu P6, Nov-26', children: [], namedRanges: {} },
        { id: 't.olddummy2', title: 'Fri P6, Nov-27', children: [], namedRanges: {} }
      ],
      initialQueueRows: [
        ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab'],
        ['t.olddummy1', '2026-11-25 10:00', '2026-11-26', 'P6', 'Dummy: Test', 'G10', 'Mek', 's@m', 'Mr.Turner', '', '', 'PENDING', '[]', '[]', 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit?tab=t.olddummy1', '', 'Thu P6, Nov-26'],
        ['t.real1', '2026-11-25 10:00', '2026-11-26', 'P6', 'G10-01: Real Enzyme Project', 'G10', 'Alice', 'a@m', 'Ms.Fay', '', '', 'PENDING', '[]', '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.real1', '', 'Thu P6, Nov-26']
      ]
    });

    env.sandbox.PropertiesService.getScriptProperties().setProperty('ENABLE_DESTRUCTIVE_OPS', 'true');
    const cleanRes = env.sandbox.apiCleanupDummyTestData();
    assert.strictEqual(cleanRes.ok, true, cleanRes.message);
    assert.strictEqual(cleanRes.data.removedQueueRows, 1);
    assert.strictEqual(cleanRes.data.deletedTabsCount, 1);
    assert.strictEqual(cleanRes.data.preservedInitialTabId, 't.7dvdqppgj5gm');
    assert.strictEqual(env.backendSheets.Queue._rows.length, 2, 'Real student project row must stay intact');
    assert.strictEqual(env.docsStore['1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68'][0].id, 't.7dvdqppgj5gm', 'Initial Proposal Info tab must remain');

    // Non-staff blocked from apiCleanupDummyTestData
    const stuEnv = createV311Env({ activeEmail: 'student@student.mahidol.ac.th' });
    assert.strictEqual(stuEnv.sandbox.apiCleanupDummyTestData().ok, false);

    // Client Wed P8 (30min) checkbox modal gating + Modals.html Enter listener check
    const ui = makeClientVm();
    assert(ui.modalsHtml.includes("event.key==='Enter'") && ui.modalsHtml.includes('verifyStealthPin()'), 'Stealth PIN input must submit on Enter');
    assert(ui.modalsHtml.includes('wedP8ConfirmModal') && ui.modalsHtml.includes('wedP8AckCheck'), 'Wed P8 confirmation modal + checkbox must exist');

    vm.runInContext(`
      APP_DATA = {
        isStaff: true,
        projects: [{ projectId: 'Dummy', name: 'Test', grade: 'G10', members: 'Mek', emails: 'a@m', teacher: 'Mr.Turner', docUrl: 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit' }],
        dateMetaMap: { '2026-11-25': { dayType: 'A', bellSchedule: 'Wed', periods: ['P8 (30min)'] } }
      };
    `, ui.clientSandbox);
    ui.clientSandbox.document.getElementById('projectSelect').value = '0';
    ui.clientSandbox.document.getElementById('dateSelect').value = '2026-11-25';
    ui.clientSandbox.document.getElementById('periodSelect').value = 'P8 (30min)';
    ui.clientSandbox.document.getElementById('procedureField').value = 'Mix water and observe.';
    ui.clientSandbox.document.getElementById('wasteField').value = 'Sink with water';
    ui.clientSandbox.handleStudentSubmit({ preventDefault: () => {} });
    assert.strictEqual(ui.getSubmittedPayload(), null, 'Must block immediate submission for Wed P8 (30min)');
    assert.strictEqual(ui.docEls['wedP8ConfirmModal'].classList.contains('hidden'), false, 'Modal must open');
    assert.strictEqual(ui.docEls['wedP8ProceedBtn'].disabled, true, 'Proceed button must start disabled');

    // Attempt confirm before checking checkbox must do nothing
    ui.docEls['wedP8AckCheck'].checked = false;
    ui.clientSandbox.confirmWedP8AndSubmit();
    assert.strictEqual(ui.getSubmittedPayload(), null);

    // Check checkbox -> Proceed submits
    ui.docEls['wedP8AckCheck'].checked = true;
    ui.clientSandbox.toggleWedP8ProceedButton(true);
    assert.strictEqual(ui.docEls['wedP8ProceedBtn'].disabled, false);
    ui.clientSandbox.confirmWedP8AndSubmit();
    assert(ui.getSubmittedPayload() && ui.getSubmittedPayload().period === 'P8 (30min)');
  });

  const failed = results.filter(r => !r.passed);
  console.log(`v3.1.1a Features Summary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) process.exit(1);
}

runV311Tests();
