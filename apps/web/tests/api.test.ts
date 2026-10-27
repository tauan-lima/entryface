import { afterEach, describe, expect, it, mock } from "bun:test";
import { apiRequest, ApiError, setUnauthorizedHandler } from "@/lib/api";

const originalFetch = globalThis.fetch;

function mockFetch(status: number, body: unknown) {
  const fn = mock(async () =>
    new Response(body === null ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}

describe("apiRequest", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    setUnauthorizedHandler(null);
  });

  it("envia JSON, Authorization e query string", async () => {
    const fetchMock = mockFetch(200, { ok: true });
    await apiRequest("/vault/entries", {
      method: "POST",
      body: { a: 1 },
      token: "jwt",
      query: { search: "git", tag: undefined },
    });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.toString()).toBe("http://localhost:3001/vault/entries?search=git");
    expect(init.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer jwt",
    });
    expect(init.body).toBe('{"a":1}');
  });

  it("converte o erro da API em ApiError com detalhes", async () => {
    mockFetch(400, {
      error: "Dados inválidos",
      details: [{ path: "email", message: "Email inválido" }],
    });

    const error = await apiRequest("/auth/register", { method: "POST", body: {} }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).fieldError("email")).toBe("Email inválido");
  });

  it("expõe retryAfterSeconds no bloqueio (429)", async () => {
    mockFetch(429, { error: "Muitas tentativas", retryAfterSeconds: 900 });
    const error = (await apiRequest("/auth/login/pin").catch((e: unknown) => e)) as ApiError;
    expect(error.retryAfterSeconds).toBe(900);
  });

  it("chama o handler de 401 só em requisições autenticadas", async () => {
    const handler = mock();
    setUnauthorizedHandler(handler);

    mockFetch(401, { error: "Credenciais inválidas" });
    await apiRequest("/auth/login/pin").catch(() => {});
    expect(handler).not.toHaveBeenCalled();

    mockFetch(401, { error: "Sessão inválida" });
    await apiRequest("/vault/entries", { token: "expirado" }).catch(() => {});
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("dá uma mensagem clara quando a API está fora do ar", async () => {
    globalThis.fetch = mock(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    const error = (await apiRequest("/health").catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(0);
    expect(error.message).toContain("Não foi possível conectar");
  });

  it("aceita 204 sem corpo", async () => {
    mockFetch(204, null);
    expect(await apiRequest("/vault/entries/1", { method: "DELETE" })).toBeNull();
  });
});
