import { toast } from "sonner";

/** Copia para a área de transferência com feedback; não loga o conteúdo. */
export async function copyToClipboard(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copiado.`);
  } catch {
    toast.error("Não foi possível copiar. Verifique a permissão da área de transferência.");
  }
}
