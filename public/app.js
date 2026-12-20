// Signupsy client. No framework, no build step.
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const page = document.body.dataset.page;
  const dataEl = $('#data');
  const DATA = dataEl ? JSON.parse(dataEl.textContent) : {};
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- local storage ----------
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  };
  const mine = () => store.get('hu_mine', []);
  const saveMine = (entry) => {
    const list = mine().filter((m) => m.id !== entry.id);
    list.unshift(entry);
    store.set('hu_mine', list.slice(0, 50));
  };
  const myClaims = () => store.get('hu_claims', {}); // { claimId: { sheet, key } }

  if (mine().length) $$('.nav-mine').forEach((a) => (a.hidden = false));
  const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
  const looksEmail = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v || '').trim());

  async function api(method, url, body, headers = {}) {
    const res = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
    return j;
  }

  function toast(msg) {
    let t = $('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('on'), 2200);
  }

  async function copy(text, msg = 'Link copied') {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch { prompt('Copy this link:', text); }
  }

  $$('[data-copy]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    copy($(b.dataset.copy).value, b.dataset.copyMsg);
  }));

  // ---------- share bar ----------
  function shareBar(el, sheet) {
    const url = `${location.origin}/s/${sheet.id}`;
    const text = `Sign up for ${sheet.title}: ${url}`;
    const enc = encodeURIComponent;
    el.innerHTML = `
      ${navigator.share ? '<button class="btn btn-small" data-act="native">Share</button>' : ''}
      <button class="btn btn-small ${navigator.share ? 'btn-ghost' : ''}" data-act="copy">Copy link</button>
      <a class="btn btn-small btn-ghost" href="sms:?&body=${enc(text)}">Text</a>
      <a class="btn btn-small btn-ghost" href="https://wa.me/?text=${enc(text)}" target="_blank" rel="noopener">WhatsApp</a>
      <a class="btn btn-small btn-ghost" href="mailto:?subject=${enc('Sign up: ' + sheet.title)}&body=${enc(text)}">Email</a>`;
    el.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'copy') copy(url);
      if (act === 'native') { try { await navigator.share({ title: sheet.title, text: `Sign up for ${sheet.title}`, url }); } catch { /* cancelled */ } }
    });
  }

  // ---------- editor (new + admin) ----------
  function editor(form, initial, { onSubmit, submitLabel }) {
    const st = {
      title: initial.title || '', date: initial.date || '', time: initial.time || '', location: initial.location || '',
      organizer: initial.organizer || store.get('hu_name', ''), description: initial.description || '',
      closed: !!initial.closed,
      slots: (initial.slots || []).map((s) => ({ id: s.id ?? null, label: s.label || '', detail: s.detail || '', capacity: s.capacity || 1, date: s.date || '', taken: s.claims ? s.claims.length : 0 })),
    };
    const isAdmin = page === 'admin';
    function row(s, i) {
      return `<li class="erow" data-i="${i}">
        <input class="e-label" aria-label="Slot ${i + 1}" placeholder="e.g. Dessert, or 9am – 10am" maxlength="80" value="${esc(s.label)}">
        <input class="e-detail" aria-label="Detail for slot ${i + 1}" placeholder="Detail (optional)" maxlength="80" value="${esc(s.detail)}">
        <label class="e-cap" title="How many people can take this">Spots<input type="number" min="${Math.max(1, s.taken)}" max="99" value="${s.capacity}" inputmode="numeric"></label>
        <span class="e-tools">
          <button type="button" class="icon" data-up aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="icon" data-down aria-label="Move down" ${i === st.slots.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="icon" data-del aria-label="Delete slot">✕</button>
        </span>
        ${s.taken ? `<span class="e-taken small muted">${s.taken} signed up</span>` : ''}
      </li>`;
    }
    function render() {
      form.innerHTML = `
        <div class="card fields">
          <label>Title<input name="title" required maxlength="100" value="${esc(st.title)}" placeholder="e.g. Holiday Potluck"></label>
          <div class="two">
            <label>Date <span class="muted">(optional)</span><input name="date" type="date" value="${esc(st.date)}"></label>
            <label>Time <span class="muted">(optional)</span><input name="time" maxlength="40" value="${esc(st.time)}" placeholder="6pm – 9pm"></label>
          </div>
          <label>Where <span class="muted">(optional)</span><input name="location" maxlength="100" value="${esc(st.location)}" placeholder="Address or place"></label>
          <label>Details for your group <span class="muted">(optional)</span><textarea name="description" rows="3" maxlength="1000" placeholder="Allergies, drop-off time, parking…">${esc(st.description)}</textarea></label>
          <label>Your name <span class="muted">(shown as organizer, optional)</span><input name="organizer" maxlength="60" value="${esc(st.organizer)}"></label>
        </div>
        <h2 class="h-slots">Slots <span class="muted small">${st.slots.length} of 60</span></h2>
        <ol class="erows">${st.slots.map(row).join('')}</ol>
        <p class="row"><button type="button" class="btn btn-ghost btn-small" data-add>+ Add a slot</button></p>
        ${isAdmin ? `<label class="check"><input type="checkbox" name="closed" ${st.closed ? 'checked' : ''}> Close sign-ups (people can still see the sheet)</label>` : ''}
        <input name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
        <p class="err" role="alert"></p>
        <div class="sticky-submit"><button class="btn btn-big" type="submit">${submitLabel}</button></div>`;
    }
    // "Snacks · Sat, Mar 6" renamed to "Snacks · Sun, Mar 7": the slot's own date (calendar file, reminders) follows.
    function dateInLabel(label, near) {
      const m = label.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})\b/i);
      if (!m || !near) return near;
      const month = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[1].toLowerCase()) / 3;
      const at = Date.parse(near);
      const best = [-1, 0, 1].map((y) => new Date(Date.UTC(Number(near.slice(0, 4)) + y, month, Number(m[2]))))
        .filter((d) => d.getUTCMonth() === month).sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
      return best ? best.toISOString().slice(0, 10) : near;
    }
    function pull() {
      const f = form.elements;
      Object.assign(st, { title: f.title.value, date: f.date.value, time: f.time.value, location: f.location.value, description: f.description.value, organizer: f.organizer.value, closed: f.closed ? f.closed.checked : st.closed });
      $$('.erow', form).forEach((r, i) => {
        const label = $('.e-label', r).value;
        const dated = st.slots[i].date || (st.slots[i].id ? '' : st.slots.find((s) => s.date)?.date || '');
        if (label !== st.slots[i].label && dated) {
          const date = dateInLabel(label, dated);
          if (st.slots[i].date || /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{1,2}\b/.test(label)) st.slots[i].date = date;
        }
        st.slots[i].label = label;
        st.slots[i].detail = $('.e-detail', r).value;
        st.slots[i].capacity = Math.max(1, Math.min(99, parseInt($('.e-cap input', r).value, 10) || 1));
      });
    }
    form.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.type === 'submit') return;
      pull();
      const i = Number(b.closest('.erow')?.dataset.i);
      if (b.hasAttribute('data-add')) { if (st.slots.length < 60) st.slots.push({ id: null, label: '', detail: '', capacity: 1, date: '', taken: 0 }); }
      else if (b.hasAttribute('data-del')) {
        if (st.slots[i].taken && !confirm(`${st.slots[i].taken} people signed up for this. Delete it and their sign-ups?`)) return;
        st.slots.splice(i, 1);
      }
      else if (b.hasAttribute('data-up') && i > 0) [st.slots[i - 1], st.slots[i]] = [st.slots[i], st.slots[i - 1]];
      else if (b.hasAttribute('data-down') && i < st.slots.length - 1) [st.slots[i + 1], st.slots[i]] = [st.slots[i], st.slots[i + 1]];
      render();
      if (b.hasAttribute('data-add')) $$('.e-label', form).at(-1)?.focus();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      pull();
      const err = $('.err', form);
      err.textContent = '';
      const slots = st.slots.filter((s) => s.label.trim());
      if (!st.title.trim()) { err.textContent = 'Give your sheet a title.'; return; }
      if (!slots.length) { err.textContent = 'Add at least one slot.'; return; }
      const btn = $('[type=submit]', form);
      btn.disabled = true;
      try {
        if (st.organizer) store.set('hu_name', st.organizer);
        await onSubmit({ ...st, slots: slots.map(({ id, label, detail, capacity, date }) => ({ id, label, detail, capacity, date })), website: form.elements.website.value });
      } catch (x) { err.textContent = x.message; }
      btn.disabled = false;
    });
    render();
  }

  // ---------- install (home screen app) ----------
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* not critical */ });
  }
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let installEvt = null;
  function showInstall() {
    if (standalone || store.get('hu_install_no', 0) > Date.now()) return;
    $$('[data-install]').forEach((el) => {
      const go = $('[data-install-go]', el);
      if (installEvt) { go.hidden = false; el.hidden = false; }
      else if (isIos) {
        $('[data-install-text]', el).textContent = 'Tap the Share button, then "Add to Home Screen".';
        go.hidden = true; el.hidden = false;
      }
    });
  }
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; showInstall(); });
  addEventListener('appinstalled', () => { $$('[data-install]').forEach((el) => (el.hidden = true)); toast('Added to your home screen'); });
  document.addEventListener('click', async (e) => {
    if (e.target.closest('[data-install-go]') && installEvt) {
      installEvt.prompt();
      const { outcome } = await installEvt.userChoice.catch(() => ({}));
      installEvt = null;
      if (outcome === 'accepted') $$('[data-install]').forEach((el) => (el.hidden = true));
    }
    if (e.target.closest('[data-install-no]')) {
      store.set('hu_install_no', Date.now() + 30 * 86400000);
      $$('[data-install]').forEach((el) => (el.hidden = true));
    }
  });
  showInstall();

  // ---------- pages ----------
  if (page === 'home') {
    const from = new URLSearchParams(location.search).get('from');
    if (from) store.set('hu_from', from);
    const list = mine();
    if (list.length) {
      $('#mine').hidden = false;
      $('.mine-list').innerHTML = list.map((m) => `<li><a href="/e/${esc(m.id)}?k=${esc(m.key)}">${esc(m.title)}</a> <span class="muted small">${new Date(m.at).toLocaleDateString()}</span> <a class="small" href="/s/${esc(m.id)}">public page</a></li>`).join('');
    }
  }

  if (page === 'new') {
    const d = DATA.draft;
    editor($('#editor'), d, {
      submitLabel: 'Publish and get my link',
      async onSubmit(payload) {
        const out = await api('POST', '/api/sheets', { ...payload, kind: d.kind, template: d.template || '', from: store.get('hu_from', ''), proKey: store.get('hu_pro', ''), tz: TZ });
        saveMine({ id: out.id, key: out.adminKey, title: payload.title, at: Date.now() });
        location.href = `/e/${out.id}?k=${encodeURIComponent(out.adminKey)}&new=1`;
      },
    });
  }

  if (page === 'admin') {
    let sheet = DATA.sheet;
    const key = DATA.key;
    saveMine({ id: sheet.id, key, title: sheet.title, at: Date.now() });
    $$('[data-share]').forEach((el) => shareBar(el, sheet));
    if (new URLSearchParams(location.search).get('new')) {
      toast('Your sheet is live. Share the link!');
      history.replaceState(null, '', `/e/${sheet.id}?k=${encodeURIComponent(key)}`);
    }
    const roster = $('#roster');
    function renderRoster() {
      $('[data-totals]').textContent = `${sheet.totals.filled} of ${sheet.totals.slots} spots`;
      const rows = sheet.slots.flatMap((s) => s.claims.map((c) => ({ s, c })));
      roster.innerHTML = rows.length ? `<table><thead><tr><th>Slot</th><th>Name</th><th>Note</th><th>Contact</th><th></th></tr></thead><tbody>${
        rows.map(({ s, c }) => `<tr><td>${esc(s.label)}</td><td>${esc(c.name)}</td><td>${esc(c.note)}</td><td>${esc(c.contact)}${c.remind ? ' <span class="tag" title="Asked for a reminder email">reminder</span>' : ''}</td><td><button class="icon" data-rm="${c.id}" aria-label="Remove ${esc(c.name)}">✕</button></td></tr>`).join('')
      }</tbody></table>` : '<p class="muted">Nobody yet. Share the link above.</p>';
    }
    roster.addEventListener('click', async (e) => {
      const id = e.target.closest('[data-rm]')?.dataset.rm;
      if (!id || !confirm('Remove this sign-up?')) return;
      try {
        const out = await api('DELETE', `/api/sheets/${sheet.id}/claims/${id}?k=${encodeURIComponent(key)}`);
        sheet = out.sheet; renderRoster(); toast('Removed');
      } catch (x) { toast(x.message); }
    });
    renderRoster();

    // ----- Pro panel -----
    const pro = $('#pro');
    const proUrl = (what) => `/api/sheets/${sheet.id}/${what}?k=${encodeURIComponent(key)}`;
    function emailSummary() {
      const e = sheet.emails || {};
      const asked = sheet.slots.reduce((n, s) => n + s.claims.filter((c) => c.remind).length, 0);
      const parts = [`${asked} ${asked === 1 ? 'person' : 'people'} asked for a reminder`];
      if (e.reminder_sent) parts.push(`${e.reminder_sent} reminder${e.reminder_sent === 1 ? '' : 's'} sent`);
      if (e.signup_notice_sent) parts.push(`${e.signup_notice_sent} alert${e.signup_notice_sent === 1 ? '' : 's'} sent to you`);
      if (e.reminder_failed || e.signup_notice_failed) parts.push(`${(e.reminder_failed || 0) + (e.signup_notice_failed || 0)} could not be delivered`);
      return parts.join(' · ');
    }
    function renderPro() {
      const saved = store.get('hu_pro', '');
      if (!sheet.pro) {
        pro.innerHTML = `<h2 id="pro-h">Pro <span class="muted small">reminder emails, sign-up alerts, your logo</span></h2>
          ${sheet.proLapsed ? '<p class="banner">The Pro key on this sheet is no longer active. Renew it, or paste a new key.</p>' : ''}
          <form data-pro-form class="copyrow"><input name="key" aria-label="Pro key" placeholder="Paste your Pro key" maxlength="64" autocomplete="off" spellcheck="false" value="${esc(saved)}"><button class="btn btn-small">Switch on Pro</button></form>
          <p class="err" role="alert"></p>
          <p class="small muted">${DATA.buy ? 'No key yet? <a href="/pro?from=edit">Get Pro</a> for $4.99 a month.' : '<a href="/pro?from=edit">What Pro adds</a>'}</p>`;
        return;
      }
      const noDate = !sheet.date && !sheet.slots.some((s) => s.date);
      pro.innerHTML = `<h2 id="pro-h">Pro is on <span class="muted small">key ${esc(sheet.proKeyHint)}</span></h2>
        ${DATA.mailOn ? '' : '<p class="banner">Emails are not switched on yet. Your settings are saved and start working once they are.</p>'}
        <div class="pro-grid">
          <div><h3>Your logo</h3>
            ${sheet.logo ? `<img class="org-logo" src="${esc(sheet.logo)}" alt="Your logo" height="56">` : '<p class="muted small">PNG, JPG or WebP. Shown at the top of your sheet.</p>'}
            <p class="row"><label class="btn btn-small btn-ghost file-btn">${sheet.logo ? 'Change' : 'Choose image'}<input type="file" accept="image/png,image/jpeg,image/webp" data-logo class="sr"></label>${sheet.logo ? '<button type="button" class="btn btn-small btn-ghost" data-logo-rm>Remove</button>' : ''}</p>
          </div>
          <div><h3>Colour</h3>
            <p class="row"><input type="color" data-accent aria-label="Sheet colour" value="${esc(sheet.savedAccent || '#f0532d')}"><button type="button" class="btn btn-small btn-ghost" data-accent-reset>Default</button></p>
            <p class="muted small">Buttons and highlights use it.</p>
          </div>
        </div>
        <form data-settings>
          <label class="check"><input type="checkbox" name="reminders" ${sheet.remindersOn ? 'checked' : ''}> Offer a reminder email the day before (people tick a box when they sign up)</label>
          ${sheet.remindersOn && noDate ? '<p class="small banner">Add a date to the sheet below so reminders know when to go out.</p>' : ''}
          <label class="check"><input type="checkbox" name="notifySignups" ${sheet.notifySignups ? 'checked' : ''}> Email me each time someone signs up</label>
          <label>Your email <span class="muted">(for alerts; people can reply to reminders to reach you)</span><input name="organizerEmail" type="email" maxlength="120" value="${esc(sheet.organizerEmail || '')}"></label>
          <p class="err" role="alert"></p>
          <p class="row"><button class="btn btn-small">Save Pro settings</button> <button type="button" class="linkbtn small" data-pro-off>Remove Pro from this sheet</button></p>
        </form>
        <p class="small muted">${esc(emailSummary())}</p>`;
    }
    const applyAccent = (hex) => { if (hex) document.documentElement.style.setProperty('--accent', hex); else document.documentElement.style.removeProperty('--accent'); };
    async function shrink(file) {
      const read = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
      if (file.size <= 190 * 1024) return read(file);
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 480 / bmp.height, 1200 / bmp.width);
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      let url = c.toDataURL('image/webp', 0.9);
      if (!url.startsWith('data:image/webp') || url.length > 260000) url = c.toDataURL('image/png');
      if (url.length > 260000) url = c.toDataURL('image/jpeg', 0.85);
      return url;
    }
    pro.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const err = $('.err', pro);
      if (err) err.textContent = '';
      const btn = $('button:not([type=button])', f);
      btn.disabled = true;
      try {
        if (f.matches('[data-pro-form]')) {
          const out = await api('POST', proUrl('pro'), { key: f.elements.key.value.trim() });
          store.set('hu_pro', out.proKey);
          sheet = out.sheet;
          toast('Pro is on. New sheets from this browser get it too.');
        } else {
          const el = f.elements;
          const out = await api('PUT', proUrl('settings'), { reminders: el.reminders.checked, notifySignups: el.notifySignups.checked, organizerEmail: el.organizerEmail.value.trim(), tz: TZ });
          sheet = out.sheet;
          toast('Saved');
        }
        renderPro();
      } catch (x) { if (err) err.textContent = x.message; }
      btn.disabled = false;
    });
    pro.addEventListener('change', async (e) => {
      try {
        if (e.target.matches('[data-logo]')) {
          const file = e.target.files[0];
          if (!file) return;
          toast('Uploading…');
          const out = await api('PUT', proUrl('logo'), { image: await shrink(file) });
          sheet = out.sheet; renderPro(); toast('Logo saved');
        }
        if (e.target.matches('[data-accent]')) {
          const out = await api('PUT', proUrl('settings'), { accent: e.target.value });
          sheet = out.sheet; applyAccent(sheet.savedAccent); toast('Colour saved');
        }
      } catch (x) { toast(x.message); renderPro(); }
    });
    pro.addEventListener('click', async (e) => {
      try {
        if (e.target.closest('[data-logo-rm]')) { sheet = (await api('DELETE', proUrl('logo'))).sheet; renderPro(); toast('Logo removed'); }
        if (e.target.closest('[data-accent-reset]')) { sheet = (await api('PUT', proUrl('settings'), { accent: '' })).sheet; applyAccent(''); renderPro(); toast('Colour reset'); }
        if (e.target.closest('[data-pro-off]') && confirm('Remove Pro from this sheet? Your key keeps working on your other sheets.')) {
          sheet = (await api('DELETE', proUrl('pro'))).sheet; applyAccent(''); renderPro(); toast('Pro removed from this sheet');
        }
      } catch (x) { toast(x.message); }
    });
    renderPro();

    editor($('#editor'), sheet, {
      submitLabel: 'Save changes',
      async onSubmit(payload) {
        sheet = await api('PUT', `/api/sheets/${sheet.id}?k=${encodeURIComponent(key)}`, payload);
        saveMine({ id: sheet.id, key, title: sheet.title, at: Date.now() });
        renderRoster();
        renderPro();
        toast('Saved');
      },
    });
  }

  if (page === 'sheet') {
    let sheet = DATA.sheet;
    $$('[data-share]').forEach((el) => shareBar(el, sheet));
    const dlg = $('#claim-dlg');
    const form = $('#claim-form');
    let current = null;
    const fromMail = location.hash.match(/^#r=(\d+)\.([A-Za-z0-9]{16})$/);
    if (fromMail) {
      const all = myClaims(); all[fromMail[1]] = { sheet: sheet.id, key: fromMail[2] }; store.set('hu_claims', all);
      history.replaceState(null, '', location.pathname);
      setTimeout(() => { $(`[data-claim="${fromMail[1]}"]`)?.scrollIntoView({ block: 'center' }); toast('Tap "remove" next to your name to cancel.'); }, 50);
    }
    const remindBox = $('[data-remind]', form);
    const syncRemind = () => { if (remindBox) remindBox.hidden = !looksEmail(form.elements.contact.value); };
    form.elements.contact.addEventListener('input', syncRemind);

    function ics(slot) {
      const day = slot.date || sheet.date;
      if (!day) return '';
      const d = day.replace(/-/g, '');
      const next = new Date(day + 'T00:00:00Z'); next.setUTCDate(next.getUTCDate() + 1);
      const d2 = next.toISOString().slice(0, 10).replace(/-/g, '');
      const t = (s) => String(s).replace(/[\\,;]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
      const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Signupsy//EN', 'BEGIN:VEVENT', `UID:${sheet.id}-${slot.id}@signupsy`,
        `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${d2}`,
        `SUMMARY:${t(sheet.title + ': ' + slot.label)}`, `LOCATION:${t(sheet.location || '')}`, `DESCRIPTION:${t((sheet.time && !slot.date ? sheet.time + '\n' : '') + location.href)}`,
        'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(body);
    }

    function render() {
      const mineC = myClaims();
      $('#slots').innerHTML = sheet.slots.map((s) => {
        const full = s.claims.length >= s.capacity;
        return `<li class="slot${full ? ' full' : ''}" data-slot="${s.id}">
          <div class="slot-main">
            <div class="slot-label">${esc(s.label)}${s.detail ? ` <span class="muted">· ${esc(s.detail)}</span>` : ''}</div>
            <ul class="who">${s.claims.map((c) => `<li data-claim="${c.id}"><span class="nm">${esc(c.name)}</span>${c.note ? ` <span class="muted">· ${esc(c.note)}</span>` : ''}${mineC[c.id] ? ` <span class="you">you</span> <button class="linkbtn" data-unclaim="${c.id}">remove</button>` : ''}</li>`).join('')}</ul>
          </div>
          <div class="slot-side">
            <span class="count">${s.claims.length}/${s.capacity}</span>
            ${full ? '<span class="tag">Full</span>' : sheet.closed ? '' : `<button class="btn btn-small" data-claim-slot="${s.id}">Sign up</button>`}
          </div>
        </li>`;
      }).join('');
      const pct = sheet.totals.slots ? Math.round((100 * sheet.totals.filled) / sheet.totals.slots) : 0;
      $('.progress span').style.width = pct + '%';
      $('.progress-label').textContent = `${sheet.totals.filled} of ${sheet.totals.slots} spots filled`;
    }

    $('#slots').addEventListener('click', async (e) => {
      const sid = e.target.closest('[data-claim-slot]')?.dataset.claimSlot;
      const uid = e.target.closest('[data-unclaim]')?.dataset.unclaim;
      if (sid) {
        current = sheet.slots.find((s) => String(s.id) === sid);
        $('#claim-title').textContent = `Sign up: ${current.label}`;
        form.elements.name.value = store.get('hu_name', '');
        form.elements.contact.value = store.get('hu_contact', '');
        form.elements.note.value = '';
        $('.err', form).textContent = '';
        syncRemind();
        dlg.showModal();
        (form.elements.name.value ? form.elements.note : form.elements.name).focus();
      }
      if (uid) {
        if (!confirm('Remove your sign-up?')) return;
        const c = myClaims()[uid];
        try {
          const out = await api('DELETE', `/api/sheets/${sheet.id}/claims/${uid}`, null, { 'x-edit-key': c.key });
          const all = myClaims(); delete all[uid]; store.set('hu_claims', all);
          sheet = out.sheet; render(); toast('Removed');
        } catch (x) { toast(x.message); }
      }
    });

    $('[data-close]', form).addEventListener('click', () => dlg.close());
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = form.elements;
      const btn = $('[type=submit]', form);
      btn.disabled = true;
      try {
        const out = await api('POST', `/api/sheets/${sheet.id}/claims`, { slotId: current.id, name: f.name.value, contact: f.contact.value, note: f.note.value, remind: !!(f.remind && f.remind.checked && remindBox && !remindBox.hidden), website: f.website.value });
        store.set('hu_name', f.name.value.trim());
        if (f.contact.value.trim()) store.set('hu_contact', f.contact.value.trim());
        const all = myClaims(); all[out.claimId] = { sheet: sheet.id, key: out.editKey }; store.set('hu_claims', all);
        sheet = out.sheet;
        render();
        dlg.close();
        const cal = ics(current);
        const done = document.createElement('div');
        done.className = 'card done';
        done.innerHTML = `<strong>You're down for ${esc(current.label)}.</strong>
          <p class="small">${out.remind ? 'We will email you a reminder the day before. ' : ''}Changed your mind? Tap "remove" next to your name, on this phone${out.remind ? ', or use the link in the reminder' : ''}.</p>
          <p class="row">${cal ? `<a class="btn btn-small btn-ghost" download="${esc(sheet.title)}.ics" href="${cal}">Add to calendar</a>` : ''}
          <a class="btn btn-small" href="/?from=${esc(sheet.id)}">Make a sheet for your own event</a></p>`;
        $('.done')?.remove();
        $('.sheet-head').after(done);
        done.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (x) {
        $('.err', form).textContent = x.message;
        try { sheet = await api('GET', `/api/sheets/${sheet.id}`); render(); } catch { /* offline */ }
      }
      btn.disabled = false;
    });

    render();
    // Keep the list fresh while the page is open.
    setInterval(async () => {
      if (document.hidden || dlg.open) return;
      try { sheet = await api('GET', `/api/sheets/${sheet.id}`); render(); } catch { /* ignore */ }
    }, 20000);
  }
})();
