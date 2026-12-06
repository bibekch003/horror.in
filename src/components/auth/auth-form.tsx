"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { ApiError, apiPost } from "@/lib/client/api";

type Mode = "login" | "register";

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [displayName, setDisplayName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      if (mode === "register") {
        await apiPost("/api/auth/register", { email, password, displayName });
      } else {
        await apiPost("/api/auth/login", { email, password });
      }
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        const details = err.details;
        if (Array.isArray(details)) {
          const map: Record<string, string> = {};
          for (const d of details as { path?: string; message?: string }[]) {
            if (d.path) map[d.path] = d.message ?? "Invalid value";
          }
          setFieldErrors(map);
        }
      } else {
        setError("Something went wrong. Please try again.");
      }
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {mode === "register" ? (
        <Field label="Display name" htmlFor="displayName" error={fieldErrors.displayName}>
          <Input
            id="displayName"
            name="displayName"
            autoComplete="name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
            minLength={2}
            maxLength={60}
          />
        </Field>
      ) : null}

      <Field label="Email" htmlFor="email" error={fieldErrors.email}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </Field>

      <Field
        label="Password"
        htmlFor="password"
        hint={mode === "register" ? "At least 10 characters. Stored as a scrypt hash." : undefined}
        error={fieldErrors.password}
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === "register" ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={mode === "register" ? 10 : 1}
        />
      </Field>

      {error ? (
        <p role="alert" className="rounded-lg border border-signal-danger/40 bg-signal-danger/10 px-3 py-2 text-[13px] text-[#F0A9A3]">
          {error}
        </p>
      ) : null}

      <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>
        {mode === "register" ? "Create account" : "Sign in"}
      </Button>

      <p className="text-center text-[13px] text-content-muted">
        {mode === "register" ? (
          <>
            Already have an account?{" "}
            <Link href="/login" className="text-content underline decoration-line-strong underline-offset-4 hover:decoration-ember">
              Sign in
            </Link>
          </>
        ) : (
          <>
            New here?{" "}
            <Link href="/register" className="text-content underline decoration-line-strong underline-offset-4 hover:decoration-ember">
              Create an account
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
