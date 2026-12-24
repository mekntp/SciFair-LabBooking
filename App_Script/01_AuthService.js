/**
 * @file 01_AuthService.js
 * @purpose Multi-domain authentication, fail-closed Web App identity, Teacher/HoD read-only Observer & Staff/Student RBAC.
 * @exports getTriggerActorEmail_, getActiveEmailOptional_, getActiveUserEmailOrThrow_, maskEmailForLog_, isEmailAllowed_, formatSupervisorDisplayName_, resolveActorDisplayName_, readSupervisorsDirectory_, resolveUserRoleAndSupervisors_, requireStaffAccess_, requireAdminAccess_, requireBookableAccess_, requireTriggerOrStaffCaller_, getMatchedProjects_
 * @dependencies 00_Config.js (ECOSYSTEM_CONFIG, getConfigMap_), 02_DatabaseService.js (mapHeaders_)
 * @sheets Student!Supervisors, Student!Projects
 * @project Lab Oops OS - Project 13: Science Fair Lab Booking & Document Automation System
 */

/**
 * Resolves trigger actor email strictly for Spreadsheet onEdit / background trigger audit logging.
 * NEVER use for Web App user authentication or RPC authorization.
 * @returns {string}
 */
function getTriggerActorEmail_() {
  let email = '';
  try {
    const active = Session.getActiveUser();
    if (active) email = active.getEmail();
  } catch (e) {
    Logger.log('[AuthService] Trigger getActiveUser warning: ' + e.message);
  }
  if (!email) {
    try {
      const effective = Session.getEffectiveUser();
      if (effective) email = effective.getEmail();
    } catch (e) {
      Logger.log('[AuthService] Trigger getEffectiveUser warning: ' + e.message);
    }
  }
  return (email || '').toLowerCase().trim();
}

/**
 * Reads active Web App user email without throwing (for Access Denied HTML screen display only).
 * Never falls back to Session.getEffectiveUser().
 * @returns {string}
 */
function getActiveEmailOptional_() {
  try {
    const active = Session.getActiveUser();
    return active ? String(active.getEmail() || '').toLowerCase().trim() : '';
  } catch (e) {
    Logger.log('[AuthService] getActiveEmailOptional_ warning: ' + e.message);
    return '';
  }
}

/**
 * Strict fail-closed Web App identity resolver.
 * Requires verified Session.getActiveUser() email belonging to permitted domains or explicit whitelist.
 * Never falls back to Session.getEffectiveUser() to prevent privilege escalation.
 * @returns {string} Normalized active user email
 */
function getActiveUserEmailOrThrow_() {
  const email = getActiveEmailOptional_();
  if (!email) {
    throw new Error('AUTH_DENIED: Missing active user identity');
  }
  if (!isEmailAllowed_(email)) {
    throw new Error('AUTH_DENIED: Account domain is not permitted');
  }
  return email;
}

/**
 * Masks raw email addresses inside operational log strings (e.g. "alice@mahidol.ac.th" -> "al***@mahidol.ac.th").
 * @param {*} val
 * @returns {string}
 */
