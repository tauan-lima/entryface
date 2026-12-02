"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeftIcon,
  CircleCheckIcon,
  CircleXIcon,
  ScanFaceIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { estimatePose, poseOffset, type Direction, type Pose } from "@repo/liveness";
import { FaceCamera, type FaceCaptureResult } from "@/components/face/face-camera";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  accessApi,
  ApiError,
  type AccessExplanation,
  type AccessTrace,
} from "@/lib/api";
import type { FaceSample } from "@/lib/face/engine";
import { useLandmarks } from "@/lib/face/use-landmarks";
import { cn } from "@/lib/utils";

const directionLabel: Record<Direction, string> = {
  up: "cima",
  down: "baixo",
  left: "esquerda",
  right: "direita",
};

const fmt = (value: number | null, digits = 3) => (value === null ? "-" : value.toFixed(digits));

function safePose(landmarks: Parameters<typeof estimatePose>[0] | null): Pose | null {
  if (!landmarks) return null;
  try {
    return estimatePose(landmarks);
  } catch {
    return null;
  }
}

/**
 * Tela de demonstração: mostra os pontos do rosto ao vivo, a conta da prova de vida e a
 * comparação com os cadastros, e termina abrindo a cancela. A decisão é a mesma da tela da
 * cancela; a API só devolve também os números de cada etapa.
 */
