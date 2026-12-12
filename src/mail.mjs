// Outgoing email with no dependencies. Providers, picked from env:
//   Amazon SES (v2 API, SigV4 signed): AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY [+ AWS_REGION, default us-east-1]
//   Resend: RESEND_API_KEY
//   log (default): prints the email and reports it as not sent, so nothing is lost silently.
// MAIL_FROM sets the sender, e.g. "Signupsy <reminders@idealailabs.com>".
import { createHash, createHmac } from 'node:crypto';

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const hmac = (k, s) => createHmac('sha256', k).update(s, 'utf8').digest();

export function sigv4SigningKey(secret, dateStamp, region, service) {
  return hmac(hmac(hmac(hmac('AWS4' + secret, dateStamp), region), service), 'aws4_request');
}

export function signAws({ method, host, path, body, region, service, accessKey, secretKey, date = new Date() }) {
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const canonicalHeaders = `content-type:application/json\nhost:${host}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-date';
  const canonicalRequest = [method, path, '', canonicalHeaders, signedHeaders, sha256(body)].join('\n');
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n');
  const signature = createHmac('sha256', sigv4SigningKey(secretKey, dateStamp, region, service)).update(stringToSign, 'utf8').digest('hex');
  return {
    'content-type': 'application/json',
    'x-amz-date': amzDate,
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

export function makeMailer(env = process.env, fetchImpl = fetch) {
  const from = env.MAIL_FROM || 'Signupsy <reminders@idealailabs.com>';
  const provider = env.MAIL_PROVIDER
    || (env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY ? 'ses' : env.RESEND_API_KEY ? 'resend' : 'log');

  async function send({ to, subject, text, replyTo = '' }) {
    if (provider === 'ses') {
      const region = env.AWS_REGION || 'us-east-1';
      const host = `email.${region}.amazonaws.com`;
      const path = '/v2/email/outbound-emails';
      const body = JSON.stringify({
        FromEmailAddress: from,
        Destination: { ToAddresses: [to] },
        ...(replyTo ? { ReplyToAddresses: [replyTo] } : {}),
        Content: { Simple: { Subject: { Data: subject, Charset: 'UTF-8' }, Body: { Text: { Data: text, Charset: 'UTF-8' } } } },
      });
      const headers = signAws({ method: 'POST', host, path, body, region, service: 'ses', accessKey: env.AWS_ACCESS_KEY_ID, secretKey: env.AWS_SECRET_ACCESS_KEY });
      const res = await fetchImpl(`https://${host}${path}`, { method: 'POST', headers, body, signal: AbortSignal.timeout(10000) });
      if (!res.ok) return { ok: false, permanent: res.status >= 400 && res.status < 500 && res.status !== 429, error: `ses ${res.status} ${(await res.text()).slice(0, 200)}` };
      return { ok: true };
    }
    if (provider === 'resend') {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return { ok: false, permanent: res.status >= 400 && res.status < 500 && res.status !== 429, error: `resend ${res.status} ${(await res.text()).slice(0, 200)}` };
      return { ok: true };
    }
    console.log(`[mail:log] to=${to} subject=${JSON.stringify(subject)}`);
    return { ok: false, permanent: false, error: 'email sending is not switched on (no provider keys)' };
  }

  return { provider, from, enabled: provider !== 'log', send };
}
