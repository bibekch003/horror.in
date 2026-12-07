"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Clapperboard,
  Gauge,
  LayoutGrid,
  LogOut,
  Menu,
  Music4,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/util/cn";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export interface ShellUser {
  id: string;
  email: string;
  displayName: string;
  role: "user" | "admin";
  plan: string;
  creditBalance: number;
  isGuest?: boolean;
}

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: Gauge },
  { href: "/studio", label: "Story studio", icon: Sparkles },
  { href: "/projects", label: "Projects", icon: LayoutGrid },
  { href: "/library", label: "Library", icon: Music4 },
  { href: "/references", label: "References", icon: BookOpen },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({
  user,
  csrfToken,
  unread,
  children,
}: {
  user: ShellUser;
  csrfToken: string;
  unread: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setOpen(false), [pathname]);

  async function logout() {
    setBusy(true);
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "x-csrf-token": csrfToken },
      });
      if (!res.ok) throw new Error("Sign out failed");
      router.push(user.isGuest ? "/dashboard" : "/login");
      router.refresh();
    } catch {
      toast.push({ tone: "error", title: "Could not sign out", description: "Please try again." });
      setBusy(false);
    }
  }

  const nav = user.role === "admin" ? [...NAV, { href: "/admin", label: "Admin", icon: ShieldCheck }] : NAV;

  return (
    <div className="min-h-dvh bg-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-panel-raised focus:px-3 focus:py-2 focus:text-sm"
      >
        Skip to content
      </a>
      <div className="flex min-h-dvh">
        {/* Sidebar */}
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-40 w-[248px] shrink-0 border-r border-line bg-ink-soft transition-transform duration-200 ease-smooth lg:static lg:translate-x-0",
            open ? "translate-x-0" : "-translate-x-full",
          )}
          aria-label="Primary"
        >
          <div className="flex h-14 items-center justify-between px-4">
            <Link href="/dashboard" className="group flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-ember/15 text-[13px] font-bold text-ember-bright ring-1 ring-inset ring-ember/30">
                H
              </span>
              <span className="font-display text-[13px] font-semibold uppercase tracking-[0.22em] text-content">
                Horrify<span className="text-ember">AI</span>
              </span>
            </Link>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-1.5 text-content-muted hover:bg-panel-raised lg:hidden"
              aria-label="Close navigation"
            >
              <X size={16} />
            </button>
          </div>

          <nav className="flex flex-col gap-0.5 px-2.5 py-2">
            {nav.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
                    active
                      ? "bg-panel-raised text-content"
                      : "text-content-muted hover:bg-panel-raised/60 hover:text-content",
                  )}
                >
                  <Icon size={15} className={active ? "text-ember-bright" : "text-content-faint"} aria-hidden />
                  {item.label}
                  {item.href === "/settings" && unread > 0 ? (
                    <span className="ml-auto rounded-full bg-ember px-1.5 text-2xs font-semibold text-white">{unread}</span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="absolute inset-x-0 bottom-0 border-t border-line p-3">
            <div className="mb-2 rounded-lg border border-line bg-panel px-3 py-2">
              <p className="truncate text-[13px] font-medium text-content">
                {user.isGuest ? "Guest workspace" : user.displayName}
              </p>
              <p className="truncate text-2xs text-content-faint">
                {user.isGuest ? "Private to this browser" : user.email}
              </p>
              <div className="mt-2 flex items-center justify-between text-2xs">
                <span className="uppercase tracking-[0.1em] text-content-faint">{user.plan}</span>
                <span className="tabular-nums text-content-muted">{user.creditBalance} credits</span>
              </div>
            </div>
            <Button variant="ghost" size="sm" className="w-full justify-start" onClick={logout} loading={busy}>
              <LogOut size={14} aria-hidden /> {user.isGuest ? "Start a fresh workspace" : "Sign out"}
            </Button>
          </div>
        </aside>

        {open ? (
          <div
            className="fixed inset-0 z-30 bg-black/60 lg:hidden"
            onClick={() => setOpen(false)}
            aria-hidden
          />
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-ink/85 px-4 backdrop-blur-md lg:px-6">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-md p-1.5 text-content-muted hover:bg-panel-raised lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
            <div className="flex items-center gap-2 text-[13px] text-content-muted">
              <Clapperboard size={14} className="text-content-faint" aria-hidden />
              <span className="hidden sm:inline">Production workspace</span>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Link
                href="/studio"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-ember px-3 text-[13px] font-medium text-white transition-colors hover:bg-ember-bright"
              >
                <Sparkles size={13} aria-hidden /> New story
              </Link>
            </div>
          </header>
          <main id="main" className="flex-1 px-4 py-6 lg:px-6 lg:py-8">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
