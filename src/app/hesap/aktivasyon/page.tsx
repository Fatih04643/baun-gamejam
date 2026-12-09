import type { Metadata } from "next";
import { SetPasswordForm } from "@/components/set-password-form";
import { activateAccountAction } from "@/app/giris/actions";

export const metadata: Metadata = { title: "Hesap aktivasyonu", robots: { index: false } };

type Props = { searchParams: Promise<{ token?: string }> };

export default async function ActivationPage({ searchParams }: Props) {
  const { token } = await searchParams;
  return (
    <div className="mx-auto max-w-sm space-y-6 rounded-xl border border-border bg-surface p-6">
      <div>
        <h1 className="text-xl font-semibold">Hesabınızı etkinleştirin</h1>
        <p className="text-sm text-muted">Kabul edildiniz! Giriş için bir şifre belirleyin. Bu bağlantı tek kullanımlıktır.</p>
      </div>
      {token ? (
        <SetPasswordForm token={token} action={activateAccountAction} submitLabel="Şifremi belirle ve giriş yap" />
      ) : (
        <p className="text-sm text-danger">Bağlantı eksik veya hatalı.</p>
      )}
    </div>
  );
}
