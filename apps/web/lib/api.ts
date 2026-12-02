import type { Direction, Point } from "@repo/liveness";

/**
 * Cliente HTTP da API (apps/api).
 * Centraliza URL base, header Authorization e o formato de erro da API.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/** Sessão do login administrativo. */
export type AuthResponse = {
  token: string;
  expiresIn: number;
};

export type FieldError = { path: string; message: string };

type FaceSamplePayload = { descriptor: number[]; landmarks: Point[] };

export type FaceAccessInput = {
  challengeId: string;
  neutral: FaceSamplePayload;
  steps: (FaceSamplePayload & { direction: Direction })[];
};

/** "granted": pode passar; "inactive": morador desativado. */
export type AccessStatus = "granted" | "inactive";

export type AccessResult = {
  granted: boolean;
  status: AccessStatus;
  /** A cancela confirmou a abertura. Só pode ser true quando `granted`. */
  gateOpened: boolean;
  resident: { name: string; unit: string; vehiclePlate: string | null };
};

/** Números de cada etapa da decisão (espelha `AccessTrace` da API). */
export type AccessTrace = {
  challengeValid: boolean;
  liveness: {
    passed: boolean;
    baseline: { yaw: number; pitch: number } | null;
    thresholds: { yaw: number; pitch: number };
    steps: {
      expected: Direction | null;
      received: Direction;
      pose: { yaw: number; pitch: number } | null;
      horizontal: number | null;
      vertical: number | null;
      passed: boolean;
    }[];
  } | null;
  match: {
    threshold: number;
    totalResidents: number;
    candidates: { rank: number; distance: number; withinThreshold: boolean }[];
  } | null;
  sameFace: { threshold: number; distances: number[]; passed: boolean } | null;
  denial: string | null;
};

export type AccessExplanation = { trace: AccessTrace; result: AccessResult | null };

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

/** Tela da cancela: identificação pelo rosto, sem login. */
export const accessApi = {
  /** Desafio de prova de vida: direções sorteadas pelo servidor, uso único. */
  createChallenge() {
    return apiRequest<{ challengeId: string; directions: Direction[]; expiresIn: number }>(
      "/access/challenge",
      { method: "POST" },
    );
  },
  passWithFace(input: FaceAccessInput) {
    return apiRequest<AccessResult>("/access/face", { method: "POST", body: input });
  },
  /** Demonstração: mesma decisão de `passWithFace`, com os números de cada etapa. */
  explainFace(input: FaceAccessInput) {
    return apiRequest<AccessExplanation>("/access/face/explain", { method: "POST", body: input });
  },
};

export const adminApi = {
  login(password: string) {
    return apiRequest<AuthResponse>("/admin/login", { method: "POST", body: { password } });
  },
};
