import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getTeamsOverview } from "@/server/modules/jam/teams.service";
import { getCreativeStatus } from "@/server/modules/jam/creative.service";
import { formatDateTime } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import {
  applyFormationAction,
  assignToTeamAction,
  discardFormationAction,
  previewFormationAction,
  removeFromTeamAction,
} from "@/app/panel/jam/actions";
import { cardClass, CATEGORY_LABELS, CHANGE_LABELS, FORMATION_LABELS, inputClass } from "@/app/panel/jam/labels";

export const metadata: Metadata = { title: "Takımlar" };

type ProposalView = { teams: Array<{ number: number; members: Array<{ userId: string; category: "PROGRAMMER" | "DESIGNER"; fullName: string }> }>; warnings: string[] };

export default async function TeamsManagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const [data, creative] = await Promise.all([orNotFound(getTeamsOverview(actor, id)), orNotFound(getCreativeStatus(actor, id))]);
  const proposal = data.preview?.proposal as ProposalView | undefined;
  const allPeople = [...data.teams.flatMap((t) => t.members.map((m) => ({ userId: m.userId, fullName: m.user.fullName, team: t.name }))), ...data.unassigned.map((u) => ({ userId: u.userId, fullName: u.fullName, team: "Takımsız" }))];
  const needed = { p: data.config.teamCount * data.config.programmersPerTeam, d: data.config.teamCount * data.config.designersPerTeam };

  return (
    <div className="space-y-6">
      <section className={`${cardClass} space-y-3`} aria-labelledby="olustur">
        <h2 id="olustur" className="text-lg font-semibold">Takım oluşturma</h2>
        <p className="text-sm">
          Aktif katılımcı: <strong>{data.counts.programmers}</strong> programcı, <strong>{data.counts.designers}</strong> tasarımcı.
          Mevcut ayarla gereken: {needed.p} programcı, {needed.d} tasarımcı.
        </p>
        <ActionForm action={previewFormationAction} hidden={{ eventId: id }} submitLabel={proposal ? "Yeniden üret" : "Ön izleme oluştur"} className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <label className="block text-sm">Takım sayısı<input type="number" name="teamCount" min={1} max={100} defaultValue={data.config.teamCount} className={inputClass} /></label>
          <label className="block text-sm">Takım başına programcı<input type="number" name="programmersPerTeam" min={0} max={10} defaultValue={data.config.programmersPerTeam} className={inputClass} /></label>
          <label className="block text-sm">Takım başına tasarımcı<input type="number" name="designersPerTeam" min={0} max={10} defaultValue={data.config.designersPerTeam} className={inputClass} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="distributeExtras" defaultChecked={data.config.distributeExtras} /> Artan kişileri dağıt</label>
        </ActionForm>
        <p className="text-xs text-muted">Dağıtım dengeli ve rastgeledir; kurallar karşılanamıyorsa (ör. yetersiz tasarımcı) takım üretilmez. Game Jam başladıktan sonra yeniden oluşturma kapanır; yalnızca gerekçeli manuel değişiklik yapılabilir.</p>
      </section>

      {proposal && data.preview && (
        <section className={`${cardClass} space-y-3 border-brand`} aria-labelledby="onizleme">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="onizleme" className="text-lg font-semibold">Ön izleme ({formatDateTime(data.preview.createdAt)})</h2>
            <div className="flex gap-2">
              <ActionForm action={applyFormationAction} hidden={{ eventId: id, formationId: data.preview.id }} submitLabel="Uygula ve bildir" confirmText={data.teams.length ? "Mevcut takımlar pasifleşecek ve yeni takımlar oluşacak. Katılımcılara e-posta gidecek. Devam edilsin mi?" : "Takımlar oluşturulsun ve katılımcılara bildirilsin mi?"} className="space-y-0" />
              <ActionForm action={discardFormationAction} hidden={{ eventId: id, formationId: data.preview.id }} submitLabel="Vazgeç" variant="secondary" className="space-y-0" />
            </div>
          </div>
          {proposal.warnings.length > 0 && <ul className="list-inside list-disc text-sm text-amber-700 dark:text-amber-300">{proposal.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {proposal.teams.map((t) => (
              <li key={t.number} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium">Takım {t.number}</p>
                <ul>{t.members.map((m) => <li key={m.userId}>{m.fullName} <span className="text-xs text-muted">{CATEGORY_LABELS[m.category]}</span></li>)}</ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3" aria-labelledby="takimlar">
        <h2 id="takimlar" className="text-lg font-semibold">Takımlar ({data.teams.length})</h2>
        <ul className="grid gap-3 md:grid-cols-2">
          {data.teams.map((t) => (
            <li key={t.id} className={`${cardClass} space-y-2 text-sm`}>
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium">{t.name}</p>
                <Link href={`/panel/jam/${id}/takim?ekip=${t.id}`} className="text-brand underline">Çalışma alanı</Link>
              </div>
              {t.issues.length > 0 && <p className="text-amber-700 dark:text-amber-300">⚠ {t.issues.join(", ")}</p>}
              <ul>
                {t.members.map((m) => <li key={m.userId}>{m.user.fullName} <span className="text-xs text-muted">{CATEGORY_LABELS[m.category]}{m.roleTitle && ` · ${m.roleTitle}`}</span></li>)}
              </ul>
            </li>
          ))}
        </ul>
        {data.unassigned.length > 0 && (
          <p className="text-sm text-amber-700 dark:text-amber-300">Takımsız katılımcı: {data.unassigned.map((u) => u.fullName).join(", ")}</p>
        )}
      </section>

      {data.teams.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <ActionForm action={assignToTeamAction} hidden={{ eventId: id }} submitLabel="Takıma ekle / taşı" successText="Güncellendi." className={cardClass}>
            <p className="font-medium">Manuel değişiklik</p>
            <label className="block text-sm">Katılımcı
              <select name="userId" required className={inputClass}>
                {allPeople.map((p) => <option key={p.userId} value={p.userId}>{p.fullName} ({p.team})</option>)}
              </select>
            </label>
            <label className="block text-sm">Hedef takım
              <select name="teamId" required className={inputClass}>
                {data.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className="block text-sm">Gerekçe<input name="reason" required minLength={5} maxLength={500} className={inputClass} /></label>
          </ActionForm>
          <ActionForm action={removeFromTeamAction} hidden={{ eventId: id }} submitLabel="Çıkar" variant="danger" confirmText="Katılımcı takımdan çıkarılsın mı? “Etkinlikten ayrıldı” seçiliyse tüm katılımcı yetkileri de sona erer." successText="Güncellendi." className={cardClass}>
            <p className="font-medium">Takımdan çıkarma / ayrılma</p>
            <label className="block text-sm">Katılımcı
              <select name="userId" required className={inputClass}>
                {allPeople.filter((p) => p.team !== "Takımsız").map((p) => <option key={p.userId} value={p.userId}>{p.fullName} ({p.team})</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="leaveEvent" /> Etkinlikten ayrıldı (katılımcı yetkileri kaldırılır)</label>
            <label className="block text-sm">Gerekçe<input name="reason" required minLength={5} maxLength={500} className={inputClass} /></label>
          </ActionForm>
        </div>
      )}

      <section className={`${cardClass} space-y-2`} aria-labelledby="girdiler">
        <h2 id="girdiler" className="text-lg font-semibold">Yaratıcı girdi takibi</h2>
        <p className="text-sm">
          İstenen: {creative.config.conceptCount} kavram, {creative.config.colorCount} renk, {creative.config.sentenceCount} cümle ·
          Eksik girdisi olan: <strong className={creative.incomplete ? "text-danger" : "text-brand"}>{creative.incomplete}</strong> / {creative.rows.length}
        </p>
        <ul className="grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {creative.rows.map((r) => (
            <li key={r.userId} className={r.missing ? "text-danger" : ""}>{r.fullName}: {r.missing ? `${r.missing} eksik` : "tamam"}</li>
          ))}
        </ul>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={`${cardClass} space-y-2`} aria-labelledby="degisiklik">
          <h2 id="degisiklik" className="text-lg font-semibold">Değişiklik geçmişi</h2>
          <ul className="space-y-1 text-sm">
            {data.changes.map((c) => (
              <li key={c.id}>
                <strong>{c.user.fullName}</strong> — {CHANGE_LABELS[c.action]}
                {c.fromTeam && ` · ${c.fromTeam}`}{c.toTeam && ` → ${c.toTeam}`}
                <span className="block text-xs text-muted">{c.reason} · {c.actor?.fullName ?? "sistem"} · {formatDateTime(c.createdAt)}</span>
              </li>
            ))}
            {data.changes.length === 0 && <li className="text-muted">Değişiklik yok.</li>}
          </ul>
        </section>
        <section className={`${cardClass} space-y-2`} aria-labelledby="gecmis">
          <h2 id="gecmis" className="text-lg font-semibold">Oluşturma geçmişi</h2>
          <ul className="space-y-1 text-sm">
            {data.formations.map((f) => (
              <li key={f.id}>
                {FORMATION_LABELS[f.status]} · {formatDateTime(f.createdAt)} · {f.createdBy?.fullName ?? "—"}
                <span className="block font-mono text-xs text-muted">tohum {f.seed.slice(0, 12)}… · {JSON.stringify(f.config)}</span>
              </li>
            ))}
            {data.formations.length === 0 && <li className="text-muted">Henüz yok.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
