"use client";

import { useEffect, useRef, useState } from "react";
import { CameraOffIcon, Loader2Icon, ScanFaceIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cameraErrorMessage, FaceCaptureError } from "@/lib/face/descriptor";
import { captureDescriptor, countFaces, loadFaceEngine } from "@/lib/face/engine";
import { cn } from "@/lib/utils";

type Phase = "starting" | "ready" | "capturing" | "error";
type FaceStatus = "searching" | "detected" | "multiple";

type FaceCameraProps = {
  /** Recebe o descriptor médio das amostras capturadas. */
  onCapture: (descriptor: number[]) => Promise<void> | void;
  captureLabel: string;
  /** Quantas amostras capturar (mais amostras = descriptor mais estável). */
  samples?: number;
  disabled?: boolean;
  /** Avisado quando a câmera/modelos não puderem ser usados (ex.: permissão negada). */
  onUnavailable?: (message: string) => void;
  /**
   * Captura sozinha assim que houver um rosto estável na câmera.
   * Depois de uma falha, só tenta de novo quando o rosto sai e volta ao enquadramento
   * (evita queimar tentativas de login em sequência). O botão continua disponível.
   */
  autoCapture?: boolean;
};

/** Detecções seguidas (a cada 400 ms) exigidas antes da captura automática. */
const AUTO_CAPTURE_STABLE_CHECKS = 2;

const statusText: Record<FaceStatus, string> = {
  searching: "Procurando seu rosto...",
  detected: "Rosto detectado. Fique parado e capture.",
  multiple: "Mais de um rosto na câmera.",
};

const autoStatusText: Record<FaceStatus, string> = {
  ...statusText,
  detected: "Rosto detectado. Fique parado...",
};

export function FaceCamera({
  onCapture,
  captureLabel,
  samples = 5,
  disabled = false,
  onUnavailable,
  autoCapture = false,
}: FaceCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onUnavailableRef = useRef(onUnavailable);
  const [phase, setPhase] = useState<Phase>("starting");
  const [faceStatus, setFaceStatus] = useState<FaceStatus>("searching");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Captura automática: "armada" até disparar; rearma quando o rosto sai do quadro.
  const [autoArmed, setAutoArmed] = useState(true);
  const autoArmedRef = useRef(true);
  const stableChecksRef = useRef(0);
  const handleCaptureRef = useRef<() => void>(() => {});
  const disabledRef = useRef(disabled);
  // Evita capturas sobrepostas e pausa a detecção enquanto captura.
  const capturingRef = useRef(false);

  useEffect(() => {
    onUnavailableRef.current = onUnavailable;
  }, [onUnavailable]);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  // Liga a câmera e carrega os modelos; desliga a câmera ao desmontar.
  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw Object.assign(new Error("insecure"), { name: "InsecureContextError" });
        }
        const [mediaStream] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
            audio: false,
          }),
          loadFaceEngine(),
        ]);
        stream = mediaStream;
        if (cancelled) return;

        const video = videoRef.current;
        if (!video) return;
        video.srcObject = mediaStream;
        await video.play();
        if (!cancelled) setPhase("ready");
      } catch (err) {
        if (cancelled) return;
        const message = cameraErrorMessage(err);
        setError(message);
        setPhase("error");
        onUnavailableRef.current?.(message);
      }
    }

    void start();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  // Feedback ao vivo: verifica periodicamente se há exatamente um rosto.
  useEffect(() => {
    if (phase !== "ready") return;
    let active = true;

    const interval = window.setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || capturingRef.current) return;
      try {
        const count = await countFaces(video);
        if (!active || capturingRef.current) return;
        setFaceStatus(count === 0 ? "searching" : count === 1 ? "detected" : "multiple");

        if (!autoCapture) return;
        if (count !== 1) {
          stableChecksRef.current = 0;
          if (!autoArmedRef.current) {
            autoArmedRef.current = true;
            setAutoArmed(true);
          }
          return;
        }
        stableChecksRef.current += 1;
        if (
          autoArmedRef.current &&
          !disabledRef.current &&
          stableChecksRef.current >= AUTO_CAPTURE_STABLE_CHECKS
        ) {
          handleCaptureRef.current();
        }
      } catch {
        // Falhas pontuais de detecção são ignoradas; a próxima rodada tenta de novo.
      }
    }, 400);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [phase, autoCapture]);

  async function handleCapture() {
    const video = videoRef.current;
    if (!video || capturingRef.current) return;
    capturingRef.current = true;

    // Qualquer captura (automática ou manual) desarma o modo automático até o rosto sair do quadro.
    autoArmedRef.current = false;
    setAutoArmed(false);
    stableChecksRef.current = 0;
    setError(null);
    setProgress(0);
    setPhase("capturing");
    try {
      const descriptor = await captureDescriptor(video, { samples, onProgress: setProgress });
      await onCapture(descriptor);
    } catch (err) {
      if (err instanceof FaceCaptureError) setError(err.message);
      else if (!(err instanceof Error && err.name === "ApiError")) {
        setError("Falha ao processar o rosto. Tente novamente.");
      }
    } finally {
      capturingRef.current = false;
      setPhase((current) => (current === "capturing" ? "ready" : current));
    }
  }

  useEffect(() => {
    handleCaptureRef.current = () => void handleCapture();
  });

  const canCapture = phase === "ready" && faceStatus === "detected" && !disabled;

  let liveText = "";
  if (phase === "capturing") liveText = "Capturando... mantenha o rosto parado.";
  else if (phase === "ready") {
    if (!autoCapture) liveText = statusText[faceStatus];
    else if (!autoArmed && faceStatus === "detected") {
      liveText = "Saia e volte ao enquadramento para tentar de novo, ou use o botão.";
    } else liveText = autoStatusText[faceStatus];
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        className={cn(
          "relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-muted ring-2 transition-colors",
          faceStatus === "detected" && phase !== "error" ? "ring-emerald-500" : "ring-border",
        )}
      >
        <video
          ref={videoRef}
          aria-label="Imagem da sua câmera"
          className="size-full -scale-x-100 object-cover"
          muted
          playsInline
        />

        {/* Guia oval para enquadrar o rosto */}
        {phase !== "error" && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 m-auto h-[70%] w-[45%] rounded-[50%] border-2 border-dashed border-white/70"
          />
        )}

        {phase === "starting" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/80 text-sm text-muted-foreground">
            <Loader2Icon className="size-6 animate-spin" aria-hidden />
            Iniciando câmera e reconhecimento facial...
          </div>
        )}

        {phase === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
            <CameraOffIcon className="size-8" aria-hidden />
            Câmera indisponível
          </div>
        )}

        {phase === "capturing" && (
          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-background/50">
            <div
              className="h-full bg-emerald-500 transition-[width]"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        )}
      </div>

      <p className="text-center text-sm text-muted-foreground" aria-live="polite">
        {liveText}
      </p>

      {error && (
        <Alert variant="destructive">
          <CameraOffIcon aria-hidden />
          <AlertTitle>Não foi possível usar seu rosto</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Button
        type="button"
        size="lg"
        onClick={handleCapture}
        disabled={!canCapture}
        aria-busy={phase === "capturing"}
      >
        {phase === "capturing" ? (
          <Loader2Icon className="animate-spin" aria-hidden />
        ) : (
          <ScanFaceIcon aria-hidden />
        )}
        {captureLabel}
      </Button>
    </div>
  );
}
