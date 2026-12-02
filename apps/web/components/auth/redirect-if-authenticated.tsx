"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";

/** O login não faz sentido com sessão ativa: manda direto para o cadastro de moradores. */
export function RedirectIfAuthenticated() {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated") router.replace("/admin");
  }, [status, router]);

  return null;
}
