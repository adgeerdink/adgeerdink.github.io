/**
 * Contact form backend for the website of Ad Geerdink.
 *
 * Based on dwyl/learn-to-send-email-via-google-script-html-no-server, with:
 *  - the recipient read from a Script Property (never from the form or the code),
 *  - server-side spam checks (reCAPTCHA v3, honeypot, fill-in time, lengths, hourly cap),
 *  - a formatted email to Ad with Reply-To set to the sender,
 *  - a short, separate confirmation to the sender (no copy of the message),
 *  - every submission logged in the attached Google Sheet.
 *
 * Setup and deployment: see README.md in this folder.
 *
 * Script Properties (Project Settings > Script Properties):
 *   TO_ADDRESS           required  Ad's address that receives the messages
 *   RECAPTCHA_SECRET     required  reCAPTCHA v3 secret key
 *   RECAPTCHA_MIN_SCORE  optional  0.0-1.0, default 0.5
 *   MAX_PER_HOUR         optional  messages accepted per hour, default 10
 */

const CONFIG = {
  siteName: 'Ad Geerdink',
  sheetName: 'Berichten',
  timeZone: 'Europe/Amsterdam',
  recaptchaAction: 'contact',
  minFillSeconds: 3,
  defaults: { minScore: 0.5, maxPerHour: 10 },
  // Maximum lengths per field (the form uses the same values)
  limits: { naam: 80, email: 254, telefoon: 30, onderwerp: 120, bericht: 5000 },
  // Light, because mail apps handle dark e-mails badly; the accent is that of the website
  colors: {
    text: '#17130f', accent: '#f2a93b', onAccent: '#1a1005', page: '#f5efe4',
    card: '#ffffff', border: '#e3dacb', muted: '#6b6257',
  },
};

const SHEET_HEADERS = ['Tijdstip', 'Naam', 'E-mail', 'Telefoon', 'Onderwerp', 'Bericht',
  'reCAPTCHA-score', 'Status', 'Bevestiging verstuurd'];

/* ------------------------------------------------------------------ */
/* Web app entry points                                               */
/* ------------------------------------------------------------------ */

function doGet() {
  return ContentService.createTextOutput('Contactformulier actief.');
}

