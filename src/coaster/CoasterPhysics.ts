import * as THREE from 'three';
import { SamplePoint, SegmentType, TelemetryData } from '../types';
import { TrackSystem } from './TrackSystem';

export interface PhysicsCallbacks {
  onBoost?: (pos: THREE.Vector3) => void;
  onPortalWarp?: (inPos: THREE.Vector3, outPos: THREE.Vector3) => void;
  onLapComplete?: (lapCount: number, pos: THREE.Vector3) => void;
  onDropExcitement?: (intensity: number) => void;
}

const GRAVITY_SCALE = 5.4; // Miniature room scale tuned for snappy, exciting visual momentum
const AIR_DRAG = 0.042;
const ROLLING_FRICTION = 0.14;
const SPEED_TO_KMH = 38.5; // Scales room-meter speed into realistic theme-park km/h HUD display!

export class CoasterPhysics {
  public distance = 0.25;
  public speed = 1.4; // meters/sec in room space
  public playing = true;
  public laps = 0;
  public airtimeSeconds = 0;
  public verticalG = 1.0;
  public lateralG = 0.0;
  public thrillScore = 7.4;

  private prevSegment: SegmentType = 'station';
  private prevTangent = new THREE.Vector3(1, 0, 0);
  private portalCooldown = 0;
  private dropCooldown = 0;
  private thrillAccumulator = 7.4;

  public reset(): void {
    this.distance = 0.25;
    this.speed = 1.35;
    this.laps = 0;
    this.airtimeSeconds = 0;
    this.verticalG = 1.0;
    this.lateralG = 0.0;
    this.portalCooldown = 0;
    this.dropCooldown = 0;
    this.prevSegment = 'station';
  }

