import type { Direction, Point } from "@repo/liveness";

/**
 * Cliente HTTP da API (apps/api).
 * Centraliza URL base, header Authorization e o formato de erro da API.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export type User = {
  id: string;
  email: string;
  name: string;
  createdAt: string;
};

export type AuthResponse = {
  token: string;
  expiresIn: number;
  user: User;
};

export type FieldError = { path: string; message: string };

type FaceSamplePayload = { descriptor: number[]; landmarks: Point[] };

export type FaceLoginInput = {
  email: string;
  challengeId: string;
  neutral: FaceSamplePayload;
  steps: (FaceSamplePayload & { direction: Direction })[];
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details: FieldError[] = [],
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Mensagem do primeiro erro de validação de um campo, se houver. */
  fieldError(path: string) {
    return this.details.find((detail) => detail.path === path)?.message;
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  token?: string | null;
  query?: Record<string, string | undefined>;
};

let unauthorizedHandler: (() => void) | null = null;

/** Chamado quando uma requisição autenticada recebe 401 (token expirado/inválido). */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export async function apiRequest<T>(
  path: string,
  { method = "GET", body, token, query }: RequestOptions = {},
): Promise<T> {
  const url = new URL(path, API_URL);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value) url.searchParams.set(key, value);
  }

  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Não foi possível conectar à API. Verifique se ela está rodando.");
  }

  const data =
    response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && token) unauthorizedHandler?.();
    throw new ApiError(
      response.status,
      data?.error ?? `Erro inesperado (${response.status})`,
      data?.details,
      data?.retryAfterSeconds,
    );
  }

  return data as T;
}

export const authApi = {
  register(input: {
    name: string;
    email: string;
    pin: string;
    faceDescriptor: number[];
  }) {
    return apiRequest<AuthResponse>("/auth/register", { method: "POST", body: input });
  },
  /** Desafio de prova de vida: direções sorteadas pelo servidor, uso único. */
  createChallenge() {
    return apiRequest<{ challengeId: string; directions: Direction[]; expiresIn: number }>(
      "/auth/login/challenge",
      { method: "POST" },
    );
  },
  loginWithFace(input: FaceLoginInput) {
    return apiRequest<AuthResponse>("/auth/login/face", { method: "POST", body: input });
  },
  loginWithPin(email: string, pin: string) {
    return apiRequest<AuthResponse>("/auth/login/pin", {
      method: "POST",
      body: { email, pin },
    });
  },
};
