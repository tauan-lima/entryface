/**
 * Copia os modelos do face-api usados pela aplicação para public/models.
 * Roda antes do `dev` e do `build`; os arquivos ficam fora do git.
 */
import { copyFile, mkdir, readdir, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODELS = [
  "tiny_face_detector_model", // detecção do rosto (rápida, ~190 KB)
  "face_landmark_68_model", // pontos do rosto, usados para alinhar
  "face_recognition_model", // gera o descriptor de 128 dimensões
];

const require = createRequire(import.meta.url);
const pkgDir = path.dirname(require.resolve("@vladmandic/face-api/package.json"));
const sourceDir = path.join(pkgDir, "model");
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const targetDir = path.join(scriptDir, "..", "public", "models");

await mkdir(targetDir, { recursive: true });

const files = (await readdir(sourceDir)).filter((file) =>
  MODELS.some((model) => file.startsWith(`${model}.`) || file.startsWith(`${model}-`)),
);

let copied = 0;
for (const file of files) {
  const from = path.join(sourceDir, file);
  const to = path.join(targetDir, file);
  const existing = await stat(to).catch(() => null);
  if (existing && existing.size === (await stat(from)).size) continue;
  await copyFile(from, to);
  copied++;
}

console.log(`face-api: ${files.length} arquivos de modelo em public/models (${copied} copiados)`);
