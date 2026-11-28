# QA Report — Science Fair Lab Booking Portal (`v3.3.1a`, Online Read-Only `/dev` + Offline Suite) — 2026-11-28

**Mode:** Full QA Cycle (Offline Suite + Read-Only Live `/dev` Browser Smoke & Live Sheet Column Inspection) · **Target:** Branch `feat/v3.3` (`<WEBAPP_DEV_URL>` `@HEAD`)
**Verdict (one line):** Pass with post-QA migration fix (`setupLabInventoryColumns_()`) — offline passed: `53` manifest cases (`65/65` runtime assertions), live read-only `/dev` smoke passed: `11/11` (`TC-ONLINE-01..11`), opt-in booking writes skipped (`TC-BOOK-E2E-01..03`: `3` `NOT_EXECUTED_READONLY`), failed: `0` *(plain-language summary is in Section 6)*

> **Report order (fixed):** technical evidence first (Sections 1–5), then **Section 6 — Executive summary for the Owner** (second-to-last), then **Section 7 — Instructions for the programming agent** (very last). In chat, print Sections 6 and 7 **last, in that order**, after one line saying where `tests/test-report.md` is saved.

---

## 1. Snapshot & Scope

| Item | Value |
|---|---|
| Manifest tested | `tests/test-manifest.json` (`67` total cases: `44` `unit-gas`, `8` `integration-ui`, `1` `integration-api`, `14` `e2e-ui`) |
| Test harnesses | `tests/gas-unit.test.js`, `tests/e2e-ui.spec.js` (syntax check), Antigravity `browser` subagent live `/dev` session |
| Runners detected | Node.js `v24.18.0` offline VM + DOM harness; live Chromium browser session via `browser` subagent (read-only) |
| Live browser E2E (`/browser`) | **Executed (Read-Only):** `TC-ONLINE-01..11` verified on `@HEAD` `/dev` (`v3.3.1a`) + live `Student!Lab Inventory` column inspection; opt-in mutating `TC-BOOK-E2E-01..03` skipped |
| Post-QA code fix applied & re-tested | Fixed `setupLabInventoryColumns_()` (`App_Script/02_DatabaseService.js`), `menuSetupLabInventoryColumns()` (`00_Config.js`), and `'stock concentration'` alias (`03_InventoryService.js`, `06_Router.js`) after inspecting live 14-col `Student!Lab Inventory`, plus expanded `TC-V331A-01` (`65/65` offline tests re-verified) |

## 2. Summary Metrics

| Total (Manifest) | Passed (`unit-gas` + `integration-*` / Online `TC-ONLINE`) | Failed | Skipped (Read-Only Opt-In `TC-BOOK-E2E`) | Duration (Offline) |
|---:|---:|---:|---:|---:|
| `67` | `64` (`53` offline cases = `65/65` assertions + `11` live `TC-ONLINE-01..11`) | `0` | `3` (`TC-BOOK-E2E-01..03`) | `~1.9s` |

## 3. OAuth Scope & Environment Validation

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

## 4. Findings, Live Sheet Audit & Non-Executed Cases

