import { assertCsrf, conflict, ok, requireUser, route } from "@/lib/api";
import { cancelJob } from "@/lib/jobs";
import { audit } from "@/lib/security/audit";

interface Ctx {
  params: Promise<{ id: string }>;
}

export const POST = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const { id } = await ctx.params;
  const job = await cancelJob(user.id, id);
  if (!job) throw conflict("That job has already finished or does not exist.");
  await audit({ action: "job.cancel", actorId: user.id, targetType: "job", targetId: id });
  return ok({ job });
});
