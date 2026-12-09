import { route } from "@/server/http";
import { getActor, requireSession } from "@/server/auth/guards";
import { getTranscriptForDownload } from "@/server/modules/applications/evaluation.service";

/**
 * Korumalı dosya indirme. Dosyalar public klasörde değil, uygulama dışındaki depoda durur;
 * her istekte oturum + etkinlik yetkisi kontrol edilir. Yetkisiz istek 404 alır (IDOR koruması).
 */
export const GET = route<{ params: Promise<{ id: string }> }>(async (_request, { params }) => {
  const session = await requireSession();
  const actor = await getActor(session.user);
  const { id } = await params;
  const file = await getTranscriptForDownload(actor, id);

  return new Response(new Uint8Array(file.buffer), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `attachment; filename="transkript.pdf"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});
