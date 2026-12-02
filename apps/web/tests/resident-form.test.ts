import { describe, expect, it } from "bun:test";
import { validateResidentFields } from "@/components/admin/resident-form-dialog";
import { formatCpf, normalizePlate } from "@/lib/format";

const valid = {
  name: "Maria Silva",
  cpf: "529.982.247-25",
  email: "",
  phone: "",
  unit: "Bloco B, apto 302",
  vehiclePlate: "",
  active: true,
};

describe("validateResidentFields", () => {
  it("aceita dados válidos com os campos opcionais em branco", () => {
    expect(validateResidentFields(valid)).toEqual({});
  });

  it("aceita placa antiga e Mercosul, com ou sem hífen", () => {
    expect(validateResidentFields({ ...valid, vehiclePlate: "abc-1234" })).toEqual({});
    expect(validateResidentFields({ ...valid, vehiclePlate: "ABC1D23" })).toEqual({});
  });

  it("aponta cada campo inválido", () => {
    expect(
      validateResidentFields({
        ...valid,
        name: "M",
        cpf: "529.982.247-26",
        email: "x",
        phone: "abc",
        unit: " ",
        vehiclePlate: "AB12345",
      }),
    ).toEqual({
      name: "Informe o nome",
      cpf: "CPF inválido",
      email: "Email inválido",
      phone: "Telefone inválido",
      unit: "Informe a unidade",
      vehiclePlate: "Placa inválida",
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

  it("normaliza a placa como a API guarda", () => {
    expect(normalizePlate("abc-1d23")).toBe("ABC1D23");
    expect(normalizePlate(" abc 1234 ")).toBe("ABC1234");
  });
});
