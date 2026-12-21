import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makeServer } from '../server.mjs';
import { openDb } from '../src/db.mjs';
import { parseSentence } from '../src/parse.mjs';
import { TEMPLATES } from '../src/templates.mjs';

const NOW = new Date('2026-12-12T10:00:00Z');

async function withServer(fn, opts = {}) {
  const db = openDb(':memory:');
  const srv = makeServer({ db, base: 'http://localhost', ...opts });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = null; }
    return { status: res.status, json, text, headers: res.headers };
  };
  try { await fn(call, db); } finally { srv.close(); db.close(); }
}

const SHEET = { title: 'Potluck <script>', date: '2026-12-20', slots: [{ label: 'Dessert', capacity: 1 }, { label: 'Sides', capacity: 2 }] };

test('parser: every kind gives a usable sheet', () => {
  const cases = {
    'Friendsgiving potluck at my place on Nov 27 for 12 people': ['potluck', 'Friendsgiving Potluck'],
    'Bake sale volunteers Saturday 9am to 1pm, 3 volunteers per shift': ['volunteer', 'Bake Sale Volunteers'],
    'Meal train for the Garcias, new baby, dinners for 2 weeks starting Jan 5': ['mealtrain', 'Meal Train for the Garcias'],
    'Soccer team snacks every Saturday for 10 weeks': ['snack', 'Soccer Snack Schedule'],
    'Parent teacher conferences Dec 18 from 3 to 6pm, 15 minute slots': ['appointments'],
  };
  for (const [s, [kind, title]] of Object.entries(cases)) {
    const r = parseSentence(s, NOW);
    assert.equal(r.kind, kind, s);
    if (title) assert.equal(r.title, title, s);
    assert.ok(r.slots.length >= 3 && r.slots.length <= 60, s);
  }
  const shifts = parseSentence('Bake sale volunteers Saturday 9am to 1pm, 3 volunteers per shift', NOW);
  assert.deepEqual(shifts.slots.filter((x) => x.label.includes('–')).map((x) => [x.label, x.capacity]),
    [['9am – 10am', 3], ['10am – 11am', 3], ['11am – 12pm', 3], ['12pm – 1pm', 3]]);
  assert.equal(shifts.date, '2026-12-19');
  assert.equal(parseSentence('Parent teacher conferences Dec 18 from 3 to 6pm, 15 minute slots', NOW).slots.length, 12);
  assert.equal(parseSentence('Meal train for the Garcias, dinners for 2 weeks starting Jan 5', NOW).slots.length, 14);
  assert.equal(parseSentence('Soccer team snacks every Saturday for 10 weeks', NOW).slots[0].label, 'Snacks · Sat, Dec 19');
  const list = parseSentence('Need: chips, salsa, 2 x ice, cups and napkins', NOW);
  assert.deepEqual(list.slots.map((x) => [x.label, x.capacity]), [['Chips', 1], ['Salsa', 1], ['Ice', 2], ['Cups', 1], ['Napkins', 1]]);
  assert.equal(parseSentence('Office party Dec 19 at Riverside Hall 6-9pm', NOW).location, 'Riverside Hall');
  assert.ok(parseSentence('', NOW).slots.length >= 1);
  assert.ok(parseSentence('x'.repeat(5000), NOW).slots.length >= 1);
});

test('parser: cookie exchange, field trip, teacher appreciation', () => {
  const c = parseSentence('Christmas cookie exchange Dec 19 for 10 people, 2 dozen each', NOW);
  assert.equal(c.kind, 'cookie');
  assert.equal(c.title, 'Christmas Cookie Exchange');
  const kinds = c.slots.filter((x) => x.detail === '2 dozen each');
  assert.equal(kinds.length, 5);
  assert.equal(kinds.reduce((n, x) => n + x.capacity, 0), 10, 'bakers split across kinds');
  assert.ok(parseSentence('Cookie swap, nut-free please', NOW).slots.some((x) => x.label.startsWith('Allergy-friendly')));

  const f = parseSentence('Zoo field trip Mar 12, need 6 chaperones', NOW);
  assert.equal(f.title, 'Field Trip Chaperones');
  assert.deepEqual([f.slots[0].label, f.slots[0].capacity], ['Chaperone', 6]);
  assert.ok(f.slots.some((x) => x.label === 'Bus buddy'));
  assert.ok(parseSentence('Museum field trip May 2 by car, 4 chaperones', NOW).slots.some((x) => x.label === 'Driver'));

  const w = parseSentence('Teacher appreciation week May 3 to 7', NOW);
  assert.equal(w.title, 'Teacher Appreciation Week');
  assert.ok(w.slots[0].label.startsWith('Monday'));
  assert.ok(w.slots.some((x) => x.label.startsWith('Friday')));
  assert.equal(parseSentence('Teacher appreciation staff lunch May 6', NOW).title, 'Teacher Appreciation Lunch');
});

