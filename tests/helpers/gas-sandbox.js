/**
 * @file tests/helpers/gas-sandbox.js
 * @purpose Shared Node VM loader & Google Workspace stub primitives for offline GAS server + split HTML client unit tests.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const APP_SCRIPT_DIR = path.join(ROOT_DIR, 'App_Script');

const SYNTH_ADMIN_EMAIL = 'admin.test@mahidol.ac.th';
const SYNTH_STAFF_EMAIL = 'staff.test@mahidol.ac.th';
const SYNTH_TEACHER_EMAIL = 'teacher.test@mahidol.ac.th';
const SYNTH_STUDENT_EMAIL = 'student.test@student.mahidol.ac.th';
const SYNTH_TEST_DOC_ID = 'SYNTH_TEST_DOC_ID_00000000000001';
const SYNTH_TEST_DOC_ID_2 = 'SYNTH_TEST_DOC_ID_00000000000002';
const SYNTH_TEST_DOC_ID_3 = 'SYNTH_TEST_DOC_ID_00000000000003';
const SYNTH_TEST_DOC_URL = `https://docs.google.com/document/d/${SYNTH_TEST_DOC_ID}/edit`;

function getServerFiles(appScriptDir = APP_SCRIPT_DIR) {
  return fs.readdirSync(appScriptDir)
    .filter(f => f.endsWith('.js'))
    .sort((a, b) => a.localeCompare(b));
}

function loadAppScriptFiles(sandbox, appScriptDir = APP_SCRIPT_DIR) {
  const files = getServerFiles(appScriptDir);
  for (const f of files) {
    const code = fs.readFileSync(path.join(appScriptDir, f), 'utf8');
    vm.runInContext(code, sandbox, { filename: f });
  }
  return files;
}

function normalizeClientScriptOpts_(appScriptDirOrOpts, includeFooter = false) {
  if (appScriptDirOrOpts && typeof appScriptDirOrOpts === 'object') {
    const roleMode = String(appScriptDirOrOpts.roleMode || 'admin').toLowerCase();
    return {
      appScriptDir: appScriptDirOrOpts.appScriptDir || APP_SCRIPT_DIR,
      includeFooter: Boolean(appScriptDirOrOpts.includeFooter),
      roleMode: (roleMode === 'student' || roleMode === 'staff' || roleMode === 'admin') ? roleMode : 'admin'
    };
  }
  return {
    appScriptDir: appScriptDirOrOpts || APP_SCRIPT_DIR,
    includeFooter: Boolean(includeFooter),
    roleMode: 'admin'
  };
}

function getClientScriptFiles(appScriptDirOrOpts = APP_SCRIPT_DIR, includeFooter = false) {
  const opts = normalizeClientScriptOpts_(appScriptDirOrOpts, includeFooter);
  const { appScriptDir, roleMode } = opts;
  const includeStaffUi = roleMode === 'staff' || roleMode === 'admin';
  const includeAdminUi = roleMode === 'admin';

  const indexPath = path.join(appScriptDir, 'Index.html');
  let ordered = ['Script_State.html', 'Script_CalendarViews.html', 'Script_BookingForm.html'];
  if (includeStaffUi) {
    ordered.push('Script_StaffWorkflows.html', 'Script_StaffDashboard.html', 'Script_ProjectsDirectory.html');
  }
  if (includeAdminUi) {
    ordered.push('Script_AdminTemplates.html', 'Script_AdminCalendar.html');
  }
  ordered.push('Script_Tutorial.html');

  if (fs.existsSync(indexPath)) {
    let indexHtml = fs.readFileSync(indexPath, 'utf8');
    if (!includeStaffUi) {
      indexHtml = indexHtml.replace(/<\?\s*if\s*\(Boolean\(typeof includeStaffUi[\s\S]*?<\?\s*\}\s*\?>/g, '');
    }
    if (!includeAdminUi) {
      indexHtml = indexHtml.replace(/<\?\s*if\s*\(Boolean\(typeof includeAdminUi[\s\S]*?<\?\s*\}\s*\?>/g, '');
    }
    const includes = [...indexHtml.matchAll(/include_?\('([^']+)'/g)].map(m => m[1] + '.html');
    const scriptsOnly = includes.filter(f => f.startsWith('Script_') && fs.existsSync(path.join(appScriptDir, f)));
    if (scriptsOnly.length > 0) ordered = scriptsOnly;
  }
  if (opts.includeFooter && fs.existsSync(path.join(appScriptDir, 'Footer.html'))) {
    ordered.push('Footer.html');
  }
  return ordered.filter(f => fs.existsSync(path.join(appScriptDir, f)));
}

function readCombinedClientScripts(appScriptDirOrOpts = APP_SCRIPT_DIR, includeFooter = false) {
  const opts = normalizeClientScriptOpts_(appScriptDirOrOpts, includeFooter);
  const files = getClientScriptFiles(opts);
  const rawHtml = files.map(f => fs.readFileSync(path.join(opts.appScriptDir, f), 'utf8')).join('\n');
  const scriptMatches = [...rawHtml.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
  const jsCode = scriptMatches.map(m => m[1]).join('\n');
  return { files, rawHtml, jsCode };
}

function loadClientScripts(sandbox, opts = {}) {
  const bundle = readCombinedClientScripts({
    appScriptDir: opts.appScriptDir || APP_SCRIPT_DIR,
    includeFooter: Boolean(opts.includeFooter),
    roleMode: opts.roleMode || 'admin'
  });
  vm.runInContext(bundle.jsCode, sandbox, { filename: 'ClientBundle.html' });
  return bundle;
}

function makeSheet(name, initialRows = []) {
  const rows = initialRows.map(r => [...r]);
  const validations = {};
  const clearedValidations = [];
  const sheet = {
    _name: name,
    _rows: rows,
    _validations: validations,
    _clearedValidations: clearedValidations,
    _cleared: false,
    _hiddenRows: [],
    getName: () => name,
    getLastRow: () => rows.length,
    getLastColumn: () => (rows[0] ? rows[0].length : 1),
    clear: () => { rows.length = 0; sheet._cleared = true; },
    deleteRow: (rIdx) => { rows.splice(rIdx - 1, 1); },
    deleteColumn: (cIdx) => { rows.forEach(r => r.splice(cIdx - 1, 1)); },
    deleteColumns: (cStart, count) => { rows.forEach(r => r.splice(cStart - 1, count)); },
    setFrozenRows: () => sheet,
    autoResizeColumns: () => sheet,
    appendRow: (row) => { rows.push([...row]); return sheet; },
    hideRows: (rIdx) => { sheet._hiddenRows.push(rIdx); },
    getDataRange: () => ({
      getValues: () => rows.map(r => [...r]),
      getDisplayValues: () => rows.map(r => r.map(v => (v == null ? '' : String(v))))
    }),
    getRange: (rowOrA1, col, numRows, numCols) => {
      if (typeof rowOrA1 === 'string') {
        const m = rowOrA1.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
        const colIdx = (c) => c.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        return {
          _a1: rowOrA1,
          setDataValidation: (rule) => { validations[rowOrA1] = rule; },
          clearDataValidations: () => { delete validations[rowOrA1]; clearedValidations.push(rowOrA1); },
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
        clearContent: () => { rows.splice(rStart, rCount); return rangeObj; },
        setDataValidation: (rule) => { validations[`R${rowOrA1}C${col}`] = rule; return rangeObj; },
        clearDataValidations: () => rangeObj,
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

function makeWorkbook(sheetMap) {
  return {
    getSheetByName: (n) => sheetMap[n] || null,
    insertSheet: (n) => {
      sheetMap[n] = makeSheet(n, []);
      return sheetMap[n];
    }
  };
}

function createClientDomHarness(opts = {}) {
  const elements = {};
  const storageMap = {};
  const rpcCalls = [];
  const docListeners = {};

  function makeClassList() {
    return {
      _set: new Set(['hidden']),
      add: function (...cls) { cls.forEach(c => this._set.add(c)); },
      remove: function (...cls) { cls.forEach(c => this._set.delete(c)); },
      toggle: function (c, force) {
        if (force === undefined) {
          if (this._set.has(c)) this._set.delete(c);
          else this._set.add(c);
        } else if (force) this._set.add(c);
        else this._set.delete(c);
      },
      contains: function (c) { return this._set.has(c); }
    };
  }

  function makeEl(id, extra = {}) {
    if (!elements[id]) {
      const el = Object.assign({
        id,
        _value: '',
        _innerHTML: '',
        innerText: '',
        textContent: '',
        title: '',
        checked: false,
        disabled: false,
        style: {},
        dataset: {},
        attrs: {},
        children: [],
        options: [],
        _selectedIndex: -1,
        _qsCache: {},
        classList: makeClassList(),
        get value() {
          if (this.options.length > 0 && this._selectedIndex >= 0 && this.options[this._selectedIndex]) {
            return this.options[this._selectedIndex].value;
          }
          return this._value;
        },
        set value(v) {
          this._value = String(v == null ? '' : v);
          const idx = this.options.findIndex(o => String(o.value) === this._value);
          if (idx >= 0) this._selectedIndex = idx;
        },
        get selectedIndex() { return this._selectedIndex; },
        set selectedIndex(idx) {
          this._selectedIndex = Number(idx);
          if (this.options[this._selectedIndex]) this._value = this.options[this._selectedIndex].value;
        },
        get innerHTML() { return this._innerHTML; },
        set innerHTML(v) {
          this._innerHTML = String(v);
          if (v === '') {
            this.options = [];
            this.children = [];
            this._value = '';
            this._selectedIndex = -1;
          }
        },
        setAttribute: function (k, v) { this.attrs[k] = String(v); },
        getAttribute: function (k) { return this.attrs[k] || null; },
        removeAttribute: function (k) { delete this.attrs[k]; delete this[k]; },
        appendChild: function (child) { this.children.push(child); return child; },
        add: function (opt) {
          this.options.push(opt);
          this.children.push(opt);
          if (this.options.length === 1 && !opt.disabled) {
            this._value = opt.value;
            this._selectedIndex = 0;
          }
        },
        remove: function () {},
        contains: function () { return false; },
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
      elements[id] = el;
    }
    return elements[id];
  }

  const docObj = {
    hidden: false,
    getElementById: (id) => makeEl(id),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: (tag) => {
      const upper = String(tag || '').toUpperCase();
      const extra = upper === 'A' ? { tagName: upper, href: '' } : { tagName: upper };
      return makeEl('dyn_' + tag + '_' + Math.random().toString(36).slice(2, 8), extra);
    },
    addEventListener: (ev, fn) => {
      if (!docListeners[ev]) docListeners[ev] = [];
      docListeners[ev].push(fn);
    },
    removeEventListener: () => {}
  };

  const rpcMockResults = opts.rpcMockResults || {};

  const clientCtx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Promise, Set,
    parseInt, parseFloat, isNaN,
    navigator: {
      userAgent: opts.userAgent || 'Mozilla/5.0',
      platform: opts.platform || 'Win32',
      maxTouchPoints: opts.maxTouchPoints || 0
    },
    Option: function (text, value) {
      return { text: String(text == null ? '' : text), value: value !== undefined ? String(value) : String(text == null ? '' : text) };
    },
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(storageMap, k) ? storageMap[k] : null),
      setItem: (k, v) => { storageMap[k] = String(v); },
      removeItem: (k) => { delete storageMap[k]; }
    },
    setTimeout: opts.setTimeout || ((fn) => { if (typeof fn === 'function') fn(); return 1; }),
    clearTimeout: () => {},
    window: {
      open: () => {},
      scrollTo: () => {},
      innerWidth: 1280,
      innerHeight: 800,
      location: { href: '' },
      addEventListener: () => {},
      removeEventListener: () => {}
    },
    document: docObj,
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
                  return (...args) => {
                    rpcCalls.push({ method: p2, args, handlers: h });
                    if (Object.prototype.hasOwnProperty.call(rpcMockResults, p2)) {
                      const mockVal = typeof rpcMockResults[p2] === 'function'
                        ? rpcMockResults[p2](...args)
                        : rpcMockResults[p2];
                      if (mockVal instanceof Error) {
                        if (h.onFailure) h.onFailure(mockVal);
                      } else if (h.onSuccess) {
                        h.onSuccess(mockVal);
                      }
                    }
                  };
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
  const resolvedRoleMode = opts.roleMode || (opts.includeStaff === false ? 'student' : 'admin');
  const loadedBundle = loadClientScripts(clientCtx, {
    includeFooter: Boolean(opts.includeFooter),
    roleMode: resolvedRoleMode
  });

  return {
    clientCtx,
    elements,
    makeEl,
    storageMap,
    rpcCalls,
    docListeners,
    loadedFiles: loadedBundle.files,
    setAppData: (d) => {
      clientCtx.__NEXT_APP_DATA__ = d;
      vm.runInContext('APP_DATA = __NEXT_APP_DATA__; window.APP_DATA = __NEXT_APP_DATA__;', clientCtx);
    }
  };
}

function makeScriptPropertiesMock(initialProps = {}) {
  const store = Object.assign({
    STUDENT_SHEET_ID: 'STU_SHEET_ID',
    BACKEND_SHEET_ID: 'BACK_SHEET_ID',
    TEMPLATE_DOC_ID: 'TPL_DOC_ID',
    TEST_DOC_ID: 'TEST_DOC_ID',
    PROPOSAL_GENERATOR_SHEET_ID: 'PROP_SHEET_ID',
    WEBAPP_DEV_URL: 'https://script.google.com/dev',
    SUPERADMIN_EMAIL: SYNTH_ADMIN_EMAIL,
    ADMIN_GATEWAY_PIN: '2026',
    SUPPORT_CONTACT_EMAIL: 'support@mahidol.ac.th',
    GCHAT_TALT_WEBHOOK_URL: 'https://chat.googleapis.com/v1/spaces/TEST/messages?key=k&token=t'
  }, initialProps);
  return {
    _store: store,
    getScriptProperties: () => ({
      getProperty: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setProperty: (k, v) => { store[k] = String(v); },
      setProperties: (obj, delAll) => {
        if (delAll) Object.keys(store).forEach(k => delete store[k]);
        Object.keys(obj || {}).forEach(k => { store[k] = String(obj[k]); });
      },
      deleteProperty: (k) => { delete store[k]; },
      getProperties: () => Object.assign({}, store)
    })
  };
}

function makeScriptCacheMock(initialCache = {}) {
  const store = Object.assign({}, initialCache);
  const putLog = [];
  return {
    _store: store,
    _putLog: putLog,
    getScriptCache: () => ({
      get: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      put: (k, v, ttl) => {
        store[k] = String(v);
        putLog.push({ key: k, value: String(v), ttl: ttl || 0, bytes: Buffer.byteLength(String(v), 'utf8') });
      },
      remove: (k) => { delete store[k]; },
      removeAll: (keys) => { (keys || []).forEach(k => delete store[k]); }
    })
  };
}

function makeLockServiceMock(opts = {}) {
  const state = {
    locked: false,
    depth: 0,
    owner: null,
    acquireCount: 0,
    releaseCount: 0,
    prematureReleaseCount: 0,
    failAcquire: Boolean(opts.failAcquire)
  };
  return {
    _state: state,
    getScriptLock: () => ({
      tryLock: () => {
        if (state.failAcquire) return false;
        state.locked = true;
        state.depth++;
        if (!state.owner) state.owner = 'script';
        state.acquireCount++;
        return true;
      },
      waitLock: () => {
        if (state.failAcquire) throw new Error('Could not obtain lock');
        state.locked = true;
        state.depth++;
        if (!state.owner) state.owner = 'script';
        state.acquireCount++;
      },
      hasLock: () => Boolean(state.locked),
      releaseLock: () => {
        if (state.depth > 1) {
          state.prematureReleaseCount++;
        }
        state.depth = Math.max(0, state.depth - 1);
        state.locked = state.depth > 0;
        if (!state.locked) state.owner = null;
        state.releaseCount++;
      }
    })
  };
}

module.exports = {
  ROOT_DIR,
  APP_SCRIPT_DIR,
  SYNTH_ADMIN_EMAIL,
  SYNTH_STAFF_EMAIL,
  SYNTH_TEACHER_EMAIL,
  SYNTH_STUDENT_EMAIL,
  SYNTH_TEST_DOC_ID,
  SYNTH_TEST_DOC_ID_2,
  SYNTH_TEST_DOC_ID_3,
  SYNTH_TEST_DOC_URL,
  getServerFiles,
  loadAppScriptFiles,
  getClientScriptFiles,
  readCombinedClientScripts,
  loadClientScripts,
  makeSheet,
  makeWorkbook,
  makeScriptPropertiesMock,
  makeScriptCacheMock,
  makeLockServiceMock,
  createClientDomHarness
};
