/**
 * Camera: pan, zoom, and arcball orbit.
 * Projects 3D world (x,y,z) to 2D screen with depth cues.
 */

import type { Vec3, Quat, CameraState } from '@/graph/model';

/** Identity quaternion. */
export const IDENTITY_QUAT: Quat = { x: 0, y: 0, z: 0, w: 1 };

export function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

/** Rotate vector v by quaternion q (assumes q is unit). */
export function quatRotateVec3(q: Quat, v: Vec3): Vec3 {
  const { x, y, z, w } = q;
  const ix = w * v.x + y * v.z - z * v.y;
  const iy = w * v.y + z * v.x - x * v.z;
  const iz = w * v.z + x * v.y - y * v.x;
  const iw = -x * v.x - y * v.y - z * v.z;
  return {
    x: ix * w + iw * -x + iy * -z - iz * -y,
    y: iy * w + iw * -y + iz * -x - ix * -z,
    z: iz * w + iw * -z + ix * -y - iy * -x,
  };
}

export interface ProjectedPoint {
  sx: number;
  sy: number;
  /** Depth for ordering and scale (larger = closer). */
  depth: number;
  /** Scale factor for size (e.g. node radius). */
  scale: number;
}

/**
 * Project 3D world position to 2D screen.
 * Order: scale (zoom) -> rotate by orbit -> project to 2D (use x,y) -> pan.
 */
export function project(
  world: Vec3,
  camera: CameraState,
  screenWidth: number,
  screenHeight: number
): ProjectedPoint {
  const zoom = camera.zoom;
  const rotated = quatRotateVec3(camera.orbitQuat, world);
  const depth = rotated.z;
  const scale = 1 / (1 + depth * 0.002);
  const sx = screenWidth / 2 + camera.panX + rotated.x * zoom * scale;
  const sy = screenHeight / 2 + camera.panY + rotated.y * zoom * scale;
  return { sx, sy, depth, scale };
}

/** Unproject screen (sx, sy) to world 3D at a given depth (e.g. z=0 plane). */
export function unproject(
  sx: number,
  sy: number,
  camera: CameraState,
  screenWidth: number,
  screenHeight: number,
  worldZ: number = 0
): Vec3 {
  const zoom = camera.zoom;
  const scale = 1 / (1 + worldZ * 0.002);
  const rx = (sx - screenWidth / 2 - camera.panX) / (zoom * scale);
  const ry = (sy - screenHeight / 2 - camera.panY) / (zoom * scale);
  const rotated = { x: rx, y: ry, z: worldZ };
  const inv = quatInverse(camera.orbitQuat);
  return quatRotateVec3(inv, rotated);
}

function quatInverse(q: Quat): Quat {
  const n = q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w;
  return {
    x: -q.x / n,
    y: -q.y / n,
    z: -q.z / n,
    w: q.w / n,
  };
}

/** Arcball: build rotation quaternion from two 3D points on unit sphere. */
export function arcballQuat(from: Vec3, to: Vec3): Quat {
  const dot = from.x * to.x + from.y * to.y + from.z * to.z;
  const x = from.y * to.z - from.z * to.y;
  const y = from.z * to.x - from.x * to.z;
  const z = from.x * to.y - from.y * to.x;
  const w = 1 + dot;
  const len = Math.sqrt(x * x + y * y + z * z + w * w);
  if (len < 1e-8) return { ...IDENTITY_QUAT };
  return { x: x / len, y: y / len, z: z / len, w: w / len };
}

/** Map screen coords to point on unit sphere (for arcball). */
export function screenToSphere(
  sx: number,
  sy: number,
  width: number,
  height: number
): Vec3 {
  const x = (sx - width / 2) / (Math.min(width, height) / 2);
  const y = (sy - height / 2) / (Math.min(width, height) / 2);
  const r2 = x * x + y * y;
  if (r2 >= 1) {
    const r = Math.sqrt(r2);
    return { x: x / r, y: y / r, z: 0 };
  }
  return { x, y, z: Math.sqrt(1 - r2) };
}
