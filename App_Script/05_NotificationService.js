/**
 * @file 05_NotificationService.js
 * @purpose Rich-text Gmail Send-As alias delivery, Google Chat card webhooks, clarification & daily digest dispatches.
 * @exports authorizeGmailAliasOnce, testTaltChatWebhookOnce, sendTaltGoogleChatCard_, buildSpaceStatusCardOpts_, buildGChatTestCardOpts_, dispatchBookingDecisionNotification_, dispatchBookingEditDiffEmail_, dispatchBookingEditDiffChat_, dispatchStudentClarificationEmail_, dispatchStudentSubmissionChat_, dispatchLabClassBlockedChat_, sendDailyTaltDigest
 * @dependencies 00_Config.js (ECOSYSTEM_CONFIG, getConfigMap_, getPortalWebAppUrl_), 01_AuthService.js, 02_DatabaseService.js, 04_DocService.js
 * @sheets Backend!Queue, Student!Supervisors
 * @project Lab Oops OS - Project 13: Science Fair Lab Booking & Document Automation System
 */

const PORTAL_SENDER_NAME_ = 'SciFair Lab Booking Portal';

/**
 * Manual Editor utility (uncaught): run once after refreshing the Apps Script Editor tab
 * to trigger OAuth consent for https://mail.google.com/ and confirm configured Gmail aliases.
 */
function authorizeGmailAliasOnce() {
  requireAdminAccess_();
  const aliases = GmailApp.getAliases() || [];
  const cfg = getConfigMap_(true);
  const want = String(cfg.SENDER_ALIAS_EMAIL || ECOSYSTEM_CONFIG.DEFAULT_SENDER_ALIAS || '').trim().toLowerCase();
  const maskedAliases = aliases.map(a => (typeof maskEmailForLog_ === 'function' ? maskEmailForLog_(a) : '[redacted]'));
  const maskedWant = want ? (typeof maskEmailForLog_ === 'function' ? maskEmailForLog_(want) : '[configured]') : '';
  const aliasConfigured = want ? aliases.some(a => String(a || '').trim().toLowerCase() === want) : aliases.length > 0;
  Logger.log('[Auth] Gmail aliases visible to script owner: ' + JSON.stringify(maskedAliases));
  if (want && !aliasConfigured) {
    throw new Error(`Configured sender alias (${maskedWant}) was NOT found in GmailApp.getAliases(). Check Gmail Settings -> Accounts -> Send mail as.`);
  }
  return { ok: true, aliasConfigured: aliasConfigured, maskedAlias: maskedWant || (maskedAliases[0] || ''), aliasCount: aliases.length };
}

