/** Formatação para exibição (o banco guarda só os dígitos do CPF e datas AAAA-MM-DD). */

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

/** "2026-12-31" -> "31/12/2026" (sem passar por Date, para não mudar de dia com o fuso). */
export function formatDate(isoDate: string | null) {
  if (!isoDate) return null;
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

export function formatDateTime(iso: string | null) {
  if (!iso) return null;
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(
    new Date(iso),
  );
}
