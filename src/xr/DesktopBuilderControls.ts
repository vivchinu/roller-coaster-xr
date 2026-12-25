import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TrackSystem } from '../coaster/TrackSystem';

export interface BuilderControlCallbacks {
  onNodePlaced: (pos: THREE.Vector3, autoClosed: boolean) => void;
  onNodeMoved: () => void;
  onNodeSelected: (nodeId: string | null) => void;
  onElevationChanged: (heightM: number) => void;
}

/**
 * Effortless desktop & touch 3D track-sculpting controls:
 * - Drag any glowing white track handle smoothly in 3D (Mouse Wheel or Q/E adjusts height!)
 * - In "Draw Track" mode: hover shows the live neon-green preview track & cyan support pillar
 *   following your cursor; click/tap to place nodes and snap closed back to the station!
 * - Orbit freely around the living room with standard drag / right-drag / pinch zoom.
 */
export class DesktopBuilderControls {
  public drawMode = false;
  public drawElevation = 0.85;

  private readonly domElement: HTMLElement;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly orbit: OrbitControls;
  private readonly track: TrackSystem;
  private readonly callbacks: BuilderControlCallbacks;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.85);
  private readonly intersectPt = new THREE.Vector3();

  private draggingNodeId: string | null = null;
  private dragOffset = new THREE.Vector3();
  private pointerDownPos = new THREE.Vector2();
  private enabled = true;

  constructor(
    domElement: HTMLElement,
    camera: THREE.PerspectiveCamera,
    orbit: OrbitControls,
    track: TrackSystem,
    callbacks: BuilderControlCallbacks
  ) {
    this.domElement = domElement;
    this.camera = camera;
    this.orbit = orbit;
    this.track = track;
    this.callbacks = callbacks;

    this.bindEvents();
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.draggingNodeId = null;
      this.track.setPreviewPoint(null);
      this.track.setHoveredNode(null);
      this.domElement.style.cursor = 'default';
    }
  }

  public setDrawMode(active: boolean): void {
    this.drawMode = active;
    if (active) {
      const head = this.track.getHeadNode();
      if (head) {
        this.drawElevation = THREE.MathUtils.clamp(head.position.y, 0.28, 2.3);
        this.callbacks.onElevationChanged(this.drawElevation);
      }
      if (this.track.closed) {
        this.track.closed = false;
        this.track.rebuild();
      }
    } else {
      this.track.setPreviewPoint(null);
    }
  }

  public adjustElevation(delta: number): void {
    this.drawElevation = THREE.MathUtils.clamp(this.drawElevation + delta, 0.2, 2.45);
    this.callbacks.onElevationChanged(this.drawElevation);

    if (this.draggingNodeId) {
      const node = this.track.nodes.find((n) => n.id === this.draggingNodeId);
      if (node) {
        node.position.y = this.drawElevation;
        this.dragPlane.set(new THREE.Vector3(0, 1, 0), -this.drawElevation);
        this.track.rebuild();
        this.callbacks.onNodeMoved();
      }
    }
  }

  private bindEvents(): void {
    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.domElement.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private updateRaycaster(e: PointerEvent): void {
    const rect = this.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.enabled || e.button !== 0) return;

    this.pointerDownPos.set(e.clientX, e.clientY);
    this.updateRaycaster(e);

    // 1. Check if clicking a glowing white node handle!
    const hits = this.raycaster.intersectObjects(this.track.getHandleObjects(), false);
    if (hits.length > 0) {
      const nodeId = hits[0].object.userData.nodeId as string;
      const node = this.track.nodes.find((n) => n.id === nodeId);
      if (node) {
        this.draggingNodeId = nodeId;
        this.drawElevation = node.position.y;
        this.callbacks.onElevationChanged(this.drawElevation);
        this.track.setSelectedNode(nodeId);
        this.callbacks.onNodeSelected(nodeId);

        this.dragPlane.set(new THREE.Vector3(0, 1, 0), -node.position.y);
        if (this.raycaster.ray.intersectPlane(this.dragPlane, this.intersectPt)) {
          this.dragOffset.subVectors(node.position, this.intersectPt);
        } else {
          this.dragOffset.set(0, 0, 0);
        }
        this.orbit.enabled = false;
        this.domElement.style.cursor = 'grabbing';
        return;
      }
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.enabled) return;
    this.updateRaycaster(e);

    // Active drag of a track node
    if (this.draggingNodeId) {
      if (e.shiftKey) {
        // Shift + vertical mouse drag smoothly raises/lowers node height!
        this.adjustElevation(-e.movementY * 0.008);
      } else if (this.raycaster.ray.intersectPlane(this.dragPlane, this.intersectPt)) {
        const nextPos = this.intersectPt.clone().add(this.dragOffset);
        nextPos.y = this.drawElevation;
        this.track.moveNode(this.draggingNodeId, nextPos);
        this.callbacks.onNodeMoved();
      }
      return;
    }

    // Hover feedback over glowing handles
    const hits = this.raycaster.intersectObjects(this.track.getHandleObjects(), false);
    if (hits.length > 0) {
      const nodeId = hits[0].object.userData.nodeId as string;
      this.track.setHoveredNode(nodeId);
      this.domElement.style.cursor = 'grab';
      this.track.setPreviewPoint(null);
      return;
    }

    this.track.setHoveredNode(null);

    // Live neon-green track preview in Draw Mode!
    if (this.drawMode && !this.track.closed) {
      this.dragPlane.set(new THREE.Vector3(0, 1, 0), -this.drawElevation);
      if (this.raycaster.ray.intersectPlane(this.dragPlane, this.intersectPt)) {
        const clamped = new THREE.Vector3(
          THREE.MathUtils.clamp(this.intersectPt.x, -3.5, 3.5),
          this.drawElevation,
          THREE.MathUtils.clamp(this.intersectPt.z, -2.6, 2.6)
        );
        this.track.setPreviewPoint(clamped);
        this.domElement.style.cursor = 'crosshair';
      }
    } else {
      this.track.setPreviewPoint(null);
      this.domElement.style.cursor = 'default';
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.enabled) return;

    if (this.draggingNodeId) {
      this.draggingNodeId = null;
      this.orbit.enabled = true;
      this.domElement.style.cursor = 'default';
      return;
    }

    // In Draw Mode, a crisp click (not an orbit drag) places a new track node!
    if (this.drawMode && !this.track.closed && e.button === 0) {
      const moveDist = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y
      );
      if (moveDist < 6) {
        this.updateRaycaster(e);
        this.dragPlane.set(new THREE.Vector3(0, 1, 0), -this.drawElevation);
        if (this.raycaster.ray.intersectPlane(this.dragPlane, this.intersectPt)) {
          const target = new THREE.Vector3(
            THREE.MathUtils.clamp(this.intersectPt.x, -3.5, 3.5),
            this.drawElevation,
            THREE.MathUtils.clamp(this.intersectPt.z, -2.6, 2.6)
          );
          const { autoClosed } = this.track.addNode(target, 'normal');
          if (autoClosed) {
            this.drawMode = false;
            this.track.setPreviewPoint(null);
          }
          this.callbacks.onNodePlaced(target, autoClosed);
        }
      }
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.enabled) return;
    // When dragging a node or drawing track with Alt/Shift, wheel adjusts track height!
    if (this.draggingNodeId || (this.drawMode && e.shiftKey)) {
      e.preventDefault();
      this.adjustElevation(-Math.sign(e.deltaY) * 0.12);
    }
  };
}
