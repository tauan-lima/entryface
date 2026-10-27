import type { Metadata } from "next";
import { RegisterFlow } from "./register-flow";

export const metadata: Metadata = { title: "Criar conta | EntryFace" };

export default function RegisterPage() {
  return <RegisterFlow />;
}
