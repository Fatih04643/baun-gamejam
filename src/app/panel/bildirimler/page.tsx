import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { listMyNotifications } from "@/server/modules/notifications/notifications.service";
import { formatDateTime, safeRedirectPath } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { markReadAction } from "@/app/panel/_actions/notifications";

export const metadata: Metadata = { title: "Bildirimler" };

/** Uygulama içi bildirimler: okunma durumu, sayfalama, yalnızca okunmamışlar filtresi. */
export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const actor = await getActor((await requirePageSession()).user);
  const unreadOnly = sp.filtre === "okunmamis";
  const data = await listMyNotifications(actor, { page: Number(sp.sayfa) || 1, unreadOnly });
  const qs = (page: number) => `?${new URLSearchParams({ ...(unreadOnly ? { filtre: "okunmamis" } : {}), sayfa: String(page) })}`;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Bildirimler</h1>
          <p className="text-sm text-muted">{data.unread} okunmamış</p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <Link href="/panel/bildirimler" aria-current={!unreadOnly ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${!unreadOnly ? "bg-brand/15 text-brand" : "hover:text-brand"}`}>Tümü</Link>
          <Link href="/panel/bildirimler?filtre=okunmamis" aria-current={unreadOnly ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${unreadOnly ? "bg-brand/15 text-brand" : "hover:text-brand"}`}>Okunmamış</Link>
          {data.unread > 0 && <ActionForm action={markReadAction} hidden={{ target: "all" }} submitLabel="Tümünü okundu işaretle" variant="secondary" className="space-y-0" />}
        </div>
      </div>

      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
        {data.items.map((n) => (
          <li key={n.id} className={`flex flex-wrap items-start justify-between gap-3 px-4 py-3 ${n.readAt ? "" : "bg-brand/5"}`}>
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {!n.readAt && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-brand" aria-label="okunmamış" />}
                {n.link ? <Link href={safeRedirectPath(n.link)} className="hover:text-brand">{n.title}</Link> : n.title}
              </p>
              {n.body && <p className="whitespace-pre-line text-sm text-muted">{n.body}</p>}
              <p className="text-xs text-muted">{n.event?.name ? `${n.event.name} · ` : ""}{formatDateTime(n.createdAt)}</p>
            </div>
            {!n.readAt && <ActionForm action={markReadAction} hidden={{ target: n.id }} submitLabel="Okundu" variant="secondary" className="space-y-0" />}
          </li>
        ))}
        {data.items.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">Bildirim yok.</li>}
      </ul>

      {data.pageCount > 1 && (
        <nav aria-label="Sayfalar" className="flex justify-center gap-2 text-sm">
          {data.page > 1 && <Link href={qs(data.page - 1)} className="rounded-md border border-border px-3 py-1.5">← Önceki</Link>}
          <span className="px-3 py-1.5 text-muted">{data.page} / {data.pageCount}</span>
          {data.page < data.pageCount && <Link href={qs(data.page + 1)} className="rounded-md border border-border px-3 py-1.5">Sonraki →</Link>}
        </nav>
      )}
    </div>
  );
}
