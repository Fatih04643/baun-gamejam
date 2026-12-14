import type { Metadata } from "next";
import Link from "next/link";
import { confirmVote } from "@/server/modules/jam/voting.service";
import { toPublicError } from "@/server/errors";

export const metadata: Metadata = { title: "Oy onayı", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * Oy onayı. Bağlantı tek kullanımlıktır; aynı e-postanın ikinci onayı veritabanı kısıtıyla reddedilir.
 * (GET ile durum değiştirmek normalde kaçınılır; burada token tek kullanımlık ve tahmin edilemez olduğu için
 *  e-posta tarayıcı önizlemeleri yalnızca kendi oyunu onaylayabilir — başka bir işlem tetiklenemez.)
 */
export default async function ConfirmVotePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  let result: { ok: true; title: string; slug: string } | { ok: false; message: string };
  try {
    const vote = await confirmVote(token ?? "");
    result = { ok: true, title: vote.gameTitle, slug: vote.gameSlug };
  } catch (error) {
    result = { ok: false, message: toPublicError(error).message };
  }

  return (
    <div className="mx-auto max-w-md space-y-4 rounded-xl border border-border bg-surface p-6 text-center">
      {result.ok ? (
        <>
          <h1 className="text-2xl font-semibold">Oyunuz sayıldı</h1>
          <p>“{result.title}” için verdiğiniz oy onaylandı. Teşekkürler!</p>
          <Link href={`/oyun/${result.slug}`} className="text-brand underline">Oyun sayfasına dön</Link>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-semibold">Oy onaylanamadı</h1>
          <p className="text-danger">{result.message}</p>
        </>
      )}
    </div>
  );
}
