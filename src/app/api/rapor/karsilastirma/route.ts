import { z } from "zod";
import { route } from "@/server/http";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { errors } from "@/server/errors";
import { getActor, requireSession } from "@/server/auth/guards";
import { downloadResponse, MIME } from "@/server/download";
import { tablePdf } from "@/server/pdf";
import { toCsv, toXlsx } from "@/server/modules/reports/export";
import { comparisonSheet, getYearComparison } from "@/server/modules/reports/reports.service";
import { formatDate } from "@/lib/format";

/** Yıllar arası karşılaştırma dışa aktarımı: yalnızca organizatörü olunan etkinlikler (sistem yöneticisi tümü). */
export const GET = route(async (request) => {
  const actor = await getActor((await requireSession()).user);
  if (!actor.isSystemAdmin && !actor.roles.some((r) => r.isActive && r.role === "ORGANIZER")) throw errors.notFound();
  const bicim = z.enum(["csv", "xlsx", "pdf"]).catch("xlsx").parse(request.nextUrl.searchParams.get("bicim"));
  const sheet = comparisonSheet(await getYearComparison(actor));
  await writeAudit(db, { actorId: actor.userId, action: "report.export", entityType: "Comparison", metadata: { format: bicim } });
  if (bicim === "csv") return downloadResponse(toCsv(sheet), MIME.csv, "yillar-arasi.csv");
  if (bicim === "pdf") {
    const pdf = await tablePdf({ title: "Yıllar arası karşılaştırma", subtitle: `Oluşturulma: ${formatDate(new Date())}`, sections: [{ heading: sheet.name, columns: sheet.columns, rows: sheet.rows.map((r) => r.map((c) => c ?? "")) }] });
    return downloadResponse(pdf, MIME.pdf, "yillar-arasi.pdf");
  }
  return downloadResponse(toXlsx([sheet]), MIME.xlsx, "yillar-arasi.xlsx");
});
