# QA & Mode A Audit Report — Science Fair Lab Booking System (`v3.2.0a`) — 2026-11-25

**Verdict:** `PASS (Offline Half QA Cycle & Mode A Audit)` — `40/40` automated offline unit/integration test cases passed and Playwright E2E script syntax verified (`node -c`); live Playwright browser E2E against `/dev` and `/exec` was intentionally skipped per Owner **Turbo** preset (Half QA cycle — offline only).

---

## 1. Snapshot & Scope

- **Target Release:** `v3.2.0a` (pre-release push to Google Apps Script `/dev`; `/exec` untouched pending live UAT sign-off).
- **Artifact Under Test:** `App_Script/` (`22` Apps Script `.js`, `.html`, and `appsscript.json` files) + ecosystem skill `..\.agents\skills\gas-gmail-alias-sender\SKILL.md`.
- **Execution Mode:** Offline Half QA Cycle (Node.js sandbox VM against live `App_Script/*.js`, client JS extracted from `ApiClient.html`, static DOM/CSS checks on `.html` templates, and `appsscript.json` OAuth scope verification) + Audit Mode A documentation/hygiene review.
- **Online Scope Status:** Live Playwright E2E (`tests/e2e-ui.spec.js`) syntax-checked (`node -c`) and updated to `v3.2.0a` (`5`-column Approval Queue + `#reviewBookingModal`), **not executed** in headless Chromium because Turbo browser mode is active.

---

## 2. Summary Metrics

| Suite / Module | Command | Passed | Failed | Skipped | Notes |
| --- | --- | ---: | ---: | ---: | --- |
| Core Security, Schema & Router | `node test/run_tests.js` | 14 | 0 | 0 | `v3.2.0a` sync, 24-fn allowlist, lock & RBAC guards |
| Booking Workflow & Lead Lock | `node tests/booking-workflow.test.js` | 5 | 0 | 0 | `From Lab` sort, `None requested`, stock isolation |
| `v3.1.0a` Ecosystem & Sync | `node tests/v310-features.test.js` | 4 | 0 | 0 | Plain-text Approval cols, HoD Teacher clearance |
| `v3.1.1a` IDs, Dates & Alias | `node tests/v311-features.test.js` | 5 | 0 | 0 | `#reviewBookingModal` pills, `"Thu, Nov-27"`, `[SciFairBooking]` digest |
| `v3.1.2a` Queue, Logs & Docs | `node tests/v312-features.test.js` | 6 | 0 | 0 | Multi-row table restore, 5-col queue, iPad `googledocs://` |
| `v3.2.0a` Release Suite | `node tests/v320-features.test.js` | 5 | 0 | 0 | `mail.google.com`, plain Docs, `#reviewBookingModal`, 21-col Q&A, P8 Autoclave |
| OAuth Manifest Audit (`TC-OAUTH-009`) | `node tests/gas-unit.test.js` | 1 | 0 | 0 | Verifies `https://mail.google.com/` + `gmail.send` vs JS services |
| Playwright E2E Syntax Check | `node -c tests/e2e-ui.spec.js` | 1 | 0 | 0 | Valid JS syntax |
| Live Browser E2E (`TC-ONLINE-01..07`) | Playwright against `/dev` | 0 | 0 | 7 | Intentionally skipped (Turbo mode / offline Half QA) |
| **Total (Automated Offline Checks)** | **`node tests/gas-unit.test.js`** | **40** | **0** | **0** | **`40/40` passing assertions suites** |

---

## 3. OAuth Scope & Environment Validation (`TC-OAUTH-009`)

- `App_Script/appsscript.json` updated cleanly: replaced insufficient `https://www.googleapis.com/auth/gmail.settings.basic` with `https://mail.google.com/` alongside `https://www.googleapis.com/auth/gmail.send`, `spreadsheets`, `documents`, `drive`, `script.send_mail`, `userinfo.email`, and `script.scriptapp`.
- Verified `authorizeGmailAliasOnce()` is public/uncaught (`05_NotificationService.js`) and allowlisted (`24` allowlisted public Apps Script functions in `test/run_tests.js`) so running it once from the Apps Script Editor triggers the Google consent dialog for `talt.muids@mahidol.ac.th`.
- Ecosystem skill created and verified at `../.agents/skills/gas-gmail-alias-sender/SKILL.md`.

---

## 4. Failed & Skipped Test Cases

- **Failed Offline Cases:** `0`.
- **Skipped Cases (by request):** Live online E2E suite (`TC-ONLINE-01..07` in `tests/e2e-ui.spec.js`) and manual live Apps Script Editor / Doc Template / Trigger tests (`UAT-01..UAT-27` staging steps) were deferred until Turbo mode is turned off and Owner completes the three live Workspace prerequisites below.

---

## 5. Execution Log & Mode A Audit Summary

- **Mode A Security & Hygiene Check:**
  - Verified zero hardcoded raw Spreadsheet IDs, Doc IDs, Script IDs, Stealth PIN literals, or personal developer emails exist in `docs/*.md` or `tests/test-report.md`.
  - Confirmed fail-closed empty active-user checks (`AUTH_DENIED`), canonical DB role compliance (`TA`, `LabTech`, `Teacher`, `Admin`, `HoD`), universal `Result<T>` `{ ok, success, data, message }` envelope, formula injection sanitization, `withScriptLock_`, and `Config`/`Stats`/`Logs` parity.
  - Caught and fixed two real issues during offline QA before pre-release:
    1. Added defensive `if (!tr.dataset) tr.dataset = {};` in `App_Script/ApiClient.html` for minimal DOM environments.
    2. Prioritized range-preserving paragraph edits (`editAsText().setAttributes()`) over `body.replaceText(prefix + prevVal, ...)` in `App_Script/04_DocService.js` (`replaceFieldByContextFallback_()`) so `{{Supervisor}}` reliably keeps green `#188038` foreground + light yellow highlight during status updates.
