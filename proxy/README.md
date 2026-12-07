# Gemini proxy (optional)

Lets the studio use Gemini without exposing a key in the page.

## Why this exists

A GitHub Pages site ships every line of JavaScript to every visitor. A key in
that code is a public key: it will be scraped and revoked. The proxy keeps the
key server-side and exposes one endpoint that only accepts POSTs from your
site's origin.

## Deploy (about 3 minutes, free tier)

1. Create a key at <https://aistudio.google.com/apikey> (free, no card).
2. Sign in at <https://dash.cloudflare.com> → **Workers & Pages** → **Create**
   → **Worker** → name it `horrify-gemini-proxy` → **Deploy**.
3. **Edit code**, replace everything with the contents of `worker.js`, **Deploy**.
4. **Settings → Variables and Secrets**:
   - Add a **Secret** named `GEMINI_API_KEY` with your key.
   - Add a **Variable** named `ALLOWED_ORIGIN` = `https://bibekch003.github.io`.
5. Copy the worker URL (`https://horrify-gemini-proxy.<account>.workers.dev`).
6. In the studio, open **Quick draft mode (Gemini)**, paste it into **Proxy URL**,
   tick **Write stories with Gemini**. No key is needed in the browser.

## What it does not do

- It does not hide usage from Google: requests are billed to your key.
- The origin check stops embedding from other sites, not a determined abuser
  with a proxy of their own. If that matters, put Cloudflare Access or a shared
  token in front of it.
- Free Workers allow 100,000 requests a day, which is far beyond this use.