test('parser: season snack schedules start, stop and skip on the dates given', () => {
  const now = new Date('2026-12-20T10:00:00Z');
  const p = (s) => parseSentence(s, now);
  const dates = (s) => p(s).slots.map((x) => x.date);
  const ten = dates('Soccer snacks every Saturday for 10 weeks starting March 6');
  assert.deepEqual([ten.length, ten[0], ten.at(-1)], [10, '2027-03-06', '2027-05-08']);
  const range = dates('Baseball snack schedule Saturdays March 6 to May 22');
  assert.deepEqual([range.length, range.at(-1)], [12, '2027-05-22']);
  assert.ok(!dates('Soccer snacks every Saturday for 10 weeks starting March 6, skip March 27').includes('2027-03-27'));
  assert.deepEqual(dates('Softball snacks Tuesdays and Thursdays for 2 weeks starting March 9'), ['2027-03-09', '2027-03-11', '2027-03-16', '2027-03-18']);
  const games = p('T-ball snacks on Saturdays for 8 games starting April 3');
  assert.deepEqual([games.title, games.slots.length], ['T-Ball Snack Schedule', 8]);
  assert.equal(p('Softball snacks every Saturday').title, 'Softball Snack Schedule');
  assert.equal(p('Basketball snacks every Sunday').title, 'Basketball Snack Schedule');
  assert.deepEqual(p('Soccer snacks and drinks Saturdays for 2 weeks starting March 6').slots.map((x) => x.label),
    ['Snacks · Sat, Mar 6', 'Drinks · Sat, Mar 6', 'Snacks · Sat, Mar 13', 'Drinks · Sat, Mar 13']);
  assert.deepEqual(p('Soccer halftime and after-game snacks Saturdays for 1 week').slots.map((x) => x.label.split(' · ')[0]), ['Halftime snack', 'After-game snack']);
  const two = p('Team snacks on Saturdays in March, 2 families per game, no nuts');
  assert.ok(two.slots.length === 4 && two.slots.every((x) => x.capacity === 2));
  assert.equal(two.description, 'Food rules: no nuts.');
  // typed in the middle of the season: start from today, not next year
  assert.equal(parseSentence('Baseball snacks every Saturday March 6 to May 22', new Date('2027-04-01T10:00:00Z')).slots[0].date, '2027-04-03');
});

test('parser: a list of dates gives exactly those dates', () => {
  const now = new Date('2026-12-20T10:00:00Z');
  const p = (s) => parseSentence(s, now);
  const dates = (s) => p(s).slots.map((x) => x.date);
  const three = ['2027-01-09', '2027-01-16', '2027-01-23'];
  assert.deepEqual(dates('Soccer snacks Jan 9, Jan 16, Jan 23'), three);
  assert.deepEqual(dates('Soccer snacks Jan 9, Jan 16 and Jan 23'), three);
  assert.deepEqual(dates('Soccer snacks on Jan 9, 16 and 23'), three);
  assert.deepEqual(dates('Soccer snacks 1/9, 1/16, 1/23'), three);
  // the list wins over a weekday or a length, and still skips and doubles up
  assert.deepEqual(dates('Soccer snacks every Saturday Jan 9, Jan 16, Jan 23, Jan 30, skip Jan 16'), ['2027-01-09', '2027-01-23', '2027-01-30']);
  const two = p('Soccer snacks and drinks Jan 9, Jan 16, 2 families per game');
  assert.deepEqual([two.slots.length, two.slots.every((x) => x.capacity === 2)], [4, true]);
  // dates out of order or across New Year come out in order
  assert.deepEqual(dates('Hockey snacks Jan 2, Dec 27, Jan 9'), ['2026-12-27', '2027-01-02', '2027-01-09']);
  // a meal train on set dates
  assert.deepEqual(dates('Meal train for the Lee family Jan 5, Jan 7, Jan 12'), ['2027-01-05', '2027-01-07', '2027-01-12']);
  // unchanged: one date still starts a rotation, a range is still a range
  assert.equal(dates('Soccer snacks every Saturday starting Jan 9').length, 8);
  assert.equal(dates('Baseball snack schedule Saturdays March 6 to May 22').length, 12);
});

test('parser: meal trains on set days', () => {
  const now = new Date('2026-12-20T10:00:00Z');
  const p = (s) => parseSentence(s, now);
  const r = p('Meals for the Lee family every Monday, Wednesday and Friday for 3 weeks starting Jan 11');
  assert.equal(r.title, 'Meal Train for the Lee family');
  assert.deepEqual([r.slots.length, r.slots[1].date, r.slots.at(-1).date], [9, '2027-01-13', '2027-01-29']);
  const w = p('Meal train for Tom, weekdays only, for 2 weeks starting January 4, no nuts or dairy, drop off by 5:30pm');
  assert.deepEqual([w.slots.length, w.time, w.description], [10, '5:30pm', 'Food rules: no nuts, no dairy.']);
  assert.equal(p('Meal train Jan 11 to 24 for the Patel family').slots.length, 14);
  assert.equal(p('Meal train for Ana starting Monday for 10 days').slots.length, 10);
  assert.equal(p('Dinners for the Smiths 3 times a week for 2 weeks starting Jan 4').slots.length, 6);
  const both = p('Lunch and dinner for Grandma for 5 days starting Jan 6');
  assert.deepEqual([both.kind, both.slots.length, both.slots[1].label], ['mealtrain', 10, 'Dinner · Wed, Jan 6']);
  for (const s of ['dinner for 12 friends Saturday at 6pm', 'Family dinner potluck for 2 weeks from now']) assert.equal(p(s).kind, 'potluck', s);
});

