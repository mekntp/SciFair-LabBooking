/**
 * gworkspace-qa-suite: unit-gas runner (tests/gas-unit.test.js)
 * Executes core offline GAS stub suite plus OAuth scope & manifest validation.
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

// 1. Run primary offline GAS unit suite
require(path.resolve(__dirname, '..', 'test', 'run_tests.js'));

// 1b. Run Bookings Workflow unit & student-simulation tests (driven by tests/mock-bookings.json)
require(path.resolve(__dirname, 'booking-workflow.test.js'));

// 1c. Run v3.1.0a feature tests (HoD clearance, Doc tables/chips, NamedRange sync, radio Queue, ProductionReset)
require(path.resolve(__dirname, 'v310-features.test.js'));

// 1d. Run v3.1.1a feature tests (Supervisor Title, tabId Booking ID, Queue/Logs Booking Tab URL + Tab, GmailApp alias, pre-test cleanup, Wed P8 modal)
require(path.resolve(__dirname, 'v311-features.test.js'));

// 1e. Run v3.1.2a feature tests (gmail.settings.basic, multi-row Doc table/optionProperties, Booking Logs + Edit diff email, Student Clarify workflow, 5-col sorted Queue, googledocs:// fallback)
require(path.resolve(__dirname, 'v312-features.test.js'));

// 1f. Run v3.2.0a feature tests (OAuth mail.google.com, digest template, plain-text Doc mirror, 5-col queue & review modal, itemized clarify, P8 Autoclave rules)
require(path.resolve(__dirname, 'v320-features.test.js'));

// 1g. Run comprehensive end-to-end workflows test suite (WF-01..WF-08)
require(path.resolve(__dirname, 'workflows-e2e.test.js'));

// 2. Validate appsscript.json OAuth scopes against Workspace services used in App_Script/*.js
const appDir = path.resolve(__dirname, '..', 'App_Script');
const manifest = JSON.parse(fs.readFileSync(path.join(appDir, 'appsscript.json'), 'utf8'));
const scopes = new Set(manifest.oauthScopes || []);

const serviceScopeMap = {
  'SpreadsheetApp': 'https://www.googleapis.com/auth/spreadsheets',
  'DocumentApp': 'https://www.googleapis.com/auth/documents',
  'DriveApp': 'https://www.googleapis.com/auth/drive',
  'GmailApp': [
    'https://mail.google.com/',
    'https://www.googleapis.com/auth/gmail.send'
  ],
  'MailApp': 'https://www.googleapis.com/auth/script.send_mail',
  'Session': 'https://www.googleapis.com/auth/userinfo.email',
  'ScriptApp': 'https://www.googleapis.com/auth/script.scriptapp',
  'UrlFetchApp': 'https://www.googleapis.com/auth/script.external_request'
};

const jsSource = fs.readdirSync(appDir)
  .filter(f => f.endsWith('.js'))
  .map(f => fs.readFileSync(path.join(appDir, f), 'utf8'))
  .join('\n');

for (const [svc, requiredScopes] of Object.entries(serviceScopeMap)) {
  if (new RegExp(`\\b${svc}\\b`).test(jsSource)) {
    const scopeList = Array.isArray(requiredScopes) ? requiredScopes : [requiredScopes];
    scopeList.forEach(reqScope => {
      assert(scopes.has(reqScope), `Missing OAuth scope ${reqScope} for ${svc}`);
    });
  }
}
console.log('PASS: TC-OAUTH-009 All Workspace services have matching OAuth scopes in appsscript.json');
