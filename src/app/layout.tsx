import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentSession } from "@/server/auth/session";
import { logoutAction } from "./giris/actions";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "BAÜN Game Jam", template: "%s · BAÜN Game Jam" },
  description: "Balıkesir Üniversitesi Oyun Geliştirme Kampı ve Game Jam yönetim platformu",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await getCurrentSession();

  return (
    <html lang="tr">
      <body className="min-h-screen antialiased">
        <a href="#icerik" className="sr-only focus:not-sr-only focus:absolute focus:p-2">
          İçeriğe geç
        </a>
        <header className="border-b border-border bg-surface">
          <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3" aria-label="Ana menü">
            <Link href="/" className="font-semibold tracking-tight">
              BAÜN <span className="text-brand">Game Jam</span>
            </Link>
            <div className="flex items-center gap-4 text-sm">
              <Link href="/" className="hover:text-brand">Etkinlikler</Link>
              {session ? (
                <>
                  <Link href="/panel" className="hover:text-brand">Panel</Link>
                  <span className="hidden text-muted sm:inline">{session.user.fullName}</span>
                  <form action={logoutAction}>
                    <button type="submit" className="rounded-md border border-border px-3 py-1.5 hover:border-brand">
                      Çıkış
                    </button>
                  </form>
                </>
              ) : (
                <Link href="/giris" className="rounded-md bg-brand px-3 py-1.5 font-medium text-brand-contrast">
                  Giriş
                </Link>
              )}
            </div>
          </nav>
        </header>
        <main id="icerik" className="mx-auto max-w-6xl px-4 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
