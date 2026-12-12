// Signupsy Pro: no accounts. A buyer gets a licence key by email from Lemon Squeezy
// and pastes it on a sheet's edit page; the browser then remembers it for new sheets.
// The studio can also hand out free "comp" keys (POST /api/pro/keys with STATS_KEY).
import { PRO_KEY_RE, token, UserError } from './db.mjs';

const LS_VALIDATE = 'https://api.lemonsqueezy.com/v1/licenses/validate';

// Ask Lemon Squeezy whether a licence key is good. Returns { ok, status, email, plan }.
// Throws only when Lemon Squeezy cannot be reached.
export async function checkLemonKey(key, { storeId = process.env.LEMONSQUEEZY_STORE_ID, fetchImpl = fetch } = {}) {
  if (!storeId) return { ok: false, status: 'not_configured' };
  const res = await fetchImpl(LS_VALIDATE, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ license_key: key }).toString(),
    signal: AbortSignal.timeout(8000),
  });
  if (res.status >= 500) throw new Error(`lemonsqueezy ${res.status}`);
  const j = await res.json().catch(() => ({}));
  const status = j?.license_key?.status || 'invalid';
  if (!j?.valid) return { ok: false, status };
  if (String(j?.meta?.store_id) !== String(storeId)) return { ok: false, status: 'other_store' };
  if (status === 'expired' || status === 'disabled') return { ok: false, status };
  return { ok: true, status, email: j?.meta?.customer_email || '', plan: j?.meta?.variant_name || j?.meta?.product_name || '' };
}

// Make sure a key is known and active in our table; checks Lemon Squeezy the first time.
export async function activateKey(db, rawKey, opts = {}) {
  const key = String(rawKey || '').trim();
  if (!PRO_KEY_RE.test(key)) throw new UserError('That does not look like a Pro key. Copy it from your receipt email.');
  const known = db.getKey(key);
  if (known?.status === 'active') return known;
  if (known?.source === 'comp') throw new UserError('That Pro key has been switched off.', 402);
  let r;
  try { r = await checkLemonKey(key, opts); } catch { throw new UserError('We could not check your key just now. Try again in a minute.', 503); }
  if (r.status === 'not_configured') throw new UserError('Pro keys are not switched on yet.', 503);
  const row = db.saveKey({ key, source: 'lemonsqueezy', active: r.ok, email: r.email, plan: r.plan });
  if (!r.ok) throw new UserError(r.status === 'expired' ? 'That Pro key has expired. Renew it to switch Pro back on.' : 'That Pro key was not accepted.', 402);
  return row;
}

export function makeCompKey(db, { email = '', note = '' } = {}) {
  const key = 'SPRO-' + token(20);
  return db.saveKey({ key, source: 'comp', active: true, email, note, plan: 'comp' });
}

// Re-check paid keys once a day, so a cancelled subscription switches Pro off.
// A network failure leaves the key as it was.
export async function recheckKeys(db, opts = {}) {
  const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  let n = 0;
  for (const key of db.staleKeys(dayAgo, 20)) {
    try {
      const r = await checkLemonKey(key, opts);
      if (r.status === 'not_configured') return n;
      db.saveKey({ key, source: 'lemonsqueezy', active: r.ok, email: r.email || db.getKey(key)?.email, plan: r.plan || db.getKey(key)?.plan });
      n++;
    } catch { db.touchKey(key); }
  }
  return n;
}
