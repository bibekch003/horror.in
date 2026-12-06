import { assertCsrf, conflict, ok, requireUser, route } from "@/lib/api";
import { retryJob } from "@/lib/jobs";
import { audit } from "@/lib/security/audit";

interface Ctx {
  params: Promise<{ id: string }>;
}

export const POST = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const { id } = await ctx.params;
  const job = await retryJob(user.id, id);
  if (!job) throw conflict("Only failed or cancelled jobs can be retried.");
  await audit({ action: "job.enqueue", actorId: user.id, targetType: "job", targetId: id, meta: { retry: true } });
  return ok({ job });
});
