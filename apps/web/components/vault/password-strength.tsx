import { estimateStrength } from "@/lib/password-generator";
import { cn } from "@/lib/utils";

const colors = ["bg-red-500", "bg-orange-500", "bg-yellow-500", "bg-lime-500", "bg-emerald-500"];

export function PasswordStrength({ password }: { password: string }) {
  if (!password) return null;
  const { score, label } = estimateStrength(password);

  return (
    <div className="flex items-center gap-2" aria-live="polite">
      <div className="flex flex-1 gap-1" aria-hidden>
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className={cn("h-1.5 flex-1 rounded-full", i <= score ? colors[score] : "bg-muted")}
          />
        ))}
      </div>
      <span className="text-xs text-muted-foreground">Força: {label}</span>
    </div>
  );
}
