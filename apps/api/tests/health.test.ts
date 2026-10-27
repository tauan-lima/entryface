import { describe, expect, it } from "bun:test";
import { app } from "./helpers";

describe("GET /health", () => {
  it("retorna 200 com status ok", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("retorna 404 em JSON para rota inexistente", async () => {
    const res = await app.request("/nao-existe");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Rota não encontrada" });
  });
});
