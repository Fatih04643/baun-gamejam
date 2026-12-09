import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { AppError } from "@/server/errors";
import { getEnv } from "@/server/env";
import { getApplicationPageData } from "@/server/modules/applications/applicant.service";
import { readApplicantToken } from "@/server/modules/applications/applicant-cookie";
import { formatDate, formatGpa } from "@/lib/format";
import { ApplicationForm, type ApplicationDefaults } from "./application-form";
import { EmailRequestForm } from "./email-request-form";
import { applicantLogoutAction, withdrawApplicationAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Başvuru", robots: { index: false } };

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ durum?: string }> };

const STATUS_VIEW = {
  IN_REVIEW: { label: "Değerlendiriliyor", tone: "border-border", text: "Başvurunuz alındı. Sonuçlar açıklandığında e-posta ile bilgilendirileceksiniz." },
  SUBMITTED: { label: "Gönderildi", tone: "border-border", text: "Başvurunuz alındı." },
  UNDER_REVIEW: { label: "Değerlendiriliyor", tone: "border-border", text: "Başvurunuz değerlendiriliyor." },
  ACCEPTED: { label: "Kabul edildiniz", tone: "border-brand bg-brand/10", text: "Tebrikler! Kabul e-postanızdaki bağlantıyla hesabınızı etkinleştirip katılımınızı onaylayın." },
  WAITLISTED: { label: "Yedek liste", tone: "border-amber-500 bg-amber-500/10", text: "Yedek listedesiniz. Kontenjan boşalırsa e-posta ile davet edileceksiniz." },
  REJECTED: { label: "Kabul edilmedi", tone: "border-border", text: "Bu dönem başvurunuz kabul edilemedi. Gelecek etkinliklerde öncelikli değerlendirileceksiniz." },
  WITHDRAWN: { label: "Geri çekildi", tone: "border-border", text: "Başvurunuzu geri çektiniz." },
} as const;

