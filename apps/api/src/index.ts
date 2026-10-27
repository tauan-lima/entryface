import { createApp } from "./app";
import { env } from "./env";

const app = createApp();

console.log(`API ouvindo em http://localhost:${env.PORT}`);

// Bun.serve usa este objeto exportado automaticamente.
export default {
  port: env.PORT,
  fetch: app.fetch,
};
