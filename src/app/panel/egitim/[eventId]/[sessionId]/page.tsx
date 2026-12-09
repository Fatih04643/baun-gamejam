import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { getSessionDetail } from "@/server/modules/training/materials.service";
import { parseEventSettings } from "@/server/modules/events/event-settings";
import { db } from "@/server/db";
import { orNotFound } from "@/server/page-errors";
import { ActionForm } from "@/components/action-form";
import { formatDateTime, formatMinutes, formatTime } from "@/lib/format";
import { deleteMaterialAction } from "../../actions";
import { ATTENDANCE_LABELS, ATTENDANCE_STYLES, MATERIAL_LABELS, STAFF_ROLE_LABELS } from "../../labels";
import { AnswerForm, AskQuestionForm, FeedbackForm, MaterialForm, ReportMinutesForm } from "../../training-forms";

export const metadata: Metadata = { title: "Eğitim" };

type Props = { params: Promise<{ eventId: string; sessionId: string }> };

function formatSize(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

export default async function TrainingSessionPage({ params }: Props) {
  const { eventId, sessionId } = await params;
  if (!z.uuid().safeParse(sessionId).success) notFound();
  const actor = await getActor((await requirePageSession()).user);
  const detail = await orNotFound(getSessionDetail(actor, eventId, sessionId));
  const { session } = detail;
  const ids = { eventId, sessionId };
  const myStaff = session.staff.find((s) => s.userId === actor.userId);
  const staffRecord = myStaff
    ? await db.trainingStaff.findUnique({ where: { sessionId_userId: { sessionId, userId: actor.userId } }, select: { reportedMinutes: true, payout: { select: { id: true } } } })
    : null;
  const settings = detail.canTeach
    ? parseEventSettings((await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { settings: true } })).settings)
    : null;
  const cancelled = session.status === "CANCELLED";

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <Link href={`/panel/egitim/${eventId}`} className="text-sm text-muted hover:text-brand">← Program</Link>
        <h2 className="text-xl font-semibold">
          {session.title}
          {cancelled && <span className="ml-2 rounded-full bg-danger/15 px-2 py-0.5 text-sm text-danger">İptal edildi</span>}
        </h2>
        <p className="text-sm text-muted">
          {formatDateTime(session.startsAt)} – {formatTime(session.endsAt)} · {formatMinutes(session.plannedMinutes)} · {session.location}
        </p>
        {cancelled && session.cancelReason && <p className="text-sm text-danger">Gerekçe: {session.cancelReason}</p>}
        {session.description && <p className="whitespace-pre-line">{session.description}</p>}
        <ul className="flex flex-wrap gap-2 text-sm">
          {session.staff.map((s) => (
            <li key={s.userId} className="rounded-full border border-border px-3 py-1">
              {s.user.fullName} <span className="text-muted">· {STAFF_ROLE_LABELS[s.role]}</span>
            </li>
          ))}
        </ul>
        {detail.isParticipant && detail.myAttendance && (
          <p className="text-sm">
            Yoklamanız:{" "}
            <span className={`rounded-full px-2 py-0.5 ${ATTENDANCE_STYLES[detail.myAttendance]}`}>{ATTENDANCE_LABELS[detail.myAttendance]}</span>
          </p>
        )}
      </header>

      {detail.canTeach && !cancelled && (
        <section className="flex flex-wrap gap-3 rounded-xl border border-border bg-surface p-4">
          <Link href={`/panel/egitim/${eventId}/${sessionId}/yoklama`} className="rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-brand-contrast">
            Yoklama al (QR / manuel)
          </Link>
          {myStaff && !staffRecord?.payout && session.startsAt <= new Date() && (
            <div className="min-w-64 flex-1">
              <ReportMinutesForm ids={ids} planned={session.plannedMinutes} reported={staffRecord?.reportedMinutes ?? null} />
            </div>
          )}
          {myStaff && staffRecord?.payout && <p className="text-sm text-muted">Süreniz onaylandı; hakedişinizi “Hakedişlerim” sekmesinde görebilirsiniz.</p>}
        </section>
      )}

      <section aria-labelledby="materyaller" className="space-y-3">
        <h3 id="materyaller" className="text-lg font-semibold">Materyaller</h3>
        {session.materials.length === 0 && <p className="text-sm text-muted">Henüz materyal paylaşılmadı.</p>}
        <ul className="space-y-2">
          {session.materials.map((m) => (
            <li key={m.id} className="rounded-lg border border-border bg-surface p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">
                    <span className="mr-2 rounded bg-bg px-1.5 py-0.5 text-xs text-muted">{MATERIAL_LABELS[m.kind]}</span>
                    {m.title}
                  </p>
                  <p className="text-xs text-muted">{m.author.fullName} · {formatDateTime(m.createdAt)}</p>
                </div>
                {detail.canTeach && (
                  <ActionForm
                    action={deleteMaterialAction}
                    hidden={{ ...ids, materialId: m.id }}
                    submitLabel="Sil"
                    variant="danger"
                    confirmText="Materyal silinsin mi?"
                  />
                )}
              </div>
              {m.kind === "NOTE" && <p className="mt-2 whitespace-pre-line text-sm">{m.body}</p>}
              {m.kind === "LINK" && m.url && (
                <a href={m.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-block break-all text-sm text-brand underline">
                  {m.url}
                </a>
              )}
              {m.kind === "FILE" && m.file && (
                <a href={`/api/dosya/${m.file.id}`} className="mt-2 inline-block text-sm text-brand underline">
                  {m.file.originalName} ({formatSize(m.file.sizeBytes)}) indir
                </a>
              )}
            </li>
          ))}
        </ul>
        {detail.canTeach && !cancelled && settings && (
          <details className="rounded-lg border border-dashed border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">Materyal ekle</summary>
            <div className="mt-3">
              <MaterialForm ids={ids} maxMb={settings.uploads.materialMaxMb} />
            </div>
          </details>
        )}
      </section>

      <section aria-labelledby="sorular" className="space-y-3">
        <h3 id="sorular" className="text-lg font-semibold">Sorular</h3>
        {session.questions.length === 0 && <p className="text-sm text-muted">Henüz soru sorulmadı.</p>}
        <ul className="space-y-3">
          {session.questions.map((q) => (
            <li key={q.id} className="space-y-2 rounded-lg border border-border bg-surface p-3">
              <p className="whitespace-pre-line text-sm">{q.body}</p>
              <p className="text-xs text-muted">{q.author.fullName} · {formatDateTime(q.createdAt)}</p>
              {q.answer && (
                <div className="rounded-md border-l-4 border-brand bg-bg p-2 text-sm">
                  <p className="whitespace-pre-line">{q.answer}</p>
                  <p className="text-xs text-muted">{q.answeredBy?.fullName}{q.answeredAt ? ` · ${formatDateTime(q.answeredAt)}` : ""}</p>
                </div>
              )}
              {detail.canTeach && !cancelled && <AnswerForm ids={ids} questionId={q.id} current={q.answer} />}
            </li>
          ))}
        </ul>
        {detail.isParticipant && !cancelled && <AskQuestionForm ids={ids} />}
      </section>

      <section aria-labelledby="degerlendirme" className="space-y-3">
        <h3 id="degerlendirme" className="text-lg font-semibold">Eğitim değerlendirmesi</h3>
        {detail.feedback && (
          <div className="space-y-2 text-sm">
            <p>
              {detail.feedback.count > 0
                ? `Ortalama ${detail.feedback.average?.toFixed(2).replace(".", ",")} / 5 (${detail.feedback.count} değerlendirme)`
                : "Henüz değerlendirme yok."}
            </p>
            <ul className="space-y-1">
              {detail.feedback.comments.map((c, i) => (
                <li key={i} className="rounded border border-border p-2"><span className="font-medium">{c.rating}/5</span> — {c.comment}</li>
              ))}
            </ul>
          </div>
        )}
        {detail.isParticipant &&
          (detail.myFeedback ? (
            <p className="text-sm text-muted">Bu eğitimi {detail.myFeedback.rating}/5 puanla değerlendirdiniz. Teşekkürler!</p>
          ) : detail.canGiveFeedback ? (
            <FeedbackForm ids={ids} />
          ) : (
            <p className="text-sm text-muted">Eğitime katıldıktan (yoklamanız alındıktan) sonra değerlendirme yapabilirsiniz.</p>
          ))}
      </section>
    </div>
  );
}
