import { mock } from "bun:test";

/**
 * Mock compartilhado do motor facial e da webcam.
 * O motor real precisa de WebGL e dos modelos, que não existem no happy-dom.
 * `mock.module` vale para o processo inteiro do bun test, por isso fica num lugar só.
 */
export const faceEngine = {
  loadFaceEngine: mock(async () => ({})),
  countFaces: mock(async () => 1),
  captureDescriptor: mock(async () => [0.1, 0.2, 0.3]),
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
  faceEngine.countFaces.mockImplementation(async () => 1);
  faceEngine.captureDescriptor.mockImplementation(async () => [0.1, 0.2, 0.3]);
  stubVideoElement();
  mockCamera();
}
