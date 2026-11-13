import { apiRequest, type AccessStatus } from "./api";

export type Member = {
  id: string;
  name: string;
  /** Só os 11 dígitos. */
  cpf: string;
  email: string | null;
  phone: string | null;
  plan: string;
  /** "AAAA-MM-DD" ou null (não vence). */
  planExpiresAt: string | null;
  active: boolean;
  status: AccessStatus;
  lastAccessAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MemberInput = {
  name: string;
  cpf: string;
  email: string | null;
  phone: string | null;
  plan: string;
  planExpiresAt: string | null;
  active: boolean;
};

export const membersApi = {
  list(token: string, search?: string) {
    return apiRequest<{ members: Member[] }>("/members", { token, query: { search } });
  },
  create(token: string, input: MemberInput & { faceDescriptor: number[] }) {
    return apiRequest<{ member: Member }>("/members", { method: "POST", body: input, token });
  },
  update(token: string, id: string, input: Partial<MemberInput> & { faceDescriptor?: number[] }) {
    return apiRequest<{ member: Member }>(`/members/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: input,
      token,
    });
  },
  remove(token: string, id: string) {
    return apiRequest<null>(`/members/${encodeURIComponent(id)}`, { method: "DELETE", token });
  },
};
