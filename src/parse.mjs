// One sentence in, a ready sign-up sheet out. No network, no AI needed.
// An optional LLM pass (src/ai.mjs) can improve on this, but this parser
// is the floor: it must always return a usable sheet.

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december'];

export const MAX_SLOTS = 60;

// ---------- small helpers ----------
const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utcDay = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

export function prettyDate(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function prettyTime(mins) {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const ap = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${pad(m)}${ap}` : `${h12}${ap}`;
}

const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, a: 1, an: 1 };
const num = (s) => (s == null ? NaN : /^\d+$/.test(s) ? Number(s) : (NUM_WORDS[s.toLowerCase()] ?? NaN));
const NUM_RE = '(\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty)';

// ---------- dates ----------
export function findDate(text, now = new Date()) {
  const t = text.toLowerCase();
  const today = utcDay(now);
  if (/\btomorrow\b/.test(t)) return isoDate(addDays(today, 1));
  if (/\btoday\b|\btonight\b/.test(t)) return isoDate(today);

  // "Dec 20", "December 20th", "20 December"
  const mon = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
  let m = t.match(new RegExp(`\\b${mon}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`));
  let month, day;
  if (m) { month = MONTHS.findIndex((x) => x.startsWith(m[1].slice(0, 3))); day = Number(m[2]); }
  if (!m) {
    m = t.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${mon}`));
    if (m) { day = Number(m[1]); month = MONTHS.findIndex((x) => x.startsWith(m[2].slice(0, 3))); }
  }
  if (!m) {
    m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (m) { month = Number(m[1]) - 1; day = Number(m[2]); }
  }
  if (m && month >= 0 && month < 12 && day >= 1 && day <= 31) {
    let year = today.getUTCFullYear();
    let d = new Date(Date.UTC(year, month, day));
    if (d < today) d = new Date(Date.UTC(year + 1, month, day));
    return isoDate(d);
  }

  // "this Saturday", "next Friday", "on Sunday"
  m = t.match(/\b(next|this|on|coming)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?\b/);
  if (m) {
    const target = DAYS.indexOf(m[2]);
    let diff = (target - today.getUTCDay() + 7) % 7;
    if (diff === 0) diff = 7;
    if (m[1] === 'next' && diff < 7) diff += 0; // "next Friday" = the coming one, as most people mean it
    return isoDate(addDays(today, diff));
  }
  return '';
}

// ---------- times ----------
function toMins(h, m, ap, fallbackAp) {
  let hh = Number(h);
  const mm = m ? Number(m) : 0;
  const a = ap || fallbackAp;
  if (a === 'pm' && hh < 12) hh += 12;
  if (a === 'am' && hh === 12) hh = 0;
  return hh * 60 + mm;
}

export function findTimeRange(text) {
  const t = text.toLowerCase().replace(/\./g, '');
  const re = /\b(?:from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to|until|till)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/;
  const m = t.match(re);
  if (!m) return null;
  if (!m[3] && !m[6] && !/\b(from|shift|volunteer|booth|slot|between|conference|appointment)/.test(t)) {
    // "3-4 people" is not a time. Require am/pm or a scheduling word.
    return null;
  }
  let endAp = m[6];
  let startAp = m[3];
  // Guess am/pm: "9 to 3" -> 9am to 3pm; "3 to 6pm" -> pm both.
  if (!startAp && endAp) startAp = Number(m[1]) > Number(m[4]) && endAp === 'pm' ? 'am' : endAp;
  if (!startAp && !endAp) {
    const s = Number(m[1]);
    startAp = s >= 7 && s <= 11 ? 'am' : 'pm';
    endAp = Number(m[4]) <= s || Number(m[4]) < 7 ? 'pm' : startAp;
  }
  if (!endAp) endAp = Number(m[4]) < Number(m[1]) ? 'pm' : startAp;
  const start = toMins(m[1], m[2], startAp);
  let end = toMins(m[4], m[5], endAp);
  if (end <= start) end += 12 * 60;
  if (end - start > 16 * 60 || end - start < 15) return null;
  return { start, end };
}

// "at 2pm", "6:30pm", "by noon": one clock time, when there is no range.
export function findStartTime(text) {
  const t = text.toLowerCase().replace(/([ap])\.m\.?/g, '$1m');
  const m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12 && Number(m[2] || 0) < 60) return prettyTime(toMins(m[1], m[2], m[3]));
  return /\b(?:at|by) noon\b/.test(t) ? '12pm' : '';
}

