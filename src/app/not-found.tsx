import Link from "next/link";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-5">
      <div className="w-full max-w-md space-y-4 text-center">
        <p className="label">404</p>
        <h1 className="font-display text-2xl font-semibold">That page does not exist</h1>
        <p className="text-[13px] leading-6 text-content-muted">
          The project may have been deleted, or the link is wrong. Nothing was changed.
        </p>
        <Link href="/dashboard" className="inline-flex h-9 items-center rounded-lg border border-line px-4 text-sm hover:bg-panel-raised">
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
