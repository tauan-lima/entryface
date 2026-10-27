import { beforeEach, describe, expect, it, mock } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { cameraError, faceEngine, mockCamera, resetFaceMocks } from "./mocks/face";

const { FaceCamera } = await import("@/components/face/face-camera");

beforeEach(resetFaceMocks);

describe("FaceCamera", () => {
  it("captura o descriptor quando há exatamente um rosto", async () => {
    const onCapture = mock(async () => {});
    render(<FaceCamera captureLabel="Cadastrar meu rosto" onCapture={onCapture} />);

    expect(await screen.findByText(/Rosto detectado/, {}, { timeout: 2000 })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Cadastrar meu rosto/ }));

    expect(onCapture).toHaveBeenCalledWith([0.1, 0.2, 0.3]);
  });

  it("autoCapture: captura sozinho e só rearma quando o rosto sai do quadro", async () => {
    const onCapture = mock(async () => {
      throw Object.assign(new Error("falhou"), { name: "ApiError" });
    });
    render(<FaceCamera autoCapture captureLabel="Entrar" onCapture={onCapture} />);

    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1), { timeout: 3000 });
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(onCapture).toHaveBeenCalledTimes(1);

    // Rosto sai do quadro e volta -> tenta de novo.
    faceEngine.countFaces.mockImplementation(async () => 0);
    expect(await screen.findByText(/Procurando seu rosto/, {}, { timeout: 2000 })).toBeTruthy();
    faceEngine.countFaces.mockImplementation(async () => 1);
    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(2), { timeout: 3000 });
  }, 15_000);

  it("bloqueia a captura com mais de um rosto", async () => {
    faceEngine.countFaces.mockImplementation(async () => 2);
    render(<FaceCamera captureLabel="Entrar com o rosto" onCapture={mock()} />);

    expect(await screen.findByText(/Mais de um rosto/, {}, { timeout: 2000 })).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Entrar com o rosto/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("explica a permissão negada e avisa o pai (para oferecer o PIN)", async () => {
    mockCamera(cameraError("NotAllowedError"));
    const onUnavailable = mock();

    render(
      <FaceCamera captureLabel="Entrar" onCapture={mock()} onUnavailable={onUnavailable} />,
    );

    expect(await screen.findByText(/Permissão da câmera negada/)).toBeTruthy();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });
});
