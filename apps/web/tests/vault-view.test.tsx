import { afterAll, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { saveSession } from "@/lib/session-store";
import { vaultApi, type EntryDetail, type EntrySummary } from "@/lib/vault-api";

mock.module("next/navigation", () => ({ useRouter: () => ({ replace: mock(), push: mock() }) }));

const github: EntrySummary = {
  id: "e1",
  title: "GitHub",
  username: "maria",
  url: "https://github.com",
  tags: ["dev"],
  hasNotes: false,
  category: { id: "c1", name: "Trabalho" },
  createdAt: "",
  updatedAt: "",
};
const detail: EntryDetail = { ...github, password: "S3nh@Secreta", notes: null };

const listEntries = spyOn(vaultApi, "listEntries");
const getEntry = spyOn(vaultApi, "getEntry");
const createEntry = spyOn(vaultApi, "createEntry");
const deleteEntry = spyOn(vaultApi, "deleteEntry");
const listCategories = spyOn(vaultApi, "listCategories");
const listTags = spyOn(vaultApi, "listTags");
afterAll(() => mock.restore());

const { VaultView } = await import("@/components/vault/vault-view");
const { Providers } = await import("@/components/providers");

function renderVault() {
  return render(
    <Providers>
      <VaultView />
    </Providers>,
  );
}

beforeEach(() => {
  saveSession({
    token: "jwt",
    expiresIn: 3600,
    user: { id: "u1", email: "maria@example.com", name: "Maria", createdAt: "" },
  });
  listEntries.mockReset();
  listEntries.mockImplementation(async () => ({ entries: [github] }));
  getEntry.mockImplementation(async () => ({ entry: detail }));
  createEntry.mockReset();
  createEntry.mockImplementation(async () => ({ entry: detail }));
  deleteEntry.mockReset();
  deleteEntry.mockImplementation(async () => null);
  listCategories.mockImplementation(async () => ({
    categories: [{ id: "c1", name: "Trabalho", entryCount: 1 }],
  }));
  listTags.mockImplementation(async () => ({ tags: [{ name: "dev", count: 1 }] }));
});

describe("VaultView", () => {
  it("lista as senhas do usuário sem mostrar a senha", async () => {
    renderVault();
    expect(await screen.findByText("GitHub")).toBeTruthy();
    expect(screen.getByText("maria")).toBeTruthy();
    expect(screen.getByText("github.com")).toBeTruthy();
    expect(screen.queryByText("S3nh@Secreta")).toBeNull();
    expect(listEntries).toHaveBeenCalledWith("jwt", {
      search: undefined,
      categoryId: undefined,
      tag: undefined,
    });
  });

  it("revela a senha sob demanda (busca o detalhe)", async () => {
    const user = userEvent.setup();
    renderVault();
    await screen.findByText("GitHub");

    await user.click(screen.getByRole("button", { name: "Mostrar senha" }));
    expect(await screen.findByText("S3nh@Secreta")).toBeTruthy();
    expect(getEntry).toHaveBeenCalledWith("jwt", "e1");
  });

  it("busca enquanto digita (com debounce)", async () => {
    const user = userEvent.setup();
    renderVault();
    await screen.findByText("GitHub");

    await user.type(screen.getByRole("searchbox"), "git");
    await waitFor(() =>
      expect(listEntries).toHaveBeenLastCalledWith("jwt", {
        search: "git",
        categoryId: undefined,
        tag: undefined,
      }),
    );
  });

  it("filtra por tag ao clicar no chip", async () => {
    const user = userEvent.setup();
    renderVault();
    await screen.findByText("GitHub");

    await user.click(await screen.findByRole("button", { name: /#dev 1/ }));
    await waitFor(() =>
      expect(listEntries).toHaveBeenLastCalledWith("jwt", {
        search: undefined,
        categoryId: undefined,
        tag: "dev",
      }),
    );
  });

  it("mostra o estado vazio com atalho para criar", async () => {
    listEntries.mockImplementation(async () => ({ entries: [] }));
    renderVault();
    expect(await screen.findByText("Seu cofre está vazio")).toBeTruthy();
  });

  it("cria uma senha usando o gerador", async () => {
    listEntries.mockImplementation(async () => ({ entries: [] }));
    const user = userEvent.setup();
    renderVault();

    await user.click((await screen.findAllByRole("button", { name: /Nova senha/ }))[0]!);
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Título"), "Banco");
    await user.click(within(dialog).getByRole("button", { name: "Usar esta senha" }));
    const password = (within(dialog).getByLabelText("Senha") as HTMLInputElement).value;
    expect(password.length).toBe(20);

    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(createEntry).toHaveBeenCalledTimes(1));
    const [token, input] = createEntry.mock.calls[0]!;
    expect(token).toBe("jwt");
    expect(input).toMatchObject({ title: "Banco", password, categoryId: null, tags: [] });
  });

  it("valida título e senha antes de enviar", async () => {
    const user = userEvent.setup();
    renderVault();
    await user.click((await screen.findAllByRole("button", { name: /Nova senha/ }))[0]!);
    const dialog = await screen.findByRole("dialog");

    // O gerador abre junto, mas a senha só é preenchida ao clicar em "Usar esta senha".
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(within(dialog).getByText("Informe um título")).toBeTruthy();
    expect(within(dialog).getByText("Informe a senha")).toBeTruthy();
    expect(createEntry).not.toHaveBeenCalled();
  });

  it("pede confirmação antes de excluir", async () => {
    const user = userEvent.setup();
    renderVault();
    await screen.findByText("GitHub");

    await user.click(screen.getByRole("button", { name: "Ações de GitHub" }));
    await user.click(await screen.findByRole("menuitem", { name: /Excluir/ }));

    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByText(/Excluir "GitHub"\?/)).toBeTruthy();
    await user.click(within(confirm).getByRole("button", { name: /Excluir/ }));

    await waitFor(() => expect(deleteEntry).toHaveBeenCalledWith("jwt", "e1"));
  });
});
