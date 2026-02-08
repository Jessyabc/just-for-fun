/**
 * Single Pixi Application, one rAF loop.
 * Layers: starfield (bg), edges, nodes, pulse, labels.
 * No React state per frame; data from store + projected arrays.
 */

import { Application, Graphics, Text, Container } from 'pixi.js';
import type { GraphStore } from '@/graph/store';
import type { Node, PulseState } from '@/graph/model';
import { project } from '@/render/camera';
import type { ProjectedPoint } from '@/render/camera';
import { createStarfield, drawStarfieldInto } from '@/render/starfield';

const NODE_BASE_RADIUS = 12;
const NODE_GLOW_RADIUS = 28;
const EDGE_ALPHA = 0.35;
const EDGE_WIDTH = 1.2;
const PULSE_SPEED = 0.35;
const PULSE_MAX_RADIUS = 600;

export interface RendererContext {
  app: Application;
  store: GraphStore;
  getPulseState: () => PulseState;
  getSearchMatchIndices: () => Set<number>;
  getSearchDim: () => boolean;
}

let ctx: RendererContext | null = null;
let starfield: Graphics;
let edgesLayer: Graphics;
let nodesLayer: Graphics;
let pulseLayer: Graphics;
let labelsContainer: Container;
let projected: ProjectedPoint[] = [];
let labelTexts: Map<number, Text> = new Map();

export async function initRenderer(
  canvasHost: HTMLDivElement,
  store: GraphStore,
  getPulseState: () => PulseState,
  getSearchMatchIndices: () => Set<number>,
  getSearchDim: () => boolean
): Promise<Application> {
  const app = new Application();
  await app.init({
    background: '#0a0a12',
    resizeTo: canvasHost,
    antialias: true,
    resolution: Math.min(2, window.devicePixelRatio || 1),
    autoDensity: true,
  });

  canvasHost.appendChild(app.canvas);

  starfield = createStarfield(800, 600, 1.2);
  starfield.zIndex = 0;
  app.stage.addChild(starfield);

  edgesLayer = new Graphics();
  edgesLayer.zIndex = 1;
  app.stage.addChild(edgesLayer);

  nodesLayer = new Graphics();
  nodesLayer.zIndex = 2;
  app.stage.addChild(nodesLayer);

  pulseLayer = new Graphics();
  pulseLayer.zIndex = 3;
  app.stage.addChild(pulseLayer);

  labelsContainer = new Container();
  labelsContainer.zIndex = 4;
  app.stage.addChild(labelsContainer);

  ctx = {
    app,
    store,
    getPulseState,
    getSearchMatchIndices,
    getSearchDim,
  };

  app.ticker.add(tick);
  return app;
}

function heatForNode(node: Node, selectedId: string | null): number {
  const base = node.heatOverride ?? Math.min(1, 0.2 + (node.descendantCount || 0) * 0.015);
  if (selectedId && node.id === selectedId) return 1;
  return base;
}

