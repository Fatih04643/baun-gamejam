import { route } from "@/server/http";
import { getActor, requireSession } from "@/server/auth/guards";
import { exportApplicationsCsv } from "@/server/modules/applications/evaluation.service";

/** Başvuruların CSV dışa aktarımı (formül enjeksiyonuna karşı hücreler etkisizleştirilir). */
export const GET = route<{ params: Promise<{ id: string }> }>(async (_request, { params }) => {
  const session = await requireSession();
  const actor = await getActor(session.user);
  const { id } = await params;
  const csv = await exportApplicationsCsv(actor, id);

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="basvurular.csv"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});
