# QA Report — Science Fair Lab Booking Portal (`v3.3.6b`, Pre-Release Audit Mode A + Half-Offline QA) — 2026-12-09

**Mode:** Pre-Release Audit Mode A + Half-Offline QA (`v3.3.6b`) · **Target:** Branch `chore/v3.3.5-optimize`  
**Verdict (one line):** App Code Passed (`77/77` offline assertions across all 11 suites + `TC-OAUTH-009`, Audit Mode A `0` blocking findings, `0` dead functions); `14` live `e2e-ui` cases deferred in Half-Offline mode; production `/exec` (`@5`) untouched. *(plain-language summary is in Section 6)*

> **Report order (fixed):** technical evidence first (Sections 1–5), then **Section 6 — Executive summary for the Owner** (second-to-last), then **Section 7 — Instructions for the programming agent** (very last). In chat, print Sections 6 and 7 **last, in that order**, after one line saying where `tests/test-report.md` is saved.

---

## 1. Snapshot & Scope

| Item | Value |
|---|---|
| Manifest tested | `tests/test-manifest.json` (`79` unique cases: `53` `unit-gas`, `11` `integration-ui`, `1` `integration-api`, `14` `e2e-ui`) |
| Test harnesses | `tests/gas-unit.test.js` (11 suites + `TC-OAUTH-009`), `tests/e2e-ui.spec.js` (syntax check), Audit Mode A static & dead-code checks |
| Runners detected | Node.js `v24.18.0` offline VM + DOM harness |
| Live browser E2E (`e2e-ui`) | **Not Executed on `v3.3.6b` (Half-Offline Mode):** `14` `e2e-ui` cases deferred; production `/exec` (`@5`) untouched |

## 2. Summary Metrics

| Total (Manifest) | Offline Assertions Passed | Live Browser E2E (`e2e-ui`, Deferred) | Audit Mode A Findings | Dead Functions Remaining | Runtime Code Errors |
|---:|---:|---:|---:|---:|---:|
| `79` | `77/77` (`65` offline cases) | `14` (`NOT_EXECUTED_OFFLINE`) | `0` blocking (`staleV=0`, `nativeDlg=0`, `missingHdr=0`) | `0` | `0` |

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

## 4. Audit Mode A Fixes & `v3.3.6b` Verification

- **Audit Mode A Cleanup Applied:** Removed `3` leftover unused functions (`saveGChatWebhookFromModal` in `Footer.html`, `formatSpaceStatusMessage_` & `sendTaltGoogleChatText_` in `05_NotificationService.js`) -> `0` dead functions remaining.
- **Verified Offline (`TC-V336A-01` + Full Regression Suite):**
  - Dynamic student-only **Daily Room Prep Sheet** & **Individual Approved Booking Prep Sheet** (`buildRoomDailyPrepHtml`, `buildIndividualBookingPrepHtml`).
  - `#reviewBookingModal` **Ask-the-lab first** sorting + amber `.rev-row-unlisted` cue + multiline `Ctrl+Enter` clarification textareas.
  - Required 3-column **Waste Disposal Table** blocking blank fields and `"Ask teacher"` on both client and server, cloning `{{waste1.1}}`/`{{treat2.1}}`/`{{dispose3.1}}` in Docs.
  - Blank Risk/Measure defaults (`"Students haven't identified the relevant risk"` / `"Students haven't identified a safety measure"`).
  - Native portal-consistent `.stealth-pill` Export/Import UI & 5-line `cardsV2` Google Space notifications.

## 5. Execution Log

| # | Command / Check | Exit / Result | Key Output |
|---|---|---|---|
| 1 | `node tests/gas-unit.test.js` (`v3.3.6b`) | `0` (`77/77`) | All 11 offline suites (`14+5+4+5+6+10+6+8+9+9`) + `TC-OAUTH-009` (`1/1`) passed |
| 2 | `node -c tests/e2e-ui.spec.js` | `0` | Syntax check clean |
| 3 | Dead-Code Scan + Audit Mode A | `0` | `0` dead functions, `staleV=0`, `nativeDlg=0`, `missingHdr=0`, `79/79` unique manifest IDs |

---

## 6. Executive summary for the Owner (plain language — read this before using Section 7)

**What was tested:** Ran **Audit Mode A** (cleaning up 3 leftover unused functions), **Half-Offline QA** (`77/77` automated tests), and **Pre-Release (`v3.3.6a` → `v3.3.6b`)** across all code and documentation.
**Verdict:** **All `77/77` automated checks and Audit Mode A passed with `0` errors and `0` unused functions. Production `/exec` (`v3.2.5`) remains untouched.**

**What is ready to preview on `/dev` (`v3.3.6b`):**
1. **Equipment Prep Print Sheets:** Print either an individual approved booking (`🖨️ Print Prep Sheet` inside Booking Details) or a full room's daily approved student bookings (`🖨️ Chem Lab 2` / `Bio Lab 1` / `Bio Lab 2` in Daily Room View) with dynamic Period columns, merged overlapping items, `Total`, and `☐ Picked` checkboxes.
2. **Smarter Approval Modal & Clarifications:** `"Ask the lab"` items always sort above `"No, Bring own"`, unlisted items show an amber **`⚠️ Not in Inventory`** warning, and all clarification boxes support multiline text (`Ctrl+Enter` for a new line).
3. **3-Column Waste Disposal Table, Risk Copy & Native Stealth UI:** Students must fill all 3 Waste columns (with a banner warning not to write `"Ask teacher"`), blank Risk/Measure fields show clear student-not-identified messages, Google Space sends 5-line cards with `?bookingId=...&openDoc=1`, and the Stealth Admin Export/Import UI now matches the portal's native Navy pill design.

---

## 7. Instructions for the programming agent (Next Staging / Promotion Steps Only)

No code fixes are required (`77/77` offline assertions and Audit Mode A passed cleanly). Before promoting to `main` / `/exec`:
1. Confirm `/dev` staging (`clasp push -f`) matches `v3.3.6b`.
2. Update `TEMPLATE_DOC_ID` with the 2-row Waste Disposal table (`{{waste1.1}}`, `{{treat2.1}}`, `{{dispose3.1}}`) and `"Hazards"` Risk labels, and run **Initialize / Refresh Config & Stats Sheets** + **Re-Apply Data Validations** in Workbook B (`Backend`).
