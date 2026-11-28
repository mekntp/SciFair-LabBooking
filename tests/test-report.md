# QA Report — Science Fair Lab Booking Portal (`v3.3.1a`, Post FIX-1 & FIX-2) — 2026-11-28

**Mode:** Half QA Cycle (Offline Only) · **Target:** Branch `feat/v3.3` (`3a9d91f354f4dfbe8c8ba871eea2032d327bfa3c` + `v3.3.1a` + `FIX-1` + `FIX-2`; no `/browser` URL opened)
**Verdict (one line):** Pass (Offline Only — E2E Skipped) — manifest cases executed offline: `53` (`65/65` runtime assertions passed), failed: `0`, blocked: `0`, skipped (`SKIPPED_OFFLINE`): `14` *(plain-language summary is in Section 6)*

> **Report order (fixed):** technical evidence first (Sections 1–5), then **Section 6 — Executive summary for the Owner** (second-to-last), then **Section 7 — Instructions for the programming agent** (very last). In chat, print Sections 6 and 7 **last, in that order**, after one line saying where `tests/test-report.md` is saved.

---

## 1. Snapshot & Scope

| Item | Value |
|---|---|
| Manifest tested | `tests/test-manifest.json` (`67` total cases: `44` `unit-gas`, `8` `integration-ui`, `1` `integration-api`, `14` `e2e-ui`) |
| Test harnesses | `tests/gas-unit.test.js` (`core-security`, `booking-workflow`, `v310`, `v311`, `v312`, `v320`, `v330`, `workflows-e2e`, `v331-features`, `TC-OAUTH-009`), `tests/e2e-ui.spec.js` (syntax check only after `FIX-2`) |
| Runners detected | Node.js `v24.18.0` offline VM + DOM harness (`tests/helpers/gas-sandbox.js`); Playwright CLI (`@playwright/test`) not bundled (`node -c` syntax check only) |
| Live browser E2E (`/browser`) | **Skipped (`SKIPPED_OFFLINE` — Half QA Cycle / offline-only mode)** |
| App source modified during QA | **None (strictly read-only)** |

## 2. Summary Metrics

| Total (Manifest) | Passed (Offline Manifest / Assertions) | Failed | Blocked / Auth | Skipped (`SKIPPED_OFFLINE`) | Duration |
|---:|---:|---:|---:|---:|---:|
| `67` | `53` manifest cases (`65 / 65` executable offline assertions) | `0` | `0` | `14` (`TC-ONLINE-01..11`, `TC-BOOK-E2E-01..03`) | `1886 ms` |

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

## 4. Failed & Blocked Test Cases

**Failed offline assertions:** `0` (`65 / 65` passed across `core-security`, `booking-workflow`, `v310`, `v311`, `v312`, `v320`, `v330`, `workflows-e2e`, `TC-OAUTH-009`, and `v331-features`). Prior static advisory (`tests/e2e-ui.spec.js` `.ch-conc-num` + `TC-ONLINE-11`) was resolved in `FIX-2`.

**Blocked / Auth (`ENV_AUTH_REQUIRED`):** `0`.

**Skipped Live Browser Cases (`SKIPPED_OFFLINE` — `14` manifest cases):**
- `TC-ONLINE-01..11` (`11` read-only staging smoke checks, including `#chemPrepTab` role gating) and `TC-BOOK-E2E-01..03` (`3` opt-in live `Dummy: Test` workflow cases) — **"Not executed — Half QA Cycle / offline-only mode"**.

## 5. Execution Log & Browser Console Details

