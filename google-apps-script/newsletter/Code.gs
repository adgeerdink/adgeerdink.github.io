/**
 * Newsletter for the website of Ad Geerdink.
 *
 * - Sign-up form on the website -> confirmation email (double opt-in) -> subscriber.
 * - Every hour the script reads the website's RSS feed. A new story is mailed to
 *   all subscribers, spread over several days when Gmail's daily limit is reached.
 * - Every email has a link to unsubscribe, which erases the address.
 *
 * Runs in its own Google Sheet, separate from the contact form. Setup: README.md.
 *
 * Script Properties (Project Settings > Script Properties):
 *   WEB_APP_URL          required  URL of this web app, ends in /exec
 *   FEED_URL             required  https://adgeerdink.nl/feed.xml
 *   RECAPTCHA_SECRET     required  the same secret key as for the contact form
 *   RECAPTCHA_MIN_SCORE  optional  0.0-1.0, default 0.5
 *   MAX_PER_HOUR         optional  sign-ups accepted per hour, default 20
 */

const CONFIG = {
  siteName: 'Ad Geerdink',
  timeZone: 'Europe/Amsterdam',
  recaptchaAction: 'newsletter',
  minFillSeconds: 2,
  defaults: { minScore: 0.5, maxPerHour: 20 },
  // Gmail allows about 100 recipients a day for the whole account. This many are
  // left for the contact form and for confirmation emails.
  reservedQuota: 25,
  // Sign-ups that are not confirmed are erased after this many days
  pendingDays: 7,
  // Light, because mail apps handle dark e-mails badly; the accent is that of the website
  colors: { text: '#17130f', accent: '#f2a93b', onAccent: '#1a1005', page: '#f5efe4', card: '#ffffff', border: '#e3dacb', muted: '#6b6257' },
};

const SUBSCRIBERS = { name: 'Abonnees', headers: ['E-mail', 'Status', 'Code', 'Aangemeld', 'Bevestigd', 'Laatste verhaal'] };
const STORIES = { name: 'Verhalen', headers: ['Adres', 'Titel', 'Gevonden', 'Status', 'Verstuurd aan'] };
const COL = { email: 0, status: 1, token: 2, requested: 3, confirmed: 4, last: 5 };
const PENDING = 'wacht op bevestiging';
const ACTIVE = 'actief';

/* ------------------------------------------------------------------ */
/* Web app                                                             */
/* ------------------------------------------------------------------ */

/**
 * Links in emails open a page with a button. The button does the work, not the
 * link itself: mail scanners open links on their own and would otherwise confirm
 * or unsubscribe people.
 */
function doGet(e) {
  const params = (e && e.parameter) || {};
  if (params.actie === 'bevestig') {
    return page_('Inschrijving bevestigen', 'Wil je een e-mail krijgen zodra er een nieuw verhaal op de website staat?', params, 'Ja, schrijf me in');
  }
  if (params.actie === 'afmelden') {
    return page_('Afmelden', 'Wil je geen e-mails meer ontvangen? Je e-mailadres wordt dan gewist.', params, 'Meld me af');
  }
  return ContentService.createTextOutput('Nieuwsbrief actief.');
}

function doPost(e) {
  const params = (e && e.parameter) || {};
  if (params.actie === 'bevestig') return confirm_(params.code);
  if (params.actie === 'afmelden') return unsubscribe_(params.code);

  let response;
  try {
    response = signUp_(params);
  } catch (error) {
    console.error(error);
    response = { result: 'error', code: 'server' };
  }
  return ContentService.createTextOutput(JSON.stringify(response)).setMimeType(ContentService.MimeType.JSON);
}

