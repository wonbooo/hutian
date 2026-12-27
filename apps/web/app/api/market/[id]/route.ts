import { appId, version } from "@/lib/validation/market";
import { getDb } from "@/server/db";
import { withUser } from "@/server/http";
import { readArtifact } from "@/server/market/desktop";

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withUser(request, async (viewer) => {
    const id = appId.parse((await params).id);
    const target = version.parse(new URL(request.url).searchParams.get("version"));
    const { release } = await readArtifact(await getDb(), viewer.id, id, target);
    return new Response(release.payload, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${id}-${target}.${release.format ?? "json"}"`,
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        "X-Content-SHA256": release.digest,
      },
    });
  });
}
