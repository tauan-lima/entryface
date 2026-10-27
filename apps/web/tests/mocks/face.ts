import { mock } from "bun:test";
import type { Direction } from "@repo/liveness";
import { HEAD_POSES, synthesizeLandmarks, type HeadPose } from "@repo/liveness/testing";
import { screen } from "@testing-library/react";

/**
 * Mock compartilhado do motor facial e da webcam.
 * O motor real precisa de WebGL e dos modelos, que não existem no happy-dom.
 * `mock.module` vale para o processo inteiro do bun test, por isso fica num lugar só.
 *
 * A "cabeça" simulada começa de frente; `setHead` muda a pose, e os pontos
 * faciais devolvidos pelo motor acompanham (gerados pelo modelo 3D do @repo/liveness).
 */
let head: HeadPose = {};
let faces = 1;

export function setHead(pose: HeadPose) {
  head = pose;
}

export function setFaceCount(count: number) {
  faces = count;
}

const landmarks = () => synthesizeLandmarks(head);

export const faceEngine = {
  loadFaceEngine: mock(async () => ({})),
  detectFace: mock(async () => ({
    count: faces,
    landmarks: faces === 1 ? landmarks() : null,
  })),
  captureSample: mock(async () => ({ descriptor: [0.4, 0.5, 0.6], landmarks: landmarks() })),
  captureDescriptor: mock(async () => ({ descriptor: [0.1, 0.2, 0.3], landmarks: landmarks() })),
};
mock.module("@/lib/face/engine", () => faceEngine);

const fakeStream = { getTracks: () => [{ stop: mock() }] };

/** Simula a webcam. Passe um erro para simular permissão negada etc. */
export function mockCamera(error?: Error) {
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: mock(async () => {
        if (error) throw error;
        return fakeStream;
      }),
    },
  });
}

export function cameraError(name: string) {
  return Object.assign(new Error(name), { name });
}

/** happy-dom não reproduz vídeo: simula play(), srcObject e um frame disponível. */
export function stubVideoElement() {
  const proto = window.HTMLMediaElement.prototype;
  proto.play = mock(async () => {});
  Object.defineProperty(proto, "srcObject", { configurable: true, set() {}, get: () => null });
  Object.defineProperty(proto, "readyState", { configurable: true, get: () => 4 });
}

export function resetFaceMocks() {
  head = {};
  faces = 1;
  faceEngine.detectFace.mockClear();
  faceEngine.captureDescriptor.mockClear();
  faceEngine.captureSample.mockClear();
  stubVideoElement();
  mockCamera();
}

const instructionText: Record<Direction, RegExp> = {
  up: /^Olhe para cima/,
  down: /^Olhe para baixo/,
  left: /^Vire o rosto para a sua esquerda/,
  right: /^Vire o rosto para a sua direita/,
};

/** Faz o papel da pessoa: espera cada seta aparecer e vira a cabeça para lá. */
export async function followInstructions(directions: Direction[], timeout = 3000) {
  for (const [index, direction] of directions.entries()) {
    if (index > 0) {
      await screen.findByText("Agora olhe para a frente", {}, { timeout });
      setHead({});
    }
    await screen.findByText(instructionText[direction], {}, { timeout });
    setHead(HEAD_POSES[direction]);
  }
}
