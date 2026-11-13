"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BanIcon,
  CalendarXIcon,
  CircleCheckIcon,
  CircleXIcon,
  ScanFaceIcon,
  SettingsIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { FaceCamera, type FaceCaptureResult } from "@/components/face/face-camera";
import { Button } from "@/components/ui/button";
import { accessApi, ApiError, type AccessResult } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Quanto tempo o resultado fica na tela antes de voltar à instrução inicial. */
export const RESULT_DISPLAY_MS = 6000;

type Display =
  | { kind: "idle" }
  | { kind: "result"; result: AccessResult }
  | { kind: "error"; title: string; message: string };

/**
 * Tela da catraca: o aluno olha para a câmera, segue as setas da prova de vida
 * e a API identifica quem é, confere o plano e libera a catraca.
 */
export function TurnstileKiosk() {
  const [display, setDisplay] = useState<{ id: number; value: Display }>({
    id: 0,
    value: { kind: "idle" },
  });

  const show = (value: Display) => setDisplay((current) => ({ id: current.id + 1, value }));

  // Cada novo resultado reinicia o tempo de exibição.
  useEffect(() => {
    if (display.value.kind === "idle") return;
    const timeout = window.setTimeout(
      () => setDisplay((current) => ({ id: current.id + 1, value: { kind: "idle" } })),
      RESULT_DISPLAY_MS,
    );
    return () => window.clearTimeout(timeout);
  }, [display.id, display.value.kind]);

  async function pass({ neutral, challenge }: FaceCaptureResult) {
    if (!challenge) throw new Error("Verificação de movimento não realizada");
    try {
      const result = await accessApi.passWithFace({
        challengeId: challenge.challengeId,
        neutral,
        steps: challenge.steps,
      });
      show({ kind: "result", result });
    } catch (error) {
      if (error instanceof ApiError) {
        show(
          error.status === 401
            ? {
                kind: "error",
                title: error.message,
                message: "Olhe de frente para a câmera e tente de novo, ou procure a recepção.",
              }
            : { kind: "error", title: "Não foi possível verificar", message: error.message },
        );
      }
      throw error;
    }
  }

  return (
    <main className="flex min-h-svh flex-col">
      <header className="flex h-14 items-center justify-between border-b px-4 sm:px-6">
        <span className="flex items-center gap-2 font-semibold">
          <ScanFaceIcon className="size-5" aria-hidden />
          EntryFace
        </span>
        <Button asChild variant="ghost" size="sm">
          <Link href="/admin">
            <SettingsIcon aria-hidden />
            Recepção
          </Link>
        </Button>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <FaceCamera
          samples={3}
          autoCapture
          captureLabel="Liberar entrada"
          requestChallenge={accessApi.createChallenge}
          onCapture={pass}
          onUnavailable={(message) =>
            show({ kind: "error", title: "Câmera indisponível", message })
          }
        />
        <ResultPanel display={display.value} />
      </div>
    </main>
  );
}

const tones = {
  idle: "border-border bg-muted/40",
  success: "border-emerald-500 bg-emerald-500/10",
  warning: "border-amber-500 bg-amber-500/10",
  danger: "border-destructive bg-destructive/10",
} as const;

function ResultPanel({ display }: { display: Display }) {
  let tone: keyof typeof tones = "idle";
  let Icon = ScanFaceIcon;
  let title = "Olhe para a câmera";
  let body: React.ReactNode = (
    <p className="text-muted-foreground">
      Fique de frente, sozinho no enquadramento, e siga as setas que aparecerem na tela.
    </p>
  );

  if (display.kind === "error") {
    tone = "danger";
    Icon = CircleXIcon;
    title = display.title;
    body = <p className="text-muted-foreground">{display.message}</p>;
  } else if (display.kind === "result") {
    const { result } = display;
    const expires = formatDate(result.member.planExpiresAt);

    if (result.status === "granted") {
      tone = "success";
      Icon = CircleCheckIcon;
      title = "Entrada liberada";
    } else if (result.status === "expired") {
      tone = "warning";
      Icon = CalendarXIcon;
      title = "Plano vencido";
    } else {
      tone = "danger";
      Icon = BanIcon;
      title = "Acesso bloqueado";
    }

    body = (
      <div className="flex flex-col gap-3">
        <p className="text-3xl font-semibold tracking-tight break-words sm:text-4xl">
          {result.member.name}
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-base">
          <dt className="text-muted-foreground">Plano</dt>
          <dd className="font-medium">{result.member.plan}</dd>
          <dt className="text-muted-foreground">
            {result.status === "expired" ? "Venceu em" : "Válido até"}
          </dt>
          <dd className="font-medium">{expires ?? "Sem vencimento"}</dd>
        </dl>
        {result.status === "expired" && (
          <p className="text-muted-foreground">Procure a recepção para renovar.</p>
        )}
        {result.status === "inactive" && (
          <p className="text-muted-foreground">Cadastro inativo. Procure a recepção.</p>
        )}
        {result.granted && !result.turnstileOpened && (
          <p className="flex items-start gap-2 rounded-lg bg-amber-500/15 p-3 text-sm">
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
            A catraca não respondeu. Procure a recepção.
          </p>
        )}
      </div>
    );
  }

  return (
    <section
      role="status"
      aria-live="polite"
      className={cn(
        "flex min-h-72 flex-col gap-4 rounded-xl border-2 p-6 transition-colors",
        tones[tone],
      )}
    >
      <div className="flex items-center gap-3">
        <Icon
          className={cn(
            "size-10 shrink-0",
            tone === "success" && "text-emerald-600",
            tone === "warning" && "text-amber-600",
            tone === "danger" && "text-destructive",
            tone === "idle" && "text-muted-foreground",
          )}
          aria-hidden
        />
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      </div>
      {body}
    </section>
  );
}
