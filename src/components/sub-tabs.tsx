"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Sayfa içi sekmeler. `exact` sekme yalnızca tam yol eşleşmesinde etkin görünür. */
export function SubTabs({ tabs, label }: { tabs: Array<{ href: string; label: string; exact?: boolean }>; label: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((tab) => {
        const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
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
