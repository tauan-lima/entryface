"use client";

import { useState } from "react";
import { CopyIcon, RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { copyToClipboard } from "@/lib/clipboard";
import {
  DEFAULT_PASSWORD_OPTIONS,
  generatePassword,
  MAX_LENGTH,
  MIN_LENGTH,
  type PasswordOptions,
} from "@/lib/password-generator";
import { PasswordStrength } from "./password-strength";

const toggles = [
  { key: "lowercase", label: "Minúsculas (a-z)" },
  { key: "uppercase", label: "Maiúsculas (A-Z)" },
  { key: "digits", label: "Números (0-9)" },
  { key: "symbols", label: "Símbolos (!@#)" },
  { key: "excludeAmbiguous", label: "Evitar parecidos (0/O, 1/l)" },
] as const;

type ToggleKey = (typeof toggles)[number]["key"];

/** Gera senhas fortes; "Usar esta senha" devolve para o formulário. */
export function PasswordGenerator({ onUse }: { onUse: (password: string) => void }) {
  const [options, setOptions] = useState<PasswordOptions>(DEFAULT_PASSWORD_OPTIONS);
  const [password, setPassword] = useState(() => generatePassword(DEFAULT_PASSWORD_OPTIONS));

  function apply(next: PasswordOptions) {
    setOptions(next);
    setPassword(generatePassword(next));
  }

  function toggle(key: ToggleKey, checked: boolean) {
    const next = { ...options, [key]: checked };
    // Pelo menos um conjunto de caracteres precisa continuar ligado.
    const hasCharset = next.lowercase || next.uppercase || next.digits || next.symbols;
    if (hasCharset) apply(next);
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border bg-muted/40 p-3">
      <div className="flex items-center gap-2">
        <output
          aria-label="Senha gerada"
          className="min-w-0 flex-1 truncate rounded-md bg-background px-2 py-1.5 font-mono text-sm"
        >
          {password}
        </output>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Gerar outra senha"
          onClick={() => setPassword(generatePassword(options))}
        >
          <RefreshCwIcon aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Copiar senha gerada"
          onClick={() => copyToClipboard(password, "Senha")}
        >
          <CopyIcon aria-hidden />
        </Button>
      </div>

      <PasswordStrength password={password} />

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label id="length-label">Tamanho</Label>
          <span className="text-sm tabular-nums text-muted-foreground">{options.length}</span>
        </div>
        <Slider
          aria-labelledby="length-label"
          min={MIN_LENGTH}
          max={MAX_LENGTH}
          step={1}
          value={[options.length]}
          onValueChange={([length]) => apply({ ...options, length: length ?? options.length })}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {toggles.map(({ key, label }) => (
          <div key={key} className="flex items-center gap-2">
            <Checkbox
              id={`gen-${key}`}
              checked={!!options[key]}
              onCheckedChange={(checked) => toggle(key, checked === true)}
            />
            <Label htmlFor={`gen-${key}`} className="font-normal">
              {label}
            </Label>
          </div>
        ))}
      </div>

      <Button type="button" variant="secondary" onClick={() => onUse(password)}>
        Usar esta senha
      </Button>
    </div>
  );
}
