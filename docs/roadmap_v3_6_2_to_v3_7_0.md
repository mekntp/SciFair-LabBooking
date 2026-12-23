> **HISTORICAL / SUPERSEDED:** This release roadmap (`v3.6.2` → `v3.7.0`) is complete and retained for historical reference only. For current `v3.7.1` status and the deferred `v3.8.0` backlog, see [Planning.md](Planning.md) and [INDEX.md](INDEX.md).

# SciFair Lab Booking App — Release Roadmap (`v3.6.2` → `v3.7.0`)

**Repository:** `mekntp/SciFair-LabBooking`  
**Current Baseline:** `v3.6.1b` on branch `chore/v3.3.5-optimize` (19/19 offline suites PASS, 3/3 `lab-reviewer` audits PASS, `/dev` Online QA PASS)  
**Live Production (`/exec`):** `@5` (`v3.2.5`, untouched; `Archive/v3.2.5/` preserved for rollback)  
**Audit Sources Consolidated:** AGY (`Release Audit v3.6`), Claude (`App Audit v3.6`), ChatGPT (`Codebase Audit`), and Gemini (`v3.6.1b` Direct Audit).

---

## 1. Hard Architectural & Policy Guardrails (All Releases)

- **Strict DB Isolation:** Google Apps Script V8 (`HtmlService`, `executeAs: USER_DEPLOYING`, `access: DOMAIN`) + **Workbook A** (Student View) and **Workbook B** (TALT Backend) ONLY. Zero external databases, bundlers, React, or Nexus integrations.
- **Schema Stability:**
  - `Backend!Queue` remains strictly **26 columns (`A–Z`)** via `QUEUE_COL` enum.
  - `Backend!Outbox` gains 1 non-destructive right-appended column: **Column L (`PayloadJson`)** (12 columns total, `A–L`) in `v3.6.2`.
  - `Backend!BookingOps` remains **20 columns (`A–T`)**.
  - `appsscript.json` OAuth scopes remain unchanged (`drive`, `mail.google.com`, `script.send_mail` preserved; `gmail.send` stays removed).
- **HtmlService Safety Rule (`v3.3.6d`):** **0 backticks** (no template literals), **0 raw HTML/RCDATA closing tags** (`</option>`, `</script>`, etc.) inside `<script>` blocks, and **0 native `alert()` / `confirm()`** calls.
- **Canonical RBAC Roles:** `"TA"`, `"LabTech"`, `"Teacher"`, `"Admin"`, `"HoD"` (never `"TALT"` as a DB role string).
- **Testing Safety Rule:** All live `/dev` and `/exec` QA uses **ONLY Workbook A → `Projects` Row 34 (`Dummy` / `Test`, `<ADMIN_EMAIL>`)** — never a real student project.
- **Explicitly Excluded (Never Build):** Bilingual TH/EN toggle, Chemical Stock/Expiry/Lot monitoring, Waitlist / Smart Alternative Slot Suggestions, Automated 24h Reminders / "Chemicals Ready" alerts, Google Calendar / `.ics` export, Monthly/Term/Academic-Year reports, and Bulk Approve.

---

## 2. Release & Branch Sequence

| Milestone | Branch | Focus | Release Gate & Deployment |
| :--- | :--- | :--- | :--- |
| **`v3.6.2`** | `chore/v3.3.5-optimize` → merge `main` | **Pre-Release Security, Reliability, Tier 2 Catches, Outbox Col 12 (`PayloadJson`), Small Backend QoL & Ops Docs Sync** | All offline suites PASS (`TC-V362-*`) → `..\dev.ps1 push` → `/dev` Row 34 QA → Merge `main` → Tag `v3.6.2` → **Publish `/exec` #1** *(triggers 1-time OAuth re-consent + live non-staff student `S2` check)* |
| **`v3.7.0a`** | `feat/v3.7-ux-overhaul` (new branch off `main`) | **UX Overhaul Pass 1 (Shell, Nav, Tokens, Modals & iPad):** `:root` CSS tokens, 12 missing CSS classes, grouped Staff/Admin nav, sticky modal headers/footers, single-step Edit-and-Notify, `Escape`/focus-restore, iPad `44px` & `#blockWeekGrid` fixes | All offline suites PASS (`TC-V370A-*`) → `..\dev.ps1 push` → local Git checkpoint (draft iteration; no `/exec` deploy) |
| **`v3.7.0b`** | `feat/v3.7-ux-overhaul` | **UX Overhaul Pass 2 (Dense Work Surfaces, Speed & UI QoL):** Booking Form overhaul (Hazcard banner + "Apply suggestions", compact Templates, section jumper, full draft save), Chemical Prep 2-view split (`Prep Batches` vs. `Day-of Ops`), mobile card layouts for Approval Queue & Booking Logs, Notification bell auto-fetch + deep-link, CSS `.skeleton` states | All offline suites PASS (`TC-V370B-*`) → `..\dev.ps1 push` → local Git checkpoint |
| **`v3.7.0`** | `feat/v3.7-ux-overhaul` → merge `main` | **Benchmark Promotion & Pre-Release Gate:** Read-only `lab-reviewer` audit, dead-code/CSS cleanup, full offline + `/dev` Online QA (Turbo Mode OFF, Row 34 only), full **6-Pillar Documentation Sync** | `lab-reviewer` PASS + full QA PASS → Merge `main` → Tag `v3.7.0` → **Publish `/exec` #2** |

---

## 3. Deferred Backlog (`v3.8.0+` — Out of Scope for `v3.6.2`–`v3.7.0`)

Preserved from external audits so nothing is lost, without risking the `v3.6.2` / `v3.7.0` release gates:
1. **Full Async Outbox Migration (`N-06`):** Move remaining synchronous Doc/email calls in `apiProcessTaltDecision`, `apiStudentUpdateBooking`, `apiStudentCancelBooking`, `apiUpdateBookingFromLog`, and `apiBulkManageBookingLogs` onto `Backend!Outbox`.
2. **Initial Payload Windowing (`N-24`):** Date-window `activeBookings` / `myBookings` and send ID references for `pendingQueue` once `Backend!Queue` exceeds ~500 rows.
3. **Slide-Over Drawers:** Optional replacement of large review/edit modals with side drawers if sticky modal headers/footers prove insufficient on desktop.