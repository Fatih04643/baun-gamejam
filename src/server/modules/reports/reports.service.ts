import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { errors } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import { hasEventPermission, hasGlobalPermission, type Actor } from "@/server/auth/permissions";
import { tablePdf } from "@/server/pdf";
import { formatDate } from "@/lib/format";
import { getJuryProgress } from "../jam/jury.service";
import { getAttendanceReport } from "../training/attendance.service";
import { getBudgetReport } from "../organization/organization.service";
import type { Sheet } from "./export";

/**
 * Yönetim paneli istatistikleri (madde 19). Tüm toplamlar veritabanında (groupBy/aggregate) hesaplanır;
 * kişisel veriler (öğrenci no, e-posta, telefon, not ortalaması) rapor çıktılarına KONMAZ — yalnızca sayılar
 * ve ad-soyad (hakediş ve jüri takibinde gerekli olduğu kadar).
 */

const CATEGORY_LABELS = { PROGRAMMER: "Programcı", DESIGNER: "Tasarımcı" } as const;
const STATUS_LABELS = {
  SUBMITTED: "Gönderildi", UNDER_REVIEW: "Değerlendirmede", ACCEPTED: "Kabul", WAITLISTED: "Yedek", REJECTED: "Ret", WITHDRAWN: "Geri çekildi",
} as const;
const PAYOUT_LABELS = { PENDING: "Onay bekliyor", APPROVED: "Onaylandı", PAID: "Ödendi" } as const;

export const reportFilterSchema = z.object({
  category: z.enum(["PROGRAMMER", "DESIGNER"]).optional().catch(undefined),
});
export type ReportFilter = z.infer<typeof reportFilterSchema>;

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);

