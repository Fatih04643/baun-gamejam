import type { Metadata } from "next";
import { SetPasswordForm } from "@/components/set-password-form";
import { resetPasswordAction } from "@/app/giris/actions";

export const metadata: Metadata = { title: "Şifre sıfırlama", robots: { index: false } };

type Props = { searchParams: Promise<{ token?: string }> };

export default async function ResetPasswordPage({ searchParams }: Props) {
  const { token } = await searchParams;
  return (
    <div className="mx-auto max-w-sm space-y-6 rounded-xl border border-border bg-surface p-6">
      <h1 className="text-xl font-semibold">Yeni şifre belirleyin</h1>
      {token ? (
        <SetPasswordForm token={token} action={resetPasswordAction} submitLabel="Şifreyi sıfırla" />
      ) : (
        <p className="text-sm text-danger">Bağlantı eksik veya hatalı.</p>
      )}
    </div>
  );
}
