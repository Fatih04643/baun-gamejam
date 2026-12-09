import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth/session";
import { ChangePasswordForm } from "./change-password-form";

export const metadata: Metadata = { title: "Şifre değiştir" };

type Props = { searchParams: Promise<{ zorunlu?: string }> };

export default async function ChangePasswordPage({ searchParams }: Props) {
  const session = await getCurrentSession();
  if (!session) redirect("/giris?next=/hesap/sifre");
  const { zorunlu } = await searchParams;

  return (
    <div className="mx-auto max-w-sm space-y-6 rounded-xl border border-border bg-surface p-6">
      <div>
        <h1 className="text-xl font-semibold">Şifre değiştir</h1>
        {(zorunlu || session.user.mustChangePassword) && (
          <p className="mt-2 rounded-md bg-brand/10 p-3 text-sm">
            Geçici şifreyle giriş yaptınız. Devam etmek için yeni bir şifre belirleyin.
          </p>
        )}
      </div>
      <ChangePasswordForm />
    </div>
  );
}
