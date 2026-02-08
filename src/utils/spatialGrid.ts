/**
 * Spatial hash grid for fast hit-testing and neighborhood queries.
 * World-space 3D positions are projected to 2D (x,y) for grid cells;
 * we use the same cell size in both dimensions.
 */

import type { Vec3 } from '@/graph/model';

const DEFAULT_CELL_SIZE = 80;

export interface SpatialGridOptions {
  cellSize?: number;
}

export class SpatialGrid {
  private cellSize: number;
  /** cellKey -> Set of node indices (into nodes array). */
  private cells = new Map<string, Set<number>>();
  private nodeCount = 0;

  constructor(options: SpatialGridOptions = {}) {
    this.cellSize = options.cellSize ?? DEFAULT_CELL_SIZE;
  }

  private key(x: number, y: number): string {
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    return `${cx},${cy}`;
  }

  /** Rebuild grid from current node positions (2D projection: use x,y only). */
  build(positions: Vec3[]): void {
    this.cells.clear();
    this.nodeCount = positions.length;
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      const k = this.key(p.x, p.y);
      let set = this.cells.get(k);
      if (!set) {
        set = new Set();
        this.cells.set(k, set);
      }
      set.add(i);
    }
  }

  /** Find node indices within radius of (wx, wy) in 2D. Returns indices, not ids. */
  queryNear(wx: number, wy: number, radius: number): number[] {
    const result: number[] = [];
    const minCx = Math.floor((wx - radius) / this.cellSize);
    const maxCx = Math.floor((wx + radius) / this.cellSize);
    const minCy = Math.floor((wy - radius) / this.cellSize);
    const maxCy = Math.floor((wy + radius) / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const set = this.cells.get(`${cx},${cy}`);
        if (!set) continue;
        for (const i of set) {
          result.push(i);
        }
      }
    }
    return result;
  }

  /** Hit test: find closest node index to (wx, wy) within maxDist. Returns -1 if none. */
  hitTest(
    wx: number,
    wy: number,
    positions: Vec3[],
    maxDist: number,
    _projectZ: boolean = false
  ): number {
    const candidates = this.queryNear(wx, wy, maxDist);
    let best = -1;
    let bestD2 = maxDist * maxDist;
    for (const i of candidates) {
      const p = positions[i];
      const dx = p.x - wx;
      const dy = p.y - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    return best;
  }

  getNodeCount(): number {
    return this.nodeCount;
  }
}
