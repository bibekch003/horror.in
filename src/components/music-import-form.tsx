"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, Field, Input, Select } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { ApiError, apiPost } from "@/lib/client/api";

import { MUSIC_CATEGORIES, SFX_CATEGORIES } from "@/lib/music/categories";

const CATEGORIES: string[] = [...MUSIC_CATEGORIES, ...SFX_CATEGORIES];

export function MusicImportForm() {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [kind, setKind] = React.useState("music");
  const [category, setCategory] = React.useState("dark_ambient");
  const [licenceType, setLicenceType] = React.useState("CC BY 4.0");
  const [licenceUrl, setLicenceUrl] = React.useState("");
  const [attribution, setAttribution] = React.useState("");
  const [commercialUse, setCommercialUse] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiPost("/api/music", {
        title,
        kind,
        category,
        licenceType,
        licenceUrl: licenceUrl || undefined,
        attribution: attribution || undefined,
        commercialUse,
      });
      toast.push({
        tone: "success",
        title: "Asset recorded",
        description: "It is unverified until an administrator reviews the licence.",
      });
      setOpen(false);
      setTitle("");
      router.refresh();
    } catch (err) {
      toast.push({ tone: "error", title: "Could not import", description: err instanceof ApiError ? err.message : "Try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="text-[14px] font-semibold">Import licensed audio</h2>
        <Button size="sm" variant="secondary" onClick={() => setOpen((v) => !v)}>
          {open ? "Close" : "Import"}
        </Button>
      </CardHeader>
      {open ? (
        <CardBody>
          <form onSubmit={submit} className="space-y-3">
            <Field label="Title" htmlFor="m-title">
              <Input id="m-title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type" htmlFor="m-kind">
                <Select
                  id="m-kind"
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setCategory(e.target.value === "music" ? "dark_ambient" : "environment");
                  }}
                >
                  <option value="music">Music</option>
                  <option value="sfx">Sound effect</option>
                </Select>
              </Field>
              <Field label="Category" htmlFor="m-cat">
                <Select id="m-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c.replace(/_/g, " ")}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Licence type" htmlFor="m-lic" hint="Exactly as stated by the source, e.g. CC0, CC BY 4.0, paid library licence.">
              <Input id="m-lic" value={licenceType} onChange={(e) => setLicenceType(e.target.value)} required maxLength={60} />
            </Field>
            <Field label="Licence URL" htmlFor="m-url">
              <Input id="m-url" type="url" value={licenceUrl} onChange={(e) => setLicenceUrl(e.target.value)} placeholder="https://" />
            </Field>
            <Field label="Attribution text" htmlFor="m-attr">
              <Input id="m-attr" value={attribution} onChange={(e) => setAttribution(e.target.value)} maxLength={300} />
            </Field>
            <label className="flex items-start gap-2 text-[13px] leading-5 text-content-muted">
              <input
                type="checkbox"
                checked={commercialUse}
                onChange={(e) => setCommercialUse(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-ember"
              />
              The licence permits commercial use. I have checked this myself.
            </label>
            <Button type="submit" variant="primary" className="w-full" loading={busy}>
              Record asset
            </Button>
          </form>
        </CardBody>
      ) : null}
    </Card>
  );
}
