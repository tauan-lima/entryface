"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOutIcon, ShieldCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/session";

export function VaultHeader() {
  const { user, signOut } = useSession();
  const router = useRouter();

  function logout() {
    signOut();
    toast.info("Você saiu do cofre.");
    router.replace("/login");
  }

  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/vault" className="flex items-center gap-2 font-semibold">
          <ShieldCheckIcon className="size-5" aria-hidden />
          EntryFace
        </Link>
        <div className="flex items-center gap-2">
          <span className="hidden text-sm text-muted-foreground sm:inline">{user?.name}</span>
          <ThemeToggle />
          <Button variant="outline" size="sm" onClick={logout}>
            <LogOutIcon aria-hidden />
            Sair
          </Button>
        </div>
      </div>
    </header>
  );
}
