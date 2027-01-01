import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth/session";
import { safeRedirectPath } from "@/lib/format";
import { DEMO_ACCOUNTS, isDemoLoginEnabled } from "@/server/modules/auth/demo-login";
import { DemoLogin } from "./demo-login";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Giriş" };

type Props = { searchParams: Promise<{ next?: string; sifre?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  if (await getCurrentSession()) redirect("/panel");
  const { next, sifre } = await searchParams;

  return (
    <div className="mx-auto max-w-sm space-y-6 rounded-xl border border-border bg-surface p-6">
      <div>
        <h1 className="text-xl font-semibold">Giriş yap</h1>
        <p className="text-sm text-muted">Organizatör, eğitmen, jüri ve katılımcılar için.</p>
      </div>
      {sifre === "yenilendi" && (
        <p role="status" className="rounded-md bg-brand/10 p-3 text-sm">Şifreniz yenilendi. Yeni şifrenizle giriş yapın.</p>
      )}
      <LoginForm next={safeRedirectPath(next)} />
      <Link href="/sifremi-unuttum" className="block text-center text-sm text-muted hover:text-brand">Şifremi unuttum</Link>
      {isDemoLoginEnabled() && (
        <DemoLogin accounts={Object.entries(DEMO_ACCOUNTS).map(([role, a]) => ({ role, label: a.label, hint: a.hint }))} />
      )}
    </div>
  );
}
