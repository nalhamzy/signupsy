import { TEMPLATES, templateBySlug } from './templates.mjs';
import { prettyDate } from './parse.mjs';
import { accentPalette } from './db.mjs';
import { GA_TAG } from './analytics.mjs';

export const BRAND = 'Signupsy';
export const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');

const LOGO = `<a class="logo" href="/" aria-label="${BRAND} home"><span class="logo-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28"><rect width="32" height="32" rx="9" fill="var(--accent)"/><path d="M10 22V12.5a1.6 1.6 0 0 1 3.2 0V17m0-7.5a1.6 1.6 0 0 1 3.2 0V17m0-6a1.6 1.6 0 0 1 3.2 0V17m0-3.5a1.6 1.6 0 0 1 3.2 0V20c0 3.3-2.7 6-6 6h-1c-2.4 0-4.3-1.1-5.6-3l-2.4-3.6a1.5 1.5 0 0 1 2.4-1.8L10 19" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span>${BRAND}</span></a>`;

// Pro sheets can carry the organizer's colour. Values are validated #rrggbb, so safe to inline.
function accentStyle(hex) {
  const p = accentPalette(hex);
  return p ? `<style>:root{--accent:${p.accent};--accent-ink:${p.ink};--accent-soft:${p.soft}}</style>` : '';
}

