/**
 * gworkspace-qa-suite: v3.1.0a Feature Verification Suite (tests/v310-features.test.js)
 * Tests HoD Teacher clearance, single-tab Doc table parsing + smart chips, NamedRange two-way sync,
 * silent Drive sharing, required Reject/Clarify feedback, email templates + portal URLs, and 99_ProductionReset.js.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { loadAppScriptFiles } = require('./helpers/gas-sandbox');

const ROOT_DIR = path.resolve(__dirname, '..');
const APP_SCRIPT_DIR = path.join(ROOT_DIR, 'App_Script');

function makeRichDocEnv(options = {}) {
  const activeEmail = options.activeEmail !== undefined ? options.activeEmail : 'nattapat.poo@mahidol.ac.th';
  const todayFixed = options.todayFixed || '2026-11-25';
  const sentEmails = [];
  const driveApiGrants = [];
  const addEditorCalls = [];
  const docsBatchCalls = [];
  const cacheStore = {};
  let uuidCounter = 0;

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
    return {
      _rows: rows,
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
            setDataValidation: () => {},
            clearDataValidations: () => {},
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
          clearContent: () => {
            rows.splice(r0, rc);
            return obj;
          },
          setDataValidation: () => obj,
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
    'Temp': makeSheet('Temp', [
      ['Date', 'DayType', 'BellSchedule'],
      ['2026-11-25', 'A', 'Wed'],
      ['2026-11-26', 'B', 'Regular'],
      ['2026-11-27', 'C', 'Regular']
    ]),
    'Schedule': makeSheet('Schedule', [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-11-25', 'A', 'Wed', 'P8 (30min)', '', 'OPEN', '', '', ''],
      ['2026-11-26', 'B', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-11-27', 'C', 'Regular', 'P6', '', 'OPEN', '', '', '']
    ]),
    'Projects': makeSheet('Projects', [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['Dummy', 'Test', 'Mek, Mai', '1301', 'Dr. HoD', 'Approved', 'Science', 'student@student.mahidol.ac.th', 'https://docs.google.com/document/d/1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68/edit?tab=t.7dvdqppgj5gm']
    ]),
    'Supervisors': makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address'],
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th'],
      ['Mai', 'TA', 'mai@mahidol.ac.th'],
      ['Fern', 'TA', 'fern@mahidol.ac.th'],
      ['Dr. HoD', 'HoD', 'hod@mahidol.ac.th'],
      ['Mr. TeacherA', 'Teacher', 'teachera@mahidol.ac.th']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes'],
      ['Equipment', 'Hotplate stirrer', 'Tool', 8, 'pcs', ''],
      ['Chemical', 'Hydrochloric Acid (HCl)', 'Liquid', 500, 'mL', '']
    ])
  };

  const backendSheets = {
    'Config': makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.1.0a', 'STRING', 'Active version', '2026-11-25 18:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Lead days', '2026-11-25 18:00:00'],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', 'false', 'BOOLEAN', 'Lead lock', '2026-11-25 18:00:00'],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.edu,student.mahidol.ac.th', 'COMMA_LIST', 'Domains', '2026-11-25 18:00:00'],
      ['WEBAPP_EXEC_URL', options.execUrl !== undefined ? options.execUrl : '', 'STRING', 'Exec URL', '2026-11-25 18:00:00'],
      ['DAILY_DIGEST_ENABLED', 'true', 'BOOLEAN', 'Digest', '2026-11-25 18:00:00'],
      ['SUPERADMIN_EMAIL', 'nattapat.poo@mahidol.ac.th', 'STRING', 'SuperAdmin', '2026-11-25 18:00:00']
    ]),
    'Queue': makeSheet('Queue', [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Google Doc URL', 'Feedback']
    ]),
    'Logs': makeSheet('Logs', [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Google Doc URL']
    ]),
    'Stats': makeSheet('Stats', [
      ['Timestamp', 'ActorEmail', 'Role', 'EventType', 'TargetView', 'Details']
    ])
  };

  // In-memory Google Doc simulator with Paragraphs, Tables, and tab-scoped NamedRanges
  function makeParagraph(initialText) {
    let text = initialText;
    const obj = {
      _type: 'PARAGRAPH',
      getType: () => 'PARAGRAPH',
      getText: () => text,
      setText: (v) => { text = String(v); },
      copy: () => makeParagraph(text),
      replaceText: (pat, repl) => {
        const unescapedRepl = String(repl).replace(/\$\$/g, '$');
        text = text.replace(new RegExp(pat, 'g'), unescapedRepl);
      },
      findText: (pat) => {
        const m = text.match(new RegExp(pat));
        if (!m) return null;
        return {
          getElement: () => obj,
          getStartOffset: () => m.index,
          getEndOffsetInclusive: () => m.index + m[0].length - 1
        };
      },
      editAsText: () => obj,
      asText: () => obj,
      asParagraph: () => obj,
      getAttributes: () => ({ font: 'Roboto' }),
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
        setText: (txt) => { rowsData[rIdx][cIdx] = String(txt == null ? '' : txt); },
        replaceText: (pat, repl) => {
          const unescaped = String(repl).replace(/\$\$/g, '$');
          rowsData[rIdx][cIdx] = String(rowsData[rIdx][cIdx] || '').replace(new RegExp(pat, 'g'), unescaped);
        }
      };
    }
    function makeDetachedRow(cells) {
      return {
        _cells: [...cells],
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
        ['{{#Mat1.1}}', '{{#Mat1.2}}', '{{#Mat1.3}}', '', '']
      ]),
      makeParagraph('Requesting Chemicals:'),
      makeParagraph('{{Chemicals_Table}}'),
      makeTable([
        ['Use from Labs?', 'Chemical Name', 'State/Concentration', 'Quantity', 'Approval', 'Remark'],
        ['{{#Chem1.1}}', '{{#Chem1.2}}', '{{#Chem1.3}}', '{{#Chem1.4+Unit}}', '', '']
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
      { id: 't.7dvdqppgj5gm', title: 'Dummy Overview', children: [makeParagraph('Overview')], namedRanges: {} }
    ]
  };

  function wrapTab(tabRec) {
    const body = {
      getNumChildren: () => tabRec.children.filter(c => !(c.isRemoved && c.isRemoved())).length,
      getChild: (idx) => tabRec.children.filter(c => !(c.isRemoved && c.isRemoved()))[idx],
      removeChild: (c) => {
        const idx = tabRec.children.indexOf(c);
        if (idx >= 0) tabRec.children.splice(idx, 1);
      },
      appendParagraph: (p) => tabRec.children.push(p),
      appendTable: (t) => tabRec.children.push(t),
      appendListItem: (l) => tabRec.children.push(l),
      getParagraphs: () => tabRec.children.filter(c => c._type === 'PARAGRAPH'),
      getTables: () => tabRec.children.filter(c => c._type === 'TABLE' && !c.isRemoved()),
      replaceText: (pat, repl) => {
        tabRec.children.forEach(c => {
          if (c._type === 'PARAGRAPH') c.replaceText(pat, repl);
        });
      },
      findText: (pat) => {
        for (const c of tabRec.children) {
          if (c._type === 'PARAGRAPH') {
            const f = c.findText(pat);
            if (f) return f;
          }
        }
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

  const RealDate = Date;
  function FakeDate(...args) {
    if (args.length === 0) return new RealDate(`${todayFixed}T07:05:00+07:00`);
    return new RealDate(...args);
  }
  FakeDate.now = () => new RealDate(`${todayFixed}T07:05:00+07:00`).getTime();
  FakeDate.UTC = RealDate.UTC;
  FakeDate.parse = RealDate.parse;
  FakeDate.prototype = RealDate.prototype;

  const sandbox = {
    console, Date: FakeDate, Math, JSON, Set, Array, Object, String, Number, RegExp, Error,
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
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} })
    },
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
        get: (docId) => {
          const tabs = docsStore[docId] || [];
          return {
            tabs: tabs.map(t => ({
              tabProperties: { tabId: t.id, title: t.title },
              documentTab: {
                dropdownDefinitions: docId === '15t3zceeERnrByaNzc7v2ezr6_fO89ulsTu-4UdeCfy4'
                  ? {
                      'kix.tmpl_def': {
                        dropdownDefinitionProperties: {
                          title: 'Approval',
                          options: [
                            { optionId: 'o.pend', optionProperties: { value: 'Pending', color: { color: { rgbColor: { red: 0.99, green: 0.92, blue: 0.65 } } } } },
                            { optionId: 'o.appr', optionProperties: { value: 'Approved', color: { color: { rgbColor: { red: 0.78, green: 0.96, blue: 0.82 } } } } },
                            { optionId: 'o.decl', optionProperties: { value: 'Declined', color: { color: { rgbColor: { red: 0.98, green: 0.80, blue: 0.80 } } } } },
                            { optionId: 'o.own', optionProperties: { value: 'Bring own', color: { color: { rgbColor: { red: 0.85, green: 0.88, blue: 0.92 } } } } }
                          ]
                        }
                      }
                    }
                  : {},
                body: {
                  content: t.children.filter(c => c._type === 'TABLE' && !(c.isRemoved && c.isRemoved())).map((tbl, tIdx) => ({
                    table: {
                      tableRows: tbl._rows.map((rowArr, rIdx) => ({
                        tableCells: rowArr.map((_, cIdx) => ({
                          content: [{
                            paragraph: {
                              startIndex: 100 + tIdx * 50 + rIdx * 10 + cIdx,
                              elements: [{ textRun: { content: String(rowArr[cIdx] || '') } }]
                            },
                            startIndex: 100 + tIdx * 50 + rIdx * 10 + cIdx
                          }]
                        }))
                      }))
                    }
                  }))
                }
              }
            }))
          };
        },
        batchUpdate: (resource, docId) => {
          docsBatchCalls.push({ docId, requests: resource.requests });
          const req0 = resource.requests[0];
          if (req0 && req0.addDocumentTab) {
            const tabId = `t.gen_${docsStore[docId].length}`;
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
        getTab: (tid) => {
          const found = (docsStore[id] || []).find(t => t.id === tid);
          return found ? wrapTab(found) : null;
        },
        saveAndClose: () => {}
      })
    },
    Drive: {
      Permissions: {
        create: (perm, fileId, opts) => driveApiGrants.push({ perm, fileId, opts })
      }
    },
    DriveApp: {
      getFileById: () => ({
        getOwner: () => ({ getEmail: () => 'nattapat.poo@mahidol.ac.th' }),
        getEditors: () => [],
        addEditor: (e) => addEditorCalls.push(e)
      })
    },
    MailApp: { sendEmail: (m) => sentEmails.push(m) },
    HtmlService: { XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' } },
    ScriptApp: {
      WeekDay: { SATURDAY: 'SATURDAY' },
      getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/STUB_SVC/exec' }),
      getProjectTriggers: () => [],
      deleteTrigger: () => {},
      newTrigger: () => { const b = { forSpreadsheet: () => b, onEdit: () => b, timeBased: () => b, onWeekDay: () => b, everyDays: () => b, everyMinutes: () => b, atHour: () => b, nearMinute: () => b, create: () => {} }; return b; }
    }
  };

  vm.createContext(sandbox);
  loadAppScriptFiles(sandbox, APP_SCRIPT_DIR);

  return { sandbox, studentSheets, backendSheets, docsStore, sentEmails, driveApiGrants, addEditorCalls, docsBatchCalls };
}

function runV310Tests() {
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

  test('TC-V310-01', 'HoD receives Teacher clearance only (isStaff=false) and cannot call Admin RPCs', () => {
    const env = makeRichDocEnv({ activeEmail: 'hod@mahidol.ac.th' });
    const roleInfo = env.sandbox.resolveUserRoleAndSupervisors_('hod@mahidol.ac.th');
    assert.strictEqual(roleInfo.isStaff, false);
    assert.strictEqual(roleInfo.role, 'HoD');
    const decRes = env.sandbox.apiProcessTaltDecision({ rowNum: 2, status: 'APPROVED', labRoom: 'Bio Lab 1', supervisor: 'Mai' });
    assert.strictEqual(decRes.ok, false);
    assert(decRes.message.includes('AUTH_DENIED'));
  });

  test('TC-V310-02', 'Template table parsing, Wed P8 (30min) tab title, silent Drive share, and Approval dropdown chip sync', () => {
    const env = makeRichDocEnv({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
    // Wed P8 (30min) tab title format
    assert.strictEqual(env.sandbox.formatBookingTabTitle_('2026-11-25', 'P8 (30min)'), 'Wed P8 (30min), Nov-25');
    assert.strictEqual(env.sandbox.formatBookingTabTitle_('2026-11-26', 'P6'), 'Thu P6, Nov-26');

    // Submit booking WITH equipment + chemical on Thu Nov 26 P6
    const thuRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'Dummy',
      date: '2026-11-26',
      period: 'P6',
      equipment: [
        { fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 },
        { fromLab: 'No. Bring your own', name: 'Stopwatch', qty: 2 }
      ],
      chemicals: [
        { fromLab: 'Yes', name: 'Hydrochloric Acid (HCl)', state: 'Liquid', concentration: '0.5M', qty: 25, unit: 'mL' }
      ],
      procedure: 'Step 1',
      wasteDisposal: 'Neutralize',
      notes: 'Test'
    });
    assert.strictEqual(thuRes.ok, true, thuRes.message);
    assert.strictEqual(thuRes.data.tabTitle, 'Thu P6, Nov-26');
    env.sandbox.drainOutbox();

    const thuTab = env.docsStore['1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68'][1];
    assert.strictEqual(thuTab.title, 'Thu P6, Nov-26');
    const eqTable = thuTab.children.find(c => c._type === 'TABLE' && c._rows[0][1].includes('Item Name'));
    assert.strictEqual(eqTable._rows.length, 3, 'Header + 2 cloned equipment rows');
    assert.strictEqual(eqTable._rows[1][0], 'Yes');
    assert.strictEqual(eqTable._rows[1][1], 'Hotplate stirrer');
    assert.strictEqual(eqTable._rows[2][0], 'No (Bring own)');
    assert.strictEqual(eqTable._rows[2][1], 'Stopwatch');

    // Verify plain-text Approval column (Pending for Yes, Bring own for No) without Docs REST dropdown chips
    const chipBatch = (env.docsBatchCalls || []).find(c => c.requests && c.requests.some(r => r.insertDropdown));
    assert(!chipBatch, 'v3.2.0a removes Docs REST dropdown chip creation in favor of plain text');
    assert.strictEqual(eqTable._rows[1][3], 'Pending', 'Borrowed item row must default to Pending plain text');
    assert.strictEqual(eqTable._rows[2][3], 'Bring own', 'Non-borrowed item row must be Bring own plain text');

    // Verify silent Drive sharing (0 DriveApp.addEditor emails; Drive.Permissions.create with sendNotificationEmail: false)
    assert.strictEqual(env.addEditorCalls.length, 0, 'Must never call DriveApp.addEditor when Drive v3 available');
    assert(env.driveApiGrants.length >= 1);
    env.driveApiGrants.forEach(g => assert.strictEqual(g.opts.sendNotificationEmail, false));

    // Submit Fri Nov 27 P6 with 0 chemicals -> Chemicals table deleted & {{Chemicals_Table}} = None requested
    const friRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'Dummy',
      date: '2026-11-27',
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }],
      chemicals: [],
      procedure: 'Weigh only',
      wasteDisposal: 'None'
    });
    assert.strictEqual(friRes.ok, true);
    env.sandbox.CacheService.getScriptCache().remove('THROTTLE_DRAIN_OUTBOX');
    env.sandbox.drainOutbox();
    const friTab = env.docsStore['1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68'][2];
    const activeTables = friTab.children.filter(c => c._type === 'TABLE' && !c.isRemoved());
    assert.strictEqual(activeTables.length, 1, 'Only Equipment table should remain; Chemicals table must be deleted');
    const chemMarkerPara = friTab.children.find(c => c._type === 'PARAGRAPH' && c.getText() === 'None requested');
    assert(chemMarkerPara, 'Deleted chemicals table must show None requested');
  });

  test('TC-V310-03 & TC-V310-04 & TC-V310-05', 'Required Reject/Clarify feedback, Two-Way Doc Sync, HoD CC, Email Subject/Signature & Portal URL', () => {
    const env = makeRichDocEnv({ activeEmail: 'nattapat.poo@mahidol.ac.th', execUrl: 'https://script.google.com/macros/s/PROD_EXEC/exec' });
    const subRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'Dummy',
      date: '2026-11-26',
      period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }],
      chemicals: [],
      procedure: 'Test',
      wasteDisposal: 'Sink'
    });
    assert.strictEqual(subRes.ok, true);
    env.sandbox.drainOutbox();

    // Reject & Clarify without feedback must fail server-side
    const blankRej = env.sandbox.apiProcessTaltDecision({ rowNum: 2, status: 'REJECTED', labRoom: '', supervisor: '', feedback: '   ' });
    assert.strictEqual(blankRej.ok, false);
    assert(blankRej.message.includes('VALIDATION_ERROR'));

    const blankClar = env.sandbox.apiProcessTaltDecision({ rowNum: 2, status: 'NEEDS CLARIFICATION', labRoom: '', supervisor: '', feedback: '' });
    assert.strictEqual(blankClar.ok, false);

    // Clarify WITH feedback succeeds and updates Google Doc tab via NamedRanges
    const clarRes = env.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: subRes.data.bookingId,
      status: 'NEEDS CLARIFICATION',
      labRoom: 'Chem Lab 2',
      supervisor: 'Dr. HoD',
      feedback: 'Add volume'
    });
    assert.strictEqual(clarRes.ok, true, clarRes.message);
    const tab = env.docsStore['1Ks8m9IUK_dBdFyqrX732p7uAT6TgJ69qGgW5cWAvP68'][1];
    assert(tab.children[1].getText().includes('Status: NEEDS CLARIFICATION'));
    assert.strictEqual(tab.children[tab.children.length - 1].getText(), 'Add volume');

    // Approve WITHOUT feedback is allowed, updates NamedRanges again, and CCs HoD
    const appRes = env.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: subRes.data.bookingId,
      status: 'APPROVED',
      labRoom: 'Bio Lab 1',
      supervisor: 'Dr. HoD',
      feedback: '',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1, approval: 'Approved' }],
      chemicals: []
    });
    assert.strictEqual(appRes.ok, true, appRes.message);
    assert(tab.children[1].getText().includes('Status: APPROVED'));
    assert(tab.children[4].getText().includes('Bio Lab 1'));
    assert(tab.children[5].getText().includes('Dr. HoD'));

    const lastMail = env.sentEmails[env.sentEmails.length - 1];
    assert.strictEqual(lastMail.subject, '[SciFairBooking] APPROVED: Dummy: Test (Thu P6, Nov-26)');
    assert(!lastMail.subject.includes('LabBooking'));
    assert(lastMail.to.includes('hod@mahidol.ac.th'), 'HoD supervisor must receive CC confirmation email');
    assert(lastMail.body.includes('Cheers,\nSciFair Lab Booking Portal (https://script.google.com/macros/s/PROD_EXEC/exec)'));

    // Digest email falls back to /dev when WEBAPP_EXEC_URL is empty
    const envDevFallback = makeRichDocEnv({ activeEmail: 'nattapat.poo@mahidol.ac.th', execUrl: '' });
    envDevFallback.sandbox.apiSubmitStudentBooking({
      projectId: 'Dummy', date: '2026-11-26', period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }], chemicals: [], procedure: 'x', wasteDisposal: 'y'
    });
    envDevFallback.sandbox.sendDailyTaltDigest({ force: true });
    const digestMail = envDevFallback.sentEmails[envDevFallback.sentEmails.length - 1];
    assert(digestMail && digestMail.body.includes('https://script.google.com/macros/s/STUB_DEV/dev'), 'Digest must fall back to /dev when WEBAPP_EXEC_URL blank');
  });

  test('TC-V310-06', 'resetProductionDatabase() clears bookings/Logs/Stats, preserves Lab Class blocks & Schedule blocks, resets lead time, keeps Dummy project', () => {
    const nonAdminEnv = makeRichDocEnv({ activeEmail: 'mai@mahidol.ac.th' });
    assert.throws(() => nonAdminEnv.sandbox.resetProductionDatabase(), /AUTH_DENIED/);

    const env = makeRichDocEnv({ activeEmail: 'nattapat.poo@mahidol.ac.th' });
    const sub6 = env.sandbox.apiSubmitStudentBooking({
      projectId: 'Dummy', date: '2026-11-26', period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }], chemicals: [], procedure: 'x', wasteDisposal: 'y'
    });
    env.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: sub6.data.bookingId,
      status: 'APPROVED',
      labRoom: 'Bio Lab 1',
      supervisor: 'Mai',
      feedback: '',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1, approval: 'Approved' }],
      chemicals: []
    });
    const blkRes = env.sandbox.apiBlockLabClassSlots({
      labRoom: 'Chem Lab 2',
      classTitle: 'G11 Organic Chem Lab',
      slots: [{ date: '2026-11-27', period: 'P4' }]
    });
    assert.strictEqual(blkRes.ok, true);
    assert.strictEqual(env.backendSheets.Queue._rows.length, 3, 'Queue has 1 booking + 1 Lab Class block');
    assert(env.backendSheets.Logs._rows.length > 1);
    assert(env.backendSheets.Stats._rows.length > 1);

    env.sandbox.PropertiesService.getScriptProperties().setProperty('ENABLE_DESTRUCTIVE_OPS', 'true');
    const summary = env.sandbox.resetProductionDatabase();
    assert.strictEqual(summary.clearedQueueRows, 1, 'Cleared student booking row');
    assert.strictEqual(summary.preservedLabBlockRows, 1, 'Preserved Lab Class block row');
    assert.strictEqual(env.backendSheets.Queue._rows.length, 2, 'Header + preserved Lab Class block row only');
    assert.strictEqual(env.backendSheets.Queue._rows[1][11], 'UNAVAILABLE (Lab Class)');
    assert.strictEqual(env.backendSheets.Logs._rows.length, 1, 'Booking Logs rows cleared, header preserved');
    assert.strictEqual(env.backendSheets.Stats._rows.length, 1, 'Stats data rows cleared, header preserved');
    assert.strictEqual(summary.minAdvanceBookingDays, 2);
    assert.strictEqual(summary.enableAdvanceLeadTimeLock, true);
    assert.strictEqual(env.studentSheets.Projects._rows.length, 2, 'Dummy: Test row preserved in Projects');
    const schedRows = env.studentSheets.Schedule._rows.slice(1);
    const blockedSched = schedRows.find(r => r[0] === '2026-11-27' && r[3] === 'P4');
    const otherScheds = schedRows.filter(r => !(r[0] === '2026-11-27' && r[3] === 'P4'));
    assert.strictEqual(blockedSched[5], 'UNAVAILABLE (Lab Class)', 'Rebuilt Schedule must retain preserved Lab Class block');
    assert(otherScheds.every(r => r[5] === 'OPEN'), 'All non-blocked Schedule slots must be OPEN');
  });

  const failed = results.filter(r => !r.passed);
  console.log(`v3.1.0a Features Summary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) process.exit(1);
}

runV310Tests();