function maskEmailForLog_(val) {
  return String(val == null ? '' : val).replace(
    /([a-zA-Z0-9._%+-]{1,2})[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g,
    '$1***@$2'
  );
}

/**
 * Checks whether the email belongs to allowed university domains (exact match after last @)
 * or the explicit whitelist.
 * @param {string} email
 * @returns {boolean}
 */
function isEmailAllowed_(email) {
  const clean = String(email || '').toLowerCase().trim();
  if (!clean || !clean.includes('@')) return false;

  const cfg = getConfigMap_();
  const whitelist = Array.isArray(cfg.WHITELIST_EMAILS)
    ? cfg.WHITELIST_EMAILS
    : String(cfg.WHITELIST_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

  if (whitelist.includes(clean)) return true;

  const atIdx = clean.lastIndexOf('@');
  const domain = atIdx >= 0 ? clean.slice(atIdx + 1) : '';
  const allowedDomains = Array.isArray(cfg.ALLOWED_DOMAINS)
    ? cfg.ALLOWED_DOMAINS
    : String(cfg.ALLOWED_DOMAINS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

  return Boolean(domain) && allowedDomains.includes(domain);
}

/**
 * Formats a supervisor name with optional honorific Title without spaces (e.g. "Mr." + "Mek" -> "Mr.Mek").
 * @param {string} title
 * @param {string} name
 * @returns {string}
 */
function formatSupervisorDisplayName_(title, name) {
  const cleanName = String(name || '').trim();
  const cleanTitle = String(title || '').trim();
  if (!cleanName) return '';
  if (!cleanTitle) return cleanName;
  if (cleanName.toLowerCase().startsWith(cleanTitle.toLowerCase())) return cleanName;
  return `${cleanTitle}${cleanName}`;
}

/**
 * Resolves an email address or short/titled name into a safe display name without exposing raw emails.
 * @param {string} rawActor
 * @param {Array<Object>} [directory]
 * @param {string} [fallbackLabel]
 * @returns {string}
 */
function resolveActorDisplayName_(rawActor, directory, fallbackLabel) {
  const clean = String(rawActor || '').trim();
  if (!clean) return fallbackLabel || '';
  const dir = Array.isArray(directory) ? directory : readSupervisorsDirectory_();
  const lower = clean.toLowerCase();
  const match = dir.find(s =>
    (s.email && s.email.toLowerCase() === lower) ||
    (s.displayName && s.displayName.toLowerCase() === lower) ||
    (s.name && s.name.toLowerCase() === lower)
  );
  if (match && match.displayName) return match.displayName;
  if (clean.includes('@')) {
    const localPart = clean.split('@')[0].trim();
    return localPart || fallbackLabel || 'Lab Staff';
  }
  return clean;
}

const EXEC_SUPERVISORS_CACHE_ = { app: null, openFn: null, sheetRef: null, data: null };

/**
 * Invalidates the per-execution memoized Supervisors directory cache.
 */
function invalidateSupervisorsCache_() {
  EXEC_SUPERVISORS_CACHE_.app = null;
  EXEC_SUPERVISORS_CACHE_.openFn = null;
  EXEC_SUPERVISORS_CACHE_.sheetRef = null;
  EXEC_SUPERVISORS_CACHE_.data = null;
}

/**
 * Shared reader for the Supervisors directory (Col A: Name, Col B: Role, Col C: Email, Col D: Title).
 * Memoized per execution (invalidated explicitly via invalidateSupervisorsCache_()).
 * @param {boolean} [forceRefresh]
 * @returns {Array<{ name: string, title: string, displayName: string, role: string, roleNorm: string, email: string }>}
 */
function readSupervisorsDirectory_(forceRefresh) {
  const studentSS = getStudentSS_();
  const supSheet = studentSS.getSheetByName('Supervisors');
  if (
    !forceRefresh &&
    EXEC_SUPERVISORS_CACHE_.data !== null &&
    EXEC_SUPERVISORS_CACHE_.app === SpreadsheetApp &&
    EXEC_SUPERVISORS_CACHE_.openFn === SpreadsheetApp.openById &&
    EXEC_SUPERVISORS_CACHE_.sheetRef === supSheet
  ) {
    return EXEC_SUPERVISORS_CACHE_.data.map(s => Object.assign({}, s));
  }
  const supData = supSheet ? supSheet.getDataRange().getValues() : [];
  if (supData.length < 2) {
    EXEC_SUPERVISORS_CACHE_.app = SpreadsheetApp;
    EXEC_SUPERVISORS_CACHE_.openFn = SpreadsheetApp.openById;
    EXEC_SUPERVISORS_CACHE_.sheetRef = supSheet;
    EXEC_SUPERVISORS_CACHE_.data = [];
    return [];
  }

  const col = mapHeaders_(supData[0], {
    name: ['supervisor name', 'name'],
    role: ['role'],
    email: ['email address', 'email']
  });
  const normHeaders = supData[0].map(h => String(h || '').toLowerCase().trim());
  let titleIdx = normHeaders.findIndex(h => h === 'title' || h.startsWith('title') || h === 'prefix');
  if (titleIdx === -1 && supData[0].length >= 4) titleIdx = 3;
  const chatUserIdIdx = normHeaders.findIndex(h => h === 'chatuserid' || h === 'chat user id' || h === 'google chat user id');

  const list = [];
  for (let i = 1; i < supData.length; i++) {
    const name = String(supData[i][col.name] || '').trim();
    if (!name) continue;
    const roleRaw = String(supData[i][col.role] || '').trim();
    const email = String(supData[i][col.email] || '').toLowerCase().trim();
    const title = titleIdx >= 0 ? String(supData[i][titleIdx] || '').trim() : '';
    const chatUserId = chatUserIdIdx >= 0 ? String(supData[i][chatUserIdIdx] || '').trim() : '';
    const displayName = formatSupervisorDisplayName_(title, name);
    list.push({
      name,
      title,
      displayName,
      role: roleRaw,
      roleNorm: roleRaw.toUpperCase(),
      email,
      chatUserId
    });
  }
  EXEC_SUPERVISORS_CACHE_.app = SpreadsheetApp;
  EXEC_SUPERVISORS_CACHE_.openFn = SpreadsheetApp.openById;
  EXEC_SUPERVISORS_CACHE_.sheetRef = supSheet;
  EXEC_SUPERVISORS_CACHE_.data = list;
  return list.map(s => Object.assign({}, s));
}

const ROLE_PRECEDENCE_ = Object.freeze({
  ADMIN: 5,
  LABTECH: 4,
  TA: 3,
  HOD: 2,
  TEACHER: 1
});

/**
 * Resolves user identity, canonical RBAC role string, and staff administrative permissions.
 * Strictly enforces Lab Oops RBAC Rule: Valid database roles are TA, LabTech, Teacher, Admin, HoD.
 * Applies explicit role precedence (Admin > LabTech > TA > HoD > Teacher) on duplicate emails and
 * resolves SUPERADMIN_EMAIL strictly from ScriptProperties (ECOSYSTEM_CONFIG.SUPERADMIN_EMAIL).
 * @param {string} userEmail
 * @returns {{ isStaff: boolean, isAdmin: boolean, isTalt: boolean, isObserver: boolean, isStudent: boolean, role: string, supervisorName: string, supervisors: Array }}
 */
function resolveUserRoleAndSupervisors_(userEmail) {
  const cleanEmail = String(userEmail || '').toLowerCase().trim();
  const directory = readSupervisorsDirectory_();

  let isStaff = false;
  let userRoleLabel = 'Student';
  let matchedSupervisorName = '';
  let bestRank = -1;
  const supervisors = [];

  directory.forEach(entry => {
    supervisors.push({
      name: entry.name,
      title: entry.title,
      displayName: entry.displayName,
      role: entry.role,
      email: entry.email
    });

    if (cleanEmail && entry.email === cleanEmail) {
      const rank = Object.prototype.hasOwnProperty.call(ROLE_PRECEDENCE_, entry.roleNorm)
        ? ROLE_PRECEDENCE_[entry.roleNorm]
        : 0;
      if (rank > bestRank) {
        bestRank = rank;
        matchedSupervisorName = entry.displayName;
        if (ECOSYSTEM_CONFIG.STAFF_ROLES.includes(entry.roleNorm)) {
          isStaff = true;
          userRoleLabel = entry.roleNorm === 'ADMIN'
            ? 'Admin'
            : (entry.roleNorm === 'LABTECH' ? 'LabTech' : (entry.roleNorm === 'TA' ? 'TA' : entry.role));
        } else if (entry.roleNorm === 'TEACHER' || entry.roleNorm === 'HOD') {
          isStaff = false;
          userRoleLabel = entry.roleNorm === 'HOD' ? 'HoD' : 'Teacher';
        } else {
          isStaff = false;
          userRoleLabel = entry.role || 'Student';
        }
      }
    }
  });

  // SuperAdmin baseline resolves strictly from ScriptProperties (NEVER Backend!Config!SUPERADMIN_EMAIL)
  let superAdminEmail = '';
  try {
    superAdminEmail = String(ECOSYSTEM_CONFIG.SUPERADMIN_EMAIL || '').toLowerCase().trim();
  } catch (e) {
    superAdminEmail = '';
  }
  if (cleanEmail && superAdminEmail && cleanEmail === superAdminEmail) {
    isStaff = true;
    userRoleLabel = 'Admin';
  }

  const roleUpper = String(userRoleLabel || '').toUpperCase().trim();
  const isAdmin = roleUpper === 'ADMIN';
  const isObserver = !isStaff && (roleUpper === 'TEACHER' || roleUpper === 'HOD');
  const isStudent = !isStaff && !isObserver;

  return {
    isStaff: isStaff,
    isAdmin: isAdmin,
    isTalt: isStaff, // Client view compatibility flag (strictly false for Teacher/HoD/Student)
    isObserver: isObserver,
    isStudent: isStudent,
    role: userRoleLabel,
    supervisorName: matchedSupervisorName,
    supervisors: supervisors
  };
}

/**
 * Policy gatekeeper: ensures caller is authenticated AND holds an active Staff role (TA, LabTech, Admin).
 * Throws AUTH_DENIED on violation.
 * @returns {{ email: string, roleInfo: Object }}
 */
function requireStaffAccess_() {
  const email = getActiveUserEmailOrThrow_();
  const roleInfo = resolveUserRoleAndSupervisors_(email);
  if (!roleInfo.isStaff) {
    throw new Error('AUTH_DENIED: Staff role (TA, LabTech, Admin) required');
  }
  return { email, roleInfo };
}

/**
 * Policy gatekeeper: ensures caller is authenticated AND holds the canonical Admin role.
 * Denies Students, Teachers, HoD, and non-Admin TA/LabTech members with AUTH_DENIED.
 * @returns {{ email: string, roleInfo: Object }}
 */
function requireAdminAccess_() {
  const email = getActiveUserEmailOrThrow_();
  const roleInfo = resolveUserRoleAndSupervisors_(email);
  if (String(roleInfo.role || '').trim().toUpperCase() !== 'ADMIN') {
    throw new Error('AUTH_DENIED: Admin role required');
  }
  return { email, roleInfo };
}

/**
 * Policy gatekeeper: ensures caller may create, clarify, edit, or cancel bookings.
 * Read-only Teacher/HoD observers are logged in for viewing only and blocked here with AUTH_DENIED.
 * @returns {{ email: string, roleInfo: Object }}
 */
function requireBookableAccess_() {
  const email = getActiveUserEmailOrThrow_();
  const roleInfo = resolveUserRoleAndSupervisors_(email);
  if (roleInfo.isObserver) {
    throw new Error(`AUTH_DENIED: Read-only Observer (${roleInfo.role}) cannot create, modify, clarify, or cancel bookings`);
  }
  return { email, roleInfo };
}

/**
 * Policy gatekeeper for public installed trigger entrypoints.
 * Allows unattended time-driven/installable triggers (empty activeUser or activeUser === effectiveUser).
 * When invoked by a signed-in browser caller differing from effectiveUser, requires verified allowed
 * domain AND Staff/Admin role (throws AUTH_DENIED for Students/Observers/unauthorized domain users).
 * @returns {{ isTrigger: boolean, actorEmail: string, isStaff: boolean }}
 */
function requireTriggerOrStaffCaller_(eventObj) {
  let activeEmail = '';
  let effectiveEmail = '';
  try {
    const active = Session.getActiveUser();
    if (active) activeEmail = String(active.getEmail() || '').toLowerCase().trim();
  } catch (e) {}
  try {
    const effective = Session.getEffectiveUser();
    if (effective) effectiveEmail = String(effective.getEmail() || '').toLowerCase().trim();
  } catch (e) {}

  // Verified owner trigger (activeEmail === effectiveEmail)
  if (activeEmail && effectiveEmail && activeEmail === effectiveEmail) {
    return { isTrigger: true, actorEmail: activeEmail, isStaff: true };
  }

  // Blank activeEmail: fail closed unless accompanied by an explicit verified trigger-event shape
  if (!activeEmail) {
    const hasTriggerShape = !!(eventObj && typeof eventObj === 'object' && (
      (eventObj.triggerUid !== undefined && eventObj.triggerUid !== null && String(eventObj.triggerUid).trim() !== '') ||
      (eventObj.range !== undefined && eventObj.range !== null)
    ));
    if (hasTriggerShape) {
      return { isTrigger: true, actorEmail: effectiveEmail, isStaff: true };
    }
    throw new Error('AUTH_DENIED: Trigger execution requires a verified trigger event or Staff/Admin caller');
  }

  if (!isEmailAllowed_(activeEmail)) {
    throw new Error('AUTH_DENIED: Account domain is not permitted for trigger execution');
  }
  const roleInfo = resolveUserRoleAndSupervisors_(activeEmail);
  if (!roleInfo.isStaff) {
    throw new Error('AUTH_DENIED: Trigger execution is restricted to Staff/Admin or scheduled triggers');
  }
  return { isTrigger: false, actorEmail: activeEmail, isStaff: true };
}

/**
 * Retrieves projects matching the student email or returns all active projects for Staff.
 * @param {string} userEmail
 * @param {boolean} isStaff
 * @returns {Array<Object>}
 */
function getMatchedProjects_(userEmail, isStaff) {
  const cleanEmail = String(userEmail || '').toLowerCase().trim();
  const table = readProjectsTable_({ includeInactive: false });
  if (!table || !table.rows || table.rows.length === 0) return [];

  const matchedProjects = [];
  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i];
    if ((row.emailList && row.emailList.includes(cleanEmail)) || isStaff) {
      const gradeMatch = row.projectId.match(/^(G\d+)/i);
      const grade = gradeMatch ? gradeMatch[1].toUpperCase() : 'G10';
      const membersStr = `${row.members} (${row.section})`;

      matchedProjects.push({
        projectId: row.projectId,
        name: row.projectName,
        grade: grade,
        members: membersStr,
        teacher: row.teacher,
        subject: row.subject,
        emails: row.emails,
        docUrl: row.docUrl,
        allowedLunch: ECOSYSTEM_CONFIG.GRADE_LUNCH_MAP[grade] || 'P4'
      });
    }
  }

  return matchedProjects;
}
