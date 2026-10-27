"use client";

import { useContext } from "react";
import { OTPInputContext, REGEXP_ONLY_DIGITS } from "input-otp";
import { InputOTP, InputOTPGroup } from "@/components/ui/input-otp";
import { cn } from "@/lib/utils";

type PinInputProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  "aria-describedby"?: string;
  "aria-label"?: string;
};

/** Slot igual ao InputOTPSlot do shadcn, mas mostra "•" no lugar do dígito. */
function MaskedSlot({ index, invalid }: { index: number; invalid?: boolean }) {
  const context = useContext(OTPInputContext);
  const { char, hasFakeCaret, isActive } = context?.slots[index] ?? {};

  return (
    <div
      data-active={isActive}
      aria-invalid={invalid || undefined}
      className={cn(
        "relative flex size-10 items-center justify-center border-y border-r border-input text-lg transition-all outline-none first:rounded-l-lg first:border-l last:rounded-r-lg aria-invalid:border-destructive data-[active=true]:z-10 data-[active=true]:border-ring data-[active=true]:ring-3 data-[active=true]:ring-ring/50 dark:bg-input/30",
      )}
    >
      {char ? "•" : null}
      {hasFakeCaret && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-4 w-px animate-caret-blink bg-foreground duration-1000" />
        </div>
      )}
    </div>
  );
}

/** PIN numérico de 6 dígitos, mascarado. */
export function PinInput({ id, value, onChange, invalid, ...props }: PinInputProps) {
  return (
    <InputOTP
      id={id}
      maxLength={6}
      pattern={REGEXP_ONLY_DIGITS}
      inputMode="numeric"
      autoComplete="off"
      value={value}
      onChange={onChange}
      aria-invalid={invalid || undefined}
      {...props}
    >
      <InputOTPGroup>
        {Array.from({ length: 6 }, (_, index) => (
          <MaskedSlot key={index} index={index} invalid={invalid} />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}
