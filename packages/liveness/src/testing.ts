/**
 * Gera pontos faciais sintéticos a partir de um modelo 3D simples de rosto,
 * para testar a prova de vida sem câmera. Só para testes.
 */
import { LANDMARK_COUNT, type Direction, type Point } from "./index";

type Point3 = { x: number; y: number; z: number };

/** Rosto modelo em unidades onde a distância entre os cantos externos dos olhos é 2. z > 0 = para a câmera. */
function faceModel(): Point3[] {
  const points: Point3[] = [];
  // 0-16: contorno do rosto
  for (let i = 0; i <= 16; i++) {
    const t = (Math.PI * i) / 16;
    points.push({ x: -1.4 + (2.8 * i) / 16, y: 0.2 + 1.8 * Math.sin(t), z: -0.3 + 0.5 * Math.sin(t) });
  }
  // 17-26: sobrancelhas
  for (let i = 0; i < 10; i++) {
    const x = i < 5 ? -1.2 + i * 0.2 : 0.4 + (i - 5) * 0.2;
    points.push({ x, y: -0.5, z: 0.2 });
  }
  // 27-30: ponte do nariz até a ponta (30)
  points.push({ x: 0, y: 0.1, z: 0.25 }, { x: 0, y: 0.37, z: 0.4 }, { x: 0, y: 0.63, z: 0.5 }, { x: 0, y: 0.9, z: 0.6 });
  // 31-35: base do nariz
  for (let i = 0; i < 5; i++) points.push({ x: -0.3 + i * 0.15, y: 1.05, z: 0.35 });
  // 36-41 e 42-47: olhos (36 e 45 são os cantos externos)
  const eye = (cx: number, outer: number): Point3[] => [
    { x: outer, y: 0, z: 0 },
    { x: cx - 0.15, y: -0.1, z: 0.05 },
    { x: cx + 0.15, y: -0.1, z: 0.05 },
    { x: 2 * cx - outer, y: 0, z: 0.05 },
    { x: cx + 0.15, y: 0.1, z: 0.05 },
    { x: cx - 0.15, y: 0.1, z: 0.05 },
  ];
  points.push(...eye(-0.7, -1));
  const right = eye(0.7, 1);
  // Mantém a ordem do iBUG: canto interno (42) primeiro, externo (45) no meio.
  points.push(right[3]!, right[2]!, right[1]!, right[0]!, right[5]!, right[4]!);
  // 48-67: boca
  for (let i = 0; i < 20; i++) {
    const t = (2 * Math.PI * i) / 20;
    points.push({ x: 0.5 * Math.cos(t), y: 1.45 + 0.15 * Math.sin(t), z: 0.3 });
  }
  return points;
}

export type HeadPose = {
  /** Positivo = pessoa virando para a direita dela. */
  yawDeg?: number;
  /** Positivo = pessoa olhando para cima. */
  pitchDeg?: number;
  /** Inclinação lateral da cabeça (no plano da imagem). */
  rollDeg?: number;
  /** Simula uma FOTO: todos os pontos no mesmo plano (z = 0). */
  flat?: boolean;
  scale?: number;
  offset?: Point;
};

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Projeta o rosto modelo (projeção ortográfica) na pose pedida, em pixels. */
export function synthesizeLandmarks({
  yawDeg = 0,
  pitchDeg = 0,
  rollDeg = 0,
  flat = false,
  scale = 50,
  offset = { x: 320, y: 220 },
}: HeadPose = {}): Point[] {
  const yaw = rad(yawDeg);
  const pitch = rad(pitchDeg);
  const roll = rad(rollDeg);

  const points = faceModel().map(({ x, y, z }) => {
    let p = { x, y, z: flat ? 0 : z };
    // Giro lateral (eixo vertical): o nariz vai para -x da imagem quando a pessoa vira à direita dela.
    p = { x: p.x * Math.cos(yaw) - p.z * Math.sin(yaw), y: p.y, z: p.x * Math.sin(yaw) + p.z * Math.cos(yaw) };
    // Giro vertical (eixo horizontal): olhando para cima, o nariz sobe (-y).
    p = { x: p.x, y: p.y * Math.cos(pitch) - p.z * Math.sin(pitch), z: p.y * Math.sin(pitch) + p.z * Math.cos(pitch) };
    // Inclinação no plano da imagem.
    p = { x: p.x * Math.cos(roll) - p.y * Math.sin(roll), y: p.x * Math.sin(roll) + p.y * Math.cos(roll), z: p.z };
    return { x: p.x * scale + offset.x, y: p.y * scale + offset.y };
  });

  if (points.length !== LANDMARK_COUNT) throw new Error("Modelo de rosto incompleto");
  return points;
}

/** Pose da cabeça que cumpre cada direção do desafio. */
export const HEAD_POSES: Record<Direction, HeadPose> = {
  up: { pitchDeg: 25 },
  down: { pitchDeg: -25 },
  left: { yawDeg: -25 },
  right: { yawDeg: 25 },
};
