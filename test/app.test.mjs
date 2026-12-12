import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { openDb } from '../src/db.mjs';
import { parseSentence } from '../src/parse.mjs';
import { TEMPLATES } from '../src/templates.mjs';

const NOW = new Date('2026-12-12T10:00:00Z');

async function withServer(fn) {
  const db = openDb(':memory:');
  const srv = makeServer({ db, base: 'http://localhost' });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = null; }
    return { status: res.status, json, text, headers: res.headers };
  };
  try { await fn(call); } finally { srv.close(); db.close(); }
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

test('pages: home, templates, sitemap, robots', async () => {
  await withServer(async (call) => {
    assert.equal((await call('GET', '/')).status, 200);
    for (const t of TEMPLATES) {
      const r = await call('GET', `/${t.slug}`);
      assert.equal(r.status, 200, t.slug);
      assert.ok(t.title.length <= 60, `title too long: ${t.slug}`);
      assert.ok(t.desc.length <= 155, `desc too long: ${t.slug}`);
    }
    const sm = await call('GET', '/sitemap.xml');
    assert.equal((sm.text.match(/<loc>/g) || []).length, TEMPLATES.length + 2);
    assert.ok((await call('GET', '/robots.txt')).text.includes('Disallow: /s/'));
    const n = await call('GET', '/new?q=' + encodeURIComponent('Soccer snacks every Saturday for 10 weeks'));
    assert.equal(n.status, 200);
    assert.ok(n.text.includes('Snacks · Sat'));
  });
});