export function layout({ title, desc = '', canonical = '', body, page, noindex = false, data = null, base = '', ogImage = '/og.png', head = '', analytics = false }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${h(title)}</title>
${desc ? `<meta name="description" content="${h(desc)}">` : ''}
${noindex ? '<meta name="robots" content="noindex">' : ''}
${canonical ? `<link rel="canonical" href="${h(base + canonical)}">` : ''}
<meta property="og:site_name" content="${BRAND}">
<meta property="og:title" content="${h(title)}">
${desc ? `<meta property="og:description" content="${h(desc)}">` : ''}
<meta property="og:type" content="website">
${base ? `<meta property="og:image" content="${h(base + ogImage)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#fbfaf7">
${process.env.GSC_TOKEN && page === 'home' ? `<meta name="google-site-verification" content="${h(process.env.GSC_TOKEN)}">` : ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="${BRAND}">
<meta name="mobile-web-app-capable" content="yes">
<link rel="stylesheet" href="/app.css?v=3">
${analytics ? GA_TAG + '\n' : ''}${head}
</head>
<body data-page="${h(page)}">
<header class="top"><div class="wrap top-in">${LOGO}<nav><a href="/#mine" class="nav-mine" hidden>My sheets</a><a href="/new" class="btn btn-small">New sheet</a></nav></div></header>
<main>${body}</main>
<footer class="foot"><div class="wrap">
<p><strong>${BRAND}</strong>: free sign-up sheets. No ads on your sheet, no accounts for anyone.</p>
<p class="foot-links">${TEMPLATES.map((t) => `<a href="/${t.slug}">${h(t.name)}</a>`).join('')}<a href="/pro">Pro</a><a href="/privacy">Privacy</a></p>
</div></footer>
${data ? `<script id="data" type="application/json">${json(data)}</script>` : ''}
<script src="/app.js?v=4" defer></script>
</body>
</html>`;
}

// Shown by app.js only where installing is possible and the site is not already installed.
const INSTALL_TIP = `<div class="install-tip" data-install hidden>
  <span><strong>Keep ${BRAND} on your phone.</strong> <span data-install-text>Open your sheets in one tap, like an app.</span></span>
  <span class="row"><button type="button" class="btn btn-small" data-install-go hidden>Add to home screen</button><button type="button" class="linkbtn" data-install-no>Not now</button></span>
</div>`;

const EXAMPLES = [
  'Holiday potluck at my place Dec 20 for 16 people',
  'Bake sale volunteers Saturday 9am to 1pm, 2 per shift',
  'Meal train for the Garcias, dinners for 2 weeks',
  'Soccer snacks every Saturday for 10 weeks',
  'Parent teacher conferences 3 to 6pm, 15 minute slots',
];

function magicForm(value = '', autofocus = true) {
  return `<form class="magic" action="/new" method="get">
  <label for="q" class="sr">Describe what you are organizing</label>
  <textarea id="q" name="q" rows="2" maxlength="500" placeholder="e.g. Holiday potluck at my place Dec 20 for 16 people" ${autofocus ? 'autofocus' : ''}>${h(value)}</textarea>
  <button class="btn btn-big" type="submit">Make my sheet</button>
</form>`;
}

export function homePage({ base }) {
  const body = `
<section class="hero"><div class="wrap narrow">
  <h1>Type one line.<br>Get a sign-up sheet.</h1>
  <p class="lede">Potlucks, volunteer shifts, snack schedules, meal trains. Share one link and people sign up from their phone. <strong>No ads. No accounts. Free.</strong></p>
  ${magicForm('', true)}
  <div class="chips" aria-label="Examples">${EXAMPLES.map((e) => `<a class="chip" href="/new?q=${encodeURIComponent(e)}">${h(e)}</a>`).join('')}</div>
</div></section>

<section class="wrap narrow" id="mine" hidden>
  <h2>My sheets</h2>
  <p class="muted small">Saved in this browser only.</p>
  <ul class="mine-list"></ul>
  ${INSTALL_TIP}
</section>

<section class="wrap how">
  <div class="step"><span class="n">1</span><h3>Say what you need</h3><p>"Snacks every Saturday for 10 weeks" becomes 10 dated slots. "9am to 1pm, 3 per shift" becomes four shifts with 3 spots each.</p></div>
  <div class="step"><span class="n">2</span><h3>Share one link</h3><p>Drop it in the group chat, a text or an email. It looks right on any phone.</p></div>
  <div class="step"><span class="n">3</span><h3>People sign up</h3><p>Tap a slot, type a name, done. Full slots close themselves, so nobody doubles up.</p></div>
</section>

<section class="wrap">
  <h2 class="center">Start from a ready sheet</h2>
  <div class="grid">${TEMPLATES.map((t) => `<a class="card tcard" href="/${t.slug}"><strong>${h(t.name)}</strong><span>${h(t.example)}</span></a>`).join('')}</div>
</section>

<section class="wrap narrow why">
  <h2>Why people switch</h2>
  <ul class="ticks">
    <li><strong>No ads</strong> between your guests and the sign-up button.</li>
    <li><strong>No accounts</strong>, not for you and not for the people signing up. Your private edit link is your key.</li>
    <li><strong>Private contact details.</strong> Phone numbers and emails are shown only to the organizer.</li>
    <li><strong>Download everything</strong> as a spreadsheet, free.</li>
  </ul>
</section>`;
  return layout({
    title: `${BRAND}: Free Sign-Up Sheets From One Line, No Ads`,
    desc: 'Make a sign-up sheet for a potluck, volunteers, snacks or a meal train by typing one line. Share a link, people sign up from their phone. No ads, no accounts.',
    canonical: '/', body, page: 'home', base, analytics: true,
  });
}

export function newPage({ draft, q, from, base }) {
  const body = `
<section class="wrap narrow">
  <h1 class="h-page">Check your sheet</h1>
  <p class="muted">We made this from your line. Change anything, then publish.</p>
  <details class="redo"${q ? '' : ' open'}><summary>Start again from a different line</summary>${magicForm(q, !q)}</details>
  <form id="editor" class="editor" autocomplete="off"></form>
</section>`;
  return layout({ title: `New sign-up sheet · ${BRAND}`, body, page: 'new', noindex: true, data: { draft, from }, base, analytics: true });
}

export function sheetPage({ sheet, base }) {
  const left = sheet.totals.slots - sheet.totals.filled;
  const when = [prettyDate(sheet.date), sheet.time].filter(Boolean).join(' · ');
  const desc = `${when ? when + ' · ' : ''}${left > 0 ? `${left} spot${left === 1 ? '' : 's'} left. Tap to sign up.` : 'All spots are taken.'}`;
  const body = `
<section class="wrap narrow sheet">
  <div class="sheet-head">
    ${sheet.logo ? `<img class="org-logo" src="${h(sheet.logo)}" alt="" height="56">` : ''}
    <h1>${h(sheet.title)}</h1>
    <p class="meta">${[when, sheet.location].filter(Boolean).map(h).join(' · ')}</p>
    ${sheet.organizer ? `<p class="muted small">Organized by ${h(sheet.organizer)}</p>` : ''}
    ${sheet.description ? `<p class="desc">${h(sheet.description)}</p>` : ''}
    ${sheet.closed ? '<p class="banner">The organizer has closed sign-ups.</p>' : ''}
    <div class="progress" role="img" aria-label="${sheet.totals.filled} of ${sheet.totals.slots} spots filled"><span style="width:${sheet.totals.slots ? Math.round((100 * sheet.totals.filled) / sheet.totals.slots) : 0}%"></span></div>
    <p class="small muted progress-label">${sheet.totals.filled} of ${sheet.totals.slots} spots filled</p>
    <div class="share" data-share></div>
  </div>
  <ol class="slots" id="slots">${sheet.slots.map((s) => slotItem(s, sheet.closed)).join('')}</ol>
  <aside class="loop card">
    <strong>Organizing something yourself?</strong>
    <p>Make a sheet like this in 20 seconds. Free, no ads, no account.</p>
    <a class="btn" href="/?from=${h(sheet.id)}">Make my own sheet</a>
  </aside>
</section>
<dialog id="claim-dlg" class="dlg">
  <form method="dialog" id="claim-form">
    <h2 id="claim-title">Sign up</h2>
    <label>Your name<input name="name" required maxlength="60" autocomplete="name"></label>
    <label>What are you bringing? <span class="muted">(optional, everyone sees this)</span><input name="note" maxlength="140"></label>
    <label>${sheet.reminders ? 'Email or phone' : 'Phone or email'} <span class="muted">(optional, only the organizer sees this)</span><input name="contact" maxlength="120" autocomplete="email"></label>
    ${sheet.reminders ? '<label class="check" data-remind hidden><input type="checkbox" name="remind" checked> Email me a reminder the day before</label>' : ''}
    <input name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
    <p class="err" role="alert"></p>
    <div class="row"><button class="btn" value="ok" type="submit">Sign me up</button><button class="btn btn-ghost" value="cancel" formnovalidate type="button" data-close>Cancel</button></div>
  </form>
</dialog>`;
  return layout({ title: `${sheet.title} · Sign up`, desc, canonical: `/s/${sheet.id}`, body, page: 'sheet', noindex: true, data: { sheet }, base, head: accentStyle(sheet.accent) });
}

export function slotItem(s, closed) {
  const full = s.claims.length >= s.capacity;
  return `<li class="slot${full ? ' full' : ''}" data-slot="${s.id}">
  <div class="slot-main">
    <div class="slot-label">${h(s.label)}${s.detail ? ` <span class="muted">· ${h(s.detail)}</span>` : ''}</div>
    <ul class="who">${s.claims.map((c) => `<li data-claim="${c.id}"><span class="nm">${h(c.name)}</span>${c.note ? ` <span class="muted">· ${h(c.note)}</span>` : ''}</li>`).join('')}</ul>
  </div>
  <div class="slot-side">
    <span class="count">${s.claims.length}/${s.capacity}</span>
    ${full ? '<span class="tag">Full</span>' : closed ? '' : `<button class="btn btn-small" data-claim-slot="${s.id}">Sign up</button>`}
  </div>
</li>`;
}

export function adminPage({ sheet, key, base, mailOn = false, checkout = {} }) {
  const body = `
<section class="wrap narrow">
  <div class="banner banner-key">
    <strong>This is your private edit page.</strong> Bookmark it. Anyone with this link can change the sheet. This browser also keeps it under "My sheets".
  </div>
  <h1 class="h-page">${h(sheet.title)}</h1>
  <div class="links card">
    <label>Link to share with your group<div class="copyrow"><input readonly value="${h(base)}/s/${h(sheet.id)}" data-public-link><button class="btn btn-small" data-copy="[data-public-link]">Copy</button></div></label>
    <div class="share" data-share></div>
    <label>Your private edit link<div class="copyrow"><input readonly value="${h(base)}/e/${h(sheet.id)}?k=${h(key)}" data-admin-link><button class="btn btn-small btn-ghost" data-copy="[data-admin-link]">Copy</button></div></label>
    ${INSTALL_TIP}
    <p class="row"><a class="btn btn-ghost btn-small" href="/s/${h(sheet.id)}">Open the sheet</a> <a class="btn btn-ghost btn-small" href="/api/sheets/${h(sheet.id)}/export.csv?k=${h(key)}">Download spreadsheet (CSV)</a></p>
  </div>
  <section id="pro" class="pro-panel card" aria-labelledby="pro-h"></section>
  <h2>Who signed up <span class="muted small" data-totals></span></h2>
  <div id="roster" class="roster"></div>
  <h2>Edit the sheet</h2>
  <form id="editor" class="editor" autocomplete="off"></form>
</section>`;
  return layout({ title: `Edit · ${sheet.title}`, body, page: 'admin', noindex: true, data: { sheet, key, mailOn, buy: !!(checkout.monthly || checkout.yearly) }, base, head: accentStyle(sheet.accent) });
}

export function templatePage({ t, draft, base }) {
  const ld = {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: t.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };
  const preview = draft.slots.slice(0, 12);
  const body = `
<section class="hero hero-sm"><div class="wrap narrow">
  <p class="eyebrow">${h(t.name)} template</p>
  <h1>${h(t.h1)}</h1>
  ${t.intro.map((p) => `<p class="lede">${h(p)}</p>`).join('')}
  ${magicForm(t.example, false)}
</div></section>
<section class="wrap narrow">
  <h2>What you get from "${h(t.example)}"</h2>
  <div class="card preview">
    <strong>${h(draft.title)}</strong>
    ${draft.date ? `<p class="muted small">${h(prettyDate(draft.date))}${draft.time ? ' · ' + h(draft.time) : ''}</p>` : ''}
    <ol class="slots slots-preview">${preview.map((s) => `<li class="slot"><div class="slot-main"><div class="slot-label">${h(s.label)}${s.detail ? ` <span class="muted">· ${h(s.detail)}</span>` : ''}</div></div><div class="slot-side"><span class="count">0/${s.capacity}</span></div></li>`).join('')}</ol>
    ${draft.slots.length > preview.length ? `<p class="muted small">+ ${draft.slots.length - preview.length} more</p>` : ''}
    <a class="btn" href="/new?q=${encodeURIComponent(t.example)}&t=${h(t.slug)}">Use this sheet</a>
  </div>
  <p class="muted small">Or copy the line and change it to fit your event:</p>
  <div class="copyrow"><input id="example-line" value="${h(t.example)}" readonly aria-label="Example line"><button class="btn btn-small btn-ghost" data-copy="#example-line" data-copy-msg="Line copied">Copy</button></div>
  ${t.what ? `<h2>What to put on the sheet</h2>
  <div class="roster"><table><thead><tr><th>Slot</th><th>Why</th></tr></thead><tbody>${t.what.map(([a, b]) => `<tr><td><strong>${h(a)}</strong></td><td>${h(b)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${t.table ? `<h2>${h(t.table.caption)}</h2>
  <div class="roster"><table><thead><tr>${t.table.head.map((x) => `<th>${h(x)}</th>`).join('')}</tr></thead><tbody>${t.table.rows.map((r) => `<tr>${r.map((x) => `<td>${h(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  ${t.table.note ? `<p class="muted small">${h(t.table.note)}</p>` : ''}` : ''}
  ${t.steps ? `<h2>How to make it</h2>
  <ol class="steps-list">${t.steps.map((x) => `<li>${h(x)}</li>`).join('')}</ol>` : ''}
  <h2>Tips</h2>
  <ul class="ticks">${t.tips.map((x) => `<li>${h(x)}</li>`).join('')}</ul>
  <h2>Questions</h2>
  ${t.faq.map(([q, a]) => `<details class="faq"><summary>${h(q)}</summary><p>${h(a)}</p></details>`).join('')}
  ${t.sources ? `<p class="muted small">Sources: ${t.sources.map(([label, url]) => `<a href="${h(url)}" rel="noopener">${h(label)}</a>`).join(' · ')}</p>` : ''}
  ${t.related ? `<h2>Related sheets</h2>
  <div class="grid">${t.related.map((slug) => templateBySlug.get(slug)).filter(Boolean).map((r) => `<a class="card tcard" href="/${r.slug}"><strong>${h(r.name)}</strong><span>${h(r.example)}</span></a>`).join('')}</div>` : ''}
</section>
<script type="application/ld+json">${json(ld)}</script>`;
  return layout({ title: t.title, desc: t.desc, canonical: `/${t.slug}`, body, page: 'template', base, analytics: true });
}

export function proPage({ base, checkout = {} }) {
  const buy = (url, label, cls = 'btn btn-big') => url ? `<a class="${cls}" href="${h(url)}" rel="noopener">${label}</a>` : '';
  const anyBuy = checkout.monthly || checkout.yearly;
  const body = `
<section class="hero hero-sm"><div class="wrap narrow">
  <p class="eyebrow">${BRAND} Pro</p>
  <h1>Fewer no-shows.<br>Sheets that look like yours.</h1>
  <p class="lede">Sheets stay free for everyone. Pro adds the things organizers of regular events ask for.</p>
</div></section>
<section class="wrap narrow">
  <div class="plans">
    <div class="card plan">
      <strong>Free</strong>
      <p class="price">$0</p>
      <ul class="ticks">
        <li>Unlimited sheets and sign-ups</li>
        <li>No ads, no accounts</li>
        <li>Spreadsheet download</li>
        <li>Add-to-calendar for sign-ups</li>
      </ul>
      <a class="btn btn-ghost" href="/new">Make a free sheet</a>
    </div>
    <div class="card plan plan-pro">
      <strong>Pro</strong>
      <p class="price">$4.99<span class="muted small"> a month</span></p>
      <p class="muted small">or $39 a year (save 35%)</p>
      <ul class="ticks">
        <li><strong>Reminder emails</strong> the day before, to everyone who asks for one</li>
        <li><strong>Sign-up alerts</strong>: an email each time someone signs up</li>
        <li><strong>Your logo and colour</strong> on your sheets</li>
        <li>One key for all your sheets, on any device</li>
      </ul>
      ${anyBuy ? `<p class="row">${buy(checkout.monthly, 'Get Pro monthly')}${buy(checkout.yearly, 'Yearly', 'btn btn-ghost')}</p>` : '<p class="banner">Pro opens soon. Sheets are free in the meantime.</p>'}
    </div>
  </div>
  <h2>How it works</h2>
  <ol class="steps-list">
    <li>Buy Pro. Your Pro key arrives by email with the receipt.</li>
    <li>Open any of your sheets' edit pages and paste the key into the Pro box.</li>
    <li>That browser remembers the key, so every new sheet you make starts with Pro on.</li>
  </ol>
  <h2>Questions</h2>
  <details class="faq"><summary>Do the people signing up need anything?</summary><p>No. They still sign up with just a name. Anyone who wants a reminder ticks a box and gives an email.</p></details>
  <details class="faq"><summary>Can I cancel?</summary><p>Yes, any time, from the link in your receipt email. Your sheets stay up and keep working; the Pro extras switch off at the end of the period you paid for.</p></details>
  <details class="faq"><summary>When do reminders go out?</summary><p>At 9am the day before, in your time zone. For a weekly rota or a meal train, each person is reminded the day before their own date.</p></details>
  <details class="faq"><summary>Does Pro remove the ${BRAND} name?</summary><p>No. Your logo and colour go on top, and a small "make your own sheet" note stays at the bottom. That note is how ${BRAND} stays free.</p></details>
</section>`;
  return layout({ title: `${BRAND} Pro: Reminder Emails and Your Own Logo`, desc: 'Sign-up sheets stay free. Pro adds reminder emails the day before, sign-up alerts and your own logo and colour, for $4.99 a month.', canonical: '/pro', body, page: 'pro', base, analytics: true });
}

export function privacyPage({ base }) {
  const body = `<section class="wrap narrow prose">
<h1 class="h-page">Privacy</h1>
<p>${BRAND} stores what you type into a sheet: its title, details and slots, and for each sign-up the name, note and optional contact you give. Nothing else is asked for.</p>
<ul>
<li>Names and notes are shown to anyone who has the sheet's link. Use a first name if you prefer.</li>
<li>The optional phone or email is shown only to the organizer, on their private edit page and in their spreadsheet download.</li>
<li>There are no accounts, no ads and no advertising trackers. On our own server we count page views and sign-ups, without cookies, to see what works.</li>
<li>We also use Google Analytics on the public pages (the home page, the sheet maker, the ready-made sheet pages, Pro and this page) to count visits: which pages are viewed, the rough country and the type of device. We don't sell data. In the EU, UK and Switzerland it runs without analytics cookies. Outside those places Google Analytics may set its own cookies (named _ga) to tell a returning visitor from a new one. Advertising features and Google signals are off.</li>
<li>Google Analytics is not on sheets or edit pages, and it never gets what you type: no sheet titles or details, names, notes, phone numbers or emails. The line you type to start a sheet is removed from the page address before anything is sent.</li>
<li>Google describes its own use of this data in <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">How Google uses information from sites that use its services</a> and its <a href="https://policies.google.com/privacy" rel="noopener">privacy policy</a>. To stop Google Analytics on every site, use Google's <a href="https://tools.google.com/dlpage/gaoptout" rel="noopener">opt-out browser add-on</a>, or block or clear cookies in your browser. ${BRAND} works the same either way.</li>
<li>Your browser keeps your own edit links and sign-ups in local storage so you can find them again. Clearing site data removes them from the browser, not from the sheet.</li>
<li>On Pro sheets, if you give an email and tick the reminder box, we email you one reminder the day before. If the organizer switches on sign-up alerts, they get an email with your name, note and contact when you sign up. We use your email for nothing else.</li>
<li>Pro is bought through Lemon Squeezy, which handles the payment and sends you a Pro key. We never see your card.</li>
<li>An organizer can delete any sign-up. To have a whole sheet deleted, write to the address below with its link.</li>
</ul>
<p>Contact: support@idealailabs.com</p>
</section>`;
  return layout({ title: `Privacy · ${BRAND}`, desc: `How ${BRAND} handles sign-up sheet data.`, canonical: '/privacy', body, page: 'static', base, analytics: true });
}

export function notFoundPage({ base, msg = 'That page or sheet does not exist.' }) {
  return layout({ title: `Not found · ${BRAND}`, body: `<section class="wrap narrow center"><h1 class="h-page">Not found</h1><p>${h(msg)}</p><p><a class="btn" href="/">Make a new sheet</a></p></section>`, page: 'static', noindex: true, base });
}
