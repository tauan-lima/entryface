"use client";

import { useEffect, useState } from "react";
import {
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  UsersIcon,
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
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, type AccessStatus } from "@/lib/api";
import { formatCpf, formatDateTime } from "@/lib/format";
import { residentsApi, type Resident } from "@/lib/residents-api";
import { useSession } from "@/lib/session";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { ResidentFormDialog } from "./resident-form-dialog";

const statusBadge: Record<AccessStatus, { label: string; variant: "default" | "secondary" }> = {
  granted: { label: "Liberado", variant: "default" },
  inactive: { label: "Inativo", variant: "secondary" },
};

type Loaded = { key: string; residents: Resident[] } | { key: string; error: string };

export function ResidentsView() {
  const { token } = useSession();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [form, setForm] = useState<{ open: boolean; resident: Resident | null }>({
    open: false,
    resident: null,
  });
  const [toDelete, setToDelete] = useState<Resident | null>(null);
  const [deleting, setDeleting] = useState(false);

  // "Carregando" é derivado da chave: a lista anterior fica na tela até a nova chegar.
  const requestKey = `${debouncedSearch}|${version}`;
  const loading = loaded?.key !== requestKey;

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    residentsApi
      .list(token, debouncedSearch || undefined)
      .then(({ residents }) => {
        if (!cancelled) setLoaded({ key: requestKey, residents });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof ApiError ? error.message : "Erro ao carregar os moradores";
        setLoaded({ key: requestKey, error: message });
      });
    return () => {
      cancelled = true;
    };
  }, [token, debouncedSearch, requestKey]);

  const reload = () => setVersion((v) => v + 1);
  const residents = loaded && "residents" in loaded ? loaded.residents : [];
  const error = loaded && "error" in loaded ? loaded.error : null;

  async function confirmDelete() {
    if (!token || !toDelete) return;
    setDeleting(true);
    try {
      await residentsApi.remove(token, toDelete.id);
      toast.success(`${toDelete.name} foi excluído(a).`);
      reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Erro ao excluir.");
    } finally {
      setDeleting(false);
      setToDelete(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Moradores</h1>
          <p className="text-sm text-muted-foreground">
            Cadastre o morador e o rosto dele para abrir a cancela do estacionamento.
          </p>
        </div>
        <Button onClick={() => setForm({ open: true, resident: null })}>
          <PlusIcon aria-hidden />
          Novo morador
        </Button>
      </div>

      <div className="flex items-center gap-3" role="search">
        <div className="relative flex-1">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Buscar por nome, unidade, placa ou CPF"
            placeholder="Buscar por nome, unidade, placa ou CPF"
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {loading && loaded && (
          <Loader2Icon className="size-4 animate-spin text-muted-foreground" aria-hidden />
        )}
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : !loaded ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          <span className="sr-only">Carregando moradores...</span>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : residents.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center">
          <UsersIcon className="size-8 text-muted-foreground" aria-hidden />
          {debouncedSearch ? (
            <p className="font-medium">Nenhum morador encontrado</p>
          ) : (
            <>
              <p className="font-medium">Nenhum morador cadastrado</p>
              <Button onClick={() => setForm({ open: true, resident: null })}>
                <PlusIcon aria-hidden />
                Novo morador
              </Button>
            </>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Nome</th>
                <th className="px-4 py-2 font-medium">Unidade</th>
                <th className="px-4 py-2 font-medium">Placa</th>
                <th className="px-4 py-2 font-medium">CPF</th>
                <th className="px-4 py-2 font-medium">Situação</th>
                <th className="px-4 py-2 font-medium">Último acesso</th>
                <th className="px-4 py-2">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {residents.map((resident) => {
                const badge = statusBadge[resident.status];
                return (
                  <tr key={resident.id} className="border-t">
                    <td className="px-4 py-2 font-medium">{resident.name}</td>
                    <td className="px-4 py-2">{resident.unit}</td>
                    <td className="px-4 py-2 whitespace-nowrap font-mono">
                      {resident.vehiclePlate ?? <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap tabular-nums">
                      {formatCpf(resident.cpf)}
                    </td>
                    <td className="px-4 py-2">
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap text-muted-foreground tabular-nums">
                      {formatDateTime(resident.lastAccessAt) ?? "Nunca"}
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Editar ${resident.name}`}
                          onClick={() => setForm({ open: true, resident })}
                        >
                          <PencilIcon aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Excluir ${resident.name}`}
                          onClick={() => setToDelete(resident)}
                        >
                          <Trash2Icon aria-hidden />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ResidentFormDialog
        open={form.open}
        onOpenChange={(open) => setForm((current) => ({ ...current, open }))}
        resident={form.resident}
        onSaved={reload}
      />

      <AlertDialog open={!!toDelete} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {toDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Os dados e o rosto do morador serão apagados e a cancela não abrirá mais para ele.
              Isso não pode ser desfeito.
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
