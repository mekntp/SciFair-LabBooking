# QA Report — Science Fair Lab Booking Portal (`v3.3.5b`, Audit Mode A + Half-Offline + Live Read-Only `/dev` QA) — 2026-12-05

**Mode:** Half-Online QA (Offline Suite + Audit Mode A + Live Read-Only `/dev` Browser QA) · **Target:** Branch `feat/v3.3` (`<WEBAPP_DEV_URL>` `@HEAD`)  
**Verdict (one line):** App Code Passed (`76/76` offline assertions + Audit Mode A `0` blocking findings + Live `/dev` UI Steps 1–5 verified with `0` console/runtime errors); Step 6 Stealth Admin Gateway paused at Admin PIN prompt (`AUTH_REQUIRED`), and opt-in booking writes (`TC-BOOK-E2E-01..03`) were intentionally skipped (`NOT_EXECUTED_READONLY`). *(plain-language summary is in Section 6)*

> **Report order (fixed):** technical evidence first (Sections 1–5), then **Section 6 — Executive summary for the Owner** (second-to-last), then **Section 7 — Instructions for the programming agent** (very last). In chat, print Sections 6 and 7 **last, in that order**, after one line saying where `tests/test-report.md` is saved.

---

## 1. Snapshot & Scope

| Item | Value |
|---|---|
| Manifest tested | `tests/test-manifest.json` (`78` unique cases: `53` `unit-gas`, `10` `integration-ui`, `1` `integration-api`, `14` `e2e-ui`) |
| Test harnesses | `tests/gas-unit.test.js` (11 suites + `TC-OAUTH-009`), `tests/e2e-ui.spec.js` (syntax check), static Audit Mode A checks, live Chromium `/dev` session |
| Runners detected | Node.js `v24.18.0` offline VM + DOM harness; built-in webview browser (`read-only`, viewport `1280x900`) |
| Live browser E2E (`e2e-ui`) | **Read-Only Executed (Steps 1–5 on `v3.3.5b` `/dev`):** Passed with `0` console/runtime errors; **Stealth Gateway (`TC-ONLINE-07`, `10`)** paused on PIN (`AUTH_REQUIRED`); opt-in mutating `TC-BOOK-E2E-01..03` skipped (`NOT_EXECUTED_READONLY`) |

## 2. Summary Metrics

| Total (Manifest) | Offline Assertions Passed | Live Read-Only `/dev` Checks | Paused (`AUTH_REQUIRED`) / Skipped (`READONLY`) | Audit Mode A Findings | Runtime Code Errors |
|---:|---:|---:|---:|---:|---:|
| `78` | `76/76` (`64` offline cases) | Steps 1–5 Passed (`0` JS errors) | Step 6 Stealth PIN (`AUTH_REQUIRED`); `3` mutating E2E skipped | `0` blocking (`JSDOC_HTML_CLEAN=true`, `nativeDlg=0`, `staleV=0`) | `0` |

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

## 4. Live `/dev` Observations (`v3.3.5b`, Read-Only Steps 1–5 + Step 6 `AUTH_REQUIRED`)

- **Version, Auto-Restarted Tutorial & Refresh Control:** `#appVersionBadge` & `#footerVersionBadge` both render **`v3.3.5b`**. Staff Guide auto-launched (`Staff Guide · Step 1 of 9`), all 9 steps verified cleanly, and circular `#btnHeaderRefresh` (`↻`) beside `?` refreshed live data with `0` errors.
- **Staff Nav, Green Navigation Pills & Simulator:** **My Bookings** (`#navMyBookingsBtn`) is hidden in Staff Admin View; green **`This Week`** sits between `< Prev Week` and `Next Week >`; green **`Today`** sits between `<` and `>`; toggling `#userBadge` into `Viewing as Student` reveals **My Bookings**, interactive `#activeProjectPillWrap`, and the **7-step Student Guide** (incl. `6-Topic Risk Assessment Table`).
- **Booking Form (`204` Equipment / `18` Chemical options):** `#periodSelect` shows `P4 (G11 Lunch)`, `P5 (G12 Lunch)`, `P6 (G10 Lunch)`, `P8`; `#riskAssessmentSectionWrap` displays `?` button + all 6 **`Hazards`** topics with subtitles & `e.g.,` examples; `Distilled water` coerces to `No, Bring your own`; unlisted Equipment shows `"Custom/unlisted item — TALT will confirm availability during review"`.
- **Compact Booking Logs (`31` rows) & PIN-Free Section Auto-Scroll:** Rows render compactly (`107–136px` height, 2–3 line clamping), `#logBulkToolbar` exposes `7` bulk controls (**no Bulk Approve**), clicking **`Expand ↗`** on Chemicals & **`Details`** opened `#slotDetailModal` without PIN, expanded Recorded Form, scrolled directly to `#slotDetailChemSection`, and rendered green/pink availability + display names (`Mr.Mek`, `0` raw `@mahidol.ac.th` emails across Logs, Audit History, and Chemical Prep).
- **Room Blocker (`13` active `BLK-` slots) & Approval Queue (`3` pending):** `#blockRoomRadios` renders 3 rooms with `0` pre-checked plus 17-option `Subject` dropdown & mass-edit controls; `#approveTab` displays `Mr. Ronald` (`0` raw emails) and `#reviewBookingModal` displays `Fern (0)`, `Kris (0)`, `Mek (1)`, `Win (0)`, `Mai (0)`, `Teacher`. *(Note: the 3 live pending items did not include Hazcard chemicals or overlap any of the 13 active `BLK-` dates, so those visual states were verified offline in `TC-V335A-03` & `TC-V332A-01` rather than live pending rows.)*
- **Stealth Admin Gateway (Paused `AUTH_REQUIRED`):** Clicking `#devSignature` opened `#stealthAdminModal` at the Admin PIN prompt; per read-only security rules, no PIN was guessed or entered.

