import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { listJuryGames } from "@/server/modules/jam/jury.service";
import { formatDateTime } from "@/lib/format";
import { cardClass } from "../../labels";

export const metadata: Metadata = { title: "Jüri değerlendirmesi" };

export default async function JuryListPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const data = await orNotFound(listJuryGames(actor, eventId));
  const done = data.games.filter((g) => g.status === "SUBMITTED").length;

  return (
    <div className="space-y-4">
      <div className={`${cardClass} text-sm`}>
        {data.resultsPublished ? (
          <p>Sonuçlar açıklandı; değerlendirme kapandı.</p>
        ) : data.open ? (
          <p>Değerlendirme açık. Gönderdiğiniz değerlendirmeler kilitlenir; diğer jüri üyelerinin puanlarını göremezsiniz.</p>
        ) : (
          <p>Değerlendirme teslim süresi bittikten sonra açılacak{data.endsAt && ` (${formatDateTime(data.endsAt)})`}.</p>
        )}
        <p className="mt-1">Tamamlanan: <strong>{done}/{data.games.length}</strong></p>
      </div>
      <ul className="grid gap-3 md:grid-cols-2">
        {data.games.map((g) => (
          <li key={g.id} className={`${cardClass} flex items-center justify-between gap-3`}>
            <div>
              <p className="font-medium">{g.title}</p>
              <p className="text-xs text-muted">{g.teamName}{g.genre && ` · ${g.genre}`}</p>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <span className={g.status === "SUBMITTED" ? "text-brand" : g.status === "DRAFT" ? "text-amber-600" : "text-danger"}>
                {g.status === "SUBMITTED" ? "Gönderildi" : g.status === "DRAFT" ? "Taslak" : "Bekliyor"}
              </span>
              <Link href={`/panel/jam/${eventId}/juri/${g.id}`} className="text-brand underline">{g.status === "SUBMITTED" ? "Görüntüle" : "Değerlendir"}</Link>
            </div>
          </li>
        ))}
        {data.games.length === 0 && <li className="text-sm text-muted">Değerlendirilecek oyun yok.</li>}
      </ul>
    </div>
  );
}
