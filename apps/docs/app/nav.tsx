"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const pages = [
  { href: "/", title: "Visão geral" },
  { href: "/primeiros-passos", title: "Primeiros passos" },
  { href: "/arquitetura", title: "Arquitetura" },
  { href: "/referencia-api", title: "Referência da API" },
  { href: "/frontend", title: "Frontend" },
  { href: "/seguranca", title: "Segurança" },
  { href: "/historico", title: "Histórico de construção" },
] as const;

export function Nav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Documentação">
      <ul className="nav-list">
        {pages.map(({ href, title }) => (
          <li key={href}>
            <Link
              href={href}
              className="nav-link"
              aria-current={pathname === href ? "page" : undefined}
            >
              {title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
