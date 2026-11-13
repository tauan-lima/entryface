import type { Metadata } from "next";
import { AdminLoginForm } from "./admin-login-form";

export const metadata: Metadata = { title: "Recepção | EntryFace" };

export default function AdminLoginPage() {
  return <AdminLoginForm />;
}
