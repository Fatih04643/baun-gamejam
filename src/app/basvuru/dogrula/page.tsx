import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { verifyEmailAction } from "./actions";

export const metadata: Metadata = { title: "E-posta doğrulama", robots: { index: false } };

type Props = { searchParams: Promise<{ token?: string }> };

export default async function VerifyPage({ searchParams }: Props) {
  const { token } = await searchParams;

  return (
    <div className="mx-auto max-w-md space-y-4 rounded-xl border border-border bg-surface p-6">
      <h1 className="text-xl font-semibold">E-posta doğrulama</h1>
      {token ? (
        <>
          <p className="text-sm text-muted">Başvuru formuna geçmek için e-posta adresinizi doğrulayın.</p>
          <ActionForm
            action={verifyEmailAction}
            hidden={{ token }}
            submitLabel="E-postamı doğrula ve devam et"
            pendingLabel="Doğrulanıyor…"
          />
        </>
      ) : (
        <p className="text-sm text-danger">Bağlantı eksik veya hatalı.</p>
      )}
    </div>
  );
}
