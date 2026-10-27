"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon, ArrowRightIcon, InfoIcon } from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/auth-shell";
import { PinInput } from "@/components/auth/pin-input";
import { RedirectIfAuthenticated } from "@/components/auth/redirect-if-authenticated";
import { FaceCamera, type FaceCaptureResult } from "@/components/face/face-camera";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, authApi } from "@/lib/api";
import { useSession } from "@/lib/session";

type Fields = { name: string; email: string; pin: string; pinConfirmation: string };
type Errors = Partial<Record<keyof Fields, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateRegisterFields(fields: Fields): Errors {
  const errors: Errors = {};
  if (fields.name.trim().length < 2) errors.name = "Informe seu nome";
  if (!EMAIL_PATTERN.test(fields.email.trim())) errors.email = "Email inválido";
  if (!/^\d{6}$/.test(fields.pin)) errors.pin = "O PIN precisa ter 6 dígitos";
  else if (fields.pin !== fields.pinConfirmation) {
    errors.pinConfirmation = "Os PINs não conferem";
  }
  return errors;
}

export function RegisterFlow() {
  const router = useRouter();
  const { signIn } = useSession();
  const [step, setStep] = useState<"details" | "face">("details");
  const [fields, setFields] = useState<Fields>({
    name: "",
    email: "",
    pin: "",
    pinConfirmation: "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const update = (field: keyof Fields) => (value: string) => {
    setFields((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  function goToFace(event: React.FormEvent) {
    event.preventDefault();
    const found = validateRegisterFields(fields);
    setErrors(found);
    if (Object.keys(found).length === 0) {
      setSubmitError(null);
      setStep("face");
    }
  }

  async function register({ neutral }: FaceCaptureResult) {
    setSubmitError(null);
    try {
      const session = await authApi.register({
        name: fields.name.trim(),
        email: fields.email.trim(),
        pin: fields.pin,
        faceDescriptor: neutral.descriptor,
      });
      signIn(session);
      toast.success(`Bem-vindo(a), ${session.user.name}! Seu rosto foi cadastrado.`);
      router.replace("/vault");
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      // Erros de dados voltam para o primeiro passo com o campo marcado.
      if (error.status === 409) {
        setErrors({ email: error.message });
        setStep("details");
      } else if (error.status === 400 && error.details.some((d) => d.path !== "faceDescriptor")) {
        setErrors({
          name: error.fieldError("name"),
          email: error.fieldError("email"),
          pin: error.fieldError("pin"),
        });
        setStep("details");
      } else {
        setSubmitError(error.message);
      }
      throw error;
    }
  }

  return (
    <AuthShell
      title={step === "details" ? "Criar conta" : "Cadastre seu rosto"}
      description={
        step === "details"
          ? "Passo 1 de 2: seus dados e um PIN de reserva."
          : "Passo 2 de 2: olhe para a câmera para registrar seu rosto."
      }
      footer={
        <span>
          Já tem conta?{" "}
          <Link href="/login" className="font-medium text-foreground underline underline-offset-4">
            Entrar
          </Link>
        </span>
      }
    >
      <RedirectIfAuthenticated />

      {step === "details" ? (
        <form onSubmit={goToFace} noValidate className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="name">Nome</Label>
            <Input
              id="name"
              autoComplete="name"
              value={fields.name}
              onChange={(e) => update("name")(e.target.value)}
              aria-invalid={!!errors.name || undefined}
              aria-describedby={errors.name ? "name-error" : undefined}
            />
            <FieldError id="name-error" message={errors.name} />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={fields.email}
              onChange={(e) => update("email")(e.target.value)}
              aria-invalid={!!errors.email || undefined}
              aria-describedby={errors.email ? "email-error" : undefined}
            />
            <FieldError id="email-error" message={errors.email} />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="pin">PIN de reserva (6 dígitos)</Label>
            <PinInput
              id="pin"
              value={fields.pin}
              onChange={update("pin")}
              invalid={!!errors.pin}
              aria-describedby={errors.pin ? "pin-error" : "pin-hint"}
            />
            {errors.pin ? (
              <FieldError id="pin-error" message={errors.pin} />
            ) : (
              <p id="pin-hint" className="text-xs text-muted-foreground">
                Usado quando a câmera falhar ou o rosto não for reconhecido.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="pinConfirmation">Confirme o PIN</Label>
            <PinInput
              id="pinConfirmation"
              value={fields.pinConfirmation}
              onChange={update("pinConfirmation")}
              invalid={!!errors.pinConfirmation}
              aria-describedby={errors.pinConfirmation ? "pinConfirmation-error" : undefined}
            />
            <FieldError id="pinConfirmation-error" message={errors.pinConfirmation} />
          </div>

          <Button type="submit" size="lg">
            Continuar
            <ArrowRightIcon aria-hidden />
          </Button>
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          <Alert>
            <InfoIcon aria-hidden />
            <AlertDescription>
              A imagem fica no seu navegador. Só um vetor numérico do rosto é enviado,
              e ele é guardado cifrado.
            </AlertDescription>
          </Alert>

          <FaceCamera
            samples={5}
            captureLabel="Cadastrar meu rosto"
            onCapture={register}
          />

          {submitError && (
            <Alert variant="destructive">
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          )}

          <Button type="button" variant="ghost" onClick={() => setStep("details")}>
            <ArrowLeftIcon aria-hidden />
            Voltar aos dados
          </Button>
        </div>
      )}
    </AuthShell>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
}
