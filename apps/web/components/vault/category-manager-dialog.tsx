"use client";

import { useState } from "react";
import { CheckIcon, PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { vaultApi, type Category } from "@/lib/vault-api";

export function CategoryManagerDialog({
  open,
  onOpenChange,
  categories,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: Category[];
  onChanged: () => void;
}) {
  const { token } = useSession();
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      onChanged();
      return true;
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Algo deu errado.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    const name = newName.trim();
    if (!token || !name) return;
    if (await run(() => vaultApi.createCategory(token, name), "Categoria criada.")) setNewName("");
  }

  async function rename(event: React.FormEvent) {
    event.preventDefault();
    const name = editing?.name.trim();
    if (!token || !editing || !name) return;
    if (await run(() => vaultApi.renameCategory(token, editing.id, name), "Categoria renomeada.")) {
      setEditing(null);
    }
  }

  function remove(category: Category) {
    if (!token) return;
    void run(() => vaultApi.deleteCategory(token, category.id), "Categoria excluída.");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Categorias</DialogTitle>
          <DialogDescription>
            Ao excluir uma categoria, as senhas dela continuam no cofre, sem categoria.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={create} className="flex items-end gap-2">
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor="new-category">Nova categoria</Label>
            <Input
              id="new-category"
              value={newName}
              maxLength={40}
              placeholder="Ex.: Trabalho"
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={busy || !newName.trim()}>
            <PlusIcon aria-hidden />
            Adicionar
          </Button>
        </form>

        {categories.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma categoria ainda.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">
            {categories.map((category) => (
              <li key={category.id} className="flex items-center gap-2 px-3 py-2">
                {editing?.id === category.id ? (
                  <form onSubmit={rename} className="flex flex-1 items-center gap-2">
                    <Input
                      aria-label={`Novo nome para ${category.name}`}
                      value={editing.name}
                      maxLength={40}
                      autoFocus
                      onChange={(e) => setEditing({ id: category.id, name: e.target.value })}
                    />
                    <Button type="submit" size="icon-sm" aria-label="Salvar nome" disabled={busy}>
                      <CheckIcon aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Cancelar"
                      onClick={() => setEditing(null)}
                    >
                      <XIcon aria-hidden />
                    </Button>
                  </form>
                ) : (
                  <>
                    <span className="flex-1 truncate">{category.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {category.entryCount} {category.entryCount === 1 ? "senha" : "senhas"}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Renomear ${category.name}`}
                      onClick={() => setEditing({ id: category.id, name: category.name })}
                    >
                      <PencilIcon aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Excluir ${category.name}`}
                      disabled={busy}
                      onClick={() => remove(category)}
                    >
                      <Trash2Icon aria-hidden />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
