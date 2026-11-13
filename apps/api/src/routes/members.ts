import { Hono } from "hono";
import { validate } from "../lib/validation";
import { adminGuard } from "../middleware/auth";
import {
  createMemberSchema,
  idParamSchema,
  listMembersQuerySchema,
  updateMemberSchema,
} from "../schemas/members";
import {
  ConflictError,
  createMember,
  deleteMember,
  getMember,
  listMembers,
  NotFoundError,
  updateMember,
} from "../services/members";

export const memberRoutes = new Hono()
  // Cadastro de alunos: só com o login administrativo.
  .use("*", adminGuard)
  .onError((error, c) => {
    if (error instanceof NotFoundError) return c.json({ error: error.message }, 404);
    if (error instanceof ConflictError) return c.json({ error: error.message }, 409);
    throw error;
  })
  .get("/", validate("query", listMembersQuerySchema), async (c) => {
    const members = await listMembers(c.req.valid("query").search);
    return c.json({ members });
  })
  .get("/:id", validate("param", idParamSchema), async (c) => {
    return c.json({ member: await getMember(c.req.valid("param").id) });
  })
  .post("/", validate("json", createMemberSchema), async (c) => {
    return c.json({ member: await createMember(c.req.valid("json")) }, 201);
  })
  .put(
    "/:id",
    validate("param", idParamSchema),
    validate("json", updateMemberSchema),
    async (c) => {
      const member = await updateMember(c.req.valid("param").id, c.req.valid("json"));
      return c.json({ member });
    },
  )
  .delete("/:id", validate("param", idParamSchema), async (c) => {
    await deleteMember(c.req.valid("param").id);
    return c.body(null, 204);
  });
