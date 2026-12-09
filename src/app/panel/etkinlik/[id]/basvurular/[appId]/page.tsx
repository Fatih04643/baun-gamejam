import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { AppError } from "@/server/errors";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { getApplicationDetail } from "@/server/modules/applications/evaluation.service";
import { formatDate, formatGpa } from "@/lib/format";
import { manualDecisionAction, noteAction, scoreAction } from "../../actions";
import { APP_STATUS_LABELS, CATEGORY_LABELS, INVITATION_LABELS } from "../../labels";

export const metadata: Metadata = { title: "Başvuru detayı" };

type Props = { params: Promise<{ id: string; appId: string }> };

const input = "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm";

export default async function ApplicationDetailPage({ params }: Props) {
  const { id, appId } = await params;
  const session = await requirePageSession();
  const actor = await getActor(session.user);

  let detail: Awaited<ReturnType<typeof getApplicationDetail>>;
  try {
    detail = await getApplicationDetail(actor, id, appId);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const { application: a, criteria, myScores, github, event } = detail;
  const locked = event.decisionsPublished || event.status === "ARCHIVED";
  const canScore = hasEventPermission(actor, id, "application.score") && !locked && a.status !== "WITHDRAWN";
  const canDecide = hasEventPermission(actor, id, "application.decide") && !locked && a.status !== "WITHDRAWN";
  const extra = (a.extraAnswers ?? {}) as Record<string, unknown>;
  const labelOf = (key: string) => detail.fieldConfigs.find((f) => f.key === key)?.label ?? key;
  const hidden = { eventId: id, applicationId: a.id };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-6">
        <div>
          <Link href={`/panel/etkinlik/${id}/basvurular`} className="text-sm text-muted hover:text-brand">← Başvurular</Link>
          <h2 className="text-xl font-semibold">{a.fullName}</h2>
          <p className="text-sm text-muted">
            {CATEGORY_LABELS[a.category]} · {APP_STATUS_LABELS[a.status]}
            {a.isManualDecision && " (manuel karar)"} · Puan: {a.computedScore ?? "henüz hesaplanmadı"} · {detail.scorerCount} değerlendirici
          </p>
        </div>

        <section className="rounded-xl border border-border bg-surface p-5">
          <h3 className="mb-3 font-medium">Bilgiler</h3>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div><dt className="text-muted">Öğrenci no</dt><dd>{a.studentNumber}</dd></div>
            <div><dt className="text-muted">E-posta</dt><dd className="break-all">{a.email}</dd></div>
            <div><dt className="text-muted">Telefon</dt><dd>{a.phone}</dd></div>
            <div><dt className="text-muted">Fakülte / bölüm</dt><dd>{a.faculty.name} — {a.department.name}</dd></div>
            <div><dt className="text-muted">Sınıf · GNO</dt><dd>{a.classYear}. sınıf · {formatGpa(a.gpa)}</dd></div>
            <div><dt className="text-muted">Başvuru tarihi</dt><dd>{formatDate(a.submittedAt)}</dd></div>
            <div>
              <dt className="text-muted">Transkript</dt>
              <dd>
                {detail.canViewTranscript ? (
                  <a href={`/api/dosya/${a.transcript.id}`} className="text-brand underline">{a.transcript.originalName}</a>
                ) : (
                  "Görüntüleme yetkiniz yok"
                )}
              </dd>
            </div>
            {a.invitation && <div><dt className="text-muted">Davet</dt><dd>{INVITATION_LABELS[a.invitation.status]}</dd></div>}
          </dl>
          {a.decisionReason && (
            <p className="mt-3 rounded-md bg-amber-500/10 p-3 text-sm">
              <strong>Manuel karar gerekçesi</strong> ({a.decidedBy?.fullName ?? "—"}): {a.decisionReason}
            </p>
          )}
        </section>

        <section className="space-y-4 rounded-xl border border-border bg-surface p-5 text-sm">
          <h3 className="font-medium">Deneyim ve motivasyon</h3>
          {(["githubUrl", "portfolioUrl", "technologies", "experience", "motivation"] as const).map((key) =>
            a[key] ? (
              <div key={key}>
                <p className="text-muted">{labelOf(key)}</p>
                {key.endsWith("Url") ? (
                  <a href={a[key]!} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-brand underline">{a[key]}</a>
                ) : (
                  <p className="whitespace-pre-line">{a[key]}</p>
                )}
              </div>
            ) : null,
          )}
          {Object.entries(extra).map(([key, value]) => (
            <div key={key}>
              <p className="text-muted">{labelOf(key)}</p>
              <p className="whitespace-pre-line">{Array.isArray(value) ? value.join(", ") : typeof value === "boolean" ? (value ? "Evet" : "Hayır") : String(value)}</p>
            </div>
          ))}
        </section>

        <section className="rounded-xl border border-border bg-surface p-5 text-sm">
          <h3 className="mb-2 font-medium">GitHub özeti</h3>
          {github === null ? (
            <p className="text-muted">GitHub bağlantısı verilmemiş.</p>
          ) : github.ok ? (
            <div className="space-y-2">
              <p>
                <strong>{github.data.login}</strong> · {github.data.publicRepos} açık depo · {github.data.followers} takipçi
                {github.data.createdAt && <> · hesap {formatDate(new Date(github.data.createdAt))}</>}
              </p>
              {github.data.topLanguages.length > 0 && <p className="text-muted">Diller: {github.data.topLanguages.join(", ")}</p>}
              {github.data.recentRepos.length > 0 && (
                <ul className="list-inside list-disc text-muted">
                  {github.data.recentRepos.map((r) => (
                    <li key={r.name}>
                      <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-brand">{r.name}</a>
                      {r.language ? ` (${r.language})` : ""} · ★{r.stars}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="text-muted">
              {github.reason === "notFound"
                ? "GitHub kullanıcısı bulunamadı."
                : "GitHub şu anda erişilemiyor; başvuru incelemesine devam edebilirsiniz."}
            </p>
          )}
        </section>

        {detail.previousApplications.length > 0 && (
          <section className="rounded-xl border border-border bg-surface p-5 text-sm">
            <h3 className="mb-2 font-medium">Önceki başvurular</h3>
            <ul className="space-y-1">
              {detail.previousApplications.map((p) => (
                <li key={p.id}>{p.event.name} ({p.event.year}) — {APP_STATUS_LABELS[p.status]}</li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <aside className="space-y-6">
        <section className="rounded-xl border border-border bg-surface p-5">
          <h3 className="mb-1 font-medium">Puanım</h3>
          <p className="mb-3 text-xs text-muted">Puanınız bağımsızdır; diğer değerlendiricilerin puanlarını görmezsiniz.</p>
          {criteria.length === 0 ? (
            <p className="text-sm text-muted">Önce değerlendirme kriterlerini tanımlayın.</p>
          ) : canScore ? (
            <ActionForm action={scoreAction} hidden={hidden} submitLabel="Puanı kaydet" successText="Kaydedildi.">
              {criteria.map((c) => (
                <label key={c.id} className="block text-sm">
                  {c.name} <span className="text-muted">(%{c.weight}, {c.minScore}–{c.maxScore})</span>
                  <input
                    name={`score.${c.id}`}
                    type="number"
                    min={c.minScore}
                    max={c.maxScore}
                    step="0.5"
                    defaultValue={myScores[c.id]}
                    className={input}
                  />
                </label>
              ))}
            </ActionForm>
          ) : (
            <ul className="text-sm">
              {criteria.map((c) => <li key={c.id}>{c.name}: {myScores[c.id] ?? "—"}</li>)}
            </ul>
          )}
        </section>

        {hasEventPermission(actor, id, "application.score") && (
          <section className="rounded-xl border border-border bg-surface p-5">
            <h3 className="mb-1 font-medium">Özel notlarım</h3>
            <p className="mb-3 text-xs text-muted">Yalnızca siz görürsünüz.</p>
            <ActionForm action={noteAction} hidden={hidden} submitLabel="Not ekle" successText="Eklendi.">
              <textarea name="body" rows={3} maxLength={2000} className={input} aria-label="Not" />
            </ActionForm>
            <ul className="mt-3 space-y-2 text-sm">
              {detail.myNotes.map((n) => (
                <li key={n.id} className="rounded-md bg-bg p-2">
                  <p className="whitespace-pre-line">{n.body}</p>
                  <p className="text-xs text-muted">{formatDate(n.createdAt)}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {canDecide && (
          <section className="rounded-xl border border-border bg-surface p-5">
            <h3 className="mb-1 font-medium">Manuel karar</h3>
            <p className="mb-3 text-xs text-muted">Otomatik sıralamayı geçersiz kılar; gerekçe zorunludur ve denetim kaydına yazılır.</p>
            <ActionForm action={manualDecisionAction} hidden={hidden} submitLabel="Kararı kaydet" successText="Kaydedildi." confirmText="Manuel karar kaydedilsin mi?">
              <select name="status" defaultValue="ACCEPTED" className={input} aria-label="Karar">
                <option value="ACCEPTED">Asil</option>
                <option value="WAITLISTED">Yedek</option>
                <option value="REJECTED">Red</option>
                <option value="SUBMITTED">Manuel kararı kaldır (otomatik sıralamaya dön)</option>
              </select>
              <textarea name="reason" rows={3} minLength={10} maxLength={1000} placeholder="Gerekçe (en az 10 karakter)" className={input} aria-label="Gerekçe" />
            </ActionForm>
          </section>
        )}
      </aside>
    </div>
  );
}
