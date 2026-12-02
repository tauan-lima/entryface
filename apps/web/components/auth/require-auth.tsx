"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/lib/session";

/**
 * Proteção de rota no cliente: sem sessão administrativa, manda para o login.
 * A proteção real dos dados está na API (as rotas de moradores exigem JWT).
 */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/admin/login");
  }, [status, router]);

  if (status !== "authenticated") {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-6" aria-busy="true">
        <span className="sr-only">Carregando...</span>
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return children;
}
