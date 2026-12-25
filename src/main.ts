import * as THREE from 'three';
import './styles/main.css';
import { CameraMode, EnvironmentMode, SegmentType, ThemeId, TrackPreset } from './types';
import { RoomEnvironment } from './scene/RoomEnvironment';
import { TrackSystem } from './coaster/TrackSystem';
import {
  stampChainLift,
  stampCorkscrew,
  stampTurboBoost,
  stampVerticalLoop,
  stampWormholePortal,
} from './coaster/SpecialPieces';
import { CoasterPhysics } from './coaster/CoasterPhysics';
import { CoasterTrain } from './coaster/CoasterTrain';
import { RideCamera } from './coaster/RideCamera';
import { VFXSystem } from './effects/VFXSystem';
import { SoundEngine } from './audio/SoundEngine';
import { RingsManager } from './game/RingsManager';
import { saveCustomTrack, SavedTrackEntry, TRACK_PRESETS } from './game/Presets';
import { XRManager } from './xr/XRManager';
import { DesktopBuilderControls } from './xr/DesktopBuilderControls';
import { UIManager } from './ui/UIManager';

class CoasterRoomApp {
  private readonly canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
  private readonly speedCanvas = document.getElementById('speed-lines-canvas') as HTMLCanvasElement;
  private readonly videoEl = document.getElementById('ar-camera-feed') as HTMLVideoElement;
  private readonly overlayRoot = document.getElementById('xr-overlay') as HTMLElement;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private readonly room: RoomEnvironment;
  private readonly track: TrackSystem;
  private readonly physics: CoasterPhysics;
  private readonly train: CoasterTrain;
  private readonly rideCam: RideCamera;
  private readonly vfx: VFXSystem;
  private readonly sound: SoundEngine;
  private readonly rings: RingsManager;
  private readonly xr: XRManager;
  private readonly desktopControls: DesktopBuilderControls;
  private readonly ui: UIManager;

  private readonly clock = new THREE.Clock();
  private sparkAccum = 0;
  private telemetryAccum = 0;
  private envMode: EnvironmentMode = 'room-sim';

  constructor() {
    // 1. Renderer with alpha transparency for true WebXR & Webcam AR passthrough!
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.xr.enabled = true;

    this.resizeSpeedCanvas();

    // 2. Scene & sunlit living-room lighting
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1824);

