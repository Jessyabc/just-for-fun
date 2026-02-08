/**
 * Idea Galaxy – graph data model.
 * Nodes live in 3D world space; edges are directed (parent → child).
 */

export type NodeId = string;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface Node {
  id: NodeId;
  label: string;
  /** World-space 3D position (used for orbit + physics). */
  position: Vec3;
  /** Velocity for physics. */
  velocity: Vec3;
  /** Parent node id (undefined = root). */
  parentId: NodeId | undefined;
  /** Override heat [0..1]; if undefined, computed from lineage. */
  heatOverride?: number;
  /** Pinned in place (e.g. while dragging). */
  pinned: boolean;
  /** Cached descendant count for lineage heat. */
  descendantCount: number;
}

export interface Edge {
  from: NodeId;
  to: NodeId;
}

export interface CameraState {
  panX: number;
  panY: number;
  zoom: number;
  /** Arcball rotation (world → view). Identity = no orbit. */
  orbitQuat: Quat;
}

export interface AppSettings {
  orbitMode: boolean;
  /** Zoom level above which labels are shown (world units per pixel). */
  labelZoomThreshold: number;
}

export interface GraphState {
  nodes: Node[];
  edges: Edge[];
  camera: CameraState;
  settings: AppSettings;
  /** Root id (single root). */
  rootId: NodeId;
}

export interface PulseState {
  active: boolean;
  originNodeId: NodeId | null;
  startTime: number;
  /** Duration in ms. */
  duration: number;
  /** Max radius in world units. */
  maxRadius: number;
}

/** Export/import payload. */
export interface GalaxyExport {
  version: number;
  nodes: Array<{
    id: NodeId;
    label: string;
    position: Vec3;
    velocity?: Vec3;
    parentId?: NodeId;
    heatOverride?: number;
  }>;
  edges: Array<{ from: NodeId; to: NodeId }>;
  camera: CameraState;
  settings: AppSettings;
  rootId: NodeId;
}

export const DEFAULT_QUAT: Quat = { x: 0, y: 0, z: 0, w: 1 };

export const DEFAULT_CAMERA: CameraState = {
  panX: 0,
  panY: 0,
  zoom: 1,
  orbitQuat: { ...DEFAULT_QUAT },
};

export const DEFAULT_SETTINGS: AppSettings = {
  orbitMode: true,
  labelZoomThreshold: 0.8,
};

export function createNode(
  id: NodeId,
  label: string,
  position: Vec3,
  parentId: NodeId | undefined
): Node {
  return {
    id,
    label,
    position: { ...position },
    velocity: { x: 0, y: 0, z: 0 },
    parentId,
    pinned: false,
    descendantCount: 0,
  };
}

export function createEdge(from: NodeId, to: NodeId): Edge {
  return { from, to };
}
