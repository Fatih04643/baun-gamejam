import { z } from "zod";
import { route } from "@/server/http";
import { db } from "@/server/db";
import { errors } from "@/server/errors";
import { getObject } from "@/server/storage";
import { getActor, requireSession } from "@/server/auth/guards";
import { getTranscriptForDownload } from "@/server/modules/applications/evaluation.service";
import { getMaterialFileForDownload } from "@/server/modules/training/materials.service";

/**
 * Korumalı dosya indirme. Dosyalar public klasörde değil, uygulama dışındaki depoda durur;
 * her istekte oturum + dosyanın amacına göre kaynak yetkisi kontrol edilir. Yetkisiz istek 404 alır (IDOR koruması).
 * Dosyalar her zaman "attachment" olarak ve sandbox CSP ile verilir: tarayıcıda çalıştırılmaz.
 */
export const GET = route<{ params: Promise<{ id: string }> }>(async (_request, { params }) => {
  const session = await requireSession();
  const actor = await getActor(session.user);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw errors.notFound("Dosya bulunamadı.");

  const meta = await db.storedFile.findUnique({ where: { id: id.data }, select: { purpose: true } });
  let file: { buffer: Buffer; mimeType: string; originalName: string };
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

  const asciiName = file.originalName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(new Uint8Array(file.buffer), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});
