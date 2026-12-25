import { SerializedNode, TrackPreset } from '../types';

const STORAGE_KEY = 'coasterroom_xr_saved_tracks_v1';

/**
 * 3 hand-tuned room-scale roller coaster presets designed around the living room
 * coffee table, sofa, and TV console (with vertical loops, turbo boosts, corkscrews, and portals!).
 */
export const TRACK_PRESETS: TrackPreset[] = [
  {
    id: 'living-room-loop',
    name: 'Living Room Loop',
    tagline: 'Chain lift over coffee table -> 360° vertical loop -> wormhole warp past the TV!',
    closed: true,
    nodes: [
      // Wooden Loading Station (left of coffee table, matching reference pin!)
      { x: -1.15, y: 0.78, z: 0.05, type: 'station' },
      { x: -0.58, y: 0.78, z: 0.05, type: 'station' },
      // Chain Lift climbing dramatically over the coffee table
      { x: -0.05, y: 1.08, z: -0.02, type: 'lift' },
      { x: 0.45, y: 1.48, z: -0.14, type: 'lift' },
      { x: 0.92, y: 1.62, z: -0.45, type: 'normal' },
      // Steep plunge into Turbo Boost!
      { x: 1.25, y: 0.88, z: -0.88, type: 'normal' },
      { x: 1.05, y: 0.56, z: -1.35, type: 'boost' },
      // 360° Clothoid Vertical Loop in front of the TV console!
      { x: 0.55, y: 0.54, z: -1.52, type: 'boost' },
      { x: 0.14, y: 0.86, z: -1.56, type: 'normal' },
      { x: 0.16, y: 1.38, z: -1.52, type: 'normal' },
      { x: 0.46, y: 1.54, z: -1.44, type: 'normal' },
      { x: 0.72, y: 1.28, z: -1.36, type: 'normal' },
      { x: 0.62, y: 0.74, z: -1.32, type: 'normal' },
      { x: 0.18, y: 0.56, z: -1.28, type: 'normal' },
      // Wormhole Portal Entry -> Exit swoop across the left living room!
      { x: -0.45, y: 0.68, z: -1.36, type: 'portal_in', portalPairId: 'preset_p1' },
      { x: -1.18, y: 1.15, z: -1.22, type: 'normal' },
      { x: -1.62, y: 0.92, z: -0.68, type: 'portal_out', portalPairId: 'preset_p1' },
      // Sweeping banked curve around the sofa back to station
      { x: -1.82, y: 0.66, z: 0.25, type: 'boost' },
      { x: -1.45, y: 0.88, z: 0.98, type: 'normal' },
      { x: -0.78, y: 0.92, z: 1.15, type: 'normal' },
      { x: -1.55, y: 0.78, z: 0.62, type: 'brake' },
    ],
  },
  {
    id: 'tabletop-corkscrew',
    name: 'Tabletop Corkscrew',
    tagline: 'Ultra-fast coffee-table figure-8 with a 360° Zero-G barrel roll!',
    closed: true,
    nodes: [
      { x: -0.92, y: 0.72, z: 0.2, type: 'station' },
      { x: -0.42, y: 0.72, z: 0.2, type: 'station' },
      { x: 0.12, y: 0.74, z: 0.16, type: 'boost' },
      // Zero-G 360° Corkscrew straight over the glass coffee table!
      { x: 0.55, y: 0.84, z: 0.05, type: 'normal', rollOffset: Math.PI * 0.5 },
      { x: 0.95, y: 0.96, z: -0.08, type: 'normal', rollOffset: Math.PI },
      { x: 1.32, y: 0.84, z: -0.22, type: 'normal', rollOffset: Math.PI * 1.5 },
      { x: 1.62, y: 0.72, z: -0.45, type: 'normal', rollOffset: Math.PI * 2 },
      // Tight high-G banked sweep
      { x: 1.55, y: 1.18, z: -1.05, type: 'normal' },
      { x: 0.85, y: 1.32, z: -1.35, type: 'normal' },
      { x: 0.15, y: 0.76, z: -0.92, type: 'boost' },
      { x: -0.45, y: 1.15, z: -0.48, type: 'normal' },
      { x: -1.18, y: 1.05, z: -0.82, type: 'normal' },
      { x: -1.55, y: 0.74, z: -0.28, type: 'brake' },
    ],
  },
  {
    id: 'grand-room-canyon',
    name: 'Grand Room Canyon',
    tagline: 'Sky-high full-room mega coaster soaring past windows, TV & sofa!',
    closed: true,
    nodes: [
      { x: -1.35, y: 0.82, z: 0.55, type: 'station' },
      { x: -0.75, y: 0.82, z: 0.55, type: 'station' },
      { x: -0.1, y: 1.25, z: 0.52, type: 'lift' },
      { x: 0.65, y: 1.85, z: 0.45, type: 'lift' },
      { x: 1.48, y: 2.08, z: 0.15, type: 'normal' },
      // Massive plunge past the right window!
      { x: 2.15, y: 1.15, z: -0.75, type: 'normal' },
      { x: 1.88, y: 0.55, z: -1.68, type: 'boost' },
      { x: 0.85, y: 0.72, z: -2.02, type: 'boost' },
      { x: -0.25, y: 1.55, z: -1.95, type: 'normal' },
      { x: -1.35, y: 1.88, z: -1.78, type: 'normal' },
      // Dive through Wormhole Portal!
      { x: -2.18, y: 1.12, z: -1.25, type: 'portal_in', portalPairId: 'canyon_p1' },
      { x: -2.35, y: 0.68, z: -0.35, type: 'normal' },
      { x: -2.05, y: 0.85, z: 0.82, type: 'portal_out', portalPairId: 'canyon_p1' },
      { x: -1.12, y: 1.28, z: 1.32, type: 'normal' },
      { x: 0.18, y: 1.15, z: 1.22, type: 'boost' },
      { x: 0.95, y: 0.72, z: 0.85, type: 'normal' },
      { x: -0.25, y: 0.78, z: 1.15, type: 'brake' },
      { x: -1.75, y: 0.82, z: 0.95, type: 'brake' },
    ],
  },
];

export interface SavedTrackEntry {
  id: string;
  name: string;
  savedAt: string;
  closed: boolean;
  nodes: SerializedNode[];
}

export function loadSavedTracks(): SavedTrackEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomTrack(
  name: string,
  closed: boolean,
  nodes: SerializedNode[]
): SavedTrackEntry {
  const existing = loadSavedTracks();
  const entry: SavedTrackEntry = {
    id: `custom_${Date.now()}`,
    name: name.trim() || `Room Coaster #${existing.length + 1}`,
    savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    closed,
    nodes,
  };
  const updated = [entry, ...existing].slice(0, 8);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return entry;
}

export function deleteSavedTrack(id: string): void {
  const remaining = loadSavedTracks().filter((t) => t.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
  } catch {
    // Ignore
  }
}
