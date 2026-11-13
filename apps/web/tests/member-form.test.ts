import { describe, expect, it } from "bun:test";
import { validateMemberFields } from "@/components/admin/member-form-dialog";
import { formatCpf, formatDate } from "@/lib/format";

const valid = {
  name: "Maria Silva",
  cpf: "529.982.247-25",
  email: "",
  phone: "",
  plan: "Mensal",
  planExpiresAt: "",
  active: true,
};

describe("validateMemberFields", () => {
  it("aceita dados válidos com os campos opcionais em branco", () => {
    expect(validateMemberFields(valid)).toEqual({});
  });

  it("aponta cada campo inválido", () => {
    expect(
      validateMemberFields({
        ...valid,
        name: "M",
        cpf: "529.982.247-26",
        email: "x",
        phone: "abc",
        plan: " ",
      }),
    ).toEqual({
      name: "Informe o nome",
      cpf: "CPF inválido",
      email: "Email inválido",
      phone: "Telefone inválido",
      plan: "Informe o plano",
    });
  });
});

describe("formatação", () => {
  it("aplica a máscara do CPF enquanto digita", () => {
    expect(formatCpf("529")).toBe("529");
    expect(formatCpf("5299822")).toBe("529.982.2");
    expect(formatCpf("52998224725")).toBe("529.982.247-25");
    expect(formatCpf("529.982.247-25999")).toBe("529.982.247-25");
  });

  it("mostra a data no formato brasileiro sem mudar o dia", () => {
    expect(formatDate("2026-12-31")).toBe("31/12/2026");
    expect(formatDate(null)).toBeNull();
  });
});
