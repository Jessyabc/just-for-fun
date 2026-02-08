/**
 * Entry: React overlay + Pixi canvas. Single rAF loop; physics + controls in ticker.
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from '@/ui/App';
import { createGraphStore } from '@/graph/store';
import { initRenderer, getApp, getProjected, resizeStarfield } from '@/render/renderer';
import { initControls, setFocusTarget, tickControls } from '@/input/controls';
import { SpatialGrid } from '@/utils/spatialGrid';
import { stepPhysics } from '@/physics/sim';
import { quatRotateVec3 } from '@/render/camera';
import type { PulseState } from '@/graph/model';

const store = createGraphStore();
const spatialGrid = new SpatialGrid({ cellSize: 80 });

let pulseState: PulseState = {
  active: false,
  originNodeId: null,
  startTime: 0,
  duration: 1200,
  maxRadius: 600,
};

let searchMatchIndices = new Set<number>();
let searchDim = false;

function getPulseState(): PulseState {
  return pulseState;
}
function getSearchMatchIndices(): Set<number> {
  return searchMatchIndices;
}
function getSearchDim(): boolean {
  return searchDim;
}

function triggerPulse(): void {
  const id = store.getSelectedId();
  if (!id) return;
  pulseState = {
    active: true,
    originNodeId: id,
    startTime: performance.now(),
    duration: 1200,
    maxRadius: 600,
  };
  setTimeout(() => {
    pulseState = { ...pulseState, active: false };
  }, pulseState.duration);
}

function focusCameraOnNode(nodeId: string): void {
  const node = store.getNodeById(nodeId);
  if (!node) return;
  const app = getApp();
  if (!app) return;
  const state = store.getState();
  const cam = state.camera;
  const w = app.screen.width;
  const h = app.screen.height;
  const rot = quatRotateVec3(cam.orbitQuat, node.position);
  const scale = 1 / (1 + rot.z * 0.002);
  const zoom = 1.2;
  const panX = w / 2 - rot.x * zoom * scale;
  const panY = h / 2 - rot.y * zoom * scale;
  setFocusTarget(panX, panY, zoom);
}

let onRequestCommandPalette: () => void = () => {};
let onRequestRename: () => void = () => {};
let onRequestConfirmDelete: (hasChildren: boolean, confirm: () => void) => void = () => {};

function setCommandPaletteHandler(fn: () => void): void {
  onRequestCommandPalette = fn;
}
function setRenameHandler(fn: () => void): void {
  onRequestRename = fn;
}
function setConfirmDeleteHandler(fn: (hasChildren: boolean, confirm: () => void) => void): void {
  onRequestConfirmDelete = fn;
}
function setSearchState(matches: Set<number>, dim: boolean): void {
  searchMatchIndices = matches;
  searchDim = dim;
}

const pixiHost = document.createElement('div');
pixiHost.id = 'pixi-host';
pixiHost.style.cssText = 'position:fixed;inset:0;top:48px;z-index:0;';
const rootEl = document.getElementById('root');
if (rootEl) {
  rootEl.style.cssText = 'position:fixed;inset:0;z-index:1;pointer-events:none;';
  rootEl.appendChild(pixiHost);
  rootEl.style.pointerEvents = 'none';
}

initRenderer(
  pixiHost,
  store,
  getPulseState,
  getSearchMatchIndices,
  getSearchDim
).then((app) => {
  initControls({
    store,
    getProjected,
    getAppSize: () => ({ w: app.screen.width, h: app.screen.height }),
    getSpatialGrid: () => spatialGrid,
    focusCameraOnNode,
    triggerPulse,
    onRequestCommandPalette: () => onRequestCommandPalette(),
    onRequestRename: () => onRequestRename(),
    onRequestConfirmDelete: (hasChildren, confirm) => onRequestConfirmDelete(hasChildren, confirm),
  });

  app.ticker.add((t) => {
    const state = store.getState();
    const nodeById = new Map(state.nodes.map((n, i) => [n.id, i]));
    stepPhysics(state.nodes, state.edges, nodeById, t.deltaMS / 1000);
    tickControls(t.deltaMS / 1000);
  });

  const resizeObserver = new ResizeObserver(() => {
    resizeStarfield(app.screen.width, app.screen.height);
  });
  resizeObserver.observe(pixiHost);
});

const appRoot = document.getElementById('root');
if (appRoot) {
  const uiWrapper = document.createElement('div');
  uiWrapper.style.cssText = 'pointer-events:none;position:fixed;inset:0;z-index:100;';
  appRoot.appendChild(uiWrapper);
  ReactDOM.createRoot(uiWrapper).render(
    <React.StrictMode>
      <App
        store={store}
        setCommandPalette={setCommandPaletteHandler}
        setRename={setRenameHandler}
        setConfirmDelete={setConfirmDeleteHandler}
        setSearchState={setSearchState}
        focusCameraOnNode={focusCameraOnNode}
      />
    </React.StrictMode>
  );
}

export { getApp, setFocusTarget };