- **Commands Executed After Final Code & Test Edits:**
  - `node -c tests/e2e-ui.spec.js` -> Exit `0`
  - `node tests/gas-unit.test.js` -> Exit `0` (`14/14` + `5/5` + `4/4` + `5/5` + `6/6` + `5/5` + `1/1` = `40/40` passed)

---

## 6. Executive summary for the Owner (plain language — read this before using Section 7)

All **`v3.2.0a`** features are implemented, audited under **Mode A**, verified offline with **`40/40` passing automated tests**, and prepared for `/dev` pre-release:

1. **Gmail Alias Fix (`talt.muids@mahidol.ac.th`) & Ecosystem Skill:** Replaced `gmail.settings.basic` with `https://mail.google.com/`, added the uncaught `authorizeGmailAliasOnce()` Editor helper, and saved the reusable **`gas-gmail-alias-sender`** skill for future Lab Oops projects.
2. **Digest & Email Overhaul:** `sendDailyTaltDigest()` now emails **only** `talt.muids@mahidol.ac.th`, greets **`Hi us,`**, wraps full session/pending lines and **`SciFair Lab Booking Portal`** signature links cleanly in HTML (`MUIDS Science TALT` removed), and prefixes all portal subjects with **`[SciFairBooking]`**.
3. **Plain-Text Google Doc Tables & Formatted `{{Supervisor}}`:** Removed the non-working Docs dropdown chips. Tables now use **`From Lab?`**, sort `Yes` items first alphabetically by base name (`[Prep]`/`[Clean up]` ignored in alphabetical sort), fill plain-text `Approval` (`Pending` / `Bring own`) and `Remark` cells, populate the 2-column **`Clarification_Table`** (`{{#Clarify1.1}}`/`{{#Clarify1.2}}`), and keep green `#188038` + light yellow highlight on `{{Supervisor}}`.
4. **5-Column Approval Queue & `#reviewBookingModal`:** Approval Queue is now `Date | Tab ID | Project | Members | Review & Action` with a **Review the booking form** button opening `#reviewBookingModal` (showing live `(N)` room/supervisor slot counts, sorted bracketless Teacher picker, item-level Approval & Remark controls, Procedure/Waste/Notes, and **Two-Step Clarify Mode**). Students answer itemized questions directly inside `#slotDetailModal`, syncing back to the Doc and returning the booking to `PENDING`.
5. **Autoclave Safety Rules:** `Autoclave` is blocked on **`P8` / `P8 (30min)`** and uses one `Lab Inventory` row with required **`[Prep]`** / **`[Clean up]`** radio pills (0ms desktop hover tooltip + `ⓘ` tap toggle on tablets).

**Important Manual Prerequisites Before Running Live E2E / Promoting to `/exec`:**
1. In your **Master Booking Template Google Doc**, rename `Use from Labs?` → `From Lab?`, remove any leftover dropdown chips (`{{#Mat1.4}}`, `{{#Mat1.5}}`, `{{#Chem1.5}}`, `{{#Chem1.6}}` as plain text), keep green `#188038` + light yellow 2 highlight on `{{Supervisor}}`, and add the **Clarification & Student Response Log** 2-column table (`{{Clarification_Table}}` + `{{#Clarify1.1}}` / `{{#Clarify1.2}}`).
2. In your **Backend Spreadsheet**, run menu **`⚙️ Lab Oops OS → Restructure Sheets & Migrate Headers`** once to add Cols `R–U` (`Procedure`, `Waste Disposal`, `Student Notes`, `Clarification Log JSON`), plus **`Initialize / Refresh Config & Stats Sheets`** to sync `v3.2.0a`.
3. **Hard-refresh** the **Apps Script Editor** tab, run **`authorizeGmailAliasOnce()`** once to accept the new `https://mail.google.com/` permission and confirm `talt.muids@mahidol.ac.th`, then run **`sendDailyTaltDigest()`** once to confirm alias delivery.

---

## 7. Instructions for the programming agent (very last section — copy only what is between the markers)

### === BEGIN V320A-LIVE-QA ===
When the Owner disables Turbo mode and confirms the 3 live prerequisites above (Master Template Doc placeholders updated, `Restructure Sheets & Migrate Headers` executed on Backend Sheet, and `authorizeGmailAliasOnce()` approved once in Apps Script Editor):
1. Open the `/dev` Web App URL in Playwright (`npx playwright test tests/e2e-ui.spec.js`) to run `TC-ONLINE-01..07` cleanly after checking `#navApproveBtn` 5 columns and `#reviewBookingModal`.
2. Verify live `sendDailyTaltDigest()` logs show zero alias fallback warnings and confirm the inbox message in `talt.muids@mahidol.ac.th` renders wrapped HTML links with `SciFair Lab Booking Portal`.
3. Test `P8` Autoclave block + `[Prep]`/`[Clean up]` submission + `#reviewBookingModal` Two-Step Clarify + student response inside `#slotDetailModal` on a `Dummy Test` sandbox booking tab before updating `/exec` deployment.
### === END V320A-LIVE-QA ===
