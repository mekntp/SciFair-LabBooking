# QA Report — Science Fair Lab Booking Portal (`v3.3.4a`, Online Read-Only `/dev` + Offline Suite) — 2026-11-28

**Mode:** Full QA Cycle (Offline Suite + Live Read-Only `/dev` Browser QA) · **Target:** Branch `feat/v3.3` (`<WEBAPP_DEV_URL>` `@HEAD`)
**Verdict (one line):** App Code Passed (Offline `56` / Live Read-Only `/dev` `11/11` `TC-ONLINE` + Lab Class Manager; `0` JS/App Errors) — Live Sheet Health Audit flagged **1 Sheet Data Warning** (`Copper(II) Sulfate` & `Potassium Nitrate` missing `Molar Mass`); opt-in write E2E skipped (`TC-BOOK-E2E-01..03`: `3` `NOT_EXECUTED_READONLY`) *(plain-language summary is in Section 6)*

> **Report order (fixed):** technical evidence first (Sections 1–5), then **Section 6 — Executive summary for the Owner** (second-to-last), then **Section 7 — Instructions for the programming agent** (very last). In chat, print Sections 6 and 7 **last, in that order**, after one line saying where `tests/test-report.md` is saved.

---

## 1. Snapshot & Scope

| Item | Value |
|---|---|
| Manifest tested | `tests/test-manifest.json` (`70` unique cases: `47` `unit-gas`, `8` `integration-ui`, `1` `integration-api`, `14` `e2e-ui`) |
| Test harnesses | `tests/gas-unit.test.js`, `tests/e2e-ui.spec.js` (syntax check), Antigravity `browser` subagent live `/dev` session |
| Runners detected | Node.js `v24.18.0` offline VM + DOM harness; live built-in Chromium webview session via `browser` subagent (`read-only`) |
| Live browser E2E (`e2e-ui`) | **Read-Only Executed (`TC-ONLINE-01..11` + `v3.3.4a` Live Inventory & Lab Class Manager):** `11/11` passed (`0` console/runtime errors); opt-in mutating `TC-BOOK-E2E-01..03` skipped (`NOT_EXECUTED_READONLY`) |

## 2. Summary Metrics

| Total (Manifest) | Passed Offline (`56` cases) | Live Read-Only (`TC-ONLINE`) | Skipped (`NOT_EXECUTED_READONLY` Booking Writes) | Runtime Code Errors / Failed Cases | Duration (Offline) |
|---:|---:|---:|---:|---:|---:|
| `70` | `56` (`68/68` assertions) | `11/11` (`TC-ONLINE-01..11`) | `3` (`TC-BOOK-E2E-01..03`) | `0` code failures (`1` live Sheet data warning) | `1381 ms` |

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

## 4. Live `/dev` Observations & Findings (`v3.3.4a`, Read-Only)

### Sheet Data Finding (No App Code Bug): Missing `Molar Mass` on 2 Solid Chemicals (`M`)
- **Source:** Stealth Admin Gateway -> **Internal Sheet Health Audit** (`2026-11-28 16:50:23`, Check 5: `Lab Inventory Stock Values` -> **`WARN`**)
- **Reported Rows (`2 invalid/negative stock row(s)`):**
  - **`Copper(II) Sulfate`** (`Solid in M requires Molar Mass`)
  - **`Potassium Nitrate`** (`Solid in M requires Molar Mass`)
- **Action Needed (Sheet Metadata):** Populate `Molar Mass` in `Student!Lab Inventory` Col H (`249.68` for `CuSO4·5H2O` or `159.61` for anhydrous `CuSO4`; `101.10` for `KNO3`) so TALT batch mass calculation (`g = M × MM × L`) succeeds cleanly.