export async function getEventReport(actor: Actor, eventId: string, rawFilter: unknown = {}) {
  const id = z.uuid().safeParse(eventId);
  if (!id.success) throw errors.notFound("Etkinlik bulunamadı.");
  assertEventPermission(actor, id.data, "report.view");
  const event = await db.event.findUnique({ where: { id: id.data }, select: { id: true, name: true, year: true } });
  if (!event) throw errors.notFound("Etkinlik bulunamadı.");
  const filter = reportFilterSchema.parse(rawFilter);
  const appWhere = { eventId: event.id, ...(filter.category ? { category: filter.category } : {}) };

  // ── Başvurular
  const [byStatus, byFaculty, byDepartment, byClass, byCategory, repeat, total] = await Promise.all([
    db.application.groupBy({ by: ["status"], where: appWhere, _count: { _all: true } }),
    db.application.groupBy({ by: ["facultyId"], where: appWhere, _count: { _all: true } }),
    db.application.groupBy({ by: ["departmentId"], where: appWhere, _count: { _all: true } }),
    db.application.groupBy({ by: ["classYear"], where: appWhere, _count: { _all: true }, orderBy: { classYear: "asc" } }),
    db.application.groupBy({ by: ["category", "status"], where: appWhere, _count: { _all: true } }),
    db.application.count({ where: { ...appWhere, previouslyRejectedCount: { gt: 0 } } }),
    db.application.count({ where: appWhere }),
  ]);
  const [faculties, departments] = await Promise.all([
    db.faculty.findMany({ where: { id: { in: byFaculty.map((f) => f.facultyId) } }, select: { id: true, name: true } }),
    db.department.findMany({ where: { id: { in: byDepartment.map((d) => d.departmentId) } }, select: { id: true, name: true, faculty: { select: { name: true } } } }),
  ]);
  const accepted = byStatus.find((s) => s.status === "ACCEPTED")?._count._all ?? 0;
  const rejected = byStatus.find((s) => s.status === "REJECTED")?._count._all ?? 0;
  const applications = {
    total,
    accepted,
    rejected,
    acceptanceRate: pct(accepted, total),
    repeatApplicants: repeat,
    byStatus: byStatus.map((s) => ({ label: STATUS_LABELS[s.status], count: s._count._all })).sort((a, b) => b.count - a.count),
    byFaculty: byFaculty.map((f) => ({ label: faculties.find((x) => x.id === f.facultyId)?.name ?? "—", count: f._count._all })).sort((a, b) => b.count - a.count),
    byDepartment: byDepartment
      .map((d) => {
        const dep = departments.find((x) => x.id === d.departmentId);
        return { label: dep ? `${dep.name} (${dep.faculty.name})` : "—", count: d._count._all };
      })
      .sort((a, b) => b.count - a.count),
    byClass: byClass.map((c) => ({ label: `${c.classYear}. sınıf`, count: c._count._all })),
    byCategory: (["PROGRAMMER", "DESIGNER"] as const).map((cat) => {
      const rows = byCategory.filter((r) => r.category === cat);
      const all = rows.reduce((s, r) => s + r._count._all, 0);
      const acc = rows.find((r) => r.status === "ACCEPTED")?._count._all ?? 0;
      return { label: CATEGORY_LABELS[cat], count: all, accepted: acc };
    }),
  };

  // ── Eğitim ve devam
  const now = new Date();
  const [sessions, attendanceReport] = await Promise.all([
    db.trainingSession.findMany({
      where: { eventId: event.id },
      orderBy: { startsAt: "asc" },
      select: {
        id: true, title: true, startsAt: true, plannedMinutes: true, status: true,
        _count: { select: { attendance: { where: { status: { in: ["PRESENT", "LATE"] } } } } },
      },
    }),
    hasEventPermission(actor, event.id, "attendance.manage") ? getAttendanceReport(actor, event.id) : null,
  ]);
  const held = sessions.filter((s) => s.status === "SCHEDULED" && s.startsAt <= now);
  const attendanceRows = (attendanceReport?.rows ?? []).filter((r) => !filter.category || r.category === filter.category);
  const rates = attendanceRows.map((r) => r.ratePercent).filter((r): r is number => r !== null);
  const training = {
    sessionCount: sessions.filter((s) => s.status === "SCHEDULED").length,
    heldCount: held.length,
    cancelledCount: sessions.filter((s) => s.status === "CANCELLED").length,
    plannedHours: Math.round(held.reduce((s, x) => s + x.plannedMinutes, 0) / 6) / 10,
    averageRate: rates.length ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 10) / 10 : null,
    meetsRequirement: attendanceRows.filter((r) => r.meetsRequirement).length,
    participantCount: attendanceRows.length,
    minRatePercent: attendanceReport?.minRatePercent ?? null,
    sessions: held.map((s) => ({ title: s.title, date: s.startsAt, hours: Math.round(s.plannedMinutes / 6) / 10, attended: s._count.attendance })),
    rateBuckets: [
      { label: "%0–49", count: rates.filter((r) => r < 50).length },
      { label: "%50–69", count: rates.filter((r) => r >= 50 && r < 70).length },
      { label: "%70–89", count: rates.filter((r) => r >= 70 && r < 90).length },
      { label: "%90–100", count: rates.filter((r) => r >= 90).length },
    ],
  };

  // ── Eğitmen hakedişleri
  const payouts = await db.payout.findMany({
    where: { eventId: event.id },
    select: { minutes: true, amount: true, status: true, user: { select: { id: true, fullName: true } } },
  });
  const payoutByPerson = new Map<string, { name: string; minutes: number; pending: number; approved: number; paid: number }>();
  for (const p of payouts) {
    const row = payoutByPerson.get(p.user.id) ?? { name: p.user.fullName, minutes: 0, pending: 0, approved: 0, paid: 0 };
    row.minutes += p.minutes;
    const amount = Number(p.amount);
    if (p.status === "PENDING") row.pending += amount;
    else if (p.status === "APPROVED") row.approved += amount;
    else row.paid += amount;
    payoutByPerson.set(p.user.id, row);
  }
  const fees = {
    people: [...payoutByPerson.values()].sort((a, b) => a.name.localeCompare(b.name, "tr")),
    byStatus: (["PENDING", "APPROVED", "PAID"] as const).map((s) => ({
      label: PAYOUT_LABELS[s],
      count: payouts.filter((p) => p.status === s).length,
      amount: Math.round(payouts.filter((p) => p.status === s).reduce((sum, p) => sum + Number(p.amount), 0) * 100) / 100,
    })),
  };

  // ── Takım teslimleri, jüri, sonuçlar
  const teams = await db.team.findMany({
    where: { eventId: event.id, isActive: true },
    orderBy: { number: "asc" },
    select: {
      name: true, number: true,
      _count: { select: { members: { where: { isActive: true } } } },
      game: { select: { title: true, finalVersionId: true, publishedAt: true, _count: { select: { versions: true } } } },
    },
  });
  const submissions = {
    teamCount: teams.length,
    withGame: teams.filter((t) => (t.game?._count.versions ?? 0) > 0).length,
    finalized: teams.filter((t) => t.game?.finalVersionId).length,
    published: teams.filter((t) => t.game?.publishedAt).length,
    teams: teams.map((t) => ({
      name: `${t.number}. ${t.name}`, members: t._count.members, game: t.game?.title ?? "—", versions: t.game?._count.versions ?? 0,
      finalized: !!t.game?.finalVersionId, published: !!t.game?.publishedAt,
    })),
  };
  const progress = hasEventPermission(actor, event.id, "jury.manage") ? await getJuryProgress(actor, event.id).catch(() => null) : null;
  const jury = progress
    ? {
        gameCount: progress.rows.length,
        missing: progress.missing,
        jurors: progress.jury.map((j) => {
          const cells = progress.rows.map((r) => r.cells.find((c) => c.juryId === j.id));
          const submitted = cells.filter((c) => c?.status === "SUBMITTED").length;
          const drafts = cells.filter((c) => c?.status === "DRAFT").length;
          return { fullName: j.fullName, submitted, drafts, missing: progress.rows.length - submitted };
        }),
      }
    : null;
  const results = await db.awardCategory.findMany({
    where: { eventId: event.id, results: { some: {} } },
    orderBy: { order: "asc" },
    select: { name: true, winners: true, results: { orderBy: { rank: "asc" }, take: 5, select: { rank: true, score: true, game: { select: { title: true } } } } },
  });

  // ── Bütçe
  const budget = hasEventPermission(actor, event.id, "organization.manage") ? await getBudgetReport(actor, event.id) : null;

  return {
    event,
    filter,
    applications,
    training,
    fees,
    submissions,
    jury,
    results: results.map((c) => ({ name: c.name, winners: c.winners, ranking: c.results.map((r) => ({ rank: r.rank, title: r.game.title, score: Number(r.score) })) })),
    budget,
  };
}

