import { describe, expect, it } from "bun:test";
import {
  averageDescriptors,
  cameraErrorMessage,
  FaceCaptureError,
} from "@/lib/face/descriptor";

describe("averageDescriptors", () => {
  it("calcula a média elemento a elemento", () => {
    expect(averageDescriptors([[1, 2, 3], [3, 4, 5]])).toEqual([2, 3, 4]);
  });

  it("com uma amostra devolve a própria amostra", () => {
    expect(averageDescriptors([[0.1, -0.2]])).toEqual([0.1, -0.2]);
  });

  it("rejeita lista vazia ou amostras de tamanhos diferentes", () => {
    expect(() => averageDescriptors([])).toThrow();
    expect(() => averageDescriptors([[1, 2], [1]])).toThrow();
  });
});

describe("mensagens de erro", () => {
  const named = (name: string) => Object.assign(new Error(name), { name });

  it("traduz erros do getUserMedia", () => {
    expect(cameraErrorMessage(named("NotAllowedError"))).toContain("Permissão da câmera negada");
    expect(cameraErrorMessage(named("NotFoundError"))).toContain("Nenhuma câmera");
    expect(cameraErrorMessage(named("NotReadableError"))).toContain("em uso");
    expect(cameraErrorMessage(new Error("x"))).toContain("Não foi possível iniciar");
  });

  it("FaceCaptureError tem mensagem por código", () => {
    expect(new FaceCaptureError("multiple-faces").message).toContain("mais de um rosto");
    expect(new FaceCaptureError("no-face").code).toBe("no-face");
  });
});