export function GateDemo() {
  const [baseline, setBaseline] = useState<Pose | null>(null);
  const [directions, setDirections] = useState<Direction[]>([]);
  const [explanation, setExplanation] = useState<AccessExplanation | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function requestChallenge() {
    const challenge = await accessApi.createChallenge();
    setDirections(challenge.directions);
    return challenge;
  }

  function onNeutral(neutral: FaceSample) {
    // Nova tentativa: limpa o resultado anterior e fixa a referência de frente.
    setExplanation(null);
    setError(null);
    setBaseline(safePose(neutral.landmarks));
  }

  async function onCapture({ neutral, challenge }: FaceCaptureResult) {
    if (!challenge) throw new Error("Verificação de movimento não realizada");
    try {
      setExplanation(
        await accessApi.explainFace({
          challengeId: challenge.challengeId,
          neutral,
          steps: challenge.steps,
        }),
      );
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 404
          ? "A demonstração está desligada na API. Defina DEMO_MODE=true no .env da API e reinicie."
          : err instanceof Error
            ? err.message
            : "Falha ao consultar a API.",
      );
      throw err;
    }
  }

  return (
    <main className="flex min-h-svh flex-col">
      <header className="flex h-14 items-center justify-between border-b px-4 sm:px-6">
        <span className="flex items-center gap-2 font-semibold">
          <ScanFaceIcon className="size-5" aria-hidden />
          EntryFace · Demonstração
        </span>
        <Button asChild variant="ghost" size="sm">
          <Link href="/">
            <ArrowLeftIcon aria-hidden />
            Cancela
          </Link>
        </Button>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 items-start gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <FaceCamera
            samples={3}
            autoCapture
            showLandmarks
            captureLabel="Abrir cancela"
            requestChallenge={requestChallenge}
            onNeutral={onNeutral}
            onCapture={onCapture}
          />
          <Legend />
        </div>

        <div className="flex flex-col gap-4">
          <LiveReading baseline={baseline} directions={directions} />
          {error && (
            <Alert variant="destructive">
              <TriangleAlertIcon aria-hidden />
              <AlertTitle>Não foi possível concluir</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {explanation && <TraceReport {...explanation} />}
        </div>
      </div>
    </main>
  );
}

function Legend() {
  const items = [
    ["bg-sky-400", "Cantos externos dos olhos (pontos 36 e 45)"],
    ["bg-emerald-400", "Queixo (ponto 8)"],
    ["bg-amber-400", "Ponta do nariz (ponto 30)"],
  ] as const;
  return (
    <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
      {items.map(([color, text]) => (
        <li key={text} className="flex items-center gap-2">
          <span className={cn("size-3 rounded-full", color)} aria-hidden />
          {text}
        </li>
      ))}
      <li className="pt-1">
        O sistema mede onde o nariz fica dentro do triângulo olho-olho-queixo. Numa foto essa
        posição nunca muda; numa cabeça real ela muda quando você vira o rosto.
      </li>
    </ul>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-4">
      <h2 className="flex items-center gap-2 font-semibold">
        <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
          {number}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("font-mono tabular-nums", className)}>{children}</span>;
}

/** Leitura ao vivo: pose da cabeça calculada a partir dos pontos que aparecem no vídeo. */
function LiveReading({ baseline, directions }: { baseline: Pose | null; directions: Direction[] }) {
  const landmarks = useLandmarks();
  const pose = useMemo(() => safePose(landmarks), [landmarks]);
  const offset = pose && baseline ? poseOffset(pose, baseline) : null;

  return (
    <Step number={1} title="Leitura ao vivo">
      {pose ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Lateral (yaw)</dt>
          <dd>
            <Mono>{fmt(pose.yaw)}</Mono>
          </dd>
          <dt className="text-muted-foreground">Vertical (pitch)</dt>
          <dd>
            <Mono>{fmt(pose.pitch)}</Mono>
          </dd>
          {baseline && (
            <>
              <dt className="text-muted-foreground">Referência de frente</dt>
              <dd>
                <Mono>
                  {fmt(baseline.yaw)} / {fmt(baseline.pitch)}
                </Mono>
              </dd>
            </>
          )}
          {offset && (
            <>
              <dt className="text-muted-foreground">Movimento horizontal</dt>
              <dd>
                <OffsetBar value={offset.horizontal} />
              </dd>
              <dt className="text-muted-foreground">Movimento vertical</dt>
              <dd>
                <OffsetBar value={offset.vertical} />
              </dd>
            </>
          )}
        </dl>
      ) : (
        <p className="text-sm text-muted-foreground">Aguardando um rosto na câmera...</p>
      )}
      {directions.length > 0 && (
        <p className="text-sm">
          Desafio sorteado:{" "}
          <strong>{directions.map((direction) => directionLabel[direction]).join(" → ")}</strong>
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Movimento em múltiplos do limite: a barra enche até ±1,0 e passar disso conta como virar
        o rosto. Direita e cima são positivos.
      </p>
    </Step>
  );
}

/** Barra de -2 a +2 com as marcas de ±1 (limite de movimento). */
function OffsetBar({ value }: { value: number }) {
  const clamped = Math.max(-2, Math.min(2, value));
  const passed = Math.abs(value) >= 1;
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2 w-40 rounded-full bg-border">
        <div className="absolute inset-y-0 left-1/4 w-px bg-foreground/40" />
        <div className="absolute inset-y-0 left-1/2 w-px bg-foreground/40" />
        <div className="absolute inset-y-0 left-3/4 w-px bg-foreground/40" />
        <div
          className={cn(
            "absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full",
            passed ? "bg-emerald-500" : "bg-sky-500",
          )}
          style={{ left: `${((clamped + 2) / 4) * 100}%` }}
        />
      </div>
      <Mono className="w-14 text-right text-xs">{value.toFixed(2)}×</Mono>
    </div>
  );
}

function TraceReport({ trace, result }: AccessExplanation) {
  return (
    <>
      <LivenessStep trace={trace} />
      <MatchStep trace={trace} />
      <DecisionStep trace={trace} result={result} />
    </>
  );
}

function Verdict({ ok }: { ok: boolean }) {
  return ok ? (
    <CircleCheckIcon className="size-4 text-emerald-500" aria-label="Aprovado" />
  ) : (
    <CircleXIcon className="size-4 text-destructive" aria-label="Reprovado" />
  );
}

function LivenessStep({ trace }: { trace: AccessTrace }) {
  const { liveness } = trace;
  return (
    <Step number={2} title="Prova de vida (calculada pela API)">
      {!trace.challengeValid || !liveness ? (
        <p className="text-sm text-destructive">O desafio expirou antes da verificação.</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Limites: lateral {liveness.thresholds.yaw}, vertical {liveness.thresholds.pitch}.
            Movimento = (pose do passo − pose de frente) ÷ limite. Precisa chegar a 1,0 no eixo
            pedido.
          </p>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="font-normal">Passo</th>
                <th className="font-normal">Pedido</th>
                <th className="font-normal">Horizontal</th>
                <th className="font-normal">Vertical</th>
                <th className="sr-only">Resultado</th>
              </tr>
            </thead>
            <tbody>
              {liveness.steps.map((step, index) => (
                <tr key={index} className="border-t">
                  <td className="py-1">{index + 1}</td>
                  <td>{step.expected ? directionLabel[step.expected] : "-"}</td>
                  <td>
                    <Mono>{fmt(step.horizontal, 2)}×</Mono>
                  </td>
                  <td>
                    <Mono>{fmt(step.vertical, 2)}×</Mono>
                  </td>
                  <td>
                    <Verdict ok={step.passed} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Step>
  );
}

/** Barra de distância com a marca do limite: à esquerda dela é o mesmo rosto. */
function DistanceBar({ distance, threshold }: { distance: number; threshold: number }) {
  const ok = distance <= threshold;
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2.5 w-44 rounded-full bg-border">
        <div
          className={cn("h-full rounded-full", ok ? "bg-emerald-500" : "bg-destructive")}
          style={{ width: `${Math.min(distance, 1) * 100}%` }}
        />
        <div
          className="absolute -inset-y-1 w-0.5 bg-foreground"
          style={{ left: `${Math.min(threshold, 1) * 100}%` }}
          title={`Limite ${threshold}`}
        />
      </div>
      <Mono className="text-xs">{distance.toFixed(3)}</Mono>
    </div>
  );
}

function MatchStep({ trace }: { trace: AccessTrace }) {
  const { match, sameFace } = trace;
  return (
    <Step number={3} title="Comparação com os cadastros">
      {!match ? (
        <p className="text-sm text-muted-foreground">
          Não chegou a esta etapa: a prova de vida foi recusada.
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            O rosto vira 128 números. A distância euclidiana até cada cadastro mede a diferença
            (0 = idêntico). Vale se ficar até o limite {match.threshold} (traço na barra). Entre{" "}
            {match.totalResidents} cadastros, os mais próximos:
          </p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {match.candidates.map((candidate) => (
              <li key={candidate.rank} className="flex items-center justify-between gap-3">
                <span>
                  {candidate.rank}º mais parecido
                  {candidate.rank === 1 && candidate.withinThreshold && " (identificado)"}
                </span>
                <DistanceBar distance={candidate.distance} threshold={match.threshold} />
              </li>
            ))}
            {match.candidates.length === 0 && (
              <li className="text-muted-foreground">Nenhum morador cadastrado.</li>
            )}
          </ul>
          {sameFace && (
            <div className="flex flex-col gap-1.5 border-t pt-3">
              <p className="text-xs text-muted-foreground">
                Com a cabeça virada, o rosto de cada passo precisa continuar sendo da mesma pessoa
                (limite {sameFace.threshold}):
              </p>
              {sameFace.distances.map((distance, index) => (
                <div key={index} className="flex items-center justify-between gap-3 text-sm">
                  <span>Passo {index + 1}</span>
                  <DistanceBar distance={distance} threshold={sameFace.threshold} />
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Step>
  );
}

function DecisionStep({ trace, result }: AccessExplanation) {
  const opened = result?.gateOpened === true;
  const granted = result?.granted === true;

  let title: string;
  let detail: string;
  if (opened) {
    title = "Cancela aberta";
    detail = `${result.resident.name} · unidade ${result.resident.unit}`;
  } else if (granted) {
    title = "Acesso liberado, mas a cancela não respondeu";
    detail = "Procure a portaria.";
  } else if (result) {
    title = "Acesso bloqueado";
    detail = `${result.resident.name} está com o cadastro inativo.`;
  } else {
    title = "Acesso negado";
    detail = trace.denial ?? "Rosto não reconhecido";
  }

  return (
    <Step number={4} title="Decisão">
      <div
        role="status"
        className={cn(
          "flex items-center gap-3 rounded-lg p-4 text-white",
          opened ? "bg-emerald-600" : granted ? "bg-amber-600" : "bg-destructive",
        )}
      >
        {opened ? (
          <CircleCheckIcon className="size-8 shrink-0" aria-hidden />
        ) : (
          <CircleXIcon className="size-8 shrink-0" aria-hidden />
        )}
        <div>
          <p className="text-lg font-semibold">{title}</p>
          <p className="text-sm text-white/80">{detail}</p>
        </div>
      </div>
    </Step>
  );
}
