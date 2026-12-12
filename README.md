# Signupsy

One line in, a sign-up sheet out. No ads, no accounts. Zero dependencies (Node 22.13+, built-in SQLite).

    npm start        # http://localhost:8792  (PORT, DATA_DIR, BASE_URL, STATS_KEY)
    npm test

Optional AI drafting: set SIGNUPSY_LLM_URL, SIGNUPSY_LLM_KEY, SIGNUPSY_LLM_MODEL (any OpenAI-compatible API). Without them the rule parser in src/parse.mjs does the job.

Layout: server.mjs (routes) · src/parse.mjs (sentence -> sheet) · src/db.mjs (SQLite) · src/pages.mjs (HTML) · src/templates.mjs (landing pages) · public/ (app.js, app.css).

Production needs a persistent disk for DATA_DIR. Plan and keep/stop line: IdealIntelligenceMobileApps/ops/growth/signupsy/PLAN.md
