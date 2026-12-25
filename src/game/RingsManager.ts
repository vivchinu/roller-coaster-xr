import * as THREE from 'three';
import { TrackSystem } from '../coaster/TrackSystem';

interface CollectibleRing {
  mesh: THREE.Group;
  position: THREE.Vector3;
  collected: boolean;
  respawnTimer: number;
  phase: number;
}

/**
 * Spawns shimmering golden-cyan floating collectible star rings along the coaster track.
 * Slicing through rings builds combos, awards points, bursts particles, and plays ascending chimes!
 */
export class RingsManager {
  public readonly group = new THREE.Group();
  public score = 0;
  public combo = 0;
  public collectedCount = 0;

  private rings: CollectibleRing[] = [];
  private rotMat = new THREE.Matrix4();

  constructor() {
    this.group.name = 'CollectibleRings';
  }

  public get totalCount(): number {
    return this.rings.length;
  }

  public rebuildForTrack(track: TrackSystem): void {
    this.clear();
    this.combo = 0;
    this.collectedCount = 0;

    if (track.totalLength < 1.2 || track.samples.length < 10) return;

    const ringCount = Math.max(4, Math.min(10, Math.floor(track.totalLength / 1.45)));
    const outerGeo = new THREE.TorusGeometry(0.125, 0.012, 10, 28);
    const starGeo = new THREE.OctahedronGeometry(0.026, 0);

    for (let i = 0; i < ringCount; i++) {
      // Distribute across non-station portions of the track
      const frac = 0.14 + (i / ringCount) * 0.78;
      const s = track.getSampleAtDistance(frac * track.totalLength);
      if (s.type === 'station' || s.type === 'portal_in' || s.type === 'portal_out') continue;

      const ringGroup = new THREE.Group();
      const ringPos = s.position.clone().addScaledVector(s.normal, 0.068);
      ringGroup.position.copy(ringPos);

      this.rotMat.makeBasis(s.binormal, s.normal, s.tangent);
      ringGroup.quaternion.setFromRotationMatrix(this.rotMat);

      const ringMat = new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xffa600,
        emissiveIntensity: 0.9,
        roughness: 0.2,
        metalness: 0.65,
      });
      const outer = new THREE.Mesh(outerGeo, ringMat);
      ringGroup.add(outer);

      const gemMat = new THREE.MeshBasicMaterial({ color: 0x00f5d4 });
      const gem = new THREE.Mesh(starGeo, gemMat);
      gem.position.set(0, 0.125, 0);
      ringGroup.add(gem);

      this.group.add(ringGroup);
      this.rings.push({
        mesh: ringGroup,
        position: ringPos,
        collected: false,
        respawnTimer: 0,
        phase: i * 0.9,
      });
    }
  }

  public resetLapRings(): void {
    this.collectedCount = 0;
    for (const r of this.rings) {
      r.collected = false;
      r.respawnTimer = 0;
      r.mesh.visible = true;
      r.mesh.scale.setScalar(1);
    }
  }

  public update(
    dt: number,
    elapsed: number,
    trainPos: THREE.Vector3,
    onCollect: (pos: THREE.Vector3, combo: number, allCollected: boolean) => void
  ): void {
    for (const r of this.rings) {
      if (r.collected) {
        r.respawnTimer -= dt;
        if (r.respawnTimer <= 0) {
          r.collected = false;
          r.mesh.visible = true;
          r.mesh.scale.setScalar(1);
        }
        continue;
      }

      // Spin & gently bob
      r.mesh.children[0].rotation.z = elapsed * 2.2 + r.phase;
      r.mesh.children[1].rotation.y = elapsed * 4.0 + r.phase;

      if (trainPos.distanceTo(r.position) < 0.19) {
        r.collected = true;
        r.respawnTimer = 14.0;
        r.mesh.visible = false;
        this.combo += 1;
        this.collectedCount += 1;
        this.score += 100 * Math.min(this.combo, 5);
        const allCollected = this.collectedCount >= this.rings.length && this.rings.length > 0;
        onCollect(r.position, this.combo, allCollected);
      }
    }
  }

  private clear(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.rings = [];
  }
}
