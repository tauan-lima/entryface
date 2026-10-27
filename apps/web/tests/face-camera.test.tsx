import { beforeEach, describe, expect, it, mock } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Direction } from "@repo/liveness";
import { HEAD_POSES } from "@repo/liveness/testing";
import {
  cameraError,
  faceEngine,
  followInstructions,
  mockCamera,
  resetFaceMocks,
  setFaceCount,
  setHead,
} from "./mocks/face";

import type { FaceCaptureResult } from "@/components/face/face-camera";

const { FaceCamera } = await import("@/components/face/face-camera");

beforeEach(resetFaceMocks);

const challenge = (directions: Direction[]) =>
  mock(async () => ({ challengeId: "c1", directions }));

/** onCapture simulado, tipado com o resultado da câmera. */
const captureMock = () => mock(async (_result: FaceCaptureResult) => {});

describe("FaceCamera: leitura", () => {
  it("captura ao clicar quando há exatamente um rosto de frente", async () => {
    const onCapture = captureMock();
    render(<FaceCamera captureLabel="Cadastrar meu rosto" onCapture={onCapture} />);

    expect(await screen.findByText(/Rosto detectado/, {}, { timeout: 2000 })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Cadastrar meu rosto/ }));

    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1));
    expect(onCapture.mock.calls[0]![0]).toMatchObject({ neutral: { descriptor: [0.1, 0.2, 0.3] } });
  });

  it("autoCapture: lê sozinho e só rearma quando o rosto sai do quadro", async () => {
    const onCapture = mock(async () => {
      throw Object.assign(new Error("falhou"), { name: "ApiError" });
    });
    render(<FaceCamera autoCapture captureLabel="Entrar" onCapture={onCapture} />);

    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1), { timeout: 3000 });
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(onCapture).toHaveBeenCalledTimes(1);

    // Rosto sai do quadro e volta -> tenta de novo.
    setFaceCount(0);
    expect(await screen.findByText(/Procurando seu rosto/, {}, { timeout: 2000 })).toBeTruthy();
    setFaceCount(1);
    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(2), { timeout: 3000 });
  }, 15_000);

  it("não lê enquanto a pessoa está de lado", async () => {
    setHead({ yawDeg: 30 });
    const onCapture = mock(async () => {});
    render(<FaceCamera autoCapture captureLabel="Entrar" onCapture={onCapture} />);

    expect(await screen.findByText("Olhe de frente para a câmera.", {}, { timeout: 2000 })).toBeTruthy();
    expect((screen.getByRole("button", { name: /Entrar/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(onCapture).not.toHaveBeenCalled();

    setHead({});
    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1), { timeout: 3000 });
  }, 15_000);

  it("bloqueia a captura com mais de um rosto", async () => {
    setFaceCount(2);
    render(<FaceCamera autoCapture captureLabel="Entrar com o rosto" onCapture={mock()} />);

    expect(await screen.findByText(/Mais de um rosto/, {}, { timeout: 2000 })).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Entrar com o rosto/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(faceEngine.captureDescriptor).not.toHaveBeenCalled();
  });

  it("explica a permissão negada e avisa o pai (para oferecer o PIN)", async () => {
    mockCamera(cameraError("NotAllowedError"));
    const onUnavailable = mock();

    render(<FaceCamera captureLabel="Entrar" onCapture={mock()} onUnavailable={onUnavailable} />);

    expect(await screen.findByText(/Permissão da câmera negada/)).toBeTruthy();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });
});

describe("FaceCamera: prova de vida", () => {
  it("mostra as direções sorteadas e conclui quando a pessoa vira o rosto", async () => {
    const onCapture = captureMock();
    render(
      <FaceCamera
        autoCapture
        captureLabel="Entrando"
        onCapture={onCapture}
        requestChallenge={challenge(["right", "up"])}
      />,
    );

    await followInstructions(["right", "up"]);
    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1), { timeout: 3000 });

    const { challenge: result } = onCapture.mock.calls[0]![0];
    expect(result?.challengeId).toBe("c1");
    expect(result?.steps.map((s) => s.direction)).toEqual(["right", "up"]);
    expect(result?.steps[0]!.descriptor).toEqual([0.4, 0.5, 0.6]);
  }, 15_000);

  it("uma foto não conclui o desafio, mesmo girada para o lado pedido", async () => {
    setHead({ flat: true });
    const onCapture = mock(async () => {});
    render(
      <FaceCamera
        autoCapture
        captureLabel="Entrando"
        onCapture={onCapture}
        requestChallenge={challenge(["left"])}
        stepTimeoutMs={1500}
      />,
    );

    await screen.findByText(/^Vire o rosto para a sua esquerda/, {}, { timeout: 5000 });
    setHead({ ...HEAD_POSES.left, flat: true });

    expect(
      await screen.findByText(/Não percebemos o movimento a tempo/, {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(onCapture).not.toHaveBeenCalled();
  }, 15_000);

  it("avisa quando a pessoa vira para o lado errado", async () => {
    render(
      <FaceCamera
        autoCapture
        captureLabel="Entrando"
        onCapture={mock()}
        requestChallenge={challenge(["left"])}
      />,
    );
    await screen.findByText(/^Vire o rosto para a sua esquerda/, {}, { timeout: 5000 });
    setHead(HEAD_POSES.right);
    expect(await screen.findByText(/^Para o outro lado/, {}, { timeout: 3000 })).toBeTruthy();
  }, 15_000);

  it("mostra o erro se não conseguir buscar o desafio", async () => {
    const requestChallenge = mock(
      async (): Promise<{ challengeId: string; directions: Direction[] }> => {
        throw new Error("Não foi possível conectar à API.");
      },
    );
    render(
      <FaceCamera
        autoCapture
        captureLabel="Entrando"
        onCapture={mock()}
        requestChallenge={requestChallenge}
      />,
    );
    expect(
      await screen.findByText("Não foi possível conectar à API.", {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(faceEngine.captureSample).not.toHaveBeenCalled();
  }, 15_000);
});
