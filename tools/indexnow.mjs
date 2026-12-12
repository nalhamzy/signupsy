// Ping IndexNow (Bing, Yandex, Seznam...) with every URL in the live sitemap.
//   BASE_URL=https://signupsy.onrender.com INDEXNOW_KEY=... node tools/indexnow.mjs
const base = (process.env.BASE_URL || '').replace(/\/$/, '');
const key = process.env.INDEXNOW_KEY || '';
if (!base.startsWith('https://') || !key) {
  console.error('Set BASE_URL (https) and INDEXNOW_KEY.');
  process.exit(1);
}
const keyCheck = await fetch(`${base}/${key}.txt`);
if (!keyCheck.ok || (await keyCheck.text()).trim() !== key) {
  console.error(`The site does not serve ${base}/${key}.txt yet. Is INDEXNOW_KEY set on the server?`);
  process.exit(1);
}
const xml = await (await fetch(`${base}/sitemap.xml`)).text();
const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(base).host, key, keyLocation: `${base}/${key}.txt`, urlList }),
});
console.log(`IndexNow: ${res.status} for ${urlList.length} URLs`);
process.exit(res.ok ? 0 : 1);
