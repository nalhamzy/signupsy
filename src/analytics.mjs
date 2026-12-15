// Google Analytics 4: the studio's shared property, stream "All studio web sites", ID G-LGG5NC67BR
// (see IdealIntelligenceMobileApps ops/growth/web-analytics). Signupsy's content security policy runs no
// inline script, so the snippet's inline part lives in public/ga.js: same consent setup, plus a clean-up that
// keeps anything people type out of the page address sent to Google.
// Only the public pages carry the tag: home, the editor (/new), use-case pages, Pro and Privacy.
// Never a sheet (/s/), an edit page (/e/), the not-found page or an API response.
export const GA_ID = 'G-LGG5NC67BR';
export const GA_SRC = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
export const GA_TAG = `<script async src="${GA_SRC}"></script>\n<script src="/ga.js?v=1"></script>`;

const BASE_CSP = {
  'default-src': "'self'",
  'img-src': "'self' data:",
  'style-src': "'self' 'unsafe-inline'",
  'script-src': "'self'",
  'connect-src': "'self'",
  'base-uri': "'none'",
  'form-action': "'self'",
  'frame-ancestors': "'none'",
};
const csp = (o) => Object.entries(o).map(([k, v]) => `${k} ${v}`).join('; ');

// Every page without the tag keeps the strict policy. Pages with it may also load gtag.js and send hits to Google.
export const CSP = csp(BASE_CSP);
export const CSP_GA = csp({
  ...BASE_CSP,
  'img-src': "'self' data: https://*.google-analytics.com https://*.googletagmanager.com",
  'script-src': "'self' https://www.googletagmanager.com",
  'connect-src': "'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com",
});