// ---------- counts ----------
function headcount(t) {
  const m = t.match(new RegExp(`\\b(?:for|about|around|feed|feeding|~)?\\s*${NUM_RE}\\s*(?:\\+\\s*)?(people|guests|families|kids|children|adults|students|players|of us|folks|attendees|ppl)\\b`));
  return m ? num(m[1]) : NaN;
}

function perShift(t) {
  const m = t.match(new RegExp(`${NUM_RE}\\s*(?:volunteers?|people|helpers?|parents?|spots?)?\\s*(?:per|each)\\s*(?:shift|slot|hour|time)`))
    || t.match(new RegExp(`${NUM_RE}\\s*(?:volunteers?|people|helpers?|parents?)\\s*(?:a|an)\\s*(?:shift|slot)`))
    || t.match(new RegExp(`(?:need|needs|want)\\s*${NUM_RE}\\s*(?:volunteers?|people|helpers?|parents?)\\s*(?:each|per)`));
  return m ? num(m[1]) : NaN;
}

function shiftLength(t) {
  let m = t.match(new RegExp(`${NUM_RE}[\\s-]*(hour|hr|minute|min)s?\\s*(?:long\\s*)?(?:shifts?|slots?|blocks?|appointments?|conferences?|meetings?|sessions?)`));
  if (!m) m = t.match(/(?:shifts?|slots?|appointments?|conferences?)\s*(?:of|every|are)\s*(\d+)\s*(hour|hr|minute|min)s?/);
  if (!m) return NaN;
  const n = num(m[1]);
  return /^h/.test(m[2]) ? n * 60 : n;
}

function weeksOrDays(t) {
  let m = t.match(new RegExp(`(?:for|over)\\s*${NUM_RE}\\s*(week|day)s?`));
  if (m) return { n: num(m[1]), unit: m[2] };
  m = t.match(new RegExp(`${NUM_RE}[\\s-]*(week|day)s?`));
  if (m) return { n: num(m[1]), unit: m[2] };
  return null;
}

// ---------- kinds ----------
export const KINDS = {
  cookie: {
    words: /\b(cookie (exchange|swap|party)|cookie swap)\b/,
    title: 'Cookie Exchange',
  },
  potluck: {
    words: /\b(potluck|pot luck|friendsgiving|thanksgiving|dinner|bbq|barbecue|cookout|picnic|brunch|feast|party food|bring a dish|covered dish|block party|holiday party|christmas party|office party|eid|iftar|reunion)\b/,
    title: 'Potluck',
  },
  mealtrain: {
    words: /\b(meal train|meals? for|(?:dinners|lunches) for (?=[a-z])|new baby|newborn|surgery|recovering|recovery|bereave|funeral|sick|chemo|meal schedule|bring meals)\b/,
    title: 'Meal Train',
  },
  volunteer: {
    words: /\b(volunteers?|shifts?|booth|bake sale|car wash|clean ?up|food drive|fundraiser|carnival|fair|festival|book fair|concession|usher|setup crew|set up crew|tear ?down)\b/,
    title: 'Volunteer Sign-Up',
  },
  snack: {
    words: /\b(snacks?|team snack|game day|season|weekly|every (sunday|monday|tuesday|wednesday|thursday|friday|saturday)|rotation)\b/,
    title: 'Snack Schedule',
  },
  appointments: {
    words: /\b(conferences?|appointments?|office hours|meetings? with|interviews?|time slots?|1:1|one on one|tutoring slots?|photo sessions?|mini sessions?)\b/,
    title: 'Time Slot Sign-Up',
  },
  carpool: {
    words: /\b(carpool|car pool|rides?|driving|drivers?|drive the kids|pick ?up rotation)\b/,
    title: 'Carpool Sign-Up',
  },
  classroom: {
    words: /\b(class(room)? party|classroom|teacher|valentine|halloween party|field trip|school party|supplies|chaperones?)\b/,
    title: 'Class Party Sign-Up',
  },
};

const ORDER = ['cookie', 'mealtrain', 'appointments', 'carpool', 'classroom', 'potluck', 'volunteer', 'snack'];

// One-off parties. Checked before "snack", which reads "game day" as a season rotation,
// and again last, so any other party still gets a food list instead of "Item 1, 2, 3".
const WATCH_PARTY = /\b(super ?bowl|(?:game day|watch|viewing) party|tailgate|tailgating)\b/;
const ANY_PARTY = /\b(party|baby shower|bridal shower|housewarming|get[- ]together)\b/;

