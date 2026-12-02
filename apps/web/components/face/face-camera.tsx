"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  CameraOffIcon,
  Loader2Icon,
  ScanFaceIcon,
} from "lucide-react";
import { estimatePose, type Direction } from "@repo/liveness";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LandmarkOverlay } from "@/components/face/landmark-overlay";
import { cameraErrorMessage, FaceCaptureError } from "@/lib/face/descriptor";
import { captureDescriptor, detectFace, loadFaceEngine, type FaceSample } from "@/lib/face/engine";
import {
  runLivenessChallenge,
  type ChallengeStatus,
  type ChallengeStep,
} from "@/lib/face/liveness";
import { cn } from "@/lib/utils";

export type LivenessChallenge = { challengeId: string; directions: Direction[] };

export type FaceCaptureResult = {
  /** Leitura de frente (média de várias amostras). */
  neutral: FaceSample;
  /** Presente quando houve desafio de prova de vida. */
  challenge?: { challengeId: string; steps: ChallengeStep[] };
};

type Phase = "starting" | "ready" | "capturing" | "challenge" | "verifying" | "error";
type FaceStatus = "searching" | "detected" | "turned" | "multiple";

type FaceCameraProps = {
  onCapture: (result: FaceCaptureResult) => Promise<void> | void;
  captureLabel: string;
  /** Quantas amostras de frente capturar (mais amostras = descriptor mais estável). */
  samples?: number;
  disabled?: boolean;
  /** Avisado quando a câmera/modelos não puderem ser usados (ex.: permissão negada). */
  onUnavailable?: (message: string) => void;
  /**
   * Busca um desafio de prova de vida no servidor (login). Sem ele, só lê o rosto (cadastro).
   */
  requestChallenge?: () => Promise<LivenessChallenge>;
  /**
   * Captura sozinha assim que houver um rosto estável e de frente na câmera.
   * Depois de uma tentativa, só tenta de novo quando o rosto sai e volta ao enquadramento
   * (evita queimar tentativas de login em sequência). O botão continua disponível.
   */
  autoCapture?: boolean;
  /** Tempo máximo para cada movimento do desafio. */
  stepTimeoutMs?: number;
  /** Desenha os pontos faciais sobre o vídeo (demonstração). */
  showLandmarks?: boolean;
  /** Avisado quando a leitura de frente termina, antes do desafio de movimento. */
  onNeutral?: (neutral: FaceSample) => void;
};

/** Giro lateral máximo (sem referência) para considerar que a pessoa está de frente. */
const FORWARD_YAW = 0.12;
/** Detecções seguidas (a cada 400 ms) exigidas antes da captura automática. */
const AUTO_CAPTURE_STABLE_CHECKS = 2;

const statusText: Record<FaceStatus, string> = {
  searching: "Procurando seu rosto...",
  detected: "Rosto detectado. Fique parado e capture.",
  turned: "Olhe de frente para a câmera.",
  multiple: "Mais de um rosto na câmera.",
};

const autoStatusText: Record<FaceStatus, string> = {
  ...statusText,
  detected: "Rosto detectado. Fique parado...",
};

// O preview é espelhado, então a "direita da pessoa" aparece à direita na tela.
const instructions: Record<Direction, { text: string; Icon: typeof ArrowUpIcon; position: string }> =
  {
    up: { text: "Olhe para cima", Icon: ArrowUpIcon, position: "top-3 inset-x-0 mx-auto" },
    down: { text: "Olhe para baixo", Icon: ArrowDownIcon, position: "bottom-3 inset-x-0 mx-auto" },
    left: {
      text: "Vire o rosto para a sua esquerda",
      Icon: ArrowLeftIcon,
      position: "left-3 inset-y-0 my-auto",
    },
    right: {
      text: "Vire o rosto para a sua direita",
      Icon: ArrowRightIcon,
      position: "right-3 inset-y-0 my-auto",
    },
  };

function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

