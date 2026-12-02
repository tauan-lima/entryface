/**
 * Motor de reconhecimento facial (face-api + TensorFlow.js), 100% no navegador.
 * Só o descriptor (128 números) e os pontos faciais saem daqui; a imagem da câmera nunca é enviada.
 */
import type { Point } from "@repo/liveness";
import { averageDescriptors, averagePoints, FaceCaptureError } from "./descriptor";
import { publishLandmarks } from "./landmark-feed";

type FaceApi = typeof import("@vladmandic/face-api");

type TfBackendApi = {
  setBackend(name: "webgl" | "cpu"): Promise<boolean>;
  ready(): Promise<void>;
};

/** Uma leitura do rosto: descriptor e os 68 pontos faciais do mesmo frame. */
export type FaceSample = { descriptor: number[]; landmarks: Point[] };

/** Resultado da detecção leve (sem descriptor), usada no acompanhamento ao vivo. */
export type FaceDetection = { count: number; landmarks: Point[] | null };

const MODELS_URL = "/models";

let enginePromise: Promise<FaceApi> | null = null;

/** Carrega a biblioteca e os modelos uma única vez (import dinâmico: fora do SSR). */
export function loadFaceEngine(): Promise<FaceApi> {
  enginePromise ??= (async () => {
    const faceapi = await import("@vladmandic/face-api");
    // A declaração de tipos exportada de `tf` é parcial; o bundle inclui o tfjs completo.
    const tf = faceapi.tf as unknown as TfBackendApi;

    // WebGL é bem mais rápido; cai para CPU se o navegador não suportar.
    const usingWebgl = await tf.setBackend("webgl").catch(() => false);
    if (!usingWebgl) await tf.setBackend("cpu");
    await tf.ready();

    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODELS_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODELS_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODELS_URL),
    ]);
    return faceapi;
  })().catch((error: unknown) => {
    enginePromise = null; // permite tentar de novo
    throw error;
  });

  return enginePromise;
}

function detectorOptions(faceapi: FaceApi) {
  return new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });
}

/** Arredonda para 0,1 px: precisão de sobra e payload menor. */
function toPoints(positions: readonly { x: number; y: number }[]): Point[] {
  return positions.map(({ x, y }) => ({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }));
}

/** Conta os rostos e, se houver exatamente um, devolve os pontos faciais. */
export async function detectFace(video: HTMLVideoElement): Promise<FaceDetection> {
  const faceapi = await loadFaceEngine();
  const results = await faceapi
    .detectAllFaces(video, detectorOptions(faceapi))
    .withFaceLandmarks();
  const [only] = results;
  const landmarks = results.length === 1 && only ? toPoints(only.landmarks.positions) : null;
  publishLandmarks(landmarks);
  return { count: results.length, landmarks };
}

async function scanSample(video: HTMLVideoElement): Promise<FaceSample | null> {
  const faceapi = await loadFaceEngine();
  const results = await faceapi
    .detectAllFaces(video, detectorOptions(faceapi))
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (results.length > 1) throw new FaceCaptureError("multiple-faces");
  const [result] = results;
  if (!result) {
    publishLandmarks(null);
    return null;
  }
  const landmarks = toPoints(result.landmarks.positions);
  publishLandmarks(landmarks);
  return { descriptor: Array.from(result.descriptor), landmarks };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Uma leitura completa do rosto no frame atual, com algumas tentativas. */
export async function captureSample(
  video: HTMLVideoElement,
  { attempts = 4, intervalMs = 100 }: { attempts?: number; intervalMs?: number } = {},
): Promise<FaceSample> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const sample = await scanSample(video);
    if (sample) return sample;
    await sleep(intervalMs);
  }
  throw new FaceCaptureError("no-face");
}

/**
 * Coleta várias amostras do rosto de frente e devolve a média do descriptor e dos pontos.
 * Falha se não houver amostras suficientes ou se aparecer mais de um rosto.
 */
export async function captureDescriptor(
  video: HTMLVideoElement,
  {
    samples = 5,
    intervalMs = 150,
    onProgress,
  }: { samples?: number; intervalMs?: number; onProgress?: (ratio: number) => void } = {},
): Promise<FaceSample> {
  const collected: FaceSample[] = [];
  const maxAttempts = samples * 4;

  for (let attempt = 0; attempt < maxAttempts && collected.length < samples; attempt++) {
    const sample = await scanSample(video);
    if (sample) {
      collected.push(sample);
      onProgress?.(collected.length / samples);
    }
    if (collected.length < samples) await sleep(intervalMs);
  }

  if (collected.length < samples) throw new FaceCaptureError("no-face");
  return {
    descriptor: averageDescriptors(collected.map((s) => s.descriptor)),
    landmarks: averagePoints(collected.map((s) => s.landmarks)),
  };
}
