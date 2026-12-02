import type { Metadata } from "next";
import { AdminHeader } from "@/components/admin/admin-header";
import { RequireAuth } from "@/components/auth/require-auth";

export const metadata: Metadata = { title: "Moradores | EntryFace" };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <div className="flex min-h-svh flex-col">
        <AdminHeader />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </RequireAuth>
  );
}