export type EventReport = Awaited<ReturnType<typeof getEventReport>>;

/** Rapor bölümlerini tablo sayfalarına çevirir (CSV/XLSX/PDF ortak). */
export function reportSheets(report: EventReport, section: string): Sheet[] {
  const a = report.applications;
  const sheets: Record<string, () => Sheet[]> = {
    basvuru: () => [
      { name: "Başvuru özeti", columns: ["Gösterge", "Değer"], rows: [["Toplam başvuru", a.total], ["Kabul", a.accepted], ["Ret", a.rejected], ["Kabul oranı (%)", a.acceptanceRate], ["Tekrar başvuran", a.repeatApplicants]] },
      { name: "Durum", columns: ["Durum", "Başvuru"], rows: a.byStatus.map((r) => [r.label, r.count]) },
      { name: "Kategori", columns: ["Kategori", "Başvuru", "Kabul"], rows: a.byCategory.map((r) => [r.label, r.count, r.accepted]) },
      { name: "Fakülte", columns: ["Fakülte", "Başvuru"], rows: a.byFaculty.map((r) => [r.label, r.count]) },
      { name: "Bölüm", columns: ["Bölüm", "Başvuru"], rows: a.byDepartment.map((r) => [r.label, r.count]) },
      { name: "Sınıf", columns: ["Sınıf", "Başvuru"], rows: a.byClass.map((r) => [r.label, r.count]) },
    ],
    egitim: () => [
      {
        name: "Eğitim özeti",
        columns: ["Gösterge", "Değer"],
        rows: [
          ["Planlanan eğitim", report.training.sessionCount], ["Gerçekleşen", report.training.heldCount], ["İptal", report.training.cancelledCount],
          ["Eğitim saati", report.training.plannedHours], ["Ortalama devam (%)", report.training.averageRate ?? "—"],
          ["Devam koşulunu karşılayan", `${report.training.meetsRequirement} / ${report.training.participantCount}`],
        ],
      },
      { name: "Oturumlar", columns: ["Eğitim", "Tarih", "Saat", "Katılan"], rows: report.training.sessions.map((s) => [s.title, formatDate(s.date), s.hours, s.attended]) },
      { name: "Devam dağılımı", columns: ["Devam oranı", "Katılımcı"], rows: report.training.rateBuckets.map((b) => [b.label, b.count]) },
    ],
    hakedis: () => [
      { name: "Hakediş durumu", columns: ["Durum", "Kayıt", "Tutar (TL)"], rows: report.fees.byStatus.map((s) => [s.label, s.count, s.amount]) },
      { name: "Eğitmenler", columns: ["Eğitmen", "Saat", "Bekleyen (TL)", "Onaylı (TL)", "Ödenen (TL)"], rows: report.fees.people.map((p) => [p.name, Math.round(p.minutes / 6) / 10, p.pending, p.approved, p.paid]) },
    ],
    teslim: () => [
      {
        name: "Teslim özeti",
        columns: ["Gösterge", "Değer"],
        rows: [["Takım", report.submissions.teamCount], ["Teslim eden", report.submissions.withGame], ["Kesinleştiren", report.submissions.finalized], ["Yayınlanan", report.submissions.published]],
      },
      { name: "Takımlar", columns: ["Takım", "Üye", "Oyun", "Sürüm", "Kesin", "Yayında"], rows: report.submissions.teams.map((t) => [t.name, t.members, t.game, t.versions, t.finalized ? "Evet" : "Hayır", t.published ? "Evet" : "Hayır"]) },
    ],
    juri: () => [
      {
        name: "Jüri ilerlemesi",
        columns: ["Jüri", "Gönderilen", "Taslak", "Eksik"],
        rows: (report.jury?.jurors ?? []).map((j) => [j.fullName, j.submitted, j.drafts, j.missing]),
      },
      ...report.results.map((c) => ({ name: c.name, columns: ["Sıra", "Oyun", "Puan"], rows: c.ranking.map((r) => [r.rank, r.title, r.score] as (string | number)[]) })),
    ],
    butce: () =>
      report.budget
        ? [
            {
              name: "Bütçe özeti",
              columns: ["Tür", "Kalem", "Tutar (TL)", "Kaynak", "Not"],
              rows: [
                ...report.budget.lines.map((l) => [l.kind === "INCOME" ? "Gelir" : "Gider", l.category, l.amount, l.source === "auto" ? "otomatik" : "elle", l.note ?? ""]),
                ["", "Toplam gelir", report.budget.totals.income, "", ""],
                ["", "Toplam gider", report.budget.totals.expense, "", ""],
                ["", "Bakiye", report.budget.totals.balance, "", ""],
                ["", "Ayni katkı değeri (bütçe dışı)", report.budget.totals.inKindValue, "", ""],
              ],
            },
            {
              name: "Kayıtlar",
              columns: ["Tarih", "Tür", "Kategori", "Açıklama", "Tutar (TL)", "Sponsor"],
              rows: report.budget.entries.map((e) => [formatDate(e.occurredOn), e.kind === "INCOME" ? "Gelir" : "Gider", e.category, e.description, e.amount, e.sponsor?.name ?? ""]),
            },
          ]
        : [],
  };
  if (section === "tumu") return Object.values(sheets).flatMap((f) => f());
  const fn = sheets[section];
  if (!fn) throw errors.notFound("Rapor bulunamadı.");
  return fn();
}