test('snack and meal train pages: the slot counts are what the parser really makes', () => {
  for (const slug of ['snack-sign-up-sheet', 'meal-train-sign-up']) {
    const t = TEMPLATES.find((x) => x.slug === slug);
    for (const [line, n] of t.table.rows) {
      const r = parseSentence(line, new Date('2026-12-20T10:00:00Z'));
      assert.equal(String(r.slots.length), n, line);
      assert.equal(r.kind, slug.startsWith('snack') ? 'snack' : 'mealtrain', line);
    }
  }
});

test('editor: a renamed dated slot moves its own date', async () => {
  const js = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  const src = js.match(/function dateInLabel[\s\S]*?\r?\n    }\r?\n/)[0];
  const dateInLabel = new Function(`${src}; return dateInLabel;`)();
  assert.equal(dateInLabel('Snacks · Sun, Mar 7', '2027-03-06'), '2027-03-07');
  assert.equal(dateInLabel('Dinner · Fri, Jan 1', '2026-12-31'), '2027-01-01');
  assert.equal(dateInLabel('Snacks and drinks', '2027-03-06'), '2027-03-06');
  assert.equal(dateInLabel('Snacks · Feb 30', '2027-03-06'), '2027-03-06');
});

test('parser: "3-4 people" is not read as a time', () => {
  const r = parseSentence('dinner for 3-4 people', NOW);
  assert.equal(r.kind, 'potluck');
  assert.equal(r.time, '');
});

test('sheet lifecycle: create, claim, full, unclaim, edit, export', async () => {
  await withServer(async (call) => {
    const c = await call('POST', '/api/sheets', SHEET);
    assert.equal(c.status, 201);
    const { id, adminKey } = c.json;
    assert.match(id, /^[A-Za-z0-9]{8}$/);

    // public page escapes the title and hides the admin key
    const page = await call('GET', `/s/${id}`);
    assert.equal(page.status, 200);
    assert.ok(page.text.includes('Potluck &lt;script&gt;'));
    assert.ok(!page.text.includes('<script>"') && !page.text.includes(adminKey));

    const pub = await call('GET', `/api/sheets/${id}`);
    const [dessert, sides] = pub.json.slots;

    const a = await call('POST', `/api/sheets/${id}/claims`, { slotId: dessert.id, name: 'Ana', contact: 'ana@example.com', note: 'brownies' });
    assert.equal(a.status, 201);
    assert.equal(a.json.sheet.slots[0].claims[0].contact, undefined, 'contact is never public');

    const b = await call('POST', `/api/sheets/${id}/claims`, { slotId: dessert.id, name: 'Ben' });
    assert.equal(b.status, 409, 'full slot refuses');

    const noName = await call('POST', `/api/sheets/${id}/claims`, { slotId: sides.id, name: '  ' });
    assert.equal(noName.status, 400);

    // only the claimer or organizer can remove
    const wrong = await call('DELETE', `/api/sheets/${id}/claims/${a.json.claimId}`, null, { 'x-edit-key': 'nope' });
    assert.equal(wrong.status, 403);
    const right = await call('DELETE', `/api/sheets/${id}/claims/${a.json.claimId}`, null, { 'x-edit-key': a.json.editKey });
    assert.equal(right.status, 200);
    assert.equal(right.json.sheet.slots[0].claims.length, 0);

    const s1 = await call('POST', `/api/sheets/${id}/claims`, { slotId: sides.id, name: '=HYPERLINK("x")', contact: '555' });
    assert.equal(s1.status, 201);

    // organizer sees contacts; capacity never drops below sign-ups
    const admin = await call('GET', `/api/sheets/${id}?k=${adminKey}`);
    assert.equal(admin.json.slots[1].claims[0].contact, '555');
    const upd = await call('PUT', `/api/sheets/${id}?k=${adminKey}`, {
      title: 'Holiday Potluck', closed: true,
      slots: [{ id: sides.id, label: 'Side dish', capacity: 0 }, { label: 'Drinks', capacity: 3 }],
    });
    assert.equal(upd.status, 200);
    assert.deepEqual(upd.json.slots.map((s) => [s.label, s.capacity, s.claims.length]), [['Side dish', 1, 1], ['Drinks', 3, 0]]);
    const badKey = await call('PUT', `/api/sheets/${id}?k=wrong`, { title: 'x', slots: [{ label: 'a' }] });
    assert.equal(badKey.status, 403);

    const closed = await call('POST', `/api/sheets/${id}/claims`, { slotId: upd.json.slots[1].id, name: 'Cy' });
    assert.equal(closed.status, 409, 'closed sheet refuses');

    const csv = await call('GET', `/api/sheets/${id}/export.csv?k=${adminKey}`);
    assert.equal(csv.status, 200);
    assert.ok(csv.text.includes(`"'=HYPERLINK(""x"")"`), 'formula injection neutralised');
    assert.equal((await call('GET', `/api/sheets/${id}/export.csv?k=bad`)).status, 403);

    assert.equal((await call('GET', `/e/${id}?k=${adminKey}`)).status, 200);
    assert.equal((await call('GET', `/e/${id}?k=bad`)).status, 404);
  });
});

