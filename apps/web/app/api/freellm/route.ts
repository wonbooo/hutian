import { and, isNull } from "drizzle-orm";
import { z } from "zod";
import { env } from "@/lib/env";
import { chatInput } from "@/lib/validation/freellm";
import { getDb } from "@/server/db";
import { installations } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { gateway, infoFor } from "@/server/freellm/config";
import { checkModels, reply } from "@/server/freellm/service";
import { readInput, withUser } from "@/server/http";
import { installKey } from "@/server/market/catalog";

const command = z.union([z.object({ action: z.literal("models") }).strict(), chatInput]);
async function requireInstall(id: string) {
  const db = await getDb();
  const [app] = await db
    .select({ id: installations.appId })
    .from(installations)
    .where(and(installKey(id, "freellm"), isNull(installations.removedAt)))
    .limit(1);
  if (!app) throw new AppError("请先从坊市安装 FreeLLM", 403);
}
export function GET(request: Request) {
  return withUser(request, async (viewer) => {
    await requireInstall(viewer.id);
    return Response.json(infoFor(env, viewer));
  });
}
export function POST(request: Request) {
  return withUser(request, async (viewer) => {
    await requireInstall(viewer.id);
    const input = await readInput(request, command, 48 * 1024);
    if ("action" in input)
      return Response.json(await checkModels(gateway(env, viewer), viewer.id, request.signal));
    return reply(gateway(env, viewer, input.model), viewer.id, request.signal, input);
  });
}