function doPost(e) {
  const params = (e && e.parameter) || {};
  const data = readFields_(params);
  const log = { data: data, score: '', status: '', confirmation: '' };
  let response;

  try {
    response = handleSubmission_(params, data, log);
  } catch (error) {
    console.error(error);
    log.status = 'fout: ' + (error && error.message ? error.message : error);
    response = { result: 'error', code: 'server' };
  }

  try {
    logToSheet_(log);
  } catch (error) {
    console.error('Logging to the sheet failed: ' + error);
  }

  return ContentService.createTextOutput(JSON.stringify(response))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------------ */
/* Checks and sending                                                 */
/* ------------------------------------------------------------------ */

function handleSubmission_(params, data, log) {
  const props = PropertiesService.getScriptProperties();
  const toAddress = (props.getProperty('TO_ADDRESS') || '').trim();
  const secret = (props.getProperty('RECAPTCHA_SECRET') || '').trim();
  if (!toAddress || !secret) {
    log.status = 'fout: Script Properties ontbreken (TO_ADDRESS / RECAPTCHA_SECRET)';
    return { result: 'error', code: 'setup' };
  }

  // 1. Honeypot: a hidden field only bots fill in. Pretend success so bots learn nothing.
  if (String(params.website || '').trim() !== '') {
    log.status = 'geblokkeerd: honeypot';
    return { result: 'success' };
  }

  // 2. Filled in implausibly fast (started_at is set by the page when it loads)
  const startedAt = Number(params.started_at);
  if (!startedAt || (Date.now() - startedAt) / 1000 < CONFIG.minFillSeconds) {
    log.status = 'geblokkeerd: te snel ingevuld';
    return { result: 'error', code: 'too_fast' };
  }

  // 3. Required fields, formats and lengths
  const invalid = validate_(data);
  if (invalid.length) {
    log.status = 'geweigerd: ongeldige velden (' + invalid.join(', ') + ')';
    return { result: 'error', code: 'invalid', fields: invalid };
  }

  // 4. reCAPTCHA v3
  const minScore = Number(props.getProperty('RECAPTCHA_MIN_SCORE')) || CONFIG.defaults.minScore;
  const captcha = verifyRecaptcha_(String(params.recaptcha_token || ''), secret);
  log.score = captcha.score;
  if (!captcha.success || captcha.action !== CONFIG.recaptchaAction || captcha.score < minScore) {
    log.status = 'geblokkeerd: reCAPTCHA (' + (captcha.reason || 'score ' + captcha.score) + ')';
    return { result: 'error', code: 'recaptcha' };
  }

  // 5. Hourly cap and Gmail's daily quota (2 recipients per message: Ad + confirmation)
  const maxPerHour = Number(props.getProperty('MAX_PER_HOUR')) || CONFIG.defaults.maxPerHour;
  if (!takeHourlySlot_(maxPerHour)) {
    log.status = 'geweigerd: maximum per uur bereikt';
    return { result: 'error', code: 'limit' };
  }
  if (MailApp.getRemainingDailyQuota() < 2) {
    log.status = 'geweigerd: dagelijks e-mailquotum bereikt';
    return { result: 'error', code: 'limit' };
  }

  // 6. Send
  const now = new Date();
  const mail = buildNotificationEmail_(data, now);
  MailApp.sendEmail({
    to: toAddress,
    replyTo: data.email,                 // a plain "Reply" goes to the sender
    name: oneLine_(data.naam) + ' via website',
    subject: mail.subject,
    htmlBody: mail.html,
    body: mail.text,
  });
  log.status = 'verzonden';

  try {
    const confirmation = buildConfirmationEmail_(data, now);
    MailApp.sendEmail({
      to: data.email,
      name: CONFIG.siteName,
      subject: confirmation.subject,
      htmlBody: confirmation.html,
      body: confirmation.text,
    });
    log.confirmation = 'ja';
  } catch (error) {
    console.error('Confirmation failed: ' + error);
    log.confirmation = 'nee: ' + error;
  }

  return { result: 'success' };
}

function readFields_(params) {
  const field = (name) => String(params[name] || '').trim();
  return {
    naam: oneLine_(field('naam')),
    email: oneLine_(field('email')).toLowerCase(),
    telefoon: oneLine_(field('telefoon')),
    onderwerp: oneLine_(field('onderwerp')),
    bericht: field('bericht').replace(/\r\n?/g, '\n'),
  };
}

function validate_(data) {
  const invalid = [];
  ['naam', 'email', 'onderwerp', 'bericht'].forEach((name) => {
    if (!data[name]) invalid.push(name);
  });
  Object.keys(CONFIG.limits).forEach((name) => {
    if (data[name].length > CONFIG.limits[name] && invalid.indexOf(name) < 0) invalid.push(name);
  });
  if (data.email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(data.email) && invalid.indexOf('email') < 0) {
    invalid.push('email');
  }
  if (data.telefoon && !/^[0-9+()\-.\s]{6,30}$/.test(data.telefoon) && invalid.indexOf('telefoon') < 0) {
    invalid.push('telefoon');
  }
  // No web addresses in the name: it is repeated in the confirmation email
  if (/https?:|www\.|[<>]/i.test(data.naam) && invalid.indexOf('naam') < 0) invalid.push('naam');
  return invalid;
}

function verifyRecaptcha_(token, secret) {
  if (!token) return { success: false, score: 0, reason: 'geen token' };
  const response = UrlFetchApp.fetch('https://www.google.com/recaptcha/api/siteverify', {
    method: 'post',
    payload: { secret: secret, response: token },
    muteHttpExceptions: true,
  });
  let body = {};
  try {
    body = JSON.parse(response.getContentText());
  } catch (error) {
    return { success: false, score: 0, reason: 'onleesbaar antwoord' };
  }
  return {
    success: body.success === true,
    score: typeof body.score === 'number' ? body.score : 0,
    action: body.action,
    reason: body.success ? '' : (body['error-codes'] || []).join(', '),
  };
}

function takeHourlySlot_(maxPerHour) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cache = CacheService.getScriptCache();
    const key = 'sent-' + Utilities.formatDate(new Date(), CONFIG.timeZone, 'yyyyMMddHH');
    const count = Number(cache.get(key) || 0);
    if (count >= maxPerHour) return false;
    cache.put(key, String(count + 1), 3600);
    return true;
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------------ */
/* Google Sheet log                                                    */
/* ------------------------------------------------------------------ */

function logToSheet_(log) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = spreadsheet.getSheetByName(CONFIG.sheetName);
    if (!sheet) {
      sheet = spreadsheet.insertSheet(CONFIG.sheetName);
      sheet.appendRow(SHEET_HEADERS);
      sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    const d = log.data;
    sheet.appendRow([new Date(), d.naam, d.email, d.telefoon, d.onderwerp, d.bericht,
      log.score, log.status, log.confirmation].map(safeCell_));
  } finally {
    lock.releaseLock();
  }
}

// Text starting with = + - @ would be run as a formula in the sheet
function safeCell_(value) {
  if (typeof value === 'string' && /^[=+\-@]/.test(value)) return "'" + value;
  return value;
}

/* ------------------------------------------------------------------ */
/* Email content                                                       */
/* ------------------------------------------------------------------ */