test('validation and limits', async () => {
  await withServer(async (call) => {
    assert.equal((await call('POST', '/api/sheets', { title: '', slots: [{ label: 'a' }] })).status, 400);
    assert.equal((await call('POST', '/api/sheets', { title: 'x', slots: [] })).status, 400);
    const many = await call('POST', '/api/sheets', { title: 'x', slots: Array.from({ length: 200 }, (_, i) => ({ label: 'S' + i, capacity: 1000 })) });
    const s = await call('GET', `/api/sheets/${many.json.id}`);
    assert.equal(s.json.slots.length, 60);
    assert.equal(s.json.slots[0].capacity, 99);
    const hp = await call('POST', '/api/sheets', { ...SHEET, website: 'spam' });
    assert.equal(hp.json.id, 'x', 'honeypot is silently dropped');
    assert.equal((await call('GET', '/s/zzzzzzzz')).status, 404);
  });
});

test('potluck page: the dish table is what the parser really makes', () => {
  const t = TEMPLATES.find((x) => x.slug === 'potluck-sign-up-sheet');
  for (const [n, ...want] of t.table.rows) {
    const { slots } = parseSentence(`Potluck Saturday for ${n} people`);
    const cap = (l) => String(slots.find((s) => s.label === l).capacity);
    assert.deepEqual(want, ['Main dish', 'Side dish', 'Salad', 'Dessert'].map(cap), `${n} guests`);
  }
});

test('pages: home, templates, sitemap, robots', async () => {
  await withServer(async (call) => {
    assert.equal((await call('GET', '/')).status, 200);
    for (const t of TEMPLATES) {
      const r = await call('GET', `/${t.slug}`);
      assert.equal(r.status, 200, t.slug);
      assert.ok(t.title.length <= 60, `title too long: ${t.slug}`);
      assert.ok(t.desc.length <= 155, `desc too long: ${t.slug}`);
    }
    for (const t of TEMPLATES.filter((x) => x.related)) {
      for (const r of t.related) assert.ok(TEMPLATES.some((x) => x.slug === r), `${t.slug} links to missing ${r}`);
    }
    for (const t of TEMPLATES.filter((x) => x.steps)) {
      assert.ok(t.related.length >= 2, `${t.slug} needs 2+ related links`);
      const inbound = TEMPLATES.filter((x) => x.related?.includes(t.slug)).length;
      assert.ok(inbound >= 2, `${t.slug} needs links from 2+ pages`);
      const r = await call('GET', `/${t.slug}`);
      assert.ok(r.text.includes('What to put on the sheet') && r.text.includes('Related sheets'), t.slug);
      assert.equal((r.text.match(/<h1>/g) || []).length, 1, t.slug);
      assert.ok(r.text.includes(`<link rel="canonical" href="http://localhost/${t.slug}">`), t.slug);
      assert.ok(!/\$\d|Pro\b/.test(t.intro.join(' ') + JSON.stringify(t.what) + t.tips.join(' ') + JSON.stringify(t.faq)), `${t.slug} must not sell Pro`);
    }
    const sm = await call('GET', '/sitemap.xml');
    assert.equal((sm.text.match(/<loc>/g) || []).length, TEMPLATES.length + 3);
    assert.equal((await call('GET', '/pro')).status, 200);
    assert.ok((await call('GET', '/robots.txt')).text.includes('Disallow: /s/'));
    const n = await call('GET', '/new?q=' + encodeURIComponent('Soccer snacks every Saturday for 10 weeks'));
    assert.equal(n.status, 200);
    assert.ok(n.text.includes('Snacks · Sat'));
  });
});

// ---------- Pro ----------
import { makeCompKey } from '../src/pro.mjs';
import { tzOffset, localToUtc, reminderAt, queueDueReminders, sendQueued } from '../src/remind.mjs';
import { sigv4SigningKey, makeMailer } from '../src/mail.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const fakeMailer = () => {
  const sent = [];
  return { sent, enabled: true, provider: 'test', async send(m) { sent.push(m); return { ok: true }; } };
};

