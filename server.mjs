// Signupsy server: zero dependencies, Node 22+.
//   node server.mjs            (PORT=8792 DATA_DIR=./data BASE_URL=http://localhost:8792)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, UserError } from './src/db.mjs';
import { draft } from './src/ai.mjs';
import { parseSentence } from './src/parse.mjs';
import { TEMPLATES, templateBySlug } from './src/templates.mjs';
import * as P from './src/pages.mjs';
import { CSP, CSP_GA, GA_SRC } from './src/analytics.mjs';
import { makeMailer } from './src/mail.mjs';
import { startMailWorker, signupNoticeEmail } from './src/remind.mjs';
import { activateKey, makeCompKey, recheckKeys } from './src/pro.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8792);
const BASE = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const DB_FILE = process.env.DATA_DIR === ':memory:' ? ':memory:' : join(process.env.DATA_DIR || join(ROOT, 'data'), 'signupsy.sqlite');

const checkout = () => ({ monthly: process.env.CHECKOUT_MONTHLY_URL || '', yearly: process.env.CHECKOUT_YEARLY_URL || '' });

export function makeServer({ db = openDb(DB_FILE), base = BASE, mailer = makeMailer(), proOpts = {} } = {}) {
  const MIME = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.html': 'text/html; charset=utf-8' };

  // Tiny per-IP rate limit for writes.
  const hits = new Map();
  const limited = (ip, max = 30, windowMs = 60_000) => {
    const now = Date.now();
    const arr = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    arr.push(now);
    hits.set(ip, arr);
    if (hits.size > 5000) hits.clear();
    return arr.length > max;
  };

  const HTTPS = base.startsWith('https://');
  const send = (res, status, body, type = 'text/html; charset=utf-8', extra = {}) => {
    let out = body;
    const enc = {};
    // only an HTML page that carries the Google Analytics tag may load gtag.js and talk to Google
    const withGa = typeof body === 'string' && type.startsWith('text/html') && body.includes(GA_SRC);
    if (res.gzipOk && /text|json|svg|xml|javascript/.test(type) && out && out.length > 1024) {
      out = gzipSync(out);
      enc['content-encoding'] = 'gzip';
    }
    res.writeHead(status, {
      vary: 'Accept-Encoding',
      ...(HTTPS ? { 'strict-transport-security': 'max-age=31536000' } : {}),
      ...enc,
      'content-type': type,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'x-frame-options': 'DENY',
      'content-security-policy': withGa ? CSP_GA : CSP,
      ...extra,
    });
    res.end(out);
  };
  const sendJson = (res, status, obj) => send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });

  async function body(req, max = 64 * 1024) {
    let size = 0;
    const chunks = [];
    for await (const c of req) {
      size += c.length;
      if (size > max) throw new UserError('Too much data.', 413);
      chunks.push(c);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new UserError('Bad request.'); }
  }

  async function handle(req, res) {
    const url = new URL(req.url, base);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const method = req.method;
    res.gzipOk = /\bgzip\b/.test(req.headers['accept-encoding'] || '');

    // ----- API -----
    if (path.startsWith('/api/')) {
      if (method !== 'GET' && limited(ip)) throw new UserError('Slow down a little and try again in a minute.', 429);
      if (method !== 'GET' && req.headers['content-type'] && !req.headers['content-type'].includes('application/json')) throw new UserError('Bad request.', 415);

      if (path === '/api/draft' && method === 'POST') {
        const b = await body(req);
        return sendJson(res, 200, await draft(String(b.text || '')));
      }
      if (path === '/api/sheets' && method === 'POST') {
        const b = await body(req);
        if (b.website) return sendJson(res, 200, { id: 'x', adminKey: 'x' }); // honeypot
        const out = db.createSheet(b);
        db.logEvent('sheet_created', out.id, String(b.template || ''));
        if (b.from && /^[A-Za-z0-9]{8}$/.test(b.from)) db.logEvent('sheet_from_sheet', out.id, b.from);
        return sendJson(res, 201, out);
      }
      let m = path.match(/^\/api\/sheets\/([A-Za-z0-9]{8})$/);
      if (m) {
        const key = url.searchParams.get('k') || req.headers['x-admin-key'];
        if (method === 'GET') {
          const s = db.getSheet(m[1], { admin: db.isAdmin(m[1], key) });
          return s ? sendJson(res, 200, s) : sendJson(res, 404, { error: 'Not found.' });
        }
        if (method === 'PUT') return sendJson(res, 200, db.updateSheet(m[1], key, await body(req)));
      }
      m = path.match(/^\/api\/sheets\/([A-Za-z0-9]{8})\/claims$/);
      if (m && method === 'POST') {
        const b = await body(req);
        if (b.website) return sendJson(res, 200, { claimId: 0, editKey: '' });
        const out = db.claim(m[1], b);
        db.logEvent('claim', m[1], out.remind ? 'remind' : '');
        const sheet = db.getSheet(m[1]);
        const row = db.sheetRow(m[1]);
        if (mailer.enabled && sheet.pro && row.notify_signups && row.organizer_email) {
          const slot = sheet.slots.find((s) => s.claims.some((c) => c.id === out.claimId));
          const claimRow = db.claimById(out.claimId);
          const mail = signupNoticeEmail({ sheet, slot, claim: claimRow, adminKey: row.admin_key, base });
          db.queueEmail({ sheetId: m[1], claimId: out.claimId, kind: 'signup_notice', to: row.organizer_email, subject: mail.subject, body: mail.body });
        }
        return sendJson(res, 201, { ...out, sheet });
      }
      m = path.match(/^\/api\/sheets\/([A-Za-z0-9]{8})\/(pro|settings|logo)$/);
      if (m) {
        const key = url.searchParams.get('k') || req.headers['x-admin-key'];
        const [, id, what] = m;
        if (what === 'pro' && method === 'POST') {
          if (limited(ip + ':pro', 8)) throw new UserError('Too many tries. Wait a minute.', 429);
          if (!db.isAdmin(id, key)) throw new UserError('That edit link is not valid.', 403);
          const b = await body(req);
          const k = await activateKey(db, b.key, proOpts);
          const out = db.attachProKey(id, key, k.key);
          db.logEvent('pro_attached', id, k.source);
          return sendJson(res, 200, { sheet: out, proKey: k.key });
        }
        if (what === 'pro' && method === 'DELETE') return sendJson(res, 200, { sheet: db.detachProKey(id, key) });
        if (what === 'settings' && method === 'PUT') return sendJson(res, 200, { sheet: db.updateSettings(id, key, await body(req)) });
        if (what === 'logo' && method === 'PUT') {
          const b = await body(req, 400 * 1024);
          const mt = String(b.image || '').match(/^data:image\/[a-z+]+;base64,([A-Za-z0-9+/=]+)$/);
          if (!mt) throw new UserError('Use a PNG, JPG or WebP image.', 415);
          return sendJson(res, 200, { sheet: db.setLogo(id, key, Buffer.from(mt[1], 'base64')) });
        }
        if (what === 'logo' && method === 'DELETE') return sendJson(res, 200, { sheet: db.removeLogo(id, key) });
      }
      if (path === '/api/pro/keys' && method === 'POST') {
        if (!process.env.STATS_KEY || url.searchParams.get('k') !== process.env.STATS_KEY) return sendJson(res, 404, { error: 'Not found.' });
        const b = await body(req);
        return sendJson(res, 201, makeCompKey(db, { email: String(b.email || ''), note: String(b.note || '') }));
      }
      m = path.match(/^\/api\/sheets\/([A-Za-z0-9]{8})\/claims\/(\d+)$/);
      if (m && method === 'DELETE') {
        const key = url.searchParams.get('k') || req.headers['x-edit-key'];
        db.unclaim(m[1], m[2], key);
        return sendJson(res, 200, { ok: true, sheet: db.getSheet(m[1], { admin: db.isAdmin(m[1], key) }) });
      }
      m = path.match(/^\/api\/sheets\/([A-Za-z0-9]{8})\/export\.csv$/);
      if (m && method === 'GET') {
        const csv = db.exportCsv(m[1], url.searchParams.get('k'));
        return send(res, 200, '﻿' + csv, 'text/csv; charset=utf-8', { 'content-disposition': `attachment; filename="signups-${m[1]}.csv"`, 'cache-control': 'no-store' });
      }
      if (path === '/api/stats' && method === 'GET') {
        if (!process.env.STATS_KEY || url.searchParams.get('k') !== process.env.STATS_KEY) return sendJson(res, 404, { error: 'Not found.' });
        return sendJson(res, 200, db.stats());
      }
      return sendJson(res, 404, { error: 'Not found.' });
    }

    if (method !== 'GET' && method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');

    // ----- pages -----
    if (path === '/') { db.logEvent('view_home', '', url.searchParams.get('from') ? 'from_sheet' : url.searchParams.get('source') === 'app' ? 'app' : ''); return send(res, 200, P.homePage({ base })); }
    if (path === '/new') {
      const q = (url.searchParams.get('q') || '').slice(0, 500);
      const t = templateBySlug.get(url.searchParams.get('t') || '');
      const d = q ? await draft(q) : { kind: 'list', title: '', date: '', time: '', location: '', description: '', slots: [{ label: '', detail: '', capacity: 1 }, { label: '', detail: '', capacity: 1 }, { label: '', detail: '', capacity: 1 }] };
      return send(res, 200, P.newPage({ draft: { ...d, template: t?.slug || '' }, q, from: '', base }));
    }
    let m = path.match(/^\/s\/([A-Za-z0-9]{8})$/);
    if (m) {
      const s = db.getSheet(m[1]);
      if (!s) return send(res, 404, P.notFoundPage({ base, msg: 'This sheet does not exist or was deleted.' }));
      db.logEvent('view_sheet', m[1]);
      return send(res, 200, P.sheetPage({ sheet: s, base }), undefined, { 'cache-control': 'no-store' });
    }
    m = path.match(/^\/e\/([A-Za-z0-9]{8})$/);
    if (m) {
      const key = url.searchParams.get('k') || '';
      if (!db.isAdmin(m[1], key)) return send(res, 404, P.notFoundPage({ base, msg: 'That edit link is not valid. Check you copied all of it.' }));
      return send(res, 200, P.adminPage({ sheet: db.getSheet(m[1], { admin: true }), key, base, mailOn: mailer.enabled, checkout: checkout() }), undefined, { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
    }
    if (path === '/privacy') return send(res, 200, P.privacyPage({ base }));
    if (path === '/pro') { db.logEvent('view_pro', '', (url.searchParams.get('from') || '').slice(0, 20)); return send(res, 200, P.proPage({ base, checkout: checkout() })); }
    m = path.match(/^\/logo\/([A-Za-z0-9]{8})$/);
    if (m) {
      const logo = db.getLogo(m[1]);
      if (!logo) return send(res, 404, 'Not found', 'text/plain');
      return send(res, 200, logo.data, logo.mime, { 'cache-control': 'public, max-age=86400', 'content-security-policy': "default-src 'none'" });
    }
    if (path === '/robots.txt') return send(res, 200, `User-agent: *\nDisallow: /s/\nDisallow: /e/\nDisallow: /new\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`, 'text/plain; charset=utf-8');
    if (path === '/sitemap.xml') {
      const urls = ['/', ...TEMPLATES.map((t) => `/${t.slug}`), '/pro', '/privacy'];
      return send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${base}${u === '/' ? '/' : u}</loc></url>`).join('')}</urlset>\n`, 'application/xml; charset=utf-8');
    }
    if (path === '/healthz') return send(res, 200, 'ok', 'text/plain');
    const ik = process.env.INDEXNOW_KEY;
    if (ik && /^[A-Za-z0-9-]{8,128}$/.test(ik) && path === `/${ik}.txt`) return send(res, 200, ik, 'text/plain; charset=utf-8');
    const t = templateBySlug.get(path.slice(1));
    if (t) return send(res, 200, P.templatePage({ t, draft: parseSentence(t.example), base }), undefined, { 'cache-control': 'public, max-age=600' });

    // ----- static -----
    if (/^\/[\w.-]+$/.test(path) && MIME[extname(path)]) {
      try {
        const buf = await readFile(join(ROOT, 'public', path.slice(1)));
        return send(res, 200, buf, MIME[extname(path)], { 'cache-control': path === '/sw.js' ? 'no-cache' : 'public, max-age=3600' });
      } catch { /* fall through */ }
    }
    return send(res, 404, P.notFoundPage({ base }));
  }

  return createServer(async (req, res) => {
    try {
      await handle(req, res);
    } catch (e) {
      const status = e instanceof UserError ? e.status : 500;
      if (status === 500) console.error(e);
      const msg = e instanceof UserError ? e.message : 'Something went wrong. Please try again.';
      if ((req.url || '').startsWith('/api/')) sendJsonSafe(res, status, { error: msg });
      else { res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }); res.end(msg); }
    }
  });
}

function sendJsonSafe(res, status, obj) {
  if (res.headersSent) return res.end();
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const db = openDb(DB_FILE);
  const mailer = makeMailer();
  const srv = makeServer({ db, mailer });
  srv.listen(PORT, () => console.log(`Signupsy on ${BASE} (db ${DB_FILE}, mail ${mailer.provider})`));
  const stopWorker = startMailWorker({ db, mailer, base: BASE, everyMs: 30_000, recheck: () => recheckKeys(db) });
  const stop = () => { stopWorker(); srv.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 8000).unref(); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
