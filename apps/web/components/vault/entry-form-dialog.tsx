"use client";

import { useEffect, useId, useState } from "react";
import { EyeIcon, EyeOffIcon, Loader2Icon, WandSparklesIcon } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { vaultApi, type Category, type EntryDetail, type EntryInput } from "@/lib/vault-api";
import { PasswordGenerator } from "./password-generator";
import { PasswordStrength } from "./password-strength";
import { TagsInput } from "./tags-input";

const NO_CATEGORY = "__none__";

type FormErrors = Partial<Record<keyof EntryInput, string>>;

type EntryFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = nova entrada */
  entryId: string | null;
  categories: Category[];
  tagSuggestions: string[];
  onSaved: () => void;
};

export function EntryFormDialog({ open, onOpenChange, entryId, ...rest }: EntryFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{entryId ? "Editar senha" : "Nova senha"}</DialogTitle>
          <DialogDescription>
            A senha e as anotações são guardadas cifradas.
          </DialogDescription>
        </DialogHeader>
        {open &&
          (entryId ? (
            <EditEntry entryId={entryId} onDone={() => onOpenChange(false)} {...rest} />
          ) : (
            <EntryForm initial={null} onDone={() => onOpenChange(false)} {...rest} />
          ))}
      </DialogContent>
    </Dialog>
  );
}

type FormProps = Omit<EntryFormDialogProps, "open" | "onOpenChange" | "entryId"> & {
  onDone: () => void;
};

/** Carrega o detalhe (com a senha decifrada) antes de mostrar o formulário. */
function EditEntry({ entryId, ...props }: FormProps & { entryId: string }) {
  const { token } = useSession();
  const [state, setState] = useState<{ entry: EntryDetail } | { error: string } | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    vaultApi
      .getEntry(token, entryId)
      .then(({ entry }) => !cancelled && setState({ entry }))
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({ error: error instanceof ApiError ? error.message : "Erro ao carregar" });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, entryId]);

  if (!state) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <span className="sr-only">Carregando...</span>
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
    );
  }
  if ("error" in state) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{state.error}</AlertDescription>
      </Alert>
    );
  }
  return <EntryForm initial={state.entry} {...props} />;
}

function EntryForm({
  initial,
  categories,
  tagSuggestions,
  onSaved,
  onDone,
}: FormProps & { initial: EntryDetail | null }) {
  const { token } = useSession();
  const ids = useId();
  const [values, setValues] = useState<EntryInput>({
    title: initial?.title ?? "",
    username: initial?.username ?? "",
    url: initial?.url ?? "",
    password: initial?.password ?? "",
    notes: initial?.notes ?? "",
    tags: initial?.tags ?? [],
    categoryId: initial?.category?.id ?? null,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showGenerator, setShowGenerator] = useState(!initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const id = (name: string) => `${ids}-${name}`;

  function set<K extends keyof EntryInput>(key: K, value: EntryInput[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!token) return;

    const found: FormErrors = {};
    if (!values.title.trim()) found.title = "Informe um título";
    if (!values.password) found.password = "Informe a senha";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    setFormError(null);
    const payload: EntryInput = {
      ...values,
      title: values.title.trim(),
      username: values.username?.trim() || null,
      url: values.url?.trim() || null,
      notes: values.notes?.trim() || null,
    };

    try {
      if (initial) await vaultApi.updateEntry(token, initial.id, payload);
      else await vaultApi.createEntry(token, payload);
      toast.success(initial ? "Senha atualizada." : "Senha salva no cofre.");
      onSaved();
      onDone();
    } catch (error) {
      if (error instanceof ApiError && error.details.length > 0) {
        setErrors(
          Object.fromEntries(error.details.map((d) => [d.path.split(".")[0], d.message])),
        );
      } else {
        setFormError(error instanceof ApiError ? error.message : "Erro ao salvar.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field id={id("title")} label="Título" error={errors.title}>
        <Input
          id={id("title")}
          value={values.title}
          placeholder="Ex.: GitHub"
          autoFocus
          onChange={(e) => set("title", e.target.value)}
          aria-invalid={!!errors.title || undefined}
          aria-describedby={errors.title ? `${id("title")}-error` : undefined}
        />
      </Field>

      <Field id={id("username")} label="Usuário ou email" error={errors.username}>
        <Input
          id={id("username")}
          value={values.username ?? ""}
          autoComplete="off"
          onChange={(e) => set("username", e.target.value)}
        />
      </Field>

      <Field id={id("password")} label="Senha" error={errors.password}>
        <div className="flex gap-2">
          <Input
            id={id("password")}
            type={showPassword ? "text" : "password"}
            value={values.password}
            autoComplete="new-password"
            className="font-mono"
            onChange={(e) => set("password", e.target.value)}
            aria-invalid={!!errors.password || undefined}
            aria-describedby={errors.password ? `${id("password")}-error` : undefined}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((v) => !v)}
          >
            {showPassword ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
          </Button>
          <Button
            type="button"
            variant={showGenerator ? "secondary" : "outline"}
            size="icon"
            aria-label="Gerador de senhas"
            aria-expanded={showGenerator}
            onClick={() => setShowGenerator((v) => !v)}
          >
            <WandSparklesIcon aria-hidden />
          </Button>
        </div>
        <PasswordStrength password={values.password} />
        {showGenerator && (
          <PasswordGenerator
            onUse={(password) => {
              set("password", password);
              setShowGenerator(false);
            }}
          />
        )}
      </Field>

      <Field id={id("url")} label="Site (URL)" error={errors.url}>
        <Input
          id={id("url")}
          value={values.url ?? ""}
          placeholder="github.com"
          inputMode="url"
          onChange={(e) => set("url", e.target.value)}
          aria-invalid={!!errors.url || undefined}
          aria-describedby={errors.url ? `${id("url")}-error` : undefined}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={id("category")} label="Categoria" error={errors.categoryId}>
          <Select
            value={values.categoryId ?? NO_CATEGORY}
            onValueChange={(v) => set("categoryId", v === NO_CATEGORY ? null : v)}
          >
            <SelectTrigger id={id("category")} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CATEGORY}>Sem categoria</SelectItem>
              {categories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field id={id("tags")} label="Tags" error={errors.tags}>
          <TagsInput
            id={id("tags")}
            value={values.tags}
            suggestions={tagSuggestions}
            onChange={(tags) => set("tags", tags)}
          />
        </Field>
      </div>

      <Field id={id("notes")} label="Anotações" error={errors.notes}>
        <Textarea
          id={id("notes")}
          value={values.notes ?? ""}
          rows={3}
          onChange={(e) => set("notes", e.target.value)}
        />
      </Field>

      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Loader2Icon className="animate-spin" aria-hidden />}
          Salvar
        </Button>
      </DialogFooter>
    </form>
  );
}

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
