> **HISTORICAL REPORT (`v3.3.6d`):** The metrics table below is an archived `v3.3.6d` snapshot kept for historical reference. For current **`v3.7.1`** verification across all **24 offline suites** (23 unit/integration suites + `TC-OAUTH-009` manifest check), run `node tests/gas-unit.test.js` (or `npm test`) and `npm run lint`.

# QA Report — Science Fair Lab Booking Portal (`v3.3.6d`, Half-Online QA + Audit Mode A) — 2026-12-15

**Mode:** Half-Online QA (Offline + Live `/dev` Read-Only Browser Inspection) + Audit Mode A (`v3.3.6d`) · **Target:** Branch `chore/v3.3.5-optimize`  
**Verdict (one line):** App Code & Live `/dev` Passed (`79/79` offline assertions across all 11 suites + `TC-OAUTH-009`, `6/6` live `/dev` read-only browser QA checks with `0` uncaught console errors, Audit Mode A `0` blocking findings, `0` dead functions, `0` stale `@exports`); destructive live `e2e-ui` write tests deferred; production `/exec` (`@5`) untouched. *(plain-language summary is in Section 6)*

> **Report order (fixed):** technical evidence first (Sections 1–5), then **Section 6 — Executive summary for the Owner** (second-to-last), then **Section 7 — Instructions for the programming agent** (very last). In chat, print Sections 6 and 7 **last, in that order**, after one line saying where `tests/test-report.md` is saved.

---

## 1. Snapshot & Scope

| Item | Value |
|---|---|
| Manifest tested | `tests/test-manifest.json` (`81` unique cases: `53` `unit-gas`, `13` `integration-ui`, `1` `integration-api`, `14` `e2e-ui`) |
| Test harnesses | `tests/gas-unit.test.js` (11 suites + `TC-OAUTH-009`), `tests/e2e-ui.spec.js` (syntax check), Headless Google Chrome `iframe.contentDocument.write()` simulation, Audit Mode A static & `@exports`/dead-code checks |
| Runners detected | Node.js `v24.18.0` offline VM + DOM harness + local Google Chrome `--headless=new` |
| Live browser E2E (`e2e-ui`) | **Half-Online Read-Only QA Executed on `/dev` (`v3.3.6d`):** `6/6` live read-only UI/console checks passed (`0` console errors); destructive write `e2e-ui` cases deferred; production `/exec` (`@5`) untouched |

## 2. Summary Metrics

| Total (Manifest) | Offline Assertions Passed | Live Browser E2E (`e2e-ui`, Deferred) | Audit Mode A Findings | Dead Functions / Stale `@exports` | Runtime Code Errors |
|---:|---:|---:|---:|---:|---:|
| `81` | `79/79` (`67` offline cases) | `14` (`NOT_EXECUTED_OFFLINE`) | `0` blocking (`backticks=0`, `rawRcdata=0`, `nativeDlg=0`) | `0` / `0` | `0` |

## 3. OAuth Scope & Environment Validation (`TC-OAUTH-009`)

| Workspace Service Detected | Required OAuth Scope | Declared in `appsscript.json`? | Status |
|---|---|---|---|
| `SpreadsheetApp` | `https://www.googleapis.com/auth/spreadsheets` | Yes | `OK` |
| `DocumentApp` | `https://www.googleapis.com/auth/documents` | Yes | `OK` |
| `DriveApp` | `https://www.googleapis.com/auth/drive` | Yes | `OK` |
| `GmailApp` | `https://mail.google.com/` + `https://www.googleapis.com/auth/gmail.send` | Yes | `OK` |
| `MailApp` | `https://www.googleapis.com/auth/script.send_mail` | Yes | `OK` |
| `Session` | `https://www.googleapis.com/auth/userinfo.email` | Yes | `OK` |
| `ScriptApp` | `https://www.googleapis.com/auth/script.scriptapp` | Yes | `OK` |
| `UrlFetchApp` | `https://www.googleapis.com/auth/script.external_request` | Yes | `OK` |

## 4. `v3.3.6d` Root-Cause Fix & Audit Mode A Results

