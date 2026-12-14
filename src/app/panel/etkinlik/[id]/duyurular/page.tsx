import type { Metadata } from "next";
import { db } from "@/server/db";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { listAnnouncementsForManager } from "@/server/modules/notifications/notifications.service";
import { parseEventSettings } from "@/server/modules/events/event-settings";
import { formatDateTime, ROLE_LABELS } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { cardClass, inputClass } from "@/app/panel/jam/labels";
import { deleteAnnouncementAction, saveAnnouncementAction, saveRemindersAction } from "@/app/panel/_actions/notifications";

export const metadata: Metadata = { title: "Duyurular" };

const ROLES = ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY", "PARTICIPANT"] as const;

/** Etkinlik ve rol bazlı duyurular, planlanmış yayın ve otomatik hatırlatma ayarları. */
export default async function AnnouncementsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const [items, event] = await Promise.all([
    orNotFound(listAnnouncementsForManager(actor, id)),
    db.event.findUniqueOrThrow({ where: { id }, select: { settings: true } }),
  ]);
  const reminders = parseEventSettings(event.settings).reminders;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-6">
        <ActionForm action={saveAnnouncementAction} hidden={{ eventId: id }} submitLabel="Duyuruyu kaydet" successText="Kaydedildi." className={cardClass}>
          <h2 className="font-semibold">Yeni duyuru</h2>
          <label className="block text-sm">Başlık<input name="title" required maxLength={150} className={inputClass} /></label>
          <label className="block text-sm">Metin<textarea name="body" required rows={5} maxLength={5000} className={inputClass} /></label>
          <fieldset className="space-y-1 text-sm">
            <legend className="font-medium">Hedef roller <span className="font-normal text-muted">(hiçbiri seçilmezse tüm üyeler)</span></legend>
            <div className="flex flex-wrap gap-3">
              {ROLES.map((r) => (
                <label key={r} className="flex items-center gap-1.5"><input type="checkbox" name="audience" value={r} /> {ROLE_LABELS[r]}</label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-1.5"><input type="checkbox" name="sendEmail" /> E-posta da gönder</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" name="isPublic" /> Etkinlik sayfasında herkese göster</label>
          </div>
          <label className="block text-sm">Yayın zamanı <span className="text-muted">(boşsa hemen)</span>
            <input type="datetime-local" name="publishAt" className={inputClass} />
          </label>
        </ActionForm>

        <section className="space-y-3">
          <h2 className="font-semibold">Duyurular</h2>
          {items.length === 0 && <p className="text-sm text-muted">Henüz duyuru yok.</p>}
          {items.map((a) => (
            <article key={a.id} className={cardClass}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-medium">{a.title}</h3>
                  <p className="text-xs text-muted">
                    {a.publishedAt ? `Yayınlandı: ${formatDateTime(a.publishedAt)}` : `Planlandı: ${formatDateTime(a.publishAt)}`}
                    {" · "}
                    {a.audience.length ? a.audience.map((r) => ROLE_LABELS[r]).join(", ") : "Tüm üyeler"}
                    {a.isPublic ? " · herkese açık" : ""}
                    {a.sendEmail ? " · e-posta" : ""}
                    {a.createdBy ? ` · ${a.createdBy.fullName}` : ""}
                  </p>
                </div>
                {!a.publishedAt && (
                  <ActionForm action={deleteAnnouncementAction} hidden={{ eventId: id, announcementId: a.id }} submitLabel="Sil" variant="danger" confirmText="Planlanmış duyuru silinsin mi?" className="space-y-0" />
                )}
              </div>
              <p className="mt-2 whitespace-pre-line text-sm">{a.body}</p>
            </article>
          ))}
        </section>
      </div>

      <aside>
        <ActionForm action={saveRemindersAction} hidden={{ eventId: id }} submitLabel="Kaydet" successText="Kaydedildi." className={cardClass}>
          <h2 className="font-semibold">Otomatik hatırlatmalar</h2>
          <p className="text-xs text-muted">Kaç saat önce gönderileceği. 0 yazılırsa o hatırlatma kapanır. Aynı hatırlatma bir kişiye bir kez gider.</p>
          {([
            ["applicationHours", "Başvuru son günü (e-postasını doğrulayıp başvurmayanlara)", reminders.applicationHours],
            ["invitationHours", "Katılım onayı (yanıt bekleyen davetler)", reminders.invitationHours],
            ["trainingHours", "Yaklaşan eğitim", reminders.trainingHours],
            ["submissionHours", "Oyun teslimi (sürüm kesinleştirmeyen takımlar)", reminders.submissionHours],
            ["juryEveryHours", "Jüri: eksik değerlendirme (kaç saatte bir)", reminders.juryEveryHours],
          ] as const).map(([name, label, value]) => (
            <label key={name} className="block text-sm">{label}
              <input type="number" name={name} min={0} max={240} defaultValue={value} className={inputClass} />
            </label>
          ))}
        </ActionForm>
      </aside>
    </div>
  );
}
