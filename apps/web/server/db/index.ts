import "server-only";

import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "@/lib/env";
import * as schema from "./schema";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

async function connect(): Promise<Database> {
  if (!env.DATABASE_URL.startsWith("pglite://")) {
    return drizzle({ client: postgres(env.DATABASE_URL), schema });
  }

  const [{ PGlite }, embedded, { migrate }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  const directory =
    env.DATABASE_URL === "pglite://memory"
      ? undefined
      : (env.HUTIAN_DATA_DIR ??
        join(process.cwd(), ".hutian", env.DATABASE_URL.slice("pglite://".length)));
  if (directory) await mkdir(directory, { recursive: true });
  const client = await PGlite.create(directory);
  const db = embedded.drizzle({ client, schema });
  try {
    await migrate(db, { migrationsFolder: join(process.cwd(), "server/db/migrations") });
    return db;
  } catch (error) {
    await client.close();
    throw error;
  }
}

// 热更新和不同路由必须共用同一份连接，尤其不能同时打开同一个 PGlite 目录。
const shared: typeof globalThis & { hutianDb?: Promise<Database> } = globalThis;
export function getDb() {
  shared.hutianDb ??= connect().catch((error: unknown) => {
    delete shared.hutianDb;
    throw error;
  });
  return shared.hutianDb;
}
