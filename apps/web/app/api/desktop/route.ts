import { z } from "zod";
import { desktopAction } from "@/lib/validation/market";
import { getDb } from "@/server/db";
import { readInput, withUser } from "@/server/http";
import { changeDesktop, loadDesktop } from "@/server/market/desktop";
import { runtime } from "@/server/runtime/registry";

export function GET(request: Request) {
  return withUser(request, async (viewer) =>
    Response.json(
      await loadDesktop(
        await getDb(),
        viewer,
        request.headers.get("x-hutian-scope") === "desktop" ? "desktop" : undefined,
      ),
    ),
  );
}

const changeSchema = z.object({
  revision: z.int().nonnegative(),
  command: desktopAction,
  userId: z.string(),
});
export function POST(request: Request) {
  return withUser(request, async (viewer) => {
    const { revision, command, userId } = await readInput(request, changeSchema);
    if (viewer.id !== userId)
      return Response.json({ error: "账号已切换，请刷新桌面" }, { status: 409 });
    const db = await getDb();
    await changeDesktop(db, viewer, revision, command);
    if (command.action === "remove" || command.action === "purge")
      runtime.stopApp(viewer.id, command.id);
    if (command.action === "install") runtime.stopApp(viewer.id, command.id, command.version);
    return Response.json(
      await loadDesktop(
        db,
        viewer,
        request.headers.get("x-hutian-scope") === "desktop" ? "desktop" : undefined,
      ),
    );
  });
}