export function detectKind(text) {
  const t = text.toLowerCase();
  for (const k of ORDER) {
    if (k === 'snack' && WATCH_PARTY.test(t)) return 'potluck';
    if (k === 'potluck' && MEALS_OVER_DAYS.test(t) && !/\b(potluck|pot luck|party|from now)\b/.test(t)) return 'mealtrain';
    if (KINDS[k].words.test(t)) return k;
  }
  return ANY_PARTY.test(t) ? 'potluck' : 'list';
}

// "Lunch and dinner for Grandma for 5 days" is a meal train, "dinner for 12" is a potluck.
const MEALS_OVER_DAYS = new RegExp(`\\b(?:lunch|dinner|meal)s?\\b.*\\b(?:for|over)\\s+(?:a|${NUM_RE.slice(1, -1)})\\s+(?:days|weeks?)\\b`);

const OCCASIONS = ['friendsgiving', 'thanksgiving', 'christmas', 'holiday', 'halloween', 'valentine', 'easter',
  'eid', 'iftar', 'birthday', 'graduation', 'baby shower', 'bridal shower', 'family reunion', 'book fair',
  'bake sale', 'car wash', 'food drive', 'book club', 'fall festival', 'end of year', 'soccer', 'little league', 'flag football', 'lacrosse', 'volleyball', 'baseball',
  'basketball', 'softball', 'football', 'hockey', 'swim', 'dance', 'scout', 'pta', 'youth group', 'church',
  'neighborhood', 'block', 'spring', 'summer', 'staff', 'office', 'team', 'class'];

const cap = (s) => s.replace(/\b([a-z])/g, (c) => c.toUpperCase());

function makeTitle(text, kind) {
  const t = text.toLowerCase();
  const occ = OCCASIONS.find((o) => t.includes(o));
  const base = KINDS[kind]?.title || 'Sign-Up Sheet';
  // "Birthday party" is not a "Birthday Potluck": name these what the host called them.
  if (kind === 'potluck' && !KINDS.potluck.words.test(t)) {
    if (/\bsuper ?bowl\b/.test(t)) return 'Super Bowl Party';
    const named = t.match(/\b(game day party|watch party|viewing party|tailgate|baby shower|bridal shower|housewarming|birthday party|graduation party|pool party|retirement party|pizza party)\b/);
    return named ? cap(named[1]) : 'Party Sign-Up';
  }
  if (kind === 'classroom' && /\bfield trip|chaperones?\b/.test(t)) return 'Field Trip Chaperones';
  if (kind === 'classroom' && /\bteacher appreciation\b/.test(t)) return /\bweek\b/.test(t) ? 'Teacher Appreciation Week' : 'Teacher Appreciation Lunch';
  if (kind === 'snack' && /\bt-?ball\b/.test(t)) return 'T-Ball Snack Schedule';
  if (occ) {
    const o = cap(occ);
    if (kind === 'potluck' && (occ === 'friendsgiving' || occ === 'thanksgiving')) return `${o} Potluck`;
    if (kind === 'volunteer' && ['bake sale', 'car wash', 'food drive', 'book fair', 'fall festival'].includes(occ)) return `${o} Volunteers`;
    if (kind === 'snack') return `${o} Snack Schedule`;
    if (base.toLowerCase().includes(o.toLowerCase())) return base;
    return `${o} ${base}`;
  }
  return base;
}

// ---------- slot builders ----------
const slot = (label, capacity = 1, detail = '') => ({ label, capacity: Math.max(1, Math.min(99, capacity | 0)), detail });

function potluckSlots(t) {
  const n = headcount(t);
  const p = Number.isFinite(n) ? n : 16;
  const c = (per, min = 1) => Math.max(min, Math.ceil(p / per));
  const out = [
    slot('Main dish', c(8, 1), 'Serves 8+'),
    slot('Side dish', c(6, 2)),
    slot('Salad', c(12, 1)),
    slot('Bread or rolls', 1),
    slot('Dessert', c(8, 1)),
    slot('Drinks', c(10, 1)),
    slot('Plates, cups & napkins', 1),
    slot('Ice', 1),
  ];
  if (/\b(vegan|vegetarian|gluten)\b/.test(t)) out.splice(2, 0, slot('Vegetarian / vegan dish', 1));
  if (/\b(kids?|children|family)\b/.test(t)) out.push(slot('Kid-friendly dish', 1));
  if (/\b(thanksgiving|friendsgiving)\b/.test(t)) {
    out[0] = slot('Turkey or main', 1, 'Host has this? Delete it');
    out.splice(1, 0, slot('Stuffing', 1), slot('Mashed potatoes', 1), slot('Cranberry sauce', 1), slot('Pie', c(8, 2)));
    const di = out.findIndex((s) => s.label === 'Dessert');
    if (di >= 0) out.splice(di, 1);
  }
  return out;
}