  public step(
    dt: number,
    track: TrackSystem,
    callbacks: PhysicsCallbacks = {}
  ): SamplePoint {
    const safeDt = Math.min(dt, 0.05);
    if (track.totalLength < 0.2 || track.samples.length < 2) {
      return track.getSampleAtDistance(0);
    }

    if (this.portalCooldown > 0) this.portalCooldown -= safeDt;
    if (this.dropCooldown > 0) this.dropCooldown -= safeDt;

    const currentSample = track.getSampleAtDistance(this.distance);

    if (!this.playing) {
      return currentSample;
    }

    // Slope acceleration from gravity (tangent.y > 0 means climbing -> decelerate)
    const slopeSin = currentSample.tangent.y;
    let accel = -GRAVITY_SCALE * slopeSin;

    // Aerodynamic drag + rolling friction
    accel -= AIR_DRAG * this.speed * this.speed + ROLLING_FRICTION;

    // Segment-specific forces
    const segType = currentSample.type;
    if (segType === 'lift') {
      const targetLiftSpeed = 1.05;
      accel += (targetLiftSpeed - this.speed) * 4.8 + GRAVITY_SCALE * Math.max(0, slopeSin);
    } else if (segType === 'boost') {
      const targetBoostSpeed = 3.95;
      accel += Math.max(2.6, (targetBoostSpeed - this.speed) * 6.5);
      if (this.prevSegment !== 'boost') {
        callbacks.onBoost?.(currentSample.position);
      }
    } else if (segType === 'station') {
      // Smooth station launch / cruise pace
      const targetStationSpeed = 1.35;
      accel += (targetStationSpeed - this.speed) * 2.8;
    } else if (segType === 'brake') {
      const targetBrakeSpeed = 1.5;
      if (this.speed > targetBrakeSpeed) {
        accel -= (this.speed - targetBrakeSpeed) * 2.4;
      }
    }

    this.speed += accel * safeDt;

    // Gentle anti-stall guarantee so any creative user-built coaster stays fun & never freezes!
    const minSpeed = segType === 'lift' ? 0.88 : 0.62;
    this.speed = THREE.MathUtils.clamp(this.speed, minSpeed, 4.8);

    // Advance arc distance
    const prevDist = this.distance;
    this.distance += this.speed * safeDt;

    // Check Wormhole Portal warp trigger!
    if (this.portalCooldown <= 0) {
      const pairs = track.getPortalPairs();
      for (const pair of pairs) {
        if (Math.abs(this.distance - pair.inDist) < 0.14) {
          const inSample = track.getSampleAtDistance(pair.inDist);
          const outSample = track.getSampleAtDistance(pair.outDist);
          this.distance = pair.outDist + 0.16;
          this.speed = Math.max(this.speed * 1.25, 3.1);
          this.portalCooldown = 1.6;
          callbacks.onPortalWarp?.(inSample.position, outSample.position);
          break;
        }
      }
    }

    // Handle loop wrap or open-track bounce-back reset
    if (track.closed) {
      if (this.distance >= track.totalLength) {
        this.distance -= track.totalLength;
        this.laps += 1;
        callbacks.onLapComplete?.(this.laps, track.getSampleAtDistance(0).position);
      }
    } else if (this.distance >= track.totalLength - 0.08) {
      // Open track: smoothly restart from the wooden station
      this.distance = 0.2;
      this.speed = 1.35;
    }

    const nextSample = track.getSampleAtDistance(this.distance);

    // Compute real vertical & lateral G-forces from velocity + curvature vector
    const dDist = Math.max(Math.abs(this.distance - prevDist), 0.0005);
    const dTds = new THREE.Vector3()
      .subVectors(nextSample.tangent, this.prevTangent)
      .divideScalar(dDist);
    // Centripetal acceleration a_c = v^2 * dT/ds (scaled to real coaster feel)
    const centripAccel = dTds.multiplyScalar(this.speed * this.speed * 1.45);
    const gravityVec = new THREE.Vector3(0, -9.81, 0);
    // Proper acceleration felt by rider = a_c - g
    const feltAccel = centripAccel.clone().sub(gravityVec);

    const rawVertG = THREE.MathUtils.clamp(feltAccel.dot(nextSample.normal) / 9.81, -1.8, 5.6);
    const rawLatG = THREE.MathUtils.clamp(feltAccel.dot(nextSample.binormal) / 9.81, -2.5, 2.5);

    this.verticalG = THREE.MathUtils.lerp(this.verticalG, rawVertG, Math.min(1, safeDt * 10));
    this.lateralG = THREE.MathUtils.lerp(this.lateralG, rawLatG, Math.min(1, safeDt * 10));

    // Track airtime (floaty < 0.45 G)
    if (this.verticalG < 0.45 && this.speed > 1.3) {
      this.airtimeSeconds += safeDt;
    }

    // Excitement / rider scream trigger on steep plunges or inversions!
    if (
      this.dropCooldown <= 0 &&
      ((nextSample.tangent.y < -0.52 && this.speed > 1.8) ||
        nextSample.normal.y < -0.35 ||
        this.verticalG > 3.1)
    ) {
      this.dropCooldown = 2.8;
      callbacks.onDropExcitement?.(THREE.MathUtils.clamp(this.speed / 3.5, 0.4, 1.0));
    }

    // Live Thrill Rating (0–10) blending speed, G-forces, inversions & airtime
    const speedFactor = THREE.MathUtils.clamp(this.speed / 3.6, 0, 1);
    const gFactor = THREE.MathUtils.clamp(Math.abs(this.verticalG - 1.0) / 2.8, 0, 1);
    const invertBonus = nextSample.normal.y < 0 ? 0.35 : 0;
    const instantThrill = THREE.MathUtils.clamp(
      3.5 + speedFactor * 4.0 + gFactor * 2.4 + invertBonus * 2.0,
      2.0,
      10.0
    );
    this.thrillAccumulator = THREE.MathUtils.lerp(
      this.thrillAccumulator,
      instantThrill,
      safeDt * 0.9
    );
    this.thrillScore = Math.round(this.thrillAccumulator * 10) / 10;

    this.prevTangent.copy(nextSample.tangent);
    this.prevSegment = segType;

    return nextSample;
  }

  public getTelemetry(
    sample: SamplePoint,
    ringScore: number,
    ringCombo: number,
    ringsCollected: number,
    ringsTotal: number
  ): TelemetryData {
    return {
      speedKmh: Math.round(this.speed * SPEED_TO_KMH),
      speedMs: this.speed,
      verticalG: Number(this.verticalG.toFixed(1)),
      lateralG: Number(this.lateralG.toFixed(1)),
      altitudeM: Number(sample.position.y.toFixed(2)),
      thrillScore: this.thrillScore,
      airtimeSeconds: Number(this.airtimeSeconds.toFixed(1)),
      laps: this.laps,
      ringScore,
      ringCombo,
      ringsCollected,
      ringsTotal,
      activeSegment: sample.type,
    };
  }
}
