/**
 * v3.3.5a / v3.3.5b Feature Tests:
 * - Bulk Booking Logs actions (no Bulk Approve, BLK- only delete with PIN, zero bulk notifications)
 * - TALT overlap hard-block against BLK- Lab Classes
 * - Unlisted inventory items, Distilled water = BRING OWN, green/pink availability + Ms. Fern note
 * - 6-row Hazards Risk Assessment table ("Not specified by students" fallback + inline subtitles/examples)
 * - Shortened 3-line Space message format preserving emoticons
 * - Supervisor display names replacing emails, EXPIRED auto-cleanup, JSON Import/Export, Subject & mass-edit
 * - Header refresh icon, green This Week / Today pills, period lunch labels, hidden My Bookings in staff view
 * - Compact Booking Logs (2-3 line truncation) with PIN-free Details & Expand↗ modal auto-scroll
 * - Version-scoped Tutorial reset & new v3.3+ tutorial steps
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { readCombinedClientScripts } = require('./helpers/gas-sandbox');

const APP_SCRIPT_DIR = path.resolve(__dirname, '..', 'App_Script');

function loadV335GasEnv(opts = {}) {
  const activeEmail = opts.activeEmail || 'nattapat.poo@mahidol.ac.th';
  const sentEmails = [];
  const sentChats = [];
  const docCalls = [];
  const todayStr = opts.todayStr || '2026-11-25';

  function makeSheet(name, initialRows = []) {
    const rows = initialRows.map(r => r.slice());
    return {
      _rows: rows,
      getName: () => name,
      getLastRow: () => rows.length,
      getLastColumn: () => rows.reduce((m, r) => Math.max(m, r.length), 0),
      appendRow: (r) => rows.push(r.slice()),
      deleteRow: (rowNum) => { rows.splice(rowNum - 1, 1); },
      getDataRange: () => ({
        getValues: () => rows.map(r => r.slice()),
        getRichTextValues: () => rows.map(r => r.map(() => ({ getLinkUrl: () => '' }))),
        clearContent: () => { rows.length = 0; }
      }),
      getRange: (r, c, nr = 1, nc = 1) => ({
        getValue: () => (rows[r - 1] && rows[r - 1][c - 1] !== undefined) ? rows[r - 1][c - 1] : '',
        setValue: (v) => {
          while (rows.length < r) rows.push([]);
          while (rows[r - 1].length < c) rows[r - 1].push('');
          rows[r - 1][c - 1] = v;
        },
        getValues: () => {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = rows[r - 1 + i] || [];
            const slice = [];
            for (let j = 0; j < nc; j++) slice.push(row[c - 1 + j] !== undefined ? row[c - 1 + j] : '');
            out.push(slice);
          }
          return out;
        },
        setValues: (vals) => {
          for (let i = 0; i < vals.length; i++) {
            while (rows.length < r + i) rows.push([]);
            for (let j = 0; j < vals[i].length; j++) {
              while (rows[r - 1 + i].length < c + j) rows[r - 1 + i].push('');
              rows[r - 1 + i][c - 1 + j] = vals[i][j];
            }
          }
        },
        getRichTextValues: () => Array.from({ length: nr }, () => Array.from({ length: nc }, () => ({ getLinkUrl: () => '' }))),
        setDataValidation: () => {},
        clearDataValidations: () => {}
      })
    };
  }

  const studentSheets = {
    Schedule: makeSheet('Schedule', [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-11-26', 'B', 'Regular', 'P6', '', 'OPEN', '', '', ''],
      ['2026-11-27', 'C', 'Regular', 'P4', '', 'OPEN', '', '', '']
    ]),
    Projects: makeSheet('Projects', [
      ['Project ID', 'Project Name', 'Members (Nickname)', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['G10-01', 'Yeast Test', 'Mint, Beam', '10-1', 'Ms.Fay', 'Approved', 'Biology', 'student1@student.mahidol.ac.th', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit']
    ]),
    Supervisors: makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', 'nattapat.poo@mahidol.ac.th', 'Mr.'],
      ['Fern', 'TA', 'fern@mahidol.ac.th', 'Ms.'],
      ['Fay', 'Teacher', 'fay@mahidol.ac.th', 'Ms.']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes'],
      ['Equipment', 'Beaker 100mL', 'Tool', 10, 'pcs', ''],
      ['Equipment', 'Autoclave', 'Tool', 1, 'unit', ''],
      ['Equipment', 'Incubator', 'Tool', 1, 'unit', ''],
      ['Chemical', 'Sodium Chloride', 'Solid', 500, 'g', '']
    ]),
    Temp: makeSheet('Temp', [
      ['Date', 'DayType', 'BellSchedule'],
      ['2026-11-26', 'B', 'Regular']
    ])
  };

  const backendSheets = {
    Config: makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.3.6b', 'STRING', '', ''],
      ['MIN_ADVANCE_BOOKING_DAYS', 0, 'NUMBER', '', ''],
      ['ENABLE_ADVANCE_LEAD_TIME_LOCK', false, 'BOOLEAN', '', ''],
      ['ALLOWED_DOMAINS', 'mahidol.ac.th,student.mahidol.ac.th', 'COMMA_LIST', '', ''],
      ['GCHAT_TALT_WEBHOOK_URL', 'https://chat.googleapis.com/v1/spaces/TEST/messages?key=k&token=t', 'STRING', '', '']
    ]),
    Queue: makeSheet('Queue', opts.queueRows || [
      [
        'Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members',
        'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status',
        'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab',
        'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON',
        'Subject', 'Risk Assessment JSON', 'Source Booking ID'
      ]
    ]),
    Logs: makeSheet('Logs', [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab']
    ]),
    Stats: makeSheet('Stats', [['Timestamp', 'ActorEmail', 'Role', 'EventType', 'TargetView', 'Details']]),
    ChemicalPrepLog: makeSheet('ChemicalPrepLog', [['Batch ID', 'Prepared At', 'Prepared By', 'Chemical Name', 'Formula', 'Cabinet Type', 'Target Max Conc', 'Total Usage (mL)', 'Flask(s) Used', 'Total Prepared (mL)', 'Solute / Stock Used', 'Remaining (mL)', 'Full Prep Note', 'Included Requests JSON']]),
    TutorialStatus: makeSheet('TutorialStatus', opts.tutorialRows || [['ActorEmail', 'Role', 'StudentCompleted', 'TeacherCompleted', 'StaffCompleted', 'LastAction', 'UpdatedAt', 'AppVersion']])
  };

  const makeMockTable = (rowsText) => {
    const _rows = rowsText.map(r => r.map(t => ({ text: t, bg: '', fg: '' })));
    const makeRow = (rIdx) => ({
      getNumCells: () => _rows[rIdx].length,
      getCell: (cIdx) => ({
        getText: () => _rows[rIdx][cIdx].text,
        setText: (v) => { _rows[rIdx][cIdx].text = v; },
        replaceText: (pat, rep) => {
          const re = new RegExp(pat, 'g');
          _rows[rIdx][cIdx].text = _rows[rIdx][cIdx].text.replace(re, String(rep).replace(/\$\$/g, '$'));
        },
        setBackgroundColor: (bg) => { _rows[rIdx][cIdx].bg = bg; },
        setForegroundColor: (fg) => { _rows[rIdx][cIdx].fg = fg; },
        asText: () => ({ setForegroundColor: () => {} })
      }),
      copy: () => makeRow(rIdx)
    });
    return {
      _rows,
      getNumRows: () => _rows.length,
      getText: () => _rows.map(r => r.map(c => c.text).join(' ')).join('\n'),
      getRow: (rIdx) => makeRow(rIdx),
      appendTableRow: () => { _rows.push(_rows[1].map(c => ({ ...c }))); },
      removeRow: (rIdx) => { _rows.splice(rIdx, 1); },
      removeFromParent: () => {}
    };
  };

  const riskTable = makeMockTable([
    ['Topic', 'Risk', 'Measure'],
    ['Chemical', '{{#Risk1.1}}', '{{#Measure1.2}}'],
    ['Temperature (Heat/Cold)', '{{#Risk2.1}}', '{{#Measure2.2}}'],
    ['Sharpness', '{{#Risk3.1}}', '{{#Measure3.2}}'],
    ['Biological + Microbial', '{{#Risk4.1}}', '{{#Measure4.2}}'],
    ['Electrical', '{{#Risk5.1}}', '{{#Measure5.2}}'],
    ['Mechanical', '{{#Risk6.1}}', '{{#Measure6.2}}']
  ]);
  const eqTable = makeMockTable([
    ['From Lab?', 'Item Name', 'Qty', 'Approval', 'Remark'],
    ['{{#Mat1.1}}', '{{#Mat1.2}}', '{{#Mat1.3}}', '{{#Mat1.4}}', '{{#Mat1.5}}']
  ]);
  const chTable = makeMockTable([
    ['From Lab?', 'Chemical Name', 'State', 'Qty', 'Approval', 'Remark'],
    ['{{#Chem1.1}}', '{{#Chem1.2}}', '{{#Chem1.3}}', '{{#Chem1.4}}', '{{#Chem1.5}}', '{{#Chem1.6}}']
  ]);
  const docBody = {
    _tables: [eqTable, chTable, riskTable],
    _replacements: [],
    getNumChildren: () => 0,
    getTables: () => docBody._tables,
    getParagraphs: () => [],
    replaceText: (pat, rep) => { docBody._replacements.push({ pat, rep }); },
    appendParagraph: () => ({}),
    appendTable: () => ({})
  };
  const docTab = {
    getId: () => 't.newtab1',
    getTitle: () => 'Thu P6, Nov-26',
    asDocumentTab: () => ({ getBody: () => docBody, newRange: () => ({ addElement: () => ({ build: () => ({}) }) }), addNamedRange: () => {} })
  };

  const scriptProps = {
    STUDENT_SHEET_ID: 'STU_ID',
    BACKEND_SHEET_ID: 'BCK_ID',
    TEMPLATE_DOC_ID: 'TPL_ID',
    TEST_DOC_ID: 'TST_ID',
    PROPOSAL_GENERATOR_SHEET_ID: 'PRP_ID',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/DEV/dev',
    SUPERADMIN_EMAIL: 'nattapat.poo@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '9999'
  };

  const sandbox = {
    console, Date, Math, JSON, Set, Map, Array, Object, String, Number, RegExp, Error,
    Logger: { log: () => {} },
    Utilities: {
      sleep: () => {},
      getUuid: () => '12345678-abcd-4000-8000-000000000000',
      formatDate: (d, tz, fmt) => {
        if (fmt === 'yyyy-MM-dd') return todayStr;
        if (fmt === 'yyyyMMdd-HHmmss') return '20261125-090000';
        if (fmt === 'yyyyMMdd-HHmm') return '20261125-0900';
        if (fmt === 'MMM-dd') return 'Nov-26';
        if (fmt === 'EEE') return 'Thu';
        return '2026-11-25 09:00';
      }
    },
    Session: { getActiveUser: () => ({ getEmail: () => activeEmail }), getEffectiveUser: () => ({ getEmail: () => 'nattapat.poo@mahidol.ac.th' }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => scriptProps[k] || null, setProperty: (k, v) => { scriptProps[k] = v; }, setProperties: o => Object.assign(scriptProps, o) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    SpreadsheetApp: {
      flush: () => {},
      newDataValidation: () => ({ requireValueInList: () => ({ setAllowInvalid: () => ({ build: () => ({}) }), build: () => ({}) }) }),
      openById: (id) => ({
        getSheetByName: n => (id === 'STU_ID' ? studentSheets[n] : backendSheets[n]) || null,
        insertSheet: n => { const s = makeSheet(n); if (id === 'BCK_ID') backendSheets[n] = s; return s; }
      })
    },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'P', TABLE: 'T' },
      openById: () => ({
        getTabs: () => [docTab],
        getTab: () => docTab,
        saveAndClose: () => {}
      })
    },
    Docs: { Documents: { batchUpdate: () => ({ replies: [{ addDocumentTab: { tabProperties: { tabId: 't.newtab1' } } }] }) } },
    Drive: { Permissions: { create: () => {} } },
    GmailApp: { getAliases: () => ['talt.muids@mahidol.ac.th'], sendEmail: (to, subject, body, optsObj) => sentEmails.push({ to, subject, body, opts: optsObj }) },
    MailApp: { sendEmail: (optsObj) => sentEmails.push(optsObj) },
    UrlFetchApp: { fetch: (url, params) => { sentChats.push({ url, payload: JSON.parse(params.payload) }); return { getResponseCode: () => 200 }; } }
  };

  vm.createContext(sandbox);
  ['00_Config.js', '01_AuthService.js', '02_DatabaseService.js', '03_InventoryService.js', '04_DocService.js', '05_NotificationService.js', '06_Router.js', '07_BookingMutations.js']
    .forEach(f => vm.runInContext(fs.readFileSync(path.join(APP_SCRIPT_DIR, f), 'utf8'), sandbox, { filename: f }));

  return { sandbox, studentSheets, backendSheets, sentEmails, sentChats, riskTable, eqTable };
}

function runV335Tests() {
  const results = [];
  const test = (id, desc, fn) => {
    try { fn(); results.push({ id, passed: true }); console.log(`PASS: ${id} ${desc}`); }
    catch (err) { results.push({ id, passed: false, err }); console.error(`FAIL: ${id} ${desc} -> ${err.stack || err.message}`); }
  };

  test('TC-V335A-01', 'Version v3.3.6b, EXPIRED status, 17 Subjects & 6 Hazards Risk Topics configured', () => {
    const env = loadV335GasEnv();
    const cfg = vm.runInContext('ECOSYSTEM_CONFIG', env.sandbox);
    assert.strictEqual(cfg.APP_VERSION, 'v3.3.6b');
    assert(cfg.QUEUE_STATUSES.includes('EXPIRED'));
    assert.strictEqual(cfg.LAB_CLASS_SUBJECTS.length, 17);
    assert.deepStrictEqual(Array.from(cfg.RISK_TOPICS), [
      'Chemical Hazards',
      'Thermal (Heat & Cold) Hazards',
      'Sharps & Glassware Hazards',
      'Biological & Microbial Hazards',
      'Electrical Hazards',
      'Mechanical & Physical Hazards'
    ]);
  });

  test('TC-V335A-02', 'Bulk Actions block Bulk Approve & student deletion, enforce PIN on BLK- delete, and send 0 notifications', () => {
    const header = ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON', 'Subject', 'Risk Assessment JSON', 'Source Booking ID'];
    const stuRow = ['t.stu1', '2026-11-25 08:00', '2026-11-26', 'P6', 'G10-01: Yeast Test', 'G10', 'Mint, Beam', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Bio Lab 1', 'Ms.Fern', 'APPROVED', '[]', '[]', '', '', 'Thu P6, Nov-26', 'p', 'w', '', '[]', '', '[]', ''];
    const blkRow = ['BLK-01', '2026-11-25 08:05', '2026-11-27', 'P4', 'Gen.Bio Osmosis', 'CLASS', 'Lab Class', '', 'Staff', 'Bio Lab 1', 'Staff', 'UNAVAILABLE (Lab Class)', '[]', '[]', '', '', '', '', '', '', '[]', '', '[]', ''];
    const env = loadV335GasEnv({ queueRows: [header, stuRow, blkRow] });

    const bulkAppRes = env.sandbox.apiBulkManageBookingLogs({ action: 'APPROVED', rowNums: [2] });
    assert.strictEqual(bulkAppRes.ok, false, 'Bulk Approve must be rejected');

    const delStuRes = env.sandbox.apiBulkManageBookingLogs({ action: 'DELETE_FROM_LOGS', rowNums: [2], adminPin: '9999' });
    assert.strictEqual(delStuRes.ok, false, 'Deleting student bookings must be rejected even with PIN');

    const assignStuRes = env.sandbox.apiBulkManageBookingLogs({ action: 'ASSIGN_TALT', rowNums: [2], supervisor: 'Mr.Mek' });
    assert.strictEqual(assignStuRes.ok, false, 'Bulk Assign TALT applies to BLK- Lab Classes only');

    const badPinDel = env.sandbox.apiBulkManageBookingLogs({ action: 'DELETE_FROM_LOGS', rowNums: [3], adminPin: '0000' });
    assert.strictEqual(badPinDel.ok, false, 'Delete Lab Class requires valid Admin PIN');

    const assignOk = env.sandbox.apiBulkManageBookingLogs({ action: 'ASSIGN_TALT', rowNums: [3], supervisor: 'Mek' });
    assert.strictEqual(assignOk.ok, true, assignOk.message);
    assert.strictEqual(env.backendSheets.Queue._rows[2][10], 'Mr.Mek');

    const bulkRejOk = env.sandbox.apiBulkManageBookingLogs({ action: 'REJECT', rowNums: [2], feedback: 'Cancelled bulk test' });
    assert.strictEqual(bulkRejOk.ok, true, bulkRejOk.message);
    assert.strictEqual(env.backendSheets.Queue._rows[1][11], 'REJECTED');
    assert.strictEqual(env.sentEmails.length, 0, 'Bulk actions must send 0 emails');
    assert.strictEqual(env.sentChats.length, 0, 'Bulk actions must send 0 Space messages');

    const delBlkOk = env.sandbox.apiBulkManageBookingLogs({ action: 'DELETE_FROM_LOGS', rowNums: [3], adminPin: '9999' });
    assert.strictEqual(delBlkOk.ok, true, delBlkOk.message);
    assert.strictEqual(env.backendSheets.Queue._rows.length, 2, 'Only BLK- row deleted; student row preserved');
  });

  test('TC-V335A-03', 'TALT supervising BLK- Lab Class is hard-blocked from slot approval', () => {
    const header = ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON', 'Subject', 'Risk Assessment JSON', 'Source Booking ID'];
    const stuRow = ['t.stu1', '2026-11-25 08:00', '2026-11-26', 'P6', 'G10-01: Yeast Test', 'G10', 'Mint, Beam', 'student1@student.mahidol.ac.th', 'Ms.Fay', '', '', 'PENDING', '[]', '[]', '', '', 'Thu P6, Nov-26', 'p', 'w', '', '[]', '', '[]', ''];
    const blkRow = ['BLK-01', '2026-11-25 08:05', '2026-11-26', 'P6', 'Gen.Bio Osmosis', 'CLASS', 'Lab Class', '', 'Staff', 'Bio Lab 2', 'Mr.Mek', 'UNAVAILABLE (Lab Class)', '[]', '[]', '', '', '', '', '', '', '[]', 'Gen.Bio', '[]', ''];
    const env = loadV335GasEnv({ queueRows: [header, stuRow, blkRow] });

    const conflictRes = env.sandbox.apiProcessTaltDecision({
      rowNum: 2, status: 'APPROVED', labRoom: 'Bio Lab 1', supervisor: 'Mr.Mek', feedback: '', equipment: [], chemicals: []
    });
    assert.strictEqual(conflictRes.ok, false, 'TALT supervising BLK- class must be hard-blocked');
    assert(conflictRes.message.includes('Lab Class'));

    const okRes = env.sandbox.apiProcessTaltDecision({
      rowNum: 2, status: 'APPROVED', labRoom: 'Bio Lab 1', supervisor: 'Ms.Fern', feedback: '', equipment: [], chemicals: []
    });
    assert.strictEqual(okRes.ok, true, okRes.message);
  });

  test('TC-V335A-04', 'Unlisted items allowed, Distilled water = BRING OWN, Risk Assessment fallback & Ms. Fern email note', () => {
    const env = loadV335GasEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
    const subRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: '2026-11-26',
      period: 'P6',
      equipment: [
        { fromLab: 'Yes', name: 'Custom Unlisted Widget', qty: 1 },
        { fromLab: 'Yes', name: '[Prep] Autoclave', qty: 1 },
        { fromLab: 'Yes', name: 'Incubator', qty: 1 }
      ],
      chemicals: [
        { fromLab: 'Yes', name: 'Distilled water', state: 'Liquid', concentration: 'Pure', qty: 100, unit: 'mL' }
      ],
      procedure: 'Run test',
      wasteDisposal: 'Sink',
      notes: '',
      riskAssessment: [{ topic: 'Chemical Hazards', risk: 'Irritant', measure: 'Goggles' }],
      sourceBookingId: 't.prev99'
    });
    assert.strictEqual(subRes.ok, true, subRes.message);
    const savedChems = JSON.parse(env.backendSheets.Queue._rows[1][13]);
    assert.strictEqual(savedChems[0].fromLab, 'No, Bring your own', 'Distilled water must be coerced to BRING OWN');
    assert.strictEqual(savedChems[0].approval, 'Bring own');
    assert.strictEqual(env.riskTable._rows[1][1].text, 'Irritant');
    assert.strictEqual(env.riskTable._rows[2][1].text, "Students haven't identified the relevant risk");
    assert.strictEqual(env.riskTable._rows[2][2].text, "Students haven't identified a safety measure");
    assert.strictEqual(env.backendSheets.Queue._rows[1][23], 't.prev99');

    // Space message uses 5-line cardsV2 template with review link (+ openDoc=1)
    const spaceCard = env.sentChats[0].payload.cardsV2[0].card;
    assert.strictEqual(spaceCard.header.title, '📥 Booking Submitted');
    assert(spaceCard.sections[0].widgets[0].textParagraph.text.includes('G10-01: Yeast Test'));
    assert(spaceCard.sections[0].widgets[1].textParagraph.text.includes('Mint, Beam | 10-1'));
    assert(spaceCard.sections[0].widgets[1].textParagraph.text.includes('#64748b'));
    assert(spaceCard.sections[0].widgets[2].textParagraph.text.includes('P6 |'));
    const cardBtnUrl = spaceCard.sections[0].widgets[3].buttonList.buttons[0].onClick.openLink.url;
    assert(cardBtnUrl.includes('bookingId=') && cardBtnUrl.includes('openDoc=1'));

    // Decision email renders pink/red Bring own & single Ms. Fern note
    const envStaff = loadV335GasEnv({ queueRows: env.backendSheets.Queue._rows });
    const decRes = envStaff.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      status: 'APPROVED',
      labRoom: 'Bio Lab 1',
      supervisor: 'Ms.Fern',
      feedback: 'Approved',
      equipment: [
        { fromLab: 'Yes', name: 'Custom Unlisted Widget', qty: 1, approval: 'Approved' },
        { fromLab: 'Yes', name: '[Prep] Autoclave', qty: 1, approval: 'Approved' },
        { fromLab: 'Yes', name: 'Incubator', qty: 1, approval: 'Approved' }
      ],
      chemicals: savedChems
    });
    assert.strictEqual(decRes.ok, true, decRes.message);
    const mailHtml = envStaff.sentEmails[0].opts.htmlBody;
    assert(mailHtml.includes('#fce7f3') && mailHtml.includes('#dc2626') && mailHtml.includes('Student must bring their own'));
    assert(mailHtml.includes('#dcfce7') && mailHtml.includes('Lab can provide'));
    assert.strictEqual(mailHtml.split('Ms. Fern').length - 1, 1, 'Ms. Fern note must appear once (deduplicated)');
  });

  test('TC-V335A-05', 'Past-date NEEDS CLARIFICATION auto-expires to EXPIRED & releases display-name release note', () => {
    const header = ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON', 'Subject', 'Risk Assessment JSON', 'Source Booking ID'];
    const pastClarifyRow = ['t.old1', '2026-11-10 08:00', '2026-11-20', 'P6', 'G10-01: Yeast Test', 'G10', 'Mint, Beam', 'student1@student.mahidol.ac.th', 'Ms.Fay', '', '', 'NEEDS CLARIFICATION', '[]', '[]', '', 'Clarify qty', 'Fri P6, Nov-20', 'p', 'w', '', '[]', '', '[]', ''];
    const blkRow = ['BLK-01', '2026-11-25 08:05', '2026-11-27', 'P4', 'Gen.Bio Osmosis', 'CLASS', 'Lab Class', '', 'Staff', 'Bio Lab 1', 'Staff', 'UNAVAILABLE (Lab Class)', '[]', '[]', '', '', '', '', '', '', '[]', 'Gen.Bio', '[]', ''];
    const env = loadV335GasEnv({ queueRows: [header, pastClarifyRow, blkRow], todayStr: '2026-11-25' });

    const initRes = env.sandbox.apiGetInitialAppData();
    assert.strictEqual(initRes.ok, true);
    assert.strictEqual(env.backendSheets.Queue._rows[1][11], 'EXPIRED', 'Past-date NEEDS CLARIFICATION must transition to EXPIRED');
    assert.strictEqual(initRes.data.clarificationCount, 0, 'Expired row must not count in clarificationCount');

    const relRes = env.sandbox.apiManageLabClassBlock({ rowNum: 3, action: 'release', reason: 'Holiday' });
    assert.strictEqual(relRes.ok, true);
    assert(env.backendSheets.Queue._rows[2][15].includes('Lab Class released by Mr.Mek'), 'Release note must use display name, not email');
    assert(!env.backendSheets.Queue._rows[2][15].includes('@'));
  });

  test('TC-V335A-06', 'Stealth Admin JSON Export & Missing-Only Import + Subject Mass-Edit', () => {
    const header = ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON', 'Subject', 'Risk Assessment JSON', 'Source Booking ID'];
    const blk1 = ['BLK-01', '2026-11-25 08:05', '2026-11-26', 'P6', 'Gen.Bio Osmosis', 'CLASS', 'Lab Class', '', 'Staff', 'Bio Lab 1', 'Staff', 'UNAVAILABLE (Lab Class)', '[]', '[]', '', '', '', '', '', '', '[]', '', '[]', ''];
    const blk2 = ['BLK-02', '2026-11-25 08:06', '2026-11-27', 'P4', 'Gen.Bio Osmosis', 'CLASS', 'Lab Class', '', 'Staff', 'Bio Lab 1', 'Staff', 'UNAVAILABLE (Lab Class)', '[]', '[]', '', '', '', '', '', '', '[]', '', '[]', ''];
    const env = loadV335GasEnv({ queueRows: [header, blk1, blk2] });

    const massRes = env.sandbox.apiMassUpdateLabClassSubject({ matchTitle: 'Gen.Bio Osmosis', subject: 'Gen.Bio' });
    assert.strictEqual(massRes.ok, true, massRes.message);
    assert.strictEqual(env.backendSheets.Queue._rows[1][21], 'Gen.Bio');
    assert.strictEqual(env.backendSheets.Queue._rows[2][21], 'Gen.Bio');

    const expRes = env.sandbox.apiAdminExportDataCategory('9999', 'lab_classes');
    assert.strictEqual(expRes.ok, true, expRes.message);
    const parsedExp = JSON.parse(expRes.data.jsonText);
    assert.strictEqual(parsedExp.recordCount, 2);

    // Import containing 1 duplicate (BLK-01) + 1 missing (BLK-99) -> adds only BLK-99
    parsedExp.records[1] = Object.assign({}, parsedExp.records[1], { bookingId: 'BLK-99', date: '2026-11-27', period: 'P5' });
    const prevRes = env.sandbox.apiAdminPreviewImportData('9999', 'lab_classes', JSON.stringify(parsedExp));
    assert.strictEqual(prevRes.ok, true);
    assert.strictEqual(prevRes.data.toAddCount, 1);
    assert.strictEqual(prevRes.data.skippedCount, 1);

    const commitRes = env.sandbox.apiAdminCommitImportData('9999', 'lab_classes', JSON.stringify(parsedExp));
    assert.strictEqual(commitRes.ok, true);
    assert.strictEqual(commitRes.data.addedCount, 1);
    assert.strictEqual(env.backendSheets.Queue._rows.length, 4);
  });

  test('TC-V335A-07', 'Client UI: Refresh icon, green pills, lunch labels, hidden My Bookings in staff view & no default block room', () => {
    const headerHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Header.html'), 'utf8');
    const weeklyHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'WeeklyView.html'), 'utf8');
    const dailyHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'DailyView.html'), 'utf8');
    const logsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'BookingLogs.html'), 'utf8');
    const resetJs = fs.readFileSync(path.join(APP_SCRIPT_DIR, '99_ProductionReset.js'), 'utf8');

    assert(headerHtml.includes('id="btnHeaderRefresh"') && headerHtml.includes('id="btnOnboardingGuide"'));
    assert(weeklyHtml.indexOf('Prev Week') < weeklyHtml.indexOf('This Week') && weeklyHtml.indexOf('This Week') < weeklyHtml.indexOf('Next Week'));
    assert(weeklyHtml.includes('id="weeklyThisWeekBtn" class="btn btn-nav-green"'));
    assert(dailyHtml.includes('id="dailyTodayBtn" class="btn btn-nav-green'));
    assert(logsHtml.includes('id="logSelectAllChk"') && !logsHtml.includes('Bulk Approve'));
    assert(!resetJs.includes('clearBookedLabClasses'));

    const { jsCode } = readCombinedClientScripts(APP_SCRIPT_DIR);
    const elements = {};
    const makeEl = (id) => {
      if (!elements[id]) {
        const cls = new Set();
        elements[id] = {
          id, value: '', innerText: '', innerHTML: '', disabled: false, checked: false, options: [], children: [], style: {}, dataset: {},
          scrolledTo: false,
          classList: { add: c => cls.add(c), remove: c => cls.delete(c), toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))), contains: c => cls.has(c) },
          add: (opt) => elements[id].options.push(opt),
          addEventListener: () => {},
          closest: () => null,
          querySelector: () => null,
          querySelectorAll: () => [],
          appendChild: () => {},
          scrollIntoView: () => { elements[id].scrolledTo = true; },
          focus: () => {}
        };
      }
      return elements[id];
    };
    const cSandbox = {
      window: { scrollTo: () => {}, addEventListener: () => {} },
      navigator: { userAgent: 'Mozilla/5.0', platform: 'Win32', maxTouchPoints: 0 },
      document: {
        getElementById: makeEl,
        querySelector: (sel) => (sel && sel.startsWith('#') ? makeEl(sel.slice(1)) : null),
        querySelectorAll: () => [],
        createElement: () => makeEl('tmp'),
        addEventListener: () => {},
        removeEventListener: () => {}
      },
      Option: function (text, value) { return { text, value }; },
      google: { script: { run: {} } },
      console, Date, Math, Array, Object, String, Number, Set, Promise
    };
    vm.createContext(cSandbox);
    vm.runInContext(jsCode, cSandbox);
    vm.runInContext(`
      initForm({
        appVersion: 'v3.3.6b',
        userEmail: 'nattapat.poo@mahidol.ac.th',
        isStaff: true, isTalt: true, isObserver: false,
        todayStr: '2026-11-25',
        allSchoolDates: ['2026-11-26'], sortedDates: ['2026-11-26'], bookableDates: ['2026-11-26'], taltBookableDates: ['2026-11-26'],
        dateMetaMap: { '2026-11-26': { date: '2026-11-26', dayType: 'B', bellSchedule: 'Regular', periods: ['P4', 'P5', 'P6', 'P8'] } },
        projects: [{ projectId: 'G10-01', name: 'Yeast Test', grade: 'G10', allowedLunch: 'P6', members: 'Mint', emails: 's@student.mahidol.ac.th', teacher: 'Ms.Fay', docUrl: '' }],
        rooms: ['Chem Lab 2', 'Bio Lab 1', 'Bio Lab 2'],
        supervisors: [{ name: 'Mek', displayName: 'Mr.Mek', email: 'nattapat.poo@mahidol.ac.th', role: 'Admin' }],
        labClassSubjects: ['Gen.Bio', 'Gen.Chem'],
        riskTopics: ['Chemical Hazards', 'Thermal (Heat & Cold) Hazards', 'Sharps & Glassware Hazards', 'Biological & Microbial Hazards', 'Electrical Hazards', 'Mechanical & Physical Hazards'],
        periodLunchLabels: { P4: 'P4 (G11 Lunch)', P5: 'P5 (G12 Lunch)', P6: 'P6 (G10 Lunch)' },
        inventory: [], activeBookings: [], allQueueRecords: [], pendingQueue: [], auditLogs: [], chemicalPrepLogs: []
      });
      document.getElementById('projectSelect').value = '0';
      document.getElementById('dateSelect').value = '2026-11-26';
      onBookingDateChange();
    `, cSandbox);

    assert(elements['navMyBookingsBtn'].classList.contains('hidden'), 'My Bookings must be hidden in Staff Admin View');
    assert(!elements['blockRoomRadios'].innerHTML.includes('checked'), 'Room Blocker must have no default room selected');
    const pTexts = elements['periodSelect'].options.map(o => o.text);
    assert(pTexts.includes('P4 (G11 Lunch)') && pTexts.includes('P5 (G12 Lunch)') && pTexts.includes('P6 (G10 Lunch)'), 'Period labels must match lunch mapping');
    assert.strictEqual(vm.runInContext("getSupervisorDisplayName('nattapat.poo@mahidol.ac.th')", cSandbox), 'Mr.Mek');
  });

  test('TC-V335B-01', 'v3.3.5b Tutorial reset per version, 6 Hazards subtitles/examples, compact Booking Logs & section auto-scroll', () => {
    const formHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'BookingForm.html'), 'utf8');
    const logsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'BookingLogs.html'), 'utf8');
    assert(formHtml.includes('id="btnHelpRiskSection"') && formHtml.includes("startBookingSectionHelp('risk')"));
    assert(logsHtml.includes('class="log-table-compact"'));

    // 1. Version-scoped TutorialStatus reset (v3.3.0a completed row restarts as false in v3.3.5b)
    const envTut = loadV335GasEnv({
      activeEmail: 'nattapat.poo@mahidol.ac.th',
      tutorialRows: [
        ['ActorEmail', 'Role', 'StudentCompleted', 'TeacherCompleted', 'StaffCompleted', 'LastAction', 'UpdatedAt', 'AppVersion'],
        ['nattapat.poo@mahidol.ac.th', 'Admin', true, false, true, 'COMPLETED', '2026-11-28 08:00:00', 'v3.3.0a']
      ]
    });
    const staleStatus = envTut.sandbox.getUserTutorialStatus_('nattapat.poo@mahidol.ac.th');
    assert.strictEqual(staleStatus.studentDone, false, 'Old v3.3.0a tutorial flag must reset cleanly');
    assert.strictEqual(staleStatus.staffDone, false, 'Old v3.3.0a staff tutorial flag must reset cleanly');

    const updated = envTut.sandbox.setUserTutorialStatus_('nattapat.poo@mahidol.ac.th', 'Admin', 'staff', 'COMPLETED');
    assert.strictEqual(updated.staffDone, true);
    assert.strictEqual(updated.studentDone, false, 'Old-version studentDone must NOT leak into new v3.3.5b row');
    assert.strictEqual(envTut.sandbox.getUserTutorialStatus_('nattapat.poo@mahidol.ac.th').staffDone, true);

    // 2. Client VM: Risk subtitles/examples, new v3.3.5b Tutorial steps, Compact Logs + Expand↗ auto-scroll
    const { jsCode } = readCombinedClientScripts(APP_SCRIPT_DIR);
    const elements = {};
    const makeEl = (id) => {
      if (!elements[id]) {
        const cls = new Set();
        elements[id] = {
          id, value: '', innerText: '', innerHTML: '', disabled: false, checked: false, options: [], children: [], style: {}, dataset: {},
          scrolledTo: false,
          classList: { add: c => cls.add(c), remove: c => cls.delete(c), toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))), contains: c => cls.has(c) },
          add: (opt) => elements[id].options.push(opt),
          addEventListener: () => {},
          closest: () => null,
          querySelector: () => null,
          querySelectorAll: () => [],
          appendChild: () => {},
          setAttribute: () => {},
          scrollIntoView: () => { elements[id].scrolledTo = true; },
          focus: () => {}
        };
      }
      return elements[id];
    };
    let modalScrollTarget = null;
    const dynamicIds = {};
    const docGetById = (id) => {
      const el = makeEl(id);
      if (id === 'modalBodyContent') {
        if (!el._wrapped) {
          el._wrapped = true;
          let raw = el.innerHTML;
          Object.defineProperty(el, 'innerHTML', {
            get: () => raw,
            set: (v) => {
              raw = String(v || '');
              ['slotRecordedFormBox', 'slotDetailChemSection', 'slotDetailEquipSection', 'slotDetailFeedbackSection'].forEach(sid => {
                if (raw.includes(`id="${sid}"`)) dynamicIds[sid] = true;
              });
            }
          });
        }
      }
      return el;
    };
    const cSandbox = {
      window: { scrollTo: () => {}, addEventListener: () => {}, removeEventListener: () => {} },
      navigator: { userAgent: 'Mozilla/5.0', platform: 'Win32', maxTouchPoints: 0 },
      document: {
        getElementById: (id) => {
          const el = docGetById(id);
          if (id === 'slotDetailChemSection') {
            el.scrollIntoView = () => { modalScrollTarget = id; };
          }
          return el;
        },
        querySelector: (sel) => (sel && sel.startsWith('#') ? makeEl(sel.slice(1)) : null),
        querySelectorAll: () => [],
        createElement: () => makeEl('tmp'),
        addEventListener: () => {},
        removeEventListener: () => {}
      },
      Option: function (text, value) { return { text, value }; },
      google: { script: { run: {} } },
      console, Date, Math, Array, Object, String, Number, Set, Promise
    };
    vm.createContext(cSandbox);
    vm.runInContext(jsCode, cSandbox);
    vm.runInContext(`
      initForm({
        appVersion: 'v3.3.6b',
        userEmail: 'nattapat.poo@mahidol.ac.th',
        isStaff: true, isTalt: true, isObserver: false,
        todayStr: '2026-11-25',
        allSchoolDates: ['2026-11-26'], sortedDates: ['2026-11-26'], bookableDates: ['2026-11-26'], taltBookableDates: ['2026-11-26'],
        dateMetaMap: { '2026-11-26': { date: '2026-11-26', dayType: 'B', bellSchedule: 'Regular', periods: ['P4', 'P5', 'P6', 'P8'] } },
        projects: [{ projectId: 'G10-01', name: 'Yeast Test', grade: 'G10', allowedLunch: 'P6', members: 'Mint', emails: 's@student.mahidol.ac.th', teacher: 'Ms.Fay', docUrl: '' }],
        rooms: ['Chem Lab 2', 'Bio Lab 1', 'Bio Lab 2'],
        supervisors: [{ name: 'Mek', displayName: 'Mr.Mek', email: 'nattapat.poo@mahidol.ac.th', role: 'Admin' }],
        labClassSubjects: ['Gen.Bio'],
        riskTopics: ['Chemical Hazards', 'Thermal (Heat & Cold) Hazards', 'Sharps & Glassware Hazards', 'Biological & Microbial Hazards', 'Electrical Hazards', 'Mechanical & Physical Hazards'],
        periodLunchLabels: { P4: 'P4 (G11 Lunch)', P5: 'P5 (G12 Lunch)', P6: 'P6 (G10 Lunch)' },
        tutorialStatus: { studentDone: false, teacherDone: false, staffDone: false },
        inventory: [],
        activeBookings: [],
        allQueueRecords: [{
          rowNum: 2, bookingId: 't.123', date: '2026-11-26', period: 'P6',
          projectId: 'G10-01', projectName: 'G10-01: Yeast Test', grade: 'G10', members: 'Mint',
          teacher: 'Ms.Fay', labRoom: 'Chem Lab 2', supervisor: 'Mr.Mek', status: 'APPROVED',
          equipment: [{ fromLab: 'Yes', name: 'Beaker 50mL', qty: 5 }, { fromLab: 'Yes', name: 'Hotplate', qty: 2 }],
          chemicals: [{ fromLab: 'Yes', name: 'Vinegar', state: 'Liquid', desiredConcValue: 5, desiredConcUnit: '% w/v', qty: 20, unit: 'mL' }],
          feedback: 'Long multi-round clarification feedback text'
        }],
        pendingQueue: [], auditLogs: [], chemicalPrepLogs: []
      });
      renderAllBookingsLogTable();
    `, cSandbox);

    assert(elements['riskAssessmentBody'].innerHTML.includes('risk-topic-sub') && elements['riskAssessmentBody'].innerHTML.includes('risk-topic-example'));
    assert(elements['riskAssessmentBody'].innerHTML.includes('Sharps &amp; Glassware Hazards'));
    const logsBodyHtml = elements['allBookingsLogBody'].innerHTML;
    assert(logsBodyHtml.includes('log-cell-clamp') && logsBodyHtml.includes('Details') && logsBodyHtml.includes("openObserverQueueDetail(2, 'chemicals')"));
    assert(vm.runInContext("getTutorialLocalStorageKey('student')", cSandbox).startsWith('scifair_tut_v2:'));
    assert(vm.runInContext('TUTORIAL_STEPS_BY_TRACK.staff.some(s => s.tabId === "chemPrepTab")', cSandbox), 'Staff tutorial must include Chemical Prep step');
    assert(vm.runInContext('TUTORIAL_STEPS_BY_TRACK.student.some(s => s.targetSelector === "#riskAssessmentSectionWrap")', cSandbox), 'Student tutorial must include Risk Assessment step');
    assert(vm.runInContext('Boolean(BOOKING_SECTION_HELP.risk)', cSandbox), 'Section help must include risk topic');

    // Expand Chemicals -> auto-opens #slotRecordedFormBox & scrolls to #slotDetailChemSection
    vm.runInContext("openObserverQueueDetail(2, 'chemicals')", cSandbox);
    assert.strictEqual(dynamicIds['slotDetailChemSection'], true);
    assert.strictEqual(elements['slotRecordedFormBox'].classList.contains('hidden'), false, 'Expanding Chemicals must auto-open #slotRecordedFormBox');
    assert.strictEqual(modalScrollTarget, 'slotDetailChemSection', 'Modal must auto-scroll directly to #slotDetailChemSection');
    assert(elements['slotDetailChemSection'].classList.contains('detail-focus-highlight'));
  });

  test('TC-V336A-01', 'v3.3.6b Print Prep Sheets, Ask-Lab-First + Unlisted Amber Cue, Multiline Ctrl+Enter Clarify, Waste Table & Native Stealth Pills', () => {
    const formHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'BookingForm.html'), 'utf8');
    const modalsHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'Modals.html'), 'utf8');
    const dailyHtml = fs.readFileSync(path.join(APP_SCRIPT_DIR, 'DailyView.html'), 'utf8');
    assert(formHtml.includes('waste-warning-banner') && formHtml.includes('DO NOT write "Ask teacher"'));
    assert(modalsHtml.includes('class="stealth-pill"') && modalsHtml.includes('textarea id="revClarQ_proc"'));
    assert(dailyHtml.includes('id="dailyPrintPrepBar"') && dailyHtml.includes("printRoomDailyPrepSheet('Chem Lab 2')"));

    // 1. Server Waste Disposal Table validation (blocks blank + blocks "Ask teacher", accepts valid 3-col rows)
    const env = loadV335GasEnv({ activeEmail: 'student1@student.mahidol.ac.th' });
    const blankWasteRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01', date: '2026-11-26', period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 1 }],
      chemicals: [], procedure: 'Test', notes: '',
      wasteDisposalItems: [{ item: '1M HCl', treatment: '', disposal: 'Sink' }]
    });
    assert.strictEqual(blankWasteRes.ok, false, 'Blank treatment cell must block submission');
    assert(blankWasteRes.message.includes('blank field'));

    const askTeacherRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01', date: '2026-11-26', period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 1 }],
      chemicals: [], procedure: 'Test', notes: '',
      wasteDisposalItems: [{ item: '1M HCl', treatment: 'Ask teacher', disposal: 'Sink' }]
    });
    assert.strictEqual(askTeacherRes.ok, false, 'Writing "Ask teacher" must block submission');
    assert(askTeacherRes.message.includes('Ask teacher'));

    const okWasteRes = env.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01', date: '2026-11-26', period: 'P6',
      equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 1 }],
      chemicals: [], procedure: 'Test', notes: '',
      wasteDisposalItems: [{ item: '1M HCl', treatment: 'Neutralize with NaHCO3', disposal: 'Sink with excess water' }]
    });
    assert.strictEqual(okWasteRes.ok, true, okWasteRes.message);
    assert(env.backendSheets.Queue._rows[1][18].includes('Neutralize with NaHCO3'));

    // 2. Client VM: Ask-Lab-First sorting + Unlisted amber cue + Ctrl+Enter newline + Dynamic Room Prep Print (student-only)
    const { jsCode } = readCombinedClientScripts(APP_SCRIPT_DIR);
    const elements = {};
    const makeEl = (id) => {
      if (!elements[id]) {
        const cls = new Set();
        elements[id] = {
          id, value: '', innerText: '', innerHTML: '', disabled: false, checked: false, options: [], children: [], style: {}, dataset: {},
          classList: { add: c => cls.add(c), remove: c => cls.delete(c), toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))), contains: c => cls.has(c) },
          add: (opt) => elements[id].options.push(opt),
          addEventListener: () => {},
          closest: () => null,
          querySelector: () => null,
          querySelectorAll: () => [],
          appendChild: () => {},
          setAttribute: () => {},
          focus: () => {}
        };
      }
      return elements[id];
    };
    const cSandbox = {
      window: { scrollTo: () => {}, addEventListener: () => {}, removeEventListener: () => {} },
      navigator: { userAgent: 'Mozilla/5.0', platform: 'Win32', maxTouchPoints: 0 },
      document: {
        getElementById: makeEl,
        querySelector: (sel) => (sel && sel.startsWith('#') ? makeEl(sel.slice(1)) : null),
        querySelectorAll: () => [],
        createElement: () => makeEl('tmp'),
        addEventListener: () => {},
        removeEventListener: () => {}
      },
      Option: function (text, value) { return { text, value }; },
      google: { script: { run: {} } },
      console, Date, Math, Array, Object, String, Number, Set, Map, Promise
    };
    vm.createContext(cSandbox);
    vm.runInContext(jsCode, cSandbox);
    vm.runInContext(`
      initForm({
        appVersion: 'v3.3.6b',
        userEmail: 'nattapat.poo@mahidol.ac.th',
        isStaff: true, isTalt: true, isObserver: false,
        todayStr: '2026-11-25',
        allSchoolDates: ['2026-11-26'], sortedDates: ['2026-11-26'], bookableDates: ['2026-11-26'], taltBookableDates: ['2026-11-26'],
        dateMetaMap: { '2026-11-26': { date: '2026-11-26', dayType: 'B', bellSchedule: 'Regular', periods: ['P4', 'P5', 'P6', 'P8'] } },
        projects: [{ projectId: 'G10-01', name: 'Yeast Test', grade: 'G10', allowedLunch: 'P6', members: 'Mint', emails: 's@student.mahidol.ac.th', teacher: 'Ms.Fay', docUrl: '' }],
        rooms: ['Chem Lab 2', 'Bio Lab 1', 'Bio Lab 2'],
        supervisors: [{ name: 'Mek', displayName: 'Mr.Mek', email: 'nattapat.poo@mahidol.ac.th', role: 'Admin' }],
        inventory: [{ category: 'Equipment', name: 'Beaker 100mL', type: 'Tool', totalStock: 20 }],
        activeBookings: [],
        pendingQueue: [{
          rowNum: 2, bookingId: 't.rev1', date: '2026-11-26', period: 'P6',
          projectId: 'G10-01', projectName: 'G10-01: Yeast Test', grade: 'G10', members: 'Mint', teacher: 'Ms.Fay',
          status: 'PENDING',
          equipment: [
            { fromLab: 'No, Bring your own', name: 'Own Scissors', qty: 1 },
            { fromLab: 'Yes', name: 'Mystery Unlisted Tool', qty: 2 },
            { fromLab: 'Yes', name: 'Beaker 100mL', qty: 3 }
          ],
          chemicals: [],
          wasteDisposal: JSON.stringify([{ item: '1M HCl', treatment: 'Neutralize', disposal: 'Sink' }])
        }],
        allQueueRecords: [
          {
            rowNum: 3, bookingId: 't.app1', date: '2026-11-26', period: 'P4',
            projectId: 'G11-01', projectName: 'G11-01: Acid Lab', labRoom: 'Chem Lab 2', supervisor: 'Mr.Mek', status: 'APPROVED',
            equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 2, approval: 'Approved' }], chemicals: []
          },
          {
            rowNum: 4, bookingId: 't.app2', date: '2026-11-26', period: 'P6',
            projectId: 'G10-02', projectName: 'G10-02: Enzyme Lab', labRoom: 'Chem Lab 2', supervisor: 'Mr.Mek', status: 'APPROVED',
            equipment: [{ fromLab: 'Yes', name: 'Beaker 100mL', qty: 4, approval: 'Approved' }], chemicals: []
          },
          {
            rowNum: 5, bookingId: 'BLK-01', date: '2026-11-26', period: 'P5',
            projectId: 'CLASS', projectName: 'AP Chem', labRoom: 'Chem Lab 2', supervisor: 'Staff', status: 'UNAVAILABLE (Lab Class)',
            equipment: [{ fromLab: 'Yes', name: 'Hotplate', qty: 10, approval: 'Approved' }], chemicals: []
          }
        ],
        auditLogs: [], chemicalPrepLogs: []
      });
      openReviewBookingModal(2);
    `, cSandbox);

    const revEqHtml = elements['revEquipBody'].innerHTML;
    assert(revEqHtml.indexOf('Mystery Unlisted Tool') < revEqHtml.indexOf('Own Scissors'), 'Ask the lab items must sort above Bring own items');
    assert(revEqHtml.includes('rev-row-unlisted') && revEqHtml.includes('Not in Inventory'), 'Unlisted Ask-the-lab item must show amber cue');
    assert(revEqHtml.includes('<textarea id="revClarQ_eq_1"'), 'Clarification inputs must be multiline textareas');

    // Ctrl+Enter newline insertion
    const mockTa = { value: 'Line1', selectionStart: 5, selectionEnd: 5, setSelectionRange: () => {} };
    cSandbox.handleClarifyTextareaKeydown({ key: 'Enter', ctrlKey: true, preventDefault: () => {}, target: mockTa });
    assert.strictEqual(mockTa.value, 'Line1\n', 'Ctrl+Enter must insert newline');

    // Dynamic Room Daily Prep Sheet: includes G11-01 (P4) & G10-02 (P6), merges Beaker 100mL Total=6, omits P5 & excludes BLK-01
    const prep = vm.runInContext("buildRoomDailyPrepHtml('Chem Lab 2', '2026-11-26')", cSandbox);
    assert.strictEqual(prep.bookingsCount, 2, 'Must include only approved student bookings (exclude BLK-)');
    assert(prep.html.includes('G11-01') && prep.html.includes('G10-02') && !prep.html.includes('AP Chem') && !prep.html.includes('>P5<'));
    assert(prep.html.includes('Beaker 100mL') && prep.html.includes('>6<'), 'Overlapping Beaker 100mL must sum to Total 6');
  });

  const failed = results.filter(r => !r.passed);
  console.log(`\n=== v3.3.6b Tests Summary: ${results.length - failed.length}/${results.length} passed ===`);
  if (failed.length > 0) process.exit(1);
}

runV335Tests();
