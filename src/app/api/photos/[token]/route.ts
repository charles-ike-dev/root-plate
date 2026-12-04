import { readLocal, verifyLocal } from "@/lib/photo-storage";

/**
 * A photo stored on this machine (development and tests; production links go to
 * Supabase Storage), through a link `photoUrl` signed and dated. A forged, changed or
 * expired link gets a 404, never a hint which it was.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/photos/[token]">) {
  const { token } = await ctx.params;
  const p = verifyLocal(token);
  const photo = p ? await readLocal(p) : null;
  if (!photo) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(photo.bytes), {
    headers: {
      "Content-Type": photo.type,
      // Private to this browser, and only for as long as a link might live.
      "Cache-Control": "private, max-age=3600",
    },
  });
}
