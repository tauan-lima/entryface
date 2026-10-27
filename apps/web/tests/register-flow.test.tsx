import { describe, expect, it } from "bun:test";
import { validateRegisterFields } from "@/app/register/register-flow";

const valid = {
  name: "Maria",
  email: "maria@example.com",
  pin: "123456",
  pinConfirmation: "123456",
};

describe("validateRegisterFields", () => {
  it("aceita dados válidos", () => {
    expect(validateRegisterFields(valid)).toEqual({});
  });

  it("aponta cada campo inválido", () => {
    expect(
      validateRegisterFields({ name: "M", email: "x", pin: "12", pinConfirmation: "" }),
    ).toEqual({
      name: "Informe seu nome",
      email: "Email inválido",
      pin: "O PIN precisa ter 6 dígitos",
    });
  });

  it("exige que a confirmação do PIN confira", () => {
    expect(validateRegisterFields({ ...valid, pinConfirmation: "654321" })).toEqual({
      pinConfirmation: "Os PINs não conferem",
    });
  });
});
