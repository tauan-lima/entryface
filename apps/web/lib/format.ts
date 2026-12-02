/** Formatação para exibição (o banco guarda só os dígitos do CPF e a placa sem hífen). */

export function onlyDigits(value: string) {
  return value.replace(/\D/g, "");
}

/** Máscara de CPF enquanto digita: 000.000.000-00. */
export function formatCpf(value: string) {
  const digits = onlyDigits(value).slice(0, 11);
  return digits
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

/** "abc-1d23" -> "ABC1D23": o formato em que a API guarda a placa. */
export function normalizePlate(value: string) {
  return value.replace(/[\s-]/g, "").toUpperCase();
}

export function formatDateTime(iso: string | null) {
  if (!iso) return null;
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(
    new Date(iso),
  );
}
