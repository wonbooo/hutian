import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { version } from "../../../package.json";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await (await getDb()).execute(sql`select 1`);
    return Response.json({ name: "hutian", version }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "数据库未就绪" }, { status: 503 });
  }
}