function shiftSlots(t, range, fallbackLen = 0) {
  const r = range || { start: 9 * 60, end: 13 * 60 };
  const span = r.end - r.start;
  let len = shiftLength(t) || fallbackLen || (span <= 4 * 60 ? 60 : 120);
  if (span / len > MAX_SLOTS) len = Math.ceil(span / MAX_SLOTS);
  const per = perShift(t);
  const capacity = Number.isFinite(per) ? per : 2;
  const out = [];
  for (let s = r.start; s + len <= r.end + 1; s += len) {
    out.push(slot(`${prettyTime(s)} – ${prettyTime(Math.min(s + len, r.end))}`, capacity));
  }
  if (/\b(set ?up|setup)\b/.test(t)) out.unshift(slot('Set up', capacity, 'Before we open'));
  if (/\b(tear ?down|clean ?up after)\b/.test(t)) out.push(slot('Clean up', capacity, 'After we close'));
  if (/\bbake sale\b/.test(t)) out.unshift(slot('Bake something to donate', 10, 'Drop off at the start'));
  return out;
}

function appointmentSlots(t, range) {
  const r = range || { start: 15 * 60, end: 18 * 60 };
  let len = shiftLength(t) || 15;
  if ((r.end - r.start) / len > MAX_SLOTS) len = Math.ceil((r.end - r.start) / MAX_SLOTS);
  const out = [];
  for (let s = r.start; s + len <= r.end; s += len) out.push(slot(`${prettyTime(s)} – ${prettyTime(s + len)}`, 1));
  return out;
}

// ---------- repeating dates (snack rota, carpool, meal train) ----------
const MON = '(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?';
const MONTH_DAY = `(?:${MON}\\s+\\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?)`;
const WEEKDAY = '(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)';
const dayIndex = (s) => DAYS.findIndex((d) => d.startsWith(s.toLowerCase().slice(0, 3)));
const day = (iso) => new Date(iso + 'T00:00:00Z');

// Every weekday named in the line. Short names ("Mon/Wed/Fri") count only with a capital, so "fun in the sun" is safe.
function weekdaysIn(text) {
  const out = new Set();
  if (/\bweekdays?\b/i.test(text)) [1, 2, 3, 4, 5].forEach((d) => out.add(d));
  if (/\bweekends?\b/i.test(text)) [6, 0].forEach((d) => out.add(d));
  const name = `\\b(?:${WEEKDAY}(?:day)s?|(?:Sun|Mon|Tues?|Wed|Thu(?:rs?)?|Fri|Sat)s?)\\b`;
  const any = new RegExp(name, 'g');
  const line = text.replace(/\b(sun|mon|tues|wednes|thurs|fri|satur)day(s?)\b/gi, (m, d, s) => d.toLowerCase() + 'day' + s);
  const span = line.match(new RegExp(`(${name})\\s*(?:-|–|to|through|thru)\\s*(${name})`));
  if (span) {
    const to = dayIndex(span[2]);
    for (let d = dayIndex(span[1]), n = 0; n < 7; d = (d + 1) % 7, n++) { out.add(d); if (d === to) break; }
  }
  for (const m of line.match(any) || []) out.add(dayIndex(m));
  return out;
}

// "Mar 27", "Mar 27 and Apr 3", "Mar 27 to Apr 3" -> the dates, read forward from `from`.
function datesIn(clause, from) {
  const found = clause.match(new RegExp(MONTH_DAY, 'gi')) || [];
  const isos = found.map((x) => findDate(x, from));
  if (isos.length === 2 && new RegExp(`${MONTH_DAY}\\s*(?:-|–|to|through|thru)\\s*${MONTH_DAY}`, 'i').test(clause)) {
    const out = [];
    for (let d = day(isos[0]); isoDate(d) <= isos[1] && out.length < 100; d = addDays(d, 1)) out.push(isoDate(d));
    return out;
  }
  return isos;
}

