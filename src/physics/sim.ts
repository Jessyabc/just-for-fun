/**
 * Fixed-timestep 3D force-directed simulation.
 * Repulsion, springs along edges, damping, soft center force.
 */

import type { Node, Edge, Vec3 } from '@/graph/model';

const DT = 1 / 60;
const MAX_STEPS = 4;
const REPEL_K = 8000;
const REPEL_CLAMP = 200;
const SPRING_K = 0.12;
const SPRING_LENGTH = 60;
const DAMPING = 0.92;
const CENTER_K = 0.00015;
const MAX_VEL = 120;

let accumulated = 0;

export function stepPhysics(
  nodes: Node[],
  edges: Edge[],
  nodeById: Map<string, number>,
  deltaSec: number
): void {
  const n = nodes.length;
  if (n === 0) return;
  accumulated = Math.min(accumulated + deltaSec, MAX_STEPS * DT);

  while (accumulated >= DT) {
    const forces: Vec3[] = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0 }));

    for (let i = 0; i < n; i++) {
      if (nodes[i].pinned) continue;
      const pi = nodes[i].position;

      for (let j = i + 1; j < n; j++) {
        if (nodes[j].pinned) continue;
        const pj = nodes[j].position;
        const dx = pi.x - pj.x;
        const dy = pi.y - pj.y;
        const dz = pi.z - pj.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const f = Math.min(REPEL_K / d2, REPEL_CLAMP);
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        const fz = (dz / d) * f;
        forces[i].x += fx;
        forces[i].y += fy;
        forces[i].z += fz;
        forces[j].x -= fx;
        forces[j].y -= fy;
        forces[j].z -= fz;
      }
    }

    for (const e of edges) {
      const i = nodeById.get(e.from);
      const j = nodeById.get(e.to);
      if (i == null || j == null) continue;
      if (nodes[i].pinned && nodes[j].pinned) continue;
      const pi = nodes[i].position;
      const pj = nodes[j].position;
      const dx = pj.x - pi.x;
      const dy = pj.y - pi.y;
      const dz = pj.z - pi.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      const stretch = d - SPRING_LENGTH;
      const f = SPRING_K * stretch;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      const fz = (dz / d) * f;
      if (!nodes[i].pinned) {
        forces[i].x += fx;
        forces[i].y += fy;
        forces[i].z += fz;
      }
      if (!nodes[j].pinned) {
        forces[j].x -= fx;
        forces[j].y -= fy;
        forces[j].z -= fz;
      }
    }

    for (let i = 0; i < n; i++) {
      if (nodes[i].pinned) continue;
      const p = nodes[i].position;
      const v = nodes[i].velocity;
      forces[i].x -= p.x * CENTER_K;
      forces[i].y -= p.y * CENTER_K;
      forces[i].z -= p.z * CENTER_K;

      v.x = (v.x + forces[i].x * DT) * DAMPING;
      v.y = (v.y + forces[i].y * DT) * DAMPING;
      v.z = (v.z + forces[i].z * DT) * DAMPING;
      const vmag = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
      if (vmag > MAX_VEL) {
        const s = MAX_VEL / vmag;
        v.x *= s;
        v.y *= s;
        v.z *= s;
      }
      p.x += v.x * DT;
      p.y += v.y * DT;
      p.z += v.z * DT;
    }

    accumulated -= DT;
  }
}

export function getPhysicsAccumulated(): number {
  return accumulated;
}

export function recalcDescendantCounts(nodes: Node[], edges: Edge[]): void {
  const children = new Map<string, NodeId[]>();
  for (const e of edges) {
    const list = children.get(e.from) ?? [];
    list.push(e.to);
    children.set(e.from, list);
  }
  const idToIdx = new Map<string, number>();
  nodes.forEach((node, i) => idToIdx.set(node.id, i));

  function count(id: string): number {
    const kids = children.get(id);
    if (!kids?.length) return 0;
    let c = kids.length;
    for (const k of kids) c += count(k);
    return c;
  }

  for (let i = 0; i < nodes.length; i++) {
    nodes[i].descendantCount = count(nodes[i].id);
  }
}

type NodeId = string;
