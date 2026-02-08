/**
 * Mouse/keyboard input: pan, zoom, orbit (arcball), drag node, hit-test.
 */

import type { GraphStore } from '@/graph/store';
import type { Quat, Vec3 } from '@/graph/model';
import {
  unproject,
  arcballQuat,
  screenToSphere,
  quatMultiply as qMul,
  quatRotateVec3,
} from '@/render/camera';
import type { ProjectedPoint } from '@/render/camera';
import { SpatialGrid } from '@/utils/spatialGrid';

const HIT_RADIUS = 24;
const ORBIT_INERTIA = 0.92;
const PAN_INERTIA = 0.88;
const FOCUS_LERP = 0.12;

export interface ControlsContext {
  store: GraphStore;
  getProjected: () => ProjectedPoint[];
  getAppSize: () => { w: number; h: number };
  getSpatialGrid: () => SpatialGrid;
  focusCameraOnNode: (nodeId: string) => void;
  triggerPulse: () => void;
  onRequestCommandPalette: () => void;
  onRequestRename: () => void;
  onRequestConfirmDelete: (hasChildren: boolean, confirm: () => void) => void;
}

let ctrlCtx: ControlsContext | null = null;
let orbitVelocity: { q: Quat } | null = null;
let panVelocity = { x: 0, y: 0 };
let lastOrbitQ: Quat | null = null;
let lastSphere: Vec3 | null = null;
let isDraggingBg = false;
let isDraggingNode = false;
let dragNodeId: string | null = null;
let dragStartWorld: Vec3 | null = null;
let focusTarget: { panX: number; panY: number; zoom: number } | null = null;
let lastClickTime = 0;
let lastClickNodeId: string | null = null;
const DOUBLE_CLICK_MS = 400;

export function initControls(ctx: ControlsContext): void {
  ctrlCtx = ctx;
  const el = document.getElementById('pixi-host');
  if (!el) return;

  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('mousedown', onMouseDown);
  el.addEventListener('mousemove', onMouseMove);
  el.addEventListener('mouseup', onMouseUp);
  el.addEventListener('mouseleave', onMouseUp);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', onKeyDown);
}

function getState() {
  if (!ctrlCtx) return null;
  const state = ctrlCtx.store.getState();
  const { camera, settings } = state;
  const size = ctrlCtx.getAppSize();
  return { state, camera, settings, size };
}

function onWheel(e: WheelEvent): void {
  const s = getState();
  if (!s) return;
  e.preventDefault();
  const { camera, size } = s;
  const el = document.getElementById('pixi-host');
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const cursorX = e.clientX - rect.left;
  const cursorY = e.clientY - rect.top;
  const world = unproject(cursorX, cursorY, camera, size.w, size.h, 0);
  const factor = e.deltaY > 0 ? 0.9 : 1.1;
  const newZoom = Math.max(0.15, Math.min(8, camera.zoom * factor));
  const rot = quatRotateVec3(camera.orbitQuat, world);
  const depth = rot.z;
  const scale = 1 / (1 + depth * 0.002);
  const panX = cursorX - size.w / 2 - rot.x * newZoom * scale;
  const panY = cursorY - size.h / 2 - rot.y * newZoom * scale;
  ctrlCtx!.store.setCamera({ panX, panY, zoom: newZoom });
}

function hitTest(screenX: number, screenY: number): number {
  if (!ctrlCtx) return -1;
  const state = ctrlCtx.store.getState();
  const grid = ctrlCtx.getSpatialGrid();
  const size = ctrlCtx.getAppSize();
  const nodes = state.nodes;
  const positions = nodes.map((n) => n.position);
  grid.build(positions);
  const world = unproject(screenX, screenY, state.camera, size.w, size.h, 0);
  return grid.hitTest(world.x, world.y, positions, HIT_RADIUS);
}

function onMouseDown(e: MouseEvent): void {
  const s = getState();
  if (!s || !ctrlCtx) return;
  const el = document.getElementById('pixi-host');
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  const idx = hitTest(x, y);
  if (idx >= 0) {
    const nodeId = ctrlCtx.store.getNodeIdByIndex(idx);
    if (nodeId) {
      const now = Date.now();
      if (now - lastClickTime < DOUBLE_CLICK_MS && lastClickNodeId === nodeId) {
        ctrlCtx.focusCameraOnNode(nodeId);
        lastClickTime = 0;
        lastClickNodeId = null;
        return;
      }
      lastClickTime = now;
      lastClickNodeId = nodeId;
      ctrlCtx.store.setSelectedId(nodeId);
      isDraggingNode = true;
      dragNodeId = nodeId;
      const node = ctrlCtx.store.getNodeById(nodeId);
      dragStartWorld = node ? { ...node.position } : null;
      ctrlCtx.store.setPinned(nodeId, true);
      return;
    }
  }
  lastClickNodeId = null;
  isDraggingBg = true;
  ctrlCtx.store.setSelectedId(null);
  if (s.settings.orbitMode) {
    lastSphere = screenToSphere(x, y, s.size.w, s.size.h);
    lastOrbitQ = { ...s.camera.orbitQuat };
  } else {
    panVelocity = { x: 0, y: 0 };
  }
}

