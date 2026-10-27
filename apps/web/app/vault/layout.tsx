import type { Metadata } from "next";
import { RequireAuth } from "@/components/auth/require-auth";
import { VaultHeader } from "@/components/vault/vault-header";

export const metadata: Metadata = { title: "Meu cofre | EntryFace" };

export default function VaultLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <div className="flex min-h-svh flex-col">
        <VaultHeader />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </RequireAuth>
  );
}
