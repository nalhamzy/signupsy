// Storage: Node's built-in SQLite. One file, no dependencies.
// Swap this module (same exports) to move to Postgres/Firestore later.
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function token(len) {
  const bytes = randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

export const LIMITS = { title: 100, text: 1000, label: 80, detail: 80, name: 60, contact: 120, note: 140, slots: 60, capacity: 99, logoBytes: 200 * 1024 };
const CTRL = new RegExp('[\\u0000-\\u0008\\u000B-\\u001F\\u007F]', 'g');
const clip = (v, n) => String(v ?? '').replace(CTRL, '').trim().slice(0, n);
export const isEmail = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v || '').trim());
const isoOk = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
export const PRO_KEY_RE = /^[A-Za-z0-9-]{16,64}$/;

// Accent colour: a #rrggbb dark enough for white button text (contrast >= 3:1).
export function accentPalette(hex) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex || '')) return null;
  const n = parseInt(hex.slice(1), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const lin = rgb.map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  const lum = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  const toHex = (a) => '#' + a.map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0')).join('');
  return {
    accent: hex.toLowerCase(),
    ink: toHex(rgb.map((c) => c * 0.8)),
    soft: toHex(rgb.map((c) => c + (255 - c) * 0.9)),
    readable: lum <= 0.3,
  };
}

