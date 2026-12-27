import { z } from "zod";
import type { Release } from "./market";
import { appId, version } from "./validation/market";

export const preferencesSchema = z.partialRecord(
  z.enum(["profile", "shortcuts", "workspace", "devtoys", "powertoys", "flows"]),
  z.string().max(100000),
);
export const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("runtime") }),
  z.object({ action: z.literal("account") }),
  z.object({ action: z.literal("revoke"), session: z.string().max(180) }),
  z.object({
    action: z.literal("sync"),
    preferences: preferencesSchema,
    previous: z.iso.datetime().nullable(),
  }),
  z.object({ action: z.literal("queue") }),
  z.object({ action: z.literal("source"), id: appId, version }),
  z.object({ action: z.literal("review"), id: appId, version, approve: z.boolean() }),
  z.object({ action: z.literal("detail"), id: appId }),
  z.object({
    action: z.literal("rate"),
    id: appId,
    comment: z.string().trim().max(500),
    rating: z.int().min(1).max(5),
  }),
]);
export type HubInput = z.infer<typeof command>;
export type AccountInfo = {
  devices: { id: string; agent: string | null; time: string; current: boolean }[];
  syncedAt: string | null;
  preferences: z.infer<typeof preferencesSchema> | null;
};
export type Moderation = {
  id: string;
  name: string;
  kind: string;
  author: string;
  review: string;
  version: string;
  description: string;
  digest: string;
  permissions: string[];
}[];
export type AppInfo = {
  versions: Release[];
  comments: { rating: number; comment: string; author: string; mine: boolean; key: string }[];
  total: number;
  average: number;
};
export type Diagnostic = { node: string; assistant: string };
