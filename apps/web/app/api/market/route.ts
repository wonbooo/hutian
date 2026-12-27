import { maxPackageBytes, publishSchema } from "@/lib/validation/market";
import { getDb } from "@/server/db";
import { readInput, withUser } from "@/server/http";
import { loadDesktop } from "@/server/market/desktop";
import { publish } from "@/server/market/publish";

export function POST(request: Request) {
  return withUser(request, async (viewer) => {
    const input = await readInput(request, publishSchema, maxPackageBytes * 2 + 8192);
    const db = await getDb();
    const id = await publish(db, viewer, input);
    return Response.json(
      {
        id,
        desktop: await loadDesktop(
          db,
          viewer,
          request.headers.get("x-hutian-scope") === "desktop" ? "desktop" : undefined,
        ),
      },
      { status: 201 },
    );
  });
}
