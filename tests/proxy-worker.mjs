/**
 * Exercises the Gemini proxy worker without deploying it: origin checks,
 * method handling, model validation and that the key travels as a header.
 */
import worker from "../proxy/worker.js";

const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!ok) failures.push(name);
};

const env = { GEMINI_API_KEY: "test-key-not-real", ALLOWED_ORIGIN: "https://bibekch003.github.io" };
const post = (opts = {}) => {
  const method = opts.method ?? "POST";
  const init = {
    method,
    headers: { origin: opts.origin ?? "https://bibekch003.github.io", "content-type": "application/json" },
  };
  // GET/HEAD requests may not carry a body.
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    init.body = opts.body ?? JSON.stringify({ contents: [{ parts: [{ text: "hi" }] }] });
  }
  return new Request("https://proxy.example/?model=gemini-2.5-flash", init);
};

let forwarded = null;
globalThis.fetch = async (url, init) => {
  forwarded = { url, init };
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
};

const r1 = await worker.fetch(post(), env);
check("valid POST is forwarded", r1.status === 200);
check("upstream URL is the model endpoint", /models\/gemini-2\.5-flash:generateContent$/.test(forwarded.url), forwarded.url);
check("key travels as a header, not the URL", forwarded.init.headers["x-goog-api-key"] === "test-key-not-real" && !forwarded.url.includes("key="));
check("CORS header echoes the allowed origin", r1.headers.get("access-control-allow-origin") === "https://bibekch003.github.io");

const r2 = await worker.fetch(post({ origin: "https://evil.example" }), env);
check("foreign origin is rejected", r2.status === 403);

const r3 = await worker.fetch(post({ method: "GET" }), env);
check("GET is rejected", r3.status === 405);

const r4 = await worker.fetch(post({ method: "OPTIONS" }), env);
check("preflight is answered", r4.status === 204);

const r5 = await worker.fetch(
  new Request("https://proxy.example/?model=../../secrets", { method: "POST", headers: { origin: env.ALLOWED_ORIGIN }, body: "{}" }),
  env,
);
check("model name is validated", r5.status === 400);

const r6 = await worker.fetch(post(), { ALLOWED_ORIGIN: env.ALLOWED_ORIGIN });
check("missing key fails loudly", r6.status === 500);

const r7 = await worker.fetch(post({ body: "x".repeat(70_000) }), env);
check("oversized body is rejected", r7.status === 413);

console.log(failures.length ? `\n${failures.length} failed` : "\nproxy worker behaves correctly");
process.exit(failures.length ? 1 : 0);
