import { notFound, ok, requireUser, route } from "@/lib/api";
import { getJob } from "@/lib/jobs";

interface Ctx {
  params: Promise<{ id: string }>;
}

export const GET = route<Ctx>(async (_req, ctx) => {
  const { user } = await requireUser();
  const { id } = await ctx.params;
  const job = await getJob(user.id, id);
  if (!job) throw notFound("Job not found.");
  return ok({ job });
});
