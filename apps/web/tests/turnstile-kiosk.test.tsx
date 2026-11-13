import { afterAll, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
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

const { TurnstileKiosk } = await import("@/components/kiosk/turnstile-kiosk");

function result(overrides: Partial<AccessResult> = {}): AccessResult {
  return {
    granted: true,
    status: "granted",
    turnstileOpened: true,
    member: { name: "Maria Silva", plan: "Mensal", planExpiresAt: "2026-12-31" },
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
describe("TurnstileKiosk", () => {
  it("pede para olhar para a câmera enquanto ninguém passa", () => {
    render(<TurnstileKiosk />);
    expect(screen.getByRole("heading", { name: "Olhe para a câmera" })).toBeTruthy();
  });

  it("identifica pelo rosto, sem email, e mostra nome e plano", async () => {
    render(<TurnstileKiosk />);
    await waitForAutoCapture();

    const [input] = passWithFace.mock.calls[0]!;
    expect(input).toMatchObject({ challengeId: "c1", neutral: { descriptor: [0.1, 0.2, 0.3] } });
    expect("email" in input).toBe(false);
    expect(input.steps.map((step) => step.direction)).toEqual(["left"]);

    expect(await screen.findByRole("heading", { name: "Entrada liberada" })).toBeTruthy();
    expect(screen.getByText("Maria Silva")).toBeTruthy();
    expect(screen.getByText("Mensal")).toBeTruthy();
    expect(screen.getByText("31/12/2026")).toBeTruthy();
  }, 15_000);

  it("plano vencido: mostra o aluno e pede para procurar a recepção", async () => {
    passWithFace.mockImplementation(async () =>
      result({ granted: false, status: "expired", turnstileOpened: false }),
    );
    render(<TurnstileKiosk />);
    await waitForAutoCapture();

    expect(await screen.findByRole("heading", { name: "Plano vencido" })).toBeTruthy();
    expect(screen.getByText("Maria Silva")).toBeTruthy();
    expect(screen.getByText(/renovar/)).toBeTruthy();
  }, 15_000);

  it("avisa quando a catraca não respondeu", async () => {
    passWithFace.mockImplementation(async () => result({ turnstileOpened: false }));
    render(<TurnstileKiosk />);
    await waitForAutoCapture();

    expect(await screen.findByText(/A catraca não respondeu/)).toBeTruthy();
  }, 15_000);

  it("rosto não reconhecido -> mostra o erro e não repete enquanto a pessoa continua no quadro", async () => {
    passWithFace.mockImplementation(async () => {
      throw new ApiError(401, "Rosto não reconhecido");
    });
    render(<TurnstileKiosk />);
    await waitForAutoCapture();

    expect(await screen.findByRole("heading", { name: "Rosto não reconhecido" })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(passWithFace).toHaveBeenCalledTimes(1);
  }, 15_000);

  it("câmera indisponível -> mostra o motivo", async () => {
    mockCamera(cameraError("NotAllowedError"));
    render(<TurnstileKiosk />);
    expect(await screen.findByRole("heading", { name: "Câmera indisponível" })).toBeTruthy();
  });
});
