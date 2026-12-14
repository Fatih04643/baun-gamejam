import type { Metadata } from "next";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getOrganizationOverview } from "@/server/modules/organization/organization.service";
import { formatDateTime, formatMoney, toIstanbulLocalInput } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { cardClass, inputClass, TASK_LABELS } from "@/app/panel/jam/labels";
import {
  allocateEquipmentAction,
  assignWorkspaceAction,
  deleteCateringAction,
  deleteOrganizerTaskAction,
  returnEquipmentAction,
  saveCateringAction,
  saveEquipmentAction,
  saveOrganizerTaskAction,
  saveWorkspaceAction,
} from "@/app/panel/_actions/organization";

export const metadata: Metadata = { title: "Organizasyon" };

/** Ekipman envanteri ve tahsisi, çalışma alanları, ikram planı ve organizatör görevleri. */
export default async function OrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const o = await orNotFound(getOrganizationOverview(actor, id));

  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Organizatör görevleri</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {(["TODO", "IN_PROGRESS", "DONE"] as const).map((status) => (
            <div key={status} className="space-y-2 rounded-xl border border-border bg-surface/60 p-3">
              <h3 className="text-sm font-medium text-muted">{TASK_LABELS[status]} ({o.tasks.filter((t) => t.status === status).length})</h3>
              {o.tasks.filter((t) => t.status === status).map((t) => (
                <div key={t.id} className="rounded-lg border border-border bg-surface p-3 text-sm">
                  <p className="font-medium">{t.title}</p>
                  {t.description && <p className="text-muted">{t.description}</p>}
                  <p className="text-xs text-muted">{t.assignee?.fullName ?? "Atanmadı"}{t.dueAt ? ` · ${formatDateTime(t.dueAt)}` : ""}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(["TODO", "IN_PROGRESS", "DONE"] as const).filter((s) => s !== status).map((s) => (
                      <ActionForm key={s} action={saveOrganizerTaskAction} variant="secondary" className="space-y-0"
                        hidden={{ eventId: id, taskId: t.id, title: t.title, description: t.description, status: s, assigneeId: t.assignee?.id ?? "", dueAt: t.dueAt ? toIstanbulLocalInput(t.dueAt) : "" }}
                        submitLabel={`→ ${TASK_LABELS[s]}`} />
                    ))}
                    <ActionForm action={deleteOrganizerTaskAction} hidden={{ eventId: id, taskId: t.id }} submitLabel="Sil" variant="danger" confirmText="Görev silinsin mi?" className="space-y-0" />
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
        <ActionForm action={saveOrganizerTaskAction} hidden={{ eventId: id }} submitLabel="Görev ekle" successText="Eklendi." className={`${cardClass} max-w-2xl`}>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm">Başlık<input name="title" required maxLength={150} className={inputClass} /></label>
            <label className="block text-sm">Sorumlu
              <select name="assigneeId" className={inputClass}>
                <option value="">—</option>
                {o.organizers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-sm">Açıklama<textarea name="description" rows={2} maxLength={2000} className={inputClass} /></label>
          <label className="block text-sm">Son tarih<input type="datetime-local" name="dueAt" className={inputClass} /></label>
        </ActionForm>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Ekipman envanteri</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {o.equipment.map((e) => (
            <div key={e.id} className={`${cardClass} space-y-2 text-sm`}>
              <p className="font-medium">{e.name} <span className="text-muted">· {e.kind}</span></p>
              <p>Stok {e.quantity} · tahsisli {e.allocated} · <strong>boşta {e.quantity - e.allocated}</strong></p>
              {e.notes && <p className="text-muted">{e.notes}</p>}
              <ul className="space-y-1">
                {e.allocations.filter((a) => !a.returnedAt).map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2">
                    <span>{a.quantity} × {a.team?.name ?? a.user?.fullName}{a.note ? ` (${a.note})` : ""}</span>
                    <ActionForm action={returnEquipmentAction} hidden={{ eventId: id, allocationId: a.id }} submitLabel="İade alındı" variant="secondary" className="space-y-0" />
                  </li>
                ))}
              </ul>
              {e.quantity - e.allocated > 0 && (
                <ActionForm action={allocateEquipmentAction} hidden={{ eventId: id, equipmentId: e.id }} submitLabel="Tahsis et" variant="secondary" className="flex flex-wrap items-end gap-2 space-y-0">
                  <select name="target" required className={`${inputClass} w-44`} aria-label="Kime">
                    <optgroup label="Takımlar">{o.teams.map((t) => <option key={t.id} value={`team:${t.id}`}>{t.number}. {t.name}</option>)}</optgroup>
                    <optgroup label="Kişiler">{o.members.map((u) => <option key={u.id} value={`user:${u.id}`}>{u.fullName}</option>)}</optgroup>
                  </select>
                  <input name="quantity" type="number" min={1} max={e.quantity - e.allocated} defaultValue={1} aria-label="Adet" className={`${inputClass} w-20`} />
                  <input name="note" placeholder="Not" maxLength={300} className={`${inputClass} w-32`} />
                </ActionForm>
              )}
            </div>
          ))}
        </div>
        <ActionForm action={saveEquipmentAction} hidden={{ eventId: id }} submitLabel="Ekipman ekle" successText="Eklendi." className={`${cardClass} max-w-2xl`}>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block text-sm">Ad<input name="name" required maxLength={120} placeholder="Dizüstü bilgisayar" className={inputClass} /></label>
            <label className="block text-sm">Tür<input name="kind" required maxLength={60} placeholder="Bilgisayar" className={inputClass} /></label>
            <label className="block text-sm">Adet<input name="quantity" type="number" min={0} required className={inputClass} /></label>
          </div>
          <label className="block text-sm">Not<input name="notes" maxLength={500} className={inputClass} /></label>
        </ActionForm>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Çalışma alanları</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {o.workspaces.map((w) => (
              <li key={w.id} className="px-4 py-2 text-sm">
                <p className="font-medium">{w.name} <span className={w.occupied > w.capacity ? "text-danger" : "text-muted"}>· {w.occupied}/{w.capacity} kişi</span></p>
                {w.notes && <p className="text-xs text-muted">{w.notes}</p>}
              </li>
            ))}
            {o.workspaces.length === 0 && <li className="px-4 py-3 text-sm text-muted">Çalışma alanı yok.</li>}
          </ul>
          <ActionForm action={saveWorkspaceAction} hidden={{ eventId: id }} submitLabel="Alan ekle" successText="Eklendi." className={cardClass}>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-sm">Ad<input name="name" required maxLength={120} placeholder="Lab 2" className={inputClass} /></label>
              <label className="block text-sm">Kapasite (kişi)<input name="capacity" type="number" min={1} required className={inputClass} /></label>
            </div>
            <label className="block text-sm">Not<input name="notes" maxLength={300} className={inputClass} /></label>
          </ActionForm>
        </div>
        {o.teams.length > 0 && o.workspaces.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-muted"><tr><th scope="col" className="px-3 py-2 font-medium">Takım</th><th scope="col" className="px-3 py-2 font-medium">Kişi</th><th scope="col" className="px-3 py-2 font-medium">Çalışma alanı</th></tr></thead>
              <tbody>
                {o.teams.map((t) => (
                  <tr key={t.id} className="border-b border-border last:border-0">
                    <td className="px-3 py-2">{t.number}. {t.name}</td>
                    <td className="px-3 py-2">{t.size}</td>
                    <td className="px-3 py-2">
                      <ActionForm action={assignWorkspaceAction} hidden={{ eventId: id, teamId: t.id }} submitLabel="Ata" variant="secondary" className="flex items-end gap-2 space-y-0">
                        <select name="workspaceId" defaultValue={t.workspaceId ?? ""} aria-label={`${t.name} çalışma alanı`} className={`${inputClass} w-44`}>
                          <option value="">—</option>
                          {o.workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                        </select>
                      </ActionForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Yemek ve ikram planı</h2>
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {o.catering.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
              <div>
                <p className="font-medium">{formatDateTime(c.servedAt)} · {c.meal}</p>
                <p className="text-xs text-muted">{c.headcount} kişi · {formatMoney(c.estimatedCost)}{c.supplier ? ` · ${c.supplier}` : ""}{c.description ? ` · ${c.description}` : ""}</p>
              </div>
              <ActionForm action={deleteCateringAction} hidden={{ eventId: id, planId: c.id }} submitLabel="Sil" variant="danger" confirmText="Plan silinsin mi?" className="space-y-0" />
            </li>
          ))}
          {o.catering.length === 0 && <li className="px-4 py-3 text-sm text-muted">Plan yok.</li>}
        </ul>
        <ActionForm action={saveCateringAction} hidden={{ eventId: id }} submitLabel="Plan ekle" successText="Eklendi." className={`${cardClass} max-w-2xl`}>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block text-sm">Zaman<input type="datetime-local" name="servedAt" required className={inputClass} /></label>
            <label className="block text-sm">Öğün<input name="meal" required maxLength={60} placeholder="Öğle yemeği" className={inputClass} /></label>
            <label className="block text-sm">Kişi sayısı<input name="headcount" type="number" min={0} defaultValue={o.headcount} required className={inputClass} /></label>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block text-sm">Tahmini maliyet (TL)<input name="estimatedCost" type="number" min={0} step="0.01" className={inputClass} /></label>
            <label className="block text-sm">Tedarikçi<input name="supplier" maxLength={120} className={inputClass} /></label>
            <label className="block text-sm">Açıklama<input name="description" maxLength={300} className={inputClass} /></label>
          </div>
          <p className="text-xs text-muted">Önerilen kişi sayısı aktif katılımcı ve görevli sayısıdır ({o.headcount}).</p>
        </ActionForm>
      </section>
    </div>
  );
}
