import { route } from "@/server/http";
import { getActor, requireSession } from "@/server/auth/guards";
import { exportPayoutsCsv } from "@/server/modules/training/fees.service";

/** Eğitmen ödeme ve maliyet raporu (yalnızca organizatör). */
export const GET = route<{ params: Promise<{ id: string }> }>(async (_request, { params }) => {
  const session = await requireSession();
  const actor = await getActor(session.user);
  const csv = await exportPayoutsCsv(actor, (await params).id);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="egitmen-hakedisleri.csv"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});
