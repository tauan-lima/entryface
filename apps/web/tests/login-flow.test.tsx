import { afterAll, afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError, authApi } from "@/lib/api";
import { getSession } from "@/lib/session-store";
import { cameraError, followInstructions, mockCamera, resetFaceMocks } from "./mocks/face";

// --- mocks -----------------------------------------------------------------
const router = { replace: mock(), push: mock() };
mock.module("next/navigation", () => ({ useRouter: () => router }));

const session = {
  token: "jwt",
  expiresIn: 3600,
  user: { id: "u1", email: "maria@example.com", name: "Maria", createdAt: "" },
};

// spyOn (e não mock.module) para não vazar o mock para outros arquivos de teste.
const loginWithFace = spyOn(authApi, "loginWithFace");
const loginWithPin = spyOn(authApi, "loginWithPin");
const createChallenge = spyOn(authApi, "createChallenge");
afterAll(() => {
  loginWithFace.mockRestore();
  loginWithPin.mockRestore();
  createChallenge.mockRestore();
});

const { LoginFlow } = await import("@/app/login/login-flow");

// --- helpers ---------------------------------------------------------------
async function goToVerify() {
  const user = userEvent.setup();
  render(<LoginFlow />);
  await user.type(screen.getByLabelText("Email"), "maria@example.com");
  await user.click(screen.getByRole("button", { name: /Continuar/ }));
  return user;
}

async function typePin(user: ReturnType<typeof userEvent.setup>, pin: string) {
  await user.click(screen.getByLabelText("PIN de reserva"));
  await user.keyboard(pin);
}

/** Leitura automática do rosto (sem clique) e a pessoa seguindo a seta do desafio. */
async function waitForAutoCapture() {
  await followInstructions(["left"]);
  await waitFor(() => expect(loginWithFace).toHaveBeenCalledTimes(1), { timeout: 3000 });
}

beforeEach(() => {
  resetFaceMocks();
  createChallenge.mockReset();
  createChallenge.mockImplementation(async () => ({
    challengeId: "c1",
    directions: ["left"],
    expiresIn: 60,
  }));
  router.replace.mockClear();
  loginWithFace.mockReset();
  loginWithFace.mockImplementation(async () => session);
  loginWithPin.mockReset();
  loginWithPin.mockImplementation(async () => session);
});
afterEach(() => window.localStorage.clear());

// --- testes ----------------------------------------------------------------
describe("LoginFlow", () => {
  it("valida o email antes de seguir", async () => {
    const user = userEvent.setup();
    render(<LoginFlow />);
    await user.type(screen.getByLabelText("Email"), "invalido");
    await user.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(screen.getByText("Informe um email válido")).toBeTruthy();
  });

  it("entra com o rosto e a prova de vida, salva a sessão e vai para o cofre", async () => {
    await goToVerify();
    await waitForAutoCapture();

    const [input] = loginWithFace.mock.calls[0]!;
    expect(input).toMatchObject({
      email: "maria@example.com",
      challengeId: "c1",
      neutral: { descriptor: [0.1, 0.2, 0.3] },
    });
    expect(input.steps.map((step) => step.direction)).toEqual(["left"]);
    expect(input.neutral.landmarks).toHaveLength(68);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/vault"));
    expect(getSession()?.token).toBe("jwt");
  }, 15_000);

  it("rosto não reconhecido -> não repete sozinho enquanto o rosto continua no quadro", async () => {
    loginWithFace.mockImplementation(async () => {
      throw new ApiError(401, "Rosto não reconhecido");
    });
    await goToVerify();
    await waitForAutoCapture();

    expect(await screen.findByText(/Saia e volte ao enquadramento/, {}, { timeout: 2000 })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(loginWithFace).toHaveBeenCalledTimes(1);
  }, 15_000);

  it("rosto não reconhecido -> oferece e usa o PIN", async () => {
    loginWithFace.mockImplementation(async () => {
      throw new ApiError(401, "Rosto não reconhecido");
    });
    const user = await goToVerify();
    await waitForAutoCapture();

    expect(await screen.findByText("Rosto não reconhecido")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /Usar PIN/ }));
    await typePin(user, "123456");
    await user.click(screen.getByRole("button", { name: /Entrar com PIN/ }));

    expect(loginWithPin).toHaveBeenCalledWith("maria@example.com", "123456");
    expect(router.replace).toHaveBeenCalledWith("/vault");
  }, 15_000);

  it("câmera indisponível -> muda sozinho para o PIN", async () => {
    mockCamera(cameraError("NotAllowedError"));
    await goToVerify();

    expect(await screen.findByText("Câmera indisponível")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Entrar com PIN/ })).toBeTruthy();
  });

  it("conta bloqueada (429) -> mostra o tempo e desabilita", async () => {
    loginWithPin.mockImplementation(async () => {
      throw new ApiError(429, "Muitas tentativas", [], 900);
    });
    const user = await goToVerify();
    await user.click(screen.getByRole("button", { name: /Usar PIN/ }));
    await typePin(user, "000000");
    await user.click(screen.getByRole("button", { name: /Entrar com PIN/ }));

    expect(await screen.findByText(/Tente novamente em 15 minutos/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Entrar com PIN/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("sugere o último email usado", () => {
    window.localStorage.setItem("entryface.lastEmail", "ultimo@example.com");
    render(<LoginFlow />);
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe(
      "ultimo@example.com",
    );
  });
});
