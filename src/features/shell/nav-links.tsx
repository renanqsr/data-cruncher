"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLinks({ items, label }: { items: Array<{ href: string; label: string }>; label: string }) {
  const path = usePathname();
  const active = (href: string) => (href === "/app" ? path === "/app" || path.startsWith("/app/questions") : path.startsWith(href));
  return (
    <nav aria-label={label} className="flex gap-5">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={active(item.href) ? "page" : undefined}
          className={active(item.href) ? "underline decoration-accent decoration-2 underline-offset-[6px]" : "text-muted hover:text-ink"}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