// "Jan 9, Jan 16, Jan 23", "Jan 9, 16 and 23", "1/9, 1/16": two or more dates in a list (not a range)
// -> exactly those dates, sorted. A bare day borrows the month before it; "16 families" or "10am" is not a day.
const BARE_DAY = '\\d{1,2}(?:st|nd|rd|th)?(?!\\s*(?:am\\b|pm\\b|:|/|\\d|-|–))(?!\\s+(?!and\\b|at\\b|from\\b|in\\b)[a-z])';
const LIST_SEP = '\\s*(?:,|;|&|\\band\\b)\\s*(?:and\\s+)?';
function dateList(line, now) {
  const m = line.match(new RegExp(`\\b${MONTH_DAY}(?:${LIST_SEP}(?:\\b${MONTH_DAY}|${BARE_DAY}))+`, 'i'));
  if (!m) return null;
  const out = new Set();
  let month = '';
  for (const tok of m[0].match(new RegExp(`\\b${MONTH_DAY}|\\d{1,2}(?:st|nd|rd|th)?`, 'gi'))) {
    const md = tok.match(/^(\d{1,2})\/\d/);
    if (md) month = MONTHS[Number(md[1]) - 1] || month;
    else if (/^[a-z]/i.test(tok)) month = tok.match(/^[a-z]+/i)[0];
    const iso = findDate(/^\d{1,2}(?:st|nd|rd|th)?$/i.test(tok) ? `${month} ${tok}` : tok, now);
    if (iso) out.add(iso);
  }
  return out.size >= 2 ? [...out].sort() : null;
}

// Start, end, weekdays, skipped dates and how many, from one line.
function schedule(text, now, kind) {
  const today = utcDay(now);
  const skipRe = new RegExp(`\\b(?:skip(?:ping)?|except(?: for)?|not on|no (?:games?|practices?|snacks?|meals?|dinners?)(?: on)?|off)\\s+((?:${MONTH_DAY}(?:\\s*(?:,|and|&|-|–|to|through|thru)+\\s*(?:and\\s+)?)?)+)`, 'gi');
  const skipText = [];
  let line = text.replace(skipRe, (m, dates) => { skipText.push(dates); return ' '; });

  const list = dateList(line, now);
  if (list) {
    const start = day(list[0]);
    return { start, end: day(list.at(-1)), days: new Set(), skip: new Set(skipText.flatMap((c) => datesIn(c, start))), length: 0, many: 0, dates: list };
  }

  // "March 6 to May 22", "Jan 11 to 24", "until May 22". Already under way? Keep this year and start from today.
  let start = null, end = null;
  const range = line.match(new RegExp(`(${MONTH_DAY})\\s*(?:-|–|to|until|till|through|thru)\\s*(${MONTH_DAY}|\\d{1,2}(?:st|nd|rd|th)?(?!\\s*(?:am|pm|:|\\d|/)))`, 'i'));
  if (range) {
    const to = /^\d{1,2}(?:st|nd|rd|th)?$/i.test(range[2]) ? `${range[1].match(/^[a-z]+/i)?.[0] || ''} ${range[2]}` : range[2];
    start = day(findDate(range[1], now));
    end = day(findDate(to, now) || isoDate(start));
    if (end < start) start = today;
    line = line.replace(range[0], ' ');
  } else {
    const until = line.match(new RegExp(`\\b(?:until|till|through|thru|ending|ends)\\s+(?:on\\s+)?(${MONTH_DAY})`, 'i'));
    if (until) { end = day(findDate(until[1], now)); line = line.replace(until[0], ' '); }
    const first = line.match(new RegExp(MONTH_DAY, 'i'));
    if (first) start = day(findDate(first[0], now));
  }
  // "every Saturday in March and April", "starting in March"
  const months = !start && line.match(new RegExp(`\\b(in|during|for|starting|starts|from)\\s+(?:in\\s+|early\\s+)?(${MON})(?:\\s*(?:and|to|through|-|–)\\s*(${MON}))?(?![a-z]|\\s*\\d)`, 'i'));
  if (months && MONTHS.some((m) => m.startsWith(months[2].toLowerCase().replace('.', '')))) {
    const at = (s) => MONTHS.findIndex((m) => m.startsWith(s.toLowerCase().slice(0, 3)));
    const [a, b] = [at(months[2]), at(months[3] || months[2])];
    const year = today.getUTCFullYear() + (b < today.getUTCMonth() && b >= a ? 1 : 0);
    start = new Date(Date.UTC(year, a, 1));
    if (start < today) start = today;
    if (months[3] || !/^start|^from/i.test(months[1])) end = new Date(Date.UTC(year + (b < a ? 1 : 0), b + 1, 0));
  }

  // A weekday right after "starting" is the first day, not the day of the week to repeat on.
  const firstDay = line.match(new RegExp(`\\b(?:starting|starts|beginning|begins|from)\\s+(?:on\\s+)?(?:next\\s+|this\\s+)?(${WEEKDAY}(?:day)?)\\b(?!s|\\s*(?:-|–|to|through|thru)\\s*${WEEKDAY})`, 'i'));
  const rest = firstDay ? line.replace(firstDay[0], ' ') : line;
  let days = weekdaysIn(rest);
  const t = line.toLowerCase();
  if (kind === 'mealtrain') {
    const times = t.match(new RegExp(`\\b(once|twice|${NUM_RE.slice(1, -1)})\\s*(?:times|days|nights|x)?\\s*(?:a|per|each)\\s*week`));
    const n = times ? (times[1] === 'once' ? 1 : times[1] === 'twice' ? 2 : num(times[1])) : 0;
    if (!days.size && n) days = new Set([[], [3], [2, 4], [1, 3, 5], [1, 2, 4, 5], [1, 2, 3, 4, 5]][n] || []);
    // "Meals for Bob Monday for 5 days": one plain weekday is the start.
    else if (days.size === 1 && !/\bevery\b|\beach\b|\b[a-z]+days\b/.test(t)) {
      if (!start) start = day(findDate(rest, now));
      days = new Set();
    }
  }
  if (!start && firstDay) start = day(findDate(firstDay[0], now));

  const span = weeksOrDays(t);
  const long = t.match(new RegExp(`\\b(?:for|over)\\s+(?:a|one|${NUM_RE.slice(1, -1)})\\s+(week|month)s?\\b`));
  let length = span ? span.n * (span.unit === 'week' ? 7 : 1) : 0;
  if (!span && long) length = (long[1] === 'week' ? 7 : 30) * (num(long[0].match(/(?:for|over)\s+(\S+)/)[1]) || 1);
  const many = t.match(new RegExp(`${NUM_RE}\\s*(?:-\\s*)?(?:home\\s+)?(?:games?|practices|dates|meals|dinners|lunches|saturdays|sundays)\\b`));
  return { start, end, days, skip: new Set(skipText.flatMap((c) => datesIn(c, start || now))), length, many: many ? num(many[1]) : 0 };
}

