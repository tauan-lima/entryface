"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BanIcon,
  CarFrontIcon,
  CircleCheckIcon,
  CircleXIcon,
  ScanFaceIcon,
  SettingsIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { FaceCamera, type FaceCaptureResult } from "@/components/face/face-camera";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { accessApi, ApiError, type AccessResult } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Quanto tempo o resultado fica na tela antes de voltar à instrução inicial. */
export const RESULT_DISPLAY_MS = 8000;

type Display =
  | { kind: "idle" }
  | { kind: "result"; result: AccessResult }
  | { kind: "error"; title: string; message: string };

/**
 * Tela da cancela: o morador olha para a câmera, segue as setas da prova de vida
 * e a API identifica quem é, confere se o cadastro está ativo e abre a cancela.
 * O resultado aparece num modal que ocupa a tela toda, para o morador conferir
 * os próprios dados (nome, unidade e placa).
 */
export function GateKiosk() {
  const [display, setDisplay] = useState<{ id: number; value: Display }>({
    id: 0,
    value: { kind: "idle" },
  });

  const show = (value: Display) => setDisplay((current) => ({ id: current.id + 1, value }));
  const dismiss = () => show({ kind: "idle" });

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
                message: "Olhe de frente para a câmera e tente de novo, ou procure a portaria.",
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
            Portaria
          </Link>
        </Button>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <FaceCamera
          samples={3}
          autoCapture
          captureLabel="Abrir cancela"
          requestChallenge={accessApi.createChallenge}
          onCapture={pass}
          onUnavailable={(message) =>
            show({ kind: "error", title: "Câmera indisponível", message })
          }
        />
        <StatusPanel display={display.value} />
      </div>

      <ResultModal
        result={display.value.kind === "result" ? display.value.result : null}
        onClose={dismiss}
      />
    </main>
  );
}

/** Instrução inicial e erros. O resultado da passagem fica no modal. */
function StatusPanel({ display }: { display: Display }) {
  const isError = display.kind === "error";
  return (
    <section
      role="status"
      aria-live="polite"
      className={cn(
        "flex min-h-72 flex-col gap-4 rounded-xl border-2 p-6 transition-colors",
        isError ? "border-destructive bg-destructive/10" : "border-border bg-muted/40",
      )}
    >
      <div className="flex items-center gap-3">
        {isError ? (
          <CircleXIcon className="size-10 shrink-0 text-destructive" aria-hidden />
        ) : (
          <ScanFaceIcon className="size-10 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <h1 className="text-2xl font-semibold tracking-tight">
          {isError ? display.title : "Olhe para a câmera"}
        </h1>
      </div>
      <p className="text-muted-foreground">
        {isError
          ? display.message
          : "Abra o vidro, fique de frente para a câmera e siga as setas que aparecerem na tela."}
      </p>
    </section>
  );
}

/** Modal de tela cheia para o morador conferir os dados e ver se a cancela abriu. */
function ResultModal({ result, onClose }: { result: AccessResult | null; onClose: () => void }) {
  const granted = result?.status === "granted";
  const Icon = granted ? CircleCheckIcon : BanIcon;

  return (
    <Dialog open={!!result} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "inset-0 top-0 left-0 flex h-svh w-screen max-w-none translate-x-0 translate-y-0 flex-col items-center justify-center gap-8 rounded-none p-6 text-center ring-0 sm:max-w-none",
          granted ? "bg-emerald-600 text-white" : "bg-destructive text-white",
        )}
      >
        {result && (
          <>
            <Icon className="size-28 shrink-0 sm:size-36" aria-hidden />
            <div className="flex flex-col items-center gap-2">
              <DialogTitle className="text-4xl leading-tight font-semibold tracking-tight sm:text-6xl">
                {granted ? "Entrada liberada" : "Acesso bloqueado"}
              </DialogTitle>
              <DialogDescription className="text-lg text-white/80">
                Confira seus dados
              </DialogDescription>
            </div>

            <div className="flex w-full max-w-xl flex-col gap-6 rounded-2xl bg-black/20 p-6 sm:p-8">
              <p className="text-3xl font-semibold tracking-tight break-words sm:text-5xl">
                {result.resident.name}
              </p>
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-3 text-left text-xl sm:text-2xl">
                <dt className="text-white/70">Unidade</dt>
                <dd className="font-semibold">{result.resident.unit}</dd>
                <dt className="flex items-center gap-2 text-white/70">
                  <CarFrontIcon className="size-6" aria-hidden />
                  Placa
                </dt>
                <dd className="font-mono font-semibold tracking-widest">
                  {result.resident.vehiclePlate ?? (
                    <span className="font-sans font-normal tracking-normal text-white/70">
                      Não cadastrada
                    </span>
                  )}
                </dd>
              </dl>
            </div>

            {result.status === "inactive" && (
              <p className="text-xl">Cadastro inativo. Procure a portaria.</p>
            )}
            {result.granted && !result.gateOpened && (
              <p className="flex items-center gap-2 rounded-lg bg-black/30 px-4 py-3 text-lg">
                <TriangleAlertIcon className="size-5 shrink-0" aria-hidden />A cancela não
                respondeu. Procure a portaria.
              </p>
            )}

            <Button
              size="lg"
              variant="secondary"
              onClick={onClose}
              className="h-12 px-10 text-base"
            >
              Fechar
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
