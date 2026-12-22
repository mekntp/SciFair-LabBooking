/**
 * gworkspace-qa-suite: v3.1.2a Feature Verification Suite (tests/v312-features.test.js)
 * Tests Gmail alias OAuth scope, multi-row Doc table cloning & optionProperties chips,
 * deleted table restoration on Edit, 5-column PENDING-only Approval Queue with sorted Teacher dropdown,
 * Booking Logs filters + inline Edit + diff-only email, Student Clarification workflow,
 * iPad googledocs:// smart opener, and concise Wed P8 modal.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { getServerFiles, readCombinedClientScripts } = require('./helpers/gas-sandbox');

const APP_SCRIPT_DIR = path.resolve(__dirname, '..', 'App_Script');
const SERVER_FILES = getServerFiles(APP_SCRIPT_DIR);

function makeV312TestEnv(options = {}) {
  const activeEmail = Object.prototype.hasOwnProperty.call(options, 'activeEmail')
    ? options.activeEmail
    : 'nattapat.poo@mahidol.ac.th';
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
    SUPPORT_CONTACT_EMAIL: 'support@mahidol.ac.th',
    GCHAT_TALT_WEBHOOK_URL: 'https://chat.googleapis.com/v1/spaces/STUBSPACE/messages?key=k&token=t'
  };
  const gmailSent = [];
  const mailAppSent = [];
  const docsBatchCalls = [];
  const chatSent = [];

  function makeSheet(name, initialRows) {
    const rows = initialRows.map(r => [...r]);
    const validations = {};
    const makeRangeApi = (rOrA1, c, nr, nc) => {
      if (typeof rOrA1 === 'string') {
        const m = rOrA1.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
        const colIdx = (col) => col.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        return {
          setDataValidation: (rule) => { validations[rOrA1] = rule; },
          clearDataValidations: () => { delete validations[rOrA1]; },
          getValues: () => {
            if (!m) return [[]];
            const c1 = colIdx(m[1]), r1 = Number(m[2]) - 1, c2 = colIdx(m[3]), r2 = Math.min(rows.length - 1, Number(m[4]) - 1);
            const out = [];
            for (let r = r1; r <= r2; r++) out.push((rows[r] || []).slice(c1, c2 + 1));
            return out;
          }
        };
      }
      const r0 = rOrA1 - 1, c0 = c - 1, rc = nr || 1, cc = nc || 1;
      const obj = {
        getValues: () => {
          const out = [];
          for (let i = 0; i < rc; i++) {
            const row = [];
            for (let j = 0; j < cc; j++) {
              const rr = rows[r0 + i];
              row.push(rr && rr[c0 + j] !== undefined ? rr[c0 + j] : '');
            }
            out.push(row);
          }
          return out;
        },
        setValues: (vals) => {
          for (let i = 0; i < vals.length; i++) {
            while (rows.length < r0 + i + 1) rows.push([]);
            for (let j = 0; j < vals[i].length; j++) {
              rows[r0 + i][c0 + j] = vals[i][j];
            }
          }
          return obj;
        },
        setValue: (v) => {
          while (rows.length < r0 + 1) rows.push([]);
          rows[r0][c0] = v;
          return obj;
        },
        clearContent: () => { rows.splice(r0, rc); return obj; },
        clearDataValidations: () => obj,
        setDataValidation: (rule) => { validations[`R${rOrA1}C${c}`] = rule; return obj; },
        setFontWeight: () => obj,
        setBackground: () => obj,
        setFontColor: () => obj,
        setNumberFormat: () => obj
      };
      return obj;
    };
    return {
      _rows: rows,
      _validations: validations,
      getName: () => name,
      getLastRow: () => rows.length,
      getLastColumn: () => rows.reduce((m, r) => Math.max(m, r.length), 0) || 1,
      setFrozenRows: function () { return this; },
      autoResizeColumns: function () { return this; },
      getDataRange: () => ({ getValues: () => rows.map(r => [...r]) }),
      getRange: makeRangeApi,
      appendRow: (row) => rows.push([...row]),
      deleteRow: (rIdx) => rows.splice(rIdx - 1, 1)
    };
  }

  const studentSheets = {
    'Schedule': makeSheet('Schedule', [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-11-25', 'A', 'Wed', 'P6', '', 'OPEN', '', '', ''],
      ['2026-11-25', 'A', 'Wed', 'P8 (30min)', '', 'OPEN', '', '', ''],
      ['2026-11-26', 'B', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-11-27', 'C', 'Regular', 'P6', '', 'OPEN', '', '', '']
    ]),
    'Projects': makeSheet('Projects', [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['Dummy', 'Test', 'Mek (Test)', '1001', 'Ms.Fay', 'Approved', 'Science', 'nattapat.poo@mahidol.ac.th', 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit?tab=t.7dvdqppgj5gm'],
      ['G10-01', 'Team Enzyme', 'Alice, Bob', '1001', 'Ms.Fay', 'Approved', 'Bio', 'student1@student.mahidol.ac.th', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.init1'],
      ['G11-01', 'Team Catalyst', 'Charlie', '1101', 'Mr.Turner', 'Approved', 'Chem', 'student2@student.mahidol.ac.th', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2/edit?tab=t.init2']
    ]),
    'Supervisors': makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th', 'Mr.'],
      ['Fern', 'TA', 'fern@mahidol.ac.th', 'Ms.'],
      ['Turner', 'HoD', 'turner@mahidol.ac.th', 'Mr.'],
      ['Fay', 'Teacher', 'fay@mahidol.ac.th', 'Ms.'],
      ['Bala', 'Teacher', 'bala@mahidol.ac.th', 'Mr.'],
      ['Dr.A', 'Teacher', 'dra@mahidol.ac.th', '']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes'],
      ['Equipment', 'Hotplate stirrer', 'Tool', 8, 'pcs', ''],
      ['Chemical', 'Ethanol', 'Liquid', 500, 'mL', '']
    ])
  };

  const backendSheets = {
    'Config': makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.3.0a', 'STRING', 'Active version', '2026-11-25 20:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Lead days', '2026-11-25 20:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', 'Lead lock', '2026-11-25 20:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-11-25 20:00:00'],
      ['SENDER_ALIAS_EMAIL', 'talt.muids@mahidol.ac.th', 'STRING', 'Alias', '2026-11-25 20:00:00'],
      ['WEBAPP_EXEC_URL', 'https://script.google.com/macros/s/STUB_EXEC/exec', 'STRING', 'Exec URL', '2026-11-25 20:00:00'],
      ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Digest', '2026-11-25 20:00:00'],
      ['SUPERADMIN_EMAIL', 'nattapat.poo@mahidol.ac.th', 'STRING', 'SuperAdmin', '2026-11-25 20:00:00']
    ]),
    'Queue': makeSheet('Queue', options.initialQueueRows || [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab']
    ]),
    'Logs': makeSheet('Logs', [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab']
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

  function makeTable(initialRows) {
    const rowsData = initialRows.map(r => [...r]);
    let removed = false;
    function wrapCell(rIdx, cIdx) {
      return {
        getText: () => String(rowsData[rIdx][cIdx] || ''),
        setText: (v) => { rowsData[rIdx][cIdx] = String(v == null ? '' : v); },
        replaceText: (pat, repl) => {
          const unescaped = String(repl).replace(/\$\$/g, '$');
          rowsData[rIdx][cIdx] = String(rowsData[rIdx][cIdx] || '').replace(new RegExp(pat, 'g'), unescaped);
        }
      };
    }
    function makeDetachedRow(cells) {
      return {
        _cells: [...cells],
        getNumCells: () => cells.length,
        getCell: (cIdx) => ({
          getText: () => String(cells[cIdx] || ''),
          setText: (v) => { cells[cIdx] = String(v == null ? '' : v); }
        }),
        copy: function () { return makeDetachedRow(this._cells); }
      };
    }
    function wrapRow(rIdx) {
      return {
        _cells: rowsData[rIdx],
        getNumCells: () => rowsData[rIdx].length,
        getCell: (cIdx) => wrapCell(rIdx, cIdx),
        copy: () => makeDetachedRow(rowsData[rIdx])
      };
    }
    const tObj = {
      _type: 'TABLE',
      _rows: rowsData,
      isRemoved: () => removed,
      getType: () => 'TABLE',
      asTable: () => tObj,
      copy: () => makeTable(rowsData),
      getNumRows: () => rowsData.length,
      getRow: (rIdx) => wrapRow(rIdx),
      appendTableRow: (clonedRow) => {
        const arr = (clonedRow && clonedRow._cells) ? clonedRow._cells : clonedRow;
        rowsData.push([...arr]);
        return wrapRow(rowsData.length - 1);
      },
      removeRow: (rIdx) => { rowsData.splice(rIdx, 1); },
      removeFromParent: () => { removed = true; },
      getText: () => rowsData.map(r => r.join(' ')).join('\n')
    };
    return tObj;
  }

  function makeTemplateChildren() {
    // Include dangling placeholder text in Approval cell to simulate pre-existing chip XML on rowTemplate
    return [
      makeParagraph('{{Tab Booking Title}}'),
      makeParagraph('Booking ID: {{Booking_ID}} | Status: {{Status}}'),
      makeParagraph('Project: {{Project}}'),
      makeParagraph('Booking Date & Period: {{Formatted_Date}} — {{Period}}'),
      makeParagraph('Assigned Lab Room: {{Lab_Room}}'),
      makeParagraph('Assigned Supervisor: {{Supervisor}} (Assigned by TALT upon approval)'),
      makeParagraph('Requesting Equipment:'),
      makeParagraph('{{Equipment_Table}}'),
      makeTable([
        ['Use from Labs?', 'Item Name (e.g., Beaker 100mL)', 'Quantity', 'Approval', 'Remark'],
        ['{{#Mat1.1}}', '{{#Mat1.2}}', '{{#Mat1.3}}', 'DANGLING_CHIP_XML', '']
      ]),
      makeParagraph('Requesting Chemicals:'),
      makeParagraph('{{Chemicals_Table}}'),
      makeTable([
        ['Use from Labs?', 'Chemical Name', 'State/Concentration', 'Quantity', 'Approval', 'Remark'],
        ['{{#Chem1.1}}', '{{#Chem1.2}}', '{{#Chem1.3}}', '{{#Chem1.4+Unit}}', 'DANGLING_CHIP_XML', '']
      ]),
      makeParagraph('TALT Comments:'),
      makeParagraph('{{TALT_Comments}}')
    ];
  }

  const docsStore = {
    '15t3zceeERnrByaNzc7v2ezr6_fO89ulsTu-4UdeCfy4': [
      { id: 't.tmpl', title: 'Booking Template', children: makeTemplateChildren(), namedRanges: {} }
    ],
    '1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68': [
      { id: 't.7dvdqppgj5gm', title: 'Proposal Info', children: [makeParagraph('Proposal')], namedRanges: {} }
    ],
    '1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1': [
      { id: 't.init1', title: 'Proposal Info', children: [makeParagraph('Proposal')], namedRanges: {} },
      {
        id: 't.clar1',
        title: 'Thu P6, Nov-26',
        children: [
          makeParagraph('Booking ID: t.clar1 | Status: NEEDS CLARIFICATION'),
          makeParagraph('Assigned Lab Room: Bio Lab 1'),
          makeParagraph('Assigned Supervisor: Ms.Fay'),
          makeParagraph('TALT Comments:'),
          makeParagraph('Need concentration')
        ],
        namedRanges: {}
      }
    ],
    '1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2': [
      { id: 't.init2', title: 'Proposal Info', children: [makeParagraph('Proposal')], namedRanges: {} }
    ]
  };

  let tabCounter = 0;
  function wrapTab(tabRec) {
    const activeChildren = () => tabRec.children.filter(c => !(c.isRemoved && c.isRemoved()));
    const body = {
      getNumChildren: () => activeChildren().length,
      getChild: (idx) => activeChildren()[idx],
      getChildIndex: (el) => activeChildren().indexOf(el),
      removeChild: (c) => { const idx = tabRec.children.indexOf(c); if (idx >= 0) tabRec.children.splice(idx, 1); },
      insertTable: (idx, tbl) => {
        const cloned = tbl.copy();
        tabRec.children.splice(idx, 0, cloned);
        return cloned;
      },
      appendParagraph: (p) => tabRec.children.push(p),
      appendTable: (t) => tabRec.children.push(t),
      appendListItem: (l) => tabRec.children.push(l),
      getParagraphs: () => tabRec.children.filter(c => c._type === 'PARAGRAPH'),
      getTables: () => tabRec.children.filter(c => c._type === 'TABLE' && !(c.isRemoved && c.isRemoved())),
      replaceText: (pat, repl) => tabRec.children.forEach(c => c._type === 'PARAGRAPH' && c.replaceText(pat, repl)),
      findText: (pat) => {
        for (const c of tabRec.children) { if (c._type === 'PARAGRAPH') { const f = c.findText(pat); if (f) return f; } }
        return null;
      }
    };
    const docTabObj = {
      getBody: () => body,
      newRange: () => {
        let elInfo = null;
        return {
          addElement: (el, s, e) => { elInfo = { el, s, e }; },
          build: () => elInfo
        };
      },
      addNamedRange: (name, built) => {
        if (!tabRec.namedRanges[name]) tabRec.namedRanges[name] = [];
        const nr = {
          _name: name,
          getRange: () => ({
            getRangeElements: () => built ? [{
              getElement: () => built.el,
              isPartial: () => true,
              getStartOffset: () => built.s,
              getEndOffsetInclusive: () => built.e
            }] : []
          }),
          remove: () => {
            tabRec.namedRanges[name] = (tabRec.namedRanges[name] || []).filter(x => x !== nr);
          }
        };
        tabRec.namedRanges[name].push(nr);
        return nr;
      },
      getNamedRanges: (name) => tabRec.namedRanges[name] || []
    };
    return {
      getId: () => tabRec.id,
      getTitle: () => tabRec.title,
      asDocumentTab: () => docTabObj
    };
  }

  function buildDocsRestBody(tabRec) {
    let cursor = 1;
    const content = [];
    (tabRec.children || []).forEach(c => {
      if (c._type === 'TABLE' && !c.isRemoved()) {
        const tableRows = c._rows.map((r) => ({
          tableCells: r.map((cellTxt) => {
            const pStart = cursor++;
            cursor++;
            return {
              content: [{
                startIndex: pStart,
                endIndex: pStart + 1,
                paragraph: {
                  elements: [{ startIndex: pStart, textRun: { content: String(cellTxt || '') + '\n' } }]
                }
              }]
            };
          })
        }));
        content.push({ table: { tableRows } });
      }
    });
    return { content };
  }

  const RealDate = Date;
  function FakeDate(...args) {
    if (args.length === 0) return new RealDate('2026-11-25T07:05:00+07:00');
    return new RealDate(...args);
  }
  FakeDate.now = () => new RealDate('2026-11-25T07:05:00+07:00').getTime();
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
      newDataValidation: () => { const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) }; return b; },
      getUi: () => ({ createMenu: () => ({ addItem: () => ({ addToUi: () => {} }) }), alert: () => {} })
    },
    Docs: {
      Documents: {
        get: (docId) => ({
          tabs: (docsStore[docId] || []).map(t => ({
            tabProperties: { tabId: t.id, title: t.title },
            documentTab: { dropdownDefinitions: {}, body: buildDocsRestBody(t) }
          }))
        }),
        batchUpdate: (resource, docId) => {
          docsBatchCalls.push({ docId, requests: resource.requests });
          const req0 = resource.requests[0];
          if (req0 && req0.addDocumentTab) {
            const tabId = `t.v312_${++tabCounter}`;
            docsStore[docId].push({ id: tabId, title: req0.addDocumentTab.tabProperties.title, children: [], namedRanges: {} });
            return { replies: [{ addDocumentTab: { tabProperties: { tabId } } }] };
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
        gmailSent.push({ to, subject, body, opts });
      }
    },
    UrlFetchApp: {
      fetch: (url, params) => {
        chatSent.push({ url, payload: JSON.parse((params && params.payload) || '{}') });
        return { getResponseCode: () => 200, getContentText: () => '{}' };
      }
    },
    MailApp: { sendEmail: (m) => mailAppSent.push(m) },
    HtmlService: { XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' } },
    ScriptApp: {
      WeekDay: { SATURDAY: 'SATURDAY' },
      getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/STUB_DEV/dev' }),
      getProjectTriggers: () => [],
      newTrigger: () => ({ timeBased: () => ({ atHour: () => ({ nearMinute: () => ({ onWeekDay: () => ({ create: () => {} }), everyDays: () => ({ create: () => {} }) }) }) }) })
    }
  };
  vm.createContext(sandbox);
  for (const file of SERVER_FILES) {
    const code = fs.readFileSync(path.join(APP_SCRIPT_DIR, file), 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  }
  return { sandbox, studentSheets, backendSheets, docsStore, docsBatchCalls, gmailSent, mailAppSent, chatSent };
}

function runV312Tests() {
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

  test('TC-V312-01', 'appsscript.json includes mail.google.com + script.send_mail (omits gmail.send) and APP_VERSION is semver', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(APP_SCRIPT_DIR, 'appsscript.json'), 'utf8'));
    const scopes = new Set(manifest.oauthScopes || []);
    assert(!scopes.has('https://www.googleapis.com/auth/gmail.send'), 'Redundant gmail.send scope must be omitted');
    assert(scopes.has('https://mail.google.com/'), 'Missing mail.google.com scope for Send-As alias');
    assert(scopes.has('https://www.googleapis.com/auth/script.send_mail'), 'Missing script.send_mail scope for MailApp fallback');
    const env = makeV312TestEnv();
    const cfgObj = vm.runInContext('ECOSYSTEM_CONFIG', env.sandbox);
    assert.match(cfgObj.APP_VERSION, /^v\d+\.\d+\.\d+[a-z]?$/);
    env.sandbox.sendDailyTaltDigest({ force: true });
  });

  test('TC-V312-02', 'Multi-row Doc table populates plain-text Pending/Bring own, skips REST chips, and Edit restores deleted table', () => {
    const env = makeV312TestEnv();
    const subRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'Dummy',
      date: '2026-11-26',
      period: 'P6',
      equipment: [
        { fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 },
        { fromLab: 'No. Bring your own', name: 'Timer', qty: 2 }
      ],
      chemicals: [],
      procedure: 'Boil water',
      wasteDisposal: 'Sink'
    });
    assert.strictEqual(subRes.ok, true, subRes.message);
    env.sandbox.drainOutbox();
    assert.strictEqual(env.chatSent.length, 1, 'Submission must post Google Chat Space card');
    const card = env.chatSent[0].payload.cardsV2[0].card;
    assert.strictEqual(card.header.title, '📥 Booking Submitted');
    assert(card.sections[0].widgets[0].textParagraph.text.includes('Dummy: Test'));
    assert(card.sections[0].widgets[1].textParagraph.text.includes('Mek (Test) | 1001'));
    assert(card.sections[0].widgets[3].buttonList.buttons[0].onClick.openLink.url.includes('bookingId='));
    assert.strictEqual(env.gmailSent.length, 0, 'Submission must send 0 emails to TALT');

    const newTab = env.docsStore['1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68'][1];
    const eqTable = newTab.children.find(c => c._type === 'TABLE' && !c.isRemoved() && c._rows[0][1].includes('Item Name'));
    assert(eqTable, 'Equipment table must exist');
    assert.strictEqual(eqTable._rows.length, 3, 'Must render header + ALL 2 cloned equipment rows (got ' + eqTable._rows.length + ')');
    assert.strictEqual(eqTable._rows[1][1], 'Hotplate stirrer');
    assert.strictEqual(eqTable._rows[1][3], 'Pending', 'Lab equipment row must render plain-text Pending');
    assert.strictEqual(eqTable._rows[2][1], 'Timer');
    assert.strictEqual(eqTable._rows[2][3], 'Bring own', 'Non-lab equipment row must render plain-text Bring own');

    const chTable = newTab.children.find(c => c._type === 'TABLE' && !c.isRemoved() && c._rows[0][1].includes('Chemical Name'));
    assert.strictEqual(chTable, undefined, 'Empty chemicals table must initially be deleted');
    assert(newTab.children.some(c => c._type === 'PARAGRAPH' && c.getText() === 'None requested'));

    // Verify Docs REST dropdown chip API is NOT invoked in v3.2.0a
    const chipBatch = (env.docsBatchCalls || []).find(c => c.requests && c.requests.some(r => r.insertDropdown));
    assert.strictEqual(chipBatch, undefined, 'v3.2.0a must not invoke Docs REST insertDropdown');

    // Now Edit the booking from Booking Logs adding a chemical -> restores Chemicals table from Master Template!
    const editRes = env.sandbox.apiUpdateBookingFromLog({
      rowNum: 2,
      bookingId: subRes.data.bookingId,
      status: 'APPROVED',
      labRoom: 'Chem Lab 2',
      supervisor: 'Mek',
      feedback: 'Added Ethanol',
      equipment: [
        { fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1, approval: 'Approved' },
        { fromLab: 'No. Bring your own', name: 'Timer', qty: 2 }
      ],
      chemicals: [
        { fromLab: 'Yes', name: 'Ethanol', state: 'Liquid', concentration: '70%', qty: 50, unit: 'mL', approval: 'Approved' }
      ],
      adminPin: '2026',
      sendEmail: false
    });
    assert.strictEqual(editRes.ok, true, editRes.message);
    const restoredChemTable = newTab.children.find(c => c._type === 'TABLE' && !c.isRemoved() && c._rows[0][1].includes('Chemical Name'));
    assert(restoredChemTable, 'Editing deleted chemicals table back to non-empty must restore Chemicals table from template');
    assert.strictEqual(restoredChemTable._rows[1][1], 'Ethanol');
  });

  test('TC-V312-03', 'Approval Queue excludes NEEDS CLARIFICATION, exposes clarificationCount, uses 5 cols & sorts Teacher list alphabetically', () => {
    const queueSeed = [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab'],
      ['t.pending1', '2026-11-25 08:00', '2026-11-26', 'P6', 'Team Enzyme', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', '', '', 'PENDING', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }]), '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.pending1', '', 'Thu P6, Nov-26'],
      ['t.clar1', '2026-11-25 08:05', '2026-11-26', 'P6', 'Team Enzyme', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Ms.Fay', 'NEEDS CLARIFICATION', '[]', '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.clar1', 'Need concentration', 'Thu P6, Nov-26']
    ];
    const env = makeV312TestEnv({ initialQueueRows: queueSeed });
    const appDataRes = env.sandbox.apiGetInitialAppData();
    assert.strictEqual(appDataRes.ok, true, appDataRes.message);
    assert.strictEqual(appDataRes.data.pendingQueue.length, 1, 'Approval Queue must only show untouched PENDING rows');
    assert.strictEqual(appDataRes.data.pendingQueue[0].bookingId, 't.pending1');
    assert.strictEqual(appDataRes.data.clarificationCount, 1, 'clarificationCount must count NEEDS CLARIFICATION bookings');
    assert.strictEqual(appDataRes.data.allQueueRecords.length, 2);

    const queueHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'ApprovalQueue.html'), 'utf8');
    const thMatches = queueHtml.match(/<th\b/g) || [];
    assert.strictEqual(thMatches.length, 5, 'ApprovalQueue must have 5 columns (no Doc Tab col)');

    const { jsCode: clientJsCode } = readCombinedClientScripts(APP_SCRIPT_DIR);
    const elements = {};
    const makeEl = (id) => {
      if (!elements[id]) {
        elements[id] = {
          id, value: '', innerText: '', innerHTML: '', children: [], options: [], disabled: false, focused: false, pickerOpened: false,
          style: {},
          classList: {
            _set: new Set(),
            add: function (c) { this._set.add(c); },
            remove: function (c) { this._set.delete(c); },
            toggle: function (c, force) { if (force === undefined) { this._set.has(c) ? this._set.delete(c) : this._set.add(c); } else if (force) this._set.add(c); else this._set.delete(c); },
            contains: function (c) { return this._set.has(c); }
          },
          add: function (opt) { this.options.push(opt); },
          appendChild: function (child) { this.children.push(child); },
          focus: function () { this.focused = true; },
          showPicker: function () { this.pickerOpened = true; }
        };
      }
      return elements[id];
    };
    const sandbox = {
      window: { scrollTo: () => {}, addEventListener: () => {} },
      navigator: { userAgent: 'Mozilla/5.0', platform: 'Win32', maxTouchPoints: 0 },
      document: {
        getElementById: makeEl,
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: (tag) => makeEl(`__${tag}_${Math.random()}`),
        addEventListener: () => {},
        removeEventListener: () => {}
      },
      Option: function (text, value) { return { text, value }; },
      google: { script: { run: {} } },
      console, Date, Math, Array, Object, String, Number, Set, Promise
    };
    vm.createContext(sandbox);
    vm.runInContext(clientJsCode, sandbox);
    if (!sandbox.document.querySelectorAll) sandbox.document.querySelectorAll = () => [];
    vm.runInContext(`
      APP_DATA = ${JSON.stringify(appDataRes.data)};
      renderApprovalQueue();
    `, sandbox);

    const trs = elements['approvalQueueBody'].children;
    assert.strictEqual(trs.length, 1);
    const rowHtml = trs[0].innerHTML;
    assert(rowHtml.includes('Review the booking form'), '5-col Approval Queue must render Review the booking form button');

    vm.runInContext('openReviewBookingModal(2); onReviewSupRadioChange("__TEACHER__");', sandbox);
    const teacherHtml = elements['revSupTeacher'].innerHTML;
    // Teachers in seed: Bala (Mr.Bala), Dr.A (Dr.A), Fay (Ms.Fay), Turner (Mr.Turner)
    const idxBala = teacherHtml.indexOf('Mr.Bala');
    const idxDrA = teacherHtml.indexOf('Dr.A');
    const idxFay = teacherHtml.indexOf('Ms.Fay');
    const idxTurner = teacherHtml.indexOf('Mr.Turner');
    assert(idxBala > 0 && idxBala < idxDrA && idxDrA < idxFay && idxFay < idxTurner,
      'Teacher dropdown must sort alphabetically by base name without title (Bala < Dr.A < Fay < Turner)');

    // Clicking Teacher radio should unhide wrap, focus select & call showPicker()
    assert.strictEqual(elements['revSupTeacherWrap'].classList.contains('hidden'), false);
    assert.strictEqual(elements['revSupTeacher'].focused, true);
    assert.strictEqual(elements['revSupTeacher'].pickerOpened, true);
  });

  test('TC-V312-04', 'Booking Logs filters work across all facets; Edit sends diff-only email when requested or 0 emails when silent', () => {
    const queueSeed = [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab'],
      ['t.log1', '2026-11-25 08:00', '2026-11-25', 'P8 (30min)', 'G10-01: Team Enzyme', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Ms.Fay', 'APPROVED', JSON.stringify([{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }]), '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.log1', 'Initial ok', 'Wed P8 (30min), Nov-25'],
      ['t.log2', '2026-11-25 08:05', '2026-11-27', 'P6', 'G11-01: Team Catalyst', 'G11', 'Charlie', 'student2@student.mahidol.ac.th', 'Mr.Turner', 'Chem Lab 2', 'Mr.Mek', 'NEEDS CLARIFICATION', '[]', '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2/edit?tab=t.log2', 'Need detail', 'Fri P6, Nov-27']
    ];
    const env = makeV312TestEnv({ initialQueueRows: queueSeed });
    const appDataRes = env.sandbox.apiGetInitialAppData();
    assert.strictEqual(appDataRes.ok, true, appDataRes.message);

    // Test client filtering in BookingLogs VM
    const { jsCode: clientJsCode } = readCombinedClientScripts(APP_SCRIPT_DIR);
    const elements = {};
    const makeEl = (id) => {
      if (!elements[id]) {
        elements[id] = {
          id, value: '', innerText: '', innerHTML: '', children: [], options: [],
          classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
          add: function (opt) { this.options.push(opt); }
        };
      }
      return elements[id];
    };
    const cSandbox = {
      window: { scrollTo: () => {}, addEventListener: () => {} },
      navigator: { userAgent: 'Mozilla/5.0', platform: 'Win32', maxTouchPoints: 0 },
      document: { getElementById: makeEl, querySelectorAll: () => [], createElement: () => makeEl('tmp'), addEventListener: () => {}, removeEventListener: () => {} },
      Option: function (text, value) { return { text, value }; },
      google: { script: { run: {} } },
      console, Date, Math, Array, Object, String, Number, Set, Promise
    };
    vm.createContext(cSandbox);
    vm.runInContext(clientJsCode, cSandbox);
    vm.runInContext(`APP_DATA = ${JSON.stringify(appDataRes.data)};`, cSandbox);

    // Filter Period = 'P8' matches 'P8 (30min)'
    cSandbox.document.getElementById('logFilterPeriod').value = 'P8';
    vm.runInContext('renderAllBookingsLogTable();', cSandbox);
    assert(elements['allBookingsLogBody'].innerHTML.includes('t.log1') && !elements['allBookingsLogBody'].innerHTML.includes('t.log2'));

    // Filter Status = 'NEEDS CLARIFICATION' via quick button
    cSandbox.document.getElementById('logFilterPeriod').value = '';
    vm.runInContext('filterLogsNeedClarification();', cSandbox);
    assert(elements['allBookingsLogBody'].innerHTML.includes('t.log2') && !elements['allBookingsLogBody'].innerHTML.includes('t.log1'));

    // Silent Edit on row 2
    const silentRes = env.sandbox.apiUpdateBookingFromLog({
      rowNum: 2,
      bookingId: 't.log1',
      status: 'APPROVED',
      labRoom: 'Bio Lab 1',
      supervisor: 'Fay',
      feedback: 'Initial ok',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1, approval: 'Approved' }],
      chemicals: [],
      adminPin: '2026',
      sendEmail: false
    });
    assert.strictEqual(silentRes.ok, true, silentRes.message);
    assert.strictEqual(env.gmailSent.length, 0, 'Silent edit must send 0 emails');

    // Diff Email Edit on row 2: change Supervisor & Equipment ONLY (Room & Status stay unchanged)
    const emailRes = env.sandbox.apiUpdateBookingFromLog({
      rowNum: 2,
      bookingId: 't.log1',
      status: 'APPROVED',
      labRoom: 'Bio Lab 1',
      supervisor: 'Turner',
      feedback: 'Initial ok',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 2, approval: 'Approved' }],
      chemicals: [],
      adminPin: '2026',
      sendEmail: true
    });
    assert.strictEqual(emailRes.ok, true, emailRes.message);
    assert.strictEqual(env.gmailSent.length, 1, 'Email edit must send 1 diff email');
    const mailBody = env.gmailSent[0].body;
    assert(mailBody.includes('Changed from:') && mailBody.includes('Changed to:'), 'Email must use Changed from -> Changed to format');
    assert(mailBody.includes('Assigned Supervisor'), 'Changed supervisor must appear in diff email');
    assert(mailBody.includes('Mr.Turner'), 'Updated supervisor title must appear');
    assert(mailBody.includes('Equipment'), 'Changed equipment must appear in diff email');
    assert(!mailBody.includes('Assigned Lab Room'), 'Unchanged Lab Room must be omitted from diff email');
    assert(!mailBody.includes('Approval Status'), 'Unchanged Status must be omitted from diff email');
    assert(mailBody.includes('SciFair Lab Booking Portal') && mailBody.indexOf('SciFair Lab Booking Portal') > mailBody.indexOf('Cheers,'), 'Portal link must stay below Cheers signature');
    assert(mailBody.includes('Booking Card: https://script.google.com/macros/s/STUB_EXEC/exec?bookingId=t.log1'), 'Diff email plain text must link to portal booking card');
    const mailHtml = env.gmailSent[0].opts.htmlBody || '';
    assert(mailHtml.includes('bookingId=t.log1') && !mailHtml.includes('docs.google.com/document'), 'Diff email wrapped URL must point to portal booking card, not Google Doc tab');
  });

  test('TC-V312-05', 'Student Clarification fails closed on unauthorized callers, returns booking to PENDING, syncs Doc/Logs & notifies Staff', () => {
    const queueSeed = [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab'],
      ['t.clar1', '2026-11-25 08:05', '2026-11-26', 'P6', 'G10-01: Team Enzyme', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Ms.Fay', 'NEEDS CLARIFICATION', '[]', '[]', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.clar1', 'Need concentration', 'Thu P6, Nov-26']
    ];

    // Wrong student blocked
    const envWrong = makeV312TestEnv({ activeEmail: 'student2@student.mahidol.ac.th', initialQueueRows: queueSeed });
    const unauthRes = envWrong.sandbox.apiSubmitStudentClarification({ rowNum: 2, bookingId: 't.clar1', clarificationNote: 'I mean 0.5M' });
    assert.strictEqual(unauthRes.ok, false);
    assert(unauthRes.message.includes('AUTH_DENIED'), 'Expected AUTH_DENIED, got: ' + unauthRes.message);

    // Authorized student succeeds
    const envStu = makeV312TestEnv({ activeEmail: 'student1@student.mahidol.ac.th', initialQueueRows: queueSeed });
    const blankNoteRes = envStu.sandbox.apiSubmitStudentClarification({ rowNum: 2, bookingId: 't.clar1', clarificationNote: '   ' });
    assert.strictEqual(blankNoteRes.ok, false);

    const clarOk = envStu.sandbox.apiSubmitStudentClarification({ rowNum: 2, bookingId: 't.clar1', clarificationNote: 'Updated to 0.5M HCl (25mL).' });
    assert.strictEqual(clarOk.ok, true, clarOk.message);
    envStu.sandbox.drainOutbox_();

    // Queue transitioned back to PENDING and appears in Admin pendingQueue!
    assert.strictEqual(envStu.backendSheets.Queue._rows[1][11], 'PENDING');
    assert(envStu.backendSheets.Queue._rows[1][15].includes('Updated to 0.5M HCl'));
    assert(envStu.backendSheets.Logs._rows.some(r => r[6] === 'CLARIFICATION SUBMITTED'));
    assert.strictEqual(envStu.gmailSent.length, 1);
    assert(!envStu.gmailSent[0].to.includes('talt.muids@mahidol.ac.th'), 'TALT email must NOT receive clarification emails in v3.2.3b');
    assert(envStu.gmailSent[0].to.includes('fay@mahidol.ac.th'), 'Assigned non-staff Teacher supervisor still receives email');
    assert(envStu.gmailSent[0].body.includes('Updated to 0.5M HCl (25mL).'));
    assert.strictEqual(envStu.chatSent.length, 1, 'Google Chat Space must receive clarification card');
    assert.strictEqual(envStu.chatSent[0].payload.cardsV2[0].card.header.title, '💬 Clarification Answered');

    const docTab = envStu.docsStore['1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1'][1];
    assert(docTab.children[0].getText().includes('Status: PENDING'), 'Google Doc status must revert to PENDING');
    assert(docTab.children[4].getText().includes('Updated to 0.5M HCl'), 'Google Doc TALT Comments must include student clarification');

    const envStaff = makeV312TestEnv({ activeEmail: 'nattapat.poo@mahidol.ac.th', initialQueueRows: envStu.backendSheets.Queue._rows });
    const afterData = envStaff.sandbox.apiGetInitialAppData().data;
    assert.strictEqual(afterData.clarificationCount, 0);
    assert.strictEqual(afterData.pendingQueue.length, 1);
    assert.strictEqual(afterData.pendingQueue[0].bookingId, 't.clar1');
  });

  test('TC-V312-06', 'iPad/iOS smart googledocs:// detection & shortened Wed P8 checkbox modal markup', () => {
    const { jsCode: clientJsCode } = readCombinedClientScripts(APP_SCRIPT_DIR);
    const modalsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Modals.html'), 'utf8');
    assert(modalsHtml.includes('Wednesday P8 is <strong>30 minutes</strong> long') || modalsHtml.includes('Wednesday P8 is 30 minutes'),
      'Wed P8 modal must contain concise 30-min text');
    assert(modalsHtml.includes('id="wedP8AckCheck"') && modalsHtml.includes('editBookingModal'));

    const makeSandbox = (ua, platform, touchPts) => {
      const sb = {
        window: { scrollTo: () => {}, addEventListener: () => {} },
        navigator: { userAgent: ua, platform, maxTouchPoints: touchPts },
        document: { getElementById: () => ({}), querySelectorAll: () => [], createElement: () => ({}), addEventListener: () => {}, removeEventListener: () => {} },
        google: { script: { run: {} } },
        console, Date, Math, Array, Object, String, Number, Set, Promise
      };
      vm.createContext(sb);
      vm.runInContext(clientJsCode, sb);
      return sb;
    };

    const ipadSb = makeSandbox('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5);
    assert.strictEqual(ipadSb.isIosDevice(), true);
    assert.strictEqual(
      ipadSb.toGoogleDocsAppUrl('https://docs.google.com/document/d/abc/edit?tab=t.1'),
      'googledocs://docs.google.com/document/d/abc/edit?tab=t.1'
    );

    const winSb = makeSandbox('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Win32', 0);
    assert.strictEqual(winSb.isIosDevice(), false);
  });

  const failed = results.filter(r => !r.passed);
  console.log(`\nv3.1.2a (updated for v3.2.0a) Features Summary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) process.exit(1);
}

runV312Tests();
