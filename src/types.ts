import * as THREE from 'three';

export type SegmentType =
  | 'station'
  | 'normal'
  | 'lift'
  | 'boost'
  | 'portal_in'
  | 'portal_out'
  | 'brake';

export type CameraMode = 'builder' | 'first-person' | 'chase';

export type ThemeId = 'neon-mr' | 'theme-park' | 'cyber-synth';

export type EnvironmentMode = 'room-sim' | 'webcam-ar' | 'webxr-ar';

export interface TrackNodeData {
  id: string;
  position: THREE.Vector3;
  type: SegmentType;
  /** Extra manual roll angle in radians (e.g., corkscrew barrel roll) */
  rollOffset: number;
  /** Optional portal pair identifier */
  portalPairId?: string;
}

export interface SerializedNode {
  x: number;
  y: number;
  z: number;
  type: SegmentType;
  rollOffset?: number;
  portalPairId?: string;
}

export interface TrackPreset {
  id: string;
  name: string;
  tagline: string;
  closed: boolean;
  nodes: SerializedNode[];
}

export interface SamplePoint {
  t: number;
  distance: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  binormal: THREE.Vector3;
  curvature: number;
  bankAngle: number;
  type: SegmentType;
  portalPairId?: string;
}

export interface TelemetryData {
  speedKmh: number;
  speedMs: number;
  verticalG: number;
  lateralG: number;
  altitudeM: number;
  thrillScore: number;
  airtimeSeconds: number;
  laps: number;
  ringScore: number;
  ringCombo: number;
  ringsCollected: number;
  ringsTotal: number;
  activeSegment: SegmentType;
}

export interface ThemePalette {
  id: ThemeId;
  name: string;
  railPrimary: number;
  railEmissive: number;
  tieColor: number;
  supportColor: number;
  supportEmissive: number;
  previewColor: number;
  boostColor: number;
  liftColor: number;
  portalColorA: number;
  portalColorB: number;
  carBody: number;
  carAccent: number;
  sparkColor: number;
}

export const THEMES: Record<ThemeId, ThemePalette> = {
  'neon-mr': {
    id: 'neon-mr',
    name: 'Neon MR',
    railPrimary: 0x1d7dfa,
    railEmissive: 0x0b4fc2,
    tieColor: 0xf4f8ff,
    supportColor: 0x00f0ff,
    supportEmissive: 0x00d9ff,
    previewColor: 0x22ff66,
    boostColor: 0xff6b1a,
    liftColor: 0xffc233,
    portalColorA: 0x00f5d4,
    portalColorB: 0xff9f1c,
    carBody: 0x102542,
    carAccent: 0x00f0ff,
    sparkColor: 0x5ef2ff,
  },
  'theme-park': {
    id: 'theme-park',
    name: 'Classic Park',
    railPrimary: 0xe63946,
    railEmissive: 0x5a0d16,
    tieColor: 0xfefae0,
    supportColor: 0xd9e3ec,
    supportEmissive: 0x294866,
    previewColor: 0x38d973,
    boostColor: 0xff8c1a,
    liftColor: 0xf4a261,
    portalColorA: 0x2ec4b6,
    portalColorB: 0xffbf69,
    carBody: 0xf4a261,
    carAccent: 0xffe066,
    sparkColor: 0xffd166,
  },
  'cyber-synth': {
    id: 'cyber-synth',
    name: 'Solar Holo',
    railPrimary: 0x00e5c0,
    railEmissive: 0x009980,
    tieColor: 0xe8fffb,
    supportColor: 0x38e8ff,
    supportEmissive: 0x00a6cc,
    previewColor: 0x70ff33,
    boostColor: 0xff4d00,
    liftColor: 0xffd000,
    portalColorA: 0x00f0ff,
    portalColorB: 0xff5964,
    carBody: 0x13293d,
    carAccent: 0xffb703,
    sparkColor: 0xffd166,
  },
};
