"use client";

import { useState } from "react";
import {
  FolderCogIcon,
  KeyRoundIcon,
  Loader2Icon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useDebouncedValue, useVault } from "@/lib/use-vault";
import { vaultApi, type EntrySummary } from "@/lib/vault-api";
import { CategoryManagerDialog } from "./category-manager-dialog";
import { EntryCard } from "./entry-card";
import { EntryFormDialog } from "./entry-form-dialog";

const ALL = "__all__";

export function VaultView() {
  const { user, token } = useSession();
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [tag, setTag] = useState<string | undefined>();
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const vault = useVault({ search: debouncedSearch || undefined, categoryId, tag });

  const [form, setForm] = useState<{ open: boolean; entryId: string | null }>({
    open: false,
    entryId: null,
  });
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [toDelete, setToDelete] = useState<EntrySummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const hasFilters = !!(debouncedSearch || categoryId || tag);

  async function confirmDelete() {
    if (!token || !toDelete) return;
    setDeleting(true);
    try {
      await vaultApi.deleteEntry(token, toDelete.id);
      toast.success(`"${toDelete.title}" foi excluída.`);
      vault.reload();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Erro ao excluir.");
    } finally {
      setDeleting(false);
      setToDelete(null);
    }
  }

  function clearFilters() {
    setSearch("");
    setCategoryId(undefined);
    setTag(undefined);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Meu cofre</h1>
          <p className="text-sm text-muted-foreground">
            Olá, {user?.name}. Só você vê estas senhas.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setCategoriesOpen(true)}>
            <FolderCogIcon aria-hidden />
            Categorias
          </Button>
          <Button onClick={() => setForm({ open: true, entryId: null })}>
            <PlusIcon aria-hidden />
            Nova senha
          </Button>
        </div>
      </div>

      {/* Busca e filtros */}
      <div className="flex flex-col gap-3" role="search">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Buscar por título, usuário ou site"
              placeholder="Buscar por título, usuário ou site"
              className="pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select
            value={categoryId ?? ALL}
            onValueChange={(v) => setCategoryId(v === ALL ? undefined : v)}
          >
            <SelectTrigger className="sm:w-52" aria-label="Filtrar por categoria">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todas as categorias</SelectItem>
              {vault.categories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.name} ({category.entryCount})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {vault.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Filtrar por tag">
            {vault.tags.map(({ name, count }) => (
              <Badge key={name} variant={tag === name ? "default" : "outline"} asChild>
                <button
                  type="button"
                  aria-pressed={tag === name}
                  onClick={() => setTag(tag === name ? undefined : name)}
                >
                  #{name} <span className="opacity-60">{count}</span>
                </button>
              </Badge>
            ))}
          </div>
        )}

        {hasFilters && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {vault.loading ? (
              <Loader2Icon className="size-4 animate-spin" aria-hidden />
            ) : (
              <span aria-live="polite">
                {vault.entries.length} resultado{vault.entries.length === 1 ? "" : "s"}
              </span>
            )}
            <Button variant="ghost" size="xs" onClick={clearFilters}>
              <XIcon aria-hidden />
              Limpar filtros
            </Button>
          </div>
        )}
      </div>

      {/* Lista */}
      {vault.error ? (
        <Alert variant="destructive">
          <AlertDescription>{vault.error}</AlertDescription>
        </Alert>
      ) : vault.initialLoading ? (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
          <span className="sr-only">Carregando senhas...</span>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : vault.entries.length === 0 ? (
        <EmptyState
          filtered={hasFilters}
          onCreate={() => setForm({ open: true, entryId: null })}
          onClear={clearFilters}
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {vault.entries.map((entry) => (
            <li key={entry.id}>
              <EntryCard
                entry={entry}
                onEdit={() => setForm({ open: true, entryId: entry.id })}
                onDelete={() => setToDelete(entry)}
                onTagClick={setTag}
              />
            </li>
          ))}
        </ul>
      )}

      <EntryFormDialog
        open={form.open}
        onOpenChange={(open) => setForm((current) => ({ ...current, open }))}
        entryId={form.entryId}
        categories={vault.categories}
        tagSuggestions={vault.tags.map((t) => t.name)}
        onSaved={vault.reload}
      />

      <CategoryManagerDialog
        open={categoriesOpen}
        onOpenChange={setCategoriesOpen}
        categories={vault.categories}
        onChanged={() => {
          vault.reload();
          // Se a categoria filtrada foi excluída, o filtro deixa de fazer sentido.
          setCategoryId(undefined);
        }}
      />

      <AlertDialog open={!!toDelete} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir &quot;{toDelete?.title}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              A senha será apagada do cofre. Isso não pode ser desfeito.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting && <Loader2Icon className="animate-spin" aria-hidden />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EmptyState({
  filtered,
  onCreate,
  onClear,
}: {
  filtered: boolean;
  onCreate: () => void;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center">
      <KeyRoundIcon className="size-8 text-muted-foreground" aria-hidden />
      {filtered ? (
        <>
          <p className="font-medium">Nenhuma senha encontrada</p>
          <p className="text-sm text-muted-foreground">Tente outros termos ou limpe os filtros.</p>
          <Button variant="outline" onClick={onClear}>
            Limpar filtros
          </Button>
        </>
      ) : (
        <>
          <p className="font-medium">Seu cofre está vazio</p>
          <p className="text-sm text-muted-foreground">
            Guarde sua primeira senha. Você pode gerar uma senha forte na hora.
          </p>
          <Button onClick={onCreate}>
            <PlusIcon aria-hidden />
            Nova senha
          </Button>
        </>
      )}
    </div>
  );
}