function escapeEmailHtml_(val) {
  return String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHrefUrl_(url) {
  const clean = String(url || '').trim();
  return /^https:\/\//i.test(clean) ? escapeEmailHtml_(clean) : '';
}

function wrapHtmlLink_(url, text, style) {
  const safeHref = safeHrefUrl_(url);
  const safeText = escapeEmailHtml_(text);
  if (!safeHref) return safeText;
  const linkStyle = style || 'color:#1155cc;font-weight:700;text-decoration:underline;';
  return `<a href="${safeHref}" style="${linkStyle}">${safeText}</a>`;
}

/**
 * Wraps text in a Google Chat Cards v2 inline hyperlink (<a href="...">Text</a>).
 * Strips inline CSS since Chat Cards v2 ignores style attributes.
 * @param {string} url
 * @param {string} text
 * @returns {string}
 */
function wrapChatLink_(url, text) {
  const safeHref = safeHrefUrl_(url);
  const safeText = escapeEmailHtml_(text);
  return safeHref ? `<a href="${safeHref}">${safeText}</a>` : safeText;
}

function getSafeSheetWebUrl_(propKey) {
  try {
    const id = getScriptProp_(propKey);
    return id ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/edit` : '';
  } catch (e) {
    return '';
  }
}

function buildPortalBookingLink_(portalUrl, bookingId, openDoc) {
  const base = String(portalUrl || '').trim();
  const id = String(bookingId || '').trim();
  if (!base || !id || id.startsWith('BLK-')) return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}bookingId=${encodeURIComponent(id)}${openDoc ? '&openDoc=1' : ''}`;
}

function buildPortalSignature_(portalUrl) {
  return {
    text: `Cheers,\n${PORTAL_SENDER_NAME_}` + (portalUrl ? ` (${portalUrl})` : ''),
    html: `<p style="margin-top:18px;margin-bottom:0;">Cheers,<br>${wrapHtmlLink_(portalUrl, PORTAL_SENDER_NAME_)}</p>`
  };
}

function wrapEmailContainerHtml_(innerHtml) {
  return `<div style="font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.6;color:#1e293b;max-width:680px;">${innerHtml}</div>`;
}

/**
 * Verifies remaining daily MailApp email quota before sending email notifications.
 * Throws MAIL_QUOTA_EXCEEDED when quota is below minRemaining so Outbox jobs retry after reset.
 * @param {number} [minRemaining=1]
 * @returns {number} Remaining quota (or Infinity if unavailable in test stub)
 */
function checkMailAppQuota_(minRemaining) {
  const needed = Math.max(1, Number(minRemaining) || 1);
  if (typeof MailApp !== 'undefined' && typeof MailApp.getRemainingDailyQuota === 'function') {
    const rem = Number(MailApp.getRemainingDailyQuota());
    if (Number.isFinite(rem) && rem < needed) {
      throw new Error(`MAIL_QUOTA_EXCEEDED: Remaining daily email quota (${rem}) is below required (${needed})`);
    }
    return rem;
  }
  return Infinity;
}

/**
 * Checks whether an at-most-once email sent-marker already exists for dedupeKey.
 * @param {string} dedupeKey
 * @returns {boolean}
 */
function hasEmailSentMarker_(dedupeKey) {
  const clean = String(dedupeKey || '').trim();
  if (!clean) return false;
  try {
    const cache = CacheService.getScriptCache();
    if (cache && typeof cache.get === 'function' && cache.get('SENT_MAIL:' + clean)) {
      return true;
    }
  } catch (e) {}
  return false;
}

/**
 * Writes an at-most-once email sent-marker before dispatching an email job.
 * @param {string} dedupeKey
 */
function writeEmailSentMarker_(dedupeKey) {
  const clean = String(dedupeKey || '').trim();
  if (!clean) return;
  try {
    const cache = CacheService.getScriptCache();
    if (cache && typeof cache.put === 'function') {
      cache.put('SENT_MAIL:' + clean, new Date().toISOString(), ECOSYSTEM_CONFIG.CACHE_TTL_SECONDS || 21600);
    }
  } catch (e) {}
}

/**
 * Sends rich-text + plain-text email via verified Gmail Send-As alias (GmailApp),
 * gracefully degrading to MailApp with replyTo if Gmail scope or alias is unavailable.
 * Never filters out the alias itself when it is an intended recipient (e.g., digest -> talt.muids@mahidol.ac.th).
 * @param {Array<string>} recipients
 * @param {string} subject
 * @param {string} plainBody
 * @param {Object} [cfg]
 * @param {string} [htmlBody]
 * @param {{ throwOnError?: boolean }} [opts]
 */
function sendEmailWithAliasFallback_(recipients, subject, plainBody, cfg, htmlBody, opts) {
  const cleanList = [...new Set((recipients || []).map(e => String(e || '').trim()).filter(Boolean))];
  if (cleanList.length === 0) return;

  checkMailAppQuota_(1);

  const conf = cfg || getConfigMap_();
  const alias = String(conf.SENDER_ALIAS_EMAIL || ECOSYSTEM_CONFIG.DEFAULT_SENDER_ALIAS || '').trim();
  const toStr = cleanList.join(',');

  if (alias && typeof GmailApp !== 'undefined' && typeof GmailApp.sendEmail === 'function') {
    try {
      const gmailOpts = {
        from: alias,
        name: PORTAL_SENDER_NAME_,
        replyTo: alias
      };
      if (htmlBody) gmailOpts.htmlBody = htmlBody;
      GmailApp.sendEmail(toStr, subject, plainBody, gmailOpts);
      return;
    } catch (aliasErr) {
      const maskedAliasErr = typeof maskEmailForLog_ === 'function' ? maskEmailForLog_(aliasErr.message) : String(aliasErr.message || '');
      Logger.log('[NotificationService] GmailApp alias send warning (falling back to MailApp): ' + maskedAliasErr);
      try {
        if (typeof recordStat_ === 'function') {
          recordStat_('ALIAS_FALLBACK_USED', 'SYSTEM', 'MailApp fallback: ' + maskedAliasErr);
        }
      } catch (statErr) {}
    }
  }

  try {
    const mailOpts = {
      to: toStr,
      subject: subject,
      body: plainBody,
      name: PORTAL_SENDER_NAME_
    };
    if (htmlBody) mailOpts.htmlBody = htmlBody;
    if (alias) mailOpts.replyTo = alias;
    MailApp.sendEmail(mailOpts);
  } catch (err) {
    const maskedMailErr = typeof maskEmailForLog_ === 'function' ? maskEmailForLog_(err.message) : String(err.message || '');
    Logger.log('[NotificationService] MailApp delivery failed: ' + maskedMailErr);
    if (opts && opts.throwOnError) throw err;
  }
}

/**
 * Matches a supervisor record case-insensitively across either short name or titled display name.
 * @param {string} supervisorLabel
 * @param {Array<Object>} directory
 * @returns {Object|null}
 */
function findSupervisorDirectoryEntry_(supervisorLabel, directory) {
  const target = String(supervisorLabel || '').trim().toLowerCase();
  if (!target || !Array.isArray(directory)) return null;
  const targetCompact = target.replace(/\s+/g, '');
  return directory.find(s => {
    const disp = String(s.displayName || '').toLowerCase();
    const nm = String(s.name || '').toLowerCase();
    return disp === target || nm === target || disp.replace(/\s+/g, '') === targetCompact;
  }) || null;
}

/**
 * Sends a structured Google Chat Card to the configured TALT Space Webhook.
 * Never throws unless opts.throwOnError is true (so transient Chat errors never block bookings).
 * @param {Object} opts
 * @param {Object} [cfg]
 * @returns {Object}
 */
function sendTaltGoogleChatCard_(opts, cfg) {
  const webhookUrl = getTaltChatWebhookUrl_(cfg);
  if (!webhookUrl) {
    Logger.log('[Chat] GCHAT_TALT_WEBHOOK_URL not configured; skipping Chat notification.');
    if (opts && opts.throwOnError && !opts.skipIfUnconfigured) {
      throw new Error('CONFIG_MISSING_PROP:GCHAT_TALT_WEBHOOK_URL (Save the webhook in Stealth Admin Gateway or ScriptProperties first)');
    }
    return { ok: false, skipped: true };
  }
  if (!/^https:\/\/chat\.googleapis\.com\/v1\/spaces\//i.test(webhookUrl)) {
    const badOriginMsg = 'VALIDATION_ERROR: Google Chat webhook URL must start with https://chat.googleapis.com/v1/spaces/';
    Logger.log('[Chat] Blocked Google Chat webhook with disallowed origin.');
    if (opts && opts.throwOnError) throw new Error(badOriginMsg);
    return { ok: false, skipped: true, message: badOriginMsg };
  }
  if (typeof UrlFetchApp === 'undefined' || typeof UrlFetchApp.fetch !== 'function') {
    Logger.log('[Chat] UrlFetchApp unavailable in this runtime.');
    return { ok: false, skipped: true };
  }

  const widgets = [];
  (opts.paragraphs || []).forEach(p => {
    const html = String(p || '').trim();
    if (!html) return;
    widgets.push({ textParagraph: { text: html.slice(0, 2000) } });
  });
  (opts.fields || []).forEach(f => {
    if (!f) return;
    const rawHtml = f.html !== undefined && f.html !== null ? String(f.html).trim() : '';
    const rawText = f.text !== undefined && f.text !== null ? String(f.text).trim() : '';
    const renderedText = rawHtml || (rawText ? escapeEmailHtml_(rawText) : '');
    if (!renderedText) return;
    widgets.push({
      decoratedText: {
        topLabel: String(f.label || '').slice(0, 80),
        text: renderedText.slice(0, 2000),
        wrapText: true
      }
    });
  });

  const actionButtons = [];
  const rawButtons = Array.isArray(opts.buttons) && opts.buttons.length > 0
    ? opts.buttons
    : (opts.portalCardUrl ? [{ label: opts.buttonLabel || 'Open Booking Card', url: opts.portalCardUrl }] : []);

  rawButtons.forEach(b => {
    const cleanUrl = b && b.url ? String(b.url).trim() : '';
    if (/^https:\/\//i.test(cleanUrl)) {
      actionButtons.push({
        text: String(b.label || 'Open Link').slice(0, 40),
        onClick: { openLink: { url: cleanUrl } }
      });
    }
  });

  if (actionButtons.length > 0) {
    widgets.push({ buttonList: { buttons: actionButtons } });
  }

  const payload = {
    cardsV2: [{
      cardId: 'scifair-' + Date.now() + '-' + Math.floor(Math.random() * 10000),
      card: {
        header: {
          title: String(opts.title || PORTAL_SENDER_NAME_).slice(0, 120),
          subtitle: String(opts.subtitle || '').slice(0, 160)
        },
        sections: [{ widgets: widgets }]
      }
    }]
  };

  try {
    const resp = UrlFetchApp.fetch(webhookUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    const code = resp && typeof resp.getResponseCode === 'function' ? resp.getResponseCode() : 200;
    if (code >= 300) {
      const errBody = typeof resp.getContentText === 'function' ? resp.getContentText() : '';
      const msg = `Google Chat webhook HTTP ${code}: ${String(errBody).slice(0, 200)}`;
      Logger.log('[Chat] ' + msg);
      if (opts && opts.throwOnError) throw new Error(msg);
      return { ok: false, code: code, message: msg };
    }
    return { ok: true, code: code };
  } catch (err) {
    const maskedChatErr = typeof maskEmailForLog_ === 'function' ? maskEmailForLog_(err.message) : String(err.message || '');
    Logger.log('[Chat] Webhook delivery warning: ' + maskedChatErr);
    if (opts && opts.throwOnError) throw err;
    return { ok: false, message: err.message };
  }
}

const SPACE_STATUS_PREFIX_MAP_ = {
  SUBMIT: '📥 Booking Submitted',
  APPROVED: '✅ Booking Approved',
  REJECTED: '❌ Booking Declined',
  'NEEDS CLARIFICATION': '❓ Needs Clarification',
  CLARIFY_ANSWERED: '💬 Clarification Answered',
  CANCELLED: '🚫 Booking Cancelled',
  STUDENT_UPDATED: '✏️ Booking Updated',
  STAFF_UPDATED: '🛠️ Booking Updated by Staff',
  BLOCKED: '🔒 Lab Class Blocked'
};

function parseMembersAndSection_(rawMembers, explicitSection) {
  const s = String(rawMembers || '').trim();
  const secExplicit = String(explicitSection || '').trim();
  if (secExplicit) return { members: s || '-', section: secExplicit };
  const m = s.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (m) return { members: m[1].trim() || '-', section: m[2].trim() };
  return { members: s || '-', section: '' };
}

/**
 * Builds the canonical 5-line Google Chat cardsV2 payload options:
 *   Line 1 (Header): [emoticon] [Condition Text]
 *   Line 2: [Group ID]: [Project Title]
 *   Line 3 (smaller gray font): [Members] | [Sections]
 *   Line 4: [Booking Period] | [Booking Date]
 *   Line 5: Button linking to portal review/detail modal (?bookingId=...&openDoc=1)
 * @param {string} statusKey
 * @param {Object} info
 * @param {Object} [cfg]
 * @returns {Object}
 */
function buildSpaceStatusCardOpts_(statusKey, info, cfg) {
  const key = String(statusKey || '').trim().toUpperCase();
  const line1Title = SPACE_STATUS_PREFIX_MAP_[key] || `🔄 ${String(statusKey || 'Status').trim()}`;

  const rawProject = String((info && (info.projectName || info.classTitle)) || '').trim();
  const colonIdx = rawProject.indexOf(':');
  const groupId = colonIdx > 0 ? rawProject.slice(0, colonIdx).trim() : String((info && info.projectId) || '').trim();
  const title = colonIdx > 0 ? rawProject.slice(colonIdx + 1).trim() : rawProject;
  const line2Text = (groupId && title && groupId !== title)
    ? `${groupId}: ${title}`
    : (rawProject || '-');

  const ms = parseMembersAndSection_(info && info.members, info && info.section);
  const line3Text = ms.section ? `${ms.members} | ${ms.section}` : ms.members;

  let periodTxt = String((info && info.period) || '').trim();
  let dateTxt = (info && info.dateStr) ? formatBookingDisplayDate_(info.dateStr) : '';
  if (!periodTxt && Array.isArray(info && info.slots) && info.slots.length > 0) {
    if (info.slots.length === 1) {
      periodTxt = String(info.slots[0].period || '').trim();
      dateTxt = formatBookingDisplayDate_(info.slots[0].date);
    } else {
      periodTxt = `${info.slots.length} Slots`;
      const dates = [...new Set(info.slots.map(s => formatBookingDisplayDate_(s.date)).filter(Boolean))];
      dateTxt = dates.length > 1 ? `${dates[0]} – ${dates[dates.length - 1]}` : (dates[0] || '');
    }
  }
  const line4Text = [periodTxt, dateTxt].filter(Boolean).join(' | ') || '-';

  const resolvedCfg = cfg || getConfigMap_();
  const portalUrl = getPortalWebAppUrl_(resolvedCfg);
  const bookingId = info && info.bookingId ? String(info.bookingId).trim() : '';
  const hasDoc = Boolean(info && info.docUrl && /^https:\/\/docs\.google\.com\//i.test(String(info.docUrl).trim()));
  const reviewLink = (info && info.portalCardUrl)
    || (bookingId ? buildPortalBookingLink_(portalUrl, bookingId, hasDoc) : '')
    || portalUrl;
  const btnLabel = (key === 'SUBMIT' || key === 'CLARIFY_ANSWERED')
    ? 'Open Review Modal'
    : (key === 'BLOCKED' ? 'Open Lab Portal' : 'Open Booking Modal');

  // v3.6.1a T5: Include actor email & formatted Asia/Bangkok timestamp (yyyy-MM-dd HH:mm)
  const actorEmail = String((info && (info.actorEmail || info.reviewerEmail || info.submittedByEmail)) || '').trim();
  const rawTs = (info && (info.actionTimestamp || info.timestamp || info.reviewedAt || info.submittedAt)) || new Date();
  let bkkTimestamp = '';
  try {
    const dt = (rawTs instanceof Date) ? rawTs : new Date(rawTs);
    if (!isNaN(dt.getTime())) {
      bkkTimestamp = Utilities.formatDate(dt, ECOSYSTEM_CONFIG.TIMEZONE || 'Asia/Bangkok', 'yyyy-MM-dd HH:mm');
    } else {
      bkkTimestamp = String(rawTs || '').trim();
    }
  } catch (e) {
    bkkTimestamp = String(rawTs || '').trim();
  }
  const subtitleParts = [];
  if (actorEmail) subtitleParts.push(`By: ${actorEmail}`);
  if (bkkTimestamp) subtitleParts.push(bkkTimestamp);
  const subtitleText = subtitleParts.join(' • ');

  const paragraphs = [
    `<b>${escapeEmailHtml_(line2Text)}</b>`,
    `<font color="#64748b">${escapeEmailHtml_(line3Text)}</font>`,
    escapeEmailHtml_(line4Text)
  ];
  let buttons = reviewLink ? [{ label: btnLabel, url: reviewLink }] : [];

  // v3.6.1a T6: 2-button Google Chat cardsV2 assignment card on APPROVED
  if (key === 'APPROVED' && bookingId && (info && (info.supervisor || info.prepAssignee))) {
    const directory = (typeof readSupervisorsDirectory_ === 'function') ? readSupervisorsDirectory_() : [];
    const supRaw = String((info && info.supervisor) || '').trim();
    const prepRaw = String((info && info.prepAssignee) || supRaw).trim();
    const supEntry = findSupervisorDirectoryEntry_(supRaw, directory);
    const prepEntry = findSupervisorDirectoryEntry_(prepRaw, directory);
    const supLabel = (supEntry && supEntry.displayName) || supRaw || 'Supervisor';
    const prepLabel = (prepEntry && prepEntry.displayName) || prepRaw || supLabel;
    const supMention = (supEntry && supEntry.chatUserId) ? `<users/${supEntry.chatUserId}>` : escapeEmailHtml_(supLabel);
    const prepMention = (prepEntry && prepEntry.chatUserId) ? `<users/${prepEntry.chatUserId}>` : escapeEmailHtml_(prepLabel);

    const tplDefault = `Prep: ${prepMention} | Supervise: ${supMention}`;
    const resolvedAssign = (typeof resolveMessageTemplate_ === 'function')
      ? resolveMessageTemplate_('CHAT_TALT_APPROVED_ASSIGNMENT', {
          prepMention: prepMention,
          superviseMention: supMention,
          prepName: escapeEmailHtml_(prepLabel),
          supervisorName: escapeEmailHtml_(supLabel),
          bookingId: escapeEmailHtml_(bookingId)
        }, { escapeHtml: false })
      : null;
    const assignLine = (resolvedAssign && typeof resolvedAssign === 'object')
      ? String(resolvedAssign.body || '').trim()
      : String(resolvedAssign || '').trim();
    paragraphs.push(assignLine || tplDefault);

    const isSupStaff = !supEntry || ECOSYSTEM_CONFIG.STAFF_ROLES.includes(supEntry.roleNorm);
    if (portalUrl && /^https:\/\//i.test(portalUrl)) {
      const sep = portalUrl.indexOf('?') === -1 ? '?' : '&';
      const prepUrl = `${portalUrl}${sep}bookingId=${encodeURIComponent(bookingId)}&ackRole=prep`;
      const supUrl = `${portalUrl}${sep}bookingId=${encodeURIComponent(bookingId)}&ackRole=supervise`;
      buttons = [
        { label: `I will prep (${prepLabel})`.slice(0, 40), url: prepUrl }
      ];
      if (isSupStaff) {
        buttons.push({ label: `I will supervise (${supLabel})`.slice(0, 40), url: supUrl });
      }
    }
  }

  return {
    title: line1Title,
    subtitle: subtitleText,
    paragraphs: paragraphs,
    buttons: buttons
  };
}

function hasAutoclaveOrIncubatorItems_(equipment, chemicals) {
  const all = (Array.isArray(equipment) ? equipment : []).concat(Array.isArray(chemicals) ? chemicals : []);
  return all.some(it => /\b(autoclave|incubator)\b/i.test(String((it && it.name) || '')));
}

function resolveEmailItemAvailability_(item) {
  const labels = ECOSYSTEM_CONFIG.ITEM_AVAILABILITY_LABELS || {
    BRING_OWN: 'Student must bring their own',
    DECLINED: 'Declined — Student must bring their own',
    APPROVED: 'Lab can provide (Approved)',
    PENDING: 'Requested from lab (Pending TALT review)'
  };
  const isDistilled = item && typeof isDistilledWaterItem_ === 'function' && isDistilledWaterItem_(item.name);
  const app = String((item && item.approval) || '').trim();
  if (isDistilled || !isLabRequest_(item) || app === 'Bring own') {
    return { label: labels.BRING_OWN, isBringOwn: true, isPending: false };
  }
  if (app === 'Declined') {
    return { label: labels.DECLINED, isBringOwn: true, isPending: false };
  }
  if (app === 'Approved') {
    return { label: labels.APPROVED, isBringOwn: false, isPending: false };
  }
  return { label: labels.PENDING, isBringOwn: false, isPending: true };
}

function buildEmailItemsTableHtml_(equipment, chemicals) {
  const rawEq = Array.isArray(equipment) ? equipment : [];
  const rawCh = Array.isArray(chemicals) ? chemicals : [];
  if (rawEq.length === 0 && rawCh.length === 0) return '';
  const eq = typeof sortItemsByInventoryOrder_ === 'function' ? sortItemsByInventoryOrder_(rawEq, 'Equipment') : rawEq;
  const ch = typeof sortItemsByInventoryOrder_ === 'function' ? sortItemsByInventoryOrder_(rawCh, 'Chemical') : rawCh;

  const renderRows = (list, isChem) => list.map(it => {
    const avail = resolveEmailItemAvailability_(it);
    const rowBg = avail.isBringOwn ? '#fce7f3' : '#dcfce7';
    const textColor = avail.isBringOwn ? '#dc2626' : '#15803d';
    const conc = isChem ? formatChemConcDisplay_(it) : '';
    const eqUnit = !isChem && it.unit ? ` ${String(it.unit).trim()}` : '';
    const qtyTxt = isChem
      ? `${it.qty} ${it.unit || ''}${it.state ? ' (' + it.state + (conc ? ', ' + conc : '') + ')' : ''}`
      : (eqUnit ? `${it.qty}${eqUnit}` : `x${it.qty}`);
    const remarkTxt = it.remark ? `<br><span style="color:#475569;font-size:12px;">Note: ${escapeEmailHtml_(it.remark)}</span>` : '';
    return `<tr style="background:${rowBg};">` +
      `<td style="padding:6px 8px;border:1px solid #cbd5e1;"><strong>${escapeEmailHtml_(it.name || '')}</strong> (${escapeEmailHtml_(qtyTxt)})${remarkTxt}</td>` +
      `<td style="padding:6px 8px;border:1px solid #cbd5e1;color:${textColor};font-weight:700;">${escapeEmailHtml_(avail.label)}</td>` +
      `</tr>`;
  }).join('');

  const rowsHtml = renderRows(eq, false) + renderRows(ch, true);
  const fernNote = hasAutoclaveOrIncubatorItems_(eq, ch)
    ? `<p style="background:#fef3c7;border-left:4px solid #d97706;padding:8px 12px;border-radius:4px;margin:10px 0;"><strong>Availability Check:</strong> This booking includes Autoclave / Incubator — please check availability with <strong>Ms. Fern</strong>.</p>`
    : '';

  return `<p style="margin:12px 0 4px 0;"><strong>Requested Equipment &amp; Chemicals:</strong></p>` +
    `<table style="border-collapse:collapse;width:100%;font-size:13px;margin-bottom:8px;">` +
    `<thead><tr style="background:#f1f5f9;"><th style="text-align:left;padding:6px 8px;border:1px solid #cbd5e1;">Item</th><th style="text-align:left;padding:6px 8px;border:1px solid #cbd5e1;">Availability</th></tr></thead>` +
    `<tbody>${rowsHtml}</tbody></table>` + fernNote;
}

function buildEmailItemsPlainText_(equipment, chemicals) {
  const rawEq = Array.isArray(equipment) ? equipment : [];
  const rawCh = Array.isArray(chemicals) ? chemicals : [];
  if (rawEq.length === 0 && rawCh.length === 0) return '';
  const eq = typeof sortItemsByInventoryOrder_ === 'function' ? sortItemsByInventoryOrder_(rawEq, 'Equipment') : rawEq;
  const ch = typeof sortItemsByInventoryOrder_ === 'function' ? sortItemsByInventoryOrder_(rawCh, 'Chemical') : rawCh;
  const lines = ['\nRequested Items:'];
  eq.forEach(it => {
    const avail = resolveEmailItemAvailability_(it);
    const qtyPart = it.unit ? `${it.qty} ${String(it.unit).trim()}` : `x${it.qty}`;
    lines.push(`• ${it.name} ${qtyPart} — ${avail.label}${it.remark ? ' (' + it.remark + ')' : ''}`);
  });
  ch.forEach(it => {
    const avail = resolveEmailItemAvailability_(it);
    lines.push(`• ${it.name} ${it.qty}${it.unit || ''} — ${avail.label}${it.remark ? ' (' + it.remark + ')' : ''}`);
  });
  if (hasAutoclaveOrIncubatorItems_(eq, ch)) {
    lines.push('Note: This booking includes Autoclave / Incubator — please check availability with Ms. Fern.');
  }
  return lines.join('\n') + '\n';
}

/**
 * Shared builder for webhook verification cards (used by Editor test & Stealth Admin Gateway).
 * Demonstrates multiple inline wrapped URLs across different card lines.
 * @param {Object} cfg
 * @param {string} [actorEmail]
 * @param {boolean} [throwOnError]
 * @returns {Object}
 */
function buildGChatTestCardOpts_(cfg, actorEmail, throwOnError) {
  const portalUrl = getPortalWebAppUrl_(cfg);
  const backendSheetUrl = getSafeSheetWebUrl_('BACKEND_SHEET_ID');
  const studentSheetUrl = getSafeSheetWebUrl_('STUDENT_SHEET_ID');
  const workbookLinks = [
    backendSheetUrl ? wrapChatLink_(backendSheetUrl, 'Backend Sheet') : '',
    studentSheetUrl ? wrapChatLink_(studentSheetUrl, 'Student Schedule Sheet') : ''
  ].filter(Boolean).join(' • ');

  const actorDisplay = actorEmail ? resolveActorDisplayName_(actorEmail, readSupervisorsDirectory_(), 'Lab Staff') : '';
  return {
    title: '🧪 SciFair Lab Booking Portal Connected',
    subtitle: `${ECOSYSTEM_CONFIG.APP_VERSION}${actorDisplay ? ' • Triggered by ' + actorDisplay : ' — Webhook Verification'}`,
    fields: [
      {
        label: 'Portal & Channel Routing',
        html: `${wrapChatLink_(portalUrl, PORTAL_SENDER_NAME_)}<br>TALT Email = Daily Digest only • Live events = Google Chat Space`
      },
      {
        label: 'Connected Workbooks',
        html: workbookLinks || 'Configured via ScriptProperties'
      },
      {
        label: 'Timestamp',
        text: Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss')
      }
    ],
    buttons: [
      { label: 'Open Lab Portal', url: portalUrl },
      ...(studentSheetUrl ? [{ label: 'Student Schedule', url: studentSheetUrl }] : [])
    ],
    throwOnError: Boolean(throwOnError)
  };
}

/**
 * Manual Editor utility (uncaught): run once after setting GCHAT_TALT_WEBHOOK_URL
 * to trigger OAuth consent for script.external_request and send a test Card to the TALT Space.
 */
function testTaltChatWebhookOnce() {
  requireStaffAccess_();
  const cfg = getConfigMap_(true);
  return sendTaltGoogleChatCard_(buildGChatTestCardOpts_(cfg, '', true), cfg);
}

/**
 * Posts a concise Google Chat Space message when a student/staff submits a new booking request.
 * @param {Object} info
 */
function dispatchStudentSubmissionChat_(info) {
  const cfg = getConfigMap_();
  const cardOpts = buildSpaceStatusCardOpts_('SUBMIT', info, cfg);
  if (typeof resolveMessageTemplate_ === 'function') {
    const tpl = resolveMessageTemplate_('CHAT_NEW_SUBMISSION', {
      projectName: (info && info.projectName) || '',
      bookingId: (info && info.bookingId) || '',
      date: (info && info.dateStr) || '',
      period: (info && info.period) || ''
    }, { escapeHtml: false });
    if (tpl && tpl.isCustomized) {
      if (tpl.titleOrSubject) cardOpts.title = tpl.titleOrSubject;
      if (tpl.body) cardOpts.paragraphs = [escapeEmailHtml_(tpl.body)].concat(cardOpts.paragraphs || []);
    }
  }
  if (info && info.throwOnError) {
    cardOpts.throwOnError = true;
    cardOpts.skipIfUnconfigured = Boolean(info.skipIfUnconfigured);
  }
  sendTaltGoogleChatCard_(cardOpts, cfg);
}

/**
 * Posts a Google Chat Space Card when Staff blocks out curriculum Lab Class slots.
 * @param {Object} info
 */
function dispatchLabClassBlockedChat_(info) {
  const cfg = getConfigMap_();
  const cardOpts = buildSpaceStatusCardOpts_('BLOCKED', {
    classTitle: info && info.classTitle,
    members: (info && info.labRoom) || 'Lab Class',
    slots: info && info.slots
  }, cfg);
  if (info && info.throwOnError) {
    cardOpts.throwOnError = true;
    cardOpts.skipIfUnconfigured = Boolean(info.skipIfUnconfigured);
  }
  sendTaltGoogleChatCard_(cardOpts, cfg);
}

/**
 * Posts a Google Chat Space Card when a booking is edited.
 * @param {Object} info
 */
function dispatchBookingEditDiffChat_(info) {
  const changes = Array.isArray(info && info.changes) ? info.changes : [];
  if (changes.length === 0) return;
  const cfg = getConfigMap_();
  const statusKey = info.editedBy === 'student' ? 'STUDENT_UPDATED' : 'STAFF_UPDATED';
  const cardOpts = buildSpaceStatusCardOpts_(statusKey, info, cfg);
  if (info && info.throwOnError) {
    cardOpts.throwOnError = true;
    cardOpts.skipIfUnconfigured = Boolean(info.skipIfUnconfigured);
  }
  sendTaltGoogleChatCard_(cardOpts, cfg);
}

/**
 * Posts a Google Chat alert when an Outbox background job exceeds max attempts and becomes DEAD.
 * @param {Object} job
 * @param {string} errMsg
 */
function dispatchOutboxDeadJobAlert_(job, errMsg) {
  const cfg = getConfigMap_();
  const portalUrl = getPortalWebAppUrl_(cfg);
  return sendTaltGoogleChatCard_({
    title: '🚨 Outbox Job Marked DEAD',
    subtitle: `${job.jobType || 'JOB'} • ${job.bookingId || job.jobId || 'Unknown'}`,
    bookingId: job.bookingId || '',
    fields: [
      { label: 'Job ID', text: String(job.jobId || '-') },
      { label: 'Job Type', text: String(job.jobType || '-') },
      { label: 'Booking ID', text: String(job.bookingId || '-') },
      { label: 'Attempts', text: String(job.attempts || 6) },
      { label: 'Last Error', text: String(errMsg || 'Unknown failure').slice(0, 300) }
    ],
    buttons: portalUrl ? [{ label: 'Open Portal', url: portalUrl }] : []
  }, cfg);
}

/**
 * Sends status update emails to student team and non-staff Teacher/HoD supervisor,
 * and posts the status update / cancellation Card to the TALT Google Chat Space.
 * TALT group email is never included here (receives Daily Digest only).
 * @param {Object} info
 */
function dispatchBookingDecisionNotification_(info) {
  const recipients = typeof parseEmailList_ === 'function'
    ? parseEmailList_(info.memberEmails)
    : String(info.memberEmails || '').split(/[,;\n]+/).map(e => e.toLowerCase().trim()).filter(Boolean);
  let supervisorDisplay = String(info.supervisor || '').trim();
  const cfg = getConfigMap_();
  const directory = readSupervisorsDirectory_();

  if (supervisorDisplay) {
    const matchedSup = findSupervisorDirectoryEntry_(supervisorDisplay, directory);
    if (matchedSup) {
      supervisorDisplay = matchedSup.displayName;
      if (!ECOSYSTEM_CONFIG.STAFF_ROLES.includes(matchedSup.roleNorm) && matchedSup.email && !recipients.includes(matchedSup.email)) {
        recipients.push(matchedSup.email);
      }
    }
  }

  const tabTitle = info.tabTitle || formatBookingTabTitle_(info.dateStr, info.period);
  const formattedDate = formatBookingDisplayDate_(info.dateStr);
  const portalUrl = getPortalWebAppUrl_(cfg);
  const portalCardUrl = buildPortalBookingLink_(portalUrl, info.bookingId) || portalUrl || info.docUrl;
  const clarItems = Array.isArray(info.clarificationItems) ? info.clarificationItems : [];
  const clarTextBlock = clarItems.length > 0
    ? '\nClarification Items:\n' + clarItems.map(it => `• ${it.label}: ${it.question}`).join('\n')
    : '';
  const clarChatHtml = clarItems.length > 0
    ? '<br><b>Clarification Items:</b><br>' + clarItems.map(it => `• <b>${escapeEmailHtml_(it.label)}:</b> ${escapeEmailHtml_(it.question)}`).join('<br>')
    : '';

  // Always notify TALT Google Chat Space (cardsV2 5-line template) unless caller dispatches Chat via separate Outbox job
  if (!info.skipChat) {
    const spaceKey = info.cancelledByStudent ? 'CANCELLED' : info.status;
    sendTaltGoogleChatCard_(buildSpaceStatusCardOpts_(spaceKey, info, cfg), cfg);
  }

  if (recipients.length === 0) return;

  const actorDisplay = resolveActorDisplayName_(info.actorEmail, directory, info.cancelledByStudent ? 'Student' : 'Lab Staff');
  const sig = buildPortalSignature_(portalUrl);
  const clarHtmlBlock = clarItems.length > 0
    ? `<p style="margin:10px 0 4px 0;"><strong>Items Needing Clarification:</strong></p><ul style="margin:4px 0 10px 18px;padding:0;">` +
      clarItems.map(it => `<li><strong>${escapeEmailHtml_(it.label)}:</strong> ${escapeEmailHtml_(it.question)}</li>`).join('') + `</ul>`
    : '';

  const sessionText = `${formattedDate} — ${info.period} (${tabTitle})`;
  const tplVars = {
    status: info.status || '',
    projectName: info.projectName || '',
    tabTitle: tabTitle || '',
    actorDisplay: actorDisplay || '',
    sessionText: sessionText,
    labRoom: info.labRoom || 'Pending Assignment',
    supervisor: supervisorDisplay || 'Pending Assignment',
    feedback: info.feedback || 'None'
  };
  const tplKey = info.cancelledByStudent ? 'EMAIL_BOOKING_CANCELLED_BY_STUDENT' : 'EMAIL_BOOKING_DECISION';
  const resolvedPlain = typeof resolveMessageTemplate_ === 'function'
    ? resolveMessageTemplate_(tplKey, tplVars, { escapeHtml: false })
    : null;
  const resolvedHtml = typeof resolveMessageTemplate_ === 'function'
    ? resolveMessageTemplate_(tplKey, tplVars, { escapeHtml: true })
    : null;

  const subject = (resolvedPlain && resolvedPlain.titleOrSubject)
    ? resolvedPlain.titleOrSubject
    : (info.cancelledByStudent
      ? `[SciFairBooking] Booking Cancelled by Student: ${info.projectName} (${tabTitle})`
      : `[SciFairBooking] ${info.status}: ${info.projectName} (${tabTitle})`);
  const statusIntroText = (resolvedPlain && resolvedPlain.body)
    ? resolvedPlain.body
    : (info.cancelledByStudent
      ? `This booking has been cancelled by student (${actorDisplay}) and the lab slot/inventory have been released.`
      : `Your lab booking status is now: ${info.status}`);
  const statusIntroHtml = (resolvedHtml && resolvedHtml.isCustomized && resolvedHtml.body)
    ? resolvedHtml.body
    : (info.cancelledByStudent
      ? `This booking was <strong>CANCELLED</strong> by student (${escapeEmailHtml_(actorDisplay)}) and the slot/inventory have been released.`
      : `Your lab booking status is now: <strong>${escapeEmailHtml_(info.status)}</strong>`);

  const itemsPlainBlock = buildEmailItemsPlainText_(info.equipment, info.chemicals);
  const itemsHtmlBlock = buildEmailItemsTableHtml_(info.equipment, info.chemicals);

  const plainBody = `Hello ${info.projectName},\n\n` +
    `${statusIntroText}\n` +
    `Session: ${sessionText}\n` +
    `Assigned Lab Room: ${info.labRoom || 'Pending Assignment'}\n` +
    `Supervisor: ${supervisorDisplay || 'Pending Assignment'}\n` +
    `Feedback / Notes: ${info.feedback || 'None'}${clarTextBlock}${itemsPlainBlock}\n` +
    (portalCardUrl ? `Booking Card: ${portalCardUrl}\n\n` : '\n') +
    sig.text;

  const docActionHtml = portalCardUrl
    ? `<p style="margin:12px 0;">${wrapHtmlLink_(portalCardUrl, `Open Booking Card (${tabTitle})`)}</p>`
    : '';
  const clarifyHintHtml = info.status === 'NEEDS CLARIFICATION'
    ? `<p style="background:#fffbeb;border-left:4px solid #d97706;padding:8px 12px;border-radius:4px;">Please open ${wrapHtmlLink_(portalCardUrl || portalUrl, PORTAL_SENDER_NAME_)} to submit your clarification answers.</p>`
    : '';

  const htmlBody = wrapEmailContainerHtml_(
    `<p>Hello <strong>${escapeEmailHtml_(info.projectName)}</strong>,</p>` +
    `<p>${statusIntroHtml}</p>` +
    `<p style="margin:6px 0;">` +
    `<strong>Session:</strong> ${wrapHtmlLink_(portalCardUrl, sessionText)}<br>` +
    `<strong>Assigned Lab Room:</strong> ${escapeEmailHtml_(info.labRoom || 'Pending Assignment')}<br>` +
    `<strong>Supervisor:</strong> ${escapeEmailHtml_(supervisorDisplay || 'Pending Assignment')}<br>` +
    `<strong>Feedback / Notes:</strong> ${escapeEmailHtml_(info.feedback || 'None')}` +
    `</p>` +
    clarHtmlBlock +
    itemsHtmlBlock +
    clarifyHintHtml +
    docActionHtml +
    sig.html
  );

  sendEmailWithAliasFallback_(recipients, subject, plainBody, cfg, htmlBody, { throwOnError: Boolean(info && info.throwOnError) });
}

/**
 * Posts booking edit diff to TALT Google Chat Space and emails Student team + non-staff Teacher/HoD supervisor.
 * TALT group email is never included (receives Daily Digest only).
 * @param {Object} info
 */
function dispatchBookingEditDiffEmail_(info) {
  const changes = Array.isArray(info.changes) ? info.changes : [];
  if (changes.length === 0) return;

  const cfg = getConfigMap_();
  const isStudentEdit = info.editedBy === 'student';

  if (!info.skipChat) {
    dispatchBookingEditDiffChat_(info);
  }

  const recipients = typeof parseEmailList_ === 'function'
    ? parseEmailList_(info.memberEmails)
    : String(info.memberEmails || '').split(/[,;\n]+/).map(e => e.toLowerCase().trim()).filter(Boolean);
  const directory = readSupervisorsDirectory_();

  if (info.supervisor) {
    const matchedSup = findSupervisorDirectoryEntry_(info.supervisor, directory);
    if (matchedSup && !ECOSYSTEM_CONFIG.STAFF_ROLES.includes(matchedSup.roleNorm) && matchedSup.email && !recipients.includes(matchedSup.email)) {
      recipients.push(matchedSup.email);
    }
  }
  if (recipients.length === 0) return;

  const dateVal = info.dateStr || info.date || '';
  const tabTitle = info.tabTitle || formatBookingTabTitle_(dateVal, info.period);
  const formattedDate = formatBookingDisplayDate_(dateVal);
  const portalUrl = getPortalWebAppUrl_(cfg);
  const portalCardUrl = buildPortalBookingLink_(portalUrl, info.bookingId) || portalUrl || info.docUrl;
  const sig = buildPortalSignature_(portalUrl);
  const normalizedChanges = changes.map(c => {
    if (typeof c === 'string') {
      return { label: 'Booking Details', fromVal: 'Previous', toVal: c };
    }
    return {
      label: String((c && c.label) || 'Booking Details'),
      fromVal: String((c && c.fromVal !== undefined) ? c.fromVal : 'Previous'),
      toVal: String((c && c.toVal !== undefined) ? c.toVal : 'Updated')
    };
  });
  const diffLines = normalizedChanges
    .map(c => `• ${c.label}:\n   Changed from: ${c.fromVal}\n   Changed to: ${c.toVal}`)
    .join('\n');

  const diffHtml = `<ul style="margin:8px 0 12px 18px;padding:0;">` + normalizedChanges.map(c =>
    `<li style="margin-bottom:6px;"><strong>${escapeEmailHtml_(c.label)}:</strong><br>` +
    `<span style="color:#64748b;">Changed from:</span> ${escapeEmailHtml_(c.fromVal)}<br>` +
    `<span style="color:#0f3d68;font-weight:700;">Changed to:</span> ${escapeEmailHtml_(c.toVal)}</li>`
  ).join('') + `</ul>`;

  const subject = isStudentEdit
    ? `[SciFairBooking] Student Updated Booking: ${info.projectName} (${tabTitle})`
    : `[SciFairBooking] Booking Updated: ${info.projectName} (${tabTitle})`;
  const sessionTitle = `${formattedDate} — ${info.period} | ${tabTitle}`;
  const actorDisplay = resolveActorDisplayName_(info.actorEmail, directory, 'Student');
  const editActorPlain = isStudentEdit
    ? `${actorDisplay} updated details for session`
    : `Lab staff updated details for your session`;
  const editActorHtml = isStudentEdit
    ? `${escapeEmailHtml_(actorDisplay)} updated details for session`
    : `Lab staff updated details for your session`;

  const plainBody = `Hello ${info.projectName},\n\n` +
    `${editActorPlain} (${sessionTitle}):\n\n` +
    `Changed Details:\n${diffLines}\n\n` +
    (portalCardUrl ? `Booking Card: ${portalCardUrl}\n\n` : '\n') +
    sig.text;

  const cardActionHtml = portalCardUrl
    ? `<p style="margin:12px 0;">${wrapHtmlLink_(portalCardUrl, `Open Booking Card (${tabTitle})`)}</p>`
    : '';
  const htmlBody = wrapEmailContainerHtml_(
    `<p>Hello <strong>${escapeEmailHtml_(info.projectName)}</strong>,</p>` +
    `<p>${editActorHtml} (${wrapHtmlLink_(portalCardUrl, sessionTitle)}):</p>` +
    `<p style="margin-bottom:4px;"><strong>Changed Details:</strong></p>` +
    diffHtml +
    cardActionHtml +
    sig.html
  );

  sendEmailWithAliasFallback_(recipients, subject, plainBody, cfg, htmlBody, { throwOnError: Boolean(info && info.throwOnError) });
}

/**
 * Posts student clarification submission to TALT Google Chat Space,
 * and emails only the assigned non-staff Teacher/HoD supervisor (if any).
 * TALT group email is never emailed here (receives Daily Digest only).
 * @param {Object} info
 */
function dispatchStudentClarificationEmail_(info) {
  const cfg = getConfigMap_();
  const directory = readSupervisorsDirectory_();
  const tabTitle = info.tabTitle || formatBookingTabTitle_(info.dateStr, info.period);
  const formattedDate = formatBookingDisplayDate_(info.dateStr);
  const portalUrl = getPortalWebAppUrl_(cfg);
  const portalCardUrl = buildPortalBookingLink_(portalUrl, info.bookingId) || portalUrl || info.docUrl;
  const itemAnswers = Array.isArray(info.itemAnswers) ? info.itemAnswers : [];
  const answersText = itemAnswers.length > 0
    ? itemAnswers.map(a => `• ${a.label}: ${a.answer}`).join('\n')
    : '';
  const summaryNoteText = answersText +
    (info.clarificationNote ? (answersText ? '\n' : '') + `• Note: ${info.clarificationNote}` : '');
  const chatAnswersHtml = itemAnswers.map(a => `• <b>${escapeEmailHtml_(a.label)}:</b> ${escapeEmailHtml_(a.answer)}`)
    .concat(info.clarificationNote ? [`• <b>Note:</b> ${escapeEmailHtml_(info.clarificationNote)}`] : [])
    .join('<br>');
  const sessionText = `${formattedDate} — ${info.period} (${tabTitle})`;

  // Notify TALT Google Chat Space (cardsV2 5-line template) unless caller dispatches Chat via separate Outbox job
  if (!info.skipChat) {
    sendTaltGoogleChatCard_(buildSpaceStatusCardOpts_('CLARIFY_ANSWERED', info, cfg), cfg);
  }

  // Email only assigned non-staff supervisor (Teacher / HoD)
  const recipients = [];
  if (info.supervisor) {
    const sup = findSupervisorDirectoryEntry_(info.supervisor, directory);
    if (sup && !ECOSYSTEM_CONFIG.STAFF_ROLES.includes(sup.roleNorm) && sup.email && !recipients.includes(sup.email)) {
      recipients.push(sup.email);
    }
  }
  if (recipients.length === 0) return;

  const sig = buildPortalSignature_(portalUrl);
  const answersHtmlList = (itemAnswers.length > 0 || info.clarificationNote)
    ? `<ul style="margin:6px 0 12px 18px;padding:0;">` +
      itemAnswers.map(a => `<li><strong>${escapeEmailHtml_(a.label)}:</strong> ${escapeEmailHtml_(a.answer)}</li>`).join('') +
      (info.clarificationNote ? `<li><strong>Note:</strong> ${escapeEmailHtml_(info.clarificationNote)}</li>` : '') +
      `</ul>`
    : `<p>${escapeEmailHtml_(info.clarificationNote || '-')}</p>`;

  const clarActorDisplay = resolveActorDisplayName_(info.actorEmail, directory, 'Student');
  const clarTplVars = {
    projectName: info.projectName || '',
    tabTitle: tabTitle || '',
    actorDisplay: clarActorDisplay || ''
  };
  const resolvedClarPlain = typeof resolveMessageTemplate_ === 'function'
    ? resolveMessageTemplate_('EMAIL_CLARIFICATION_SUBMITTED', clarTplVars, { escapeHtml: false })
    : null;
  const resolvedClarHtml = typeof resolveMessageTemplate_ === 'function'
    ? resolveMessageTemplate_('EMAIL_CLARIFICATION_SUBMITTED', clarTplVars, { escapeHtml: true })
    : null;
  const subject = (resolvedClarPlain && resolvedClarPlain.titleOrSubject)
    ? resolvedClarPlain.titleOrSubject
    : `[SciFairBooking] Clarification Submitted: ${info.projectName} (${tabTitle})`;
  const clarIntroPlain = (resolvedClarPlain && resolvedClarPlain.isCustomized && resolvedClarPlain.body)
    ? resolvedClarPlain.body
    : `${info.projectName} submitted a clarification response and returned this booking to PENDING review.`;
  const clarIntroHtml = (resolvedClarHtml && resolvedClarHtml.isCustomized && resolvedClarHtml.body)
    ? resolvedClarHtml.body
    : `<strong>${escapeEmailHtml_(info.projectName)}</strong> submitted a clarification response and returned this booking to <strong>PENDING</strong> review.`;

  const plainBody = `Hello ${info.supervisor || 'Supervisor'},\n\n` +
    `${clarIntroPlain}\n\n` +
    `Session: ${sessionText}\n` +
    `Submitted by: ${clarActorDisplay}\n` +
    `${summaryNoteText || info.clarificationNote || '-'}\n\n` +
    (portalCardUrl ? `Booking Card: ${portalCardUrl}\n\n` : '\n') +
    sig.text;

  const cardActionHtml = portalCardUrl
    ? `<p style="margin:12px 0;">${wrapHtmlLink_(portalCardUrl, `Open Booking Card (${tabTitle})`)}</p>`
    : '';
  const htmlBody = wrapEmailContainerHtml_(
    `<p>Hello <strong>${escapeEmailHtml_(info.supervisor || 'Supervisor')}</strong>,</p>` +
    `<p>${clarIntroHtml}</p>` +
    `<p style="margin:6px 0;"><strong>Session:</strong> ${wrapHtmlLink_(portalCardUrl, sessionText)}<br>` +
    `<strong>Submitted by:</strong> ${escapeEmailHtml_(clarActorDisplay)}</p>` +
    `<p style="margin-bottom:4px;"><strong>Student Clarification Responses:</strong></p>` +
    answersHtmlList +
    cardActionHtml +
    sig.html
  );

  sendEmailWithAliasFallback_(recipients, subject, plainBody, cfg, htmlBody, { throwOnError: Boolean(info && info.throwOnError) });
}

/**
 * Dispatches an Academic Calendar Impact Notification email (v3.6.0) via Outbox.
 * Uses MessageTemplates key EMAIL_CALENDAR_IMPACT_NOTICE and alias sender fallback.
 * @param {Object} info
 */
function dispatchCalendarImpactEmail_(info) {
  const cfg = getConfigMap_();
  const portalUrl = getPortalWebAppUrl_(cfg);
  const sig = buildPortalSignature_(portalUrl);
  const directory = readSupervisorsDirectory_();

  const recipientSet = new Set();
  String(info.memberEmails || '')
    .split(/[,;\n]/)
    .map(e => e.trim().toLowerCase())
    .filter(e => e && e.includes('@'))
    .forEach(e => recipientSet.add(e));

  const supEntry = findSupervisorDirectoryEntry_(info.supervisor, directory);
  if (supEntry && supEntry.email) recipientSet.add(supEntry.email.toLowerCase());
  const teacherEntry = findSupervisorDirectoryEntry_(info.teacher, directory);
  if (teacherEntry && teacherEntry.email) recipientSet.add(teacherEntry.email.toLowerCase());

  if (recipientSet.size === 0) {
    const fallbackAlias = String(cfg.SENDER_ALIAS_EMAIL || ECOSYSTEM_CONFIG.DEFAULT_SENDER_ALIAS || '').trim().toLowerCase();
    if (fallbackAlias) recipientSet.add(fallbackAlias);
  }
  const recipients = Array.from(recipientSet);
  if (recipients.length === 0) return;

  const tpl = (typeof resolveMessageTemplate_ === 'function')
    ? resolveMessageTemplate_('EMAIL_CALENDAR_IMPACT_NOTICE', {
        bookingId: info.bookingId || '',
        projectName: info.projectName || '',
        date: info.dateStr || '',
        period: info.period || '',
        impactReason: info.impactReason || 'Academic calendar schedule changed',
        labRoom: info.labRoom || 'TBD',
        supervisor: info.supervisor || 'TALT'
      })
    : {
        titleOrSubject: `[SciFairBooking] Schedule Update Impact: ${info.projectName || ''} (${info.dateStr || ''} ${info.period || ''})`,
        body: `An academic calendar update affects your booking ${info.bookingId || ''} (${info.dateStr || ''} ${info.period || ''}): ${info.impactReason || 'Academic calendar schedule changed'}.`
      };

  const portalCardUrl = buildPortalBookingLink_(portalUrl, info.bookingId, false);
  const plainBody =
    `${tpl.body}\n\n` +
    `Project: ${info.projectName || ''}\n` +
    `Session: ${info.dateStr || ''} ${info.period || ''} (${info.labRoom || 'TBD'})\n` +
    (portalCardUrl ? `Booking Card: ${portalCardUrl}\n\n` : '\n') +
    sig.text;

  const htmlBody = wrapEmailContainerHtml_(
    `<p>${escapeEmailHtml_(tpl.body)}</p>` +
    `<p style="margin:6px 0;"><strong>Project:</strong> ${escapeEmailHtml_(info.projectName || '')}<br>` +
    `<strong>Session:</strong> ${escapeEmailHtml_((info.dateStr || '') + ' ' + (info.period || ''))} (${escapeEmailHtml_(info.labRoom || 'TBD')})</p>` +
    (portalCardUrl ? `<p style="margin:12px 0;">${wrapHtmlLink_(portalCardUrl, 'Open Lab Booking Portal')}</p>` : '') +
    sig.html
  );

  sendEmailWithAliasFallback_(recipients, tpl.titleOrSubject, plainBody, cfg, htmlBody, { throwOnError: Boolean(info && info.throwOnError) });
}

/**
 * Resolves the current hour (0-23) in Asia/Bangkok timezone safely across GAS and Node test mocks.
 * @returns {number}
 */
function getBangkokHourNow_() {
  try {
    const hh = String(Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'HH') || '').trim();
    if (/^\d{1,2}$/.test(hh)) return Number(hh);
    const hm = /\b(\d{2}):\d{2}/.exec(hh);
    if (hm) return Number(hm[1]);
  } catch (e) {}
  return (new Date().getUTCHours() + 7) % 24;
}

/**
 * Daily 6:45 AM Morning Digest (Time-Driven Trigger Entry Point)
 * Sends strictly to Config!SENDER_ALIAS_EMAIL (talt.muids@mahidol.ac.th) on school days (Day A–E).
 * Enforces caller guard, Asia/Bangkok 06:00-09:59 window (unless Staff/Admin passes { force: true }),
 * ScriptCache spam throttle, once-per-day DIGEST_LAST_SENT_DATE dedupe, and ScriptLock concurrency protection.
 * @param {{ force?: boolean }} [opts]
 */
function sendDailyTaltDigest(opts) {
  const caller = requireTriggerOrStaffCaller_(opts);
  const requestedForce = Boolean(opts && typeof opts === 'object' && opts.force === true);
  if (requestedForce && (!caller || !caller.isStaff || !caller.actorEmail)) {
    throw new Error('AUTH_DENIED: force option on sendDailyTaltDigest is restricted to verified Staff/Admin callers');
  }
  const todayStr = Utilities.formatDate(new Date(), ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const cache = CacheService.getScriptCache();
  const props = PropertiesService.getScriptProperties();
  if (cache.get('DIGEST_LAST_SENT_DATE') === todayStr || props.getProperty('DIGEST_LAST_SENT_DATE') === todayStr) {
    Logger.log(`[Digest] Daily digest already sent for ${todayStr}. Duplicate execution skipped.`);
    return { ok: true, skipped: true, reason: 'ALREADY_SENT_TODAY' };
  }

  const forceWindow = Boolean(requestedForce && caller && caller.isStaff && caller.actorEmail);
  const bkkHour = getBangkokHourNow_();
  if (!forceWindow && (bkkHour < 6 || bkkHour > 9)) {
    Logger.log(`[Digest] Outside Asia/Bangkok morning window (06:00-09:59, hour=${bkkHour}). Skipped.`);
    return { ok: true, skipped: true, reason: 'OUTSIDE_MORNING_WINDOW' };
  }

  if (cache.get('THROTTLE_DAILY_DIGEST')) {
    return { ok: true, skipped: true, throttled: true, reason: 'THROTTLED' };
  }
  try { cache.put('THROTTLE_DAILY_DIGEST', '1', 30); } catch (e) {}

  try {
    expireStaleClarificationRows_(getBackendSS_(), todayStr);
  } catch (expErr) {
    Logger.log('[Digest] Auto-expire warning: ' + expErr.message);
  }

  return withScriptLock_(15000, () => {
    if (cache.get('DIGEST_LAST_SENT_DATE') === todayStr || props.getProperty('DIGEST_LAST_SENT_DATE') === todayStr) {
      Logger.log(`[Digest] Daily digest already sent for ${todayStr}. Duplicate execution skipped.`);
      return { ok: true, skipped: true, reason: 'ALREADY_SENT_TODAY' };
    }

    const cfg = getConfigMap_();
    if (cfg.DAILY_DIGEST_ENABLED === false) {
      Logger.log('[Digest] Daily digest disabled in Config.');
      return;
    }

    const studentSS = getStudentSS_();
    const schedSheet = studentSS.getSheetByName('Schedule');
    if (!schedSheet) return;

    const todayDisplay = formatBookingDisplayDate_(todayStr);
    const schedData = schedSheet.getDataRange().getValues().slice(1);

    const todayRows = schedData.filter(r => {
      const d = r[0] instanceof Date ? Utilities.formatDate(r[0], ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd') : String(r[0] || '').trim();
      return d === todayStr;
    });

    if (todayRows.length === 0) {
      Logger.log(`[Digest] ${todayStr} is not found in Schedule. Digest skipped.`);
      return;
    }

    const dayType = String(todayRows[0][1] || '').toUpperCase().trim();
    const validDayTypes = ['A', 'B', 'C', 'D', 'E'];

    if (!validDayTypes.includes(dayType)) {
      Logger.log(`[Digest] ${todayStr} is Day Type "${dayType}" (Not Day A–E). Digest skipped.`);
      return;
    }

    const directory = readSupervisorsDirectory_();
    const aliasEmail = String(cfg.SENDER_ALIAS_EMAIL || ECOSYSTEM_CONFIG.DEFAULT_SENDER_ALIAS || '').trim();
    const recipients = aliasEmail ? [aliasEmail] : [];
    if (recipients.length === 0) {
      directory.forEach(entry => {
        if (ECOSYSTEM_CONFIG.STAFF_ROLES.includes(entry.roleNorm) && entry.email && !recipients.includes(entry.email)) {
          recipients.push(entry.email);
        }
      });
    }
    if (recipients.length === 0) return;

    const backendSS = getBackendSS_();
    const queueSheet = backendSS.getSheetByName('Queue');
    const queueData = queueSheet ? queueSheet.getDataRange().getValues().slice(1) : [];

    const todayBookings = [];
    const pendingOtherDays = [];

    queueData.forEach(r => {
      const bId = String(r[QUEUE_COL.IDX.BOOKING_ID] || '').trim();
      const rawDate = r[QUEUE_COL.IDX.DATE];
      const rDate = rawDate instanceof Date ? Utilities.formatDate(rawDate, ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd') : String(rawDate || '').trim();
      const status = String(r[QUEUE_COL.IDX.APPROVAL_STATUS] || '').trim();
      if (bId.startsWith('BLK-') || status === 'UNAVAILABLE (Lab Class)') return;

      if (rDate === todayStr && status === 'APPROVED') {
        todayBookings.push(r);
      } else if (status === 'PENDING' || status === 'NEEDS CLARIFICATION') {
        if (status === 'PENDING' && rDate && rDate < todayStr) return;
        pendingOtherDays.push(r);
      }
    });

    if (todayBookings.length === 0 && pendingOtherDays.length === 0) return;

    const portalUrl = getPortalWebAppUrl_(cfg);
    const sig = buildPortalSignature_(portalUrl);

    let plainBody = `Hi us,\n\nToday's Science Fair Lab(s) ${todayDisplay} (Day ${dayType}):\n\n`;
    let htmlBody = `<p>Hi us,</p><p><strong>Today's Science Fair Lab(s) ${escapeEmailHtml_(todayDisplay)} (Day ${escapeEmailHtml_(dayType)}):</strong></p>`;

    plainBody += `=== TODAY'S SCHEDULED SESSIONS (${todayBookings.length}) ===\n`;
    htmlBody += `<p style="margin-bottom:6px;font-weight:700;color:#0f3d68;">=== TODAY'S SCHEDULED SESSIONS (${todayBookings.length}) ===</p>`;

    if (todayBookings.length === 0) {
      plainBody += `• No approved sessions scheduled today.\n`;
      htmlBody += `<p style="margin:4px 0 12px 12px;color:#64748b;">• No approved sessions scheduled today.</p>`;
    } else {
      todayBookings.forEach(b => {
        let eq = 'None';
        let ch = 'None';
        try { eq = JSON.parse(b[QUEUE_COL.IDX.EQUIPMENT_JSON] || '[]').map(e => `${e.name} (${e.qty})`).join(', ') || 'None'; } catch (e) {}
        try { ch = JSON.parse(b[QUEUE_COL.IDX.CHEMICALS_JSON] || '[]').map(c => `${c.name} (${c.qty}${c.unit || ''})`).join(', ') || 'None'; } catch (e) {}
        const supRaw = b[QUEUE_COL.IDX.ASSIGNED_SUPERVISOR];
        const supMatch = findSupervisorDirectoryEntry_(supRaw, directory);
        const supLabel = supMatch ? supMatch.displayName : (supRaw || 'TBD');
        const lineText = `• [${b[QUEUE_COL.IDX.PERIOD]}] ${b[QUEUE_COL.IDX.PROJECT_NAME]} | Room: ${b[QUEUE_COL.IDX.LAB_ROOM] || 'TBD'} | Supervisor: ${supLabel}`;
        const subText = `Equipment: ${eq} | Chemicals: ${ch}`;

        plainBody += `${lineText}\n  ${subText}\n`;
        const cardLink = buildPortalBookingLink_(portalUrl, b[QUEUE_COL.IDX.BOOKING_ID]) || b[QUEUE_COL.IDX.BOOKING_TAB_URL];
        htmlBody += `<div style="margin:6px 0 10px 8px;">` +
          `<div>${wrapHtmlLink_(cardLink, lineText)}</div>` +
          `<div style="margin-left:14px;color:#475569;font-size:13px;">${escapeEmailHtml_(subText)}</div>` +
          `</div>`;
      });
    }

    plainBody += `\n=== PENDING / AWAITING REVIEW (${pendingOtherDays.length}) ===\n`;
    htmlBody += `<p style="margin:14px 0 6px 0;font-weight:700;color:#9a3412;">=== PENDING / AWAITING REVIEW (${pendingOtherDays.length}) ===</p>`;

    if (pendingOtherDays.length === 0) {
      plainBody += `• All booking requests are up to date!\n`;
      htmlBody += `<p style="margin:4px 0 12px 12px;color:#64748b;">• All booking requests are up to date!</p>`;
    } else {
      pendingOtherDays.forEach(p => {
        const rawPDate = p[QUEUE_COL.IDX.DATE];
        const pDate = rawPDate instanceof Date ? Utilities.formatDate(rawPDate, ECOSYSTEM_CONFIG.TIMEZONE, 'yyyy-MM-dd') : String(rawPDate || '').trim();
        const pendingLine = `• ${formatBookingDisplayDate_(pDate)} [${p[QUEUE_COL.IDX.PERIOD]}] — ${p[QUEUE_COL.IDX.PROJECT_NAME]} (${p[QUEUE_COL.IDX.APPROVAL_STATUS]})`;
        plainBody += `${pendingLine}\n`;
        const pendingCardLink = buildPortalBookingLink_(portalUrl, p[QUEUE_COL.IDX.BOOKING_ID]) || p[QUEUE_COL.IDX.BOOKING_TAB_URL];
        htmlBody += `<div style="margin:4px 0 6px 8px;">${wrapHtmlLink_(pendingCardLink, pendingLine)}</div>`;
      });
    }

    plainBody += `\n${sig.text}`;
    htmlBody += sig.html;

    sendEmailWithAliasFallback_(
      recipients,
      `[SciFairBooking] Daily Lab Digest: ${todayDisplay} (Day ${dayType}) — ${todayBookings.length} Today, ${pendingOtherDays.length} Pending`,
      plainBody,
      cfg,
      wrapEmailContainerHtml_(htmlBody),
      { throwOnError: true }
    );

    try {
      cache.put('DIGEST_LAST_SENT_DATE', todayStr, 21600);
    } catch (e) {}
    try {
      if (typeof props.setProperty === 'function') {
        props.setProperty('DIGEST_LAST_SENT_DATE', todayStr);
      } else if (typeof props.setProperties === 'function') {
        props.setProperties({ DIGEST_LAST_SENT_DATE: todayStr }, false);
      }
    } catch (e) {}
    return { ok: true, sent: true };
  });
}
