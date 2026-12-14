"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "basvurular", label: "Başvurular" },
  { href: "secim", label: "Sıralama ve seçim" },
  { href: "davetler", label: "Davetler" },
  { href: "kriterler", label: "Kriterler" },
  { href: "egitimler", label: "Eğitimler" },
  { href: "devam", label: "Devam" },
  { href: "ucretler", label: "Eğitmen ücretleri" },
  { href: "uyeler", label: "Üyeler" },
  { href: "takimlar", label: "Takımlar" },
  { href: "gamejam", label: "Game Jam" },
  { href: "juri", label: "Jüri ve sonuçlar" },
  { href: "duyurular", label: "Duyurular" },
  { href: "medya", label: "Medya" },
  { href: "belgeler", label: "Belgeler" },
  { href: "butce", label: "Sponsor ve bütçe" },
  { href: "organizasyon", label: "Organizasyon" },
  { href: "raporlar", label: "Raporlar" },
  { href: "epostalar", label: "E-postalar" },
];

export function EventTabs({ eventId }: { eventId: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Etkinlik yönetimi" className="flex gap-1 overflow-x-auto border-b border-border">
      {TABS.map((tab) => {
        const href = `/panel/etkinlik/${eventId}/${tab.href}`;
        const active = pathname.startsWith(href);
        return (
          <Link
            key={tab.href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${active ? "border-brand font-medium text-brand" : "border-transparent text-muted hover:text-text"}`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