    const hemi = new THREE.HemisphereLight(0xf2f8ff, 0x7c5a40, 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff7ea, 1.45);
    sun.position.set(3.2, 5.2, 2.8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 14;
    const d = 4.2;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    // Subtle cool cyan MR rim light to make rails & supports pop!
    const rim = new THREE.DirectionalLight(0x6beeff, 0.45);
    rim.position.set(-3.0, 2.5, -2.5);
    this.scene.add(rim);

    // 3. Camera + XR Viewer Rig
    this.camera = new THREE.PerspectiveCamera(
      56,
      window.innerWidth / window.innerHeight,
      0.03,
      60
    );
    this.rideCam = new RideCamera(this.camera, this.canvas);
    this.scene.add(this.rideCam.viewerRig);

    // 4. Living Room Simulator
    this.room = new RoomEnvironment();
    this.scene.add(this.room.group);

    // 5. Sound & VFX
    this.sound = new SoundEngine();
    this.vfx = new VFXSystem(this.speedCanvas);
    this.scene.add(this.vfx.points);

    // Unlock Web Audio cleanly on first pointer/key gesture
    const unlockAudio = () => this.sound.unlock();
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    // 6. Track System (surface height dynamically checks Living Room OR WebXR planes!)
    this.track = new TrackSystem((x, z, maxY) => {
      if (this.envMode === 'webxr-ar') {
        return this.xr.getXRSurfaceHeight(x, z, maxY);
      }
      if (this.envMode === 'webcam-ar') {
        return 0;
      }
      return this.room.getSurfaceHeight(x, z, maxY);
    });
    this.scene.add(this.track.group);

    // 7. Physics, Train & Collectible Star Rings
    this.physics = new CoasterPhysics();
    this.train = new CoasterTrain();
    this.scene.add(this.train.group);

    this.rings = new RingsManager();
    this.scene.add(this.rings.group);

    // 8. WebXR + Webcam AR Manager
    this.xr = new XRManager(this.renderer, this.track, this.videoEl, {
      onEnvironmentChange: (mode) => this.handleEnvironmentChange(mode),
      onStatusMessage: (msg) => this.ui.setStatus(msg),
      onNodePlaced: (pos, autoClosed) => this.handleNodePlaced(pos, autoClosed),
      onNodeMoved: () => this.rings.rebuildForTrack(this.track),
    });
    this.scene.add(this.xr.xrGroup);

    // 9. Desktop & Touch 3D Builder Controls
    this.desktopControls = new DesktopBuilderControls(
      this.canvas,
      this.camera,
      this.rideCam.orbit,
      this.track,
      {
        onNodePlaced: (pos, autoClosed) => this.handleNodePlaced(pos, autoClosed),
        onNodeMoved: () => this.rings.rebuildForTrack(this.track),
        onNodeSelected: (nodeId) => {
          if (nodeId) {
            this.ui.setStatus(
              'Selected node — drag to sculpt, hold Shift + drag (or Q/E) for height, or paint in Special Pieces.'
            );
          }
        },
        onElevationChanged: (h) => this.ui.setElevationDisplay(h),
      }
    );

    // 10. UI Manager
    this.ui = new UIManager(TRACK_PRESETS, {
      onToggleWebXR: () => {
        this.sound.unlock();
        this.xr.toggleWebXR(this.overlayRoot);
      },
      onToggleWebcamAR: () => {
        this.sound.unlock();
        this.xr.toggleWebcamAR();
      },
      onToggleMute: () => {
        this.sound.unlock();
        this.sound.setMuted(!this.sound.muted);
        this.ui.setMuteState(this.sound.muted);
      },
      onSetCameraMode: (mode) => this.setCameraMode(mode),
      onToggleHorizonComfort: () => {
        this.rideCam.comfortHorizon = !this.rideCam.comfortHorizon;
        this.ui.setHorizonComfortState(this.rideCam.comfortHorizon);
        this.ui.setStatus(
          this.rideCam.comfortHorizon
            ? 'Horizon Comfort ON — level view for extra smooth rides.'
            : 'Full Banking Roll ON — feel every loop and twist!'
        );
      },
      onTogglePlayPause: () => {
        this.sound.unlock();
        this.physics.playing = !this.physics.playing;
        this.ui.setPlayingState(this.physics.playing);
      },
      onToggleDrawMode: () => this.toggleDrawMode(),
      onAdjustElevation: (delta) => this.desktopControls.adjustElevation(delta),
      onAutoCloseLoop: () => {
        if (this.track.autoCloseLoop()) {
          this.desktopControls.setDrawMode(false);
          this.ui.setDrawModeState(false);
          this.rings.rebuildForTrack(this.track);
          this.sound.playNodePlace(true);
          this.vfx.emitConfetti(this.track.nodes[0].position);
          this.ui.setStatus('Track circuit closed! Launching full continuous loop.');
        } else {
          this.ui.setStatus('Track is already a closed circuit — or place at least 3 nodes first.');
        }
      },
      onStampSpecial: (kind) => this.handleStampSpecial(kind),
      onPaintSelectedNode: (type) => this.handlePaintNode(type),
      onUndo: () => {
        if (this.track.undoLastNode()) {
          this.rings.rebuildForTrack(this.track);
          this.ui.setStatus('Removed last track point.');
        } else {
          this.ui.setStatus('Cannot undo past the wooden loading station.');
        }
      },
      onNewTrack: () => {
        this.setCameraMode('builder');
        this.track.resetToStation();
        this.physics.reset();
        this.rings.rebuildForTrack(this.track);
        this.desktopControls.setDrawMode(true);
        this.ui.setDrawModeState(true);
        this.ui.setStatus(
          'Fresh wooden station ready! Click around the room to draw your neon-green coaster path.'
        );
      },
      onLoadPreset: (preset) => this.loadPreset(preset),
      onSaveTrack: (name) => {
        const serialized = this.track.serialize();
        const entry = saveCustomTrack(name, serialized.closed, serialized.nodes);
        this.ui.setStatus(`Saved "${entry.name}" locally!`);
      },
      onLoadSavedTrack: (entry) => this.loadSavedTrack(entry),
      onSetTheme: (themeId) => this.applyTheme(themeId),
      onAnchorStation: () => {
        if (this.xr.anchorStationToReticle()) {
          this.physics.reset();
          this.rings.rebuildForTrack(this.track);
        } else {
          this.ui.setStatus(
            'Enter Mixed Reality on a Quest / AR device and aim at your floor or table to anchor.'
          );
        }
      },
      onResetView: () => {
        this.setCameraMode('builder');
        this.rideCam.resetView();
      },
    });

    // Detect WebXR capability & load hero preset immediately!
    this.xr.detectSupport().then((supported) => {
      this.ui.setEnvironmentState(this.envMode, supported);
    });

    this.loadPreset(TRACK_PRESETS[0]);
    window.addEventListener('resize', () => this.onResize());

    // Start XR-compatible animation loop
    this.renderer.setAnimationLoop((_time, frame) => this.animate(frame));
  }

