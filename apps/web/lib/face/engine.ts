/**
 * Motor de reconhecimento facial (face-api + TensorFlow.js), 100% no navegador.
 * Só o descriptor (128 números) sai daqui; a imagem da câmera nunca é enviada.
 */
import { averageDescriptors, FaceCaptureError } from "./descriptor";

type FaceApi = typeof import("@vladmandic/face-api");

type TfBackendApi = {
  setBackend(name: "webgl" | "cpu"): Promise<boolean>;
  ready(): Promise<void>;
};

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

/** Detecção leve (sem descriptor), usada no feedback ao vivo da câmera. */
export async function countFaces(video: HTMLVideoElement): Promise<number> {
  const faceapi = await loadFaceEngine();
  const detections = await faceapi.detectAllFaces(video, detectorOptions(faceapi));
  return detections.length;
}

async function scanDescriptor(video: HTMLVideoElement): Promise<number[] | null> {
  const faceapi = await loadFaceEngine();
  const results = await faceapi
    .detectAllFaces(video, detectorOptions(faceapi))
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (results.length > 1) throw new FaceCaptureError("multiple-faces");
  const [result] = results;
  return result ? Array.from(result.descriptor) : null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Coleta várias amostras do rosto e devolve a média.
 * Falha se não houver amostras suficientes ou se aparecer mais de um rosto.
 */
export async function captureDescriptor(
  video: HTMLVideoElement,
  {
    samples = 5,
    intervalMs = 150,
    onProgress,
  }: { samples?: number; intervalMs?: number; onProgress?: (ratio: number) => void } = {},
): Promise<number[]> {
  const collected: number[][] = [];
  const maxAttempts = samples * 4;

  for (let attempt = 0; attempt < maxAttempts && collected.length < samples; attempt++) {
    const descriptor = await scanDescriptor(video);
    if (descriptor) {
      collected.push(descriptor);
      onProgress?.(collected.length / samples);
    }
    if (collected.length < samples) await sleep(intervalMs);
  }

  if (collected.length < samples) throw new FaceCaptureError("no-face");
  return averageDescriptors(collected);
}