test('pro: comp key unlocks settings, logo and colour; free sheets cannot', async () => {
  process.env.STATS_KEY = 'stats-test-key';
  await withServer(async (call) => {
    const { id, adminKey } = (await call('POST', '/api/sheets', SHEET)).json;
    const k = `?k=${adminKey}`;
    assert.equal((await call('PUT', `/api/sheets/${id}/settings${k}`, { accent: '#225588' })).status, 402, 'free sheet refuses Pro settings');
    assert.equal((await call('POST', '/api/pro/keys?k=wrong', {})).status, 404);
    const comp = (await call('POST', '/api/pro/keys?k=stats-test-key', { email: 'o@example.com' })).json;
    assert.match(comp.key, /^SPRO-/);
    assert.equal((await call('POST', `/api/sheets/${id}/pro?k=bad`, { key: comp.key })).status, 403);
    assert.equal((await call('POST', `/api/sheets/${id}/pro${k}`, { key: 'not a key' })).status, 400);
    const on = await call('POST', `/api/sheets/${id}/pro${k}`, { key: comp.key });
    assert.equal(on.status, 200);
    assert.equal(on.json.sheet.pro, true);

    const light = await call('PUT', `/api/sheets/${id}/settings${k}`, { accent: '#ffee99' });
    assert.equal(light.status, 400, 'too-light colour refused');
    const set = await call('PUT', `/api/sheets/${id}/settings${k}`, { accent: '#225588', notifySignups: true, organizerEmail: 'o@example.com', tz: 'America/Chicago' });
    assert.equal(set.status, 200);
    assert.equal(set.json.sheet.savedAccent, '#225588');
    assert.equal(set.json.sheet.tz, 'America/Chicago');
    assert.equal((await call('PUT', `/api/sheets/${id}/settings${k}`, { notifySignups: true, organizerEmail: '' })).status, 400, 'alerts need an email');

    const bad = await call('PUT', `/api/sheets/${id}/logo${k}`, { image: 'data:image/png;base64,' + Buffer.from('<svg>').toString('base64') });
    assert.equal(bad.status, 415, 'non-image refused');
    const big = await call('PUT', `/api/sheets/${id}/logo${k}`, { image: 'data:image/png;base64,' + Buffer.concat([PNG, Buffer.alloc(210 * 1024)]).toString('base64') });
    assert.equal(big.status, 413);
    const logo = await call('PUT', `/api/sheets/${id}/logo${k}`, { image: 'data:image/png;base64,' + PNG.toString('base64') });
    assert.equal(logo.status, 200);
    const img = await fetchRaw(call, logo.json.sheet.logo);
    assert.equal(img.headers.get('content-type'), 'image/png');

    const page = await call('GET', `/s/${id}`);
    assert.ok(page.text.includes('--accent:#225588'), 'accent on public page');
    assert.ok(page.text.includes('class="org-logo"'), 'logo on public page');
    assert.ok(!page.text.includes(comp.key), 'key never on the public page');
    const pub = (await call('GET', `/api/sheets/${id}`)).json;
    assert.equal(pub.organizerEmail, undefined);
    assert.equal(pub.proKeyHint, undefined);

    // the remembered key carries to a new sheet; a made-up key does not
    assert.equal((await call('POST', '/api/sheets', { ...SHEET, proKey: comp.key })).json.pro, true);
    assert.equal((await call('POST', '/api/sheets', { ...SHEET, proKey: 'SPRO-madeupmadeupmadeup' })).json.pro, false);

    const off = await call('DELETE', `/api/sheets/${id}/pro${k}`);
    assert.equal(off.json.sheet.pro, false);
    assert.ok(!(await call('GET', `/s/${id}`)).text.includes('--accent:#225588'), 'colour gone without Pro');
    assert.equal((await call('GET', `/logo/${id}`)).status, 404, 'logo hidden without Pro');
  });
});

async function fetchRaw(call, path) {
  const r = await call('GET', path);
  return r;
}

