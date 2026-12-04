import { readLocal, verifyLocal } from "@/lib/photo-storage";

/**
 * A photo stored on this machine (development and tests; production links go straight
 * to Supabase Storage, so there this route finds nothing), through a link `photoUrl`
 * signed and dated. A forged, changed or expired link gets a 404, never a hint which it
 * was. No rate limit (unlike the other routes): it makes no AI call and writes nothing,
 * and counting every image shown would fill the limits' table.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/photos/[token]">) {
  const { token } = await ctx.params;
  const p = verifyLocal(token);
  const photo = p ? await readLocal(p) : null;
  if (!photo) return new Response("Not found", { status: 404 });
  // Cache-Control stays next.config's no-store for /api: a deleted photo or an expired
  // link must stop showing at once.
  return new Response(new Uint8Array(photo.bytes), { headers: { "Content-Type": photo.type } });
}
