"use client";

import { useId, useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon, InfoIcon, Loader2Icon, ScanFaceIcon } from "lucide-react";
import { toast } from "sonner";
import { FaceCamera, type FaceCaptureResult } from "@/components/face/face-camera";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { ApiError } from "@/lib/api";
import { isValidCpf } from "@/lib/cpf";
import { formatCpf, onlyDigits } from "@/lib/format";
import { membersApi, type Member, type MemberInput } from "@/lib/members-api";
import { useSession } from "@/lib/session";

export type MemberFields = {
  name: string;
  cpf: string;
  email: string;
  phone: string;
  plan: string;
  planExpiresAt: string;
  active: boolean;
};

type TextField = Exclude<keyof MemberFields, "active">;
type Errors = Partial<Record<TextField, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[\d\s()+-]{8,20}$/;
const PLAN_SUGGESTIONS = ["Mensal", "Trimestral", "Semestral", "Anual"];

export function validateMemberFields(fields: MemberFields): Errors {
  const errors: Errors = {};
  if (fields.name.trim().length < 2) errors.name = "Informe o nome";
  if (!isValidCpf(fields.cpf)) errors.cpf = "CPF inválido";
  if (fields.email.trim() && !EMAIL_PATTERN.test(fields.email.trim())) {
    errors.email = "Email inválido";
  }
  if (fields.phone.trim() && !PHONE_PATTERN.test(fields.phone.trim())) {
    errors.phone = "Telefone inválido";
  }
  if (!fields.plan.trim()) errors.plan = "Informe o plano";
  return errors;
}

function toInput(fields: MemberFields): MemberInput {
  return {
    name: fields.name.trim(),
    cpf: onlyDigits(fields.cpf),
    email: fields.email.trim() || null,
    phone: fields.phone.trim() || null,
    plan: fields.plan.trim(),
    planExpiresAt: fields.planExpiresAt || null,
    active: fields.active,
  };
}

type MemberFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = novo aluno */
  member: Member | null;
  onSaved: () => void;
};

