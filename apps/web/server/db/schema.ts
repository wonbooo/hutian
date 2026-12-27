import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { AppCategory, AppIcon, AppKind, Permission, Wallpaper } from "@/lib/market";

const id = () => text("id").primaryKey();

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** Better Auth 的用户表。字段名与 Better Auth 的 model 定义一致。 */
export const user = pgTable("user", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  isAnonymous: boolean("is_anonymous").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** 登录会话。token 是会话凭据，过期时间由 Better Auth 维护。 */
export const session = pgTable("session", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** 账号。邮箱密码登录时 password 有值，第三方登录时是 accessToken 等字段。 */
export const account = pgTable("account", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  providerId: text("provider_id").notNull(),
  accountId: text("account_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** 邮箱验证、密码重置等一次性凭据。 */
export const verification = pgTable("verification", {
  id: id(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;

/** 只有随系统交付的应用没有所有者。外部发布者无法指定 id 或内置类型。 */
export const apps = pgTable(
  "market_app",
  {
    id: id(),
    ownerId: text("owner_id").references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull(),
    kind: text("kind").$type<AppKind>().notNull(),
    category: text("category").$type<AppCategory>().notNull(),
    icon: text("icon").$type<AppIcon>().notNull(),
    version: text("version").notNull(),
    isPublic: boolean("is_public").notNull().default(false),
    review: text("review").notNull().default("approved"),
    listed: boolean("listed").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("market_owner_name").on(table.ownerId, table.name),
    index("market_public_listed").on(table.isPublic, table.listed),
  ],
);

/** 发布后内容不可变，桌面安装固定到一条版本记录。列表查询不读 payload。 */
export const releases = pgTable(
  "app_release",
  {
    appId: text("app_id")
      .notNull()
      .references(() => apps.id, { onDelete: "cascade" }),
    version: text("version").notNull(),
    url: text("url"),
    format: text("format").$type<"html" | "cjs" | "mjs">(),
    permissions: jsonb("permissions").$type<Permission[]>().notNull().default([]),
    published: boolean("published").notNull().default(false),
    payload: text("payload").notNull(),
    digest: text("digest").notNull(),
    bytes: integer("bytes").notNull(),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.appId, table.version] })],
);

export const desktops = pgTable("desktop", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  preferences: jsonb("preferences").$type<Record<string, string>>(),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
  wallpaper: text("wallpaper").$type<Wallpaper>().notNull().default("moon"),
  revision: integer("revision").notNull().default(0),
});

export const installations = pgTable(
  "installation",
  {
    userId: text("user_id")
      .notNull()
      .references(() => desktops.userId, { onDelete: "cascade", onUpdate: "cascade" }),
    appId: text("app_id").notNull(),
    version: text("version").notNull(),
    position: integer("position").notNull(),
    pinned: boolean("pinned").notNull().default(false),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    installedAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.appId] }),
    foreignKey({
      columns: [table.appId, table.version],
      foreignColumns: [releases.appId, releases.version],
    }).onDelete("cascade"),
    index("installation_release").on(table.appId, table.version),
  ],
);

export const documents = pgTable(
  "app_document",
  {
    userId: text("user_id").notNull(),
    appId: text("app_id").notNull(),
    data: jsonb("data").notNull(),
    revision: integer("revision").notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.appId] }),
    foreignKey({
      columns: [table.userId, table.appId],
      foreignColumns: [installations.userId, installations.appId],
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
  ],
);

export const reviews = pgTable(
  "market_review",
  {
    appId: text("app_id")
      .notNull()
      .references(() => apps.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    comment: text("comment").notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.appId] }),
    index("review_app").on(table.appId),
  ],
);
export const sharedFiles = pgTable(
  "workspace_file",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    fileId: text("file_id").notNull(),
    name: text("name").notNull(),
    folder: text("folder").notNull(),
    digest: text("digest").notNull(),
    size: integer("size").notNull(),
    content: text("content").notNull(),
    type: text("type").notNull(),
    revision: integer("revision").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.fileId] })],
);
export const developerKeys = pgTable("developer_key", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  publicKey: text("public_key").notNull(),
  verified: boolean("verified").notNull().default(false),
  updatedAt: updatedAt(),
});
export const appRecords = pgTable(
  "app_record",
  {
    userId: text("user_id").notNull(),
    appId: text("app_id").notNull(),
    data: text("data").notNull(),
    revision: integer("revision").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.appId] }),
    foreignKey({
      columns: [t.userId, t.appId],
      foreignColumns: [installations.userId, installations.appId],
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
  ],
);
