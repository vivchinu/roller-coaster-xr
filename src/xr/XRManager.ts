import * as THREE from 'three';
import { EnvironmentMode } from '../types';
import { TrackSystem } from '../coaster/TrackSystem';

export interface XRCallbacks {
  onEnvironmentChange: (mode: EnvironmentMode) => void;
  onStatusMessage: (msg: string) => void;
  onNodePlaced: (pos: THREE.Vector3, autoClosed: boolean) => void;
  onNodeMoved: () => void;
}

const HAND_BONE_PAIRS: Array<[string, string]> = [
  ['wrist', 'thumb-metacarpal'],
  ['thumb-metacarpal', 'thumb-phalanx-proximal'],
  ['thumb-phalanx-proximal', 'thumb-phalanx-distal'],
  ['thumb-phalanx-distal', 'thumb-tip'],
  ['wrist', 'index-finger-metacarpal'],
  ['index-finger-metacarpal', 'index-finger-phalanx-proximal'],
  ['index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate'],
  ['index-finger-phalanx-intermediate', 'index-finger-phalanx-distal'],
  ['index-finger-phalanx-distal', 'index-finger-tip'],
  ['wrist', 'middle-finger-metacarpal'],
  ['middle-finger-metacarpal', 'middle-finger-phalanx-proximal'],
  ['middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate'],
  ['middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal'],
  ['middle-finger-phalanx-distal', 'middle-finger-tip'],
  ['wrist', 'ring-finger-metacarpal'],
  ['ring-finger-metacarpal', 'ring-finger-phalanx-proximal'],
  ['ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate'],
  ['ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal'],
  ['ring-finger-phalanx-distal', 'ring-finger-tip'],
  ['wrist', 'pinky-finger-metacarpal'],
  ['pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal'],
  ['pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate'],
  ['pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal'],
  ['pinky-finger-phalanx-distal', 'pinky-finger-tip'],
  ['index-finger-metacarpal', 'middle-finger-metacarpal'],
  ['middle-finger-metacarpal', 'ring-finger-metacarpal'],
  ['ring-finger-metacarpal', 'pinky-finger-metacarpal'],
];

interface HandTrackerVisual {
  hand: THREE.XRHandSpace;
  lineSegments: THREE.LineSegments;
  linePositions: Float32Array;
  pinchRing: THREE.Mesh;
  isPinching: boolean;
  grabbedNodeId: string | null;
  extendingFromHead: boolean;
}

/**
 * Unified Mixed Reality Manager supporting:
 * 1. Native WebXR `immersive-ar` passthrough (Meta Quest 3/3S/Pro, Android XR / ARCore Chrome)
 *    with glowing neon-cyan hand-tracking outlines, thumb-index pinch-to-draw, controllers,
 *    and hit-test surface anchoring.
 * 2. Live Webcam AR passthrough fallback (`getUserMedia`) for any laptop/phone browser.
 * 3. Instant graceful fallback to the stylized 3D Living Room Simulator.
 */
export class XRManager {
  public readonly xrGroup = new THREE.Group();
  public mode: EnvironmentMode = 'room-sim';
  public webXRSupported = false;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly track: TrackSystem;
  private readonly callbacks: XRCallbacks;
  private readonly videoEl: HTMLVideoElement;

  private activeSession: XRSession | null = null;
  private hitTestSource: XRHitTestSource | null = null;
  private hitTestRequested = false;
  private reticle: THREE.Mesh;
  private lastHitPosition: THREE.Vector3 | null = null;
  private trackedPlanesY: Array<{ x: number; z: number; y: number; radius: number }> = [];

  private handVisuals: HandTrackerVisual[] = [];
  private controllers: THREE.XRTargetRaySpace[] = [];
  private controllerGrabbedNode: Array<string | null> = [null, null];
  private webcamStream: MediaStream | null = null;

  private readonly tmpPosA = new THREE.Vector3();
  private readonly tmpPosB = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();

  constructor(
    renderer: THREE.WebGLRenderer,
    track: TrackSystem,
    videoEl: HTMLVideoElement,
    callbacks: XRCallbacks
  ) {
    this.renderer = renderer;
    this.track = track;
    this.videoEl = videoEl;
    this.callbacks = callbacks;

    this.xrGroup.name = 'XRInteractionRig';

    // Hit-test surface anchor reticle
    const retGeo = new THREE.RingGeometry(0.065, 0.095, 28);
    retGeo.rotateX(-Math.PI / 2);
    const retMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.reticle = new THREE.Mesh(retGeo, retMat);
    this.reticle.visible = false;
    this.xrGroup.add(this.reticle);

    this.setupXRControllersAndHands();
  }

