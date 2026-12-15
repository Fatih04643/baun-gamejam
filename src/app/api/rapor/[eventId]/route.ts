import { z } from "zod";
import { route } from "@/server/http";
import { AppError, errors } from "@/server/errors";
import { getActor, requireSession } from "@/server/auth/guards";
import { downloadResponse, MIME } from "@/server/download";
import { toCsv, toXlsx } from "@/server/modules/reports/export";
import { exportEventReport, REPORT_SECTIONS } from "@/server/modules/reports/reports.service";

/** Rapor dışa aktarımı (Excel/CSV/PDF). Yetki servis katmanında (report.view) denetlenir; yetkisiz istek 404. */
const query = z.object({
  tur: z.enum(Object.keys(REPORT_SECTIONS) as [keyof typeof REPORT_SECTIONS]).catch("tumu"),
  bicim: z.enum(["csv", "xlsx", "pdf"]).catch("xlsx"),
  kategori: z.string().optional(),
});

export const GET = route<{ params: Promise<{ eventId: string }> }>(async (request, { params }) => {
  const actor = await getActor((await requireSession()).user);
  const q = query.parse(Object.fromEntries(request.nextUrl.searchParams));
  const result = await exportEventReport(actor, (await params).eventId, q.tur, q.bicim, { category: q.kategori }).catch((e) => {
    // Panel sayfalarıyla tutarlı: yetkisiz kullanıcı rapor uç noktasının varlığını öğrenmez.
    throw e instanceof AppError && e.code === "FORBIDDEN" ? errors.notFound() : e;
  });
  const name = `rapor-${result.slug}`;
  if (q.bicim === "pdf") return downloadResponse(result.pdf!, MIME.pdf, `${name}.pdf`);
  if (q.bicim === "csv") {
    // CSV tek tablodur: birden fazla bölüm alt alta, aralarında boş satırla yazılır.
    const csv = `\uFEFF${result.sheets.map((s) => `"${s.name}"\r\n${toCsv(s).replace(/^\uFEFF/, "")}`).join("\r\n")}`;
    return downloadResponse(csv, MIME.csv, `${name}.csv`);
  }
  return downloadResponse(toXlsx(result.sheets), MIME.xlsx, `${name}.xlsx`);
});
