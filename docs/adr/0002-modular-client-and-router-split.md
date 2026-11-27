# ADR 0002: Modular Server (`06_Router` / `07_BookingMutations`) & Client (`Script_*`) Split

- **Status:** Accepted (`v3.3.0b`)
- **Date:** 2026-11-27

## Context
By `v3.2.5`, `ApiClient.html` had grown to ~2,745 lines and `06_Router.js` to ~1,292 lines with duplicated `try/catch` RPC envelopes and repeated sheet lookup/date helpers. Large monolithic files increased token usage for AI coding agents and made focused regression testing harder.

## Decision
1. **Server Split:** Keep HTTP rendering (`doGet`), `include`, `executeRpc_`, Admin/Audit controls, initial bootstrap (`apiGetInitialAppData`), slot stock check, and tutorial status in [06_Router.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/06_Router.js), and extract all booking/block/decision/edit/clarification/cleanup write mutations into [07_BookingMutations.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/07_BookingMutations.js). Extract reusable DB/date/ownership helpers into `02_DatabaseService.js`.
2. **Client Split:** Retire `ApiClient.html` in favor of 5 cohesive templates included sequentially by `Index.html`: `Script_State.html` -> `Script_CalendarViews.html` -> `Script_BookingForm.html` -> `Script_StaffWorkflows.html` -> `Script_Tutorial.html`.
3. **Test Harness Deduplication:** Extract shared GAS server + DOM VM bootstrap logic into [tests/helpers/gas-sandbox.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/tests/helpers/gas-sandbox.js) loading `App_Script/*.js` and `Index.html`-ordered client scripts automatically.

## Consequences
- Smaller, single-responsibility modules without changing global GAS RPC symbol names (`api*`) or breaking Apps Script V8 runtime concatenation.
- `Archive/v3.2.5/` remains outside `App_Script/` so `clasp push` (`rootDir: "."`) never uploads duplicate files.