export default async function ApplyPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { durum } = await searchParams;

  let data: Awaited<ReturnType<typeof getApplicationPageData>>;
  try {
    data = await getApplicationPageData(slug, await readApplicantToken());
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const { event, isOpen, context, application } = data;
  const domain = getEnv().ALLOWED_EMAIL_DOMAINS[0] ?? "ogr.balikesir.edu.tr";

  // İstemci bileşenine yalnızca formun ihtiyaç duyduğu alanlar gönderilir.
  const fieldConfigs = data.fieldConfigs.map((f) => ({
    key: f.key,
    label: f.label,
    type: f.type,
    isRequired: f.isRequired,
    options: (f.options ?? null) as { choices?: string[] } | null,
  }));
  const defaults: ApplicationDefaults | null = application
    ? {
        fullName: application.fullName,
        studentNumber: application.studentNumber,
        phone: application.phone.replace(/^\+90/, "0"),
        facultyId: application.facultyId,
        departmentId: application.departmentId,
        classYear: application.classYear,
        gpa: formatGpa(application.gpa),
        category: application.category,
        githubUrl: application.githubUrl,
        portfolioUrl: application.portfolioUrl,
        experience: application.experience,
        technologies: application.technologies,
        motivation: application.motivation,
        extraAnswers: (application.extraAnswers ?? {}) as Record<string, unknown>,
      }
    : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href={`/etkinlik/${event.slug}`} className="text-sm text-muted hover:text-brand">← {event.name}</Link>
        <h1 className="mt-1 text-2xl font-semibold">Başvuru</h1>
      </div>

      {durum === "kaydedildi" && (
        <p role="status" className="rounded-lg border border-brand/40 bg-brand/10 p-3 text-sm">
          Başvurunuz kaydedildi. Onay e-postası gönderildi.
        </p>
      )}

      {!context ? (
        <section className="space-y-4 rounded-xl border border-border bg-surface p-6">
          {isOpen ? (
            <p className="text-sm text-muted">
              Başvurular yalnızca Balıkesir Üniversitesi öğrencilerine açıktır. Önce üniversite e-postanızı doğrulayın;
              doğrulamadan sonra formu doldurabilir, başvuru süresi boyunca güncelleyebilir ve sonucu takip edebilirsiniz.
            </p>
          ) : (
            <p className="text-sm text-muted">
              Başvuru dönemi kapalı. Daha önce başvurduysanız durumunu görmek için e-postanızı doğrulayın.
            </p>
          )}
          <EmailRequestForm slug={event.slug} domain={domain} />
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
            <span>Doğrulanmış e-posta: <strong>{context.email}</strong></span>
            <form action={applicantLogoutAction}>
              <input type="hidden" name="slug" value={event.slug} />
              <button type="submit" className="text-muted underline hover:text-brand">Oturumu kapat</button>
            </form>
          </div>

          {application ? (
            <section className="space-y-4">
              <div className={`rounded-xl border p-6 ${STATUS_VIEW[application.visibleStatus].tone}`}>
                <p className="text-sm text-muted">Başvuru durumu</p>
                <p className="text-xl font-semibold">{STATUS_VIEW[application.visibleStatus].label}</p>
                <p className="mt-2 text-sm">{STATUS_VIEW[application.visibleStatus].text}</p>
                {application.invitation?.status === "PENDING" && (
                  <p className="mt-2 text-sm">
                    Katılım onayı son tarihi: <strong>{formatDate(application.invitation.expiresAt)}</strong>
                  </p>
                )}
              </div>

              <dl className="grid gap-x-6 gap-y-2 rounded-xl border border-border bg-surface p-6 text-sm sm:grid-cols-2">
                <div><dt className="text-muted">Ad soyad</dt><dd>{application.fullName}</dd></div>
                <div><dt className="text-muted">Öğrenci no</dt><dd>{application.studentNumber}</dd></div>
                <div><dt className="text-muted">Fakülte / bölüm</dt><dd>{application.faculty.name} — {application.department.name}</dd></div>
                <div><dt className="text-muted">Sınıf · GNO</dt><dd>{application.classYear}. sınıf · {formatGpa(application.gpa)}</dd></div>
                <div><dt className="text-muted">Kategori</dt><dd>{application.category === "PROGRAMMER" ? "Programcı" : "Tasarımcı"}</dd></div>
                <div><dt className="text-muted">Transkript</dt><dd>{application.transcript.originalName}</dd></div>
                <div><dt className="text-muted">Başvuru tarihi</dt><dd>{formatDate(application.submittedAt)}</dd></div>
              </dl>

              {application.canEdit && (
                <>
                  <details className="rounded-xl border border-border bg-surface p-6">
                    <summary className="cursor-pointer font-medium">Başvurumu güncelle</summary>
                    <div className="mt-6">
                      <ApplicationForm
                        slug={event.slug}
                        faculties={data.faculties}
                        fieldConfigs={fieldConfigs}
                        transcriptMaxMb={data.transcriptMaxMb}
                        defaults={defaults}
                      />
                    </div>
                  </details>
                  <ActionForm
                    action={withdrawApplicationAction}
                    hidden={{ slug: event.slug }}
                    submitLabel="Başvurumu geri çek"
                    variant="danger"
                    confirmText="Başvurunuz geri çekilecek ve bu etkinliğe tekrar başvuramayacaksınız. Emin misiniz?"
                  />
                </>
              )}
            </section>
          ) : isOpen ? (
            <section className="rounded-xl border border-border bg-surface p-6">
              <ApplicationForm
                slug={event.slug}
                faculties={data.faculties}
                fieldConfigs={fieldConfigs}
                transcriptMaxMb={data.transcriptMaxMb}
                defaults={null}
              />
            </section>
          ) : (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-muted">Başvuru dönemi kapalı.</p>
          )}
        </>
      )}
    </div>
  );
}