### Live `/dev` UI & Functional Checks Passed (`0` Console/Runtime Errors)
- **Version Badges (`TC-ONLINE-01`):** `#appVersionBadge`, `#footerVersionBadge`, and `#stealthAppVersion` all render **`v3.3.4a`**.
- **RBAC, Simulator & Tour (`TC-ONLINE-06`, `08`, `09`, `11`):** All 9 Staff tabs render in Admin mode; toggling `#userBadge` into `Viewing as Student` hides all 5 Admin tabs, exposes interactive `#activeProjectPillWrap` (`G10-1`, `G10-2`, `G10-3`, ...), and switches `?` to Student Guide (`Step 1 of 6`).
- **Completed Chemical Inventory & CLEAPSS Rules (`TC-ONLINE-02..04`):** `#stealthInventoryCount` = `226 items` (`#equipDatalist` = `209`, `#chemDatalist` = `17`, `.ch-quick-pick` = `18`). `Sodium Chloride (NaCl)` locks `Solid` (`g`) without concentration inputs; `Hydrochloric Acid (HCl)` locks `Liquid` (`mL`) with `CLEAPSS max: 6 M (23.1 % w/v)`, triggers inline `"Exceeds CLEAPSS max (6 M)."` + disabled `#submitBtn` at `999`.
- **Booked Lab Class Slots Manager (`v3.3.4a`):** `#bookedBlkCountBadge` = `8`, `#blkFilterRoom` defaults cleanly to `""` (`All Rooms`), `#blockWeekGrid` displays `🔒1` on `Tue, Dec-01 P6` (`Bio Lab 1: [Int.Sci] Microscopy`). `View / Edit` opens `#labClassManageModal` prefilled with Title, Date, Period, Room, Supervisor, and Occupied Equipment (`Hotplate stirrer` qty `4`). Daily View `#slotDetailModal` shows Occupied Equipment & `Release Slot` / `View / Edit Lab Class`; Booking Logs filter pills (`All 12`, `Lab Class 8`, `Pending 1`) work and `BLK-` rows show `Manage Class`.
- **Approval Queue, Hazcards, Chemical Prep & Stats (`TC-ONLINE-05`):** Queue shows `Sodium Chloride (NaCl)` wrapped in clickable CLEAPSS Hazcard `<a href="..." target="_blank">` link (`#approveTab` & `#reviewBookingModal`); `#chemPrepTab` (`0` requests) and `#statsTab` render with `0` JS errors.
- **Stealth Health Audit Checks 1–4 (`OK`) + Check 5 (`WARN`):** Tabs Schema `OK` (9 tabs), Projects↔Queue `OK` (33 projects, 0 unmatched), Schedule↔Queue `OK` (41 dates), Room Capacity `OK`, Inventory Stock `WARN` (2 rows missing Molar Mass above).

## 5. Execution Log

| # | Command / Check | Exit / Result | Key Output |
|---|---|---|---|
| 1 | `node tests/gas-unit.test.js` (`v3.3.4a`) | `0` (`68/68`) | All 9 offline suites (`14+5+4+5+6+10+6+8+9`) + `TC-OAUTH-009` (`1/1`) passed (`1381 ms`) |
| 2 | `node -c tests/e2e-ui.spec.js` & manifest check | `0` | `70` total / `70` unique IDs (`unit-gas:47`, `integration-ui:8`, `integration-api:1`, `e2e-ui:14`) |
| 3 | Audit Mode A (`mode_a_review_v334a.md`) | Clean | `UAT-01..UAT-51` (`51/51`), `JSDOC_HTML_CLEAN=true`, `0` blocking findings |
| 4 | Live `/dev` Browser QA (`browser` subagent `c725cccf`) | Pass (`4/5 OK`, `1 WARN`) | All UI checks, `226` inventory items, `8` `BLK-` slots, Hazcard link, Stealth `v3.3.4a` verified; 2 solids flagged missing `Molar Mass` in Sheet |

---

## 6. Executive summary for the Owner (plain language — read this before using Section 7)

**What was tested:** Ran the live read-only **Online QA** across **`v3.3.4a` `/dev`** alongside the **`68/68`** offline suite — covering version badges, all 9 tabs & Student Simulator, your newly completed **`226`-item Inventory (`209` equipment + `17` chemicals)**, CLEAPSS limits & Hazcard links, the new **Booked Lab Class Slots Manager (`8` live `BLK-` blocks)** across Room Blocker / Daily View / Booking Logs, and the unlocked **Stealth Admin Health Audit**.
**Verdict:** **Zero application bugs (`0` JS/UI/runtime errors across all screens). One Google Sheet data warning caught by your Health Audit: add `Molar Mass` for `Copper(II) Sulfate` and `Potassium Nitrate`.**

**The one Sheet item to fill in:**
1. Open **`Student!Lab Inventory`** and fill Column H (**`Molar Mass`**) for **`Copper(II) Sulfate`** (`249.68` if pentahydrate `CuSO4·5H2O`, or `159.61` if anhydrous `CuSO4`) and **`Potassium Nitrate`** (`101.10` g/mol), because both use Molarity (`M`) limits. Afterward, re-run **Run Internal Sheet Health Audit** from Stealth Admin Gateway to confirm **5/5 `OK` (`HEALTHY`)**.

---

## 7. Instructions for the programming agent (No app code fixes required)

Zero app code fixes are required (`0` runtime/UI defects on live `/dev` and `68/68` offline checks passed). Keep production `@5` (`/exec`) untouched until the Owner fills the 2 `Molar Mass` cells in `Student!Lab Inventory` and confirms cutover to `main`.
