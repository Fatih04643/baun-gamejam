import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth/session";
import { CheckInForm } from "./check-in-form";

export const metadata: Metadata = { title: "Yoklama", robots: { index: false } };

type Props = { searchParams: Promise<{ k?: string }> };

/**
 * QR okutulunca açılan sayfa. GET isteği hiçbir şey kaydetmez (bağlantı önizleyicileri yoklama veremez);
 * yoklama, giriş yapmış katılımcının butona basmasıyla POST olarak alınır.
 */
export default async function CheckInPage({ searchParams }: Props) {
  const { k } = await searchParams;
  const code = typeof k === "string" && k.length <= 100 ? k : "";
  const session = await getCurrentSession();
  if (!session) redirect(`/giris?next=${encodeURIComponent(`/yoklama?k=${code}`)}`);

  return (
    <div className="mx-auto max-w-sm space-y-4 py-8 text-center">
      <h1 className="text-2xl font-semibold">Eğitim yoklaması</h1>
      {code ? (
        <>
          <p className="text-muted">Merhaba {session.user.fullName}. Yoklamanızı vermek için butona basın.</p>
          <CheckInForm code={code} />
        </>
      ) : (
        <p role="alert" className="text-danger">QR kodu okunamadı. Ekrandaki kodu tekrar okutun.</p>
      )}
    </div>
  );
}
