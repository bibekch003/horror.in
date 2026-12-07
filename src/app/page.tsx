import Link from "next/link";
import { ArrowRight, Clapperboard, Image as ImageIcon, Mic2, Music4, Scissors, ShieldCheck, Sparkles } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { guestModeEnabled } from "@/lib/auth/guest";

export const dynamic = "force-dynamic";

const PIPELINE = [
  { icon: Sparkles, title: "Story", body: "Genre, duration, perspective, suspense and pacing produce an original, sectioned script." },
  { icon: ImageIcon, title: "Scenes", body: "Every section becomes a scene with narration, timing and a cinematic visual prompt." },
  { icon: Mic2, title: "Narration", body: "Chunked TTS with voice profiles, speed, pitch and pauses. Swappable providers." },
  { icon: Music4, title: "Sound", body: "Licensed music and effects with attribution and commercial-use flags on every asset." },
  { icon: Clapperboard, title: "Video", body: "FFmpeg renders 16:9 long-form and 9:16 shorts, with burned-in subtitles." },
  { icon: Scissors, title: "Shorts", body: "Standalone vertical cuts with hooks, scored from the story's strongest sections." },
];

export default async function LandingPage() {
  const session = await getSession();
  const openAccess = guestModeEnabled();
  const primaryHref = session ? "/dashboard" : openAccess ? "/dashboard" : "/register";

  return (
    <div className="min-h-dvh bg-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-ink/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-5">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-ember/15 text-[13px] font-bold text-ember-bright ring-1 ring-inset ring-ember/30">
            H
          </span>
          <span className="font-display text-[13px] font-semibold uppercase tracking-[0.22em]">
            Horrify<span className="text-ember">AI</span>
          </span>
          <nav className="ml-auto flex items-center gap-1 text-[13px] text-content-muted">
            <a href="#pipeline" className="rounded-md px-3 py-1.5 hover:bg-panel-raised hover:text-content">
              Pipeline
            </a>
            <a href="#honest" className="rounded-md px-3 py-1.5 hover:bg-panel-raised hover:text-content">
              Status
            </a>
            <Link
              href={primaryHref}
              className="ml-1 rounded-lg border border-line px-3 py-1.5 text-content hover:bg-panel-raised"
            >
              {session || openAccess ? "Open studio" : "Sign in"}
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b border-line">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.55]"
            style={{
              background:
                "radial-gradient(900px 380px at 15% -10%, rgba(194,69,61,0.20), transparent 60%), radial-gradient(700px 320px at 85% 0%, rgba(30,58,49,0.55), transparent 65%)",
            }}
          />
          <div className="relative mx-auto max-w-6xl px-5 py-20 sm:py-28">
            <p className="label">Independent AI storytelling studio</p>
            <h1 className="mt-4 max-w-3xl font-display text-4xl font-semibold leading-[1.08] sm:text-5xl md:text-6xl">
              One idea in.
              <br />
              <span className="text-ember">A finished production out.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-[15px] leading-7 text-content-muted">
              HORRIFY AI turns a plain-language idea into an original story, a scene plan, narration, licensed sound
              and a rendered video — long-form or vertical. Every AI provider is replaceable, and the platform keeps
              working when one of them is unavailable.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href={primaryHref}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-ember px-5 text-[15px] font-medium text-white transition-colors hover:bg-ember-bright"
              >
                {openAccess ? "Start creating — no sign-up" : "Start a production"} <ArrowRight size={16} aria-hidden />
              </Link>
              <Link
                href="#honest"
                className="inline-flex h-11 items-center rounded-xl border border-line-strong px-5 text-[15px] text-content hover:bg-panel-raised"
              >
                What actually works today
              </Link>
            </div>
            <dl className="mt-14 grid max-w-3xl grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4">
              {[
                ["12", "story genres"],
                ["5–30", "minute runtimes"],
                ["6", "narrator presets"],
                ["2", "export formats"],
              ].map(([value, label]) => (
                <div key={label}>
                  <dt className="font-display text-2xl font-semibold tabular-nums">{value}</dt>
                  <dd className="mt-0.5 text-2xs uppercase tracking-[0.12em] text-content-faint">{label}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="pipeline" className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="font-display text-2xl font-semibold">The production line</h2>
          <p className="mt-2 max-w-2xl text-[15px] leading-7 text-content-muted">
            Each stage is a separate module with its own provider interface, so a studio can swap the model, the voice
            engine or the storage backend without touching the rest of the system.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {PIPELINE.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="surface p-5">
                  <Icon size={18} className="text-ember-bright" aria-hidden />
                  <h3 className="mt-3 text-[15px] font-semibold">{item.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-6 text-content-muted">{item.body}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section id="honest" className="border-y border-line bg-ink-soft">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 lg:grid-cols-2">
            <div>
              <p className="label">Honest status</p>
              <h2 className="mt-3 font-display text-2xl font-semibold">No demo data, no fake results</h2>
              <p className="mt-3 text-[15px] leading-7 text-content-muted">
                A production platform is only useful if it tells you which engine produced what. HORRIFY AI labels the
                story engine, the voice engine and the image engine on every asset, and refuses to present a fallback as
                if it were the requested provider.
              </p>
              <ul className="mt-5 space-y-2.5 text-[13px] leading-6 text-content-muted">
                <li className="flex gap-2.5">
                  <ShieldCheck size={15} className="mt-0.5 shrink-0 text-forest-pale" aria-hidden />
                  Row Level Security plus per-request ownership checks on every query.
                </li>
                <li className="flex gap-2.5">
                  <ShieldCheck size={15} className="mt-0.5 shrink-0 text-forest-pale" aria-hidden />
                  Background workers for all media work — video never renders inside a web request.
                </li>
                <li className="flex gap-2.5">
                  <ShieldCheck size={15} className="mt-0.5 shrink-0 text-forest-pale" aria-hidden />
                  Music licences are recorded as unverified until a human confirms them.
                </li>
              </ul>
            </div>
            <div className="surface divide-y divide-line">
              {[
                ["Story generation", "Working — built-in engine, external LLM optional"],
                ["Scene planning", "Working — narration, timing, visual prompts"],
                ["Narration", "Working — offline preview voice; production voices need a TTS provider"],
                ["Images", "Working — procedural placeholders; image models optional"],
                ["Video render", "Working — FFmpeg 16:9 and 9:16 with subtitles"],
                ["Shorts & thumbnails", "Working — vertical cuts and title cards"],
                ["Billing", "Not enabled — credit ledger only, no payments taken"],
              ].map(([label, status]) => (
                <div key={label} className="flex items-center justify-between gap-4 px-5 py-3">
                  <span className="text-[13px] text-content">{label}</span>
                  <span className="text-right text-2xs uppercase tracking-[0.08em] text-content-faint">{status}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-2xs text-content-faint">
        <p>HORRIFY AI — provider-independent storytelling and production.</p>
        <p>Built to run on portable PostgreSQL, S3-compatible storage and FFmpeg.</p>
      </footer>
    </div>
  );
}