function signUp_(params) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('RECAPTCHA_SECRET');
  if (!secret || !props.getProperty('WEB_APP_URL')) return { result: 'error', code: 'setup' };

  // Honeypot: only bots fill this in. Pretend it worked.
  if (String(params.website || '').trim() !== '') return { result: 'success' };
  const startedAt = Number(params.started_at);
  if (!startedAt || (Date.now() - startedAt) / 1000 < CONFIG.minFillSeconds) return { result: 'error', code: 'too_fast' };

  const email = String(params.email || '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/.test(email)) {
    return { result: 'error', code: 'invalid', fields: ['email'] };
  }
  if (!recaptchaOk_(String(params.recaptcha_token || ''), secret, Number(props.getProperty('RECAPTCHA_MIN_SCORE')) || CONFIG.defaults.minScore)) {
    return { result: 'error', code: 'recaptcha' };
  }
  if (!takeHourlySlot_(Number(props.getProperty('MAX_PER_HOUR')) || CONFIG.defaults.maxPerHour) || MailApp.getRemainingDailyQuota() < 1) {
    return { result: 'error', code: 'limit' };
  }

  // The answer is the same whether or not the address is already known, so the
  // form can't be used to find out who is subscribed.
  const token = withLock_(() => {
    const sheet = sheet_(SUBSCRIBERS);
    const row = findRow_(sheet, COL.email, email);
    if (row && row.values[COL.status] === ACTIVE) return null;
    if (row) {
      // One reminder a day at most, so nobody can be flooded with confirmations
      if (Date.now() - new Date(row.values[COL.requested]).getTime() < 24 * 3600 * 1000) return null;
      sheet.getRange(row.number, COL.requested + 1).setValue(new Date());
      return row.values[COL.token];
    }
    const code = newToken_();
    sheet.appendRow([safeCell_(email), PENDING, code, new Date(), '', '']);
    return code;
  });
  if (token) {
    const mail = confirmationEmail_(link_('bevestig', token));
    MailApp.sendEmail({ to: email, name: CONFIG.siteName, subject: mail.subject, htmlBody: mail.html, body: mail.text });
  }
  return { result: 'success' };
}

function confirm_(token) {
  const done = withLock_(() => {
    const sheet = sheet_(SUBSCRIBERS);
    const row = findToken_(sheet, token);
    if (!row) return false;
    if (row.values[COL.status] !== ACTIVE) {
      sheet.getRange(row.number, COL.status + 1).setValue(ACTIVE);
      sheet.getRange(row.number, COL.confirmed + 1).setValue(new Date());
    }
    return true;
  });
  return done
    ? page_('Je bent ingeschreven', 'Vanaf nu krijg je een e-mail zodra er een nieuw verhaal staat. Leuk dat je meeleest!')
    : page_('Deze link werkt niet meer', 'Schrijf je opnieuw in via de website.');
}

function unsubscribe_(token) {
  withLock_(() => {
    const sheet = sheet_(SUBSCRIBERS);
    const row = findToken_(sheet, token);
    if (row) sheet.deleteRow(row.number);
  });
  return page_('Je bent afgemeld', 'Je e-mailadres is gewist. Je krijgt geen e-mails meer.');
}

/* ------------------------------------------------------------------ */
/* Every hour: look for a new story and mail it                        */
/* ------------------------------------------------------------------ */

function hourly() {
  cleanUp_();
  registerStories_(readFeed_());
  sendNext_();
}

/** Adds unknown stories. On the very first run everything present counts as sent. */
function registerStories_(stories) {
  withLock_(() => {
    const sheet = sheet_(STORIES);
    const known = rows_(sheet).map((row) => row.values[0]);
    const firstRun = known.length === 0 && !PropertiesService.getScriptProperties().getProperty('STARTED');
    stories.slice().reverse().forEach((story) => {
      if (known.indexOf(story.link) < 0) {
        sheet.appendRow([safeCell_(story.link), safeCell_(story.title), new Date(), firstRun ? 'overgeslagen (stond er al)' : 'bezig', 0]);
      }
    });
    PropertiesService.getScriptProperties().setProperty('STARTED', 'ja');
  });
}

/** Mails the oldest unfinished story to subscribers who don't have it yet. */
function sendNext_() {
  const story = rows_(sheet_(STORIES)).filter((row) => row.values[3] === 'bezig')[0];
  if (!story) return;
  const link = story.values[0];
  const details = readFeed_().filter((item) => item.link === link)[0];
  if (!details) {
    // Withdrawn from the website before everyone had it
    sheet_(STORIES).getRange(story.number, 4).setValue('gestopt (staat niet meer op de site)');
    return;
  }

  const sheet = sheet_(SUBSCRIBERS);
  const waiting = rows_(sheet).filter((row) => row.values[COL.status] === ACTIVE && row.values[COL.last] !== link);
  const room = Math.max(0, MailApp.getRemainingDailyQuota() - CONFIG.reservedQuota);
  let sent = 0;
  waiting.slice(0, room).forEach((row) => {
    const mail = storyEmail_(details, link_('afmelden', row.values[COL.token]));
    try {
      MailApp.sendEmail({ to: row.values[COL.email], name: CONFIG.siteName, subject: mail.subject, htmlBody: mail.html, body: mail.text });
      sent++;
    } catch (error) {
      console.error('Not sent: ' + error);
    }
    // Rows can move when someone unsubscribes meanwhile, so look the row up again
    withLock_(() => {
      const now = findToken_(sheet, row.values[COL.token]);
      if (now) sheet.getRange(now.number, COL.last + 1).setValue(link);
    });
  });
  sheet_(STORIES).getRange(story.number, 5).setValue(Number(story.values[4] || 0) + sent);
  if (waiting.length <= room) sheet_(STORIES).getRange(story.number, 4).setValue('klaar');
}