### Finding 1 (Fixed Post-Inspection): Live `Student!Lab Inventory` Duplicate & Out-of-Order CLEAPSS Columns
- **Layer:** `integration-api` / Live Google Sheet Schema (`Student!Lab Inventory`)
- **Category:** `DATA_VALIDATION`
- **Severity:** P1 High *(resolved in `App_Script/02_DatabaseService.js`)*
- **Location:** `Student!Lab Inventory` Row 1 (`A1..N1`) & `App_Script/02_DatabaseService.js:753` (`setupLabInventoryColumns_()`)
- **Observed Live Headers Before Fix:** `A: Category`, `B: Item / Chemical Name`, `C: Type (Solid/Liquid)`, `D: Total Stock`, `E: Unit`, `F: Notes`, `G: Limited Concentration`, `H: Stock Concentration`, `I: Formula`, `J: Molar Mass`, `K: Max Conc. Unit`, `L: Stock Conc. Value`, `M: Stock Conc. Unit`, `N: Min Grade`.
- **Root-Cause Diagnosis:** Pre-existing `G1: Limited Concentration` matched an alias while `H1: Stock Concentration` did not, causing `setupLabInventoryColumns_()` to append a duplicate `Stock Conc. Value` column at `L1` and scatter `Formula`/`Molar Mass` at `I–J` with `H` left blank on row 211.
- **Resolution & Re-Test:** Updated `setupLabInventoryColumns_()` to consolidate duplicate/aliased columns without losing values, reorder columns `G–M` into canonical adjacent layout (`Formula | Molar Mass | Max Conc. Value | Max Conc. Unit | Stock Conc. Value | Stock Conc. Unit | Min Grade`), delete excess duplicate columns (`N -> empty`), clear stale validations across old positions before re-applying clean unit (`J`, `L`) and grade (`M`) dropdowns, and added `'stock concentration'` alias fallback in `03_InventoryService.js` & `06_Router.js`. Verified with expanded regression assertion in `TC-V331A-01` (`65/65` passing).

### Live Environment Observations (`Read-Only`)
- **Empty Chemical Rows in `Student!Lab Inventory`:** Rows `2–210` (`209` items) are `Equipment`; row `211` is 1 blank `Chemical` placeholder row (`#chemDatalist` has `0` options until Staff populates real chemicals). As a result, live `.ch-conc-num` reactivity and active `Chemical Prep` batch cards await chemical row population and opt-in E2E (`TC-BOOK-E2E-01..03`).
- **`Backend!Config!APP_VERSION`:** Reads `v3.3.0c` in the sheet cell while `@HEAD` `/dev` serves `v3.3.1a` (synced once Owner runs `Initialize / Refresh Config & Stats Sheets` from the Sheets menu).

### Non-Executed Mutating Cases (`3` Opt-In Read-Write Browser Cases)
- `TC-BOOK-E2E-01..03` (`Dummy: Test` booking submissions via live browser) — intentionally skipped during read-only `/dev` verification.

## 5. Execution Log & Browser Console Details

| # | Command / Check | Exit / Result | Key Output |
|---|---|---|---|
| 1 | `node tests/gas-unit.test.js` (post `setupLabInventoryColumns_()` fix) | `0` | `14/14` core-security, `5/5` booking-workflow, `4/4` v310, `5/5` v311, `6/6` v312, `10/10` v320, `6/6` v330b, `8/8` E2E sim, `1/1` OAuth parity, `6/6` `v331a` (incl. 14-col malformed sheet consolidation test) (`65/65` passed) |
| 2 | `node -c tests/e2e-ui.spec.js` | `0` | Valid JavaScript syntax |
| 3 | Live `/dev` Browser QA (`browser` subagent `TC-ONLINE-01..11` read-only) | Pass | `#appVersionBadge` / `#footerVersionBadge` = `v3.3.1a`; 5-day Weekly view; Daily `<`/`Today`/`>` navigators; Booking Form `"No, Bring your own"` / `"Ask the lab"` & `?` help; Approval Queue (`Dummy: Test` row -> `#reviewBookingModal` `"Does the lab have?"` `Yes`/`No` pills & `State / Conc (TALT Check)`); `#chemPrepTab`; Logs pills; Stats KPIs & `#chemPrepStatsBox`; Simulator toggle hiding `#navChemPrepBtn` & opening `#activeProjectDropdown`; Staff `?` 7-step tour; live `Student!Lab Inventory` `A1..N1` & `Backend!ChemicalPrepLog` inspected |

### Browser Console & Network Highlights (`/dev`)
```text
HUD ConsoleErrors: 0
HTTP 4xx/5xx RPC Errors on /dev: 0 (25 requests captured; 200 OK across GET document/panel, wardeninit, and POST RPC calls)
Note: Initial tiny 649x562 viewport showed dark host backdrop before resizing to 1400x1000; full app rendered cleanly at desktop width.
```

---

## 6. Executive summary for the Owner (plain language — read this before using Section 7)

