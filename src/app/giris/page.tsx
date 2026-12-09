import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth/session";
import { safeRedirectPath } from "@/lib/format";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Giriş" };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  if (await getCurrentSession()) redirect("/panel");
  const { next } = await searchParams;

  return (
    <div className="mx-auto max-w-sm space-y-6 rounded-xl border border-border bg-surface p-6">
      <div>
        <h1 className="text-xl font-semibold">Giriş yap</h1>
        <p className="text-sm text-muted">Organizatör, eğitmen, jüri ve katılımcılar için.</p>
      </div>
      <LoginForm next={safeRedirectPath(next)} />
    </div>
  );
}
