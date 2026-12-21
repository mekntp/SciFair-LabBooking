# Science Fair Lab Booking & Document Automation System

**Ecosystem:** Lab Oops OS (Project 13) — MUIDS Science Department  
**GitHub Repository:** `https://github.com/mekntp/SciFair-LabBooking` *(Private)*  
**Live Stable Production (`/exec`, `@5`, `v3.2.5`):** `https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbzWaa1ez665BHL-stpSRCr1vyV3Sk2WqX9b69mrQaq136OCmsmT3nUd7t5irH9ZSsSyiQ/exec`  
**Development Web App (`/dev`, `@HEAD`):** `https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbwLGwx5YGuQkNmuVhMPaLkhy-aA4RPgvd2tQpcWo47F/dev`  
**TALT Google Chat Space:** `https://mail.google.com/mail/u/0/#chat/space/AAQAE4AUCYk`  
**Tester Protocol Note (Stealth Admin):** `Ctrl + Shift + Q` opens Stealth Admin Mode; in automated/browser tests inside the nested Apps Script iframe where key shortcuts may not dispatch, click **`Nattapat Poolyam`** in the bottom footer branding (`Vibe Coded by Nattapat Poolyam, 2026`) to open the same modal.  
**Active Development Branch (`chore/v3.3.5-optimize` / `feat/v3.3`):** `v3.3.7a` *(Pre-release: `HtmlService` `document.write` Hardening, 6:45 AM Digest Filter, `#Row.Col` Doc Placeholders, Prep Print Sheets, Ask-Lab-First + Unlisted Cue, Multiline Clarify, Waste Table, Space `cardsV2`, Native Stealth UI; offline QA passing)*

> **Strict Database Isolation:** Data operates exclusively between Workbook A (**Student View**) and Workbook B (**TALT Backend**). Never wire external/Nexus databases into Project 13.

---

## Quick Start & Verification Commands

```powershell
# Run complete offline QA unit & integration suite (79 assertions + OAuth scope check)
node tests/gas-unit.test.js

# Syntax check online Playwright E2E spec
node -c tests/e2e-ui.spec.js

# Push local App_Script/ changes to Google Apps Script @HEAD (/dev)
Set-Location App_Script; clasp push --force; Set-Location ..

# Run online Playwright smoke tests against /dev (requires external @playwright/test install; not bundled in repo)
$env:WEBAPP_DEV_URL="<DEV_URL>"; npx playwright test tests/e2e-ui.spec.js
```

---

## Workspace Map

- [docs/INDEX.md](docs/INDEX.md) — **AI-Agent Entry Point** (triage guide by task & file role).
- [App_Script/](App_Script/) — Google Apps Script `.js` services (`00`–`07`, `99`), HTML partials, modular `Script_*.html` controllers, and `appsscript.json`.
- [tests/](tests/) — Offline VM test suites (`gas-unit.test.js`, `helpers/gas-sandbox.js`), online Playwright E2E (`e2e-ui.spec.js`), manifest & reports.
- `Archive/v3.2.5/` — Static local rollback snapshot outside `App_Script/` (gitignored).
- **Security Rule:** `App_Script/.clasp.json` and `Input/` are gitignored; resource IDs and Stealth PIN live only in Apps Script `ScriptProperties`.