  public async detectSupport(): Promise<boolean> {
    if ('xr' in navigator && navigator.xr) {
      try {
        this.webXRSupported = await navigator.xr.isSessionSupported('immersive-ar');
      } catch {
        this.webXRSupported = false;
      }
    }
    return this.webXRSupported;
  }

  private setupXRControllersAndHands(): void {
    // Glowing neon-cyan hand tracking wireframes matching the Pinterest reference!
    for (let i = 0; i < 2; i++) {
      const hand = this.renderer.xr.getHand(i);
      this.xrGroup.add(hand);

      const linePositions = new Float32Array(HAND_BONE_PAIRS.length * 2 * 3);
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: 0x2df4ff,
        transparent: true,
        opacity: 0.92,
      });
      const lineSegments = new THREE.LineSegments(lineGeo, lineMat);
      lineSegments.frustumCulled = false;
      lineSegments.visible = false;
      this.xrGroup.add(lineSegments);

      const pinchRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.022, 0.004, 10, 24),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      pinchRing.visible = false;
      this.xrGroup.add(pinchRing);

      this.handVisuals.push({
        hand,
        lineSegments,
        linePositions,
        pinchRing,
        isPinching: false,
        grabbedNodeId: null,
        extendingFromHead: false,
      });

      // Motion controllers with crisp cyan laser pointer
      const controller = this.renderer.xr.getController(i);
      const laserGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, -2.5),
      ]);
      const laser = new THREE.Line(
        laserGeo,
        new THREE.LineBasicMaterial({
          color: 0x00f0ff,
          transparent: true,
          opacity: 0.72,
        })
      );
      controller.add(laser);

      controller.addEventListener('selectstart', () => this.onControllerSelectStart(i));
      controller.addEventListener('selectend', () => this.onControllerSelectEnd(i));
      this.xrGroup.add(controller);
      this.controllers.push(controller);
    }
  }

  private onControllerSelectStart(idx: number): void {
    const ctrl = this.controllers[idx];
    const origin = new THREE.Vector3().setFromMatrixPosition(ctrl.matrixWorld);
    const dir = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(ctrl.quaternion)
      .normalize();

    const ray = new THREE.Raycaster(origin, dir, 0.02, 4.0);
    const hits = ray.intersectObjects(this.track.getHandleObjects(), false);
    if (hits.length > 0) {
      const nodeId = hits[0].object.userData.nodeId as string;
      this.controllerGrabbedNode[idx] = nodeId;
      this.track.setSelectedNode(nodeId);
      return;
    }

    // Otherwise place a new track point 0.85m along controller ray
    if (!this.track.closed) {
      const target = origin.clone().addScaledVector(dir, 0.85);
      const { autoClosed } = this.track.addNode(target, 'normal');
      this.callbacks.onNodePlaced(target, autoClosed);
    }
  }

  private onControllerSelectEnd(idx: number): void {
    this.controllerGrabbedNode[idx] = null;
  }

  public async toggleWebXR(overlayRoot: HTMLElement): Promise<void> {
    if (this.activeSession) {
      await this.activeSession.end();
      return;
    }

    if (!navigator.xr) {
      this.callbacks.onStatusMessage(
        'WebXR not available in this browser — try Live Camera AR or open on Meta Quest!'
      );
      return;
    }

    try {
      this.stopWebcamAR();
      const session = await navigator.xr.requestSession('immersive-ar', {
        optionalFeatures: [
          'local-floor',
          'bounded-floor',
          'hit-test',
          'plane-detection',
          'hand-tracking',
          'dom-overlay',
          'anchors',
        ],
        domOverlay: { root: overlayRoot },
      } as XRSessionInit);

      this.activeSession = session;
      this.hitTestRequested = false;
      this.hitTestSource = null;

      session.addEventListener('end', () => {
        this.activeSession = null;
        this.hitTestSource = null;
        this.hitTestRequested = false;
        this.reticle.visible = false;
        for (const hv of this.handVisuals) {
          hv.lineSegments.visible = false;
          hv.pinchRing.visible = false;
        }
        this.mode = 'room-sim';
        this.callbacks.onEnvironmentChange('room-sim');
        this.callbacks.onStatusMessage('Exited Mixed Reality passthrough.');
      });

      this.renderer.xr.setReferenceSpaceType('local-floor');
      await this.renderer.xr.setSession(session);

      this.mode = 'webxr-ar';
      this.callbacks.onEnvironmentChange('webxr-ar');
      this.callbacks.onStatusMessage(
        'Mixed Reality Active! Pinch any glowing white node to sculpt your room coaster.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start WebXR';
      this.callbacks.onStatusMessage(`Mixed Reality unavailable: ${msg}`);
    }
  }

  public async toggleWebcamAR(): Promise<void> {
    if (this.mode === 'webcam-ar') {
      this.stopWebcamAR();
      this.mode = 'room-sim';
      this.callbacks.onEnvironmentChange('room-sim');
      this.callbacks.onStatusMessage('Switched back to 3D Living Room Simulator.');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      this.callbacks.onStatusMessage('Camera API unavailable in this browser context.');
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      this.webcamStream = stream;
      this.videoEl.srcObject = stream;
      await this.videoEl.play();
      this.videoEl.hidden = false;

      this.mode = 'webcam-ar';
      this.callbacks.onEnvironmentChange('webcam-ar');
      this.callbacks.onStatusMessage(
        'Live Camera AR active! Your coaster now floats in your real room.'
      );
    } catch {
      this.callbacks.onStatusMessage(
        'Camera permission denied or no camera found — staying in 3D Living Room.'
      );
    }
  }

  public stopWebcamAR(): void {
    if (this.webcamStream) {
      this.webcamStream.getTracks().forEach((t) => t.stop());
      this.webcamStream = null;
    }
    this.videoEl.srcObject = null;
    this.videoEl.hidden = true;
  }

  /** Anchors the wooden coaster station directly onto the real-world surface under the hit-test reticle */
  public anchorStationToReticle(): boolean {
    if (!this.lastHitPosition) return false;
    const anchorPos = this.lastHitPosition.clone();
    anchorPos.y += 0.24; // Elevate station slightly so glowing cyan legs touch the table/floor
    this.track.resetToStation(anchorPos);
    this.callbacks.onStatusMessage('Station anchored to real room surface! Pinch to draw track.');
    return true;
  }

  /** Resolves real-world room surface elevation from cached WebXR hit-tests / planes */
  public getXRSurfaceHeight(x: number, z: number, maxY: number): number {
    let bestY = 0;
    for (const p of this.trackedPlanesY) {
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz <= p.radius * p.radius && p.y < maxY - 0.03 && p.y > bestY) {
        bestY = p.y;
      }
    }
    return bestY;
  }

  /** Called every animation frame (with XRFrame when in WebXR `immersive-ar`) */
  public update(frame: XRFrame | undefined): void {
    if (!this.activeSession || !frame) return;

    const refSpace = this.renderer.xr.getReferenceSpace();
    if (!refSpace) return;

    // 1. Request viewer hit-test source once
    if (!this.hitTestRequested) {
      this.hitTestRequested = true;
      this.activeSession
        .requestReferenceSpace('viewer')
        .then((viewerSpace) => {
          const reqHit = (
            this.activeSession as XRSession & {
              requestHitTestSource?: (opts: { space: XRSpace }) => Promise<XRHitTestSource>;
            }
          )?.requestHitTestSource;
          if (reqHit) {
            return reqHit.call(this.activeSession, { space: viewerSpace });
          }
          return null;
        })
        .then((source) => {
          this.hitTestSource = source ?? null;
        })
        .catch(() => {
          this.hitTestSource = null;
        });
    }

    // 2. Update Hit-Test reticle & cache real surface heights for cyan support pillars
    if (this.hitTestSource) {
      const results = frame.getHitTestResults(this.hitTestSource);
      if (results.length > 0) {
        const pose = results[0].getPose(refSpace);
        if (pose) {
          const p = pose.transform.position;
          this.reticle.position.set(p.x, p.y, p.z);
          this.reticle.visible = true;
          this.lastHitPosition = this.reticle.position.clone();

          // Cache horizontal surface sample (deduplicated nearby)
          if (this.trackedPlanesY.length < 32) {
            const exists = this.trackedPlanesY.some(
              (pl) => Math.hypot(pl.x - p.x, pl.z - p.z) < 0.35 && Math.abs(pl.y - p.y) < 0.08
            );
            if (!exists) {
              this.trackedPlanesY.push({ x: p.x, z: p.z, y: p.y, radius: 0.45 });
            }
          }
        }
      } else {
        this.reticle.visible = false;
      }
    }

    // 3. Update glowing neon-cyan hand tracking skeletons & thumb-index pinch-to-draw!
    this.updateHands(frame, refSpace);

    // 4. Update controller node dragging
    for (let i = 0; i < 2; i++) {
      const grabbedId = this.controllerGrabbedNode[i];
      if (grabbedId) {
        const ctrl = this.controllers[i];
        const origin = new THREE.Vector3().setFromMatrixPosition(ctrl.matrixWorld);
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(ctrl.quaternion).normalize();
        const target = origin.addScaledVector(dir, 0.85);
        this.track.moveNode(grabbedId, target);
        this.callbacks.onNodeMoved();
      }
    }
  }

  private updateHands(frame: XRFrame, refSpace: XRReferenceSpace): void {
    const inputSources = this.activeSession?.inputSources;
    if (!inputSources) return;

    let handIdx = 0;
    for (const source of inputSources) {
      if (!source.hand || handIdx >= this.handVisuals.length) continue;
      const hv = this.handVisuals[handIdx++];
      const xrHand = source.hand;

      let validBones = 0;
      const posArr = hv.linePositions;

      for (let b = 0; b < HAND_BONE_PAIRS.length; b++) {
        const [jA, jB] = HAND_BONE_PAIRS[b];
        const jointA = xrHand.get(jA as XRHandJoint);
        const jointB = xrHand.get(jB as XRHandJoint);
        if (!jointA || !jointB) continue;

        const poseA = frame.getJointPose?.(jointA, refSpace);
        const poseB = frame.getJointPose?.(jointB, refSpace);
        if (!poseA || !poseB) continue;

        const base = b * 6;
        posArr[base] = poseA.transform.position.x;
        posArr[base + 1] = poseA.transform.position.y;
        posArr[base + 2] = poseA.transform.position.z;
        posArr[base + 3] = poseB.transform.position.x;
        posArr[base + 4] = poseB.transform.position.y;
        posArr[base + 5] = poseB.transform.position.z;
        validBones++;
      }

      if (validBones > 0) {
        hv.lineSegments.visible = true;
        (hv.lineSegments.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      } else {
        hv.lineSegments.visible = false;
      }

      // Thumb-index pinch detection with smooth hysteresis
      const thumbTip = xrHand.get('thumb-tip');
      const indexTip = xrHand.get('index-finger-tip');
      if (thumbTip && indexTip) {
        const tPose = frame.getJointPose?.(thumbTip, refSpace);
        const iPose = frame.getJointPose?.(indexTip, refSpace);
        if (tPose && iPose) {
          this.tmpPosA.set(
            tPose.transform.position.x,
            tPose.transform.position.y,
            tPose.transform.position.z
          );
          this.tmpPosB.set(
            iPose.transform.position.x,
            iPose.transform.position.y,
            iPose.transform.position.z
          );
          const pinchDist = this.tmpPosA.distanceTo(this.tmpPosB);
          this.tmpMid.copy(this.tmpPosA).lerp(this.tmpPosB, 0.5);

          hv.pinchRing.position.copy(this.tmpMid);
          hv.pinchRing.visible = pinchDist < 0.055;

          const wasPinching = hv.isPinching;
          if (!wasPinching && pinchDist < 0.025) {
            hv.isPinching = true;
            this.handlePinchStart(hv, this.tmpMid);
          } else if (wasPinching && pinchDist > 0.042) {
            hv.isPinching = false;
            this.handlePinchEnd(hv, this.tmpMid);
          } else if (hv.isPinching) {
            this.handlePinchMove(hv, this.tmpMid);
          }
        }
      }
    }
  }

  private handlePinchStart(hv: HandTrackerVisual, pinchPos: THREE.Vector3): void {
    // Check if pinching the head node to extend a brand new segment!
    const head = this.track.getHeadNode();
    if (head && !this.track.closed && pinchPos.distanceTo(head.position) < 0.14) {
      hv.extendingFromHead = true;
      this.track.setPreviewPoint(pinchPos);
      return;
    }

    // Otherwise check if pinching any existing control node to sculpt it in 3D!
    let closestId: string | null = null;
    let bestDist = 0.14;
    for (const node of this.track.nodes) {
      const d = node.position.distanceTo(pinchPos);
      if (d < bestDist) {
        bestDist = d;
        closestId = node.id;
      }
    }

    if (closestId) {
      hv.grabbedNodeId = closestId;
      this.track.setSelectedNode(closestId);
    } else if (!this.track.closed) {
      // Pinch in mid-air while track is open -> start pulling live neon-green segment!
      hv.extendingFromHead = true;
      this.track.setPreviewPoint(pinchPos);
    }
  }

  private handlePinchMove(hv: HandTrackerVisual, pinchPos: THREE.Vector3): void {
    if (hv.extendingFromHead) {
      this.track.setPreviewPoint(pinchPos);
    } else if (hv.grabbedNodeId) {
      this.track.moveNode(hv.grabbedNodeId, pinchPos);
      this.callbacks.onNodeMoved();
    }
  }

  private handlePinchEnd(hv: HandTrackerVisual, pinchPos: THREE.Vector3): void {
    if (hv.extendingFromHead) {
      hv.extendingFromHead = false;
      this.track.setPreviewPoint(null);
      const head = this.track.getHeadNode();
      if (!head || head.position.distanceTo(pinchPos) > 0.12) {
        const { autoClosed } = this.track.addNode(pinchPos, 'normal');
        this.callbacks.onNodePlaced(pinchPos, autoClosed);
      }
    }
    hv.grabbedNodeId = null;
  }
}
