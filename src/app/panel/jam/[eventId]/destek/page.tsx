import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { listSupportRequests } from "@/server/modules/jam/workspace.service";
import { formatDateTime } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { replySupportAction, setSupportStatusAction } from "../../actions";
import { cardClass, inputClass, SUPPORT_LABELS, SUPPORT_STYLES } from "../../labels";

export const metadata: Metadata = { title: "Destek talepleri" };

type Props = { params: Promise<{ eventId: string }>; searchParams: Promise<{ durum?: string }> };

export default async function SupportQueuePage({ params, searchParams }: Props) {
  const { eventId } = await params;
  const { durum } = await searchParams;
  const actor = await getActor((await requirePageSession()).user);
  const requests = await orNotFound(listSupportRequests(actor, eventId, durum));
  const base = `/panel/jam/${eventId}/destek`;
  const filters = [{ v: "", l: "Tümü" }, ...Object.entries(SUPPORT_LABELS).map(([v, l]) => ({ v, l }))];

  return (
    <div className="space-y-4">
      <nav aria-label="Durum filtresi" className="flex flex-wrap gap-2 text-sm">
        {filters.map((f) => (
          <Link key={f.v} href={f.v ? `${base}?durum=${f.v}` : base} aria-current={(durum ?? "") === f.v ? "page" : undefined} className={`rounded-full border px-3 py-1 ${(durum ?? "") === f.v ? "border-brand text-brand" : "border-border"}`}>
            {f.l}
          </Link>
        ))}
      </nav>
      <ul className="space-y-3">
        {requests.map((r) => (
          <li key={r.id} className={`${cardClass} space-y-2 text-sm`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="flex flex-wrap items-center gap-2">
                  <strong>{r.title}</strong>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${SUPPORT_STYLES[r.status]}`}>{SUPPORT_LABELS[r.status]}</span>
                </p>
                <p className="text-xs text-muted">
                  <Link href={`/panel/jam/${eventId}/takim?ekip=${r.team.id}`} className="underline">{r.team.name}</Link> · {r.createdBy?.fullName ?? "Silinmiş kullanıcı"} · {formatDateTime(r.createdAt)}
                  {r.assignedTo && ` · İlgilenen: ${r.assignedTo.fullName}`}
                  {r.resolvedAt && ` · Çözüldü: ${formatDateTime(r.resolvedAt)}`}
                </p>
              </div>
              <ActionForm action={setSupportStatusAction} hidden={{ eventId, requestId: r.id }} submitLabel="Durumu kaydet" variant="secondary" className="flex items-center gap-2 space-y-0">
                <select name="status" defaultValue={r.status} className="rounded-md border border-border bg-surface px-2 py-1 text-sm" aria-label="Durum">
                  {Object.entries(SUPPORT_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </ActionForm>
            </div>
            <p className="whitespace-pre-line">{r.body}</p>
            {r.messages.map((m) => (
              <p key={m.id} className="ml-3 border-l-2 border-border pl-2">
                <span className="text-xs text-muted">{m.author?.fullName ?? "Silinmiş kullanıcı"} · {formatDateTime(m.createdAt)}</span>
                <br />
                {m.body}
              </p>
            ))}
            {r.status !== "RESOLVED" && (
              <ActionForm action={replySupportAction} hidden={{ eventId, requestId: r.id }} submitLabel="Yanıtla">
                <textarea name="body" required rows={2} maxLength={4000} className={inputClass} aria-label="Yanıt" />
              </ActionForm>
            )}
          </li>
        ))}
        {requests.length === 0 && <li className="text-sm text-muted">Talep yok.</li>}
      </ul>
    </div>
  );
}