function datedSlots(text, now, kind) {
  const t = text.toLowerCase();
  const today = utcDay(now);
  const s = schedule(text, now, kind);
  let { start, length } = s;
  const { end, days } = s;
  let per = 1;
  const each = t.match(new RegExp(`${NUM_RE}\\s*(?:famil(?:y|ies)|parents?|people|volunteers?|drivers?|snacks?|kids|players)?\\s*(?:per|each|a|every)\\s*(?:game|practice|week|day|date|time|meal)\\b`));
  if (kind !== 'mealtrain' && each && num(each[1]) <= 10) per = num(each[1]);

  let labels;
  if (kind === 'mealtrain') {
    if (!start) start = addDays(today, 1);
    if (!length) length = 14;
    labels = [/\bbreakfasts?\b/.test(t) && 'Breakfast', /\blunch(es)?\b/.test(t) && 'Lunch', /\b(dinners?|suppers?)\b/.test(t) && 'Dinner'].filter(Boolean);
    if (!labels.length) labels = ['Dinner'];
  } else {
    if (!days.size) days.add(start ? start.getUTCDay() : 6);
    if (!start) start = addDays(today, 1);
    // "12 families": one week each.
    const group = kind === 'snack' && per === 1 && t.match(new RegExp(`${NUM_RE}\\s*(?:families|players|kids|children|parents)\\b(?!\\s*(?:per|each|a|every)\\b)`));
    if (!length) length = 7 * (group && num(group[1]) >= 4 ? Math.min(26, num(group[1])) : /\bseason\b/.test(t) ? 10 : 8);
    if (kind === 'carpool') labels = /\b(both ways|there and back|to and from)\b/.test(t) ? ['Drive there', 'Drive back'] : ['Driver'];
    else if (/\bhalf ?time\b/.test(t) && /\b(after|post)[- ]?(the )?game\b/.test(t)) labels = ['Halftime snack', 'After-game snack'];
    else labels = [/\bgames?\b/.test(t) && !s.many ? 'Game snacks' : 'Snacks', ...(/\b(drinks?|water|juice)\b/.test(t) ? ['Drinks'] : [])];
  }

  const everyOther = /\bevery other (day|night)\b/.test(t) ? 'day' : /\b(every other (week|sun|mon|tue|wed|thu|fri|sat)|biweekly|every two weeks)/.test(t) ? 'week' : '';
  const out = [];
  if (s.dates) {
    for (const iso of s.dates) {
      if (s.skip.has(iso) || out.length + labels.length > MAX_SLOTS) continue;
      for (const l of labels) out.push({ ...slot(`${l} · ${prettyDate(iso)}`, per), date: iso });
    }
    return out;
  }
  let last = end || (s.many ? addDays(start, 730) : null);
  for (let i = 0, d = start, week = 0, seen = 0; i < 800 && out.length + labels.length <= MAX_SLOTS; i++, d = addDays(d, 1)) {
    const iso = isoDate(d);
    if (last && d > last) break;
    if (s.many && seen >= s.many) break;
    if (days.size && !days.has(d.getUTCDay())) continue;
    // "for 10 weeks" counts from the first real date, not from the day the line was typed.
    if (!last) last = addDays(d, length - 1);
    if (everyOther === 'day' && Math.round((d - start) / 86400000) % 2) continue;
    if (everyOther === 'week') { if (!week) week = d.getTime(); if (Math.floor((d.getTime() - week) / (7 * 86400000)) % 2) continue; }
    if (s.skip.has(iso)) continue;
    seen++;
    for (const l of labels) out.push({ ...slot(`${l} · ${prettyDate(iso)}`, per), date: iso });
  }
  return out;
}