| # | Command / Check | Exit Code | Key Output |
|---|---|---:|---|
| 1 | `node tests/gas-unit.test.js` | `0` | `14/14` core-security, `5/5` booking-workflow, `4/4` v310, `5/5` v311, `6/6` v312, `10/10` v320, `6/6` v330b, `8/8` E2E sim, `1/1` OAuth parity, `6/6` `v331a` (`65/65` total passed; `0` failed; `1886 ms`) |
| 2 | `node -c tests/e2e-ui.spec.js` | `0` | Valid JavaScript syntax (post-`FIX-2`) |
| 3 | OAuth Service-to-Scope Check (`App_Script/*.js` vs `appsscript.json`) | `0` | `8/8` Google Workspace services (`SpreadsheetApp`, `DocumentApp`, `DriveApp`, `GmailApp`, `MailApp`, `Session`, `ScriptApp`, `UrlFetchApp`) verified used and declared |

### Browser Console Highlights (`console.log` / `console.warn` / `console.error`)
```text
Skipped — Half QA Cycle (Offline Only)
```

---

## 6. Executive summary for the Owner (plain language — read this before using Section 7)

**What was tested:** Re-ran a **Half QA Cycle (Offline Only)** after **FIX-1** and **FIX-2**, verifying all `v3.3.1a` server logic, CLEAPSS concentration calculations, permissions, OAuth scopes (Google Sheet/Doc/Drive/Gmail access permissions in `appsscript.json`), and updated Playwright E2E test syntax while skipping live browser clicks (`e2e-ui`).
**Verdict:** **Offline checks passed (`65/65`, `0` defects), live screen clicks not tested yet** — all offline server/client tests, OAuth permission checks, and Playwright syntax checks passed cleanly after FIX-1 and FIX-2. Live browser clicks remain `SKIPPED_OFFLINE` until pushed to `/dev` and tested in the browser.

**The things that matter most:**
1. **No offline defects remain:** The previous E2E test selector gap (`tests/e2e-ui.spec.js` waiting on hidden `.ch-conc`) is resolved in FIX-2, and all `65` offline checks pass.
2. **Live `/dev` staging verification still pending (expected in Half QA Cycle):** `14` browser UI tests (`TC-ONLINE-01..11` and `TC-BOOK-E2E-01..03`) are marked `SKIPPED_OFFLINE` and still need live verification on `/dev` after `clasp push` and `Lab Inventory` setup.

**What works well / passed:**
- All `65` offline automated checks passed across security/RBAC, legacy workflows (`v3.1`–`v3.3.0b`), and `v3.3.1a` CLEAPSS limits, volumetric flask batching, `"Does the lab have?"` review pills, **Chemical Prep** batch locking, and apparatus warnings.
- `8/8` Google Workspace services in `App_Script/*.js` match declared scopes in `appsscript.json`.

**Blocked by login or environment setup:**
- None (`14` live browser tests are `SKIPPED_OFFLINE` due to offline mode).

**Decisions I need from you:**

| # | Question | Blocking? | Recommended default | Where it appears in Section 7 |
|---|---|---|---|---|
| 1 | None — all offline code, docs, and E2E scripts are ready for `/dev` staging push and UAT. | No | Proceed to `clasp push` & `/dev` UAT | Section 7 (no fix prompt needed) |

**Recommended order of actions:**
1. Commit branch `feat/v3.3` changes when ready.
2. Push `App_Script/` to `/dev` (`clasp push --force`), run **Setup Lab Inventory Columns (CLEAPSS)** from the Spreadsheet menu, fill columns G–M (`Lab Inventory`) + Digital Balance & Volumetric Flask rows, and run live `/dev` UAT (`UAT-01..UAT-50`).
3. Optionally run full online Playwright / `/browser` QA against `/dev` to clear all `14` `SKIPPED_OFFLINE` cases.

**How to use Section 7:** No code/test repair prompt is required right now because `0` failures or blocking findings remain.

---

## 7. Instructions for the programming agent (very last section — copy only what is between the markers)

**Order and dependencies:** None (`0` offline failures remaining after `FIX-1` and `FIX-2`). When the Owner proceeds to staging verification, push to `@HEAD` (`/dev`) and run live `/browser` or Playwright QA against `/dev`.