function buildNotificationEmail_(data, now) {
  const c = CONFIG.colors;
  const date = formatDateNl_(now);
  const subject = 'Contactformulier: ' + data.onderwerp;
  const replyLink = 'mailto:' + encodeURIComponent(data.email).replace('%40', '@') +
    '?subject=' + encodeURIComponent('Re: ' + data.onderwerp) +
    '&body=' + encodeURIComponent(replyQuote_(data, date));

  const rows = [
    ['Naam', escapeHtml_(data.naam)],
    ['E-mail', '<a href="mailto:' + escapeHtml_(data.email) + '" style="color:' + c.text + ';text-decoration:underline;text-decoration-color:' + c.accent + ';">' + escapeHtml_(data.email) + '</a>'],
  ];
  if (data.telefoon) {
    rows.push(['Telefoon', '<a href="tel:' + escapeHtml_(data.telefoon.replace(/[^0-9+]/g, '')) + '" style="color:' + c.text + ';text-decoration:underline;text-decoration-color:' + c.accent + ';">' + escapeHtml_(data.telefoon) + '</a>']);
  }
  rows.push(['Onderwerp', escapeHtml_(data.onderwerp)], ['Ontvangen', escapeHtml_(date)]);

  const content =
    '<p style="margin:0 0 20px;font-size:15px;color:' + c.muted + ';">Er is een nieuw bericht verstuurd via het contactformulier op de website.</p>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 24px;">' +
    rows.map((row) =>
      '<tr><td style="padding:8px 12px 8px 0;width:110px;vertical-align:top;font-size:13px;font-weight:600;color:' + c.muted + ';border-bottom:1px solid ' + c.border + ';">' + row[0] + '</td>' +
      '<td style="padding:8px 0;font-size:15px;color:' + c.text + ';border-bottom:1px solid ' + c.border + ';">' + row[1] + '</td></tr>').join('') +
    '</table>' +
    '<div style="margin:0 0 28px;padding:16px 20px;border-left:3px solid ' + c.accent + ';background:' + c.page + ';border-radius:4px;font-size:15px;line-height:1.6;color:' + c.text + ';">' +
    escapeHtml_(data.bericht).replace(/\n/g, '<br>') + '</div>' +
    button_('Beantwoord ' + escapeHtml_(data.naam), replyLink) +
    '<p style="margin:20px 0 0;font-size:13px;color:' + c.muted + ';">Je kunt ook gewoon op <strong>Beantwoorden</strong> klikken: je antwoord gaat dan alleen naar ' + escapeHtml_(data.email) + '.</p>';

  const text = [
    'Nieuw bericht via het contactformulier op de website',
    '',
    'Naam:      ' + data.naam,
    'E-mail:    ' + data.email,
  ].concat(data.telefoon ? ['Telefoon:  ' + data.telefoon] : []).concat([
    'Onderwerp: ' + data.onderwerp,
    'Ontvangen: ' + date,
    '',
    data.bericht,
    '',
    '--',
    'Klik op Beantwoorden: je antwoord gaat alleen naar ' + data.email + '.',
  ]).join('\n');

  return { subject: subject, html: layout_('Nieuw bericht via de website', content), text: text };
}

function buildConfirmationEmail_(data, now) {
  const c = CONFIG.colors;
  const date = formatDateNl_(now);
  const subject = 'Bevestiging: je bericht aan ' + CONFIG.siteName;
  const content =
    '<p style="margin:0 0 16px;font-size:16px;color:' + c.text + ';">Beste ' + escapeHtml_(data.naam) + ',</p>' +
    '<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:' + c.text + ';">Bedankt voor je bericht over <strong>“' + escapeHtml_(data.onderwerp) + '”</strong>. Het is op ' + escapeHtml_(date) + ' goed ontvangen.</p>' +
    '<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:' + c.text + ';">Ad Geerdink neemt zo snel mogelijk persoonlijk contact met je op, vanaf zijn eigen e-mailadres.</p>' +
    '<div style="margin:0 0 20px;padding:14px 18px;background:' + c.page + ';border-radius:4px;font-size:14px;line-height:1.5;color:' + c.text + ';">' +
    '<strong>Let op:</strong> dit is een automatische bevestiging. Op reacties op deze e-mail wordt niet gereageerd.</div>' +
    '<p style="margin:0;font-size:13px;color:' + c.muted + ';">Heb je dit bericht niet zelf verstuurd? Dan kun je deze e-mail negeren.</p>';

  const text = [
    'Beste ' + data.naam + ',',
    '',
    'Bedankt voor je bericht over "' + data.onderwerp + '". Het is op ' + date + ' goed ontvangen.',
    'Ad Geerdink neemt zo snel mogelijk persoonlijk contact met je op, vanaf zijn eigen e-mailadres.',
    '',
    'Let op: dit is een automatische bevestiging. Op reacties op deze e-mail wordt niet gereageerd.',
    '',
    'Heb je dit bericht niet zelf verstuurd? Dan kun je deze e-mail negeren.',
  ].join('\n');

  return { subject: subject, html: layout_('Je bericht is ontvangen', content), text: text };
}

