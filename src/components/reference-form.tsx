"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { ApiError, apiPost } from "@/lib/client/api";

export function ReferenceForm() {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [sourceType, setSourceType] = React.useState("public_domain");
  const [licence, setLicence] = React.useState("");
  const [attribution, setAttribution] = React.useState("");
  const [content, setContent] = React.useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiPost<{ duplicated?: boolean }>("/api/references", {
        title,
        sourceType,
        licence,
        attribution: attribution || undefined,
        content,
      });
      toast.push({
        tone: res.duplicated ? "info" : "success",
        title: res.duplicated ? "Already submitted" : "Submitted for review",
        description: res.duplicated ? "An identical source is already in the queue." : "An administrator reviews it before it is used.",
      });
      setTitle("");
      setContent("");
      router.refresh();
    } catch (err) {
      toast.push({ tone: "error", title: "Could not submit", description: err instanceof ApiError ? err.message : "Try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="text-[14px] font-semibold">Submit a reference</h2>
      </CardHeader>
      <CardBody>
        <form onSubmit={submit} className="space-y-3">
          <Field label="Title" htmlFor="r-title">
            <Input id="r-title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} />
          </Field>
          <Field label="Source type" htmlFor="r-type">
            <Select id="r-type" value={sourceType} onChange={(e) => setSourceType(e.target.value)}>
              <option value="public_domain">Public domain</option>
              <option value="licensed">Licensed</option>
              <option value="upload">My own notes</option>
              <option value="url">URL reference</option>
            </Select>
          </Field>
          <Field label="Licence" htmlFor="r-lic" hint="State it exactly. Unknown licences are rejected at review.">
            <Input id="r-lic" value={licence} onChange={(e) => setLicence(e.target.value)} required maxLength={80} placeholder="Public domain (pre-1929)" />
          </Field>
          <Field label="Attribution" htmlFor="r-attr">
            <Input id="r-attr" value={attribution} onChange={(e) => setAttribution(e.target.value)} maxLength={300} />
          </Field>
          <Field label="Notes or excerpt" htmlFor="r-content" hint="Craft notes are safest — avoid pasting copyrighted prose.">
            <Textarea id="r-content" value={content} onChange={(e) => setContent(e.target.value)} rows={5} maxLength={200000} />
          </Field>
          <p className="rounded-lg border border-line bg-panel-sunken px-3 py-2 text-2xs leading-5 text-content-faint">
            Do not submit copyrighted story text. Duplicate content is detected by hash and rejected.
          </p>
          <Button type="submit" variant="primary" className="w-full" loading={busy}>
            Submit for review
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
