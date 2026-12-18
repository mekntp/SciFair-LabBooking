/**
 * gworkspace-qa-suite: unit-gas runner (tests/gas-unit.test.js)
 * Executes consolidated offline GAS unit suites plus OAuth scope & manifest validation.
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

// 1. Run primary offline GAS security & core unit suite
require(path.resolve(__dirname, 'core-security.test.js'));

// 1b. Run Bookings Workflow unit & student-simulation tests (driven by tests/mock-bookings.json)
require(path.resolve(__dirname, 'booking-workflow.test.js'));

// 1c. Run v3.1.0a feature tests
require(path.resolve(__dirname, 'v310-features.test.js'));

// 1d. Run v3.1.1a feature tests
require(path.resolve(__dirname, 'v311-features.test.js'));

// 1e. Run v3.1.2a feature tests
require(path.resolve(__dirname, 'v312-features.test.js'));

// 1f. Run v3.2.0a + v3.3.0a feature tests
require(path.resolve(__dirname, 'v320-features.test.js'));

// 1g. Run v3.3.0b feature tests (Teacher/HoD Observer RBAC, Interactive Pill, Zero Alerts, Book Again, Drafts, Internal Audit)
require(path.resolve(__dirname, 'v330-features.test.js'));

// 1h. Run comprehensive end-to-end workflows test suite (WF-01..WF-08)
require(path.resolve(__dirname, 'workflows-e2e.test.js'));

// 1i. Run v3.3.5a / v3.3.5b feature tests
require(path.resolve(__dirname, 'v335-features.test.js'));

// 2. Validate appsscript.json OAuth scopes against Workspace services used in App_Script/*.js
const appDir = path.resolve(__dirname, '..', 'App_Script');
const manifest = JSON.parse(fs.readFileSync(path.join(appDir, 'appsscript.json'), 'utf8'));
const scopes = new Set(manifest.oauthScopes || []);

const serviceScopeMap = {
  'SpreadsheetApp': 'https://www.googleapis.com/auth/spreadsheets',
  'DocumentApp': 'https://www.googleapis.com/auth/documents',
  'DriveApp': 'https://www.googleapis.com/auth/drive',
  'GmailApp': 'https://mail.google.com/',
  'MailApp': 'https://www.googleapis.com/auth/script.send_mail',
  'Session': 'https://www.googleapis.com/auth/userinfo.email',
  'ScriptApp': 'https://www.googleapis.com/auth/script.scriptapp',
  'UrlFetchApp': 'https://www.googleapis.com/auth/script.external_request'
};

const jsSource = fs.readdirSync(appDir)
  .filter(f => f.endsWith('.js'))
  .map(f => fs.readFileSync(path.join(appDir, f), 'utf8'))
  .join('\n');

const expectedAllowedScopes = new Set();
for (const [svc, requiredScopes] of Object.entries(serviceScopeMap)) {
  if (new RegExp(`\\b${svc}\\b`).test(jsSource)) {
    const scopeList = Array.isArray(requiredScopes) ? requiredScopes : [requiredScopes];
    scopeList.forEach(reqScope => {
      expectedAllowedScopes.add(reqScope);
      assert(scopes.has(reqScope), `Missing OAuth scope ${reqScope} for ${svc}`);
    });
  }
}
assert.strictEqual(scopes.has('https://www.googleapis.com/auth/gmail.send'), false, 'Redundant gmail.send scope must be omitted when mail.google.com + script.send_mail are used');
const unexpectedExtraScopes = [...scopes].filter(s => !expectedAllowedScopes.has(s));
assert.deepStrictEqual(unexpectedExtraScopes, [], `Unexpected extra OAuth scopes in appsscript.json: ${unexpectedExtraScopes.join(', ')}`);
console.log('PASS: TC-OAUTH-009 All Workspace services match exact least-privilege OAuth scopes in appsscript.json (no extra scopes)');
require(path.resolve(__dirname, 'v331-features.test.js'));
require(path.resolve(__dirname, 'v340-hardening.test.js'));
require(path.resolve(__dirname, 'f15-projects-directory.test.js'));
require(path.resolve(__dirname, 'v342-queue-foundation.test.js'));