/** Erases sign-ups that were never confirmed. */
function cleanUp_() {
  withLock_(() => {
    const sheet = sheet_(SUBSCRIBERS);
    const limit = Date.now() - CONFIG.pendingDays * 24 * 3600 * 1000;
    rows_(sheet).reverse().forEach((row) => {
      if (row.values[COL.status] === PENDING && new Date(row.values[COL.requested]).getTime() < limit) sheet.deleteRow(row.number);
    });
  });
}

function readFeed_() {
  const url = PropertiesService.getScriptProperties().getProperty('FEED_URL');
  const response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (response.getResponseCode() === 404) return [];     // no stories on the site yet
  if (response.getResponseCode() !== 200) throw new Error('Feed not readable: ' + response.getResponseCode());
  const items = XmlService.parse(response.getContentText()).getRootElement().getChild('channel').getChildren('item');
  return items.map((item) => ({
    title: item.getChildText('title'),
    link: item.getChildText('link'),
    description: item.getChildText('description') || '',
    image: item.getChildText('image') || '',
  }));
}

/* ------------------------------------------------------------------ */
/* Emails and pages                                                    */
/* ------------------------------------------------------------------ */

function confirmationEmail_(url) {
  const c = CONFIG.colors;
  return {
    subject: 'Bevestig je inschrijving voor de verhalen van ' + CONFIG.siteName,
    html: layout_('Nog één klik', paragraph_('Leuk dat je wilt meelezen! Bevestig hieronder dat dit e-mailadres van jou is. Daarna krijg je een e-mail zodra er een nieuw verhaal op de website staat.') +
      button_('Bevestig mijn inschrijving', url) +
      '<p style="margin:24px 0 0;font-size:13px;color:' + c.muted + ';">Heb je je niet ingeschreven? Dan hoef je niets te doen. Je e-mailadres wordt na ' + CONFIG.pendingDays + ' dagen gewist.</p>', ''),
    text: 'Leuk dat je wilt meelezen!\n\nBevestig je inschrijving via deze link:\n' + url +
      '\n\nHeb je je niet ingeschreven? Dan hoef je niets te doen. Je e-mailadres wordt na ' + CONFIG.pendingDays + ' dagen gewist.',
  };
}

function storyEmail_(story, unsubscribeUrl) {
  const c = CONFIG.colors;
  const image = /^https:\/\//.test(story.image)
    ? '<a href="' + escapeHtml_(story.link) + '"><img src="' + escapeHtml_(story.image) + '" alt="" width="534" style="display:block;width:100%;height:auto;margin:0 0 24px;border:0;border-radius:26px;"></a>' : '';
  return {
    subject: oneLine_(story.title),
    html: layout_(story.title, image + paragraph_(story.description) + button_('Lees het verhaal', story.link),
      'Je krijgt deze e-mail omdat je je hebt ingeschreven op de website. <a href="' + escapeHtml_(unsubscribeUrl) + '" style="color:' + c.muted + ';">Afmelden</a>'),
    text: story.title + '\n\n' + story.description + '\n\nLees het verhaal: ' + story.link + '\n\n--\nAfmelden: ' + unsubscribeUrl,
  };
}

function paragraph_(text) {
  return '<p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:' + CONFIG.colors.text + ';">' + escapeHtml_(text) + '</p>';
}

function button_(label, href) {
  return '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:26px;background:' + CONFIG.colors.accent + ';">' +
    '<a href="' + escapeHtml_(href) + '" style="display:inline-block;padding:14px 24px;font-size:16px;font-weight:600;color:' + CONFIG.colors.onAccent + ';text-decoration:none;">' + escapeHtml_(label) + '</a></td></tr></table>';
}

function layout_(title, content, footer) {
  const c = CONFIG.colors;
  return '<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;padding:0;background:' + c.page + ';"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + c.page + ";font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;\">" +
    '<tr><td align="center" style="padding:32px 16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">' +
    '<tr><td style="padding:0 0 16px;font-size:18px;font-weight:700;color:' + c.text + ';">' + escapeHtml_(CONFIG.siteName) + '</td></tr>' +
    '<tr><td style="padding:32px;background:' + c.card + ';border:1px solid ' + c.border + ';border-radius:4px;">' +
    '<h1 style="margin:0 0 20px;font-size:26px;line-height:1.25;color:' + c.text + ';">' + escapeHtml_(title) + '</h1>' + content + '</td></tr>' +
    '<tr><td style="padding:16px 4px 0;font-size:13px;line-height:1.5;color:' + c.muted + ';">' + footer + '</td></tr></table></td></tr></table></body></html>';
}

