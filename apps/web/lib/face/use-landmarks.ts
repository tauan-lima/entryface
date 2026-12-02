"use client";

import { useEffect, useState } from "react";
import type { Point } from "@repo/liveness";
import { subscribeLandmarks } from "./landmark-feed";

/** Sem detecção por este tempo, o rosto some da tela. */
const STALE_MS = 1500;

/** Últimos pontos faciais detectados (null quando o rosto sumiu). */
export function useLandmarks(): Point[] | null {
  const [landmarks, setLandmarks] = useState<Point[] | null>(null);

  useEffect(() => {
    let timeout: number | undefined;
    const unsubscribe = subscribeLandmarks((next) => {
      setLandmarks(next);
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => setLandmarks(null), STALE_MS);
    });
    return () => {
      unsubscribe();
      window.clearTimeout(timeout);
    };
  }, []);

  return landmarks;
}
