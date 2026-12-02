import { Hono } from "hono";
import { validate } from "../lib/validation";
import { adminGuard } from "../middleware/auth";
import {
  createResidentSchema,
  idParamSchema,
  listResidentsQuerySchema,
  updateResidentSchema,
} from "../schemas/residents";
import {
  ConflictError,
  createResident,
  deleteResident,
  getResident,
  listResidents,
  NotFoundError,
  updateResident,
} from "../services/residents";

export const residentRoutes = new Hono()
  // Cadastro de moradores: só com o login da portaria.
  .use("*", adminGuard)
  .onError((error, c) => {
    if (error instanceof NotFoundError) return c.json({ error: error.message }, 404);
    if (error instanceof ConflictError) return c.json({ error: error.message }, 409);
    throw error;
  })
  .get("/", validate("query", listResidentsQuerySchema), async (c) => {
    const residents = await listResidents(c.req.valid("query").search);
    return c.json({ residents });
  })
  .get("/:id", validate("param", idParamSchema), async (c) => {
    return c.json({ resident: await getResident(c.req.valid("param").id) });
  })
  .post("/", validate("json", createResidentSchema), async (c) => {
    return c.json({ resident: await createResident(c.req.valid("json")) }, 201);
  })
  .put(
    "/:id",
    validate("param", idParamSchema),
    validate("json", updateResidentSchema),
    async (c) => {
      const resident = await updateResident(c.req.valid("param").id, c.req.valid("json"));
      return c.json({ resident });
    },
  )
  .delete("/:id", validate("param", idParamSchema), async (c) => {
    await deleteResident(c.req.valid("param").id);
    return c.body(null, 204);
  });
