/**
 * Top bar: search, orbit toggle, export/import, command palette.
 * Minimal React; no per-frame state.
 */

import React, { useState, useCallback, useRef, useEffect } from 'react';
import type { GraphStore } from '@/graph/store';
import { exportGraph, importGraph } from '@/io/persistence';

import './App.css';

interface AppProps {
  store: GraphStore;
  setCommandPalette: (fn: () => void) => void;
  setRename: (fn: () => void) => void;
  setConfirmDelete: (fn: (hasChildren: boolean, confirm: () => void) => void) => void;
  setSearchState: (matches: Set<number>, dim: boolean) => void;
  focusCameraOnNode: (id: string) => void;
}

export function App({
  store,
  setCommandPalette,
  setRename,
  setConfirmDelete,
  setSearchState,
  focusCameraOnNode,
}: AppProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmDeleteCb, setConfirmDeleteCb] = useState<(() => void) | null>(null);
  const [orbitMode, setOrbitMode] = useState(true);
  const searchCycleIndex = useRef(0);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const openCommandPalette = useCallback(() => {
    setCommandPaletteOpen(true);
  }, []);
  setCommandPalette(openCommandPalette);

  const openRename = useCallback(() => {
    const id = store.getSelectedId();
    if (!id) return;
    const node = store.getNodeById(id);
    if (!node) return;
    setRenameId(id);
    setRenameValue(node.label);
    setRenameOpen(true);
    setTimeout(() => renameInputRef.current?.focus(), 0);
  }, [store]);
  setRename(openRename);

  const openConfirmDelete = useCallback((_hasChildren: boolean, confirm: () => void) => {
    setConfirmDeleteCb(() => confirm);
    setConfirmDeleteOpen(true);
  }, []);
  setConfirmDelete(openConfirmDelete);

  useEffect(() => {
    store.setSettings({ orbitMode });
  }, [orbitMode, store]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchState(new Set(), false);
      return;
    }
    const q = searchQuery.toLowerCase();
    const state = store.getState();
    const matches = new Set<number>();
    state.nodes.forEach((n, i) => {
      if (n.label.toLowerCase().includes(q)) matches.add(i);
    });
    setSearchState(matches, true);
  }, [searchQuery, store, setSearchState]);

  const cycleSearch = useCallback(() => {
    if (!searchQuery.trim()) return;
    const q = searchQuery.toLowerCase();
    const state = store.getState();
    const indices: number[] = [];
    state.nodes.forEach((n, i) => {
      if (n.label.toLowerCase().includes(q)) indices.push(i);
    });
    if (indices.length === 0) return;
    searchCycleIndex.current = (searchCycleIndex.current + 1) % indices.length;
    const idx = indices[searchCycleIndex.current];
    const nodeId = store.getNodeIdByIndex(idx);
    if (nodeId) {
      store.setSelectedId(nodeId);
      focusCameraOnNode(nodeId);
    }
  }, [searchQuery, store, focusCameraOnNode]);

  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        cycleSearch();
      }
      if (e.key === 'Escape') {
        setSearchQuery('');
      }
    },
    [cycleSearch]
  );

  const handleExport = useCallback(async () => {
    const state = store.getState();
    await exportGraph(state);
  }, [store]);

  const handleImport = useCallback(async () => {
    const state = await importGraph();
    if (state) store.replaceState(state);
  }, [store]);

  const handleRenameSubmit = useCallback(() => {
    if (renameId) store.renameNode(renameId, renameValue.trim() || 'Untitled');
    setRenameOpen(false);
    setRenameId(null);
  }, [renameId, renameValue, store]);

  const handleConfirmDeleteOk = useCallback(() => {
    confirmDeleteCb?.();
    setConfirmDeleteOpen(false);
    setConfirmDeleteCb(null);
  }, [confirmDeleteCb]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <span className="logo">Idea Galaxy</span>
          <input
            type="text"
            className="search-input"
            placeholder="Search..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
          />
        </div>
        <div className="topbar-right">
          <label className="orbit-toggle">
            <input
              type="checkbox"
              checked={orbitMode}
              onChange={(e) => setOrbitMode(e.target.checked)}
            />
            Orbit
          </label>
          <button type="button" className="btn" onClick={handleExport}>
            Export
          </button>
          <button type="button" className="btn" onClick={handleImport}>
            Import
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setCommandPaletteOpen(true)}
            title="Command palette (⌘K)"
          >
            ⌘K
          </button>
        </div>
      </header>

      {commandPaletteOpen && (
        <div className="modal-overlay" onClick={() => setCommandPaletteOpen(false)}>
          <div className="command-palette" onClick={(e) => e.stopPropagation()}>
            <div className="cp-section">
              <button type="button" onClick={() => { setOrbitMode(!orbitMode); setCommandPaletteOpen(false); }}>
                {orbitMode ? 'Disable' : 'Enable'} Orbit Mode
              </button>
              <button type="button" onClick={() => { handleExport(); setCommandPaletteOpen(false); }}>
                Export JSON
              </button>
              <button type="button" onClick={() => { handleImport(); setCommandPaletteOpen(false); }}>
                Import JSON
              </button>
            </div>
            <button type="button" className="cp-close" onClick={() => setCommandPaletteOpen(false)}>
              Close (Esc)
            </button>
          </div>
        </div>
      )}

      {renameOpen && (
        <div className="modal-overlay" onClick={() => setRenameOpen(false)}>
          <div className="rename-dialog" onClick={(e) => e.stopPropagation()}>
            <label>Rename node</label>
            <input
              ref={renameInputRef}
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRenameSubmit();
                if (e.key === 'Escape') setRenameOpen(false);
              }}
            />
            <div className="dialog-actions">
              <button type="button" onClick={() => setRenameOpen(false)}>Cancel</button>
              <button type="button" onClick={handleRenameSubmit}>OK</button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteOpen && (
        <div className="modal-overlay" onClick={() => setConfirmDeleteOpen(false)}>
          <div className="confirm-dialog" onClick={(e) => e.stopPropagation()}>
            <p>Delete this node? It has children.</p>
            <div className="dialog-actions">
              <button type="button" onClick={() => setConfirmDeleteOpen(false)}>Cancel</button>
              <button type="button" className="danger" onClick={handleConfirmDeleteOk}>OK</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
