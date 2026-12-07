/**
 * HORRIFY AI — Gemini proxy (Cloudflare Worker).
 *
 * A static page cannot hold an API key: everything it ships is public. This
 * worker keeps the key in a secret and exposes one narrow endpoint, so the
 * studio can call the model without the key ever reaching the browser.
 *
 * Deploy: see proxy/README.md. Set two values in the dashboard:
 *   GEMINI_API_KEY  (secret)  your key from aistudio.google.com/apikey
 *   ALLOWED_ORIGIN  (variable) https://bibekch003.github.io
 */

const MAX_BODY = 60_000; // characters; a story request is ~4 kB

function cors(origin) {
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "origin",
  };
}

export default {
  async fetch(request, env) {
    const allowed = env.ALLOWED_ORIGIN || "https://bibekch003.github.io";
    const origin = request.headers.get("origin") || "";
    const headers = cors(origin || allowed);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers });
    if (!origin.startsWith(allowed)) return new Response("Origin not allowed", { status: 403, headers });
    if (!env.GEMINI_API_KEY) return new Response("Proxy has no GEMINI_API_KEY set", { status: 500, headers });

    const model = new URL(request.url).searchParams.get("model") || "gemini-2.5-flash";
    if (!/^gemini-[a-z0-9.\-]{1,40}$/.test(model)) {
      return new Response("Invalid model", { status: 400, headers });
    }

    const body = await request.text();
    if (body.length > MAX_BODY) return new Response("Request too large", { status: 413, headers });

    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body,
      },
    );

    return new Response(upstream.body, {
      status: upstream.status,
      headers: { ...headers, "content-type": "application/json" },
    });
  },
};
