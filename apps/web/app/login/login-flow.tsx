"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  KeyRoundIcon,
  Loader2Icon,
  LockIcon,
  ScanFaceIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/auth-shell";
import { PinInput } from "@/components/auth/pin-input";
import { RedirectIfAuthenticated } from "@/components/auth/redirect-if-authenticated";
import { FaceCamera, type FaceCaptureResult } from "@/components/face/face-camera";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, authApi, type AuthResponse } from "@/lib/api";
import { useSession } from "@/lib/session";

const LAST_EMAIL_KEY = "entryface.lastEmail";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Notice = { tone: "error" | "info"; title: string; message: string } | null;

const noopSubscribe = () => () => {};

function lockMessage(seconds?: number) {
  const minutes = Math.max(1, Math.ceil((seconds ?? 60) / 60));
  return `Muitas tentativas falhas. Tente novamente em ${minutes} minuto${minutes > 1 ? "s" : ""}.`;
}

export function LoginFlow() {
  const router = useRouter();
  const { signIn } = useSession();
  const [step, setStep] = useState<"email" | "verify">("email");
  const [mode, setMode] = useState<"face" | "pin">("face");
  // Email do último login como sugestão; vazio no servidor (evita divergência na hidratação).
  const lastEmail = useSyncExternalStore(
    noopSubscribe,
    () => window.localStorage.getItem(LAST_EMAIL_KEY) ?? "",
    () => "",
  );
  const [emailDraft, setEmail] = useState<string | null>(null);
  const email = emailDraft ?? lastEmail;
  const [emailError, setEmailError] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [submittingPin, setSubmittingPin] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [locked, setLocked] = useState(false);

  function continueWithEmail(event: React.FormEvent) {
    event.preventDefault();
    if (!EMAIL_PATTERN.test(email.trim())) {
      setEmailError("Informe um email válido");
      return;
    }
    setEmailError(null);
    setNotice(null);
    setLocked(false);
    setStep("verify");
  }

  function finish(session: AuthResponse) {
    window.localStorage.setItem(LAST_EMAIL_KEY, session.user.email);
    signIn(session);
    toast.success(`Olá, ${session.user.name}!`);
    router.replace("/vault");
  }

  /** Mostra o erro de login certo; devolve true se foi tratado. */
  function handleLoginError(error: unknown, fallbackHint: string) {
    if (!(error instanceof ApiError)) return false;
    if (error.status === 429) {
      setLocked(true);
      setNotice({
        tone: "error",
        title: "Conta bloqueada temporariamente",
        message: lockMessage(error.retryAfterSeconds),
      });
    } else if (error.status === 401) {
      setNotice({ tone: "error", title: error.message, message: fallbackHint });
    } else {
      setNotice({ tone: "error", title: "Não foi possível entrar", message: error.message });
    }
    return true;
  }

  async function loginWithFace({ neutral, challenge }: FaceCaptureResult) {
    setNotice(null);
    if (!challenge) throw new Error("Verificação de movimento não realizada");
    try {
      finish(
        await authApi.loginWithFace({
          email: email.trim(),
          challengeId: challenge.challengeId,
          neutral,
          steps: challenge.steps,
        }),
      );
    } catch (error) {
      handleLoginError(error, "Tente de novo com boa iluminação ou entre com seu PIN.");
      throw error;
    }
  }

  async function loginWithPin(event: React.FormEvent) {
    event.preventDefault();
    if (pin.length !== 6) {
      setNotice({ tone: "error", title: "PIN incompleto", message: "Digite os 6 dígitos." });
      return;
    }
    setNotice(null);
    setSubmittingPin(true);
    try {
      finish(await authApi.loginWithPin(email.trim(), pin));
    } catch (error) {
      setPin("");
      if (!handleLoginError(error, "Confira o email e o PIN.")) throw error;
    } finally {
      setSubmittingPin(false);
    }
  }

  function switchMode(next: "face" | "pin") {
    setMode(next);
    if (!locked) setNotice(null);
  }

  return (
    <AuthShell
      title="Entrar no cofre"
      description={
        step === "email"
          ? "Informe seu email para continuar."
          : mode === "face"
            ? "Olhe para a câmera e depois siga as setas para confirmar que é você."
            : "Digite seu PIN de reserva."
      }
      footer={
        <span>
          Ainda não tem conta?{" "}
          <Link href="/register" className="font-medium text-foreground underline underline-offset-4">
            Criar conta
          </Link>
        </span>
      }
    >
      <RedirectIfAuthenticated />

      {step === "email" ? (
        <form onSubmit={continueWithEmail} noValidate className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError(null);
              }}
              aria-invalid={!!emailError || undefined}
              aria-describedby={emailError ? "email-error" : undefined}
            />
            {emailError && (
              <p id="email-error" className="text-sm text-destructive">
                {emailError}
              </p>
            )}
          </div>
          <Button type="submit" size="lg">
            Continuar
            <ArrowRightIcon aria-hidden />
          </Button>
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
            <span className="truncate" title={email}>
              {email}
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setStep("email")}>
              <ArrowLeftIcon aria-hidden />
              Trocar
            </Button>
          </div>

          {notice && (
            <Alert variant={notice.tone === "error" ? "destructive" : "default"}>
              {locked ? <LockIcon aria-hidden /> : <TriangleAlertIcon aria-hidden />}
              <AlertTitle>{notice.title}</AlertTitle>
              <AlertDescription>{notice.message}</AlertDescription>
            </Alert>
          )}

          {mode === "face" ? (
            <>
              <FaceCamera
                samples={3}
                autoCapture
                captureLabel="Entrar com o rosto"
                disabled={locked}
                requestChallenge={authApi.createChallenge}
                onCapture={loginWithFace}
                onUnavailable={(message) => {
                  setMode("pin");
                  setNotice({
                    tone: "info",
                    title: "Câmera indisponível",
                    message: `${message} Use seu PIN para entrar.`,
                  });
                }}
              />
              <Button type="button" variant="outline" onClick={() => switchMode("pin")}>
                <KeyRoundIcon aria-hidden />
                Usar PIN
              </Button>
            </>
          ) : (
            <form onSubmit={loginWithPin} className="flex flex-col items-center gap-4">
              <Label htmlFor="pin" className="self-start">
                PIN de reserva
              </Label>
              <PinInput
                id="pin"
                value={pin}
                onChange={setPin}
                autoFocus
                disabled={locked || submittingPin}
              />
              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={locked || submittingPin || pin.length !== 6}
              >
                {submittingPin && <Loader2Icon className="animate-spin" aria-hidden />}
                Entrar com PIN
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => switchMode("face")}
              >
                <ScanFaceIcon aria-hidden />
                Usar reconhecimento facial
              </Button>
            </form>
          )}
        </div>
      )}
    </AuthShell>
  );
}