  private handleEnvironmentChange(mode: EnvironmentMode): void {
    this.envMode = mode;
    const isPassthrough = mode === 'webxr-ar' || mode === 'webcam-ar';
    this.room.setVisible(!isPassthrough);
    this.scene.background = isPassthrough ? null : new THREE.Color(0x0d1824);
    this.renderer.setClearAlpha(isPassthrough ? 0 : 1);
    this.track.rebuild();
    this.ui.setEnvironmentState(mode, this.xr.webXRSupported);
  }

  private handleNodePlaced(pos: THREE.Vector3, autoClosed: boolean): void {
    this.sound.unlock();
    this.sound.playNodePlace(autoClosed);
    this.rings.rebuildForTrack(this.track);
    if (autoClosed) {
      this.vfx.emitConfetti(pos);
      this.ui.setDrawModeState(false);
      this.ui.setStatus('Circuit snapped closed! Press Ride 1st Person to test your creation!');
    } else {
      this.vfx.emitRingBurst(pos);
    }
  }

  private toggleDrawMode(): void {
    if (this.rideCam.mode !== 'builder') {
      this.setCameraMode('builder');
    }
    const next = !this.desktopControls.drawMode;
    this.desktopControls.setDrawMode(next);
    this.ui.setDrawModeState(next);
    if (next) {
      this.ui.setStatus(
        'Draw Mode ON — move cursor to preview neon-green track, click to place, Q/E for height!'
      );
    } else {
      this.ui.setStatus('Draw Mode OFF — drag any white node to refine or press R to ride!');
    }
  }

  private handleStampSpecial(kind: 'loop' | 'boost' | 'lift' | 'corkscrew' | 'portal'): void {
    this.sound.unlock();
    let msg = '';
    if (kind === 'loop') msg = stampVerticalLoop(this.track);
    else if (kind === 'boost') msg = stampTurboBoost(this.track);
    else if (kind === 'lift') msg = stampChainLift(this.track);
    else if (kind === 'corkscrew') msg = stampCorkscrew(this.track);
    else msg = stampWormholePortal(this.track);

    const head = this.track.getHeadNode();
    if (head) this.vfx.emitBoostBurst(head.position);
    this.sound.playNodePlace(false);
    this.rings.rebuildForTrack(this.track);
    this.ui.setStatus(`${msg} Click Auto-Close Loop or keep drawing!`);
  }

  private handlePaintNode(type: SegmentType): void {
    const selected = this.track.getSelectedNode();
    if (!selected) {
      this.ui.setStatus('Click any glowing white track node first to paint its segment type.');
      return;
    }
    this.track.setNodeType(selected.id, type);
    this.sound.playNodePlace(false);
    this.ui.setStatus(`Painted track segment as ${type.toUpperCase()}!`);
  }

  private setCameraMode(mode: CameraMode): void {
    this.sound.unlock();
    const isPresenting = this.renderer.xr.isPresenting;
    this.rideCam.setMode(mode, isPresenting);
    this.train.setFirstPersonMode(mode === 'first-person');

    const isBuilder = mode === 'builder';
    this.track.setHandlesVisible(isBuilder);
    this.desktopControls.setEnabled(isBuilder);
    if (!isBuilder && this.desktopControls.drawMode) {
      this.desktopControls.setDrawMode(false);
      this.ui.setDrawModeState(false);
    }

    this.ui.setCameraModeState(mode);
    if (mode === 'first-person') {
      this.physics.playing = true;
      this.ui.setPlayingState(true);
      this.ui.setStatus('First-Person Ride Mode! Hold on tight — press R or Esc to exit.');
    } else if (mode === 'chase') {
      this.physics.playing = true;
      this.ui.setPlayingState(true);
      this.ui.setStatus('Cinematic Chase Cam active!');
    } else {
      this.ui.setStatus('Room Builder View — drag glowing white nodes or press D to draw!');
    }
  }

  private loadPreset(preset: TrackPreset): void {
    this.track.loadSerialized(preset.nodes, preset.closed);
    this.physics.reset();
    this.physics.playing = true;
    this.rings.rebuildForTrack(this.track);
    this.desktopControls.setDrawMode(false);
    this.ui.setDrawModeState(false);
    this.ui.setPlayingState(true);
    this.ui.setStatus(`Loaded "${preset.name}" — press Ride 1st Person (R) or drag nodes to remix!`);
  }

