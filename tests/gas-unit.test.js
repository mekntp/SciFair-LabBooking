/**
 * gworkspace-qa-suite: unit-gas runner (tests/gas-unit.test.js)
 * Executes all consolidated offline GAS unit suites plus OAuth scope & manifest validation,
 * reporting ALL failing suites before exiting with a non-zero code.
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const suites = [
  'core-security.test.js',
  'booking-workflow.test.js',
  'v310-features.test.js',
  'v311-features.test.js',
  'v312-features.test.js',
  'v320-features.test.js',
  'v330-features.test.js',
  'workflows-e2e.test.js',
  'v335-features.test.js',
  'v331-features.test.js',
  'v340-hardening.test.js',
  'f15-projects-directory.test.js',
  'v342-queue-foundation.test.js',
  'v343-outbox-perf.test.js',
  'v350-ops-features.test.js',
  'v360-phase4.test.js',
  'v361a-polish-ack.test.js',
  'v361b-fixes.test.js',
  'v362-prerelease-fixes.test.js',
  'v370a-ux-shell.test.js',
  'v370b-ux-surfaces.test.js',
  'v371a-security-hardening.test.js',
  'v371b-integrity-ui.test.js',
  'v372-hotfixes.test.js',
  'v372b-hardening.test.js',
  'v372c-polish-ops.test.js'
];

const failures = [];
const originalExit = process.exit.bind(process);

async function runSuite(label, fn) {
  process.exit = (code) => {
    const exitCode = code || 0;
    if (exitCode !== 0) {
      throw new Error(`Suite exited with code ${exitCode}`);
    }
  };
  try {
    const exported = await fn();
    if (exported && typeof exported.run === 'function') {
      await exported.run();
    } else if (exported && typeof exported.then === 'function') {
      await exported;
    }
  } catch (err) {
    failures.push({ suite: label, error: err });
    console.error(`FAIL [${label}]: ${err && err.message ? err.message : err}`);
  } finally {
    process.exit = originalExit;
  }
}

async function main() {
  for (const suiteFile of suites) {
    await runSuite(suiteFile, () => require(path.resolve(__dirname, suiteFile)));
  }

  // Validate appsscript.json OAuth scopes, runtime, timezone, webapp access & advanced services
  await runSuite('TC-OAUTH-009', () => {
    const appDir = path.resolve(__dirname, '..', 'App_Script');
    const manifest = JSON.parse(fs.readFileSync(path.join(appDir, 'appsscript.json'), 'utf8'));
    const scopes = new Set(manifest.oauthScopes || []);

    assert.strictEqual(manifest.runtimeVersion, 'V8', 'appsscript.json runtimeVersion must be V8');
    assert.strictEqual(manifest.timeZone, 'Asia/Bangkok', 'appsscript.json timeZone must be Asia/Bangkok');
    assert.strictEqual(manifest.webapp && manifest.webapp.executeAs, 'USER_DEPLOYING', 'appsscript.json webapp.executeAs must be USER_DEPLOYING');
    assert.strictEqual(manifest.webapp && manifest.webapp.access, 'DOMAIN', 'appsscript.json webapp.access must be DOMAIN');

    const advServices = (manifest.dependencies && Array.isArray(manifest.dependencies.enabledAdvancedServices))
      ? manifest.dependencies.enabledAdvancedServices
      : [];
    assert(
      advServices.some(s => s && s.serviceId === 'docs' && s.version === 'v1' && s.userSymbol === 'Docs'),
      'appsscript.json dependencies.enabledAdvancedServices must declare Docs v1'
    );
    assert(
      advServices.some(s => s && s.serviceId === 'drive' && s.version === 'v3' && s.userSymbol === 'Drive'),
      'appsscript.json dependencies.enabledAdvancedServices must declare Drive v3'
    );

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
    console.log('PASS: TC-OAUTH-009 All Workspace services, runtime/timezone/webapp settings, and Docs v1 + Drive v3 advanced services match appsscript.json');
  });

  if (failures.length > 0) {
    console.error(`\n=== GAS UNIT SUITE SUMMARY: ${failures.length} suite(s) failed out of ${suites.length + 1} ===`);
    failures.forEach(f => {
      console.error(`  - ${f.suite}: ${f.error && f.error.message ? f.error.message : f.error}`);
    });
    process.exit(1);
  }

  console.log(`\n=== ALL ${suites.length + 1} GAS UNIT SUITES PASSED ===`);
}

main().catch((err) => {
  console.error(`FATAL [gas-unit.test.js]: ${err && err.stack ? err.stack : err}`);
  process.exit(1);
});
