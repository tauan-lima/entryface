/**
 * Prova de vida por movimento da cabeça, a partir dos 68 pontos faciais do face-api
 * (padrão iBUG). Código puro, compartilhado entre o navegador (detecção ao vivo)
 * e a API (verificação do desafio).
 *
 * Por que uma foto não passa: a posição do nariz é medida em coordenadas afins do
 * triângulo formado pelos cantos externos dos olhos e pelo queixo. Numa foto, todos
 * os pontos estão no mesmo plano; girar, inclinar, aproximar ou entortar a foto em
 * qualquer direção é uma transformação afim, que não muda essas coordenadas.
 * Numa cabeça real a ponta do nariz fica à frente desse plano, então as coordenadas
 * mudam quando a pessoa vira o rosto.
 */

export const DIRECTIONS = ["up", "down", "left", "right"] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const LANDMARK_COUNT = 68;

export type Point = { x: number; y: number };

/**
 * yaw: deslocamento lateral do nariz na direção da linha dos olhos
 *      (positivo = a pessoa virou para a direita DELA).
 * pitch: posição do nariz entre a linha dos olhos e o queixo (menor = olhando para cima).
 */
export type Pose = { yaw: number; pitch: number };

/** Quanto a pose precisa mudar em relação à referência para contar como movimento. */
export type Thresholds = { yaw: number; pitch: number };

// Cerca de 10° de giro lateral e 8° vertical num rosto real: um movimento leve já conta.
// Uma foto continua sem passar, porque nela o deslocamento é zero em qualquer ângulo.
export const DEFAULT_THRESHOLDS: Thresholds = { yaw: 0.045, pitch: 0.035 };

/**
 * Num movimento pedido, o outro eixo pode mexer junto (ex.: virar para o lado e
 * baixar um pouco a cabeça). Só recusa se o outro eixo for bem maior que o pedido.
 */
const CROSS_AXIS_TOLERANCE = 1.5;

// Índices do padrão iBUG 68 (o face-api usa o mesmo).
const RIGHT_EYE_OUTER = 36; // olho direito da pessoa: lado esquerdo da imagem da câmera
const LEFT_EYE_OUTER = 45;
const NOSE_TIP = 30;
const CHIN = 8;

export class InvalidLandmarksError extends Error {
  constructor(message = "Pontos faciais inválidos") {
    super(message);
    this.name = "InvalidLandmarksError";
  }
}

export function estimatePose(points: readonly Point[]): Pose {
  if (points.length !== LANDMARK_COUNT) {
    throw new InvalidLandmarksError(`Esperados ${LANDMARK_COUNT} pontos`);
  }
  const eyeA = points[RIGHT_EYE_OUTER]!;
  const eyeB = points[LEFT_EYE_OUTER]!;
  const nose = points[NOSE_TIP]!;
  const chin = points[CHIN]!;

  // nariz = meioDosOlhos + a * (olho -> olho) + b * (meioDosOlhos -> queixo)
  const mid = { x: (eyeA.x + eyeB.x) / 2, y: (eyeA.y + eyeB.y) / 2 };
  const eyes = { x: eyeB.x - eyeA.x, y: eyeB.y - eyeA.y };
  const toChin = { x: chin.x - mid.x, y: chin.y - mid.y };
  const toNose = { x: nose.x - mid.x, y: nose.y - mid.y };

  const det = eyes.x * toChin.y - eyes.y * toChin.x;
  const size = Math.hypot(eyes.x, eyes.y) * Math.hypot(toChin.x, toChin.y);
  // det <= 0: olhos e queixo degenerados ou em ordem invertida (não é um rosto válido).
  if (!(size > 1e-6) || !(det / size > 0.05)) {
    throw new InvalidLandmarksError("Geometria do rosto inválida");
  }

  const a = (toNose.x * toChin.y - toNose.y * toChin.x) / det;
  const b = (eyes.x * toNose.y - eyes.y * toNose.x) / det;

  return {
    // A câmera vê a pessoa de frente: quando ela vira para a direita dela,
    // o nariz vai para o lado esquerdo da imagem. Por isso o sinal invertido.
    yaw: -a,
    pitch: b,
  };
}

/**
 * Movimento em relação à pose de referência, em múltiplos do limite.
 * horizontal > 0 = direita da pessoa; vertical > 0 = para cima. |valor| >= 1 conta como movimento.
 */
export function poseOffset(pose: Pose, baseline: Pose, thresholds = DEFAULT_THRESHOLDS) {
  return {
    horizontal: (pose.yaw - baseline.yaw) / thresholds.yaw,
    vertical: (baseline.pitch - pose.pitch) / thresholds.pitch,
  };
}

/** Direção para onde a pessoa está olhando, ou null se ainda está de frente. */
export function detectDirection(
  pose: Pose,
  baseline: Pose,
  thresholds = DEFAULT_THRESHOLDS,
): Direction | null {
  const { horizontal, vertical } = poseOffset(pose, baseline, thresholds);
  const absH = Math.abs(horizontal);
  const absV = Math.abs(vertical);
  if (Math.max(absH, absV) < 1) return null;
  // O eixo dominante decide (evita aceitar um movimento diagonal ambíguo pelo eixo errado).
  if (absH >= absV) return horizontal > 0 ? "right" : "left";
  return vertical > 0 ? "up" : "down";
}

/**
 * A pessoa fez o movimento pedido? Mais tolerante que `detectDirection`: basta
 * passar do limite no eixo pedido, mesmo que o outro eixo também tenha mexido.
 */
export function matchesDirection(
  pose: Pose,
  baseline: Pose,
  direction: Direction,
  thresholds = DEFAULT_THRESHOLDS,
): boolean {
  const { horizontal, vertical } = poseOffset(pose, baseline, thresholds);
  const horizontalMove = direction === "left" || direction === "right";
  const along = horizontalMove ? horizontal : vertical;
  const across = horizontalMove ? vertical : horizontal;
  const moved = direction === "right" || direction === "up" ? along : -along;
  return moved >= 1 && Math.abs(across) <= moved * CROSS_AXIS_TOLERANCE;
}

/** De volta à frente: movimento abaixo do limite nos dois eixos. */
export function isFacingForward(pose: Pose, baseline: Pose, thresholds = DEFAULT_THRESHOLDS) {
  const { horizontal, vertical } = poseOffset(pose, baseline, thresholds);
  return Math.max(Math.abs(horizontal), Math.abs(vertical)) < 0.8;
}

/**
 * Sorteia `count` direções sem repetir duas seguidas.
 * `randomInt(max)` deve devolver um inteiro uniforme em [0, max) de fonte criptográfica.
 */
export function randomDirections(count: number, randomInt: (max: number) => number): Direction[] {
  if (!Number.isInteger(count) || count < 1 || count > 8) {
    throw new RangeError("count precisa estar entre 1 e 8");
  }
  const result: Direction[] = [];
  while (result.length < count) {
    const options = DIRECTIONS.filter((d) => d !== result.at(-1));
    result.push(options[randomInt(options.length)]!);
  }
  return result;
}
