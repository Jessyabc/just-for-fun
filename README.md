# Idea Galaxy — Nebula Brainstorm Playground

A smooth, GPU-rendered idea graph where thoughts become a living constellation. Built with Tauri, Vite, TypeScript, PixiJS, and React (minimal overlay only).

---

## 1) Architecture summary (max 12 lines)

- **Single Pixi Application** with one `app.ticker` loop: each frame runs physics (fixed timestep), then control inertia, then Pixi renders. No React state updates per frame.
- **Graph state** lives in a plain store (`src/graph/store.ts`): nodes (3D world positions), edges, camera (pan/zoom + orbit quaternion), settings. Commands: createChild, createSibling, deleteNode, renameNode, selection, pin.
- **Rendering** is 100% Pixi: starfield (procedural points), edges (one Graphics), nodes (one Graphics, depth-sorted), pulse ring, labels (only when zoomed or selected/hovered). Projection uses camera.ts (quat rotation + scale by depth).
- **Orbit mode** uses arcball rotation: world positions are 3D; drag rotates the world quaternion; inertia applied in controls. When off, drag pans in 2D.
- **Physics** (fixed timestep): repulsion, edge springs, damping, soft center force; pinned nodes during drag. **Spatial grid** (world x,y) used for hit-test to avoid scanning all nodes.
- **Persistence**: export/import JSON via Tauri dialog+fs (or browser download/file input in dev). Round-trip includes nodes, edges, camera, orbit quat, settings.
- **Search** highlights matches and dims others; Enter cycles and focuses camera. **Curiosity Pulse** (Space) draws an expanding ring from the selected node.
- **Lineage heat** from descendant count drives glow intensity and ring; selected node gets full intensity and crisp ring.

---

## 2) File tree

```
Fun for Jess/
├── index.html
├── package.json
├── tsconfig.json
├── tsconfig.node.json
├── vite.config.ts
├── README.md
├── src/
│   ├── main.tsx              # Entry: store, pulse/search state, init renderer + controls, React mount
│   ├── vite-env.d.ts
│   ├── graph/
│   │   ├── model.ts           # Types: Node, Edge, Vec3, Quat, CameraState, AppSettings, GalaxyExport
│   │   └── store.ts           # createGraphStore, commands, selection, pin
│   ├── physics/
│   │   └── sim.ts             # stepPhysics (fixed dt), recalcDescendantCounts
│   ├── render/
│   │   ├── camera.ts          # project, unproject, arcballQuat, screenToSphere, quatMultiply, quatRotateVec3
│   │   ├── renderer.ts        # initRenderer, tick (edges, nodes, pulse, labels), resizeStarfield, getProjected
│   │   └── starfield.ts       # createStarfield, drawStarfieldInto (procedural stars)
│   ├── input/
│   │   └── controls.ts        # initControls, wheel (zoom to cursor), mouse (drag node / pan / orbit), keys, tickControls, focus target
│   ├── io/
│   │   └── persistence.ts    # stateToExport, exportToState, exportGraph, importGraph (Tauri or browser fallback)
│   ├── utils/
│   │   └── spatialGrid.ts    # SpatialGrid: build(positions), queryNear, hitTest
│   └── ui/
│       ├── App.tsx            # Top bar: search, orbit toggle, export/import, ⌘K palette; rename + confirm delete modals
│       └── App.css
└── src-tauri/
    ├── Cargo.toml
    ├── tauri.conf.json
    ├── build.rs
    ├── capabilities/
    │   └── default.json       # core, dialog, fs permissions
    └── src/
        ├── lib.rs             # tauri::Builder + dialog + fs plugins
        └── main.rs            # idea_galaxy_lib::run()
```

---

## 3) Run steps

### Prerequisites

- **Node.js** 18+ and npm (or pnpm/yarn)
- **Rust** (rustup): `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`
- **Tauri deps (macOS):**  
  `xcode-select --install` (Xcode CLI tools)  
  (Tauri docs may list additional system libs for Windows/Linux.)

### Install

```bash
cd "Fun for Jess"
npm install
```

### Dev (desktop with Tauri)

```bash
npm run tauri dev
```

This runs `npm run dev` (Vite on port 1420) and opens the Tauri window. For **web-only** (no Tauri):

```bash
npm run dev
```

Then open `http://localhost:1420` and use Export/Import via browser download and file input.

### Build (production desktop)

```bash
npm run tauri build
```

Outputs under `src-tauri/target/release/` (and bundle artifacts per platform).

---

## 4) Performance tuning toggles

- **Labels**: Only shown when zoomed in past the threshold or for selected/hovered nodes. Threshold is in `AppSettings.labelZoomThreshold` (exported/imported); increase to show labels at smaller zoom, decrease to hide until more zoomed in.
- **Glow**: Implemented as a second, larger circle per node (no per-node Pixi filters). To reduce cost, you can lower `NODE_GLOW_RADIUS` or simplify to a single circle in `src/render/renderer.ts`.
- **Starfield**: `STAR_COUNT` and spread in `src/render/starfield.ts` control density; keep low for 120fps+ on weak GPUs.
- **Physics**: `DT`, `MAX_STEPS`, and force constants in `src/physics/sim.ts` control stability vs speed; spatial grid cell size in `SpatialGrid` affects hit-test cost.

---

## Acceptance checklist (target)

- Create nodes with **Enter** (child) and **Tab** (sibling); delete with **Backspace/Delete** (confirm when node has children).
- **Orbit mode**: drag background to roll the globe; toggle in top bar or **⌘/Ctrl+O**; inertia applied.
- **Space**: Curiosity Pulse from selected node (expanding ring).
- **Search**: type in top bar to highlight/dim; **Enter** cycles matches and focuses camera; **Esc** clears.
- **Double-click** node: focus camera (lerp) to that node.
- **Export/Import**: JSON round-trip restores graph and camera/orbit/settings.
- **~300 nodes** should run without stutter on a typical machine (fixed timestep + spatial grid + batched drawing).
