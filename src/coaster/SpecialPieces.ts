import * as THREE from 'three';
import { TrackSystem } from './TrackSystem';

let portalPairCounter = 0;

/**
 * Computes the current forward horizontal direction & starting point at the track head
 * so special track pieces stamp seamlessly onto any user-drawn coaster!
 */
function getHeadBasis(track: TrackSystem): {
  head: THREE.Vector3;
  fwd: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
} {
  const n = track.nodes.length;
  const head = track.nodes[n - 1].position.clone();
  const prev = n >= 2 ? track.nodes[n - 2].position : head.clone().add(new THREE.Vector3(-1, 0, 0));

  const fwd = new THREE.Vector3().subVectors(head, prev);
  fwd.y = 0;
  if (fwd.lengthSq() < 0.001) fwd.set(1, 0, 0);
  fwd.normalize();

  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
  return { head, fwd, right, up };
}

function reopenIfClosed(track: TrackSystem): void {
  if (track.closed) {
    track.closed = false;
  }
}

/**
 * Stamps a true 360° clothoid-inspired Vertical Loop with smooth lateral offset
 * so entry and exit rails clear each other cleanly inside a living room!
 */
export function stampVerticalLoop(track: TrackSystem): string {
  reopenIfClosed(track);
  const { head, fwd, right, up } = getHeadBasis(track);

  const radius = 0.44;
  const lateralShift = 0.24;
  const baseY = Math.max(0.32, Math.min(head.y, 0.95));

  // Entry boost lead-in so the train always has thrilling momentum to clear the loop!
  const pEntry = head.clone().addScaledVector(fwd, 0.42);
  pEntry.y = baseY;
  track.addNode(pEntry, 'boost', 0);

  const center = pEntry
    .clone()
    .addScaledVector(fwd, 0.36)
    .addScaledVector(up, radius);

  // 7 clean waypoints forming a crisp vertical clothoid loop
  const loopAngles = [
    -Math.PI * 0.42,
    -Math.PI * 0.12,
    Math.PI * 0.22,
    Math.PI * 0.5, // Crown (inverted!)
    Math.PI * 0.78,
    Math.PI * 1.12,
    Math.PI * 1.42,
  ];

  loopAngles.forEach((theta, idx) => {
    const progress = idx / (loopAngles.length - 1);
    const localR = radius * (1 - 0.14 * Math.sin(progress * Math.PI)); // subtle teardrop clothoid
    const pos = center
      .clone()
      .addScaledVector(fwd, Math.cos(theta) * localR)
      .addScaledVector(up, Math.sin(theta) * localR)
      .addScaledVector(right, (progress - 0.5) * lateralShift);
    pos.y = Math.max(0.24, pos.y);
    track.addNode(pos, 'normal', 0);
  });

  // Smooth level exit out of the loop
  const pExit = pEntry
    .clone()
    .addScaledVector(fwd, 0.92)
    .addScaledVector(right, lateralShift * 0.55);
  pExit.y = baseY;
  track.addNode(pExit, 'normal', 0);

  return 'Stamped 360° Vertical Loop with Turbo Lead-in!';
}

/** Stamps a blazing Turbo Boost accelerator straightaway */
export function stampTurboBoost(track: TrackSystem): string {
  reopenIfClosed(track);
  const { head, fwd } = getHeadBasis(track);

  const p1 = head.clone().addScaledVector(fwd, 0.42);
  const p2 = head.clone().addScaledVector(fwd, 0.92);
  track.addNode(p1, 'boost', 0);
  track.addNode(p2, 'boost', 0);

  return 'Added Turbo Boost Pad!';
}

/** Stamps a dramatic Chain Lift Hill rising smoothly to an exciting drop crest */
export function stampChainLift(track: TrackSystem): string {
  reopenIfClosed(track);
  const { head, fwd, up } = getHeadBasis(track);

  const climbH = Math.min(1.05, 2.2 - head.y);
  const actualClimb = Math.max(0.45, climbH);

  const p1 = head.clone().addScaledVector(fwd, 0.42).addScaledVector(up, actualClimb * 0.38);
  const p2 = head.clone().addScaledVector(fwd, 0.88).addScaledVector(up, actualClimb * 0.85);
  const pCrest = head.clone().addScaledVector(fwd, 1.24).addScaledVector(up, actualClimb);

  track.addNode(p1, 'lift', 0);
  track.addNode(p2, 'lift', 0);
  track.addNode(pCrest, 'normal', 0);

  return 'Added Chain Lift Hill!';
}

/** Stamps an exhilarating Zero-G Barrel Roll / Corkscrew (full 360° roll twist!) */
export function stampCorkscrew(track: TrackSystem): string {
  reopenIfClosed(track);
  const { head, fwd, right, up } = getHeadBasis(track);

  const steps = 5;
  const totalLen = 1.45;
  const waveAmp = 0.16;

  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const angle = u * Math.PI * 2;
    const pos = head
      .clone()
      .addScaledVector(fwd, u * totalLen)
      .addScaledVector(right, Math.sin(angle) * waveAmp)
      .addScaledVector(up, (1 - Math.cos(angle)) * waveAmp * 0.75);
    track.addNode(pos, i === 1 ? 'boost' : 'normal', angle);
  }

  return 'Stamped Zero-G Corkscrew Barrel Roll!';
}

/**
 * Stamps a glowing Wormhole Portal pair (Entry -> Exit)!
 * When the coaster enters Portal A, it erupts in cyan warp sparks and blasts out of Portal B!
 */
export function stampWormholePortal(track: TrackSystem): string {
  reopenIfClosed(track);
  const { head, fwd, right, up } = getHeadBasis(track);
  const pairId = `portal_${++portalPairCounter}`;

  const pIn = head.clone().addScaledVector(fwd, 0.45);
  const pMid = head
    .clone()
    .addScaledVector(fwd, 0.92)
    .addScaledVector(right, 0.45)
    .addScaledVector(up, 0.28);
  const pOut = head
    .clone()
    .addScaledVector(fwd, 1.38)
    .addScaledVector(right, 0.62)
    .addScaledVector(up, 0.12);
  const pAfter = pOut.clone().addScaledVector(fwd, 0.45);

  track.addNode(pIn, 'portal_in', 0, pairId);
  track.addNode(pMid, 'normal', 0);
  track.addNode(pOut, 'portal_out', 0, pairId);
  track.addNode(pAfter, 'boost', 0);

  return 'Opened Glowing Wormhole Portal Pair!';
}
