"use client";

import { useEffect, useRef, useState } from "react";
import {
  CopyIcon,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  KeyRoundIcon,
  Loader2Icon,
  MoreVerticalIcon,
  PencilIcon,
  StickyNoteIcon,
  Trash2Icon,
  UserIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError } from "@/lib/api";
import { copyToClipboard } from "@/lib/clipboard";
import { useSession } from "@/lib/session";
import { vaultApi, type EntrySummary } from "@/lib/vault-api";
import { toast } from "sonner";

const REVEAL_SECONDS = 15;

/** Hostname legível para exibição (github.com em vez da URL inteira). */
function displayHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function EntryCard({
  entry,
  onEdit,
  onDelete,
  onTagClick,
}: {
  entry: EntrySummary;
  onEdit: () => void;
  onDelete: () => void;
  onTagClick: (tag: string) => void;
}) {
  const { token } = useSession();
  const [revealed, setRevealed] = useState<string | null>(null);
  const [loadingPassword, setLoadingPassword] = useState(false);
  const hideTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  /** A listagem não traz a senha: busca o detalhe sob demanda. */
  async function fetchPassword() {
    if (!token) return null;
    setLoadingPassword(true);
    try {
      const { entry: detail } = await vaultApi.getEntry(token, entry.id);
      return detail.password;
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Erro ao buscar a senha.");
      return null;
    } finally {
      setLoadingPassword(false);
    }
  }

  async function copyPassword() {
    const password = revealed ?? (await fetchPassword());
    if (password) await copyToClipboard(password, "Senha");
  }

  async function toggleReveal() {
    window.clearTimeout(hideTimer.current);
    if (revealed) {
      setRevealed(null);
      return;
    }
    const password = await fetchPassword();
    if (!password) return;
    setRevealed(password);
    // Esconde de novo sozinho para não ficar exposta na tela.
    hideTimer.current = window.setTimeout(() => setRevealed(null), REVEAL_SECONDS * 1000);
  }

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2">
          <KeyRoundIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate">{entry.title}</span>
          {entry.category && <Badge variant="outline">{entry.category.name}</Badge>}
        </CardTitle>
        <CardAction>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Ações de ${entry.title}`}>
                <MoreVerticalIcon aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onEdit}>
                <PencilIcon aria-hidden />
                Editar
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2Icon aria-hidden />
                Excluir
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        <dl className="grid gap-2 text-sm">
          {entry.username && (
            <div className="flex items-center gap-2">
              <dt className="sr-only">Usuário</dt>
              <UserIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <dd className="min-w-0 flex-1 truncate">{entry.username}</dd>
              <IconButton
                label="Copiar usuário"
                onClick={() => copyToClipboard(entry.username!, "Usuário")}
              >
                <CopyIcon aria-hidden />
              </IconButton>
            </div>
          )}

          <div className="flex items-center gap-2">
            <dt className="sr-only">Senha</dt>
            <KeyRoundIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <dd className="min-w-0 flex-1 truncate font-mono" aria-live="polite">
              {revealed ?? "••••••••••••"}
            </dd>
            {loadingPassword && (
              <Loader2Icon className="size-4 animate-spin text-muted-foreground" aria-hidden />
            )}
            <IconButton label={revealed ? "Ocultar senha" : "Mostrar senha"} onClick={toggleReveal}>
              {revealed ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
            </IconButton>
            <IconButton label="Copiar senha" onClick={copyPassword}>
              <CopyIcon aria-hidden />
            </IconButton>
          </div>

          {entry.url && (
            <div className="flex items-center gap-2">
              <dt className="sr-only">Site</dt>
              <ExternalLinkIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <dd className="min-w-0 flex-1 truncate">
                <a
                  href={entry.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline-offset-4 hover:underline"
                >
                  {displayHost(entry.url)}
                </a>
              </dd>
            </div>
          )}
        </dl>

        {(entry.tags.length > 0 || entry.hasNotes) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {entry.tags.map((tag) => (
              <Badge key={tag} variant="secondary" asChild>
                <button type="button" onClick={() => onTagClick(tag)} aria-label={`Filtrar pela tag ${tag}`}>
                  #{tag}
                </button>
              </Badge>
            ))}
            {entry.hasNotes && (
              <Badge variant="ghost" className="text-muted-foreground">
                <StickyNoteIcon aria-hidden />
                Anotações
              </Badge>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon-xs" aria-label={label} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