export function FaceCamera({
  onCapture,
  captureLabel,
  samples = 5,
  disabled = false,
  onUnavailable,
  requestChallenge,
  autoCapture = false,
  stepTimeoutMs = 8000,
  showLandmarks = false,
  onNeutral,
}: FaceCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const onUnavailableRef = useRef(onUnavailable);
  const onNeutralRef = useRef(onNeutral);
  const attemptRef = useRef<() => void>(() => {});
  const disabledRef = useRef(disabled);
  // Captura automática: "armada" até disparar; rearma quando o rosto sai do quadro.
  const autoArmedRef = useRef(true);
  // Evita capturas sobrepostas e pausa a detecção enquanto captura.
  const capturingRef = useRef(false);

  const [phase, setPhase] = useState<Phase>("starting");
  const [faceStatus, setFaceStatus] = useState<FaceStatus>("searching");
  const [progress, setProgress] = useState(0);
  const [challengeStatus, setChallengeStatus] = useState<ChallengeStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autoArmed, setAutoArmed] = useState(true);

  useEffect(() => {
    onUnavailableRef.current = onUnavailable;
    onNeutralRef.current = onNeutral;
    disabledRef.current = disabled;
  });

  // Liga a câmera e carrega os modelos; desliga tudo ao desmontar.
  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    abortRef.current = new AbortController();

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
      abortRef.current?.abort();
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  // Acompanhamento ao vivo: status do rosto e início automático da leitura.
  useEffect(() => {
    if (phase !== "ready") return;
    let active = true;
    let busy = false;
    let stableChecks = 0;

    const interval = window.setInterval(async () => {
      const video = videoRef.current;
      if (!active || busy || capturingRef.current || !video || video.readyState < 2) return;
      busy = true;
      try {
        const { count, landmarks } = await detectFace(video);
        if (!active || capturingRef.current) return;

        let status: FaceStatus = count === 0 ? "searching" : count > 1 ? "multiple" : "detected";
        if (status === "detected" && landmarks) {
          // Precisa estar de frente: essa leitura é a referência para o desafio de movimento.
          if (Math.abs(estimatePose(landmarks).yaw) > FORWARD_YAW) status = "turned";
        }
        setFaceStatus(status);

        if (!autoCapture) return;
        if (count !== 1) {
          stableChecks = 0;
          if (!autoArmedRef.current) {
            autoArmedRef.current = true;
            setAutoArmed(true);
          }
          return;
        }
        stableChecks = status === "detected" ? stableChecks + 1 : 0;
        if (
          autoArmedRef.current &&
          !disabledRef.current &&
          stableChecks >= AUTO_CAPTURE_STABLE_CHECKS
        ) {
          attemptRef.current();
        }
      } catch {
        // Falhas pontuais de detecção são ignoradas; a próxima rodada tenta de novo.
      } finally {
        busy = false;
      }
    }, 400);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [phase, autoCapture]);

  async function attempt() {
    const video = videoRef.current;
    const signal = abortRef.current?.signal;
    if (!video || !signal || capturingRef.current) return;
    capturingRef.current = true;

    // Qualquer tentativa (automática ou manual) desarma o modo automático até o rosto sair do quadro.
    autoArmedRef.current = false;
    setAutoArmed(false);
    setError(null);
    setProgress(0);
    setChallengeStatus(null);
    setPhase("capturing");

    try {
      const neutral = await captureDescriptor(video, { samples, onProgress: setProgress });
      let result: FaceCaptureResult = { neutral };
      onNeutralRef.current?.(neutral);

      if (requestChallenge) {
        let challenge: LivenessChallenge;
        try {
          challenge = await requestChallenge();
        } catch (err) {
          throw new Error(
            err instanceof Error ? err.message : "Não foi possível iniciar a verificação.",
          );
        }
        if (signal.aborted) return;
        setPhase("challenge");
        const steps = await runLivenessChallenge(
          video,
          challenge.directions,
          estimatePose(neutral.landmarks),
          { signal, stepTimeoutMs, onStatus: setChallengeStatus },
        );
        result = { neutral, challenge: { challengeId: challenge.challengeId, steps } };
      }

      if (signal.aborted) return;
      setPhase("verifying");
      await onCapture(result);
    } catch (err) {
      if (isAbort(err) || signal.aborted) return;
      if (err instanceof FaceCaptureError) setError(err.message);
      else if (!(err instanceof Error && err.name === "ApiError")) {
        // Erros da API no onCapture são mostrados pelo componente pai.
        setError(err instanceof Error ? err.message : "Falha ao processar o rosto.");
      }
    } finally {
      capturingRef.current = false;
      setChallengeStatus(null);
      if (!signal.aborted) setPhase("ready");
    }
  }

  useEffect(() => {
    attemptRef.current = () => void attempt();
  });

  const busy = phase === "capturing" || phase === "challenge" || phase === "verifying";
  const canCapture = phase === "ready" && faceStatus === "detected" && !disabled;
  const instruction = challengeStatus ? instructions[challengeStatus.direction] : null;

  let liveText = "";
  if (phase === "capturing") liveText = "Lendo seu rosto... mantenha o rosto parado.";
  else if (phase === "challenge") liveText = "Preparando a verificação...";
  else if (phase === "verifying") liveText = "Verificando...";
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
          phase === "challenge"
            ? "ring-sky-500"
            : (faceStatus === "detected" && phase !== "error") || busy
              ? "ring-emerald-500"
              : "ring-border",
        )}
      >
        <video
          ref={videoRef}
          aria-label="Imagem da sua câmera"
          className="size-full -scale-x-100 object-cover"
          muted
          playsInline
        />

        {showLandmarks && <LandmarkOverlay videoRef={videoRef} />}

        {/* Guia oval para enquadrar o rosto */}
        {!showLandmarks && phase !== "error" && phase !== "challenge" && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 m-auto h-[70%] w-[45%] rounded-[50%] border-2 border-dashed border-white/70"
          />
        )}

        {/* Seta indicando para onde olhar */}
        {phase === "challenge" && challengeStatus?.phase === "turn" && instruction && (
          <div
            aria-hidden
            className={cn(
              "absolute flex size-16 animate-pulse items-center justify-center rounded-full bg-sky-500/90 text-white shadow-lg",
              instruction.position,
            )}
          >
            <instruction.Icon className="size-9" />
          </div>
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

      <div className="min-h-12 text-center" aria-live="polite">
        {phase === "challenge" && challengeStatus ? (
          <div className="flex flex-col gap-0.5">
            <p className="text-base font-medium">
              {challengeStatus.phase === "center"
                ? "Agora olhe para a frente"
                : challengeStatus.wrongDirection
                  ? `Para o outro lado: ${instruction?.text.toLowerCase()}`
                  : instruction?.text}
            </p>
            <p className="text-xs text-muted-foreground">
              Confirmando que é você ({challengeStatus.step + 1} de {challengeStatus.total})
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{liveText}</p>
        )}
      </div>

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
        onClick={() => void attempt()}
        disabled={!canCapture}
        aria-busy={busy}
      >
        {busy ? <Loader2Icon className="animate-spin" aria-hidden /> : <ScanFaceIcon aria-hidden />}
        {captureLabel}
      </Button>
    </div>
  );
}