// "nut-free", "no peanuts or dairy": people forget to say it twice, so it goes in the details.
function foodRules(t) {
  const FOOD = '(?:tree nuts|nuts?|peanuts?|gluten|dairy|eggs?|shellfish|pork|beef|meat|soy|sesame)';
  const no = new Set();
  for (const m of t.matchAll(new RegExp(`\\b(${FOOD})[- ]free\\b`, 'g'))) no.add(m[1]);
  for (const m of t.matchAll(new RegExp(`\\b(?:no|without|allergic to|allergy to)\\s+(${FOOD}(?:\\s*(?:,|and|or|&)\\s*(?:no\\s+)?${FOOD})*)\\b`, 'g'))) {
    for (const f of m[1].match(new RegExp(FOOD, 'g'))) no.add(f);
  }
  const names = [...new Set([...no].map((f) => ({ nut: 'nuts', peanut: 'peanuts', egg: 'eggs' }[f] || f)))];
  return names.length ? `Food rules: no ${names.join(', no ')}.` : '';
}

function classroomSlots(t) {
  const out = [
    slot('Snack', 2),
    slot('Drinks', 1),
    slot('Plates, cups & napkins', 1),
    slot('Craft supplies', 1),
    slot('Game or activity lead', 1),
    slot('Help on the day', 3),
    slot('Clean up', 2),
  ];
  if (/\bfield trip|chaperones?\b/.test(t)) {
    const m = t.match(new RegExp(`${NUM_RE}\\s*(?:parent\\s*)?chaperones?`));
    const n = m ? num(m[1]) : perShift(t);
    const out = [slot('Chaperone', Number.isFinite(n) ? n : 4, 'Stays with a small group all day')];
    if (/\b(drive|drivers?|carpool|cars?)\b/.test(t)) out.push(slot('Driver', 3, 'Takes kids in their own car'));
    else out.push(slot('Bus buddy', 2, 'Rides the bus, counts heads'));
    out.push(slot('Packed snacks & water', 1), slot('First aid kit & sunscreen', 1), slot('Spare lunch for anyone who forgets', 1));
    return out;
  }
  if (/\bteacher appreciation week\b/.test(t)) {
    return [
      slot('Monday · Breakfast or coffee for staff', 3),
      slot('Tuesday · Flowers for the classroom', 2),
      slot('Wednesday · Staff lunch: main dish', 3),
      slot('Wednesday · Staff lunch: salad or side', 3),
      slot('Wednesday · Staff lunch: dessert', 2),
      slot('Wednesday · Set up & clean up the lunch', 2),
      slot('Thursday · Snacks & drinks for the staff room', 3),
      slot('Friday · Class thank-you card', 1, 'Collect notes or drawings from the kids'),
      slot('Plates, cups & napkins', 1),
    ];
  }
  if (/\bteacher\b/.test(t) && /\b(appreciation|gift|lunch)\b/.test(t)) {
    return [slot('Main dish for staff lunch', 3), slot('Salad or side', 3), slot('Dessert', 2), slot('Drinks', 1), slot('Plates, cups & napkins', 1), slot('Thank-you card & flowers', 1)];
  }
  return out;
}

