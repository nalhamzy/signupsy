# Signupsy

One line in, a sign-up sheet out. No ads, no accounts. Zero dependencies (Node 22.13+, built-in SQLite).

    npm start        # http://localhost:8792  (PORT, DATA_DIR, BASE_URL, STATS_KEY)
    npm test

Optional AI drafting: set SIGNUPSY_LLM_URL, SIGNUPSY_LLM_KEY, SIGNUPSY_LLM_MODEL (any OpenAI-compatible API). Without them the rule parser in src/parse.mjs does the job.

Layout: server.mjs (routes) · src/parse.mjs (sentence -> sheet) · src/db.mjs (SQLite) · src/pages.mjs (HTML) · src/templates.mjs (landing pages) · src/pro.mjs (Pro keys) · src/mail.mjs (SES / Resend, no SDK) · src/remind.mjs (reminders + sign-up alerts) · public/ (app.js, app.css).

Pro ($4.99/month or $39/year): reminder emails the day before (09:00 in the organizer's time zone, only to people who tick the box), an email to the organizer on each sign-up, and the organizer's logo and colour. No accounts: the buyer pastes the licence key Lemon Squeezy emails them into a sheet's edit page; the browser remembers it for new sheets. Paid keys are re-checked daily.

Pro env (all optional): LEMONSQUEEZY_STORE_ID, CHECKOUT_MONTHLY_URL, CHECKOUT_YEARLY_URL; email: MAIL_FROM plus AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY (SES) or RESEND_API_KEY. Without an email provider nothing is queued or sent, and the edit page says so. Free test keys: `POST /api/pro/keys?k=STATS_KEY` with `{"email","note"}`.

Production needs a persistent disk for DATA_DIR. Plan and keep/stop line: IdealIntelligenceMobileApps/ops/growth/signupsy/PLAN.md
