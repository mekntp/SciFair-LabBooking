# ADR 0001: Server Sheet Persistence for Onboarding Tutorial (`Backend!TutorialStatus`)

- **Status:** Accepted (`v3.3.0a`)
- **Date:** 2026-11-27

## Context
Users needed an interactive first-run onboarding tour that does not re-launch on every subsequent login, even across shared iPads, incognito tabs, or different school workstations. Relying purely on browser `localStorage` loses completion state across devices. Meanwhile, Project 13 already stores system telemetry in Workbook B (`BACKEND_SHEET_ID`).

## Decision
Persist completion per user email and per role track in a dedicated 8-column sheet tab **`Backend!TutorialStatus`** (`ActorEmail | Role | StudentCompleted | TeacherCompleted | StaffCompleted | LastAction | UpdatedAt | AppVersion`) backed by:
1. Server 6-hour RAM cache (`CacheService` + `ScriptLock` write-through on `apiMarkTutorialStatus`).
2. Client `localStorage` fast hint so repeat clicks in the same browser never flicker.
3. Track isolation (`student`, `teacher`, `staff`): marking a track completed only suppresses auto-start for that active track, allowing Staff in `Viewing as Student` mode or newly assigned Staff to experience their corresponding guide.
4. Suppression of auto-launch whenever URL query `?bookingId=` is present so email deep-links open `#reviewBookingModal` or `#slotDetailModal` uninterrupted.

## Consequences
- Zero external DB dependencies (kept strictly inside `BACKEND_SHEET_ID`).
- Staff can clear their own completion state anytime via Stealth Admin Gateway (**Reset My Tutorial**).