export function MemberFormDialog({ open, onOpenChange, member, onSaved }: MemberFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        {open && (
          <MemberForm
            key={member?.id ?? "new"}
            member={member}
            onDone={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MemberForm({
  member,
  onDone,
  onSaved,
}: {
  member: Member | null;
  onDone: () => void;
  onSaved: () => void;
}) {
  const { token } = useSession();
  const ids = useId();
  const id = (name: string) => `${ids}-${name}`;
  const [step, setStep] = useState<"details" | "face">("details");
  const [fields, setFields] = useState<MemberFields>({
    name: member?.name ?? "",
    cpf: formatCpf(member?.cpf ?? ""),
    email: member?.email ?? "",
    phone: member?.phone ?? "",
    plan: member?.plan ?? "",
    planExpiresAt: member?.planExpiresAt ?? "",
    active: member?.active ?? true,
  });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function set<K extends keyof MemberFields>(key: K, value: MemberFields[K]) {
    setFields((current) => ({ ...current, [key]: value }));
    if (key !== "active") setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function validate() {
    const found = validateMemberFields(fields);
    setErrors(found);
    return Object.keys(found).length === 0;
  }

  /** Erros de dados voltam para o formulário com o campo marcado; devolve true se tratou. */
  function handleApiError(error: unknown) {
    if (!(error instanceof ApiError)) return false;
    const fieldErrors = Object.fromEntries(
      error.details
        .filter((detail) => detail.path !== "faceDescriptor")
        .map((detail) => [detail.path, detail.message]),
    ) as Errors;

    if (error.status === 409 && error.message.includes("CPF")) {
      setErrors({ cpf: error.message });
      setStep("details");
    } else if (error.status === 400 && Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      setStep("details");
    } else {
      setFormError(error.message);
    }
    return true;
  }

  function finish(message: string) {
    toast.success(message);
    onSaved();
    onDone();
  }

  async function saveDetails(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (!validate()) return;
    // Novo aluno: o rosto é obrigatório, então segue para a câmera.
    if (!member) {
      setStep("face");
      return;
    }
    if (!token) return;
    setSaving(true);
    try {
      await membersApi.update(token, member.id, toInput(fields));
      finish("Aluno atualizado.");
    } catch (error) {
      if (!handleApiError(error)) setFormError("Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  function goToFace() {
    setFormError(null);
    if (validate()) setStep("face");
  }

  async function saveWithFace({ neutral }: FaceCaptureResult) {
    if (!token) return;
    setFormError(null);
    const input = { ...toInput(fields), faceDescriptor: neutral.descriptor };
    try {
      if (member) {
        await membersApi.update(token, member.id, input);
        finish("Rosto e dados atualizados.");
      } else {
        await membersApi.create(token, input);
        finish(`${input.name} foi cadastrado(a).`);
      }
    } catch (error) {
      handleApiError(error);
      throw error;
    }
  }

  const title = member ? "Editar aluno" : "Novo aluno";

  if (step === "face") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{member ? "Recadastrar rosto" : "Cadastrar rosto"}</DialogTitle>
          <DialogDescription>
            Peça para {fields.name.trim() || "o aluno"} olhar de frente para a câmera, sozinho
            no enquadramento.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Alert>
            <InfoIcon aria-hidden />
            <AlertDescription>
              A imagem não sai deste computador. Só um vetor numérico do rosto é enviado, e ele
              é guardado cifrado.
            </AlertDescription>
          </Alert>
          <FaceCamera
            samples={5}
            captureLabel={member ? "Salvar novo rosto" : "Cadastrar rosto e salvar"}
            onCapture={saveWithFace}
          />
          {formError && (
            <Alert variant="destructive">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}
          <Button type="button" variant="ghost" onClick={() => setStep("details")}>
            <ArrowLeftIcon aria-hidden />
            Voltar aos dados
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {member
            ? "Altere os dados ou recadastre o rosto do aluno."
            : "Passo 1 de 2: dados e plano. Depois, o rosto."}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={saveDetails} noValidate className="flex flex-col gap-4">
        <Field id={id("name")} label="Nome" error={errors.name}>
          <Input
            id={id("name")}
            value={fields.name}
            autoFocus
            autoComplete="off"
            onChange={(e) => set("name", e.target.value)}
            aria-invalid={!!errors.name || undefined}
            aria-describedby={errors.name ? `${id("name")}-error` : undefined}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={id("cpf")} label="CPF" error={errors.cpf}>
            <Input
              id={id("cpf")}
              value={fields.cpf}
              inputMode="numeric"
              placeholder="000.000.000-00"
              autoComplete="off"
              onChange={(e) => set("cpf", formatCpf(e.target.value))}
              aria-invalid={!!errors.cpf || undefined}
              aria-describedby={errors.cpf ? `${id("cpf")}-error` : undefined}
            />
          </Field>
          <Field id={id("phone")} label="Telefone (opcional)" error={errors.phone}>
            <Input
              id={id("phone")}
              value={fields.phone}
              type="tel"
              placeholder="(11) 98888-7777"
              autoComplete="off"
              onChange={(e) => set("phone", e.target.value)}
              aria-invalid={!!errors.phone || undefined}
              aria-describedby={errors.phone ? `${id("phone")}-error` : undefined}
            />
          </Field>
        </div>

        <Field id={id("email")} label="Email (opcional)" error={errors.email}>
          <Input
            id={id("email")}
            value={fields.email}
            type="email"
            autoComplete="off"
            onChange={(e) => set("email", e.target.value)}
            aria-invalid={!!errors.email || undefined}
            aria-describedby={errors.email ? `${id("email")}-error` : undefined}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={id("plan")} label="Plano" error={errors.plan}>
            <Input
              id={id("plan")}
              value={fields.plan}
              list={id("plan-suggestions")}
              placeholder="Ex.: Mensal"
              autoComplete="off"
              onChange={(e) => set("plan", e.target.value)}
              aria-invalid={!!errors.plan || undefined}
              aria-describedby={errors.plan ? `${id("plan")}-error` : undefined}
            />
            <datalist id={id("plan-suggestions")}>
              {PLAN_SUGGESTIONS.map((plan) => (
                <option key={plan} value={plan} />
              ))}
            </datalist>
          </Field>
          <Field id={id("planExpiresAt")} label="Vencimento do plano" error={errors.planExpiresAt}>
            <Input
              id={id("planExpiresAt")}
              type="date"
              value={fields.planExpiresAt}
              onChange={(e) => set("planExpiresAt", e.target.value)}
              aria-describedby={`${id("planExpiresAt")}-hint`}
            />
            <p id={`${id("planExpiresAt")}-hint`} className="text-xs text-muted-foreground">
              Em branco: o plano não vence.
            </p>
          </Field>
        </div>

        <div className="flex items-start gap-3">
          <Checkbox
            id={id("active")}
            checked={fields.active}
            onCheckedChange={(checked) => set("active", checked === true)}
            className="mt-0.5"
          />
          <div className="flex flex-col gap-1">
            <Label htmlFor={id("active")}>Aluno ativo</Label>
            <p className="text-xs text-muted-foreground">
              Aluno inativo não passa na catraca, mesmo com o plano em dia.
            </p>
          </div>
        </div>

        {formError && (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onDone}>
            Cancelar
          </Button>
          {member && (
            <Button type="button" variant="secondary" onClick={goToFace} disabled={saving}>
              <ScanFaceIcon aria-hidden />
              Recadastrar rosto
            </Button>
          )}
          <Button type="submit" disabled={saving}>
            {saving && <Loader2Icon className="animate-spin" aria-hidden />}
            {member ? (
              "Salvar"
            ) : (
              <>
                Continuar
                <ArrowRightIcon aria-hidden />
              </>
            )}
          </Button>
        </DialogFooter>
      </form>
    </>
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