function layout_(title, content) {
  const c = CONFIG.colors;
  const font = "'Helvetica Neue',Helvetica,Arial,sans-serif";
  return '<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;padding:0;background:' + c.page + ';">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + c.page + ';font-family:' + font + ';">' +
    '<tr><td align="center" style="padding:32px 16px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">' +
    '<tr><td style="padding:0 0 16px;font-size:18px;font-weight:700;color:' + c.text + ';">' + escapeHtml_(CONFIG.siteName) + '</td></tr>' +
    '<tr><td style="background:' + c.card + ';border-radius:4px;overflow:hidden;border:1px solid ' + c.border + ';">' +
    '<div style="height:4px;background:' + c.accent + ';"></div>' +
    '<div style="padding:28px 32px 32px;">' +
    '<h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:' + c.text + ';">' + escapeHtml_(title) + '</h1>' +
    content + '</div></td></tr>' +
    '<tr><td style="padding:16px 4px 0;font-size:12px;color:' + c.muted + ';">Verzonden via het contactformulier op de website van ' + escapeHtml_(CONFIG.siteName) + '.</td></tr>' +
    '</table></td></tr></table></body></html>';
}

function button_(label, href) {
  const c = CONFIG.colors;
  return '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:26px;background:' + c.accent + ';">' +
    '<a href="' + escapeHtml_(href) + '" style="display:inline-block;padding:15px 28px;font-size:15px;font-weight:600;color:' + c.onAccent + ';text-decoration:none;border-radius:26px;">' +
    label + '</a></td></tr></table>';
}

// Quoted original for the reply button; kept short because mail apps limit mailto: length
function replyQuote_(data, date) {
  let message = data.bericht;
  if (message.length > 1200) message = message.slice(0, 1200) + ' […]';
  return '\n\n\nOp ' + date + ' schreef ' + data.naam + ':\n' +
    message.split('\n').map((line) => '> ' + line).join('\n');
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function escapeHtml_(value) {
  return String(value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Names and subjects end up in email headers: no line breaks or control characters
function oneLine_(value) {
  return String(value).replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// "dinsdag 2 december 2026 om 14:05" (Utilities.formatDate only knows English names)
function formatDateNl_(date) {
  const days = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
  const months = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli',
    'augustus', 'september', 'oktober', 'november', 'december'];
  const parts = Utilities.formatDate(date, CONFIG.timeZone, 'u|d|M|yyyy|HH:mm').split('|');
  return days[Number(parts[0]) - 1] + ' ' + parts[1] + ' ' + months[Number(parts[2]) - 1] +
    ' ' + parts[3] + ' om ' + parts[4];
}

/* ------------------------------------------------------------------ */
/* Run these from the editor (select the function, then Run)          */
/* ------------------------------------------------------------------ */

/** Lists which Script Properties are set, without showing their values. */
function checkSetup() {
  const props = PropertiesService.getScriptProperties();
  ['TO_ADDRESS', 'RECAPTCHA_SECRET', 'RECAPTCHA_MIN_SCORE', 'MAX_PER_HOUR'].forEach((key) => {
    console.log(key + ': ' + (props.getProperty(key) ? 'ingesteld' : 'niet ingesteld'));
  });
  console.log('Resterend e-mailquotum vandaag: ' + MailApp.getRemainingDailyQuota());
}

/** Sends both emails with sample content to TO_ADDRESS, to check layout and Reply. */
function sendTestEmails() {
  const toAddress = PropertiesService.getScriptProperties().getProperty('TO_ADDRESS');
  if (!toAddress) throw new Error('Stel eerst de Script Property TO_ADDRESS in.');
  const sample = {
    naam: 'Test Afzender', email: toAddress, telefoon: '06 12345678',
    onderwerp: 'Testbericht contactformulier',
    bericht: 'Dit is een testbericht.\nMet een tweede regel om de opmaak te controleren.',
  };
  const now = new Date();
  const mail = buildNotificationEmail_(sample, now);
  MailApp.sendEmail({ to: toAddress, replyTo: sample.email, name: sample.naam + ' via website',
    subject: '[TEST] ' + mail.subject, htmlBody: mail.html, body: mail.text });
  const confirmation = buildConfirmationEmail_(sample, now);
  MailApp.sendEmail({ to: toAddress, name: CONFIG.siteName,
    subject: '[TEST] ' + confirmation.subject, htmlBody: confirmation.html, body: confirmation.text });
  console.log('Twee testmails verstuurd naar TO_ADDRESS.');
}
