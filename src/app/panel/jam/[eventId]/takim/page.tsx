import type { Metadata } from "next";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { orNotFound } from "@/server/page-errors";
import { getTeamWorkspace } from "@/server/modules/jam/workspace.service";
import { formatDateTime } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import {
  addDevlogAction,
  createSupportAction,
  createTaskAction,
  deleteTaskAction,
  replySupportAction,
  setRoleTitleAction,
  updateTaskAction,
  updateTeamProfileAction,
} from "../../actions";
import { cardClass, CATEGORY_LABELS, inputClass, SUPPORT_LABELS, SUPPORT_STYLES, TASK_LABELS } from "../../labels";

export const metadata: Metadata = { title: "Takım çalışma alanı" };

type Props = { params: Promise<{ eventId: string }>; searchParams: Promise<{ ekip?: string }> };

/**
 * Takım çalışma alanı. Katılımcı kendi takımını görür; organizatör/eğitmen `?ekip=<id>` ile herhangi bir takımı
 * açabilir. Başka takımın üyesi bu adresi denerse 404 alır (servis üyeliği doğrular).
 */
export default async function TeamPage({ params, searchParams }: Props) {
  const { eventId } = await params;
  const { ekip } = await searchParams;
  const actor = await getActor((await requirePageSession()).user);
  const { team, isMember, creativeInputs } = await orNotFound(getTeamWorkspace(actor, eventId, ekip || undefined));
  const canEdit = isMember || hasEventPermission(actor, eventId, "team.manage");
  const h = { eventId, teamId: team.id };
  const memberOptions = team.members.map((m) => (
    <option key={m.userId} value={m.userId}>{m.user.fullName}</option>
  ));

  return (
    <div className="space-y-6">
      <section className={`${cardClass} flex flex-wrap items-start gap-4`}>
        {team.logoFileId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/dosya/${team.logoFileId}`} alt={`${team.name} logosu`} className="h-20 w-20 rounded-lg object-cover" />
        ) : (
          <span className="flex h-20 w-20 items-center justify-center rounded-lg bg-brand/15 text-2xl font-semibold text-brand">{team.number}</span>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-xl font-semibold">{team.name}</h2>
          {team.profile && <p className="whitespace-pre-line text-sm">{team.profile}</p>}
          {team.repoUrl && (
            <a href={team.repoUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-brand underline">{team.repoUrl}</a>
          )}
          {!isMember && <p className="text-xs text-muted">Personel görünümü — bu takımın üyesi değilsiniz.</p>}
        </div>
      </section>

      {canEdit && (
        <details className={cardClass}>
          <summary className="cursor-pointer font-medium">Takım profilini düzenle</summary>
          <ActionForm action={updateTeamProfileAction} hidden={h} submitLabel="Kaydet" successText="Kaydedildi." className="mt-3">
            <label className="block text-sm">Takım adı<input name="name" defaultValue={team.name} required maxLength={80} className={inputClass} /></label>
            <label className="block text-sm">Takım profili<textarea name="profile" defaultValue={team.profile} rows={3} maxLength={2000} className={inputClass} /></label>
            <label className="block text-sm">GitHub deposu<input name="repoUrl" defaultValue={team.repoUrl ?? ""} placeholder="https://github.com/kullanici/depo" className={inputClass} /></label>
            <label className="block text-sm">Logo (PNG/JPEG/WEBP)<input type="file" name="logo" accept="image/png,image/jpeg,image/webp" className="block text-sm" /></label>
          </ActionForm>
        </details>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={`${cardClass} space-y-3`} aria-labelledby="uyeler">
          <h2 id="uyeler" className="text-lg font-semibold">Üyeler</h2>
          <ul className="space-y-2">
            {team.members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  <strong>{m.user.fullName}</strong> · {CATEGORY_LABELS[m.category]}
                  {m.roleTitle && <span className="text-muted"> · {m.roleTitle}</span>}
                </span>
                {canEdit && (
                  <ActionForm action={setRoleTitleAction} hidden={{ ...h, memberId: m.id }} submitLabel="Rolü kaydet" variant="secondary" className="flex items-center gap-2 space-y-0">
                    <input name="roleTitle" defaultValue={m.roleTitle ?? ""} placeholder="ör. Oynanış programcısı" maxLength={100} className="rounded-md border border-border bg-surface px-2 py-1 text-sm" aria-label={`${m.user.fullName} görevi`} />
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className={`${cardClass} space-y-3`} aria-labelledby="girdiler">
          <h2 id="girdiler" className="text-lg font-semibold">Takımın yaratıcı girdileri</h2>
          {creativeInputs === null ? (
            <p className="text-sm text-muted">Yaratıcı girdiler yalnızca takım üyelerine görünür.</p>
          ) : creativeInputs.length === 0 ? (
            <p className="text-sm text-muted">Girdi yok.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {creativeInputs.map((c, i) => (
                <li key={i} className="flex items-center gap-2 rounded-full border border-border px-3 py-1 text-sm" title={c.user.fullName}>
                  {c.kind === "COLOR" ? (
                    <>
                      <span aria-hidden className="h-4 w-4 rounded-full border border-border" style={{ backgroundColor: c.value }} />
                      <span className="font-mono">{c.value}</span>
                    </>
                  ) : (
                    <span>{c.kind === "SENTENCE" ? `“${c.value}”` : c.value}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className={`${cardClass} space-y-3`} aria-labelledby="gorevler">
        <h2 id="gorevler" className="text-lg font-semibold">Görevler</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {(["TODO", "IN_PROGRESS", "DONE"] as const).map((status) => (
            <div key={status} className="space-y-2 rounded-lg bg-bg p-3">
              <h3 className="text-sm font-medium">{TASK_LABELS[status]}</h3>
              {team.tasks.filter((t) => t.status === status).map((t) => (
                <div key={t.id} className="space-y-1 rounded-md border border-border bg-surface p-2 text-sm">
                  <p className="font-medium">{t.title}</p>
                  {t.description && <p className="text-muted">{t.description}</p>}
                  <p className="text-xs text-muted">{t.assignee ? t.assignee.fullName : "Atanmadı"}</p>
                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                      <ActionForm action={updateTaskAction} hidden={{ ...h, taskId: t.id }} submitLabel="Güncelle" variant="secondary" className="flex flex-wrap items-center gap-1 space-y-0">
                        <select name="status" defaultValue={t.status} className="rounded border border-border bg-surface px-1 py-0.5 text-xs" aria-label="Durum">
                          {Object.entries(TASK_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                        <select name="assigneeId" defaultValue={t.assigneeId ?? ""} className="rounded border border-border bg-surface px-1 py-0.5 text-xs" aria-label="Sorumlu">
                          <option value="">Atanmadı</option>
                          {memberOptions}
                        </select>
                      </ActionForm>
                      <ActionForm action={deleteTaskAction} hidden={{ ...h, taskId: t.id }} submitLabel="Sil" variant="danger" confirmText="Görev silinsin mi?" className="space-y-0" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
        {canEdit && (
          <details>
            <summary className="cursor-pointer text-sm text-brand">Yeni görev</summary>
            <ActionForm action={createTaskAction} hidden={h} submitLabel="Görev ekle" className="mt-2 max-w-lg">
              <input name="title" required maxLength={150} placeholder="Görev başlığı" className={inputClass} aria-label="Görev başlığı" />
              <textarea name="description" rows={2} maxLength={2000} placeholder="Açıklama (isteğe bağlı)" className={inputClass} aria-label="Açıklama" />
              <select name="assigneeId" className={inputClass} aria-label="Sorumlu">
                <option value="">Atanmadı</option>
                {memberOptions}
              </select>
            </ActionForm>
          </details>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={`${cardClass} space-y-3`} aria-labelledby="devlog">
          <h2 id="devlog" className="text-lg font-semibold">Devlog</h2>
          {canEdit && (
            <ActionForm action={addDevlogAction} hidden={h} submitLabel="Paylaş">
              <input name="title" required maxLength={150} placeholder="Başlık" className={inputClass} aria-label="Devlog başlığı" />
              <textarea name="body" required rows={3} maxLength={10000} placeholder="Bugün neler yaptınız?" className={inputClass} aria-label="Devlog metni" />
            </ActionForm>
          )}
          <ul className="space-y-3">
            {team.devlogs.map((d) => (
              <li key={d.id} className="border-t border-border pt-2 text-sm">
                <p className="font-medium">{d.title}</p>
                <p className="text-xs text-muted">{d.author?.fullName ?? "Silinmiş kullanıcı"} · {formatDateTime(d.createdAt)}</p>
                <p className="mt-1 whitespace-pre-line">{d.body}</p>
              </li>
            ))}
            {team.devlogs.length === 0 && <li className="text-sm text-muted">Henüz devlog yok.</li>}
          </ul>
        </section>

        <section className={`${cardClass} space-y-3`} aria-labelledby="destek">
          <h2 id="destek" className="text-lg font-semibold">Eğitmen desteği</h2>
          {isMember && (
            <details>
              <summary className="cursor-pointer text-sm text-brand">Yeni destek talebi</summary>
              <ActionForm action={createSupportAction} hidden={{ eventId }} submitLabel="Talep gönder" successText="Eğitmenlere iletildi." className="mt-2">
                <input name="title" required maxLength={150} placeholder="Konu" className={inputClass} aria-label="Konu" />
                <textarea name="body" required rows={3} maxLength={4000} placeholder="Sorunu ayrıntılı anlatın" className={inputClass} aria-label="Açıklama" />
              </ActionForm>
            </details>
          )}
          <ul className="space-y-3">
            {team.supportRequests.map((r) => (
              <li key={r.id} className="space-y-1 border-t border-border pt-2 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <strong>{r.title}</strong>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${SUPPORT_STYLES[r.status]}`}>{SUPPORT_LABELS[r.status]}</span>
                </p>
                <p className="text-xs text-muted">{r.createdBy?.fullName ?? "Silinmiş kullanıcı"} · {formatDateTime(r.createdAt)}{r.assignedTo && ` · İlgilenen: ${r.assignedTo.fullName}`}</p>
                <p className="whitespace-pre-line">{r.body}</p>
                {r.messages.map((m) => (
                  <p key={m.id} className="ml-3 border-l-2 border-border pl-2">
                    <span className="text-xs text-muted">{m.author?.fullName ?? "Silinmiş kullanıcı"} · {formatDateTime(m.createdAt)}</span>
                    <br />
                    {m.body}
                  </p>
                ))}
                {r.status !== "RESOLVED" && (
                  <ActionForm action={replySupportAction} hidden={{ eventId, requestId: r.id }} submitLabel="Yanıtla" variant="secondary">
                    <textarea name="body" required rows={2} maxLength={4000} className={inputClass} aria-label="Yanıt" />
                  </ActionForm>
                )}
              </li>
            ))}
            {team.supportRequests.length === 0 && <li className="text-sm text-muted">Destek talebi yok.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
