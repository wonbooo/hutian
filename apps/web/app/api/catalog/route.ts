import { z } from "zod";
import { categories } from "@/lib/market";
import { getDb } from "@/server/db";
import { readInput, withUser } from "@/server/http";
import { loadDesktop } from "@/server/market/desktop";

const filter = z.object({
  query: z.string().max(120),
  offset: z.number().int().min(0).max(1000000),
  kind: z.enum(["service", "html", "node"]).optional(),
  category: z.enum(categories).optional(),
});
export function POST(request: Request) {
  return withUser(request, async (viewer) => {
    const values = await readInput(request, filter);
    const { apps } = await loadDesktop(await getDb(), viewer, values);
    return Response.json({ items: apps.slice(0, 30), more: apps.length > 30 });
  });
}
