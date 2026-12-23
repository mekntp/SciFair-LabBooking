/**
 * @file v331-features.test.js
 * @description Offline Node.js unit & integration test suite for v3.3.1a:
 *   - CLEAPSS Lab Inventory columns setup & backfill (non-destructive)
 *   - M <-> % w/v conversion, solid-dissolution, liquid-dilution & volumetric flask splitting (>1000 mL)
 *   - Multi-group Chemical Prep batch tallying, server recomputation, Queue locking & double-prep blocking
 *   - Grade gating (10/11/12/TT), Desired <= Max Conc enforcement, non-hazardous NaCl lock, "Ask the lab" admission & Doc top-sort
 *   - Client UI parity: Booking Form reactive controls, deterministic apparatus warnings, Review "Does the lab have?" pills + TALT dilution badge, Chemical Prep tab + Receipt Modal + Stats Box + ephemeral ? section help
 */

const assert = require('assert');
const vm = require('vm');
const {
  makeSheet,
  makeWorkbook,
  loadAppScriptFiles,
  createClientDomHarness
} = require('./helpers/gas-sandbox');

function createV331Env(options = {}) {
  const activeEmail = options.activeEmail !== undefined ? options.activeEmail : 'admin.test@mahidol.ac.th';
  const cacheStore = {};
  const scriptProps = {
    STUDENT_SHEET_ID: 'STUB_STUDENT_V331',
    BACKEND_SHEET_ID: 'STUB_BACKEND_V331',
    TEMPLATE_DOC_ID: '15t3zceeERnrByaNzc7v2ezr6_fO89ulsTu-4UdeCfy4',
    TEST_DOC_ID: 'SYNTH_TEST_DOC_ID_00000000000001',
    PROPOSAL_GENERATOR_SHEET_ID: 'STUB_PROP',
    WEBAPP_DEV_URL: 'https://script.google.com/macros/s/STUB_DEV/dev',
    SUPERADMIN_EMAIL: 'admin.test@mahidol.ac.th',
    ADMIN_GATEWAY_PIN: '2026',
    TALT_GCHAT_WEBHOOK_URL: ''
  };

  const defaultInventoryRows = [
    [
      'Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes',
      'Formula', 'Molar Mass', 'Max Conc. Value', 'Max Conc. Unit', 'Stock Conc. Value', 'Stock Conc. Unit', 'Min Grade'
    ],
    ['Equipment', 'Hotplate stirrer', 'Equipment', 8, 'pcs', '', '-', '-', '-', '-', '-', '-', '-'],
    ['Equipment', 'Digital Balance', 'Equipment', 6, 'pcs', '2-digit precision', '-', '-', '-', '-', '-', '-', '-'],
    ['Equipment', 'Spatula', 'Equipment', 12, 'pcs', '', '-', '-', '-', '-', '-', '-', '-'],
    ['Equipment', 'Weighing Paper', 'Equipment', '', 'pack', '', '-', '-', '-', '-', '-', '-', '-'],
    ['Equipment', 'Volumetric Flask (100 mL)', 'Equipment', 6, 'pcs', '', '-', '-', '-', '-', '-', '-', '-'],
    ['Equipment', 'Measuring Cylinder (25 mL)', 'Equipment', 10, 'pcs', '', '-', '-', '-', '-', '-', '-', '-'],
    ['Equipment', 'Beaker (250 mL)', 'Equipment', 15, 'pcs', '', '-', '-', '-', '-', '-', '-', '-'],
    ['Equipment', 'Dropper / Pasteur Pipette', 'Equipment', 20, 'pcs', '', '-', '-', '-', '-', '-', '-', '-'],
    ['Chemical', 'Sodium Hydroxide', 'Solid', 500, 'g', 'CLEAPSS Y9', 'NaOH', 40.00, 2.0, 'M', '-', '-', '10'],
    ['Chemical', 'Hydrochloric Acid', 'Liquid', 1000, 'mL', 'CLEAPSS Y9', 'HCl', 36.46, 6.0, 'M', 12, 'M', '10'],
    ['Chemical', 'Sodium Chloride', 'Solid', 1000, 'g', 'CLEAPSS Y7 non-hazardous', 'NaCl', 58.44, '-', '-', '-', '-', '10'],
    ['Chemical', 'Potassium Permanganate', 'Solid', 250, 'g', 'CLEAPSS Y11 oxidizer', 'KMnO4', 158.03, 0.05, 'M', '-', '-', '11'],
    ['Chemical', 'Hydrofluoric Acid', 'Liquid', 100, 'mL', 'TT only restricted', 'HF', 20.01, '-', '-', 20, 'M', 'TT']
  ];

  const studentSheets = {
    'Schedule': makeSheet('Schedule', options.scheduleRows || [
      ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
      ['2026-12-01', 'A', 'Regular', 'P5', '', 'OPEN', '', '', ''],
      ['2026-12-02', 'B', 'Wed', 'P8 (30min)', '', 'OPEN', '', '', ''],
      ['2026-12-03', 'A', 'Regular', 'P6', '', 'OPEN', '', '', '']
    ]),
    'Temp': makeSheet('Temp', options.tempRows || [
      ['Date', 'DayType', 'BellSchedule'],
      ['2026-12-01', 'A', 'Regular'],
      ['2026-12-02', 'B', 'Wed'],
      ['2026-12-03', 'A', 'Regular']
    ]),
    'Projects': makeSheet('Projects', options.projectRows || [
      ['Project ID', 'Project Name', 'Members', 'Section', 'Science Teacher', 'Approval', 'Subject', 'Email Addresses', 'Google Doc URL'],
      ['G10-01', 'Base Titration', 'Alice, Bob', '1001', 'Ms.Fay', 'Approved', 'Chemistry', 'student1@student.mahidol.ac.th', 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit'],
      ['G11-02', 'Redox Lab', 'Cara', '1101', 'Mr.Turner', 'Approved', 'Chemistry', 'student2@student.mahidol.ac.th, student1@student.mahidol.ac.th', 'https://docs.google.com/document/d/1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2/edit']
    ]),
    'Supervisors': makeSheet('Supervisors', [
      ['Supervisor Name', 'Role', 'Email Address', 'Title'],
      ['Mek', 'Admin', 'admin.test@mahidol.ac.th', 'Mr.'],
      ['Mai', 'TA', 'mai@mahidol.ac.th', 'Ms.'],
      ['Fay', 'Teacher', 'teacher.fay@mahidol.ac.th', 'Ms.']
    ]),
    'Lab Inventory': makeSheet('Lab Inventory', options.inventoryRows || defaultInventoryRows)
  };

  const backendSheets = {
    'Config': makeSheet('Config', [
      ['ConfigKey', 'ConfigValue', 'DataType', 'Description', 'LastUpdated'],
      ['APP_VERSION', 'v3.3.1a', 'STRING', 'Active version', '2026-11-28 10:00:00'],
      ['MIN_ADVANCE_BOOKING_DAYS', '0', 'NUMBER', 'Lead time', '2026-11-28 10:00:00'],
      ['IS_LEAD_TIME_LOCK_ENABLED', 'FALSE', 'BOOLEAN', 'Lead lock', '2026-11-28 10:00:00'],
      ['AUTOCLAVE_CUTOFF_PERIOD', 'P6', 'STRING', 'Cutoff', '2026-11-28 10:00:00']
    ]),
    'Queue': makeSheet('Queue', options.queueRows || [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON']
    ]),
    'Logs': makeSheet('Logs', [
      ['Log Timestamp', 'Reviewer Email', 'Booking ID', 'Date', 'Period', 'Project Name', 'Action / Decision', 'Assigned Room', 'Assigned Supervisor', 'TALT Feedback', 'Booking Tab URL', 'Booking Tab']
    ]),
    'Outbox': makeSheet('Outbox', [
      ['Outbox ID', 'Created At', 'Channel', 'Recipient', 'Subject', 'Payload JSON', 'Status', 'Attempts', 'Last Error', 'Sent At']
    ]),
    'Stats': makeSheet('Stats', [['Timestamp', 'ActorEmail', 'Role', 'EventType', 'TargetView', 'Details']]),
    'TutorialStatus': makeSheet('TutorialStatus', [['ActorEmail', 'Role', 'StudentCompleted', 'TeacherCompleted', 'StaffCompleted', 'LastAction', 'UpdatedAt', 'AppVersion']])
  };
  if (options.includePrepLogSheet !== false) {
    backendSheets['ChemicalPrepLog'] = makeSheet('ChemicalPrepLog', options.prepLogRows || [
      [
        'Batch ID', 'Prepared At', 'Prepared By', 'Chemical Name', 'Formula',
        'Cabinet Type', 'Target Max Conc', 'Total Usage (mL)', 'Flask(s) Used',
        'Total Prepared (mL)', 'Solute / Stock Used', 'Remaining (mL)',
        'Full Prep Note', 'Included Requests JSON'
      ]
    ]);
  }

  let docTabSeq = 1;
  let uuidSeq = 1;
  const docTabsByDocId = {};
  const sandbox = {
    Logger: { log: () => {} },
    Utilities: {
      sleep: () => {},
      getUuid: () => `uuid-${String(uuidSeq++).padStart(4, '0')}-abcd-ef01`,
      formatDate: (d, _tz, fmt) => {
        if (fmt === 'yyyyMMdd-HHmmss') return '20261128-100000';
        if (fmt === 'yyyy-MM-dd') return d instanceof Date && !isNaN(d.getTime()) ? '2026-11-28' : '2026-11-28';
        if (fmt === 'yyyy-MM-dd HH:mm') return '2026-11-28 10:00';
        if (fmt === 'MMM-dd') return 'Dec-03';
        if (fmt === 'EEE') return 'Thu';
        return '2026-11-28 10:00:00';
      }
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => 'admin.test@mahidol.ac.th' })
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
        setProperty: (k, v) => { scriptProps[k] = v; },
        setProperties: (o) => Object.assign(scriptProps, o),
        deleteProperty: (k) => { delete scriptProps[k]; }
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ScriptApp: {
      WeekDay: { SATURDAY: 'SATURDAY' },
      getProjectTriggers: () => [],
      deleteTrigger: () => {},
      newTrigger: () => {
        const b = {
          forSpreadsheet: () => b,
          onEdit: () => b,
          timeBased: () => b,
          everyMinutes: () => b,
          onWeekDay: () => b,
          everyDays: () => b,
          atHour: () => b, nearMinute: () => b,
          create: () => {}
        };
        return b;
      }
    },
    SpreadsheetApp: {
      openById: (id) => {
        if (id === 'STUB_STUDENT_V331') return makeWorkbook(studentSheets);
        if (id === 'STUB_BACKEND_V331') return makeWorkbook(backendSheets);
        throw new Error('Unexpected Spreadsheet ID: ' + id);
      },
      flush: () => {},
      newDataValidation: () => {
        const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) };
        return b;
      },
      getUi: () => ({ createMenu: () => ({ addItem: () => ({ addToUi: () => {} }) }), alert: () => {} })
    },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'PARAGRAPH', TABLE: 'TABLE', LIST_ITEM: 'LIST_ITEM' },
      openById: (id) => {
        if (!docTabsByDocId[id]) {
          docTabsByDocId[id] = [{
            id: id === scriptProps.TEMPLATE_DOC_ID ? 't.template2' : 't.overview',
            title: id === scriptProps.TEMPLATE_DOC_ID ? 'Booking Template' : 'Overview',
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
              getTables: () => [],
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
    Docs: {
      Documents: {
        get: () => ({ tabs: [] }),
        batchUpdate: (resource, docId) => {
          const title = (resource && resource.requests && resource.requests[0] && resource.requests[0].addDocumentTab)
            ? resource.requests[0].addDocumentTab.tabProperties.title
            : 'Tab';
          const newId = `t.doc${docTabSeq++}`;
          if (!docTabsByDocId[docId]) docTabsByDocId[docId] = [{ id: 't.overview', title: 'Overview', replacements: {} }];
          docTabsByDocId[docId].push({ id: newId, title, replacements: {} });
          return { replies: [{ addDocumentTab: { tabProperties: { tabId: newId, title } } }] };
        }
      }
    },
    Drive: { Permissions: { create: () => {} } },
    DriveApp: { getFileById: () => ({ getOwner: () => null, getEditors: () => [], addEditor: () => {} }) },
    GmailApp: { getAliases: () => ['talt.muids@mahidol.ac.th'], sendEmail: () => {} },
    MailApp: { sendEmail: () => {} }
  };

  const vmCtx = vm.createContext(sandbox);
  loadAppScriptFiles(vmCtx);
  return { sandbox: vmCtx, studentSheets, backendSheets };
}

async function runV331Tests() {
  const results = [];
  const asyncQueue = [];
  function test(id, name, fn) {
    try {
      const ret = fn();
      if (ret && typeof ret.then === 'function') {
        asyncQueue.push(
          ret.then(
            () => { results.push({ id, name, passed: true }); console.log(`PASS: ${id} ${name}`); },
            (err) => { results.push({ id, name, passed: false, error: err.stack || err.message || String(err) }); console.error(`FAIL: ${id} ${name} -> ${err.stack || err.message}`); }
          )
        );
      } else {
        results.push({ id, name, passed: true });
        console.log(`PASS: ${id} ${name}`);
      }
    } catch (err) {
      results.push({ id, name, passed: false, error: err.stack || err.message || String(err) });
      console.error(`FAIL: ${id} ${name} -> ${err.stack || err.message}`);
    }
  }

  // TC-V331A-01: Non-destructive Lab Inventory setup + ChemicalPrepLog creation + 5-check Audit
  test('TC-V331A-01', 'setupLabInventoryColumns_ migrates legacy 6-col sheet non-destructively and passes 5-check audit', () => {
    const legacyInvRows = [
      ['Category', 'Item / Chemical Name', 'Type', 'Total Stock', 'Unit', 'Notes'],
      ['Equipment', 'Digital Balance', 'Equipment', 4, 'pcs', 'Existing note'],
      ['Chemical', 'Sodium Hydroxide', 'Solid', 500, 'g', 'CLEAPSS Y9']
    ];
    const { sandbox, studentSheets, backendSheets } = createV331Env({
      inventoryRows: legacyInvRows,
      includePrepLogSheet: false
    });

    const first = sandbox.setupLabInventoryColumns_();
    assert.strictEqual(first.addedColumns.length, 7, 'Must append 7 CLEAPSS columns');
    assert.deepStrictEqual(Array.from(first.addedColumns), [
      'Formula', 'Molar Mass', 'Max Conc. Value', 'Max Conc. Unit', 'Stock Conc. Value', 'Stock Conc. Unit', 'Min Grade'
    ]);
    assert.strictEqual(first.rowsUpdated, 2, 'Must backfill defaults across existing 2 data rows');
    assert.strictEqual(studentSheets['Lab Inventory']._rows[1][3], 4, 'Must preserve existing Total Stock');
    assert.strictEqual(studentSheets['Lab Inventory']._rows[2][1], 'Sodium Hydroxide', 'Must preserve chemical name');
    assert.strictEqual(studentSheets['Lab Inventory']._rows[2][6], '-', 'Must backfill empty Formula with -');
    assert.strictEqual(studentSheets['Lab Inventory']._rows[2][12], '-', 'Must backfill empty Min Grade with -');
    assert.ok(backendSheets['ChemicalPrepLog'], 'Must create Backend!ChemicalPrepLog');
    assert.strictEqual(backendSheets['ChemicalPrepLog']._rows[0].length, 18, 'ChemicalPrepLog must have 18 headers (14 base + 4 v3.5.0 lifecycle cols)');

    const second = sandbox.setupLabInventoryColumns_();
    assert.strictEqual(second.addedColumns.length, 0, 'Second run must be idempotent');
    assert.strictEqual(second.cleanedColumns.length, 0, 'Second run must report 0 cleaned columns');
    assert.strictEqual(second.rowsUpdated, 0, 'Second run must not re-overwrite rows');

    // Also test exact live 14-column malformed layout (G: Limited Concentration, H: Stock Concentration, I..N scrambled)
    const malformedEnv = createV331Env({
      inventoryRows: [
        [
          'Category', 'Item / Chemical Name', 'Type (Solid/Liquid)', 'Total Stock', 'Unit', 'Notes',
          'Limited Concentration', 'Stock Concentration', 'Formula', 'Molar Mass',
          'Max Conc. Unit', 'Stock Conc. Value', 'Stock Conc. Unit', 'Min Grade'
        ],
        ['Equipment', 'Hotplate stirrer', 'Equipment', 8, 'pcs', '', '-', '', '-', '-', '-', '-', '-', '-'],
        ['Chemical', 'Hydrochloric Acid', 'Liquid', 1000, 'mL', 'CLEAPSS Y9', 6.0, 12, 'HCl', 36.46, 'M', '-', 'M', '10']
      ]
    });
    const normRes = malformedEnv.sandbox.setupLabInventoryColumns_();
    assert.strictEqual(normRes.addedColumns.length, 0);
    assert(normRes.cleanedColumns.some(c => c.includes('Stock Conc. Value + Stock Concentration -> Stock Conc. Value')), normRes.cleanedColumns.join('; '));
    assert(normRes.cleanedColumns.some(c => c.includes('Limited Concentration -> Max Conc. Value')), normRes.cleanedColumns.join('; '));
    const fixedRows = malformedEnv.studentSheets['Lab Inventory']._rows;
    assert.strictEqual(fixedRows[0].length, 13, 'Duplicate column must be removed leaving 13 canonical columns A-M');
    assert.deepStrictEqual(Array.from(fixedRows[0].slice(6)), [
      'Formula', 'Molar Mass', 'Max Conc. Value', 'Max Conc. Unit', 'Stock Conc. Value', 'Stock Conc. Unit', 'Min Grade'
    ]);
    assert.strictEqual(fixedRows[2][6], 'HCl');
    assert.strictEqual(fixedRows[2][7], 36.46);
    assert.strictEqual(fixedRows[2][8], 6.0, 'Limited Concentration value merged cleanly to Max Conc. Value');
    assert.strictEqual(fixedRows[2][9], 'M');
    assert.strictEqual(fixedRows[2][10], 12, 'Stock Concentration value merged cleanly when Stock Conc. Value was -');
    assert.strictEqual(fixedRows[2][11], 'M');
    assert.strictEqual(fixedRows[2][12], '10');
    const idemNorm = malformedEnv.sandbox.setupLabInventoryColumns_();
    assert.strictEqual(idemNorm.addedColumns.length, 0);
    assert.strictEqual(idemNorm.cleanedColumns.length, 0);
    assert.strictEqual(idemNorm.rowsUpdated, 0);

    const audit = sandbox.apiRunInternalSheetAudit();
    assert.strictEqual(audit.ok, true);
    assert.strictEqual(audit.data.checks.length, 6, 'Internal sheet audit must stay strictly 6 checks');
    assert.strictEqual(audit.data.status, 'HEALTHY');
  });

  // TC-V331A-02: Conversion, Solid-Dissolution (M & % w/v), Liquid-Dilution, Tallying & >1000mL Split
  test('TC-V331A-02', 'Chemical conversion, flask splitting & TALT batch prep math match all worked examples', () => {
    const { sandbox } = createV331Env();
    const naohMeta = {
      name: 'Sodium Hydroxide',
      formula: 'NaOH',
      type: 'Solid',
      molarMass: 40,
      maxConcValue: 2.0,
      maxConcUnit: 'M',
      stockConcValue: null,
      stockConcUnit: ''
    };
    const hclMeta = {
      name: 'Hydrochloric Acid',
      formula: 'HCl',
      type: 'Liquid',
      molarMass: 36.46,
      maxConcValue: 6.0,
      maxConcUnit: 'M',
      stockConcValue: 12,
      stockConcUnit: 'M'
    };

    assert.strictEqual(sandbox.convertConcentration_(2.0, 'M', '% w/v', 40), 8);
    assert.strictEqual(sandbox.convertConcentration_(2, '% w/v', 'M', 40), 0.5);

    const ex1 = sandbox.calculateChemicalPrepBatch_(naohMeta, [
      { bookingId: 't.b1', qty: 400, desiredConcValue: 0.1, desiredConcUnit: 'M' }
    ]);
    assert.strictEqual(ex1.totalUsageMl, 20);
    assert.deepStrictEqual(Array.from(ex1.flasks), [100]);
    assert.strictEqual(ex1.soluteAmount, 8);
    assert.strictEqual(ex1.soluteUnit, 'g');
    assert.strictEqual(ex1.remainingMl, 80);
    assert(ex1.prepNote.includes('8g NaOH in 100mL flask'), ex1.prepNote);

    const ex2 = sandbox.calculateChemicalPrepBatch_(naohMeta, [
      { bookingId: 't.b2', qty: 700, desiredConcValue: 2, desiredConcUnit: '% w/v' }
    ]);
    assert.strictEqual(ex2.totalUsageMl, 175);
    assert.deepStrictEqual(Array.from(ex2.flasks), [250]);
    assert.strictEqual(ex2.soluteAmount, 20);
    assert.strictEqual(ex2.remainingMl, 75);

    const combined = sandbox.calculateChemicalPrepBatch_(naohMeta, [
      { bookingId: 't.b1', qty: 400, desiredConcValue: 0.1, desiredConcUnit: 'M' },
      { bookingId: 't.b2', qty: 700, desiredConcValue: 2, desiredConcUnit: '% w/v' }
    ]);
    assert.strictEqual(combined.totalUsageMl, 195);
    assert.deepStrictEqual(Array.from(combined.flasks), [250]);
    assert.strictEqual(combined.soluteAmount, 20);
    assert.strictEqual(combined.remainingMl, 55);

    const ex3 = sandbox.calculateChemicalPrepBatch_(hclMeta, [
      { bookingId: 't.b3', qty: 90, desiredConcValue: 0.1, desiredConcUnit: 'M' }
    ]);
    assert.strictEqual(ex3.totalUsageMl, 1.5);
    assert.deepStrictEqual(Array.from(ex3.flasks), [10]);
    assert.strictEqual(ex3.soluteAmount, 5);
    assert.strictEqual(ex3.soluteUnit, 'mL');
    assert.strictEqual(ex3.remainingMl, 8.5);
    assert(ex3.prepNote.includes('5mL HCl (from 12M stock) in 10mL flask'), ex3.prepNote);

    const bigSplit = sandbox.calculateChemicalPrepBatch_(naohMeta, [
      { bookingId: 't.b4', qty: 1200, desiredConcValue: 2.0, desiredConcUnit: 'M' }
    ]);
    assert.strictEqual(bigSplit.totalUsageMl, 1200);
    assert.deepStrictEqual(Array.from(bigSplit.flasks), [1000, 250]);
    assert.strictEqual(bigSplit.flaskSplitLabel, '1000mL + 250mL');
    assert.strictEqual(bigSplit.totalPreparedMl, 1250);
    assert.strictEqual(bigSplit.soluteAmount, 100);
    assert.strictEqual(bigSplit.remainingMl, 50);
  });

  // TC-V331A-03: Grade/TT Gatekeeping, Max Conc Reject, Non-Hazardous NaCl Lock, Ask-the-lab Custom & Stock Privacy
  test('TC-V331A-03', 'Server enforces CLEAPSS grade/TT & conc ceilings, strips stockConc from students & releases Declined holds', () => {
    const stuEnv = createV331Env({ activeEmail: 'student1@student.mahidol.ac.th' });
    const stuInit = stuEnv.sandbox.apiGetInitialAppData();
    assert.strictEqual(stuInit.ok, true);
    const hclForStu = stuInit.data.inventory.find(i => i.name === 'Hydrochloric Acid');
    assert.strictEqual(hclForStu.stockConcValue, null, 'Student must not see cabinet stockConcValue');
    assert.strictEqual(hclForStu.stockConcUnit, '', 'Student must not see cabinet stockConcUnit');

    // G10 blocked from KMnO4 (Min Grade 11) on valid G10 slot P6
    const g10Res = stuEnv.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: '2026-12-03',
      period: 'P6',
      procedure: 'Mix',
      wasteDisposal: 'Neutralize',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 1 }],
      chemicals: [{ fromLab: 'Yes', name: 'Potassium Permanganate', state: 'Liquid', desiredConcValue: 0.01, desiredConcUnit: 'M', qty: 50, unit: 'mL' }]
    });
    assert.strictEqual(g10Res.ok, false);
    assert(g10Res.message.includes('requires Grade 11+'), g10Res.message);

    // Student blocked from TT-only chemical (Hydrofluoric Acid)
    const ttRes = stuEnv.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: '2026-12-03',
      period: 'P6',
      procedure: 'Etch',
      wasteDisposal: 'Neutralize',
      equipment: [],
      chemicals: [{ fromLab: 'Yes', name: 'Hydrofluoric Acid', state: 'Liquid', concentration: '1M', qty: 10, unit: 'mL' }]
    });
    assert.strictEqual(ttRes.ok, false);
    assert(ttRes.message.includes('Teacher/Technician (TT) use only'), ttRes.message);

    // Student blocked when desired conc > max conc
    const overM = stuEnv.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: '2026-12-03',
      period: 'P6',
      procedure: 'Test',
      wasteDisposal: 'Sink',
      equipment: [],
      chemicals: [{ fromLab: 'Yes', name: 'Sodium Hydroxide', state: 'Liquid', desiredConcValue: 2.5, desiredConcUnit: 'M', qty: 100, unit: 'mL' }]
    });
    assert.strictEqual(overM.ok, false);
    assert(overM.message.includes('exceeds CLEAPSS limit'), overM.message);

    const overPct = stuEnv.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: '2026-12-03',
      period: 'P6',
      procedure: 'Test',
      wasteDisposal: 'Sink',
      equipment: [],
      chemicals: [{ fromLab: 'Yes', name: 'Sodium Hydroxide', state: 'Liquid', desiredConcValue: 10, desiredConcUnit: '% w/v', qty: 100, unit: 'mL' }]
    });
    assert.strictEqual(overPct.ok, false);
    assert(overPct.message.includes('exceeds CLEAPSS limit'), overPct.message);

    // Valid G10 booking on P6
    const validRes = stuEnv.sandbox.apiSubmitStudentBooking({
      projectId: 'G10-01',
      date: '2026-12-03',
      period: 'P6',
      procedure: 'Titrate',
      wasteDisposal: 'Neutralize',
      equipment: [
        { fromLab: 'Ask the lab', name: 'Hotplate stirrer', qty: 3 },
        { fromLab: 'Ask the lab', name: 'Custom Micro-Burner', qty: 1 }
      ],
      chemicals: [
        { fromLab: 'Ask the lab', name: 'Sodium Hydroxide', state: 'Solid', desiredConcValue: 0.1, desiredConcUnit: 'M', qty: 400, unit: 'g' },
        { fromLab: 'Ask the lab', name: 'Sodium Chloride', state: 'Liquid', concentration: '1M', qty: 50, unit: 'mL' }
      ]
    });
    assert.strictEqual(validRes.ok, true, validRes.message);

    const qRow = stuEnv.backendSheets['Queue']._rows[1];
    const eqSaved = JSON.parse(qRow[12]);
    const chSaved = JSON.parse(qRow[13]);
    assert.strictEqual(eqSaved[0].fromLab, 'Yes', '"Ask the lab" normalizes cleanly to internal "Yes"');
    assert.strictEqual(eqSaved[1].name, 'Custom Micro-Burner');
    assert.strictEqual(chSaved[0].state, 'Liquid', 'Hazardous solid must lock as Liquid solution');
    assert.strictEqual(chSaved[0].unit, 'mL');
    assert.strictEqual(chSaved[0].calcMaxEqVolMl, 20);
    assert.strictEqual(chSaved[1].state, 'Solid', 'Non-hazardous solid must force Solid');
    assert.strictEqual(chSaved[1].unit, 'g', 'Non-hazardous solid must force g');
    assert.strictEqual(chSaved[1].concentration, '', 'Non-hazardous solid must strip concentration');

    const stockBefore = stuEnv.sandbox.getAvailableStockForSlot_('2026-12-03', 'P6');
    assert.strictEqual(stockBefore['Hotplate stirrer'], 5);

    const staffEnv = createV331Env({
      activeEmail: 'admin.test@mahidol.ac.th',
      queueRows: stuEnv.backendSheets['Queue']._rows
    });
    const staffInit = staffEnv.sandbox.apiGetInitialAppData();
    const hclForStaff = staffInit.data.inventory.find(i => i.name === 'Hydrochloric Acid');
    assert.strictEqual(hclForStaff.stockConcValue, 12, 'Staff receives cabinet stockConcValue');
    assert.strictEqual(hclForStaff.stockConcUnit, 'M');

    eqSaved[0].approval = 'Bring own';
    eqSaved[1].approval = 'Declined';
    chSaved[0].approval = 'Approved';
    chSaved[1].approval = 'Approved';
    const decRes = staffEnv.sandbox.apiProcessTaltDecision({
      rowNum: 2,
      bookingId: String(staffEnv.backendSheets['Queue']._rows[1][0]),
      status: 'APPROVED',
      labRoom: 'Chem Lab 2',
      supervisor: 'Mek',
      feedback: 'Ready',
      equipment: eqSaved,
      chemicals: chSaved
    });
    assert.strictEqual(decRes.ok, true, decRes.message);

    const stockAfter = staffEnv.sandbox.getAvailableStockForSlot_('2026-12-03', 'P6');
    assert.strictEqual(stockAfter['Hotplate stirrer'], 8, 'Bring own / Declined items must release held stock');
  });

  // TC-V331A-04: Google Doc Approved-Top Sort & Privacy Isolation
  test('TC-V331A-04', 'Google Doc sorts Approved items to top and never leaks TALT prep calculations', () => {
    const { sandbox } = createV331Env();
    const mixed = [
      { fromLab: 'No, Bring your own', name: 'Own Scissors', approval: 'Bring own' },
      { fromLab: 'Yes', name: 'Declined Flask', approval: 'Declined' },
      { fromLab: 'Ask the lab', name: 'Pending Beaker', approval: 'Pending' },
      { fromLab: 'Ask the lab', name: 'Approved Balance', approval: 'Approved' },
      { fromLab: 'Ask the lab', name: 'Asked But Bring Own', approval: 'Bring own' }
    ];
    const sorted = sandbox.sortLabItemsFirst_(mixed);
    assert.deepStrictEqual(
      Array.from(sorted.map(x => x.name)),
      ['Approved Balance', 'Pending Beaker', 'Own Scissors', 'Asked But Bring Own', 'Declined Flask'],
      'Sort order must be Approved -> Pending(Ask lab) -> Bring own -> Declined'
    );

    const cells = [
      ['{{#Mat1.1}}'], ['{{#Mat1.2}}'], ['{{#Mat1.3}}'], ['{{#Mat1.4}}'], ['{{#Mat1.5}}'], ['{{#Mat1.6}}'], ['{{#Mat1.7}}']
    ].map(txt => ({
      getText: () => txt[0],
      setText: (v) => { txt[0] = String(v); },
      replaceText: (pat, rep) => { txt[0] = txt[0].replace(new RegExp(pat, 'g'), String(rep)); },
      _val: () => txt[0]
    }));
    const fakeRow = { getNumCells: () => cells.length, getCell: (i) => cells[i] };
    sandbox.fillChemicalDocRow_(fakeRow, {
      fromLab: 'Ask the lab',
      name: 'Sodium Hydroxide',
      state: 'Liquid',
      desiredConcValue: 0.1,
      desiredConcUnit: 'M',
      calcMaxEqVolMl: 20,
      qty: 400,
      unit: 'mL',
      approval: 'Approved',
      remark: 'Use carefully'
    }, 1);

    assert.strictEqual(cells[0]._val(), 'Yes', 'Google Doc maintains Yes for lab-approved items');
    assert.strictEqual(cells[2]._val(), 'Liquid (0.1 M)');
    assert(!cells.some(c => c._val().includes('8g') || c._val().includes('100mL')), 'Google Doc must never contain TALT prep dilution notes');
  });

  // TC-V331A-05: End-to-End Chemical Prep Batch Submission, Server Recomputation & Lock Guard
  test('TC-V331A-05', 'apiSubmitChemicalPrepBatch recomputes tally server-side, locks Queue rows, logs to ChemicalPrepLog & Stats', () => {
    const preQueue = [
      ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON'],
      [
        't.g10', '2026-11-28 08:00', '2026-12-03', 'P6', 'G10-01: Base Titration', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Chem Lab 2', 'Mek', 'APPROVED',
        '[]',
        JSON.stringify([{ fromLab: 'Yes', name: 'Sodium Hydroxide', state: 'Liquid', desiredConcValue: 0.1, desiredConcUnit: 'M', qty: 400, unit: 'mL', approval: 'Approved' }]),
        '', '', '', 'Mix', 'Neutralize', '', '[]'
      ],
      [
        't.g11', '2026-11-28 08:10', '2026-12-01', 'P5', 'G11-02: Redox Lab', 'G11', 'Cara', 'student2@student.mahidol.ac.th', 'Mr.Turner', 'Chem Lab 2', 'Mai', 'APPROVED',
        '[]',
        JSON.stringify([{ fromLab: 'Yes', name: 'Sodium Hydroxide', state: 'Liquid', desiredConcValue: 2, desiredConcUnit: '% w/v', qty: 700, unit: 'mL', approval: 'Approved' }]),
        '', '', '', 'Dilute', 'Neutralize', '', '[]'
      ]
    ];

    const stuEnv = createV331Env({ activeEmail: 'student1@student.mahidol.ac.th', queueRows: preQueue });
    const denied = stuEnv.sandbox.apiSubmitChemicalPrepBatch({ chemicalName: 'Sodium Hydroxide', requests: [{ rowNum: 2, chemIdx: 0, bookingId: 't.g10' }] });
    assert.strictEqual(denied.ok, false);
    assert(denied.message.includes('AUTH_DENIED'), denied.message);

    const staffEnv = createV331Env({ activeEmail: 'admin.test@mahidol.ac.th', queueRows: preQueue });
    const subRes = staffEnv.sandbox.apiSubmitChemicalPrepBatch({
      chemicalName: 'Sodium Hydroxide',
      requests: [{ rowNum: 2, chemIdx: 0, bookingId: 't.g10' }, { rowNum: 3, chemIdx: 0, bookingId: 't.g11' }]
    });
    assert.strictEqual(subRes.ok, true, subRes.message);
    assert.strictEqual(subRes.data.batchRecord.totalUsageMl, 195);
    assert.strictEqual(subRes.data.batchRecord.totalPreparedMl, 250);
    assert.strictEqual(subRes.data.batchRecord.remainingMl, 55);
    assert.strictEqual(subRes.data.batchRecord.flaskSplit, '250mL');

    const q2Chem = JSON.parse(staffEnv.backendSheets['Queue']._rows[1][13])[0];
    const q3Chem = JSON.parse(staffEnv.backendSheets['Queue']._rows[2][13])[0];
    assert.strictEqual(q2Chem.prepBatchId, subRes.data.batchId);
    assert.strictEqual(q3Chem.prepBatchId, subRes.data.batchId);
    assert.strictEqual(q2Chem.calcMaxEqVolMl, 20);
    assert.strictEqual(q3Chem.calcMaxEqVolMl, 175);

    const prepRows = staffEnv.backendSheets['ChemicalPrepLog']._rows;
    assert.strictEqual(prepRows.length, 2);
    assert.strictEqual(prepRows[1][3], 'Sodium Hydroxide');
    assert.strictEqual(prepRows[1][9], 250);
    assert.strictEqual(prepRows[1][11], 55);
    const statEvents = staffEnv.backendSheets['Stats']._rows.map(r => r[3]);
    assert(statEvents.includes('CHEM_PREP_BATCH'), 'Stats must record CHEM_PREP_BATCH event');

    const dupRes = staffEnv.sandbox.apiSubmitChemicalPrepBatch({
      chemicalName: 'Sodium Hydroxide',
      requests: [{ rowNum: 2, chemIdx: 0, bookingId: 't.g10' }]
    });
    assert.strictEqual(dupRes.ok, false);
    assert(dupRes.message.includes('already prepared and locked'), dupRes.message);

    staffEnv.sandbox.PropertiesService.getScriptProperties().setProperty('ENABLE_DESTRUCTIVE_OPS', 'true');
    staffEnv.sandbox.resetProductionDatabase();
    assert.strictEqual(staffEnv.backendSheets['ChemicalPrepLog']._rows.length, 1, 'Reset keeps header row only');
  });

  // TC-V331A-06: Client UI Harness
  test('TC-V331A-06', 'Client UI renders CLEAPSS rules, deterministic apparatus warnings, TALT review pills/badge, Chem Prep & ? help', () => {
    const h = createClientDomHarness({ includeFooter: true });
    const ctx = h.clientCtx;

    ctx.document.querySelectorAll = (sel) => {
      if (sel === '#equipBody tr') return (h.elements['equipBody'] ? h.elements['equipBody'].children : []);
      if (sel === '#chemBody tr') return (h.elements['chemBody'] ? h.elements['chemBody'].children : []);
      if (sel === '#revEquipBody tr') return (h.elements['revEquipBody'] ? h.elements['revEquipBody'].children : []);
      if (sel === '#revChemBody tr') return (h.elements['revChemBody'] ? h.elements['revChemBody'].children : []);
      return [];
    };

    const g10StaffData = {
      userEmail: 'admin.test@mahidol.ac.th',
      isStaff: true,
      isTalt: true,
      isObserver: false,
      isStudent: false,
      canBook: true,
      canReview: true,
      userRoleLabel: 'Admin',
      tutorialStatus: { studentCompleted: true, teacherCompleted: true, staffCompleted: true },
      todayStr: '2026-11-28',
      minAdvanceDays: 0,
      isLeadTimeLockEnabled: false,
      projects: [
        { projectId: 'G10-01', name: 'Base Titration', grade: 'G10', allowedLunch: 'P6', teacher: 'Ms.Fay', docUrl: '' },
        { projectId: 'G11-02', name: 'Redox Lab', grade: 'G11', allowedLunch: 'P5', teacher: 'Mr.Turner', docUrl: '' }
      ],
      dateMetaMap: {
        '2026-12-01': { date: '2026-12-01', dayType: 'A', bellSchedule: 'Regular', periods: ['P4', 'P5', 'P6', 'P8'] }
      },
      allSchoolDates: ['2026-12-01'],
      sortedDates: ['2026-12-01'],
      bookableDates: ['2026-12-01'],
      taltBookableDates: ['2026-12-01'],
      activeBookings: [],
      myBookings: [],
      pendingQueue: [{
        rowNum: 2, bookingId: 't.rev1', date: '2026-12-01', period: 'P5', projectId: 'G10-01', projectName: 'Base Titration',
        grade: 'G10', teacher: 'Ms.Fay', members: 'Alice', labRoom: '', supervisor: '', status: 'PENDING',
        docUrl: 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.rev1',
        equipment: [{ fromLab: 'Yes', name: 'Digital Balance', qty: 1 }],
        chemicals: [{ fromLab: 'Yes', name: 'Sodium Hydroxide', state: 'Liquid', desiredConcValue: 0.1, desiredConcUnit: 'M', qty: 400, unit: 'mL' }],
        procedure: 'Dilute base', wasteDisposal: 'Neutralize', notes: '', clarificationLog: []
      }],
      allQueueRecords: [
        {
          rowNum: 2, bookingId: 't.rev1', date: '2026-12-01', period: 'P5', projectId: 'G10-01', projectName: 'Base Titration',
          grade: 'G10', teacher: 'Ms.Fay', members: 'Alice', labRoom: '', supervisor: '', status: 'PENDING',
          equipment: [{ fromLab: 'Yes', name: 'Digital Balance', qty: 1 }],
          chemicals: [{ fromLab: 'Yes', name: 'Sodium Hydroxide', state: 'Liquid', desiredConcValue: 0.1, desiredConcUnit: 'M', qty: 400, unit: 'mL' }]
        },
        {
          rowNum: 3, bookingId: 't.app1', date: '2026-12-01', period: 'P6', projectId: 'G10-01', projectName: 'Base Titration',
          grade: 'G10', teacher: 'Ms.Fay', members: 'Alice', labRoom: 'Chem Lab 2', supervisor: 'Mek', status: 'APPROVED',
          docUrl: 'https://docs.google.com/document/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1/edit?tab=t.app1',
          equipment: [{ fromLab: 'Yes', name: 'Digital Balance', qty: 1, approval: 'Approved' }],
          chemicals: [{ fromLab: 'Yes', name: 'Sodium Hydroxide', state: 'Liquid', desiredConcValue: 0.1, desiredConcUnit: 'M', qty: 400, unit: 'mL', approval: 'Approved' }],
          procedure: 'Titrate', wasteDisposal: 'Neutralize', notes: ''
        },
        {
          rowNum: 4, bookingId: 't.app2', date: '2026-12-01', period: 'P5', projectId: 'G11-02', projectName: 'Redox Lab',
          grade: 'G11', teacher: 'Mr.Turner', members: 'Cara', labRoom: 'Chem Lab 2', supervisor: 'Mai', status: 'APPROVED',
          equipment: [],
          chemicals: [{ fromLab: 'Yes', name: 'Sodium Hydroxide', state: 'Liquid', desiredConcValue: 2, desiredConcUnit: '% w/v', qty: 700, unit: 'mL', approval: 'Approved' }],
          procedure: 'Dilute', wasteDisposal: 'Neutralize', notes: ''
        }
      ],
      auditLogs: [],
      chemicalPrepLogs: [
        {
          batchId: 'PREP-20261127-OLD', preparedAt: '2026-11-27 14:00', preparedBy: 'mai@mahidol.ac.th',
          chemicalName: 'Hydrochloric Acid', formula: 'HCl', cabinetType: 'Liquid', targetMaxConc: '6M',
          totalUsageMl: 1.5, flaskSplit: '10mL', totalPreparedMl: 10, soluteUsedText: '5mL HCl (from 12M stock)',
          remainingMl: 8.5, prepNote: '5mL HCl (from 12M stock) in 10mL flask (=6M HCl, max conc). Actual usage = 1.5mL | Remaining = 8.5mL',
          includedRequests: [{ bookingId: 't.old1', rowNum: 1, projectName: 'G10-01: Old', date: '2026-11-27', period: 'P5', reqConc: 0.1, reqUnit: 'M', reqVolMl: 90, maxEqVolMl: 1.5 }]
        }
      ],
      volumetricFlaskSizes: [10, 100, 250, 500, 1000],
      supervisors: [{ name: 'Mek', displayName: 'Mr.Mek', role: 'Admin' }, { name: 'Mai', displayName: 'Ms.Mai', role: 'TA' }],
      taltRadioOrder: ['Mek', 'Mai'],
      inventory: [
        { category: 'Equipment', name: 'Digital Balance', type: 'Equipment', stock: 6, unit: 'pcs' },
        { category: 'Chemical', name: 'Sodium Hydroxide', formula: 'NaOH', type: 'Solid', molarMass: 40, maxConcValue: 2.0, maxConcUnit: 'M', minGrade: 10, isTtOnly: false, stock: 500, unit: 'g' },
        { category: 'Chemical', name: 'Hydrochloric Acid', formula: 'HCl', type: 'Liquid', molarMass: 36.46, maxConcValue: 6.0, maxConcUnit: 'M', stockConcValue: 12, stockConcUnit: 'M', minGrade: 10, isTtOnly: false, stock: 1000, unit: 'mL' },
        { category: 'Chemical', name: 'Sodium Chloride', formula: 'NaCl', type: 'Solid', molarMass: 58.44, maxConcValue: null, maxConcUnit: '', minGrade: 10, isTtOnly: false, stock: 1000, unit: 'g' },
        { category: 'Chemical', name: 'Potassium Permanganate', formula: 'KMnO4', type: 'Solid', molarMass: 158.03, maxConcValue: 0.05, maxConcUnit: 'M', minGrade: 11, isTtOnly: false, stock: 250, unit: 'g' },
        { category: 'Chemical', name: 'Hydrofluoric Acid', formula: 'HF', type: 'Liquid', molarMass: 20.01, maxConcValue: null, maxConcUnit: '', minGrade: 10, isTtOnly: true, stock: 100, unit: 'mL' }
      ],
      rooms: ['Chem Lab 2', 'Bio Lab 1', 'Bio Lab 2'],
      appVersion: 'v3.3.1a'
    };

    ctx.initForm(g10StaffData);

    const naohLabel = ctx.formatClientChemOptionLabel(g10StaffData.inventory[1]);
    assert(naohLabel.includes('Sodium Hydroxide (NaOH) — Liquid, max conc = 2M / 8% w/v'), naohLabel);
    const naclLabel = ctx.formatClientChemOptionLabel(g10StaffData.inventory[3]);
    assert.strictEqual(naclLabel, 'Sodium Chloride (NaCl) (no concentration limit)');

    // Toggle to Student Simulator to verify G10 vs G11 & TT filtering
    ctx.toggleViewMode();
    assert.strictEqual(h.elements['navChemPrepBtn'].classList.contains('hidden'), true, 'Student Simulator must hide Chemical Prep tab');
    h.elements['projectSelect'].value = '0';
    ctx.onProjectChange();
    const g10Opts = h.elements['chemDatalist'].children.map(o => o.value || o.text);
    assert(g10Opts.includes('Sodium Hydroxide'));
    assert(!g10Opts.includes('Potassium Permanganate'), 'G10 datalist must exclude Min Grade 11 chemical');
    assert(!g10Opts.includes('Hydrofluoric Acid'), 'Student datalist must exclude TT chemical');

    h.elements['projectSelect'].value = '1';
    ctx.onProjectChange();
    const g11Opts = h.elements['chemDatalist'].children.map(o => o.value || o.text);
    assert(g11Opts.includes('Potassium Permanganate'), 'G11 datalist must allow Min Grade 11 chemical');
    assert(!g11Opts.includes('Hydrofluoric Acid'), 'G11 student datalist must still exclude TT chemical');

    // Switch back to Staff Admin mode
    ctx.toggleViewMode();

    const solidMissingWarn = ctx.checkBookingEquipmentCompleteness(
      [{ name: 'Beaker', qty: 1 }],
      [{ name: 'Sodium Chloride', state: 'Solid', qty: 20 }]
    );
    assert.strictEqual(solidMissingWarn.length, 1);
    assert(solidMissingWarn[0].includes('Digital Balance'), solidMissingWarn[0]);
    assert(solidMissingWarn[0].includes('Spatula'), solidMissingWarn[0]);

    const dilutionMissingWarn = ctx.checkBookingEquipmentCompleteness(
      [{ name: 'Digital Balance', qty: 1 }],
      [{ name: 'Sodium Hydroxide', state: 'Liquid', desiredConcValue: 0.1, desiredConcUnit: 'M', qty: 400 }]
    );
    assert.strictEqual(dilutionMissingWarn.length, 1);
    assert(dilutionMissingWarn[0].includes('Volumetric Flask'), dilutionMissingWarn[0]);
    assert(dilutionMissingWarn[0].includes('Dropper'), dilutionMissingWarn[0]);

    const dilutionSatisfied = ctx.checkBookingEquipmentCompleteness(
      [
        { name: 'Measuring Cylinder (25 mL)', qty: 1 },
        { name: 'Volumetric Flask (100 mL)', qty: 1 },
        { name: 'Beaker (250 mL)', qty: 1 },
        { name: 'Dropper / Pasteur Pipette', qty: 1 }
      ],
      [{ name: 'Sodium Hydroxide', state: 'Liquid', desiredConcValue: 0.1, desiredConcUnit: 'M', qty: 400 }]
    );
    assert.strictEqual(dilutionSatisfied.length, 0, 'Complete dilution gear should trigger zero warnings');

    ctx.openReviewBookingModal(2);
    const revChemHtml = h.elements['revChemBody'].innerHTML;
    assert(revChemHtml.includes('Ask the lab'), 'Review table must label lab requests Ask the lab');
    assert(revChemHtml.includes('Needs: 20 mL of 2M (NaOH)'), 'TALT review modal must render dilution badge: ' + revChemHtml);
    assert(revChemHtml.includes('onReviewLabHavePillClick'), 'Review modal must render Does the lab have? quick pills');

    const fakeTd = h.elements['revEquipBody'].querySelector('td');
    const fakeSel = fakeTd.querySelector('.rev-item-approval');
    fakeSel.value = 'Pending';
    const fakeBtn = fakeTd.querySelector('.rev-lab-pill');
    ctx.onReviewLabHavePillClick(fakeBtn, 'Yes');
    assert.strictEqual(fakeSel.value, 'Approved');
    ctx.onReviewLabHavePillClick(fakeBtn, 'No');
    assert.strictEqual(fakeSel.value, 'Bring own');

    ctx.switchTab('chemPrepTab');
    assert.strictEqual(h.elements['navChemPrepBtn'].classList.contains('hidden'), false, 'Staff must see Chemical Prep tab');
    assert.strictEqual(h.elements['chemPrepCountBadge'].innerText, '2', '2 approved unprepped NaOH requests');
    const prepHtml = h.elements['chemPrepContainer'].innerHTML;
    assert(prepHtml.includes('250mL'), 'Combined NaOH batch must round 195mL up to 250mL flask');
    assert(prepHtml.includes('20g NaOH'), 'Combined NaOH batch must compute 20g NaOH');
    assert(prepHtml.includes('Actual usage = 195mL | Remaining = 55mL'), prepHtml);
    assert(prepHtml.includes('PREP-20261127-OLD'), 'Locked batches must remain rendered alongside active items');

    ctx.openChemPrepReceiptModal(3);
    assert.strictEqual(h.elements['chemPrepReceiptModal'].classList.contains('hidden'), false);
    assert.strictEqual(h.elements['chemPrepTab'].classList.contains('hidden'), false, 'Receipt modal must keep chemPrepTab open behind it');
    assert(h.elements['prepReceiptTitle'].innerText.includes('t.app1'));
    ctx.closeChemPrepReceiptModal();
    assert.strictEqual(h.elements['chemPrepReceiptModal'].classList.contains('hidden'), true);

    ctx.renderStatsAndLogs();
    assert(h.elements['chemPrepStatsBox'].innerHTML.includes('PREP-20261127-OLD'), 'Stats box must show logged prep batch');

    const beforeRpcCount = h.rpcCalls.length;
    ctx.startBookingSectionHelp('chemical');
    assert.strictEqual(h.elements['onboarding-tutorial-overlay'].classList.contains('hidden'), false);
    assert(h.elements['tutorialStepTitle'].innerText.includes('Chemicals'), h.elements['tutorialStepTitle'].innerText);
    ctx.closeGuidedTutorial(true, 'SKIPPED');
    const markCalls = h.rpcCalls.slice(beforeRpcCount).filter(c => c.method === 'apiMarkTutorialStatus');
    assert.strictEqual(markCalls.length, 0, 'Ephemeral ? section help must not persist apiMarkTutorialStatus');
  });

  test('TC-V332A-01', 'convertCleapssYearToMinGrade_ maps Col N CLEAPSS Years to Col M Min Grade and preserves blanks/dashes', () => {
    const rows = [
      ['Item Name', 'Category', 'Room', 'TotalQty', 'Type', 'Cabinet', 'Formula', 'Molar Mass', 'Max Conc. Value', 'Max Conc. Unit', 'Stock Conc. Value', 'Stock Conc. Unit', 'Min Grade', 'CLEAPSS Year'],
      ['Hydrochloric acid', 'Chemical', 'Chem Lab', 1000, 'Liquid', 'Acid', 'HCl', 36.46, 2, 'M', 12, 'M', '-', 'Y9'],
      ['Methanal', 'Chemical', 'Chem Lab', 500, 'Liquid', 'Toxic', 'CH2O', 30.03, 1, '% w/v', 37, '% w/v', '-', '(Y12)'],
      ['Potassium cyanide', 'Chemical', 'Chem Lab', 100, 'Solid', 'Poison', 'KCN', 65.12, 0.1, 'M', '-', '-', '-', 'TT'],
      ['Specialized Ester', 'Chemical', 'Chem Lab', 100, 'Liquid', 'Flammable', 'RCOOR', 88, 1, 'M', 10, 'M', '-', 'Y13'],
      ['Sodium chloride', 'Chemical', 'Chem Lab', 500, 'Solid', 'General', 'NaCl', 58.44, 2, 'M', '-', '-', '10', '-'],
      ['Digital Balance', 'Equipment', 'Physics Lab', 5, 'Equipment', '-', '-', '-', '-', '-', '-', '-', '-', '']
    ];
    const { sandbox, studentSheets } = createV331Env({ inventoryRows: rows });
    const res = sandbox.convertCleapssYearToMinGrade_();
    assert.strictEqual(res.updatedCount, 4, 'Should update 4 rows with CLEAPSS Year values');
    assert.strictEqual(res.skippedCount, 2, 'Should skip 2 rows with - or blank in Col N');
    const colM = studentSheets['Lab Inventory'].getDataRange().getValues().slice(1).map(r => r[12]);
    assert.deepStrictEqual(colM, ['10', '11', 'TT', '12', '10', '-']);

    const rtUrl = sandbox.extractRichTextUrl_({
      getLinkUrl: () => null,
      getRuns: () => [{ getLinkUrl: () => 'https://science.cleapss.org.uk/Resource/HC047a.pdf' }]
    });
    assert.strictEqual(rtUrl, 'https://science.cleapss.org.uk/Resource/HC047a.pdf');
    assert.strictEqual(sandbox.extractRichTextUrl_({ getLinkUrl: () => 'javascript:alert(1)' }), '');
  });

  test('TC-V333A-01', 'Per-execution SS cache, unified mapHeaderColumns_, and single-pass syncBookingDocTab_ reduce open RPCs', () => {
    const { sandbox } = createV331Env();
    let ssOpenCount = 0;
    const origOpen = sandbox.SpreadsheetApp.openById;
    sandbox.SpreadsheetApp.openById = (id) => {
      ssOpenCount++;
      return origOpen(id);
    };

    const s1 = sandbox.getStudentSS_();
    const s2 = sandbox.getStudentSS_();
    const b1 = sandbox.getBackendSS_();
    const b2 = sandbox.getBackendSS_();
    sandbox.getConfigMap_(true);
    sandbox.readSupervisorsDirectory_();
    assert.strictEqual(s1, s2, 'Student SS handle must be cached within same execution');
    assert.strictEqual(b1, b2, 'Backend SS handle must be cached within same execution');
    assert.strictEqual(ssOpenCount, 2, 'Student and Backend workbooks should each be opened at most once per execution');

    const hdrs = ['Category', 'Item / Chemical Name', 'Min Grade'];
    const reqMap = sandbox.mapHeaders_(hdrs, { item: ['item name', 'item / chemical name'] });
    const optMap = sandbox.mapOptionalHeaders_(hdrs, { formula: ['formula'], minGrade: ['min grade'] });
    assert.strictEqual(reqMap.item, 1);
    assert.strictEqual(optMap.formula, -1);
    assert.strictEqual(optMap.minGrade, 2);
    assert.throws(() => sandbox.mapHeaders_(hdrs, { missingCol: ['nonexistent'] }), /SCHEMA_HEADER_MISMATCH:missingCol/);

    let docOpenCount = 0;
    let docSaveCount = 0;
    const mockCell = () => {
      let txt = '';
      return {
        getText: () => txt,
        setText: (v) => { txt = String(v == null ? '' : v); },
        replaceText: (pat, rep) => { txt = txt.replace(new RegExp(pat), rep); },
        setAttributes: () => {}
      };
    };
    const makeMockTbl = (needle, numCells) => {
      let rowCount = 2;
      const makeRow = () => ({ getNumCells: () => numCells, getCell: mockCell, copy: () => makeRow() });
      return {
        getText: () => needle,
        getNumRows: () => rowCount,
        getRow: () => makeRow(),
        removeRow: () => { if (rowCount > 0) rowCount--; },
        appendTableRow: () => { rowCount++; }
      };
    };
    const fakeBody = {
      getParagraphs: () => [
        { getText: () => 'Booking ID: t.sync1 | Status: PENDING', findText: () => null, editAsText: () => ({ deleteText: () => {}, insertText: () => {} }), setText: () => {} },
        { getText: () => 'Assigned Lab Room: Pending Staff Assignment', findText: () => null, editAsText: () => ({ deleteText: () => {}, insertText: () => {} }), setText: () => {} },
        { getText: () => 'Assigned Supervisor: Pending Staff Assignment', findText: () => null, editAsText: () => ({ deleteText: () => {}, insertText: () => {} }), setText: () => {} },
        { getText: () => 'TALT Comments: -', findText: () => null, editAsText: () => ({ deleteText: () => {}, insertText: () => {} }), setText: () => {} }
      ],
      getTables: () => [
        makeMockTbl('Item Name', 5),
        makeMockTbl('Chemical Name', 6),
        makeMockTbl('Clarification', 2)
      ],
      findText: () => null
    };
    const fakeTab = {
      getId: () => 't.sync1',
      asDocumentTab: () => ({
        getBody: () => fakeBody,
        getNamedRanges: () => []
      })
    };
    sandbox.DocumentApp.openById = () => {
      docOpenCount++;
      return {
        getTab: () => fakeTab,
        getTabs: () => [fakeTab],
        saveAndClose: () => { docSaveCount++; }
      };
    };

    sandbox.syncBookingDocTab_('https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit?tab=t.sync1', {
      reviewUpdates: { status: 'APPROVED', labRoom: 'Chem Lab 2', supervisor: 'Mr.Mek', feedback: 'OK' },
      equipment: [{ fromLab: 'Yes', name: 'Beaker', qty: 1, approval: 'Approved', remark: '' }],
      chemicals: [{ fromLab: 'Yes', name: 'NaCl', state: 'Solid', qty: 5, unit: 'g', approval: 'Approved', remark: '' }],
      clarRounds: [{ round: 1, askedBy: 'staff@mahidol.ac.th', askedAt: '2026-11-28', items: [{ label: 'Beaker', question: 'Size?' }], answeredBy: 'stu@mahidol.ac.th', answeredAt: '2026-11-28', answers: [{ label: 'Beaker', answer: '250mL' }] }]
    });
    assert.strictEqual(docOpenCount, 1, 'syncBookingDocTab_ must open Google Doc only once across all sections');
    assert.strictEqual(docSaveCount, 1, 'syncBookingDocTab_ must saveAndClose only once across all sections');
  });

  test('TC-V334A-01', 'Booked Lab Class Slot manager (apiManageLabClassBlock + Client UI) edits, reschedules & releases BLK- slots', () => {
    let caller = 'admin.test@mahidol.ac.th';
    const { sandbox, studentSheets, backendSheets } = createV331Env({
      scheduleRows: [
        ['Date', 'DayType', 'BellSchedule', 'Periods', 'Project / Lab Class Title', 'Status', 'Supervisor', 'Lab Room', 'Remark'],
        ['2026-12-01', 'A', 'Regular', 'P5', '', 'OPEN', '', '', ''],
        ['2026-12-02', 'B', 'Wed', 'P8 (30min)', '', 'OPEN', '', '', '']
      ],
      queueRows: [
        ['Booking ID', 'Timestamp', 'Date', 'Period', 'Project Name', 'Grade', 'Members', 'Member Emails', 'Science Teacher', 'Lab Room', 'Assigned Supervisor', 'Approval Status', 'Equipment JSON', 'Chemicals JSON', 'Booking Tab URL', 'Feedback', 'Booking Tab', 'Procedure', 'Waste Disposal', 'Student Notes', 'Clarification Log JSON'],
        ['t.stu1', new Date(), '2026-12-01', 'P5', 'G10-01: Base Titration', 'G10', 'Alice', 'student1@student.mahidol.ac.th', 'Ms.Fay', 'Chem Lab 2', 'Mr.Mek', 'APPROVED', '[]', '[]', '', '', 'Tue P5, Dec-01', 'Proc', 'Waste', '', '[]']
      ]
    });
    sandbox.Session.getActiveUser = () => ({ getEmail: () => caller });

    const blkRes = sandbox.apiBlockLabClassSlots({
      classTitle: 'Gen.Bio Osmosis Lab',
      labRoom: 'Bio Lab 1',
      slots: [{ date: '2026-12-01', period: 'P5' }],
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 3 }],
      remark: 'Section 1'
    });
    assert.strictEqual(blkRes.ok, true);

    const blkRowNum = backendSheets['Queue'].getDataRange().getValues().length;
    assert.strictEqual(blkRowNum, 3);
    caller = 'student1@student.mahidol.ac.th';
    const deniedRes = sandbox.apiManageLabClassBlock({ rowNum: blkRowNum, action: 'release' });
    assert.strictEqual(deniedRes.ok, false);
    assert.strictEqual(deniedRes.code, 'AUTH_DENIED');

    caller = 'admin.test@mahidol.ac.th';
    const stuBookingId = String(backendSheets['Queue']._rows[1][0]);
    const blkBookingId = String(backendSheets['Queue']._rows[blkRowNum - 1][0]);
    const nonBlkRes = sandbox.apiManageLabClassBlock({ rowNum: 2, bookingId: stuBookingId, action: 'update', classTitle: 'Hijack', date: '2026-12-01', period: 'P5', labRoom: 'Bio Lab 1' });
    assert.strictEqual(nonBlkRes.ok, false);
    assert(nonBlkRes.message.includes('BLK-'), nonBlkRes.message);

    // Update & reschedule BLK slot from Dec 01 P5 -> Dec 02 Wed P8 (auto maps to P8 (30min))
    const updRes = sandbox.apiManageLabClassBlock({
      rowNum: blkRowNum,
      bookingId: blkBookingId,
      action: 'update',
      classTitle: 'AP Bio Enzyme Lab',
      date: '2026-12-02',
      period: 'P8',
      labRoom: 'Bio Lab 2',
      supervisor: 'Mai',
      equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: 2 }],
      remark: 'Moved to Bio Lab 2'
    });
    assert.strictEqual(updRes.ok, true, updRes.message);
    assert.strictEqual(updRes.data.period, 'P8 (30min)');
    assert.strictEqual(updRes.data.supervisor, 'Ms.Mai');

    const schedAfterUpd = studentSheets['Schedule'].getDataRange().getValues();
    assert.strictEqual(schedAfterUpd[1][5], 'BOOKED', 'Old slot (2026-12-01 P5) must revert from UNAVAILABLE to student BOOKED');
    assert.strictEqual(schedAfterUpd[2][5], 'UNAVAILABLE (Lab Class)', 'New slot (2026-12-02 P8 (30min)) must be blocked');
    assert(schedAfterUpd[2][4].includes('AP Bio Enzyme Lab'));

    // Client DOM test: Booked Lab Class list + Manage Modal + Slot Detail + Logs Manage Class button
    const h = createClientDomHarness({ includeFooter: true });
    const ctx = h.clientCtx;
    const qRecs = [
      { rowNum: 2, bookingId: 't.stu1', date: '2026-12-01', period: 'P5', projectId: 'G10-01', projectName: 'G10-01: Base Titration', grade: 'G10', labRoom: 'Chem Lab 2', supervisor: 'Mr.Mek', status: 'APPROVED', equipment: [], chemicals: [] },
      { rowNum: 3, bookingId: 'BLK-20261128-01ABCD', date: '2026-12-02', period: 'P8 (30min)', projectName: 'AP Bio Enzyme Lab', grade: 'CLASS', labRoom: 'Bio Lab 2', supervisor: 'Ms.Mai', status: 'UNAVAILABLE (Lab Class)', equipment: [{ fromLab: 'Yes', name: 'Hotplate stirrer', qty: '2', approval: 'Approved' }], chemicals: [], feedback: 'Moved to Bio Lab 2' }
    ];
    ctx.initForm({
      userEmail: 'admin.test@mahidol.ac.th',
      isStaff: true,
      isTalt: true,
      isObserver: false,
      canBook: true,
      canReview: true,
      userRoleLabel: 'Admin',
      appVersion: 'v3.3.7a',
      rooms: ['Chem Lab 2', 'Bio Lab 1', 'Bio Lab 2'],
      supervisors: [{ name: 'Mai', displayName: 'Ms.Mai', role: 'TA' }],
      projects: [],
      inventory: [{ category: 'Equipment', name: 'Hotplate stirrer', type: 'Tool', totalStock: 8 }],
      sortedDates: ['2026-12-01', '2026-12-02'],
      allSchoolDates: ['2026-12-01', '2026-12-02'],
      bookableDates: ['2026-12-01', '2026-12-02'],
      taltBookableDates: ['2026-12-01', '2026-12-02'],
      dateMetaMap: { '2026-12-01': { bellSchedule: 'Regular', periods: ['P5'] }, '2026-12-02': { bellSchedule: 'Wed', periods: ['P8 (30min)'] } },
      tutorialStatus: { studentCompleted: true, teacherCompleted: true, staffCompleted: true },
      activeBookings: qRecs,
      allQueueRecords: qRecs,
      pendingQueue: [],
      myBookings: [],
      auditLogs: [],
      chemicalPrepLogs: []
    });
    ctx.renderBlockWeekGrid();
    assert.strictEqual(h.elements['bookedBlkCountBadge'].innerText, '1');
    assert(h.elements['bookedLabClassesBody'].innerHTML.includes('AP Bio Enzyme Lab'));
    ctx.openLabClassManageModal(3);
    assert.strictEqual(h.elements['labClassManageModal'].classList.contains('hidden'), false);
    assert.strictEqual(h.elements['manageBlkTitle'].value, 'AP Bio Enzyme Lab');
    ctx.openSlotDetailModal(qRecs[1]);
    assert(h.elements['modalBodyContent'].innerHTML.includes('View / Edit Lab Class'));
    ctx.renderAllBookingsLogTable();
    assert(h.elements['allBookingsLogBody'].innerHTML.includes('openLabClassManageModal(3)'));

    // Release BLK slot -> Schedule returns OPEN and stock is freed
    const relRes = sandbox.apiManageLabClassBlock({ rowNum: blkRowNum, bookingId: blkBookingId, action: 'release', reason: 'Class cancelled' });
    assert.strictEqual(relRes.ok, true, relRes.message);
    assert.strictEqual(studentSheets['Schedule'].getDataRange().getValues()[2][5], 'OPEN');
  });

  await Promise.all(asyncQueue);
  const failed = results.filter(r => !r.passed);
  console.log(`\n=== v3.3.7a Tests Summary: ${results.length - failed.length}/${results.length} passed ===`);
  if (failed.length > 0) {
    throw new Error(`v331-features.test.js: ${failed.length} test(s) failed`);
  }
}

module.exports = { run: runV331Tests };
if (require.main === module) {
  runV331Tests().catch(err => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