**What was tested:** Ran live read-only online QA on the `/dev` staging web app (`TC-ONLINE-01..11`), inspected your actual `Student!Lab Inventory` Google Sheet columns in the browser, fixed the `Setup Lab Inventory Columns (CLEAPSS)` function after discovering mismatched/duplicate live columns, and re-ran all `65` offline automated checks.
**Verdict:** **Online `/dev` smoke checks (`11/11`) and offline tests (`65/65`) passed — one live sheet re-run needed (`Setup Lab Inventory Columns (CLEAPSS)`).** Your live `Student!Lab Inventory` sheet previously had draft headers `Limited Concentration` (`G`) and `Stock Concentration` (`H`), so running the earlier setup script left `H: Stock Concentration` duplicated beside `L: Stock Conc. Value` and split the chemical columns across `G–N`; that migration function is now fixed and tested offline so re-running it will cleanly merge and organize columns `G–M` without losing any entries.

**The things that matter most:**
1. **Live `Student!Lab Inventory` columns (`A–N` -> clean `A–M`) — Fix ready to re-run from Sheets menu:** Re-run **⚙️ Lab Oops OS -> Setup Lab Inventory Columns (CLEAPSS)** after pushing the update. It will automatically rename `Limited Concentration` to `Max Conc. Value`, merge & remove duplicate `Stock Concentration` into `Stock Conc. Value`, reorder columns `G–M` into `Formula`, `Molar Mass`, `Max Conc. Value`, `Max Conc. Unit`, `Stock Conc. Value`, `Stock Conc. Unit`, `Min Grade`, and re-apply dropdown validations.
2. **Chemicals not populated yet (`209` equipment rows, `1` blank chemical placeholder):** Live `#chemDatalist` is currently empty, so interactive `.ch-conc-num` inputs and `Chemical Prep` batch cards could not be exercised with real chemicals yet during the read-only pass.
3. **`Backend!Config!APP_VERSION` cell update:** Still shows `v3.3.0c` inside the sheet while `/dev` serves `v3.3.1a`; running **Initialize / Refresh Config & Stats Sheets** updates it cleanly.

**What works well / passed:**
- Live `/dev` rendered `v3.3.1a` cleanly with `0` console or HTTP RPC errors: all 9 tabs, `#chemPrepTab`, `"Ask the lab"` / `"No, Bring your own"` options, `?` section help, `#reviewBookingModal` `"Does the lab have?"` pills, Student Simulator toggle, Booking Logs pills, and Stats dashboards operated smoothly.
- `Backend!ChemicalPrepLog` is present in the Backend workbook, and all `65/65` offline tests + `8/8` Google OAuth scope declarations passed.

**Decisions needed from you:** None — `setupLabInventoryColumns_()` fix is already applied and ready to run in Google Sheets after `clasp push`.

**Recommended order of actions:**
1. Open the Backend Google Sheet -> **⚙️ Lab Oops OS -> Setup Lab Inventory Columns (CLEAPSS)** (normalizes `Student!Lab Inventory` to clean 13 columns `G–M`) and **Initialize / Refresh Config & Stats Sheets** (updates `Config!APP_VERSION` to `v3.3.1a`).
2. Add your chemicals (`NaOH`, `HCl`, `NaCl`, etc. with columns `G–M`), Digital Balance, and Volumetric Flasks (`10, 100, 250, 500, 1000 mL`) into `Student!Lab Inventory`.
3. Optionally submit a `Dummy: Test` chemical booking on `/dev` to verify `.ch-conc-num`, TALT dilution badge, and **Chemical Prep** batch locking end-to-end.

**How to use Section 7:** No code fixes remain (`0` failing tests). Proceed directly to running the Sheets menu setup and filling chemical rows.

---

## 7. Instructions for the programming agent (No fixes pending)

None (`0` failed tests after updating `setupLabInventoryColumns_()` in `App_Script/02_DatabaseService.js` and re-running `node tests/gas-unit.test.js` -> `65/65` passed). Proceed with git commit/push and `clasp push --force` to `/dev` when requested by the Owner.
