import type { Metadata } from "next";
import { db } from "@/server/db";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { assertEventPermission } from "@/server/auth/assert";
import { orNotFound } from "@/server/page-errors";
import { ROLE_LABELS } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { assignMemberAction, removeMemberAction } from "@/app/panel/jam/actions";
import { cardClass, inputClass } from "@/app/panel/jam/labels";

export const metadata: Metadata = { title: "Etkinlik üyeleri" };

async function loadMembers(actor: Awaited<ReturnType<typeof getActor>>, eventId: string) {
  assertEventPermission(actor, eventId, "event.manageMembers");
  return db.eventMember.findMany({
    where: { eventId, isActive: true },
    orderBy: [{ role: "asc" }, { user: { fullName: "asc" } }],
    select: { id: true, role: true, user: { select: { fullName: true, email: true } } },
  });
}

/** Rol atama: organizatör, eğitmen, yardımcı eğitmen ve jüri etkinlik bazında atanır. Katılımcılar kabul süreciyle gelir. */
export default async function MembersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const members = await orNotFound(loadMembers(actor, id));
  const roles = ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY"] as const;

  return (
    <div className="space-y-6">
      <ActionForm action={assignMemberAction} hidden={{ eventId: id }} submitLabel="Rol ata" successText="Atandı." className={`${cardClass} max-w-xl`}>
        <p className="font-medium">Kullanıcıya rol ata</p>
        <label className="block text-sm">Kayıtlı kullanıcının e-postası<input name="email" type="email" required className={inputClass} /></label>
        <label className="block text-sm">Rol
          <select name="role" className={inputClass}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </label>
      </ActionForm>

      {(["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY", "PARTICIPANT"] as const).map((role) => {
        const list = members.filter((m) => m.role === role);
        return (
          <section key={role} className="space-y-2">
            <h2 className="font-semibold">{ROLE_LABELS[role]} <span className="text-sm text-muted">({list.length})</span></h2>
            <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
              {list.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                  <span>{m.user.fullName} <span className="text-muted">· {m.user.email}</span></span>
                  {role !== "PARTICIPANT" && (
                    <ActionForm action={removeMemberAction} hidden={{ eventId: id, memberId: m.id }} submitLabel="Rolü kaldır" variant="danger" confirmText={`${m.user.fullName} kullanıcısının ${ROLE_LABELS[role]} rolü kaldırılsın mı? Yetkileri hemen sona erer.`} className="space-y-0" />
                  )}
                </li>
              ))}
              {list.length === 0 && <li className="px-4 py-2 text-sm text-muted">Yok.</li>}
            </ul>
          </section>
        );
      })}
      <p className="text-xs text-muted">Katılımcılar kabul sürecinden gelir; bir katılımcının ayrılması “Takımlar” sekmesinden gerekçeyle işlenir.</p>
    </div>
  );
}
