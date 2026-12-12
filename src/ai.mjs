// Optional LLM pass for the one-line drafter. Off unless SIGNUPSY_LLM_URL and
// SIGNUPSY_LLM_KEY are set (any OpenAI-compatible chat endpoint, e.g. Qwen on
// DashScope). The rule parser in parse.mjs is always the fallback, and the
// model's answer is validated and clipped before anyone sees it.
import { parseSentence, MAX_SLOTS } from './parse.mjs';

const SYSTEM = `You turn one sentence about a group event into a sign-up sheet.
Reply with JSON only: {"title": string (max 60 chars), "date": "YYYY-MM-DD" or "", "time": string or "",
"location": string or "", "slots": [{"label": string (max 60), "detail": string (max 60), "capacity": integer 1-50}]}.
Slots are the things or time blocks people sign up for. 3 to 30 slots. Plain words, no emoji.
Today is {TODAY}. Dates in the past mean next year.`;

export async function draft(text, now = new Date(), env = process.env) {
  const base = parseSentence(text, now);
  if (!env.SIGNUPSY_LLM_URL || !env.SIGNUPSY_LLM_KEY || !text || text.length < 8) return { ...base, source: 'rules' };
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch(env.SIGNUPSY_LLM_URL.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.SIGNUPSY_LLM_KEY}` },
      body: JSON.stringify({
        model: env.SIGNUPSY_LLM_MODEL || 'qwen-plus',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM.replace('{TODAY}', now.toISOString().slice(0, 10)) },
          { role: 'user', content: text.slice(0, 500) },
        ],
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return { ...base, source: 'rules' };
    const body = await res.json();
    const j = JSON.parse(body?.choices?.[0]?.message?.content || '{}');
    const slots = Array.isArray(j.slots) ? j.slots
      .map((s) => ({ label: String(s?.label || '').slice(0, 80).trim(), detail: String(s?.detail || '').slice(0, 80).trim(), capacity: Math.max(1, Math.min(50, parseInt(s?.capacity, 10) || 1)) }))
      .filter((s) => s.label).slice(0, MAX_SLOTS) : [];
    if (slots.length < 2) return { ...base, source: 'rules' };
    return {
      ...base,
      title: String(j.title || base.title).slice(0, 100).trim() || base.title,
      date: /^\d{4}-\d{2}-\d{2}$/.test(j.date || '') ? j.date : base.date,
      time: String(j.time || base.time).slice(0, 40),
      location: String(j.location || base.location).slice(0, 100),
      // Dated series (meal trains, weekly rotas) keep the parser's slots: they carry real dates for reminders.
      slots: base.slots.length && base.slots.every((s) => s.date) ? base.slots : slots,
      source: 'ai',
    };
  } catch {
    return { ...base, source: 'rules' };
  }
}
