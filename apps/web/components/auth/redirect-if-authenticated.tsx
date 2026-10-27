"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";

/** Login e cadastro não fazem sentido com sessão ativa: manda direto para o cofre. */
export function RedirectIfAuthenticated() {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated") router.replace("/vault");
  }, [status, router]);

  return null;
}
