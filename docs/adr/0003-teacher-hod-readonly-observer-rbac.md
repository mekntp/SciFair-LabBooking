# ADR 0003: Teacher / HoD Read-Only Observer RBAC

- **Status:** Accepted (`v3.3.0b`)
- **Date:** 2026-11-27

## Context
Previously, `Teacher` and `HoD` emails listed in `Student!Supervisors` fell into standard Student view privileges, preventing science teachers and the Head of Department from monitoring overall lab bookings, pending approvals, logs, and utilization statistics. At the same time, Teachers/HoD must not book student slots, edit bookings, block classes, or approve TALT requests.

## Decision
1. Add first-class `isObserver: true` (`role === 'TEACHER' || role === 'HOD'`) inside `resolveUserRoleAndSupervisors_()` in [01_AuthService.js](file:///c:/Users/MUIDS/Documents/Projects/Lab%20Oops/Project13_SciFairLabBooking/App_Script/01_AuthService.js) while keeping `isStaff: false` (`STAFF_ROLES` remains strictly `['TA', 'LABTECH', 'ADMIN']`).
2. Expose a read-only visibility payload (`pendingQueue`, `activeBookings`, `allBookingsLog`, `canReadAllLogs: true`) to Observers inside `apiGetInitialAppData()` while returning `projects: []` and hiding **Lab Booking Form**, **My Bookings**, **Block Out Lab Class**, and the header Project Pill.
3. Introduce `requireBookableAccess_()` alongside `requireStaffAccess_()` and enforce it across all student write endpoints (`apiSubmitStudentBooking`, `apiSubmitStudentClarification`, `apiStudentCancelBooking`, `apiStudentUpdateBooking`) so Observers fail closed server-side with `AUTH_DENIED` on every mutation RPC.
4. Keep **Approval Queue** and **Booking Logs** rows interactive only via read-only **View Details** (`#slotDetailModal`) without Review/Edit/Cancel actions.

## Consequences
- Teachers and HoD gain transparent visibility across Weekly View, Daily View, Approval Queue, Booking Logs, and Stats (plus a tailored `teacher` onboarding tour) with zero risk of accidental or unauthorized data mutation.
- Database role values remain strictly within the canonical set (`TA`, `LabTech`, `Teacher`, `Admin`, `HoD`).
