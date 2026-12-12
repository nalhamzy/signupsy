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

export const LIMITS = { title: 100, text: 1000, label: 80, detail: 80, name: 60, contact: 120, note: 140, slots: 60, capacity: 99 };
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, n);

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
  `);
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
    }))
    .filter((s) => s.label)
    .slice(0, LIMITS.slots);
}

export function cleanSheetInput(input) {
  const date = clip(input?.date, 10);
  return {
    title: clip(input?.title, LIMITS.title),
    description: clip(input?.description, LIMITS.text),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    time: clip(input?.time, 40),
    location: clip(input?.location, LIMITS.title),
    organizer: clip(input?.organizer, LIMITS.name),
    organizerEmail: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clip(input?.organizerEmail, LIMITS.contact)) ? clip(input.organizerEmail, LIMITS.contact) : '',
    kind: /^[a-z]{2,15}$/.test(input?.kind || '') ? input.kind : 'list',
    slots: cleanSlots(input?.slots),
  };
}

function makeApi(db) {
  const now = () => new Date().toISOString();
  const q = {
    insSheet: db.prepare(`INSERT INTO sheets (id, admin_key, title, description, event_date, event_time, location, organizer, organizer_email, kind, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    insSlot: db.prepare('INSERT INTO slots (sheet_id, position, label, detail, capacity) VALUES (?, ?, ?, ?, ?)'),
    updSlot: db.prepare('UPDATE slots SET position = ?, label = ?, detail = ?, capacity = ? WHERE id = ? AND sheet_id = ?'),
    delSlot: db.prepare('DELETE FROM slots WHERE id = ? AND sheet_id = ?'),
    getSheet: db.prepare('SELECT * FROM sheets WHERE id = ?'),
    getSlots: db.prepare('SELECT * FROM slots WHERE sheet_id = ? ORDER BY position, id'),
    getSlot: db.prepare('SELECT * FROM slots WHERE id = ? AND sheet_id = ?'),
    getClaims: db.prepare('SELECT * FROM claims WHERE sheet_id = ? ORDER BY id'),
    countSlot: db.prepare('SELECT COUNT(*) AS n FROM claims WHERE slot_id = ?'),
    insClaim: db.prepare('INSERT INTO claims (sheet_id, slot_id, name, contact, note, edit_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    getClaim: db.prepare('SELECT * FROM claims WHERE id = ? AND sheet_id = ?'),
    delClaim: db.prepare('DELETE FROM claims WHERE id = ?'),
    updSheet: db.prepare(`UPDATE sheets SET title = ?, description = ?, event_date = ?, event_time = ?, location = ?, organizer = ?, organizer_email = ?, closed = ?, updated_at = ? WHERE id = ?`),
    insEvent: db.prepare('INSERT INTO events (at, name, sheet_id, ref) VALUES (?, ?, ?, ?)'),
    stats: db.prepare(`SELECT
      (SELECT COUNT(*) FROM sheets) AS sheets,
      (SELECT COUNT(*) FROM claims) AS claims,
      (SELECT COUNT(*) FROM sheets WHERE created_at >= ?) AS sheets7,
      (SELECT COUNT(*) FROM claims WHERE created_at >= ?) AS claims7,
      (SELECT COUNT(*) FROM events WHERE name = 'sheet_from_sheet') AS loop_sheets`),
  };

  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };

  function createSheet(raw) {
    const s = cleanSheetInput(raw);
    if (!s.title) throw new UserError('Give your sheet a title.');
    if (!s.slots.length) throw new UserError('Add at least one slot.');
    const id = token(8);
    const adminKey = token(24);
    const t = now();
    tx(() => {
      q.insSheet.run(id, adminKey, s.title, s.description, s.date, s.time, s.location, s.organizer, s.organizerEmail, s.kind, t, t);
      s.slots.forEach((sl, i) => q.insSlot.run(id, i, sl.label, sl.detail, sl.capacity));
    });
    return { id, adminKey };
  }

  function getSheet(id, { admin = false } = {}) {
    const sheet = q.getSheet.get(id);
    if (!sheet) return null;
    const slots = q.getSlots.all(id);
    const claims = q.getClaims.all(id);
    const bySlot = new Map(slots.map((s) => [s.id, []]));
    for (const c of claims) {
      const pub = { id: c.id, name: c.name, note: c.note };
      if (admin) Object.assign(pub, { contact: c.contact, createdAt: c.created_at });
      bySlot.get(c.slot_id)?.push(pub);
    }
    return {
      id: sheet.id,
      title: sheet.title,
      description: sheet.description,
      date: sheet.event_date,
      time: sheet.event_time,
      location: sheet.location,
      organizer: sheet.organizer,
      organizerEmail: admin ? sheet.organizer_email : undefined,
      kind: sheet.kind,
      closed: !!sheet.closed,
      createdAt: sheet.created_at,
      slots: slots.map((s) => ({ id: s.id, label: s.label, detail: s.detail, capacity: s.capacity, claims: bySlot.get(s.id) })),
      totals: { slots: slots.reduce((a, s) => a + s.capacity, 0), filled: claims.length, people: new Set(claims.map((c) => c.name.toLowerCase())).size },
    };
  }

  function isAdmin(id, key) {
    const s = q.getSheet.get(id);
    return !!(s && key && safeEqual(s.admin_key, String(key)));
  }

  function updateSheet(id, key, raw) {
    if (!isAdmin(id, key)) throw new UserError('That edit link is not valid.', 403);
    const s = cleanSheetInput(raw);
    if (!s.title) throw new UserError('Give your sheet a title.');
    if (!s.slots.length) throw new UserError('Add at least one slot.');
    tx(() => {
      const existing = new Map(q.getSlots.all(id).map((x) => [x.id, x]));
      const keep = new Set();
      s.slots.forEach((sl, i) => {
        if (sl.id && existing.has(sl.id)) {
          const filled = q.countSlot.get(sl.id).n;
          q.updSlot.run(i, sl.label, sl.detail, Math.max(sl.capacity, filled), sl.id, id);
          keep.add(sl.id);
        } else {
          q.insSlot.run(id, i, sl.label, sl.detail, sl.capacity);
        }
      });
      for (const old of existing.keys()) if (!keep.has(old)) q.delSlot.run(old, id);
      q.updSheet.run(s.title, s.description, s.date, s.time, s.location, s.organizer, s.organizerEmail, raw?.closed ? 1 : 0, now(), id);
    });
    return getSheet(id, { admin: true });
  }

  function claim(id, raw) {
    const name = clip(raw?.name, LIMITS.name);
    const contact = clip(raw?.contact, LIMITS.contact);
    const note = clip(raw?.note, LIMITS.note);
    const slotId = parseInt(raw?.slotId, 10);
    if (!name) throw new UserError('Add your name so the organizer knows who is coming.');
    return tx(() => {
      const sheet = q.getSheet.get(id);
      if (!sheet) throw new UserError('This sheet no longer exists.', 404);
      if (sheet.closed) throw new UserError('The organizer has closed this sheet.', 409);
      const slot = q.getSlot.get(slotId, id);
      if (!slot) throw new UserError('That slot was removed. Refresh the page.', 404);
      if (q.countSlot.get(slotId).n >= slot.capacity) throw new UserError('Someone just took the last spot. Pick another one.', 409);
      const editKey = token(16);
      const r = q.insClaim.run(id, slotId, name, contact, note, editKey, now());
      return { claimId: Number(r.lastInsertRowid), editKey };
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
    if (!isAdmin(id, key)) throw new UserError('That edit link is not valid.', 403);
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

  function logEvent(name, sheetId = '', ref = '') {
    q.insEvent.run(now(), clip(name, 40), clip(sheetId, 12), clip(ref, 60));
  }

  function stats() {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    return q.stats.get(since, since);
  }

  return { createSheet, getSheet, isAdmin, updateSheet, claim, unclaim, exportCsv, logEvent, stats, close: () => db.close() };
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