test('pro: Lemon Squeezy keys are checked against our store', async () => {
  const reply = {
    'good-key-1234567890': { valid: true, license_key: { status: 'active' }, meta: { store_id: 42, customer_email: 'a@b.co', variant_name: 'Monthly' } },
    'other-store-12345678': { valid: true, license_key: { status: 'active' }, meta: { store_id: 7 } },
    'expired-key-12345678': { valid: false, license_key: { status: 'expired' }, meta: { store_id: 42 } },
  };
  const fetchImpl = async (url, init) => {
    const key = new URLSearchParams(init.body).get('license_key');
    return new Response(JSON.stringify(reply[key] || { valid: false, error: 'license_key not found.' }), { status: reply[key] ? 200 : 404 });
  };
  await withServer(async (call, db) => {
    const { id, adminKey } = (await call('POST', '/api/sheets', SHEET)).json;
    const k = `?k=${adminKey}`;
    assert.equal((await call('POST', `/api/sheets/${id}/pro${k}`, { key: 'other-store-12345678' })).status, 402);
    const exp = await call('POST', `/api/sheets/${id}/pro${k}`, { key: 'expired-key-12345678' });
    assert.equal(exp.status, 402);
    assert.match(exp.json.error, /expired/);
    assert.equal((await call('POST', `/api/sheets/${id}/pro${k}`, { key: 'unknown-key-12345678' })).status, 402);
    const ok = await call('POST', `/api/sheets/${id}/pro${k}`, { key: 'good-key-1234567890' });
    assert.equal(ok.status, 200);
    assert.equal(db.getKey('good-key-1234567890').email, 'a@b.co');
  }, { proOpts: { storeId: '42', fetchImpl } });
  // without a store id, Lemon Squeezy keys are not accepted at all
  await withServer(async (call) => {
    const { id, adminKey } = (await call('POST', '/api/sheets', SHEET)).json;
    assert.equal((await call('POST', `/api/sheets/${id}/pro?k=${adminKey}`, { key: 'good-key-1234567890' })).status, 503);
  }, { proOpts: { storeId: '', fetchImpl } });
});

test('reminders: time zones, due window, opt-in, alerts', async () => {
  // 09:00 in New York on Dec 19 is 14:00 UTC; in Sydney (summer, +11) it is 22:00 UTC the day before.
  assert.equal(new Date(localToUtc('2026-12-19', 9, 'America/New_York')).toISOString(), '2026-12-19T14:00:00.000Z');
  assert.equal(new Date(localToUtc('2026-12-19', 9, 'Australia/Sydney')).toISOString(), '2026-12-18T22:00:00.000Z');
  assert.equal(new Date(localToUtc('2026-07-01', 9, 'America/Los_Angeles')).toISOString(), '2026-07-01T16:00:00.000Z');
  assert.equal(tzOffset(Date.UTC(2026, 0, 1), 'UTC'), 0);
  assert.equal(new Date(reminderAt('2026-12-20', 'America/New_York')).toISOString(), '2026-12-19T14:00:00.000Z');

  const mailer = fakeMailer();
  // a date in the future, so the sign-ups below are always made before the reminder is due
  const eventDay = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  await withServer(async (call, db) => {
    const comp = makeCompKey(db, {});
    const { id, adminKey } = (await call('POST', '/api/sheets', { ...SHEET, date: eventDay, tz: 'America/New_York', proKey: comp.key })).json;
    await call('PUT', `/api/sheets/${id}/settings?k=${adminKey}`, { notifySignups: true, organizerEmail: 'org@example.com' });
    const slots = (await call('GET', `/api/sheets/${id}`)).json.slots;
    const a = await call('POST', `/api/sheets/${id}/claims`, { slotId: slots[0].id, name: 'Ana', contact: 'ana@example.com', remind: true });
    assert.equal(a.json.remind, true);
    const b = await call('POST', `/api/sheets/${id}/claims`, { slotId: slots[1].id, name: 'Ben', contact: '555-1234', remind: true });
    assert.equal(b.json.remind, false, 'a phone number cannot get an email reminder');
    await call('POST', `/api/sheets/${id}/claims`, { slotId: slots[1].id, name: 'Cy', contact: 'cy@example.com' });

    // one organizer alert per sign-up
    assert.equal(await sendQueued(db, mailer), 3);
    assert.ok(mailer.sent.every((m) => m.to === 'org@example.com'));
    assert.match(mailer.sent[0].subject, /Ana signed up: Dessert/);
    assert.ok(mailer.sent[0].text.includes(`/e/${id}?k=${adminKey}`));

    const at = reminderAt(eventDay, 'America/New_York');
    assert.equal(queueDueReminders(db, 'https://signupsy.test', at - 60_000), 0, 'not before 9am the day before');
    // only Ana asked for a reminder with an email address
    assert.equal(queueDueReminders(db, 'https://signupsy.test', at + 60_000), 1);
    assert.equal(queueDueReminders(db, 'https://signupsy.test', at + 40 * 3600_000), 0, 'not after the day is over');
  }, { mailer });
});

