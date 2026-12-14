import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { getWall } from "@/server/modules/media/media.service";

/** Canlı paylaşım duvarı verisi: yalnızca herkese açık ve görünür fotoğraflar (oturum gerekmez). */
export const GET = route<{ params: Promise<{ slug: string }> }>(async (request, { params }) => {
  const data = await getWall((await params).slug, request.nextUrl.searchParams.get("since"));
  return NextResponse.json(data, { headers: { "Cache-Control": "public, max-age=10" } });
});