## 5. Execution Log

| # | Command / Check | Exit / Result | Key Output |
|---|---|---|---|
| 1 | `clasp push -f` (`App_Script/`) | `0` | Pushed `29` files (`v3.3.5b`) to `/dev` (`@HEAD`); `@5` (`/exec`) untouched |
| 2 | `node tests/gas-unit.test.js` (`v3.3.5b`) | `0` (`76/76`) | All 11 offline suites (`14+5+4+5+6+10+6+8+8+9`) + `TC-OAUTH-009` (`1/1`) passed |
| 3 | `node -c tests/e2e-ui.spec.js` & Audit Mode A | `0` | Syntax clean; `staleV=0`, `nativeDlg=0`, `missingHdr=0`, `23/23` RPCs RBAC-guarded, `78/78` manifest IDs |
| 4 | Live `/dev` Browser QA (`browser` subagent `35ff0b82`) | Pass Steps 1–5; Step 6 `AUTH_REQUIRED` | `0` console/runtime errors across `v3.3.5b` UI; Stealth PIN modal paused for Owner unlock |

---

## 6. Executive summary for the Owner (plain language — read this before using Section 7)

**What was tested:** Deployed **`v3.3.5b`** to your safe staging **`/dev`** link and ran **Half-Online QA** — combining all **`76/76`** offline automated checks, **Audit Mode A** (`0` issues), and a **live read-only browser walkthrough** across every `v3.3.5a` and `v3.3.5b` screen (`0` console or runtime errors, and **zero changes to live bookings**).
**Verdict:** **Passed on all tested live screens and offline checks (`0` bugs found). Only Step 6 (Stealth Admin Gateway) paused cleanly at the Developer PIN box waiting for you to unlock it.**

**What we saw live on `/dev` (`v3.3.5b`):**
- Version badges show **`v3.3.5b`**, the new **9-step Staff tour** and **7-step Student tour** both launch cleanly, **My Bookings** is hidden in Staff view (and returns in Simulator), **This Week** / **Today** pills are green, and the circular **`↻` Refresh** icon works cleanly.
- The Booking Form shows **`P4 (G11 Lunch)`**, **`P5 (G12 Lunch)`**, **`P6 (G10 Lunch)`**, forces **`Distilled water`** to *Bring own*, and displays all **6 `"Hazards"` Risk Assessment rows** with subtitles, examples, and a **`?`** guide button.
- **Booking Logs (`31` rows)** are now compact (`107–136px` tall), **Bulk Approve** is absent, supervisor names replace raw emails across Logs/Queue/Audit/Chem Prep, and clicking **`Expand ↗` on Chemicals** or **`Details`** opens the modal without a PIN and scrolls straight to the Chemicals section.

---

## 7. Instructions for the programming agent (Optional Step 6 Continuation Only)

No app code fixes are needed (`0` errors on `/dev` and `76/76` offline assertions passed). If the Owner unlocks the Stealth Admin Gateway PIN in the open browser session and asks to finish Step 6, resume the existing browser subagent (`35ff0b82-8581-4627-8c10-15d89b1a9c36`) to verify `#stealthAppVersion` (`v3.3.5b`), JSON Export/Import buttons, and **Run Internal Sheet Health Audit**. Keep production `@5` (`/exec`) untouched until explicit promotion approval.