test('reminders: a sign-up made before 9am the day before gets exactly one email', async () => {
  const mailer = fakeMailer();
  await withServer(async (call, db) => {
    const comp = makeCompKey(db, {});
    const future = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const { id } = (await call('POST', '/api/sheets', { ...SHEET, date: '', tz: 'Europe/London', proKey: comp.key, slots: [{ label: 'Snacks', date: future }] })).json;
    const slot = (await call('GET', `/api/sheets/${id}`)).json.slots[0];
    assert.equal(slot.date, future);
    const c = await call('POST', `/api/sheets/${id}/claims`, { slotId: slot.id, name: 'Dee', contact: 'dee@example.com', note: 'apples', remind: true });
    const at = reminderAt(future, "Europe/London");
    assert.equal(queueDueReminders(db, 'https://signupsy.test', at + 1000), 1);
    assert.equal(queueDueReminders(db, 'https://signupsy.test', at + 2000), 0, 'never twice');
    assert.equal(await sendQueued(db, mailer), 1);
    const m = mailer.sent[0];
    assert.equal(m.to, 'dee@example.com');
    assert.match(m.subject, /^Reminder: Snacks · \w{3}, \w{3} \d+ \(Potluck <script>\)$/);
    assert.ok(m.text.includes(`#r=${c.json.claimId}.${c.json.editKey}`), 'remove link in the email');
    assert.ok(m.text.includes('Your note: apples'));
    // someone who signs up after 9am the day before gets no reminder
    const queued = [];
    const fakeDb = { reminderCandidates: () => [{ claim_id: 9, name: 'Lu', contact: 'lu@x.co', note: '', edit_key: 'k', slot_label: 'Snacks', slot_detail: '', slot_date: future, sheet_id: id, title: 'T', event_date: '', event_time: '', location: '', organizer: '', organizer_email: '', tz: 'Europe/London', claimed_at: new Date(at + 3600_000).toISOString() }], queueEmail: (e) => queued.push(e) };
    assert.equal(queueDueReminders(fakeDb, 'https://signupsy.test', at + 2 * 3600_000), 0);
    assert.equal(queued.length, 0);
  }, { mailer });
});

test('mail: SigV4 signing key matches the AWS documented example; log mode sends nothing', async () => {
  assert.equal(sigv4SigningKey('wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', '20120215', 'us-east-1', 'iam').toString('hex'),
    'f4780e2d9f65fa895f9c67b32ce1baf0b0d8a43505a000a1a9e090d414db404d');
  const m = makeMailer({});
  assert.equal(m.provider, 'log');
  assert.equal(m.enabled, false);
  let called = null;
  const ses = makeMailer({ AWS_ACCESS_KEY_ID: 'AKID', AWS_SECRET_ACCESS_KEY: 'secret', MAIL_FROM: 'Signupsy <r@x.co>' }, async (url, init) => { called = { url, init }; return new Response('{}', { status: 200 }); });
  assert.equal(ses.provider, 'ses');
  assert.deepEqual(await ses.send({ to: 'a@b.co', subject: 'Hi', text: 'Body', replyTo: 'o@x.co' }), { ok: true });
  assert.equal(called.url, 'https://email.us-east-1.amazonaws.com/v2/email/outbound-emails');
  assert.match(called.init.headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKID\/\d{8}\/us-east-1\/ses\/aws4_request, SignedHeaders=content-type;host;x-amz-date, Signature=[0-9a-f]{64}$/);
  assert.deepEqual(JSON.parse(called.init.body).ReplyToAddresses, ['o@x.co']);
});

