// Pro emails: a reminder the day before (09:00 in the organizer's time zone) to people
// who asked for one, and an alert to the organizer on each sign-up.
import { prettyDate } from './parse.mjs';

const DEFAULT_TZ = 'America/New_York';
const HOUR = 3600 * 1000;

// Offset (ms) of a time zone from UTC at a given instant.
export function tzOffset(utcMs, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMs)).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

// The UTC instant of a local wall-clock time on a date in a time zone.
export function localToUtc(isoDate, hour, tz) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, hour);
  const off = tzOffset(guess, tz);
  let t = guess - off;
  const off2 = tzOffset(t, tz);
  if (off2 !== off) t = guess - off2;
  return t;
}

const dayBefore = (iso) => new Date(Date.parse(iso + 'T00:00:00Z') - 24 * HOUR).toISOString().slice(0, 10);
export const reminderAt = (isoDate, tz) => localToUtc(dayBefore(isoDate), 9, tz || DEFAULT_TZ);
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

export function reminderEmail(r, base) {
  const date = r.slot_date || r.event_date;
  const when = [prettyDate(date), r.slot_date ? '' : r.event_time].filter(Boolean).join(' · ');
  const lines = [
    `Hi ${r.name},`,
    '',
    `A reminder: you signed up for "${r.slot_label}" on ${r.title}.`,
    '',
    `When: ${when}`,
    r.location ? `Where: ${r.location}` : '',
    r.slot_detail ? `Detail: ${r.slot_detail}` : '',
    r.note ? `Your note: ${r.note}` : '',
    '',
    `See the sheet: ${base}/s/${r.sheet_id}`,
    `Can't make it? Remove yourself here: ${base}/s/${r.sheet_id}#r=${r.claim_id}.${r.edit_key}`,
    r.organizer_email ? `Reply to this email to reach ${r.organizer || 'the organizer'}.` : '',
    '',
    '-- ',
    'Sent by Signupsy because you asked for a reminder when you signed up.',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '');
  const pretty = prettyDate(date);
  const what = r.slot_label.includes(pretty) ? r.slot_label : `${r.slot_label} · ${pretty}`;
  return { subject: `Reminder: ${what} (${r.title})`.slice(0, 180), body: lines.join('\n') };
}

export function signupNoticeEmail({ sheet, slot, claim, adminKey, base }) {
  const body = [
    `${claim.name} signed up for "${slot.label}" on ${sheet.title}.`,
    claim.note ? `Note: ${claim.note}` : '',
    claim.contact ? `Contact: ${claim.contact}` : '',
    '',
    `${sheet.totals.filled} of ${sheet.totals.slots} spots are now filled.`,
    '',
    `Your edit page: ${base}/e/${sheet.id}?k=${adminKey}`,
    '',
    '-- ',
    'Sent by Signupsy because you switched on sign-up alerts for this sheet.',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
  return { subject: `${claim.name} signed up: ${slot.label}`.slice(0, 180), body };
}

// Queue reminders that are due. A reminder is due from 09:00 the day before until the
// day itself is over. Someone who signs up after 09:00 the day before gets none.
export function queueDueReminders(db, base, now = Date.now()) {
  let n = 0;
  for (const r of db.reminderCandidates(isoDay(now - 2 * 24 * HOUR), isoDay(now + 2 * 24 * HOUR))) {
    const date = r.slot_date || r.event_date;
    const at = reminderAt(date, r.tz);
    if (now < at || now > at + 39 * HOUR) continue;
    if (Date.parse(r.claimed_at) > at) continue;
    const { subject, body } = reminderEmail(r, base);
    if (db.queueEmail({ sheetId: r.sheet_id, claimId: r.claim_id, kind: 'reminder', to: r.contact.trim(), replyTo: r.organizer_email, subject, body })) n++;
  }
  return n;
}

export async function sendQueued(db, mailer, now = Date.now()) {
  let sent = 0;
  for (const e of db.queuedEmails(20)) {
    if (now - Date.parse(e.created_at) > 30 * HOUR) { db.markEmail(e.id, { ok: false, giveUp: true, error: 'too late to send' }); continue; }
    if (e.kind === 'reminder' && !db.claimById(e.claim_id)) { db.markEmail(e.id, { ok: false, giveUp: true, error: 'sign-up was removed' }); continue; }
    let r;
    try { r = await mailer.send({ to: e.to_addr, subject: e.subject, text: e.body, replyTo: e.reply_to }); }
    catch (err) { r = { ok: false, permanent: false, error: String(err?.message || err) }; }
    if (r.ok) { db.markEmail(e.id, { ok: true, provider: mailer.provider }); sent++; }
    else db.markEmail(e.id, { ok: false, provider: mailer.provider, error: r.error, giveUp: r.permanent || e.tries + 1 >= 5 });
  }
  return sent;
}

export function startMailWorker({ db, mailer, base, everyMs = 60_000, recheck }) {
  let busy = false;
  let lastRecheck = 0;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      if (mailer.enabled) {
        queueDueReminders(db, base);
        await sendQueued(db, mailer);
      }
      if (recheck && Date.now() - lastRecheck > HOUR) { lastRecheck = Date.now(); await recheck(); }
    } catch (e) { console.error('mail worker', e); }
    busy = false;
  };
  const h = setInterval(tick, everyMs);
  h.unref();
  setTimeout(tick, 5000).unref();
  return () => clearInterval(h);
}
