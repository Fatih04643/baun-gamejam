import { z } from "zod";
import { route } from "@/server/http";
import { db } from "@/server/db";
import { errors } from "@/server/errors";
import { getObject } from "@/server/storage";
import { getActor, requireSession } from "@/server/auth/guards";
import { getCurrentSession } from "@/server/auth/session";
import { getTranscriptForDownload } from "@/server/modules/applications/evaluation.service";
import { getMaterialFileForDownload } from "@/server/modules/training/materials.service";
import { getJamFileForDownload, JAM_FILE_PURPOSES } from "@/server/modules/jam/media.service";
import { canAccessMediaFile, canAccessSponsorLogo } from "@/server/modules/media/media.service";

/**
 * Korumalı dosya indirme. Dosyalar public klasörde değil, uygulama dışındaki depoda durur;
 * her istekte dosyanın amacına göre kaynak yetkisi kontrol edilir. Yetkisiz istek 404 alır (IDOR koruması).
 *  - Belgeler (transkript, eğitim materyali) her zaman oturum ister ve "attachment" olarak verilir.
 *  - Oyun görselleri (logo, kapak, ekran görüntüsü) içerik imzasıyla doğrulanmış PNG/JPEG/WEBP'dir; satır içi gösterilir.
 *    Yayınlanmış oyunun görselleri oturumsuz da görüntülenebilir.
 *  - Paylaşım fotoğrafları (sunucuda WebP'ye yeniden kodlanmış) ve sponsor logoları görünürlük kuralına göre verilir:
 *    herkese açık içerik oturumsuz, etkinliğe özel içerik yalnızca üyelere.
 *  - Her yanıt sandbox CSP + nosniff ile verilir: dosya tarayıcıda betik olarak çalışamaz.
 */
const IMAGE_PURPOSES = new Set(["TEAM_LOGO", "GAME_COVER", "GAME_SCREENSHOT"]);
const IMAGE_MIME = new Set(["image/png", "image/jpeg", "image/webp"]);

export const GET = route<{ params: Promise<{ id: string }> }>(async (_request, { params }) => {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw errors.notFound("Dosya bulunamadı.");

  const meta = await db.storedFile.findUnique({
    where: { id: id.data },
    select: { purpose: true, storageKey: true, mimeType: true, originalName: true, deletedAt: true, visibility: true },
  });
  let file: { buffer: Buffer; mimeType: string; originalName: string };
  let inline = false;

  let cacheControl = "private, no-store";

  if (meta && (meta.purpose === "MEDIA_PHOTO" || meta.purpose === "SPONSOR_LOGO")) {
    const session = await getCurrentSession();
    const actor = session && !session.user.mustChangePassword ? await getActor(session.user) : null;
    const allowed = meta.purpose === "MEDIA_PHOTO" ? await canAccessMediaFile(actor, id.data) : await canAccessSponsorLogo(actor, id.data);
    if (!allowed || meta.deletedAt || !IMAGE_MIME.has(meta.mimeType)) throw errors.notFound("Dosya bulunamadı.");
    file = { buffer: await getObject(meta.storageKey), mimeType: meta.mimeType, originalName: meta.originalName };
    inline = true;
    // Herkese açık görseller kısa süre önbelleğe alınabilir (canlı duvar ve galeri performansı).
    if (meta.visibility === "PUBLIC") cacheControl = "public, max-age=300";
  } else if (meta && (JAM_FILE_PURPOSES as readonly string[]).includes(meta.purpose)) {
    const session = await getCurrentSession();
    const actor = session && !session.user.mustChangePassword ? await getActor(session.user) : null;
    const record = await getJamFileForDownload(actor, id.data, meta.purpose);
    file = { buffer: await getObject(record.storageKey), mimeType: record.mimeType, originalName: record.originalName };
    inline = IMAGE_PURPOSES.has(meta.purpose) && IMAGE_MIME.has(record.mimeType);
  } else {
    const session = await requireSession();
    const actor = await getActor(session.user);
    switch (meta?.purpose) {
      case "TRANSCRIPT":
        file = await getTranscriptForDownload(actor, id.data);
        break;
      case "TRAINING_MATERIAL": {
        const record = await getMaterialFileForDownload(actor, id.data);
        file = { buffer: await getObject(record.storageKey), mimeType: record.mimeType, originalName: record.originalName };
        break;
      }
      default:
        throw errors.notFound("Dosya bulunamadı.");
    }
  }

  const asciiName = file.originalName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(new Uint8Array(file.buffer), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": cacheControl,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
});