export function sniffImage(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return '';
}

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS sheets (
      id TEXT PRIMARY KEY,
      admin_key TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      event_date TEXT NOT NULL DEFAULT '',
      event_time TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      organizer TEXT NOT NULL DEFAULT '',
      organizer_email TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'list',
      closed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sheet_id TEXT NOT NULL REFERENCES sheets(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      label TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      capacity INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS slots_sheet ON slots(sheet_id, position);
    CREATE TABLE IF NOT EXISTS claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sheet_id TEXT NOT NULL REFERENCES sheets(id) ON DELETE CASCADE,
      slot_id INTEGER NOT NULL REFERENCES slots(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      contact TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      edit_key TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS claims_slot ON claims(slot_id);
    CREATE INDEX IF NOT EXISTS claims_sheet ON claims(sheet_id);
    CREATE TABLE IF NOT EXISTS events (
      at TEXT NOT NULL,
      name TEXT NOT NULL,
      sheet_id TEXT NOT NULL DEFAULT '',
      ref TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS pro_keys (
      key TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      status TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      plan TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      checked_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS logos (
      sheet_id TEXT PRIMARY KEY REFERENCES sheets(id) ON DELETE CASCADE,
      mime TEXT NOT NULL,
      data BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS emails (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sheet_id TEXT NOT NULL,
      claim_id INTEGER NOT NULL,
      kind TEXT NOT NULL,
      to_addr TEXT NOT NULL,
      reply_to TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT '',
      tries INTEGER NOT NULL DEFAULT 0,
      error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      sent_at TEXT NOT NULL DEFAULT '',
      UNIQUE (claim_id, kind)
    );
    CREATE INDEX IF NOT EXISTS emails_status ON emails(status, id);
  `);
  // pro_keys.source: 'lemonsqueezy' | 'comp'; status: 'active' | 'inactive'.
  // emails.kind: 'reminder' | 'signup_notice'; status: 'queued' | 'sent' | 'failed'.
  const addCol = (table, col, def) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  };
  addCol('sheets', 'pro_key', "TEXT NOT NULL DEFAULT ''");
  addCol('sheets', 'accent', "TEXT NOT NULL DEFAULT ''");
  addCol('sheets', 'notify_signups', 'INTEGER NOT NULL DEFAULT 0');
  addCol('sheets', 'reminders', 'INTEGER NOT NULL DEFAULT 1');
  addCol('sheets', 'tz', "TEXT NOT NULL DEFAULT ''");
  addCol('sheets', 'logo_v', 'INTEGER NOT NULL DEFAULT 0');
  addCol('slots', 'slot_date', "TEXT NOT NULL DEFAULT ''");
  addCol('claims', 'remind', 'INTEGER NOT NULL DEFAULT 0');
  return makeApi(db);
}

function cleanSlots(slots) {
  if (!Array.isArray(slots)) return [];
  return slots
    .map((s) => ({
      id: Number.isInteger(s?.id) ? s.id : null,
      label: clip(s?.label, LIMITS.label),
      detail: clip(s?.detail, LIMITS.detail),
      capacity: Math.max(1, Math.min(LIMITS.capacity, parseInt(s?.capacity, 10) || 1)),
      date: isoOk(s?.date),
    }))
    .filter((s) => s.label)
    .slice(0, LIMITS.slots);
}

export function validTz(tz) {
  if (typeof tz !== 'string' || tz.length > 40 || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz)) return '';
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return ''; }
}

export function cleanSheetInput(input) {
  return {
    title: clip(input?.title, LIMITS.title),
    description: clip(input?.description, LIMITS.text),
    date: isoOk(clip(input?.date, 10)),
    time: clip(input?.time, 40),
    location: clip(input?.location, LIMITS.title),
    organizer: clip(input?.organizer, LIMITS.name),
    organizerEmail: isEmail(clip(input?.organizerEmail, LIMITS.contact)) ? clip(input.organizerEmail, LIMITS.contact) : '',
    kind: /^[a-z]{2,15}$/.test(input?.kind || '') ? input.kind : 'list',
    tz: validTz(input?.tz),
    slots: cleanSlots(input?.slots),
  };
}

function makeApi(db) {
  const now = () => new Date().toISOString();
  const q = {
    insSheet: db.prepare(`INSERT INTO sheets (id, admin_key, title, description, event_date, event_time, location, organizer, organizer_email, kind, tz, pro_key, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    insSlot: db.prepare('INSERT INTO slots (sheet_id, position, label, detail, capacity, slot_date) VALUES (?, ?, ?, ?, ?, ?)'),
    updSlot: db.prepare('UPDATE slots SET position = ?, label = ?, detail = ?, capacity = ?, slot_date = ? WHERE id = ? AND sheet_id = ?'),
    delSlot: db.prepare('DELETE FROM slots WHERE id = ? AND sheet_id = ?'),
    getSheet: db.prepare('SELECT * FROM sheets WHERE id = ?'),
    getSlots: db.prepare('SELECT * FROM slots WHERE sheet_id = ? ORDER BY position, id'),
    getSlot: db.prepare('SELECT * FROM slots WHERE id = ? AND sheet_id = ?'),
    getClaims: db.prepare('SELECT * FROM claims WHERE sheet_id = ? ORDER BY id'),
    countSlot: db.prepare('SELECT COUNT(*) AS n FROM claims WHERE slot_id = ?'),
    insClaim: db.prepare('INSERT INTO claims (sheet_id, slot_id, name, contact, note, edit_key, remind, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
    getClaim: db.prepare('SELECT * FROM claims WHERE id = ? AND sheet_id = ?'),
    getClaimById: db.prepare('SELECT * FROM claims WHERE id = ?'),
    delClaim: db.prepare('DELETE FROM claims WHERE id = ?'),
    updSheet: db.prepare('UPDATE sheets SET title = ?, description = ?, event_date = ?, event_time = ?, location = ?, organizer = ?, closed = ?, updated_at = ? WHERE id = ?'),
    updSettings: db.prepare("UPDATE sheets SET accent = ?, notify_signups = ?, reminders = ?, organizer_email = ?, tz = CASE WHEN tz = '' THEN ? ELSE tz END, updated_at = ? WHERE id = ?"),
    setProKey: db.prepare('UPDATE sheets SET pro_key = ?, updated_at = ? WHERE id = ?'),
    getKey: db.prepare('SELECT * FROM pro_keys WHERE key = ?'),
    upsertKey: db.prepare(`INSERT INTO pro_keys (key, source, status, email, plan, note, checked_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET status = excluded.status, email = excluded.email, plan = excluded.plan, checked_at = excluded.checked_at`),
    touchKey: db.prepare('UPDATE pro_keys SET checked_at = ? WHERE key = ?'),
    staleKeys: db.prepare("SELECT key FROM pro_keys WHERE source = 'lemonsqueezy' AND checked_at < ? ORDER BY checked_at LIMIT ?"),
    getLogo: db.prepare('SELECT mime, data FROM logos WHERE sheet_id = ?'),
    putLogo: db.prepare('INSERT INTO logos (sheet_id, mime, data) VALUES (?, ?, ?) ON CONFLICT(sheet_id) DO UPDATE SET mime = excluded.mime, data = excluded.data'),
    delLogo: db.prepare('DELETE FROM logos WHERE sheet_id = ?'),
    bumpLogo: db.prepare('UPDATE sheets SET logo_v = ? WHERE id = ?'),
    insEmail: db.prepare(`INSERT OR IGNORE INTO emails (sheet_id, claim_id, kind, to_addr, reply_to, subject, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?)`),
    queuedEmails: db.prepare("SELECT * FROM emails WHERE status = 'queued' ORDER BY id LIMIT ?"),
    markEmail: db.prepare('UPDATE emails SET status = ?, provider = ?, tries = tries + 1, error = ?, sent_at = ? WHERE id = ?'),
    retryEmail: db.prepare('UPDATE emails SET tries = tries + 1, error = ? WHERE id = ?'),
    emailCounts: db.prepare('SELECT kind, status, COUNT(*) AS n FROM emails WHERE sheet_id = ? GROUP BY kind, status'),
    reminderCandidates: db.prepare(`SELECT c.id AS claim_id, c.name, c.contact, c.note, c.edit_key, c.created_at AS claimed_at,
        sl.label AS slot_label, sl.detail AS slot_detail, sl.slot_date,
        s.id AS sheet_id, s.title, s.event_date, s.event_time, s.location, s.organizer, s.organizer_email, s.tz, s.pro_key, s.closed
      FROM claims c JOIN slots sl ON sl.id = c.slot_id JOIN sheets s ON s.id = c.sheet_id
      WHERE c.remind = 1 AND s.reminders = 1 AND s.pro_key != ''
        AND (CASE WHEN sl.slot_date != '' THEN sl.slot_date ELSE s.event_date END) BETWEEN ? AND ?
        AND NOT EXISTS (SELECT 1 FROM emails e WHERE e.claim_id = c.id AND e.kind = 'reminder')`),
    insEvent: db.prepare('INSERT INTO events (at, name, sheet_id, ref) VALUES (?, ?, ?, ?)'),
    stats: db.prepare(`SELECT
      (SELECT COUNT(*) FROM sheets) AS sheets,
      (SELECT COUNT(*) FROM claims) AS claims,
      (SELECT COUNT(*) FROM sheets WHERE created_at >= ?) AS sheets7,
      (SELECT COUNT(*) FROM claims WHERE created_at >= ?) AS claims7,
      (SELECT COUNT(*) FROM events WHERE name = 'sheet_from_sheet') AS loop_sheets,
      (SELECT COUNT(*) FROM sheets s JOIN pro_keys p ON p.key = s.pro_key WHERE p.status = 'active') AS pro_sheets,
      (SELECT COUNT(*) FROM pro_keys WHERE status = 'active' AND source = 'lemonsqueezy') AS paid_keys,
      (SELECT COUNT(*) FROM events WHERE name = 'view_pro') AS pro_views,
      (SELECT COUNT(*) FROM emails WHERE status = 'sent') AS emails_sent,
      (SELECT COUNT(*) FROM emails WHERE status = 'failed') AS emails_failed`),
  };

  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };

  const keyActive = (key) => !!(key && q.getKey.get(key)?.status === 'active');
  const rowIsPro = (row) => keyActive(row?.pro_key);

  function createSheet(raw) {
    const s = cleanSheetInput(raw);
    if (!s.title) throw new UserError('Give your sheet a title.');
    if (!s.slots.length) throw new UserError('Add at least one slot.');
    // A Pro key this browser remembers carries over to new sheets, if it is known and active.
    const proKey = PRO_KEY_RE.test(raw?.proKey || '') && keyActive(raw.proKey) ? raw.proKey : '';
    const id = token(8);
    const adminKey = token(24);
    const t = now();
    tx(() => {
      q.insSheet.run(id, adminKey, s.title, s.description, s.date, s.time, s.location, s.organizer, s.organizerEmail, s.kind, s.tz, proKey, t, t);
      s.slots.forEach((sl, i) => q.insSlot.run(id, i, sl.label, sl.detail, sl.capacity, sl.date));
    });
    return { id, adminKey, pro: !!proKey };
  }

  function getSheet(id, { admin = false } = {}) {
    const sheet = q.getSheet.get(id);
    if (!sheet) return null;
    const slots = q.getSlots.all(id);
    const claims = q.getClaims.all(id);
    const bySlot = new Map(slots.map((s) => [s.id, []]));
    for (const c of claims) {
      const pub = { id: c.id, name: c.name, note: c.note };
      if (admin) Object.assign(pub, { contact: c.contact, createdAt: c.created_at, remind: !!c.remind });
      bySlot.get(c.slot_id)?.push(pub);
    }
    const pro = rowIsPro(sheet);
    const out = {
      id: sheet.id,
      title: sheet.title,
      description: sheet.description,
      date: sheet.event_date,
      time: sheet.event_time,
      location: sheet.location,
      organizer: sheet.organizer,
      kind: sheet.kind,
      closed: !!sheet.closed,
      createdAt: sheet.created_at,
      pro,
      accent: pro ? sheet.accent : '',
      logo: pro && sheet.logo_v ? `/logo/${sheet.id}?v=${sheet.logo_v}` : '',
      reminders: pro && !!sheet.reminders,
      slots: slots.map((s) => ({ id: s.id, label: s.label, detail: s.detail, capacity: s.capacity, date: s.slot_date, claims: bySlot.get(s.id) })),
      totals: { slots: slots.reduce((a, s) => a + s.capacity, 0), filled: claims.length, people: new Set(claims.map((c) => c.name.toLowerCase())).size },
    };
    if (admin) {
      const emails = {};
      for (const r of q.emailCounts.all(id)) emails[`${r.kind}_${r.status}`] = r.n;
      Object.assign(out, {
        organizerEmail: sheet.organizer_email,
        notifySignups: !!sheet.notify_signups,
        remindersOn: !!sheet.reminders,
        savedAccent: sheet.accent,
        proKeyHint: sheet.pro_key ? '…' + sheet.pro_key.slice(-4) : '',
        proLapsed: !!sheet.pro_key && !pro,
        emails,
        tz: sheet.tz,
      });
    }
    return out;
  }

  function isAdmin(id, key) {
    const s = q.getSheet.get(id);
    return !!(s && key && safeEqual(s.admin_key, String(key)));
  }
  const mustAdmin = (id, key) => { if (!isAdmin(id, key)) throw new UserError('That edit link is not valid.', 403); };
  const mustPro = (id) => { if (!rowIsPro(q.getSheet.get(id))) throw new UserError('This needs Signupsy Pro on this sheet.', 402); };

  function updateSheet(id, key, raw) {
    mustAdmin(id, key);
    const s = cleanSheetInput(raw);
    if (!s.title) throw new UserError('Give your sheet a title.');
    if (!s.slots.length) throw new UserError('Add at least one slot.');
    tx(() => {
      const existing = new Map(q.getSlots.all(id).map((x) => [x.id, x]));
      const keep = new Set();
      s.slots.forEach((sl, i) => {
        if (sl.id && existing.has(sl.id)) {
          const filled = q.countSlot.get(sl.id).n;
          q.updSlot.run(i, sl.label, sl.detail, Math.max(sl.capacity, filled), sl.date, sl.id, id);
          keep.add(sl.id);
        } else {
          q.insSlot.run(id, i, sl.label, sl.detail, sl.capacity, sl.date);
        }
      });
      for (const old of existing.keys()) if (!keep.has(old)) q.delSlot.run(old, id);
      q.updSheet.run(s.title, s.description, s.date, s.time, s.location, s.organizer, raw?.closed ? 1 : 0, now(), id);
    });
    return getSheet(id, { admin: true });
  }

  // Pro settings: colour, sign-up alerts, reminders, organizer email.
  function updateSettings(id, key, raw) {
    mustAdmin(id, key);
    mustPro(id);
    const row = q.getSheet.get(id);
    let accent = row.accent;
    if (raw?.accent !== undefined) {
      if (!raw.accent) accent = '';
      else {
        const p = accentPalette(String(raw.accent));
        if (!p) throw new UserError('Pick a colour.');
        if (!p.readable) throw new UserError('That colour is too light for white button text. Pick a darker one.');
        accent = p.accent;
      }
    }
    const email = raw?.organizerEmail !== undefined ? clip(raw.organizerEmail, LIMITS.contact) : row.organizer_email;
    if (email && !isEmail(email)) throw new UserError('That email address does not look right.');
    const notify = raw?.notifySignups !== undefined ? (raw.notifySignups ? 1 : 0) : row.notify_signups;
    if (notify && !email) throw new UserError('Add your email so we know where to send sign-up alerts.');
    const reminders = raw?.reminders !== undefined ? (raw.reminders ? 1 : 0) : row.reminders;
    q.updSettings.run(accent, notify, reminders, email, validTz(raw?.tz), now(), id);
    return getSheet(id, { admin: true });
  }

  function attachProKey(id, adminKey, proKey) {
    mustAdmin(id, adminKey);
    if (!keyActive(proKey)) throw new UserError('That Pro key is not active.', 402);
    q.setProKey.run(proKey, now(), id);
    return getSheet(id, { admin: true });
  }
  function detachProKey(id, adminKey) {
    mustAdmin(id, adminKey);
    q.setProKey.run('', now(), id);
    return getSheet(id, { admin: true });
  }
  function saveKey({ key, source, active, email = '', plan = '', note = '' }) {
    const t = now();
    q.upsertKey.run(key, source, active ? 'active' : 'inactive', clip(email, LIMITS.contact), clip(plan, 60), clip(note, 140), t, t);
    return q.getKey.get(key);
  }
  const touchKey = (key) => q.touchKey.run(now(), key);
  const getKey = (key) => q.getKey.get(key) || null;
  const staleKeys = (olderThanIso, limit = 20) => q.staleKeys.all(olderThanIso, limit).map((r) => r.key);

  function setLogo(id, key, buf) {
    mustAdmin(id, key);
    mustPro(id);
    if (!buf?.length) throw new UserError('Choose an image.');
    if (buf.length > LIMITS.logoBytes) throw new UserError('That image is over 200 KB. Try a smaller one.', 413);
    const mime = sniffImage(buf);
    if (!mime) throw new UserError('Use a PNG, JPG or WebP image.', 415);
    tx(() => { q.putLogo.run(id, mime, buf); q.bumpLogo.run(1 + (Date.now() % 1e9), id); });
    return getSheet(id, { admin: true });
  }
  function removeLogo(id, key) {
    mustAdmin(id, key);
    tx(() => { q.delLogo.run(id); q.bumpLogo.run(0, id); });
    return getSheet(id, { admin: true });
  }
  function getLogo(id) {
    if (!rowIsPro(q.getSheet.get(id))) return null;
    const r = q.getLogo.get(id);
    return r ? { mime: r.mime, data: Buffer.from(r.data) } : null;
  }

  function claim(id, raw) {
    const name = clip(raw?.name, LIMITS.name);
    const contact = clip(raw?.contact, LIMITS.contact);
    const note = clip(raw?.note, LIMITS.note);
    const slotId = parseInt(raw?.slotId, 10);
    if (!name) throw new UserError('Add your name so the organizer knows who is coming.');
    const remind = raw?.remind && isEmail(contact) ? 1 : 0;
    return tx(() => {
      const sheet = q.getSheet.get(id);
      if (!sheet) throw new UserError('This sheet no longer exists.', 404);
      if (sheet.closed) throw new UserError('The organizer has closed this sheet.', 409);
      const slot = q.getSlot.get(slotId, id);
      if (!slot) throw new UserError('That slot was removed. Refresh the page.', 404);
      if (q.countSlot.get(slotId).n >= slot.capacity) throw new UserError('Someone just took the last spot. Pick another one.', 409);
      const editKey = token(16);
      const r = q.insClaim.run(id, slotId, name, contact, note, editKey, remind, now());
      return { claimId: Number(r.lastInsertRowid), editKey, remind: !!remind };
    });
  }

  function unclaim(id, claimId, key) {
    const c = q.getClaim.get(parseInt(claimId, 10), id);
    if (!c) throw new UserError('Already removed.', 404);
    if (!(key && (safeEqual(c.edit_key, String(key)) || isAdmin(id, key)))) throw new UserError('Only the person who signed up, or the organizer, can remove this.', 403);
    q.delClaim.run(c.id);
    return { ok: true };
  }

  function exportCsv(id, key) {
    mustAdmin(id, key);
    const s = getSheet(id, { admin: true });
    const cell = (v) => {
      let x = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; // stop spreadsheet formula injection
      return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
    };
    const rows = [['Slot', 'Detail', 'Name', 'Contact', 'Note', 'Signed up at']];
    for (const sl of s.slots) {
      if (!sl.claims.length) rows.push([sl.label, sl.detail, '', '', '', '']);
      for (const c of sl.claims) rows.push([sl.label, sl.detail, c.name, c.contact, c.note, c.createdAt]);
    }
    return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  // ----- email outbox -----
  function queueEmail({ sheetId, claimId, kind, to, replyTo = '', subject, body }) {
    return q.insEmail.run(sheetId, claimId, kind, to, replyTo, subject, body, now()).changes > 0;
  }
  const queuedEmails = (limit = 20) => q.queuedEmails.all(limit);
  function markEmail(id, { ok, provider = '', error = '', giveUp = false }) {
    if (ok) q.markEmail.run('sent', provider, '', now(), id);
    else if (giveUp) q.markEmail.run('failed', provider, clip(error, 300), '', id);
    else q.retryEmail.run(clip(error, 300), id);
  }
  function reminderCandidates(fromIso, toIso) {
    return q.reminderCandidates.all(fromIso, toIso).filter((r) => keyActive(r.pro_key) && !r.closed && isEmail(r.contact));
  }
  const claimById = (cid) => q.getClaimById.get(cid) || null;
  const sheetRow = (id) => q.getSheet.get(id) || null;

  function logEvent(name, sheetId = '', ref = '') {
    q.insEvent.run(now(), clip(name, 40), clip(sheetId, 12), clip(ref, 60));
  }

  function stats() {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    return q.stats.get(since, since);
  }

  return {
    createSheet, getSheet, isAdmin, updateSheet, updateSettings, claim, unclaim, exportCsv, logEvent, stats,
    attachProKey, detachProKey, saveKey, touchKey, getKey, staleKeys, isPro: (id) => rowIsPro(q.getSheet.get(id)),
    setLogo, removeLogo, getLogo,
    queueEmail, queuedEmails, markEmail, reminderCandidates, claimById, sheetRow,
    close: () => db.close(),
  };
}

export class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
