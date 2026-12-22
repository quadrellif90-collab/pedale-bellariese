"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

/**
 * Collegamento di navigazione che sa dove si trova:
 * aggiunge aria-current="page" (e l'eventuale classe attiva) quando
 * il percorso corrente corrisponde alla destinazione.
 * `exact` per le radici di sezione (/area, /gestione), altrimenti
 * vale anche per le sottopagine.
 */
export function NavLink({
  href,
  exact = false,
  className,
  activeClassName,
  onClick,
  children,
}: {
  href: string;
  exact?: boolean;
  className?: string;
  activeClassName?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  const pathname = usePathname() || "";
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cx(className, active && activeClassName)}
    >
      {children}
    </Link>
  );
}
