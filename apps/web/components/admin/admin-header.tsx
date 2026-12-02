"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOutIcon, MonitorIcon, ScanFaceIcon } from "lucide-react";
import { toast } from "sonner";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/session";

export function AdminHeader() {
  const { signOut } = useSession();
  const router = useRouter();

  function logout() {
    signOut();
    toast.info("Você saiu da portaria.");
    router.replace("/admin/login");
  }

  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/admin" className="flex items-center gap-2 font-semibold">
          <ScanFaceIcon className="size-5" aria-hidden />
          EntryFace
        </Link>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/">
              <MonitorIcon aria-hidden />
              Tela da cancela
            </Link>
          </Button>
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