// Cookie exchange: bakers split across cookie kinds so nobody brings the same thing.
function cookieSlots(t) {
  const n = headcount(t);
  const bakers = Math.max(4, Math.min(40, Number.isFinite(n) ? n : 10));
  const dz = t.match(new RegExp(`${NUM_RE}\\s*dozen`));
  const detail = dz ? `${num(dz[1])} dozen each` : '';
  const kinds = ['Drop cookies (chocolate chip, oatmeal)', 'Cut-out or decorated (sugar, gingerbread)', 'Bars & brownies', 'Shortbread & butter cookies', 'No-bake & candy (fudge, bark)'];
  const out = kinds.map((k, i) => slot(k, Math.floor(bakers / kinds.length) + (i < bakers % kinds.length ? 1 : 0), detail));
  if (/\b(gluten|nut|allerg|vegan|dairy)/.test(t)) out.push(slot('Allergy-friendly batch (nut-free or gluten-free)', 1, detail));
  out.push(slot('Hot cocoa or coffee', 1), slot('Savory snack', 1, 'A break from sugar'), slot('Take-home boxes or tins', 1));
  return out;
}

// "Need: chips, salsa, cups and ice" or "bring: a, b, c"
export function explicitList(text) {
  const m = text.match(/(?:need(?:s|ed)?|bring|items?|list|we need|looking for)\s*:\s*(.+)$/i)
    || text.match(/:\s*(.+)$/);
  if (!m) return null;
  const parts = m[1].split(/\s*(?:,|;|\band\b|\n|•|\+)\s*/i).map((s) => s.trim().replace(/[.!]+$/, '')).filter(Boolean);
  if (parts.length < 2) return null;
  return parts.slice(0, MAX_SLOTS).map((p) => {
    const q = p.match(/^(\d+)\s*x?\s+(.+)$/i) || p.match(/^(.+?)\s*[x×]\s*(\d+)$/i);
    if (q) {
      const [n, label] = /^\d/.test(q[1]) ? [Number(q[1]), q[2]] : [Number(q[2]), q[1]];
      return slot(cap(label.trim()).slice(0, 80), n);
    }
    return slot(p.charAt(0).toUpperCase() + p.slice(1, 80), 1);
  });
}

// ---------- main ----------
export function parseSentence(input, now = new Date()) {
  const text = String(input || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  const t = text.toLowerCase();
  const kind = text ? detectKind(text) : 'list';
  const date = findDate(text, now);
  const range = findTimeRange(text);
  let slots = explicitList(text);
  let usedList = !!slots;

  if (!slots) {
    switch (kind) {
      case 'cookie': slots = cookieSlots(t); break;
      case 'potluck': slots = potluckSlots(t); break;
      case 'volunteer': slots = shiftSlots(t, range); break;
      case 'appointments': slots = appointmentSlots(t, range); break;
      case 'mealtrain': slots = datedSlots(text, now, 'mealtrain'); break;
      case 'snack': slots = datedSlots(text, now, 'snack'); break;
      case 'carpool': slots = datedSlots(text, now, 'carpool'); break;
      case 'classroom': slots = classroomSlots(t); break;
      default:
        slots = range ? shiftSlots(t, range) : [slot('Item 1', 1), slot('Item 2', 1), slot('Item 3', 1)];
    }
  }
  let title = usedList && kind === 'list' ? 'Sign-Up Sheet' : makeTitle(text, kind);
  if (kind === 'mealtrain') {
    const who = text.match(/\bfor\s+((?:the\s+)?[A-Z][\w'’-]+(?:\s+(?:and|&)\s+[A-Z][\w'’-]+)?(?:\s+family)?)/);
    if (who) title = `Meal Train for ${who[1]}`;
  }

  let location = '';
  const loc = text.match(/\b(?:at|@)\s+((?:the\s+)?[A-Z0-9][\w'’&.]*(?:\s+[A-Z][\w'’&.]*){0,4})/);
  if (loc && !/^\d{1,2}(?::\d{2})?\s*(am|pm)?$/i.test(loc[1]) && !MONTHS.some((mo) => loc[1].toLowerCase().startsWith(mo.slice(0, 3)))) {
    location = loc[1].trim();
  } else if (/\bmy (place|house|home)\b/i.test(text)) {
    location = 'My place';
  }

  const timeLine = usedList || ['volunteer', 'appointments'].includes(kind) ? ''
    : range ? (['potluck', 'classroom', 'list'].includes(kind) ? `${prettyTime(range.start)} – ${prettyTime(range.end)}` : '')
      : findStartTime(text);

  return {
    kind,
    title,
    date: ['snack', 'carpool', 'mealtrain'].includes(kind) && !usedList ? '' : date,
    time: timeLine,
    location,
    description: usedList || kind === 'cookie' ? '' : foodRules(t),
    slots: slots.slice(0, MAX_SLOTS),
  };
}