/** Page after a click in an email. With `button` it shows a form that posts back. */
function page_(title, text, params, button) {
  const c = CONFIG.colors;
  const url = PropertiesService.getScriptProperties().getProperty('WEB_APP_URL') || '';
  const form = button
    ? '<form method="post" action="' + escapeHtml_(url) + '" target="_top"><input type="hidden" name="actie" value="' + escapeHtml_(params.actie) + '">' +
      '<input type="hidden" name="code" value="' + escapeHtml_(params.code || '') + '"><button type="submit" style="padding:16px 28px;font:600 17px sans-serif;color:' + c.onAccent + ';background:' + c.accent + ';border:0;border-radius:26px;cursor:pointer;">' + escapeHtml_(button) + '</button></form>' : '';
  return HtmlService.createHtmlOutput('<div style="max-width:520px;margin:12vh auto;padding:0 20px;font-family:Helvetica,Arial,sans-serif;color:' + c.text + ';">' +
    '<h1 style="font-size:32px;line-height:1.2;">' + escapeHtml_(title) + '</h1><p style="font-size:18px;line-height:1.6;">' + escapeHtml_(text) + '</p>' + form + '</div>')
    .setTitle(title + ' | ' + CONFIG.siteName).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function link_(action, token) {
  return PropertiesService.getScriptProperties().getProperty('WEB_APP_URL') + '?actie=' + action + '&code=' + encodeURIComponent(token);
}

function newToken_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function sheet_(definition) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(definition.name);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(definition.name);
    sheet.appendRow(definition.headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function rows_(sheet) {
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues().map((values, i) => ({ number: i + 2, values: values }));
}

function findRow_(sheet, column, value) {
  return rows_(sheet).filter((row) => row.values[column] === value)[0] || null;
}

function findToken_(sheet, token) {
  return /^[0-9a-f]{64}$/.test(String(token || '')) ? findRow_(sheet, COL.token, token) : null;
}

function withLock_(work) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return work(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}

function recaptchaOk_(token, secret, minScore) {
  if (!token) return false;
  const response = UrlFetchApp.fetch('https://www.google.com/recaptcha/api/siteverify', {
    method: 'post', payload: { secret: secret, response: token }, muteHttpExceptions: true,
  });
  const body = JSON.parse(response.getContentText());
  if (!body.success) console.warn('reCAPTCHA: ' + (body['error-codes'] || []).join(', '));
  return body.success === true && body.action === CONFIG.recaptchaAction && Number(body.score) >= minScore;
}

function takeHourlySlot_(max) {
  return withLock_(() => {
    const cache = CacheService.getScriptCache();
    const key = 'aanmeldingen-' + Utilities.formatDate(new Date(), CONFIG.timeZone, 'yyyyMMddHH');
    const count = Number(cache.get(key) || 0);
    if (count >= max) return false;
    cache.put(key, String(count + 1), 3600);
    return true;
  });
}

function safeCell_(value) {
  return typeof value === 'string' && /^[=+\-@]/.test(value) ? "'" + value : value;
}

function escapeHtml_(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function oneLine_(value) {
  return String(value).replace(/\s+/g, ' ').trim();
}

/* ------------------------------------------------------------------ */
/* Run these from the editor (select the function, then Run)          */
/* ------------------------------------------------------------------ */

/** Checks the settings and starts the hourly check. Safe to run more than once. */
function setUp() {
  const props = PropertiesService.getScriptProperties();
  ['WEB_APP_URL', 'FEED_URL', 'RECAPTCHA_SECRET'].forEach((key) => {
    if (!props.getProperty(key)) throw new Error('Stel eerst de Script Property ' + key + ' in.');
  });
  sheet_(SUBSCRIBERS);
  registerStories_(readFeed_());
  ScriptApp.getProjectTriggers().forEach((trigger) => {
    if (trigger.getHandlerFunction() === 'hourly') ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('hourly').timeBased().everyHours(1).create();
  console.log('Klaar. Het script kijkt nu elk uur of er een nieuw verhaal is.');
}

/** Sends both kinds of email to yourself, to check the layout. */
function sendTestEmails() {
  const me = Session.getEffectiveUser().getEmail();
  const story = readFeed_()[0] || { title: 'Testverhaal', link: 'https://adgeerdink.nl/', description: 'Zo ziet een e-mail over een nieuw verhaal eruit.', image: '' };
  [confirmationEmail_('https://adgeerdink.nl/'), storyEmail_(story, 'https://adgeerdink.nl/')].forEach((mail) => {
    MailApp.sendEmail({ to: me, name: CONFIG.siteName, subject: '[TEST] ' + mail.subject, htmlBody: mail.html, body: mail.text });
  });
}
