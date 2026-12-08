# QA Report — Science Fair Lab Booking Portal (`v3.3.5c`, Pre-Release Audit Mode A + Half-Offline QA) — 2026-12-08

**Mode:** Pre-Release Audit Mode A + Half-Offline QA (`v3.3.5c`) · **Target:** Branch `chore/v3.3.5-optimize` (branched from `feat/v3.3` at `v3.3.5b`)  
**Verdict (one line):** App Code Passed (`76/76` offline assertions across all 11 suites + `TC-OAUTH-009`, Audit Mode A `0` blocking findings, `0` unused functions); live browser E2E (`14` `e2e-ui` cases) deferred in Half-Offline mode (previous `v3.3.5b` `/dev` read-only pass had `0` JS errors across Steps 1–5). *(plain-language summary is in Section 6)*

> **Report order (fixed):** technical evidence first (Sections 1–5), then **Section 6 — Executive summary for the Owner** (second-to-last), then **Section 7 — Instructions for the programming agent** (very last). In chat, print Sections 6 and 7 **last, in that order**, after one line saying where `tests/test-report.md` is saved.

---

## 1. Snapshot & Scope

| Item | Value |
|---|---|
| Manifest tested | `tests/test-manifest.json` (`78` unique cases: `53` `unit-gas`, `10` `integration-ui`, `1` `integration-api`, `14` `e2e-ui`) |
| Test harnesses | `tests/gas-unit.test.js` (11 suites + `TC-OAUTH-009`), `tests/e2e-ui.spec.js` (syntax check), static Audit Mode A + dead-code scanner |
| Runners detected | Node.js `v24.18.0` offline VM + DOM harness |
| Live browser E2E (`e2e-ui`) | **Not Executed on `v3.3.5c` (Half-Offline Mode):** `14` `e2e-ui` cases deferred; production `/exec` (`@5`) untouched |

## 2. Summary Metrics

| Total (Manifest) | Offline Assertions Passed | Live Browser E2E (`e2e-ui`, Deferred) | Audit Mode A Findings | Dead Functions Remaining | Duration (`gas-unit.test.js`) |
|---:|---:|---:|---:|---:|---:|
| `78` | `76/76` (`64` offline cases) | `14` (`NOT_EXECUTED_OFFLINE`) | `0` blocking (`JSDOC_HTML_CLEAN=true`, `nativeDlg=0`, `staleV=0`) | `0` | `2487 ms` |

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

## 4. Optimization, Cleanup & Audit Mode A Observations (`v3.3.5c`)

- **Dead Code Removed (`4` functions):** Removed `isInventoryListedItem_` (`03_InventoryService.js`), `updateBookingTabItems_` (`04_DocService.js`), `buildBookingChatActionButtons_` (`05_NotificationService.js`), and unreachable `addBlockSlot` (`Script_StaffWorkflows.html`), syncing `@exports` and `docs/CODEBASE_MAP.md`.
- **Single-Source Deduplication:** Extracted `getRiskTopics_()` in `00_Config.js` and replaced duplicated 6-item `RISK_TOPICS` fallback arrays in `04_DocService.js` and `07_BookingMutations.js`.
- **Documentation & Version Sync (`v3.3.5c`):** Synchronized `README.md`, `docs/INDEX.md` (`24-col Queue A–X`, `UAT-01..UAT-60`), `docs/RUNBOOK.md`, `docs/DevLog.md`, `docs/CHANGELOG.md`, `docs/CODEBASE_MAP.md`, `docs/Project_Profile.md`, `docs/SCHEMA_CONTRACT.md`, `docs/ERROR_CODES.md`, `docs/Planning.md`, and HTML file headers (`ChemicalPrep.html`, `MyBookings.html`, `StatsAndLogs.html`, `Header.html`, `Footer.html`, `Script_*.html`).

## 5. Execution Log

| # | Command / Check | Exit / Result | Key Output |
|---|---|---|---|
| 1 | `node tests/gas-unit.test.js` (`v3.3.5c`) | `0` (`76/76`) | All 11 offline suites (`14+5+4+5+6+10+6+8+8+9`) + `TC-OAUTH-009` (`1/1`) passed (`2487 ms`) |
| 2 | `node -c tests/e2e-ui.spec.js` | `0` | Syntax check clean |
| 3 | Dead-Code Scan + Audit Mode A | `0` | `0` dead functions, `0` duplicate functions, `staleV=0`, `nativeDlg=0`, `missingHdr=0`, `78/78` unique manifest IDs |

---

## 6. Executive summary for the Owner (plain language — read this before using Section 7)

**What was tested:** Branched `v3.3.5b` onto **`chore/v3.3.5-optimize`**, optimized and cleaned up the codebase and all documentation, ran **Half-Offline QA** (`76/76` tests) + **Audit Mode A**, and rolled the pre-release version to **`v3.3.5c`**.
**Verdict:** **All `76/76` automated checks and Audit Mode A passed with `0` code errors and `0` unused functions remaining. Production `/exec` (`v3.2.5`) stays completely untouched.**

**Key improvements in `v3.3.5c`:**
1. **Cleaner, leaner code:** Removed 4 unused helper functions across the server and UI scripts and centralized the 6 `"Hazards"` Risk Topic list into a single shared helper (`getRiskTopics_()`).
2. **All documentation synchronized:** Updated `README.md`, `INDEX.md`, `RUNBOOK.md`, `DevLog.md`, `CHANGELOG.md`, `CODEBASE_MAP.md`, `Project_Profile.md`, `SCHEMA_CONTRACT.md`, `Planning.md`, and HTML headers to match the 24-column `Queue`, `UAT-01..UAT-60`, and `v3.3.5c`.

---

## 7. Instructions for the programming agent (Next Staging / Promotion Steps Only)

No code fixes are required (`76/76` offline assertions and Audit Mode A passed cleanly). Before promoting to `main` / `/exec`:
1. Confirm `/dev` staging (`clasp push -f`) matches `v3.3.5c`.
2. Ensure Workbook B (`Backend`) has run **Re-Apply Data Validations** (`EXPIRED`) and `TEMPLATE_DOC_ID` Risk table Column 1 labels are updated (`Chemical Hazards`..`Mechanical & Physical Hazards`).
