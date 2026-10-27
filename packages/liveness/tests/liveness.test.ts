import { describe, expect, it } from "bun:test";
import {
  DIRECTIONS,
  detectDirection,
  estimatePose,
  InvalidLandmarksError,
  isFacingForward,
  randomDirections,
} from "../src/index";
import { HEAD_POSES, synthesizeLandmarks, type HeadPose } from "../src/testing";

const pose = (head: HeadPose = {}) => estimatePose(synthesizeLandmarks(head));
const frontal = pose();

describe("estimatePose", () => {
  it("rosto de frente: sem giro lateral", () => {
    expect(Math.abs(frontal.yaw)).toBeLessThan(1e-9);
    expect(frontal.pitch).toBeCloseTo(0.45, 2);
  });

  it("não depende da posição nem do tamanho do rosto na imagem", () => {
    const moved = pose({ scale: 120, offset: { x: 40, y: 400 } });
    expect(moved.yaw).toBeCloseTo(frontal.yaw, 9);
    expect(moved.pitch).toBeCloseTo(frontal.pitch, 9);
  });

  it("não depende da inclinação lateral da cabeça (roll)", () => {
    const tilted = pose({ rollDeg: 20 });
    expect(tilted.yaw).toBeCloseTo(frontal.yaw, 9);
    expect(tilted.pitch).toBeCloseTo(frontal.pitch, 9);
  });

  it("rejeita pontos inválidos", () => {
    expect(() => estimatePose([])).toThrow(InvalidLandmarksError);
    const collapsed = synthesizeLandmarks().map(() => ({ x: 10, y: 10 }));
    expect(() => estimatePose(collapsed)).toThrow(InvalidLandmarksError);
  });
});

describe("detectDirection", () => {
  it.each(DIRECTIONS)("reconhece o movimento: %s", (direction) => {
    expect(detectDirection(pose(HEAD_POSES[direction]), frontal)).toBe(direction);
  });

  it("ignora movimentos pequenos", () => {
    expect(detectDirection(pose({ yawDeg: 6 }), frontal)).toBeNull();
    expect(detectDirection(pose({ pitchDeg: -5 }), frontal)).toBeNull();
  });

  it("funciona com a cabeça inclinada para o lado", () => {
    expect(detectDirection(pose({ yawDeg: 25, rollDeg: 15 }), pose({ rollDeg: 15 }))).toBe("right");
    expect(detectDirection(pose({ pitchDeg: 25, rollDeg: -15 }), frontal)).toBe("up");
  });

  it("usa o eixo dominante num movimento diagonal", () => {
    expect(detectDirection(pose({ yawDeg: 35, pitchDeg: 8 }), frontal)).toBe("right");
  });

  describe("ataque com foto", () => {
    const photo = pose({ flat: true });

    it.each([
      ["girada", { yawDeg: 40 }],
      ["girada para o outro lado", { yawDeg: -40 }],
      ["inclinada para trás", { pitchDeg: 35 }],
      ["inclinada para frente", { pitchDeg: -35 }],
      ["girada e inclinada", { yawDeg: 30, pitchDeg: 30, rollDeg: 20 }],
    ])("uma foto %s não conta como movimento", (_label, head) => {
      expect(detectDirection(pose({ ...head, flat: true }), photo)).toBeNull();
    });
  });
});

describe("isFacingForward", () => {
  it("de frente ou quase de frente", () => {
    expect(isFacingForward(frontal, frontal)).toBe(true);
    expect(isFacingForward(pose({ yawDeg: 5 }), frontal)).toBe(true);
  });

  it("virado não está de frente", () => {
    expect(isFacingForward(pose(HEAD_POSES.left), frontal)).toBe(false);
    expect(isFacingForward(pose(HEAD_POSES.down), frontal)).toBe(false);
  });
});

describe("randomDirections", () => {
  const cryptoInt = (max: number) => {
    const buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return buffer[0]! % max;
  };

  it("sorteia a quantidade pedida sem repetir duas seguidas", () => {
    for (let i = 0; i < 500; i++) {
      const directions = randomDirections(3, cryptoInt);
      expect(directions).toHaveLength(3);
      expect(directions[0]).not.toBe(directions[1]);
      expect(directions[1]).not.toBe(directions[2]);
    }
  });

  it("usa as quatro direções", () => {
    const seen = new Set(Array.from({ length: 200 }, () => randomDirections(1, cryptoInt)[0]));
    expect([...seen].sort()).toEqual([...DIRECTIONS].sort());
  });

  it("rejeita quantidade inválida", () => {
    expect(() => randomDirections(0, cryptoInt)).toThrow(RangeError);
    expect(() => randomDirections(1.5, cryptoInt)).toThrow(RangeError);
  });
});
