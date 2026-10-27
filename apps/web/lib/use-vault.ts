"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "./api";
import { useSession } from "./session";
import {
  vaultApi,
  type Category,
  type EntryFilters,
  type EntrySummary,
  type Tag,
} from "./vault-api";

type Loaded<T> = { key: string; data: T } | { key: string; error: string };

/**
 * Busca entradas (com filtros), categorias e tags do usuário logado.
 * O "loading" é derivado da chave da requisição: enquanto a nova resposta
 * não chega, a lista anterior continua na tela.
 */
export function useVault(filters: EntryFilters) {
  const { token } = useSession();
  const [version, setVersion] = useState(0);
  const [entries, setEntries] = useState<Loaded<EntrySummary[]> | null>(null);
  const [meta, setMeta] = useState<{ categories: Category[]; tags: Tag[] }>({
    categories: [],
    tags: [],
  });

  const { search, categoryId, tag } = filters;
  const entriesKey = [search, categoryId, tag, version].join("|");

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    vaultApi
      .listEntries(token, { search, categoryId, tag })
      .then(({ entries: data }) => {
        if (!cancelled) setEntries({ key: entriesKey, data });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof ApiError ? error.message : "Erro ao carregar o cofre";
        setEntries({ key: entriesKey, error: message });
      });
    return () => {
      cancelled = true;
    };
  }, [token, search, categoryId, tag, entriesKey]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    Promise.all([vaultApi.listCategories(token), vaultApi.listTags(token)])
      .then(([{ categories }, { tags }]) => {
        if (!cancelled) setMeta({ categories, tags });
      })
      .catch(() => {
        // Filtros ficam vazios; o erro principal aparece na lista de entradas.
      });
    return () => {
      cancelled = true;
    };
  }, [token, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return {
    token,
    entries: entries && "data" in entries ? entries.data : [],
    error: entries && "error" in entries ? entries.error : null,
    loading: entries?.key !== entriesKey,
    initialLoading: entries === null,
    categories: meta.categories,
    tags: meta.tags,
    reload,
  };
}

/** Valor que só atualiza depois de `delay` ms sem mudanças (busca enquanto digita). */
export function useDebouncedValue<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timeout);
  }, [value, delay]);
  return debounced;
}
