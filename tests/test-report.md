# QA Report — Science Fair Lab Booking Portal (`v3.3.4a`, Half Offline-QA) — 2026-11-28

**Mode:** Half QA Cycle (Offline Suite + OAuth Parity + Manifest Validation — Live `/dev` E2E Skipped Pending Push) · **Target:** Branch `feat/v3.3` (`v3.3.4a`)
**Verdict (one line):** Pass (Offline Only — E2E Skipped) — manifest cases executed offline: `56` (`68/68` runtime assertions passed, `1414 ms`), failed: `0`, blocked: `0`, skipped (`SKIPPED_OFFLINE`): `14` (`TC-ONLINE-01..11`, `TC-BOOK-E2E-01..03`) *(plain-language summary is in Section 6)*

> **Report order (fixed):** technical evidence first (Sections 1–5), then **Section 6 — Executive summary for the Owner** (second-to-last), then **Section 7 — Instructions for the programming agent** (very last). In chat, print Sections 6 and 7 **last, in that order**, after one line saying where `tests/test-report.md` is saved.

---

## 1. Snapshot & Scope

| Item | Value |
|---|---|
| Manifest tested | `tests/test-manifest.json` (`70` unique cases: `47` `unit-gas`, `8` `integration-ui`, `1` `integration-api`, `14` `e2e-ui`) |
| Test harnesses | `tests/gas-unit.test.js`, `tests/e2e-ui.spec.js` (syntax check only in offline mode) |
| Runners detected | Node.js `v24.18.0` offline VM + DOM harness |
| Live browser E2E (`e2e-ui`) | **`SKIPPED_OFFLINE`** (`14` cases: `TC-ONLINE-01..11`, `TC-BOOK-E2E-01..03`; syntax verified via `node -c tests/e2e-ui.spec.js`) |
| `v3.3.3a`–`v3.3.4a` Additions Verified | Per-execution SS caching (`openSpreadsheetCached_`, `getStudentSS_`, `getBackendSS_`), unified `mapHeaderColumns_`, single-pass `syncBookingDocTab_`, batched Queue writes (`TC-V333A-01`), plus Booked Lab Class Slot manager (`apiManageLabClassBlock`, `#bookedLabClassesSection`, `#labClassManageModal`, Daily View/Logs `BLK-` actions — `TC-V334A-01`) |

## 2. Summary Metrics

| Total (Manifest) | Passed Offline (`unit-gas` + `integration-*`) | Failed | Skipped (`SKIPPED_OFFLINE` `e2e-ui`) | Runtime Assertions | Duration |
|---:|---:|---:|---:|---:|---:|
| `70` | `56` | `0` | `14` | `68/68` passed | `1414 ms` |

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

## 4. Suite Breakdown & Skipped Cases

| Suite / Module | Assertions Passed | Key Coverage Verified |
|---|---:|---|
| `core-security.test.js` | `14/14` | Fail-closed auth, domain check, Observer/Student RBAC, `ScriptLock`, formula guard, XSS escape, public allowlist (incl. `menuConvertCleapssYearToMinGrade`, `apiManageLabClassBlock`) |
| `booking-workflow.test.js` | `5/5` | `Dummy Test` end-to-end mock payloads, per-slot stock deduction, lead lock, Student Simulator |
| `v310-features.test.js` | `4/4` | HoD Observer RBAC, Wed `P8 (30min)` Docs, two-way sync, `resetProductionDatabase()` |
| `v311-features.test.js` | `5/5` | Titled supervisors, canonical `tabId`, Gmail alias, Dummy cleanup |
| `v312-features.test.js` | `6/6` | Plain-text sorted Doc tables, Approval Queue exclusions, diff-only Log edits, clarification loop |
| `v320-features.test.js` | `10/10` | `mail.google.com` OAuth, NamedRange sync, P8 Autoclave block, Unlimited stock, `TutorialStatus` |
| `v330-features.test.js` | `6/6` | Observer UI isolation, Project Pill switcher, `0` native dialogs, long-dwell toasts, Draft/Book Again, Internal Sheet Audit |
| `workflows-e2e.test.js` | `8/8` | Full WF-01..WF-08 multi-role booking, clarify, reject, edit, block, Stealth PIN flows |
| `TC-OAUTH-009` (`gas-unit.test.js`) | `1/1` | All GAS services have matching scopes in `appsscript.json` |
| `v331-features.test.js` | `9/9` | `TC-V331A-01..06` CLEAPSS limits & Chem Prep, `TC-V332A-01` CLEAPSS Year converter & Hazcards, `TC-V333A-01` SS cache/single-pass Doc sync, `TC-V334A-01` Booked Lab Class Manager |

### Skipped (`14` Live Browser E2E Cases — `SKIPPED_OFFLINE`)
- `TC-ONLINE-01..11` (live portal render, Simulator toggle, Admin tabs, `#navChemPrepBtn`, Stealth Health Audit)
- `TC-BOOK-E2E-01..03` (opt-in `Dummy: Test` Doc creation & live email/GChat flow)

## 5. Execution Log

| # | Command / Check | Exit | Result |
|---|---|---:|---|
| 1 | `node tests/gas-unit.test.js` | `0` | `68/68` assertions passed (`1414 ms`) |
| 2 | `node -c tests/e2e-ui.spec.js` | `0` | Valid Playwright E2E spec syntax |
| 3 | `node -e "JSON.parse(require('fs').readFileSync('tests/test-manifest.json','utf8'))"` | `0` | `70` total / `70` unique IDs (`unit-gas:47`, `integration-ui:8`, `integration-api:1`, `e2e-ui:14`) |

---

## 6. Executive summary for the Owner (plain language — read this before using Section 7)

**What was tested:** Ran the complete **Half Offline-QA** suite on **`v3.3.4a`** across all server logic, security rules, chemistry/CLEAPSS calculations, per-execution caching, single-pass Google Doc syncing, Booked Lab Class Slot management (`BLK-*`), OAuth scopes, and client UI DOM bindings (`node tests/gas-unit.test.js`), plus Playwright script syntax validation. Live browser clicks against `/dev` were skipped during this offline pass (`14` `e2e-ui` cases marked `SKIPPED_OFFLINE`).
**Verdict:** **All `56` offline manifest cases (`68/68` assertions) passed in `1.4s` with `0` failures and `0` blocking issues.**

**What is verified in `v3.3.4a`:**
- **Booked Lab Class Slot Manager:** Staff can inspect, filter, search, reschedule (automatically handling Wed `P8 (30min)` and rebuilding both old/new Schedule slots), edit occupied equipment/title/room/supervisor/remark, or release `BLK-*` slots back to `OPEN` from **Block Out Lab Class**, **Daily Room View**, and **Booking Logs**. Students and unauthorized accounts fail closed (`AUTH_DENIED`), and student bookings cannot be targeted (`BLK-` guard).
- **Codebase Optimizations (`v3.3.3a` carried cleanly into `v3.3.4a`):** Per-execution workbook handle caching (`openSpreadsheetCached_`), single-pass Google Doc updates (`syncBookingDocTab_`), batched Queue row updates, unified header mapping, and unified equipment/chemical slot stock loops all pass offline checks.

---

## 7. Instructions for the programming agent (No blocking fixes required)

Proceed to **Audit Mode A** (`v3.3.4a` read-only doc/code/traceability/hygiene audit) and then **pre-release** checks & staging push (`clasp push --force` to `/dev`) when ready.
