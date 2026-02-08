/**
 * Cheap procedural starfield (static points).
 */

import { Graphics } from 'pixi.js';

const STAR_COUNT = 400;
const SEED = 12345;

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createStarfield(width: number, height: number, depth: number = 1): Graphics {
  const g = new Graphics();
  drawStarfieldInto(g, width, height, depth);
  return g;
}

export function drawStarfieldInto(
  g: Graphics,
  width: number,
  height: number,
  depth: number = 1
): void {
  g.clear();
  const rng = mulberry32(SEED);
  const cx = width / 2;
  const cy = height / 2;
  const spread = Math.max(width, height) * 2 * depth;

  for (let i = 0; i < STAR_COUNT; i++) {
    const x = (rng() - 0.5) * spread + cx;
    const y = (rng() - 0.5) * spread + cy;
    const radius = rng() * 0.8 + 0.3;
    const alpha = 0.2 + rng() * 0.4;
    g.circle(x, y, radius);
    g.fill({ color: 0xffffff, alpha });
  }
}
