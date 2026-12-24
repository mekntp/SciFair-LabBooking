# Science Fair Lab Booking & Document Automation System

**Ecosystem:** Lab Oops OS (Project 13) — MUIDS Science Department  
**GitHub Repository:** `https://github.com/mekntp/SciFair-LabBooking` *(Private)*  
**Live Production (`/exec`):** `<PRODUCTION_EXEC_URL>` *(managed via `ScriptProperties` / `Backend!Config!WEBAPP_EXEC_URL`)*  
**Development Web App (`/dev`, `@HEAD`):** `<DEV_URL>` *(managed via `ScriptProperties!WEBAPP_DEV_URL`)*  
**TALT Google Chat Space:** `<GCHAT_SPACE_URL>` *(webhook stored exclusively in `ScriptProperties!GCHAT_TALT_WEBHOOK_URL`)*  
**Tester Protocol Note (Stealth Admin):** `Ctrl + Shift + Q` opens Stealth Admin Mode (Admin-only); in automated/browser tests inside the nested Apps Script iframe where key shortcuts may not dispatch, click the developer signature (`#devSignature`) in the bottom footer branding to open the same modal.  
**Active Benchmark Release (`v3.7.2c`):** UI/A11y Polish, Security Hygiene & Ops Runbook (Bucket C, C-01–C-05) *(WCAG 2.1 AA contrast/focus/nav/modal fixes, client booking form & calendar state guards, Admin-only maintenance & reset hygiene, Doc NamedRange/cache-epoch/digest/template-cap fixes, Owner Transfer & `@HEAD` trigger runbook)*

> **Strict Database Isolation:** Data operates exclusively between Workbook A (**Student View**) and Workbook B (**TALT Backend**). Never wire external/Nexus databases into Project 13.

---

## Quick Start & Verification Commands

```powershell
# Install dev dependencies (ESLint, Playwright, GAS types)
npm install

# Run complete offline QA unit & integration suite (24 suites + OAuth/manifest check)
npm test
# or: node tests/gas-unit.test.js

# Run ESLint across App_Script/*.js and tests/*.js
npm run lint

# Syntax check online Playwright E2E spec
node --check tests/e2e-ui.spec.js

# Push local App_Script/ changes to Google Apps Script @HEAD (/dev)
Set-Location App_Script; clasp push --force; Set-Location ..

# Run online Playwright smoke tests against /dev (after `npx playwright install chromium`)
$env:WEBAPP_DEV_URL="<DEV_URL>"; npx playwright test tests/e2e-ui.spec.js
```

---

## Workspace Map

- [docs/INDEX.md](docs/INDEX.md) — **AI-Agent Entry Point** (triage guide by task & file role).
- [App_Script/](App_Script/) — Google Apps Script `.js` services (`00`–`08`, `99`), HTML partials, modular `Script_*.html` controllers, and `appsscript.json`.
- [tests/](tests/) — Offline VM test suites (24 suites orchestrated by `gas-unit.test.js`, `helpers/gas-sandbox.js`), online Playwright E2E (`e2e-ui.spec.js`), manifest & reports.
- `Archive/v3.2.5/` — Static local rollback snapshot outside `App_Script/` (gitignored).
- **Security Rule:** `App_Script/.clasp.json`, `.clasprc.json`, `.env`, `.env.*`, and `Input/` are gitignored; resource IDs, operational URLs, webhook URLs, and Stealth PIN live only in Apps Script `ScriptProperties` / `Backend!Config`.