function tick(): void {
  if (!ctx) return;
  const { app, store } = ctx;
  const state = store.getState();
  const { nodes, edges, camera, settings } = state;
  const selectedId = store.getSelectedId();
  const pulse = ctx.getPulseState();
  const searchMatches = ctx.getSearchMatchIndices();
  const searchDim = ctx.getSearchDim();

  const w = app.screen.width;
  const h = app.screen.height;

  projected = nodes.map((n) => project(n.position, camera, w, h));

  const showLabels =
    settings.labelZoomThreshold > 0 && camera.zoom >= 1 / settings.labelZoomThreshold;

  edgesLayer.clear();
  for (const e of edges) {
    const i = store.getNodeIndex(e.from);
    const j = store.getNodeIndex(e.to);
    if (i < 0 || j < 0) continue;
    const a = projected[i];
    const b = projected[j];
    if (!a || !b) continue;
    const dim = searchDim && !searchMatches.has(i) && !searchMatches.has(j);
    edgesLayer.moveTo(a.sx, a.sy);
    edgesLayer.lineTo(b.sx, b.sy);
    edgesLayer.stroke({
      width: EDGE_WIDTH,
      color: 0xa0b0ff,
      alpha: dim ? EDGE_ALPHA * 0.3 : EDGE_ALPHA,
    });
  }

  const order = projected
    .map((_, i) => i)
    .sort((a, b) => (projected[a]?.depth ?? 0) - (projected[b]?.depth ?? 0));

  nodesLayer.clear();
  for (const i of order) {
    const node = nodes[i];
    const p = projected[i];
    if (!node || !p) continue;
    const dim = searchDim && !searchMatches.has(i);
    const heat = heatForNode(node, selectedId);
    const isSelected = node.id === selectedId;
    const hovered = store.getHoveredIndex() === i;
    const radius = NODE_BASE_RADIUS * p.scale;
    const glowRadius = NODE_GLOW_RADIUS * p.scale;
    const alpha = dim ? 0.25 : 0.4 + heat * 0.5;
    const glowAlpha = dim ? 0.08 : (0.08 + heat * 0.12) * (1 + (hovered ? 0.2 : 0));
    nodesLayer.circle(p.sx, p.sy, glowRadius);
    nodesLayer.fill({ color: 0xc8d4ff, alpha: glowAlpha });
    nodesLayer.circle(p.sx, p.sy, radius);
    nodesLayer.fill({
      color: isSelected ? 0xffffff : 0xe8eeff,
      alpha: isSelected ? 1 : alpha,
    });
    if (isSelected) {
      nodesLayer.circle(p.sx, p.sy, radius + 2);
      nodesLayer.stroke({ width: 2, color: 0xffffff, alpha: 0.9 });
    }
  }

  pulseLayer.clear();
  if (pulse.active && pulse.originNodeId) {
    const originIdx = store.getNodeIndex(pulse.originNodeId);
    if (originIdx >= 0 && projected[originIdx]) {
      const elapsed = (performance.now() - pulse.startTime) / 1000;
      const r = Math.min(elapsed * PULSE_SPEED * PULSE_MAX_RADIUS, PULSE_MAX_RADIUS);
      const progress = r / PULSE_MAX_RADIUS;
      const alpha = (1 - progress) * 0.4;
      const o = projected[originIdx];
      pulseLayer.circle(o.sx, o.sy, r);
      pulseLayer.stroke({ width: 3, color: 0xa0c0ff, alpha });
    }
  }

  if (showLabels || selectedId || store.getHoveredIndex() >= 0) {
    const toShow = new Set<number>();
    if (showLabels) order.forEach((i) => toShow.add(i));
    if (selectedId) toShow.add(store.getNodeIndex(selectedId));
    toShow.add(store.getHoveredIndex());
    toShow.delete(-1);

    const existing = new Set(labelTexts.keys());
    for (const i of toShow) {
      existing.delete(i);
      const node = nodes[i];
      const p = projected[i];
      if (!node || !p) continue;
      let text = labelTexts.get(i);
      if (!text) {
        text = new Text({
          text: node.label,
          style: {
            fontFamily: 'system-ui, sans-serif',
            fontSize: 13,
            fill: 0xe0e8ff,
          },
        });
        text.anchor.set(0.5, 0);
        labelTexts.set(i, text);
        labelsContainer.addChild(text);
      }
      text.text = node.label;
      text.x = p.sx;
      text.y = p.sy + NODE_BASE_RADIUS * p.scale + 4;
      text.alpha = node.id === selectedId || store.getHoveredIndex() === i ? 1 : 0.85;
    }
    for (const i of existing) {
      const t = labelTexts.get(i);
      if (t) {
        labelsContainer.removeChild(t);
        labelTexts.delete(i);
      }
    }
  } else {
    labelsContainer.removeChildren();
    labelTexts.clear();
  }
}

export function resizeStarfield(width: number, height: number): void {
  drawStarfieldInto(starfield, width, height, 1.2);
}

export function getProjected(): ProjectedPoint[] {
  return projected;
}

export function getApp(): Application | null {
  return ctx?.app ?? null;
}
