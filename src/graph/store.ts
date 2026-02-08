/**
 * Graph store: nodes, edges, selection, and command API.
 * No React – plain mutable state for the render loop.
 */

import type {
  GraphState,
  Node,
  NodeId,
  Edge,
  Vec3,
  CameraState,
  AppSettings,
} from '@/graph/model';
import {
  createNode,
  createEdge,
  DEFAULT_CAMERA,
  DEFAULT_SETTINGS,
} from '@/graph/model';
import { recalcDescendantCounts } from '@/physics/sim';

const ID_PREFIX = 'node_';
let idCounter = 0;

function nextId(): NodeId {
  return `${ID_PREFIX}${++idCounter}`;
}

function ensureCounterFromExisting(nodes: Node[]): void {
  for (const n of nodes) {
    const match = n.id.match(/^node_(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num >= idCounter) idCounter = num;
    }
  }
}

export interface GraphStore {
  getState(): GraphState;
  getSelectedId(): NodeId | null;
  setSelectedId(id: NodeId | null): void;
  getHoveredIndex(): number;
  setHoveredIndex(i: number): void;
  getNodeById(id: NodeId): Node | undefined;
  getNodeIndex(id: NodeId): number;
  createChild(parentId: NodeId): Node;
  createSibling(ofId: NodeId): Node;
  deleteNode(id: NodeId, cascade?: boolean): boolean;
  renameNode(id: NodeId, label: string): void;
  setPinned(id: NodeId, pinned: boolean): void;
  setNodePosition(id: NodeId, pos: Vec3): void;
  setCamera(cam: Partial<CameraState>): void;
  setSettings(s: Partial<AppSettings>): void;
  replaceState(state: GraphState): void;
  getNodeIdByIndex(i: number): NodeId | null;
}

export function createGraphStore(initial?: Partial<GraphState>): GraphStore {
  let rootId: NodeId = 'root';
  let nodes: Node[] = [];
  let edges: Edge[] = [];
  let camera: CameraState = { ...DEFAULT_CAMERA, orbitQuat: { ...DEFAULT_CAMERA.orbitQuat } };
  let settings: AppSettings = { ...DEFAULT_SETTINGS };
  let selectedId: NodeId | null = null;
  let hoveredIndex = -1;

  if (initial?.nodes?.length) {
    nodes = initial.nodes;
    edges = initial.edges ?? [];
    camera = initial.camera ?? camera;
    settings = initial.settings ?? settings;
    rootId = initial.rootId ?? nodes[0]?.id ?? 'root';
    ensureCounterFromExisting(nodes);
  } else {
    const root = createNode(rootId, 'Root', { x: 0, y: 0, z: 0 }, undefined);
    nodes = [root];
    edges = [];
  }

  function recomputeDescendants(): void {
    recalcDescendantCounts(nodes, edges);
  }

  recomputeDescendants();

  return {
    getState() {
      return { nodes, edges, camera, settings, rootId };
    },
    getSelectedId: () => selectedId,
    setSelectedId(id) {
      selectedId = id;
    },
    getHoveredIndex: () => hoveredIndex,
    setHoveredIndex(i) {
      hoveredIndex = i;
    },
    getNodeById(id) {
      return nodes.find((n) => n.id === id);
    },
    getNodeIndex(id) {
      return nodes.findIndex((n) => n.id === id);
    },
    getNodeIdByIndex(i) {
      return nodes[i]?.id ?? null;
    },
    createChild(parentId: NodeId): Node {
      const parent = nodes.find((n) => n.id === parentId);
      const pos: Vec3 = parent
        ? {
            x: parent.position.x + 80,
            y: parent.position.y,
            z: parent.position.z,
          }
        : { x: 80, y: 0, z: 0 };
      const id = nextId();
      const node = createNode(id, 'New idea', pos, parentId);
      nodes.push(node);
      edges.push(createEdge(parentId, id));
      recomputeDescendants();
      return node;
    },
    createSibling(ofId: NodeId): Node {
      const of = nodes.find((n) => n.id === ofId);
      const parentId = of?.parentId ?? rootId;
      const parent = nodes.find((n) => n.id === parentId);
      const pos: Vec3 = of
        ? {
            x: of.position.x + 100,
            y: of.position.y,
            z: of.position.z,
          }
        : parent
          ? { x: parent.position.x + 80, y: parent.position.y, z: parent.position.z }
          : { x: 100, y: 0, z: 0 };
      const id = nextId();
      const node = createNode(id, 'New idea', pos, parentId);
      nodes.push(node);
      edges.push(createEdge(parentId, id));
      recomputeDescendants();
      return node;
    },
    deleteNode(id: NodeId, cascade: boolean = false): boolean {
      const idx = nodes.findIndex((n) => n.id === id);
      if (idx < 0) return false;
      const hasChildren = edges.some((e) => e.from === id);
      if (hasChildren && !cascade) return false; // caller should confirm
      const toRemove = new Set<NodeId>([id]);
      if (cascade) {
        let added: number;
        do {
          added = 0;
          for (const e of edges) {
            if (toRemove.has(e.from) && !toRemove.has(e.to)) {
              toRemove.add(e.to);
              added++;
            }
          }
        } while (added > 0);
      }
      nodes = nodes.filter((n) => !toRemove.has(n.id));
      edges = edges.filter((e) => !toRemove.has(e.from) && !toRemove.has(e.to));
      if (selectedId && toRemove.has(selectedId)) selectedId = null;
      recomputeDescendants();
      return true;
    },
    renameNode(id: NodeId, label: string): void {
      const n = nodes.find((n) => n.id === id);
      if (n) n.label = label;
    },
    setPinned(id: NodeId, pinned: boolean): void {
      const n = nodes.find((n) => n.id === id);
      if (n) n.pinned = pinned;
    },
    setNodePosition(id: NodeId, pos: Vec3): void {
      const n = nodes.find((n) => n.id === id);
      if (n) {
        n.position.x = pos.x;
        n.position.y = pos.y;
        n.position.z = pos.z;
      }
    },
    setCamera(cam: Partial<CameraState>): void {
      if (cam.panX !== undefined) camera.panX = cam.panX;
      if (cam.panY !== undefined) camera.panY = cam.panY;
      if (cam.zoom !== undefined) camera.zoom = cam.zoom;
      if (cam.orbitQuat !== undefined) camera.orbitQuat = { ...cam.orbitQuat };
    },
    setSettings(s: Partial<AppSettings>): void {
      if (s.orbitMode !== undefined) settings.orbitMode = s.orbitMode;
      if (s.labelZoomThreshold !== undefined) settings.labelZoomThreshold = s.labelZoomThreshold;
    },
    replaceState(state: GraphState): void {
      nodes = state.nodes;
      edges = state.edges;
      camera = state.camera;
      settings = state.settings;
      rootId = state.rootId;
      ensureCounterFromExisting(nodes);
      recomputeDescendants();
    },
  };
}
