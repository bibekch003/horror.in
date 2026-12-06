import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-line bg-ink-soft p-10 lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(700px 320px at 20% 0%, rgba(194,69,61,0.22), transparent 65%), radial-gradient(600px 300px at 90% 90%, rgba(30,58,49,0.6), transparent 70%)",
          }}
        />
        <Link href="/" className="relative flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-ember/15 text-[13px] font-bold text-ember-bright ring-1 ring-inset ring-ember/30">
            H
          </span>
          <span className="font-display text-[13px] font-semibold uppercase tracking-[0.22em]">
            Horrify<span className="text-ember">AI</span>
          </span>
        </Link>
        <div className="relative max-w-md">
          <p className="font-display text-2xl font-medium leading-snug text-content">
            “An idea, a genre, and thirty minutes later there is a script, a scene plan and a rendered cut.”
          </p>
          <p className="mt-4 text-[13px] text-content-faint">
            Every stage is swappable. Every asset records which engine produced it.
          </p>
        </div>
        <p className="relative text-2xs uppercase tracking-[0.12em] text-content-faint">
          Portable PostgreSQL · S3-compatible storage · FFmpeg
        </p>
      </div>

      <div className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <Link href="/" className="mb-8 flex items-center gap-2 lg:hidden">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-ember/15 text-[13px] font-bold text-ember-bright ring-1 ring-inset ring-ember/30">
              H
            </span>
            <span className="font-display text-[13px] font-semibold uppercase tracking-[0.22em]">
              Horrify<span className="text-ember">AI</span>
            </span>
          </Link>
          {children}
        </div>
      </div>
    </div>
  );
}
