# Science Fair Lab Booking & Document Automation System

**Ecosystem:** Lab Oops OS (Project 13) — MUIDS Science Department  
**GitHub Repository:** `https://github.com/mekntp/SciFair-LabBooking` *(Private)*  
**Live Stable Production (`/exec`, `@5`, `v3.2.5`):** `https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbzWaa1ez665BHL-stpSRCr1vyV3Sk2WqX9b69mrQaq136OCmsmT3nUd7t5irH9ZSsSyiQ/exec`  
**Active Development Branch (`feat/v3.3`):** `v3.3.0c` *(pushed to `@HEAD` `/dev`; awaiting UAT before merging to `main`)*

> **Strict Database Isolation:** Data operates exclusively between Workbook A (**Student View**) and Workbook B (**TALT Backend**). Never wire external/Nexus databases into Project 13.

---

## Quick Start & Verification Commands

```powershell
# Run complete offline QA unit & integration suite (59 assertions + OAuth scope check)
node tests/gas-unit.test.js

# Syntax check online Playwright E2E spec
node -c tests/e2e-ui.spec.js

# Push local App_Script/ changes to Google Apps Script @HEAD (/dev)
cd App_Script && clasp push --force

# Run online Playwright smoke tests against /dev
$env:WEBAPP_DEV_URL="<DEV_URL>"; npx playwright test tests/e2e-ui.spec.js
```

---

## Workspace Map

- [docs/INDEX.md](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/docs/INDEX.md) — **AI-Agent Entry Point** (triage guide by task & file role).
- [App_Script/](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/) — Google Apps Script `.js` services (`00`–`07`, `99`), HTML partials, modular `Script_*.html` controllers, and `appsscript.json`.
- [tests/](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/) — Offline VM test suites (`gas-unit.test.js`, `helpers/gas-sandbox.js`), online Playwright E2E (`e2e-ui.spec.js`), manifest & reports.
- `Archive/v3.2.5/` — Static local rollback snapshot outside `App_Script/` (gitignored).
- **Security Rule:** `App_Script/.clasp.json` and `Input/` are gitignored; resource IDs and Stealth PIN live only in Apps Script `ScriptProperties`.
