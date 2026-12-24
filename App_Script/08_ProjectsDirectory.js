/**
 * @file 08_ProjectsDirectory.js
 * @purpose Phase 1b (F15): Strictly Read-Only Workbook A Projects Directory Reader, Chunked ScriptCache & Staff-Only RPC.
 * @exports readProjectsTable_, isAllowedGoogleDocUrl_, clearProjectsDirectoryCache_, apiGetProjectsDirectory
 * @dependencies 00_Config.js (ECOSYSTEM_CONFIG, getStudentSS_, recordUsageStat_), 01_AuthService.js (requireStaffAccess_), 02_DatabaseService.js (mapHeaders_, mapOptionalHeaders_), 06_Router.js (executeRpc_)
 */

const PRJDIR_CACHE_PREFIX_ = 'PRJDIR:v1:';
const PRJDIR_CACHE_TTL_SEC_ = 300;
const PRJDIR_CHUNK_SIZE_ = 100;
const PRJDIR_MAX_CHUNK_CHARS_ = 85000;
const PRJDIR_REFRESH_THROTTLE_SEC_ = 30;
const ALLOWED_GOOGLE_DOC_URL_RE_ = /^https:\/\/docs\.google\.com\/document\/d\/[A-Za-z0-9_-]{25,}(\/[^\s?#]*)?(\?[^\s#]*)?(#.*)?$/;

/**
 * Validates that a URL is an HTTPS Google Docs document URL.
 * @param {string} url
 * @returns {boolean}
 */
function isAllowedGoogleDocUrl_(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;
  return ALLOWED_GOOGLE_DOC_URL_RE_.test(trimmed);
}

/**
 * Splits an email list cell on commas, semicolons, or newlines into normalized lowercase emails.
 * @param {string} rawEmails
 * @returns {Array<string>}
 */
function parseProjectEmailList_(rawEmails) {
  if (typeof parseEmailList_ === 'function') {
    return parseEmailList_(rawEmails);
  }
  return String(rawEmails || '')
    .split(/[,;\n]+/)
    .map(e => e.toLowerCase().trim())
    .filter(Boolean);
}

/**
 * Strictly read-only reader for Workbook A -> `Projects` using getDisplayValues().
 * Never acquires ScriptLock and never mutates Workbook A.
 * @param {{ includeInactive?: boolean }} [opts]
 * @returns {{ rows: Array<Object>, warnings: Array<string>, total: number }}
 */
function readProjectsTable_(opts) {
  const includeInactive = Boolean(opts && opts.includeInactive);
  const studentSS = getStudentSS_();
  const projSheet = studentSS.getSheetByName('Projects');

  if (!projSheet) {
    if (includeInactive) {
      throw new Error('PROJECTS_SHEET_MISSING: Workbook A Projects sheet is missing.');
    }
    return { rows: [], warnings: ['PROJECTS_SHEET_MISSING'], total: 0 };
  }

  const dataRange = projSheet.getDataRange();
  const projData = typeof dataRange.getDisplayValues === 'function'
    ? dataRange.getDisplayValues()
    : dataRange.getValues();

  if (!projData || projData.length === 0) {
    if (includeInactive) {
      throw new Error('PROJECTS_HEADER_MISMATCH: Projects header row is missing.');
    }
    return { rows: [], warnings: [], total: 0 };
  }

  const headerRow = projData[0];
  const normHeaders = headerRow.map(h => String(h || '').toLowerCase().trim());

  // Fail closed if required headers are missing or duplicated
  const requiredHeaders = {
    projectId: ['project id'],
    projectName: ['project name']
  };
  for (const reqKey of Object.keys(requiredHeaders)) {
    const exactMatches = normHeaders.filter(h => requiredHeaders[reqKey].includes(h));
    if (exactMatches.length > 1) {
      if (includeInactive) {
        throw new Error(`PROJECTS_HEADER_MISMATCH: Ambiguous duplicate required header for ${reqKey}.`);
      }
      return { rows: [], warnings: ['PROJECTS_HEADER_MISMATCH'], total: 0 };
    }
  }

  let reqCol;
  try {
    reqCol = mapHeaders_(headerRow, requiredHeaders);
  } catch (err) {
    if (includeInactive) {
      throw new Error(`PROJECTS_HEADER_MISMATCH: ${err.message}`);
    }
    return { rows: [], warnings: ['PROJECTS_HEADER_MISMATCH'], total: 0 };
  }

  const optCol = mapOptionalHeaders_(headerRow, {
    members: ['members (nickname)', 'members', 'member'],
    section: ['section'],
    teacher: ['science teacher', 'teacher', 'advisor'],
    approval: ['approval'],
    subject: ['subject'],
    emails: ['email addresses', 'email address', 'email'],
    docUrl: ['google docs url', 'google doc url', 'doc url', 'doc link', 'document url', 'document link']
  });

  const warnings = [];
  const optionalLabels = {
    members: 'Members (Nickname)',
    section: 'Section',
    teacher: 'Science Teacher',
    approval: 'Approval',
    subject: 'Subject',
    emails: 'Email Addresses',
    docUrl: 'Google Docs URL'
  };
  Object.keys(optionalLabels).forEach(k => {
    if (optCol[k] === -1) {
      warnings.push(`Missing optional column: ${optionalLabels[k]}`);
    }
  });

  const cellText = (row, idx) => (idx >= 0 && idx < row.length ? String(row[idx] == null ? '' : row[idx]).trim() : '');

  const parsedRows = [];
  const idCounts = {};
  const emailCounts = {};

  for (let i = 1; i < projData.length; i++) {
    const r = projData[i] || [];
    const projectId = cellText(r, reqCol.projectId);
    const projectName = cellText(r, reqCol.projectName);
    const members = cellText(r, optCol.members);
    const section = cellText(r, optCol.section);
    const teacher = cellText(r, optCol.teacher);
    const approval = cellText(r, optCol.approval);
    const subject = cellText(r, optCol.subject);
    const emails = cellText(r, optCol.emails);
    const docUrl = cellText(r, optCol.docUrl);

    // Skip fully blank rows
    if (!projectId && !projectName && !members && !section && !teacher && !approval && !subject && !emails && !docUrl) {
      continue;
    }

    const approvalNormalized = approval.toLowerCase().trim();
    if (!includeInactive) {
      if (!projectId) continue;
      if (approvalNormalized === 'rejected' || approvalNormalized === 'cancelled') continue;
    }

    const idKey = projectId.toLowerCase();
    if (idKey) {
      idCounts[idKey] = (idCounts[idKey] || 0) + 1;
    }

    const emailList = parseProjectEmailList_(emails);
    emailList.forEach(em => {
      emailCounts[em] = (emailCounts[em] || 0) + 1;
    });

    parsedRows.push({
      rowNum: i + 1,
      projectId: projectId,
      projectName: projectName,
      members: members,
      section: section,
      teacher: teacher,
      approval: approval,
      approvalNormalized: approvalNormalized,
      subject: subject,
      emails: emails,
      emailList: emailList,
      docUrl: docUrl
    });
  }

  parsedRows.forEach(item => {
    const idKey = item.projectId.toLowerCase();
    item.isDuplicateId = Boolean(idKey && idCounts[idKey] > 1);
    item.hasDuplicateEmail = item.emailList.some(em => emailCounts[em] > 1);
  });

  return {
    rows: parsedRows,
    warnings: warnings,
    total: parsedRows.length
  };
}

/**
 * Applies server-side URL allowlist sanitization for F15 directory output.
 * @param {Object} row
 * @returns {Object}
 */
function sanitizeProjectDirectoryRow_(row) {
  const rawDocUrl = String(row.docUrl || '').trim();
  const validDocUrl = isAllowedGoogleDocUrl_(rawDocUrl);
  return {
    rowNum: row.rowNum,
    projectId: row.projectId,
    projectName: row.projectName,
    members: row.members,
    section: row.section,
    teacher: row.teacher,
    approval: row.approval,
    approvalNormalized: row.approvalNormalized,
    subject: row.subject,
    emails: row.emails,
    docUrl: validDocUrl ? rawDocUrl : '',
    docUrlInvalid: Boolean(rawDocUrl && !validDocUrl),
    isDuplicateId: Boolean(row.isDuplicateId),
    hasDuplicateEmail: Boolean(row.hasDuplicateEmail)
  };
}

/**
 * Splits rows into JSON string chunks strictly under PRJDIR_MAX_CHUNK_CHARS_.
 * @param {Array<Object>} rows
 * @returns {Array<string>}
 */
function buildProjectDirectoryChunks_(rows) {
  const chunks = [];
  const measureBytes = (str) => (typeof utf8ByteLength_ === 'function' ? utf8ByteLength_(str) : str.length);

  function pushBounded(slice) {
    const json = JSON.stringify(slice);
    if (measureBytes(json) <= PRJDIR_MAX_CHUNK_CHARS_ || slice.length <= 1) {
      chunks.push(json);
      return;
    }
    const mid = Math.ceil(slice.length / 2);
    pushBounded(slice.slice(0, mid));
    pushBounded(slice.slice(mid));
  }

  for (let i = 0; i < rows.length; i += PRJDIR_CHUNK_SIZE_) {
    pushBounded(rows.slice(i, i + PRJDIR_CHUNK_SIZE_));
  }

  return chunks;
}

/**
 * Clears all PRJDIR:v1:* keys from ScriptCache.
 */
function clearProjectsDirectoryCache_() {
  try {
    const cache = CacheService.getScriptCache();
    const keys = [PRJDIR_CACHE_PREFIX_ + 'meta'];
    let maxChunks = 20;
    try {
      const metaRaw = cache.get(PRJDIR_CACHE_PREFIX_ + 'meta');
      if (metaRaw) {
        const meta = JSON.parse(metaRaw);
        if (meta && Number(meta.chunks) > maxChunks) {
          maxChunks = Number(meta.chunks);
        }
      }
    } catch (e) {}
    for (let i = 0; i < maxChunks; i++) {
      keys.push(PRJDIR_CACHE_PREFIX_ + 'c' + i);
    }
    if (typeof cache.removeAll === 'function') {
      cache.removeAll(keys);
    } else {
      keys.forEach(k => cache.remove(k));
    }
  } catch (e) {
    Logger.log('[ProjectsDirectory] Cache clear warning: ' + e.message);
  }
}

/**
 * Staff-only RPC: Returns the read-only Workbook A Projects Directory.
 * RBAC: TA, LabTech, Admin only.
 * @param {{ offset?: number, limit?: number, forceRefresh?: boolean }} [opts]
 * @returns {Object} Result<T>
 */
function apiGetProjectsDirectory(opts) {
  return executeRpc_(() => {
    const { email, roleInfo } = requireStaffAccess_();
    const options = opts && typeof opts === 'object' ? opts : {};
    const forceRefresh = Boolean(options.forceRefresh);
    const cache = CacheService.getScriptCache();

    if (forceRefresh) {
      const throttleKey = PRJDIR_CACHE_PREFIX_ + 'throttle:' + email.toLowerCase();
      if (cache.get(throttleKey)) {
        throw new Error('RATE_LIMITED: Please wait 30 seconds before forcing another Projects Directory refresh.');
      }
      cache.put(throttleKey, '1', PRJDIR_REFRESH_THROTTLE_SEC_);
    }

    let allRows = null;
    let warnings = [];
    let fetchedAt = '';
    let fromCache = false;

    if (!forceRefresh) {
      try {
        const metaRaw = cache.get(PRJDIR_CACHE_PREFIX_ + 'meta');
        if (metaRaw) {
          const meta = JSON.parse(metaRaw);
          if (meta && typeof meta.chunks === 'number') {
            if (meta.chunks === 0) {
              allRows = [];
              warnings = Array.isArray(meta.warnings) ? meta.warnings : [];
              fetchedAt = String(meta.fetchedAt || '');
              fromCache = true;
            } else {
              const chunkKeys = [];
              for (let i = 0; i < meta.chunks; i++) {
                chunkKeys.push(PRJDIR_CACHE_PREFIX_ + 'c' + i);
              }
              const chunkMap = typeof cache.getAll === 'function'
                ? cache.getAll(chunkKeys)
                : chunkKeys.reduce((acc, k) => {
                  acc[k] = cache.get(k);
                  return acc;
                }, {});
              const assembled = [];
              let missingChunk = false;
              for (let i = 0; i < chunkKeys.length; i++) {
                const rawChunk = chunkMap[chunkKeys[i]];
                if (!rawChunk) {
                  missingChunk = true;
                  break;
                }
                const parsedChunk = JSON.parse(rawChunk);
                if (!Array.isArray(parsedChunk)) {
                  missingChunk = true;
                  break;
                }
                for (let j = 0; j < parsedChunk.length; j++) {
                  assembled.push(parsedChunk[j]);
                }
              }
              if (!missingChunk) {
                allRows = assembled;
                warnings = Array.isArray(meta.warnings) ? meta.warnings : [];
                fetchedAt = String(meta.fetchedAt || '');
                fromCache = true;
              }
            }
          }
        }
      } catch (cacheErr) {
        allRows = null;
      }
    }

    if (allRows === null) {
      const table = readProjectsTable_({ includeInactive: true });
      allRows = table.rows.map(sanitizeProjectDirectoryRow_);
      warnings = table.warnings;
      fetchedAt = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
      fromCache = false;

      clearProjectsDirectoryCache_();
      const chunkStrings = buildProjectDirectoryChunks_(allRows);
      const putMap = {};
      chunkStrings.forEach((str, idx) => {
        putMap[PRJDIR_CACHE_PREFIX_ + 'c' + idx] = str;
      });
      putMap[PRJDIR_CACHE_PREFIX_ + 'meta'] = JSON.stringify({
        total: allRows.length,
        chunks: chunkStrings.length,
        fetchedAt: fetchedAt,
        warnings: warnings
      });
      try {
        if (typeof cache.putAll === 'function') {
          cache.putAll(putMap, PRJDIR_CACHE_TTL_SEC_);
        } else {
          Object.keys(putMap).forEach(k => cache.put(k, putMap[k], PRJDIR_CACHE_TTL_SEC_));
        }
      } catch (cachePutErr) {
        Logger.log('[ProjectsDirectory] Cache write warning (degrading gracefully): ' + (cachePutErr && cachePutErr.message ? cachePutErr.message : cachePutErr));
      }
    }

    const total = allRows.length;
    const parsedOffset = parseInt(options.offset, 10);
    const offset = isNaN(parsedOffset) || parsedOffset < 0 ? 0 : parsedOffset;
    const parsedLimit = options.limit !== undefined && options.limit !== null ? parseInt(options.limit, 10) : total;
    const limit = isNaN(parsedLimit) || parsedLimit <= 0 ? (total > 0 ? total : 500) : Math.min(parsedLimit, 5000);
    const rows = allRows.slice(offset, offset + limit);

    recordUsageStat_(
      'PROJECTS_DIRECTORY_VIEW',
      'projectsTab',
      `rows=${total};cache=${fromCache ? 'hit' : 'miss'}`,
      roleInfo.role,
      email
    );

    return {
      data: {
        rows: rows,
        total: total,
        offset: offset,
        limit: limit,
        warnings: warnings,
        fetchedAt: fetchedAt,
        fromCache: fromCache
      }
    };
  });
}
