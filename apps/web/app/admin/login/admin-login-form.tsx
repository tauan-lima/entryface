"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2Icon, LockIcon, TriangleAlertIcon } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { RedirectIfAuthenticated } from "@/components/auth/redirect-if-authenticated";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminApi, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";

function lockMessage(seconds?: number) {
  const minutes = Math.max(1, Math.ceil((seconds ?? 60) / 60));
  return `Tente novamente em ${minutes} minuto${minutes > 1 ? "s" : ""}.`;
}

export function AdminLoginForm() {
  const router = useRouter();
  const { signIn } = useSession();
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ title: string; message?: string; locked?: boolean } | null>(
    null,
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!password) {
      setError({ title: "Informe a senha" });
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      signIn(await adminApi.login(password));
      router.replace("/admin");
    } catch (err) {
      setPassword("");
      if (!(err instanceof ApiError)) throw err;
      if (err.status === 429) {
        setError({ title: err.message, message: lockMessage(err.retryAfterSeconds), locked: true });
      } else {
        setError({ title: err.message });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Portaria"
      description="Entre com a senha da portaria para cadastrar e editar moradores."
      footer={
        <Link href="/" className="font-medium text-foreground underline underline-offset-4">
          Voltar para a cancela
        </Link>
      }
    >
      <RedirectIfAuthenticated />
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        {error && (
          <Alert variant="destructive">
            {error.locked ? <LockIcon aria-hidden /> : <TriangleAlertIcon aria-hidden />}
            <AlertTitle>{error.title}</AlertTitle>
            {error.message && <AlertDescription>{error.message}</AlertDescription>}
          </Alert>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor="password">Senha</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <Button type="submit" size="lg" disabled={submitting}>
          {submitting && <Loader2Icon className="animate-spin" aria-hidden />}
          Entrar
        </Button>
      </form>
    </AuthShell>
  );
}
