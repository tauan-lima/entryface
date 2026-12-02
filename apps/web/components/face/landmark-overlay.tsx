"use client";

import { useEffect, useState, type RefObject } from "react";
import { useLandmarks } from "@/lib/face/use-landmarks";

// Índices do padrão iBUG de 68 pontos que a prova de vida usa (veja @repo/liveness).
const EYE_A = 36;
const EYE_B = 45;
const NOSE = 30;
const CHIN = 8;

type Size = { width: number; height: number };

/**
 * Desenha os 68 pontos do rosto sobre o vídeo, destacando os quatro que entram na conta
 * da prova de vida: cantos externos dos olhos, ponta do nariz e queixo.
 * Usa o mesmo enquadramento do vídeo (object-cover, espelhado), então os pontos coincidem.
 */
export function LandmarkOverlay({ videoRef }: { videoRef: RefObject<HTMLVideoElement | null> }) {
  const landmarks = useLandmarks();
  const [size, setSize] = useState<Size | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const update = () => {
      if (video.videoWidth > 0) setSize({ width: video.videoWidth, height: video.videoHeight });
    };
    video.addEventListener("loadedmetadata", update);
    video.addEventListener("playing", update);
    video.addEventListener("resize", update);
    return () => {
      video.removeEventListener("loadedmetadata", update);
      video.removeEventListener("playing", update);
      video.removeEventListener("resize", update);
    };
  }, [videoRef]);

  const eyeA = landmarks?.[EYE_A];
  const eyeB = landmarks?.[EYE_B];
  const nose = landmarks?.[NOSE];
  const chin = landmarks?.[CHIN];
  if (!size || !landmarks || !eyeA || !eyeB || !nose || !chin) return null;

  const mid = { x: (eyeA.x + eyeB.x) / 2, y: (eyeA.y + eyeB.y) / 2 };

  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${size.width} ${size.height}`}
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 size-full -scale-x-100"
    >
      {landmarks.map((point, index) => (
        <circle key={index} cx={point.x} cy={point.y} r={1.6} className="fill-white/70" />
      ))}

      {/* Triângulo de referência: olho, olho, queixo. O nariz é medido dentro dele. */}
      <polygon
        points={`${eyeA.x},${eyeA.y} ${eyeB.x},${eyeB.y} ${chin.x},${chin.y}`}
        className="fill-sky-400/10 stroke-sky-400"
        strokeWidth={1.5}
      />
      <line
        x1={mid.x}
        y1={mid.y}
        x2={chin.x}
        y2={chin.y}
        className="stroke-sky-400"
        strokeWidth={1.5}
        strokeDasharray="4 4"
      />
      <line
        x1={mid.x}
        y1={mid.y}
        x2={nose.x}
        y2={nose.y}
        className="stroke-amber-400"
        strokeWidth={2}
      />

      <circle cx={eyeA.x} cy={eyeA.y} r={4.5} className="fill-sky-400" />
      <circle cx={eyeB.x} cy={eyeB.y} r={4.5} className="fill-sky-400" />
      <circle cx={nose.x} cy={nose.y} r={5} className="fill-amber-400" />
      <circle cx={chin.x} cy={chin.y} r={4.5} className="fill-emerald-400" />
    </svg>
  );
}
