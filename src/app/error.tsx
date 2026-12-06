"use client";

import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Client-side breadcrumb only; the server logs the full error.
    console.error(JSON.stringify({ level: "error", scope: "client", message: error.message, digest: error.digest }));
  }, [error]);

  return (
    <div className="grid min-h-dvh place-items-center px-5">
      <div className="w-full max-w-md space-y-4 text-center">
        <p className="label">Something broke</p>
        <h1 className="font-display text-2xl font-semibold">This screen failed to load</h1>
        <p className="text-[13px] leading-6 text-content-muted">
          Your work is saved on the server. Retry the view, or return to the dashboard.
        </p>
        {error.digest ? <p className="text-2xs text-content-faint">Reference: {error.digest}</p> : null}
        <div className="flex justify-center gap-2">
          <button
            onClick={reset}
            className="h-9 rounded-lg bg-ember px-4 text-sm font-medium text-white hover:bg-ember-bright"
          >
            Try again
          </button>
          <a href="/dashboard" className="h-9 rounded-lg border border-line px-4 text-sm leading-9 hover:bg-panel-raised">
            Dashboard
          </a>
        </div>
      </div>
    </div>
  );
}
