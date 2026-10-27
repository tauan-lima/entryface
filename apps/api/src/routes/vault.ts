import { Hono } from "hono";
import { validate } from "../lib/validation";
import { authGuard, type AuthEnv } from "../middleware/auth";
import {
  categorySchema,
  createEntrySchema,
  idParamSchema,
  listEntriesQuerySchema,
  updateEntrySchema,
} from "../schemas/vault";
import {
  ConflictError,
  createCategory,
  createEntry,
  deleteCategory,
  deleteEntry,
  getEntry,
  listCategories,
  listEntries,
  listTags,
  NotFoundError,
  renameCategory,
  updateEntry,
} from "../services/vault";

export const vaultRoutes = new Hono<AuthEnv>()
  // Todas as rotas do cofre exigem JWT; userId vem do token, nunca do cliente.
  .use("*", authGuard)
  .onError((error, c) => {
    if (error instanceof NotFoundError) return c.json({ error: error.message }, 404);
    if (error instanceof ConflictError) return c.json({ error: error.message }, 409);
    throw error;
  })

  // Entradas
  .get("/entries", validate("query", listEntriesQuerySchema), async (c) => {
    const entries = await listEntries(c.get("userId"), c.req.valid("query"));
    return c.json({ entries });
  })
  .get("/entries/:id", validate("param", idParamSchema), async (c) => {
    const entry = await getEntry(c.get("userId"), c.req.valid("param").id);
    return c.json({ entry });
  })
  .post("/entries", validate("json", createEntrySchema), async (c) => {
    const entry = await createEntry(c.get("userId"), c.req.valid("json"));
    return c.json({ entry }, 201);
  })
  .put(
    "/entries/:id",
    validate("param", idParamSchema),
    validate("json", updateEntrySchema),
    async (c) => {
      const entry = await updateEntry(
        c.get("userId"),
        c.req.valid("param").id,
        c.req.valid("json"),
      );
      return c.json({ entry });
    },
  )
  .delete("/entries/:id", validate("param", idParamSchema), async (c) => {
    await deleteEntry(c.get("userId"), c.req.valid("param").id);
    return c.body(null, 204);
  })

  // Categorias
  .get("/categories", async (c) => {
    return c.json({ categories: await listCategories(c.get("userId")) });
  })
  .post("/categories", validate("json", categorySchema), async (c) => {
    const category = await createCategory(c.get("userId"), c.req.valid("json").name);
    return c.json({ category }, 201);
  })
  .put(
    "/categories/:id",
    validate("param", idParamSchema),
    validate("json", categorySchema),
    async (c) => {
      const category = await renameCategory(
        c.get("userId"),
        c.req.valid("param").id,
        c.req.valid("json").name,
      );
      return c.json({ category });
    },
  )
  .delete("/categories/:id", validate("param", idParamSchema), async (c) => {
    await deleteCategory(c.get("userId"), c.req.valid("param").id);
    return c.body(null, 204);
  })

  // Tags (derivadas das entradas)
  .get("/tags", async (c) => {
    return c.json({ tags: await listTags(c.get("userId")) });
  });
