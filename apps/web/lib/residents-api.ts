import { apiRequest, type AccessStatus } from "./api";

export type Resident = {
  id: string;
  name: string;
  /** Só os 11 dígitos. */
  cpf: string;
  email: string | null;
  phone: string | null;
  /** Ex.: "Bloco B, apto 302". */
  unit: string;
  /** Sem hífen e em maiúsculas (ex.: "ABC1D23"), ou null. */
  vehiclePlate: string | null;
  active: boolean;
  status: AccessStatus;
  lastAccessAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ResidentInput = {
  name: string;
  cpf: string;
  email: string | null;
  phone: string | null;
  unit: string;
  vehiclePlate: string | null;
  active: boolean;
};

export const residentsApi = {
  list(token: string, search?: string) {
    return apiRequest<{ residents: Resident[] }>("/residents", { token, query: { search } });
  },
  create(token: string, input: ResidentInput & { faceDescriptor: number[] }) {
    return apiRequest<{ resident: Resident }>("/residents", { method: "POST", body: input, token });
  },
  update(token: string, id: string, input: Partial<ResidentInput> & { faceDescriptor?: number[] }) {
    return apiRequest<{ resident: Resident }>(`/residents/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: input,
      token,
    });
  },
  remove(token: string, id: string) {
    return apiRequest<null>(`/residents/${encodeURIComponent(id)}`, { method: "DELETE", token });
  },
};