export const REPORT_SECTIONS = {
  basvuru: "Başvuru ve seçim",
  egitim: "Eğitim ve devam",
  hakedis: "Eğitmen hakedişleri",
  teslim: "Takım teslimleri",
  juri: "Jüri ve sonuçlar",
  butce: "Bütçe ve maliyet",
  tumu: "Tüm raporlar",
} as const;

/** Dışa aktarım denetim kaydına yazılır (kim, hangi raporu, hangi biçimde). */
export async function exportEventReport(actor: Actor, eventId: string, section: string, format: "csv" | "xlsx" | "pdf", filter: unknown) {
  const report = await getEventReport(actor, eventId, filter);
  const sheets = reportSheets(report, section);
  await writeAudit(db, { actorId: actor.userId, eventId: report.event.id, action: "report.export", entityType: "Event", entityId: report.event.id, metadata: { section, format, filter: report.filter } });
  const title = `${report.event.name} — ${REPORT_SECTIONS[section as keyof typeof REPORT_SECTIONS] ?? "Rapor"}`;
  if (format === "pdf") {
    const buffer = await tablePdf({
      title,
      subtitle: `Oluşturulma: ${formatDate(new Date())}${report.filter.category ? ` · Kategori: ${CATEGORY_LABELS[report.filter.category]}` : ""}`,
      sections: sheets.map((s) => ({ heading: s.name, columns: s.columns, rows: s.rows.map((r) => r.map((c) => c ?? "")) })),
    });
    return { sheets, title, pdf: buffer, slug: `${report.event.year}-${section}` };
  }
  return { sheets, title, pdf: null, slug: `${report.event.year}-${section}` };
}

