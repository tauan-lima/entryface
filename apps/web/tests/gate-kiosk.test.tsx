import { afterAll, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { accessApi, ApiError, type AccessResult } from "@/lib/api";
import { cameraError, followInstructions, mockCamera, resetFaceMocks } from "./mocks/face";

// --- mocks -----------------------------------------------------------------
mock.module("next/navigation", () => ({ useRouter: () => ({ replace: mock(), push: mock() }) }));

// spyOn (e não mock.module) para não vazar o mock para outros arquivos de teste.
const passWithFace = spyOn(accessApi, "passWithFace");
const createChallenge = spyOn(accessApi, "createChallenge");
afterAll(() => {
  passWithFace.mockRestore();
  createChallenge.mockRestore();
});

const { GateKiosk } = await import("@/components/kiosk/gate-kiosk");

function result(overrides: Partial<AccessResult> = {}): AccessResult {
  return {
    granted: true,
    status: "granted",
    gateOpened: true,
    resident: { name: "Maria Silva", unit: "Bloco B, apto 302", vehiclePlate: "ABC1D23" },
    ...overrides,
  };
}

/** Leitura automática do rosto (sem clique) e a pessoa seguindo a seta do desafio. */
async function waitForAutoCapture() {
  await followInstructions(["left"]);
  await waitFor(() => expect(passWithFace).toHaveBeenCalledTimes(1), { timeout: 3000 });
}

beforeEach(() => {
  resetFaceMocks();
  createChallenge.mockReset();
  createChallenge.mockImplementation(async () => ({
    challengeId: "c1",
    directions: ["left"],
    expiresIn: 60,
  }));
  passWithFace.mockReset();
  passWithFace.mockImplementation(async () => result());
});

// --- testes ----------------------------------------------------------------
describe("GateKiosk", () => {
  it("pede para olhar para a câmera enquanto ninguém passa", () => {
    render(<GateKiosk />);
    expect(screen.getByRole("heading", { name: "Olhe para a câmera" })).toBeTruthy();
  });

  it("identifica pelo rosto, sem email, e mostra nome e unidade", async () => {
    render(<GateKiosk />);
    await waitForAutoCapture();

    const [input] = passWithFace.mock.calls[0]!;
    expect(input).toMatchObject({ challengeId: "c1", neutral: { descriptor: [0.1, 0.2, 0.3] } });
    expect("email" in input).toBe(false);
    expect(input.steps.map((step) => step.direction)).toEqual(["left"]);

    expect(await screen.findByRole("heading", { name: "Entrada liberada" })).toBeTruthy();
    expect(screen.getByText("Maria Silva")).toBeTruthy();
    expect(screen.getByText("Bloco B, apto 302")).toBeTruthy();
    expect(screen.getByText("ABC1D23")).toBeTruthy();
  }, 15_000);

  it("mostra o resultado num modal que se fecha pelo botão", async () => {
    render(<GateKiosk />);
    await waitForAutoCapture();

    expect(await screen.findByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }, 15_000);

  it("morador sem placa cadastrada: avisa no modal", async () => {
    passWithFace.mockImplementation(async () =>
      result({ resident: { name: "Maria Silva", unit: "Bloco B, apto 302", vehiclePlate: null } }),
    );
    render(<GateKiosk />);
    await waitForAutoCapture();

    expect(await screen.findByText("Não cadastrada")).toBeTruthy();
  }, 15_000);

  it("morador inativo: mostra o morador e pede para procurar a portaria", async () => {
    passWithFace.mockImplementation(async () =>
      result({ granted: false, status: "inactive", gateOpened: false }),
    );
    render(<GateKiosk />);
    await waitForAutoCapture();

    expect(await screen.findByRole("heading", { name: "Acesso bloqueado" })).toBeTruthy();
    expect(screen.getByText("Maria Silva")).toBeTruthy();
    expect(screen.getByText(/Cadastro inativo/)).toBeTruthy();
  }, 15_000);

  it("avisa quando a cancela não respondeu", async () => {
    passWithFace.mockImplementation(async () => result({ gateOpened: false }));
    render(<GateKiosk />);
    await waitForAutoCapture();

    expect(await screen.findByText(/A cancela não respondeu/)).toBeTruthy();
  }, 15_000);

  it("rosto não reconhecido -> mostra o erro e não repete enquanto a pessoa continua no quadro", async () => {
    passWithFace.mockImplementation(async () => {
      throw new ApiError(401, "Rosto não reconhecido");
    });
    render(<GateKiosk />);
    await waitForAutoCapture();

    expect(await screen.findByRole("heading", { name: "Rosto não reconhecido" })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(passWithFace).toHaveBeenCalledTimes(1);
  }, 15_000);

  it("câmera indisponível -> mostra o motivo", async () => {
    mockCamera(cameraError("NotAllowedError"));
    render(<GateKiosk />);
    expect(await screen.findByRole("heading", { name: "Câmera indisponível" })).toBeTruthy();
  });
});