  private loadSavedTrack(entry: SavedTrackEntry): void {
    this.track.loadSerialized(entry.nodes, entry.closed);
    this.physics.reset();
    this.physics.playing = true;
    this.rings.rebuildForTrack(this.track);
    this.ui.setPlayingState(true);
    this.ui.setStatus(`Loaded your saved track "${entry.name}"!`);
  }

  private applyTheme(themeId: ThemeId): void {
    this.track.setTheme(themeId);
    this.train.setTheme(themeId);
    this.ui.setStatus(`Switched visual theme to ${this.track.getTheme().name}.`);
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.resizeSpeedCanvas();
  }

  private resizeSpeedCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio, 2);
    this.speedCanvas.width = Math.floor(window.innerWidth * dpr);
    this.speedCanvas.height = Math.floor(window.innerHeight * dpr);
  }

  private animate(frame: XRFrame | undefined): void {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;
    const isPresentingXR = this.renderer.xr.isPresenting;

    // 1. Update WebXR hand tracking, pinch-to-draw, controllers & hit-test reticle
    this.xr.update(frame);

    // 2. Step Coaster Physics
    const leadSample = this.physics.step(dt, this.track, {
      onBoost: (pos) => {
        this.vfx.emitBoostBurst(pos);
        this.sound.playBoostWhoosh();
      },
      onPortalWarp: (inPos, outPos) => {
        this.vfx.emitPortalWarp(inPos, outPos);
        this.sound.playPortalWarp();
        this.ui.setStatus('WORMHOLE WARP! Blasted through the spatial portal!', 2400);
      },
      onLapComplete: (laps, pos) => {
        this.vfx.emitConfetti(pos);
        this.rings.resetLapRings();
        this.ui.setStatus(`Lap ${laps} complete! Confetti cannon fired!`, 2400);
      },
      onDropExcitement: (intensity) => {
        this.sound.playRiderCheer(intensity);
      },
    });

    // 3. Position 3-car articulated train & animate cheering riders
    this.train.update(
      this.track,
      this.physics.distance,
      this.physics.speed,
      this.physics.verticalG,
      elapsed
    );

    // 4. Emit thrilling rail sparks on fast banked curves & boosts!
    if (this.physics.playing) {
      const sparkRate =
        leadSample.type === 'boost'
          ? 55
          : this.physics.speed > 2.2 && Math.abs(leadSample.bankAngle) > 0.28
            ? 28
            : 0;
      if (sparkRate > 0) {
        this.sparkAccum += dt * sparkRate;
        while (this.sparkAccum >= 1) {
          this.sparkAccum -= 1;
          const wheelPos = leadSample.position
            .clone()
            .addScaledVector(leadSample.binormal, (Math.random() > 0.5 ? 1 : -1) * 0.045);
          const backDir = leadSample.tangent.clone().negate();
          const sparkColor =
            leadSample.type === 'boost' ? 0xff9f1c : this.track.getTheme().sparkColor;
          this.vfx.emitRailSparks(wheelPos, backDir, sparkColor, 2);
        }
      }
    }

    // 5. Update Collectible Star Rings
    const leadWorldPos = this.train.getLeadCarWorldPosition();
    this.rings.update(dt, elapsed, leadWorldPos, (pos, combo, allCollected) => {
      this.vfx.emitRingBurst(pos);
      this.sound.playRingCollect(combo);
      if (allCollected) {
        this.vfx.emitConfetti(pos);
        this.ui.setStatus(`ALL RINGS CLEARED! x${combo} Combo Streak!`, 2800);
      }
    });

    // 6. Animate track elements, camera, VFX & procedural spatial audio
    this.track.update(elapsed, this.camera.position);
    this.rideCam.update(
      dt,
      elapsed,
      this.track,
      this.physics.distance,
      leadSample,
      this.physics.speed,
      isPresentingXR
    );
    this.vfx.update(
      dt,
      elapsed,
      this.rideCam.mode === 'first-person',
      this.physics.speed
    );
    this.sound.updateContinuous(
      dt,
      this.physics.speed,
      this.physics.playing,
      leadSample.type,
      this.rideCam.mode === 'first-person'
    );

    // 7. Throttled HUD Telemetry refresh (~15 Hz for crisp readability & zero DOM churn)
    this.telemetryAccum += dt;
    if (this.telemetryAccum >= 0.065) {
      this.telemetryAccum = 0;
      this.ui.updateTelemetry(
        this.physics.getTelemetry(
          leadSample,
          this.rings.score,
          this.rings.combo,
          this.rings.collectedCount,
          this.rings.totalCount
        )
      );
    }

    this.renderer.render(this.scene, this.camera);
  }
}

new CoasterRoomApp();