/**
 * Yıllar arası karşılaştırma: sistem yöneticisi tüm etkinlikleri, organizatör yalnızca organizatörü olduğu
 * etkinlikleri görür (başka etkinliğin verisi sızmaz).
 */
export async function getYearComparison(actor: Actor) {
  const visibleIds = hasGlobalPermission(actor, "report.compare")
    ? undefined
    : actor.roles.filter((r) => r.isActive && r.role === "ORGANIZER").map((r) => r.eventId);
  const events = await db.event.findMany({
    where: { status: { not: "DRAFT" }, ...(visibleIds ? { id: { in: visibleIds } } : {}) },
    orderBy: [{ year: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, year: true },
  });
  const ids = events.map((e) => e.id);
  if (ids.length === 0) return [];
  const [apps, accepted, participants, teams, games, sessions, payouts, sponsors, expenses, incomes] = await Promise.all([
    db.application.groupBy({ by: ["eventId"], where: { eventId: { in: ids } }, _count: { _all: true } }),
    db.application.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, status: "ACCEPTED" }, _count: { _all: true } }),
    db.eventMember.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, role: "PARTICIPANT", isActive: true }, _count: { _all: true } }),
    db.team.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, isActive: true }, _count: { _all: true } }),
    db.game.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, versions: { some: {} } }, _count: { _all: true } }),
    db.trainingSession.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, status: "SCHEDULED" }, _sum: { plannedMinutes: true } }),
    db.payout.groupBy({ by: ["eventId"], where: { eventId: { in: ids } }, _sum: { amount: true } }),
    db.sponsor.groupBy({ by: ["eventId"], where: { eventId: { in: ids } }, _sum: { cashAmount: true } }),
    db.budgetEntry.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, kind: "EXPENSE" }, _sum: { amount: true } }),
    db.budgetEntry.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, kind: "INCOME" }, _sum: { amount: true } }),
  ]);
  const count = (rows: Array<{ eventId: string; _count: { _all: number } }>, id: string) => rows.find((r) => r.eventId === id)?._count._all ?? 0;
  const sum = <T extends { eventId: string }>(rows: T[], id: string, pick: (r: T) => unknown) => Number(pick(rows.find((r) => r.eventId === id) ?? ({} as T)) ?? 0);
  return events.map((e) => {
    const applications = count(apps, e.id);
    const acc = count(accepted, e.id);
    return {
      id: e.id,
      name: e.name,
      year: e.year,
      applications,
      accepted: acc,
      acceptanceRate: pct(acc, applications),
      participants: count(participants, e.id),
      teams: count(teams, e.id),
      games: count(games, e.id),
      trainingHours: Math.round(sum(sessions, e.id, (r) => r._sum?.plannedMinutes) / 6) / 10,
      instructorCost: sum(payouts, e.id, (r) => r._sum?.amount),
      income: sum(sponsors, e.id, (r) => r._sum?.cashAmount) + sum(incomes, e.id, (r) => r._sum?.amount),
      expense: sum(payouts, e.id, (r) => r._sum?.amount) + sum(expenses, e.id, (r) => r._sum?.amount),
    };
  });
}

export function comparisonSheet(rows: Awaited<ReturnType<typeof getYearComparison>>): Sheet {
  return {
    name: "Yıllar arası",
    columns: ["Etkinlik", "Yıl", "Başvuru", "Kabul", "Kabul %", "Katılımcı", "Takım", "Oyun", "Eğitim saati", "Eğitmen maliyeti", "Gelir", "Gider"],
    rows: rows.map((r) => [r.name, r.year, r.applications, r.accepted, r.acceptanceRate, r.participants, r.teams, r.games, r.trainingHours, r.instructorCost, r.income, r.expense]),
  };
}
