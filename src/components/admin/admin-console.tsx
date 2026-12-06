"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, Select } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { ApiError, apiPost } from "@/lib/client/api";
import type { ProviderInfo } from "@/lib/providers/types";

interface AdminUser {
  id: string;
  email: string;
  role: "user" | "admin";
  status: string;
  plan: string;
  credit_balance: number;
  last_login_at: string | null;
}

interface Flag {
  key: string;
  enabled: boolean;
  description: string | null;
}

export function AdminConsole({
  users,
  flags,
  providers,
}: {
  users: AdminUser[];
  flags: Flag[];
  providers: Record<string, ProviderInfo[]>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);

  async function toggleFlag(flag: Flag) {
    setBusy(flag.key);
    try {
      await apiPost("/api/admin/flags", { key: flag.key, enabled: !flag.enabled });
      toast.push({ tone: "success", title: `${flag.key} ${flag.enabled ? "disabled" : "enabled"}` });
      router.refresh();
    } catch (err) {
      toast.push({ tone: "error", title: "Update failed", description: err instanceof ApiError ? err.message : "Try again." });
    } finally {
      setBusy(null);
    }
  }

  async function updateUser(user: AdminUser, patch: Record<string, unknown>) {
    setBusy(user.id);
    try {
      await apiPost(`/api/admin/users/${user.id}`, patch);
      toast.push({ tone: "success", title: "User updated" });
      router.refresh();
    } catch (err) {
      toast.push({ tone: "error", title: "Update failed", description: err instanceof ApiError ? err.message : "Try again." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <Card>
        <CardHeader>
          <h2 className="text-[14px] font-semibold">Users</h2>
          <span className="text-2xs text-content-faint">{users.length} most recent</span>
        </CardHeader>
        <CardBody className="divide-y divide-line/70">
          {users.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-[13px]">{u.email}</p>
                <p className="text-2xs text-content-faint">
                  {u.plan} · {u.credit_balance} credits · {u.status}
                  {u.last_login_at ? ` · last seen ${new Date(u.last_login_at).toLocaleDateString()}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge tone={u.role === "admin" ? "ember" : "neutral"}>{u.role}</Badge>
                <Select
                  aria-label={`Plan for ${u.email}`}
                  value={u.plan}
                  disabled={busy === u.id}
                  onChange={(e) => updateUser(u, { plan: e.target.value })}
                  className="h-8 w-28 text-2xs"
                >
                  {["free", "creator", "professional", "studio"].map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  variant={u.status === "suspended" ? "secondary" : "danger"}
                  disabled={busy === u.id}
                  onClick={() => updateUser(u, { status: u.status === "suspended" ? "active" : "suspended" })}
                >
                  {u.status === "suspended" ? "Restore" : "Suspend"}
                </Button>
              </div>
            </div>
          ))}
        </CardBody>
      </Card>

      <div className="space-y-5">
        <Card>
          <CardHeader>
            <h2 className="text-[14px] font-semibold">Feature flags</h2>
          </CardHeader>
          <CardBody className="space-y-2">
            {flags.map((f) => (
              <div key={f.key} className="flex items-center justify-between gap-2 py-1.5">
                <div className="min-w-0">
                  <p className="text-[13px]">{f.key}</p>
                  <p className="text-2xs text-content-faint">{f.description}</p>
                </div>
                <Button size="sm" variant={f.enabled ? "secondary" : "outline"} onClick={() => toggleFlag(f)} loading={busy === f.key}>
                  {f.enabled ? "On" : "Off"}
                </Button>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-[14px] font-semibold">Provider availability</h2>
          </CardHeader>
          <CardBody className="space-y-1.5">
            {Object.entries(providers).flatMap(([group, list]) =>
              list.map((p) => (
                <div key={`${group}-${p.id}`} className="flex items-center justify-between gap-2 text-2xs">
                  <span className="text-content-muted">
                    {group}/{p.id}
                  </span>
                  <Badge tone={p.configured ? "success" : "neutral"}>{p.configured ? "up" : "unset"}</Badge>
                </div>
              )),
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