function onMouseMove(e: MouseEvent): void {
  const s = getState();
  if (!s || !ctrlCtx) return;
  const el = document.getElementById('pixi-host');
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;

  if (isDraggingNode && dragNodeId) {
    const world = unproject(x, y, s.camera, s.size.w, s.size.h, dragStartWorld?.z ?? 0);
    ctrlCtx.store.setNodePosition(dragNodeId, world);
    return;
  }

  if (isDraggingBg) {
    if (s.settings.orbitMode && lastSphere && lastOrbitQ) {
      const cur = screenToSphere(x, y, s.size.w, s.size.h);
      const dq = arcballQuat(lastSphere, cur);
      const newQ = qMul(lastOrbitQ, dq);
      ctrlCtx.store.setCamera({ orbitQuat: newQ });
      orbitVelocity = { q: dq };
      lastSphere = cur;
      lastOrbitQ = newQ;
    } else {
      const dx = e.movementX;
      const dy = e.movementY;
      ctrlCtx.store.setCamera({ panX: s.camera.panX + dx, panY: s.camera.panY + dy });
      panVelocity = { x: dx * 0.3, y: dy * 0.3 };
    }
    return;
  }

  const idx = hitTest(x, y);
  ctrlCtx.store.setHoveredIndex(idx >= 0 ? idx : -1);
}

function onMouseUp(): void {
  if (dragNodeId) {
    ctrlCtx?.store.setPinned(dragNodeId, false);
    dragNodeId = null;
  }
  isDraggingNode = false;
  isDraggingBg = false;
  lastOrbitQ = null;
  lastSphere = null;
}

function onKeyDown(e: KeyboardEvent): void {
  if (!ctrlCtx) return;
  // Don't steal keys when user is typing in search or rename
  const active = document.activeElement;
  if (active && (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) {
    return;
  }
  const store = ctrlCtx.store;
  const selectedId = store.getSelectedId();
  const state = store.getState();

  if (e.key === 'Escape') {
    store.setSelectedId(null);
    return;
  }

  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
    const target = selectedId ?? state.rootId;
    store.createChild(target);
    store.setSelectedId(store.getState().nodes[store.getState().nodes.length - 1].id);
    return;
  }

  if (e.key === 'Tab') {
    e.preventDefault();
    const target = selectedId ?? state.rootId;
    store.createSibling(target);
    store.setSelectedId(store.getState().nodes[store.getState().nodes.length - 1].id);
    return;
  }

  if (e.key === 'Backspace' || e.key === 'Delete') {
    if (!selectedId) return;
    const hasChildren = state.edges.some((edge) => edge.from === selectedId);
    if (hasChildren) {
      ctrlCtx.onRequestConfirmDelete(hasChildren, () => {
        store.deleteNode(selectedId, true);
      });
    } else {
      store.deleteNode(selectedId);
    }
    return;
  }

  if (e.key === 'F2') {
    if (selectedId) ctrlCtx.onRequestRename();
    return;
  }

  if (e.key === ' ') {
    e.preventDefault();
    if (selectedId) ctrlCtx.triggerPulse();
    return;
  }

  if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault();
    ctrlCtx.onRequestCommandPalette();
    return;
  }

  if ((e.metaKey || e.ctrlKey) && (e.key === 'o' || e.key === 'O')) {
    e.preventDefault();
    store.setSettings({ orbitMode: !state.settings.orbitMode });
    return;
  }
}

export function tickControls(_deltaSec: number): void {
  if (!ctrlCtx) return;
  const state = ctrlCtx.store.getState();
  const camera = state.camera;

  if (focusTarget) {
    const cam = ctrlCtx.store.getState().camera;
    const panX = cam.panX + (focusTarget.panX - cam.panX) * FOCUS_LERP;
    const panY = cam.panY + (focusTarget.panY - cam.panY) * FOCUS_LERP;
    const zoom = cam.zoom + (focusTarget.zoom - cam.zoom) * FOCUS_LERP;
    ctrlCtx.store.setCamera({ panX, panY, zoom });
    if (Math.abs(zoom - focusTarget.zoom) < 0.01) focusTarget = null;
    return;
  }

  if (orbitVelocity?.q && state.settings.orbitMode) {
    const newQ = qMul(camera.orbitQuat, orbitVelocity.q);
    ctrlCtx.store.setCamera({ orbitQuat: newQ });
    orbitVelocity.q = {
      x: orbitVelocity.q.x * ORBIT_INERTIA,
      y: orbitVelocity.q.y * ORBIT_INERTIA,
      z: orbitVelocity.q.z * ORBIT_INERTIA,
      w: 1 - (1 - orbitVelocity.q.w) * ORBIT_INERTIA,
    };
    const mag =
      orbitVelocity.q.x ** 2 +
      orbitVelocity.q.y ** 2 +
      orbitVelocity.q.z ** 2 +
      (1 - orbitVelocity.q.w) ** 2;
    if (mag < 1e-6) orbitVelocity = null;
  }

  if (Math.abs(panVelocity.x) > 0.5 || Math.abs(panVelocity.y) > 0.5) {
    ctrlCtx.store.setCamera({
      panX: camera.panX + panVelocity.x,
      panY: camera.panY + panVelocity.y,
    });
    panVelocity.x *= PAN_INERTIA;
    panVelocity.y *= PAN_INERTIA;
  }
}

export function setFocusTarget(panX: number, panY: number, zoom: number): void {
  focusTarget = { panX, panY, zoom };
}

export function getFocusTarget(): typeof focusTarget {
  return focusTarget;
}
