/**
 * Export/import graph state as JSON. Uses Tauri dialog/fs when available.
 */

import type { GraphState, GalaxyExport } from '@/graph/model';

const EXPORT_VERSION = 1;

export function stateToExport(state: GraphState): GalaxyExport {
  return {
    version: EXPORT_VERSION,
    nodes: state.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      position: { ...n.position },
      velocity: n.velocity,
      parentId: n.parentId,
      heatOverride: n.heatOverride,
    })),
    edges: state.edges.map((e) => ({ from: e.from, to: e.to })),
    camera: {
      ...state.camera,
      orbitQuat: { ...state.camera.orbitQuat },
    },
    settings: { ...state.settings },
    rootId: state.rootId,
  };
}

export function exportToState(data: GalaxyExport): GraphState {
  return {
    nodes: data.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      position: { ...n.position },
      velocity: n.velocity ?? { x: 0, y: 0, z: 0 },
      parentId: n.parentId,
      heatOverride: n.heatOverride,
      pinned: false,
      descendantCount: 0,
    })),
    edges: data.edges.map((e) => ({ from: e.from, to: e.to })),
    camera: {
      ...data.camera,
      orbitQuat: data.camera.orbitQuat
        ? { ...data.camera.orbitQuat }
        : { x: 0, y: 0, z: 0, w: 1 },
    },
    settings: data.settings ?? { orbitMode: true, labelZoomThreshold: 0.8 },
    rootId: data.rootId ?? data.nodes[0]?.id ?? 'root',
  };
}

function isTauri(): boolean {
  return typeof window !== 'undefined' && !! (window as unknown as { __TAURI__?: unknown }).__TAURI__;
}

export async function exportGraph(state: GraphState): Promise<void> {
  const data = stateToExport(state);
  const json = JSON.stringify(data, null, 2);
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({
      defaultPath: 'idea-galaxy.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (!path) return;
    await writeTextFile(path, json);
  } else {
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'idea-galaxy.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }
}

export async function importGraph(): Promise<GraphState | null> {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const { readTextFile } = await import('@tauri-apps/plugin-fs');
    const path = await open({
      multiple: false,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (path == null) return null;
    const pathStr = Array.isArray(path) ? path[0] : path;
    if (!pathStr) return null;
    const raw = await readTextFile(pathStr);
    const data = JSON.parse(raw) as GalaxyExport;
    if (!data.nodes?.length) return null;
    return exportToState(data);
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result as string) as GalaxyExport;
          if (!data.nodes?.length) resolve(null);
          else resolve(exportToState(data));
        } catch {
          resolve(null);
        }
      };
      reader.readAsText(file);
    };
    input.click();
  });
}