- **`/dev` `HtmlService` `document.write()` Loading Fix (`TC-V336D-01`):**
  1. **Direct Static Partial Serving (`06_Router.js`):** Updated `include(filename)` so non-scriptlet partials (including all 5 `Script_*.html` files) load directly via `HtmlService.createHtmlOutputFromFile(name).getContent()`, keeping `HtmlService.createTemplateFromFile()` exclusively for `Header` and `Footer`.
  2. **Pure Single-Line ES5 String Hardening (`Footer.html` + 5 `Script_*.html`):** Transpiled all 6 `<script>` blocks so `0` backtick template literals (`...`), `0` raw multi-line strings, `0` unescaped `</tag>` sequences (`<\/`), `0` unescaped structural/RCDATA opening tags (`\x3c`), and `0` raw non-ASCII literals (`\uXXXX`) remain inside `<script>` blocks.
  3. **Headless Chrome `mae_html_user.js` Stream Simulation:** Verified `a.document.write('<!doctype html><script>...\x3c/script>' + uh)` executes in headless Google Chrome with `errs: []` and exposes `loadInitialData`, `openPrintHtmlWindow`, `renderApprovalQueue`, and `startGuidedTutorial`.
- **Audit Mode A Fixes Applied:**
  - Synced `@exports` JSDoc headers across `03_InventoryService.js` (`isAutoclaveItem_`), `06_Router.js`, `07_BookingMutations.js`, `Script_State.html`, `Script_CalendarViews.html`, `Script_BookingForm.html`, and `Script_StaffWorkflows.html` (`unusedCount=0`, `staleCount=0`).
  - Synced all documentation and test manifests to `v3.3.6d`.

## 5. Execution Log

| # | Command / Check | Exit / Result | Key Output |
|---|---|---|---|
| 1 | `node tests/gas-unit.test.js` (`v3.3.6d`) | `0` (`79/79`) | All 11 offline suites (`14+5+4+5+6+10+6+8+11+9`) + `TC-OAUTH-009` (`1/1`) passed |
| 2 | `node -c tests/e2e-ui.spec.js` | `0` | `E2E_SYNTAX_OK` |
| 3 | Headless Chrome `document.write()` check | `0` | `{"errs":[],"hasLoadInitialData":"function","hasOpenPrint":"function","hasRenderApproval":"function","hasStartTutorial":"function"}` |
| 4 | Audit Mode A (`unusedCount` + `staleCount`) | `0` | `{"unusedCount":0,"staleCount":0}` |
| 5 | Live `/dev` Read-Only Browser QA (`v3.3.6d`) | `PASS` (`6/6`) | `0` console errors; Header/Footer `v3.3.6d`; green `This Week`/`Today` pills + Daily Print bar; Waste table + samples + 6 Hazards rows; Approval Queue (`2`) + Review modal highlighting/unlisted amber badge; Booking Logs (`40` rows) bulk toolbar (no Bulk Approve) + `Details` modal; Block Lab Class (no default room, `17` subjects); Stealth PIN gate verified |

---

## 6. Executive summary for the Owner (plain language — read this before using Section 7)

**What was fixed & tested:** Fixed the `/dev` `document.write` loading hang (`VM103:422:39`) in **`v3.3.6d`** by hardening all 6 client `<script>` blocks into pure single-line ES5 strings and serving static/script HTML partials directly via `HtmlService.createHtmlOutputFromFile()`. Completed **Half-Online QA** (`79/79` offline assertions + **`6/6` live `/dev` read-only browser checks with `0` console errors**) and **Audit Mode A** (`0` unused functions, `0` stale exports). Production `/exec` (`v3.2.5`) remains untouched.

---

## 7. Instructions for the programming agent (Next Staging / Promotion Steps Only)

No code fixes remain (`79/79` offline assertions, headless Chrome `document.write()` check, and Audit Mode A passed cleanly).
1. Reload `/dev` (`Ctrl + F5`) to confirm the Schedule Matrix loads with `v3.3.6d` in the header/footer pills and `0` console errors.
2. Run **⚙️ Lab Oops OS → Initialize / Refresh Config & Stats Sheets** (or `menuInitializeConfigSheet` in **`00_Config.gs`**) when convenient so `Backend!Config` reflects `v3.3.6d`.