test('installable: manifest, icons, service worker, offline page', async () => {
  await withServer(async (call) => {
    const home = await call('GET', '/');
    assert.ok(home.text.includes('<link rel="manifest" href="/manifest.webmanifest">'));
    assert.ok(home.text.includes('apple-touch-icon.png'));
    const m = await call('GET', '/manifest.webmanifest');
    assert.equal(m.headers.get('content-type'), 'application/manifest+json');
    assert.equal(m.json.display, 'standalone');
    for (const i of m.json.icons) assert.equal((await call('GET', i.src)).status, 200, i.src);
    assert.ok(m.json.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'));
    const sw = await call('GET', '/sw.js');
    assert.equal(sw.headers.get('cache-control'), 'no-cache');
    assert.match(sw.headers.get('content-type'), /javascript/);
    // everything the worker pre-caches must exist, with the same versions the pages use
    const shell = JSON.parse(sw.text.match(/const SHELL = (\[.*?\]);/)[1].replace(/'/g, '"'));
    for (const u of shell) assert.equal((await call('GET', u)).status, 200, u);
    assert.ok(shell.includes(home.text.match(/href="(\/app\.css\?v=\d+)"/)[1]), 'css version matches');
    assert.ok(shell.includes(home.text.match(/src="(\/app\.js\?v=\d+)"/)[1]), 'js version matches');
    assert.equal((await call('GET', '/apple-touch-icon.png')).status, 200);
  });
});

test('analytics: the studio GA tag is on public pages only, and nothing typed reaches Google', async () => {
  const { GA_SRC, CSP } = await import('../src/analytics.mjs');
  await withServer(async (call) => {
    const tagged = ['/', '/new?q=Potluck%20for%20Jane%20Doe%20jane%40example.com', '/new', `/${TEMPLATES[0].slug}`, '/pro', '/privacy'];
    for (const p of tagged) {
      const r = await call('GET', p);
      assert.equal(r.status, 200, p);
      assert.equal(r.text.split(`<script async src="${GA_SRC}"></script>`).length, 2, `${p}: GA tag exactly once`);
      assert.ok(r.text.includes('<script src="/ga.js?v=1"></script>'), p);
      assert.ok(GA_SRC.endsWith('?id=G-LGG5NC67BR'));
      const csp = r.headers.get('content-security-policy');
      assert.match(csp, /script-src 'self' https:\/\/www\.googletagmanager\.com;/, p);
      assert.ok(!/unsafe-inline[^;]*;?\s*$|script-src[^;]*unsafe-inline/.test(csp), `${p}: no inline scripts`);
      assert.ok(!/adsbygoogle|googlesyndication|doubleclick/.test(r.text), p);
      const ext = [...r.text.matchAll(/<script[^>]+src="(https?:[^"]*)"/g)].map((m) => m[1]);
      assert.deepEqual(ext, [GA_SRC], `${p}: no other external script`);
    }
    const c = await call('POST', '/api/sheets', SHEET);
    const { id, adminKey } = c.json;
    for (const p of [`/s/${id}`, `/e/${id}?k=${adminKey}`, '/nope-not-a-page', `/api/sheets/${id}`]) {
      const r = await call('GET', p);
      assert.ok(!r.text.includes('googletagmanager') && !r.text.includes('ga.js') && !r.text.includes('G-LGG5NC67BR'), `${p}: no GA`);
      if (/text\/html/.test(r.headers.get('content-type'))) assert.equal(r.headers.get('content-security-policy'), CSP, p);
    }
    const js = await call('GET', '/ga.js');
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);
    assert.ok(js.text.includes('gtag("config","G-LGG5NC67BR"'));
    assert.ok(!/gtag\(\s*["']event/.test(js.text), 'no custom events');
    const app = await call('GET', '/app.js?v=4');
    assert.ok(!/gtag|dataLayer|google-analytics|googletagmanager/.test(app.text), 'the app itself never talks to GA');

    // run ga.js against a /new URL carrying a typed line: Google is only ever given the cleaned address
    const vm = await import('node:vm');
    const ctx = { URL, URLSearchParams, Object, Date, location: { href: 'https://signupsy.test/new?q=Jane%20Doe%20jane%40example.com&t=potluck&utm_source=x#r=1.abc', origin: 'https://signupsy.test' }, document: { referrer: 'https://signupsy.test/new?q=Bob%27s%20party&k=secret' } };
    ctx.window = ctx;
    vm.runInNewContext(js.text, ctx);
    const cmds = ctx.dataLayer.map((a) => [...a]);
    const set = cmds.find((a) => a[0] === 'set')[1];
    assert.equal(set.page_location, 'https://signupsy.test/new?t=potluck&utm_source=x');
    assert.equal(set.page_referrer, 'https://signupsy.test/new');
    const config = cmds.find((a) => a[0] === 'config');
    assert.equal(config[1], 'G-LGG5NC67BR');
    assert.equal(config[2].page_location, set.page_location);
    assert.equal(config[2].allow_google_signals, false);
    assert.ok(!JSON.stringify(cmds).includes('Jane') && !JSON.stringify(cmds).includes('secret'));
    assert.equal(cmds.filter((a) => a[0] === 'consent').map((a) => a[2].ad_storage).join(), 'denied,denied');

    const privacy = await call('GET', '/privacy');
    assert.ok(privacy.text.includes('Google Analytics') && privacy.text.includes('https://tools.google.com/dlpage/gaoptout'));
    assert.ok(privacy.text.includes('no advertising trackers') && privacy.text.includes('Google Analytics is not on sheets or edit pages'));
  });
});

test('a plain party gets a food list, never "Item 1, 2, 3"', () => {
  const now = new Date('2026-12-18T12:00:00Z');
  const cases = {
    'Super Bowl party Feb 14 for 20 people': 'Super Bowl Party',
    'Game day party on Sunday at my place': 'Game Day Party',
    'Birthday party March 3 for 12 kids': 'Birthday Party',
    'Baby shower Jan 23 for 15 guests': 'Baby Shower',
    'Party at Jo\'s on Saturday': 'Party Sign-Up',
  };
  for (const [line, title] of Object.entries(cases)) {
    const r = parseSentence(line, now);
    assert.equal(r.kind, 'potluck', line);
    assert.equal(r.title, title, line);
    assert.ok(r.slots.length >= 6 && !r.slots.some((x) => /^Item \d/.test(x.label)), line);
  }
  const sb = parseSentence('Super Bowl party Feb 14 for 20 people', now);
  assert.equal(sb.date, '2027-02-14');
  assert.equal(sb.slots.find((x) => x.label === 'Side dish').capacity, 4);
  // Unchanged: a season of game-day snacks is still a rotation, a class party is still a class party.
  assert.equal(parseSentence('Game day snacks every Saturday for 8 weeks', now).kind, 'snack');
  assert.equal(parseSentence('Valentine class party Feb 12', now).kind, 'classroom');
});
