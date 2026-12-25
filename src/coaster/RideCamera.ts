import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CameraMode, SamplePoint } from '../types';
import { TrackSystem } from './TrackSystem';

/**
 * Seamlessly transitions between:
 * - `builder`: Free OrbitControls around the living room coaster
 * - `first-person`: Shrink right into the front seat of the coaster car with dynamic FOV,
 *   banking roll, rail rumble vibration, and optional WebXR viewer-rig locomotion!
 * - `chase`: Smooth cinematic drone camera sweeping behind the coaster train.
 */
export class RideCamera {
  public mode: CameraMode = 'builder';
  public comfortHorizon = false;

  public readonly camera: THREE.PerspectiveCamera;
  public readonly viewerRig = new THREE.Group();
  public readonly orbit: OrbitControls;

  private readonly savedBuilderPos = new THREE.Vector3(2.35, 1.78, 2.55);
  private readonly savedBuilderTarget = new THREE.Vector3(0.05, 0.72, -0.05);

  private readonly chaseCurrentPos = new THREE.Vector3(2.35, 1.78, 2.55);
  private readonly chaseCurrentLook = new THREE.Vector3(0, 0.7, 0);
  private readonly rotMat = new THREE.Matrix4();
  private readonly targetQuat = new THREE.Quaternion();
  private readonly smoothQuat = new THREE.Quaternion();
  private initializedRide = false;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera = camera;
    this.viewerRig.name = 'XRViewerRig';
    this.viewerRig.add(this.camera);

    this.camera.position.copy(this.savedBuilderPos);
    this.orbit = new OrbitControls(this.camera, domElement);
    this.orbit.target.copy(this.savedBuilderTarget);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.075;
    this.orbit.maxDistance = 7.5;
    this.orbit.minDistance = 0.45;
    this.orbit.maxPolarAngle = Math.PI * 0.495;
    this.orbit.update();
  }

  public setMode(nextMode: CameraMode, isPresentingXR: boolean): void {
    if (this.mode === nextMode) return;

    if (this.mode === 'builder' && !isPresentingXR) {
      this.savedBuilderPos.copy(this.camera.position);
      this.savedBuilderTarget.copy(this.orbit.target);
    }

    this.mode = nextMode;
    this.initializedRide = false;

    if (nextMode === 'builder') {
      this.viewerRig.position.set(0, 0, 0);
      this.viewerRig.quaternion.identity();
      this.viewerRig.scale.setScalar(1);
      if (!isPresentingXR) {
        this.camera.fov = 56;
        this.camera.updateProjectionMatrix();
        this.camera.position.copy(this.savedBuilderPos);
        this.orbit.target.copy(this.savedBuilderTarget);
        this.orbit.enabled = true;
        this.orbit.update();
      }
    } else {
      this.orbit.enabled = false;
      if (nextMode === 'chase' && !isPresentingXR) {
        this.chaseCurrentPos.copy(this.camera.position);
        this.chaseCurrentLook.copy(this.orbit.target);
      }
    }
  }

  public resetView(): void {
    if (this.mode !== 'builder') return;
    this.camera.position.set(2.35, 1.78, 2.55);
    this.orbit.target.set(0.05, 0.72, -0.05);
    this.orbit.update();
  }

  public update(
    dt: number,
    elapsed: number,
    track: TrackSystem,
    leadDistance: number,
    leadSample: SamplePoint,
    speed: number,
    isPresentingXR: boolean
  ): void {
    const safeDt = Math.min(dt, 0.05);

    if (this.mode === 'builder') {
      if (!isPresentingXR) {
        this.orbit.update();
      }
      return;
    }

    if (this.mode === 'first-person') {
      // Eye sits right in the front cockpit seat above the sleek nose & lap bar
      const seatPos = leadSample.position
        .clone()
        .addScaledVector(leadSample.normal, 0.118)
        .addScaledVector(leadSample.tangent, 0.012);

      // Subtle tactile rail rumble vibration proportional to speed!
      const rumbleAmp = THREE.MathUtils.clamp((speed - 1.2) * 0.0024, 0, 0.0055);
      const vibX = Math.sin(elapsed * 47.0) * rumbleAmp;
      const vibY = Math.cos(elapsed * 59.0) * rumbleAmp;
      seatPos.addScaledVector(leadSample.binormal, vibX).addScaledVector(leadSample.normal, vibY);

      // Look slightly ahead along the track curve for thrilling anticipation!
      const lookAheadSample = track.getSampleAtDistance(leadDistance + 0.24);
      const lookDir = new THREE.Vector3()
        .subVectors(
          lookAheadSample.position.clone().addScaledVector(lookAheadSample.normal, 0.09),
          seatPos
        )
        .normalize();

      const desiredUp = this.comfortHorizon
        ? new THREE.Vector3(0, 1, 0)
        : leadSample.normal.clone();
      const right = new THREE.Vector3().crossVectors(lookDir, desiredUp);
      if (right.lengthSq() < 0.0001) right.copy(leadSample.binormal);
      else right.normalize();
      const trueUp = new THREE.Vector3().crossVectors(right, lookDir).normalize();

      // Three.js camera looks down -Z, so basis Z = -lookDir
      this.rotMat.makeBasis(right, trueUp, lookDir.clone().negate());
      this.targetQuat.setFromRotationMatrix(this.rotMat);

      if (!this.initializedRide) {
        this.smoothQuat.copy(this.targetQuat);
        this.initializedRide = true;
      } else {
        this.smoothQuat.slerp(this.targetQuat, Math.min(1, safeDt * 13));
      }

      if (isPresentingXR) {
        // Move the XR viewerRig cleanly along the coaster track!
        this.viewerRig.position.copy(seatPos);
        this.viewerRig.position.y -= 1.35; // Offset average eye height in local-floor space
        if (!this.comfortHorizon) {
          this.viewerRig.quaternion.copy(this.smoothQuat);
        }
      } else {
        this.camera.position.copy(seatPos);
        this.camera.quaternion.copy(this.smoothQuat);

        // Dynamic thrill FOV widens at high speed & drops!
        const targetFov = THREE.MathUtils.clamp(64 + (speed - 1.2) * 6.8, 64, 86);
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, safeDt * 5);
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    // Chase Drone Cam
    if (this.mode === 'chase' && !isPresentingXR) {
      const desiredPos = leadSample.position
        .clone()
        .addScaledVector(leadSample.tangent, -0.68)
        .addScaledVector(leadSample.normal, 0.28)
        .add(new THREE.Vector3(0, 0.14, 0));
      desiredPos.y = Math.max(0.22, desiredPos.y);

      const desiredLook = leadSample.position
        .clone()
        .addScaledVector(leadSample.tangent, 0.32)
        .addScaledVector(leadSample.normal, 0.05);

      this.chaseCurrentPos.lerp(desiredPos, Math.min(1, safeDt * 5.2));
      this.chaseCurrentLook.lerp(desiredLook, Math.min(1, safeDt * 7.5));

      this.camera.position.copy(this.chaseCurrentPos);
      this.camera.lookAt(this.chaseCurrentLook);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 60, safeDt * 4);
      this.camera.updateProjectionMatrix();
    }
  }
}
