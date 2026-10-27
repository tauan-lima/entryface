import { apiRequest } from "./api";

export type CategoryRef = { id: string; name: string };

export type EntrySummary = {
  id: string;
  title: string;
  username: string | null;
  url: string | null;
  tags: string[];
  hasNotes: boolean;
  category: CategoryRef | null;
  createdAt: string;
  updatedAt: string;
};

export type EntryDetail = EntrySummary & {
  password: string;
  notes: string | null;
};

export type EntryInput = {
  title: string;
  username: string | null;
  url: string | null;
  password: string;
  notes: string | null;
  tags: string[];
  categoryId: string | null;
};

export type Category = CategoryRef & { entryCount: number };
export type Tag = { name: string; count: number };

export type EntryFilters = {
  search?: string;
  categoryId?: string;
  tag?: string;
};

export const vaultApi = {
  listEntries(token: string, filters: EntryFilters = {}) {
    return apiRequest<{ entries: EntrySummary[] }>("/vault/entries", {
      token,
      query: filters,
    });
  },
  getEntry(token: string, id: string) {
    return apiRequest<{ entry: EntryDetail }>(`/vault/entries/${encodeURIComponent(id)}`, {
      token,
    });
  },
  createEntry(token: string, input: EntryInput) {
    return apiRequest<{ entry: EntryDetail }>("/vault/entries", {
      method: "POST",
      body: input,
      token,
    });
  },
  updateEntry(token: string, id: string, input: Partial<EntryInput>) {
    return apiRequest<{ entry: EntryDetail }>(`/vault/entries/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: input,
      token,
    });
  },
  deleteEntry(token: string, id: string) {
    return apiRequest<null>(`/vault/entries/${encodeURIComponent(id)}`, {
      method: "DELETE",
      token,
    });
  },

  listCategories(token: string) {
    return apiRequest<{ categories: Category[] }>("/vault/categories", { token });
  },
  createCategory(token: string, name: string) {
    return apiRequest<{ category: Category }>("/vault/categories", {
      method: "POST",
      body: { name },
      token,
    });
  },
  renameCategory(token: string, id: string, name: string) {
    return apiRequest<{ category: Category }>(`/vault/categories/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: { name },
      token,
    });
  },
  deleteCategory(token: string, id: string) {
    return apiRequest<null>(`/vault/categories/${encodeURIComponent(id)}`, {
      method: "DELETE",
      token,
    });
  },

  listTags(token: string) {
    return apiRequest<{ tags: Tag[] }>("/vault/tags", { token });
  },
};
