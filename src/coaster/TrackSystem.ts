import * as THREE from 'three';
import {
  SamplePoint,
  SegmentType,
  SerializedNode,
  THEMES,
  ThemeId,
  ThemePalette,
  TrackNodeData,
} from '../types';

export type SurfaceHeightResolver = (x: number, z: number, maxY: number) => number;

interface PortalGateVisual {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  coreDisc: THREE.Mesh;
  kind: 'in' | 'out';
  sampleIndex: number;
  distance: number;
  pairId: string;
}

const RAIL_GAUGE = 0.092; // Distance between left & right rails (m)
const RAIL_RADIUS = 0.011;
const RAIL_RADIAL_SEGS = 7;

export class TrackSystem {
  public readonly group = new THREE.Group();
  public readonly handlesGroup = new THREE.Group();
  public nodes: TrackNodeData[] = [];
  public closed = true;
  public samples: SamplePoint[] = [];
  public totalLength = 0;

  private theme: ThemePalette = THEMES['neon-mr'];
  private surfaceResolver: SurfaceHeightResolver;

  private readonly trackMeshGroup = new THREE.Group();
  private readonly supportsGroup = new THREE.Group();
  private readonly stationGroup = new THREE.Group();
  private readonly portalsGroup = new THREE.Group();
  private readonly previewGroup = new THREE.Group();

  private portalGates: PortalGateVisual[] = [];
  private boostChevrons: THREE.Mesh[] = [];
  private attendantArms: THREE.Object3D[] = [];
  private closeSnapRing: THREE.Mesh;
  private handleMeshes: Map<string, THREE.Mesh> = new Map();
  private selectedNodeId: string | null = null;
  private hoveredNodeId: string | null = null;
  private previewTarget: THREE.Vector3 | null = null;
  private handlesVisible = true;
  private nodeCounter = 0;

  constructor(surfaceResolver: SurfaceHeightResolver) {
    this.surfaceResolver = surfaceResolver;
    this.group.name = 'CoasterTrackSystem';

    this.group.add(this.trackMeshGroup);
    this.group.add(this.supportsGroup);
    this.group.add(this.stationGroup);
    this.group.add(this.portalsGroup);
    this.group.add(this.previewGroup);
    this.group.add(this.handlesGroup);

    // Magnetic close-loop snap halo around station entry
    const snapGeo = new THREE.RingGeometry(0.055, 0.088, 28);
    const snapMat = new THREE.MeshBasicMaterial({
      color: 0x22ff66,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    this.closeSnapRing = new THREE.Mesh(snapGeo, snapMat);
    this.closeSnapRing.visible = false;
    this.group.add(this.closeSnapRing);
  }

  public setTheme(themeId: ThemeId): void {
    this.theme = THEMES[themeId];
    this.rebuild();
  }

  public getTheme(): ThemePalette {
    return this.theme;
  }

  public setHandlesVisible(visible: boolean): void {
    this.handlesVisible = visible;
    this.handlesGroup.visible = visible;
  }

  public setSelectedNode(id: string | null): void {
    this.selectedNodeId = id;
    this.refreshHandleColors();
  }

  public setHoveredNode(id: string | null): void {
    this.hoveredNodeId = id;
    this.refreshHandleColors();
  }

  public getSelectedNode(): TrackNodeData | null {
    if (!this.selectedNodeId) return null;
    return this.nodes.find((n) => n.id === this.selectedNodeId) ?? null;
  }

  public getHeadNode(): TrackNodeData | null {
    return this.nodes.length > 0 ? this.nodes[this.nodes.length - 1] : null;
  }

  public getHandleObjects(): THREE.Object3D[] {
    return Array.from(this.handleMeshes.values());
  }

  public loadSerialized(nodes: SerializedNode[], closed: boolean): void {
    this.nodes = nodes.map((n) => ({
      id: `node_${++this.nodeCounter}`,
      position: new THREE.Vector3(n.x, n.y, n.z),
      type: n.type,
      rollOffset: n.rollOffset ?? 0,
      portalPairId: n.portalPairId,
    }));
    this.closed = closed;
    this.selectedNodeId = this.nodes.length > 0 ? this.nodes[this.nodes.length - 1].id : null;
    this.previewTarget = null;
    this.rebuild();
  }

  public serialize(): { closed: boolean; nodes: SerializedNode[] } {
    return {
      closed: this.closed,
      nodes: this.nodes.map((n) => ({
        x: Number(n.position.x.toFixed(3)),
        y: Number(n.position.y.toFixed(3)),
        z: Number(n.position.z.toFixed(3)),
        type: n.type,
        ...(n.rollOffset ? { rollOffset: Number(n.rollOffset.toFixed(3)) } : {}),
        ...(n.portalPairId ? { portalPairId: n.portalPairId } : {}),
      })),
    };
  }

  /** Resets to a clean Wooden Loading Station ready for pinch/click track drawing! */
  public resetToStation(origin = new THREE.Vector3(-0.75, 0.72, 0.05)): void {
    this.closed = false;
    this.nodes = [
      {
        id: `node_${++this.nodeCounter}`,
        position: origin.clone().add(new THREE.Vector3(-0.28, 0, 0)),
        type: 'station',
        rollOffset: 0,
      },
      {
        id: `node_${++this.nodeCounter}`,
        position: origin.clone().add(new THREE.Vector3(0.28, 0, 0)),
        type: 'station',
        rollOffset: 0,
      },
    ];
    this.selectedNodeId = this.nodes[1].id;
    this.previewTarget = null;
    this.rebuild();
  }

  public addNode(
    position: THREE.Vector3,
    type: SegmentType = 'normal',
    rollOffset = 0,
    portalPairId?: string
  ): { node: TrackNodeData; autoClosed: boolean } {
    // Auto-close magnet if user draws back onto the station entry!
    if (!this.closed && this.nodes.length >= 4) {
      const startPos = this.nodes[0].position;
      if (position.distanceTo(startPos) < 0.36) {
        this.closed = true;
        this.previewTarget = null;
        this.rebuild();
        return { node: this.nodes[0], autoClosed: true };
      }
    }

    const clamped = position.clone();
    clamped.y = Math.max(0.14, Math.min(2.85, clamped.y));

    const node: TrackNodeData = {
      id: `node_${++this.nodeCounter}`,
      position: clamped,
      type,
      rollOffset,
      portalPairId,
    };
    this.nodes.push(node);
    this.selectedNodeId = node.id;
    this.rebuild();
    return { node, autoClosed: false };
  }

  public moveNode(id: string, newPos: THREE.Vector3): boolean {
    const node = this.nodes.find((n) => n.id === id);
    if (!node) return false;
    node.position.set(
      THREE.MathUtils.clamp(newPos.x, -3.7, 3.7),
      THREE.MathUtils.clamp(newPos.y, 0.14, 2.85),
      THREE.MathUtils.clamp(newPos.z, -2.75, 2.75)
    );
    this.rebuild();
    return true;
  }

  public setNodeType(id: string, type: SegmentType): void {
    const node = this.nodes.find((n) => n.id === id);
    if (!node || node.type === 'station') return;
    node.type = type;
    this.rebuild();
  }

  public undoLastNode(): boolean {
    if (this.closed) {
      this.closed = false;
      this.rebuild();
      return true;
    }
    if (this.nodes.length <= 2) return false;
    this.nodes.pop();
    this.selectedNodeId = this.nodes[this.nodes.length - 1].id;
    this.rebuild();
    return true;
  }

  /** Smoothly closes an open track back into the station with 1-2 gentle return waypoints if needed */
  public autoCloseLoop(): boolean {
    if (this.closed || this.nodes.length < 3) return false;
    const head = this.nodes[this.nodes.length - 1].position;
    const start = this.nodes[0].position;
    const dist = head.distanceTo(start);

    if (dist > 1.35) {
      // Insert a graceful intermediate sweeping return node so the spline never kinks
      const mid = head.clone().lerp(start, 0.5);
      const sideOffset = new THREE.Vector3()
        .subVectors(start, head)
        .cross(new THREE.Vector3(0, 1, 0))
        .normalize()
        .multiplyScalar(0.32);
      mid.add(sideOffset);
      mid.y = Math.max(0.42, (head.y + start.y) * 0.5);
      this.nodes.push({
        id: `node_${++this.nodeCounter}`,
        position: mid,
        type: 'brake',
        rollOffset: 0,
      });
    }
    this.closed = true;
    this.previewTarget = null;
    this.rebuild();
    return true;
  }

  /** Live neon-green preview segment while user pinches/drags from the track head! */
  public setPreviewPoint(target: THREE.Vector3 | null): void {
    this.previewTarget = target ? target.clone() : null;
    this.rebuildPreview();
  }

  public getPortalPairs(): Array<{ inDist: number; outDist: number; pairId: string }> {
    const map = new Map<string, { inDist?: number; outDist?: number }>();
    for (const gate of this.portalGates) {
      const entry = map.get(gate.pairId) ?? {};
      if (gate.kind === 'in') entry.inDist = gate.distance;
      else entry.outDist = gate.distance;
      map.set(gate.pairId, entry);
    }
    const result: Array<{ inDist: number; outDist: number; pairId: string }> = [];
    for (const [pairId, entry] of map.entries()) {
      if (entry.inDist !== undefined && entry.outDist !== undefined) {
        result.push({ pairId, inDist: entry.inDist, outDist: entry.outDist });
      }
    }
    return result;
  }

  /** Interpolates position, tangent, banked normal, binormal, and segment type at any arc distance */
  public getSampleAtDistance(distance: number): SamplePoint {
    if (this.samples.length === 0) {
      return {
        t: 0,
        distance: 0,
        position: new THREE.Vector3(),
        tangent: new THREE.Vector3(1, 0, 0),
        normal: new THREE.Vector3(0, 1, 0),
        binormal: new THREE.Vector3(0, 0, 1),
        curvature: 0,
        bankAngle: 0,
        type: 'station',
      };
    }

    const total = Math.max(this.totalLength, 0.001);
    let d = distance;
    if (this.closed) {
      d = ((d % total) + total) % total;
    } else {
      d = THREE.MathUtils.clamp(d, 0, total);
    }

    // Binary search on cumulative distance
    let lo = 0;
    let hi = this.samples.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (this.samples[mid].distance <= d) lo = mid;
      else hi = mid;
    }

    const a = this.samples[lo];
    const b = this.samples[hi];
    const span = Math.max(b.distance - a.distance, 1e-6);
    const alpha = THREE.MathUtils.clamp((d - a.distance) / span, 0, 1);

    const position = a.position.clone().lerp(b.position, alpha);
    const tangent = a.tangent.clone().lerp(b.tangent, alpha).normalize();
    const normal = a.normal.clone().lerp(b.normal, alpha).normalize();
    const binormal = new THREE.Vector3().crossVectors(tangent, normal).normalize();
    normal.crossVectors(binormal, tangent).normalize();

    return {
      t: THREE.MathUtils.lerp(a.t, b.t, alpha),
      distance: d,
      position,
      tangent,
      normal,
      binormal,
      curvature: THREE.MathUtils.lerp(a.curvature, b.curvature, alpha),
      bankAngle: THREE.MathUtils.lerp(a.bankAngle, b.bankAngle, alpha),
      type: alpha < 0.5 ? a.type : b.type,
      portalPairId: a.portalPairId ?? b.portalPairId,
    };
  }

  public rebuild(): void {
    this.clearGroup(this.trackMeshGroup);
    this.clearGroup(this.supportsGroup);
    this.clearGroup(this.stationGroup);
    this.clearGroup(this.portalsGroup);
    this.portalGates = [];
    this.boostChevrons = [];
    this.attendantArms = [];

    if (this.nodes.length < 2) {
      this.samples = [];
      this.totalLength = 0;
      this.rebuildHandles();
      return;
    }

    this.computeSamples();
    this.buildWoodenStation();
    this.buildRailsAndTies();
    this.buildSupportPillars();
    this.buildPortalGates();
    this.rebuildHandles();
    this.rebuildPreview();
  }

  private computeSamples(): void {
    const pts = this.nodes.map((n) => n.position.clone());
    const curve = new THREE.CatmullRomCurve3(pts, this.closed, 'centripetal', 0.5);
    const approxLen = curve.getLength();
    const numSamples = Math.max(80, Math.min(900, Math.round(approxLen * 44)));

    const rawPositions: THREE.Vector3[] = [];
    const rawTangents: THREE.Vector3[] = [];
    const rawDistances: number[] = [0];

    for (let i = 0; i <= numSamples; i++) {
      const u = i / numSamples;
      const p = curve.getPointAt(this.closed && i === numSamples ? 0 : u);
      const t = curve.getTangentAt(this.closed && i === numSamples ? 0 : u).normalize();
      rawPositions.push(p);
      rawTangents.push(t);
      if (i > 0) {
        rawDistances.push(rawDistances[i - 1] + p.distanceTo(rawPositions[i - 1]));
      }
    }
    this.totalLength = rawDistances[rawDistances.length - 1];

    // Map each node to its closest sample index for segment typing & roll offsets
    const nodeSampleIndices: number[] = [];
    const nodeCount = this.nodes.length;
    for (let k = 0; k < nodeCount; k++) {
      const approxU = this.closed ? k / nodeCount : k / Math.max(nodeCount - 1, 1);
      nodeSampleIndices.push(Math.round(approxU * numSamples));
    }

    // Parallel Transport (Bishop) frame propagation — immune to vertical loop flipping!
    const baseNormals: THREE.Vector3[] = [];
    const worldUp = new THREE.Vector3(0, 1, 0);
    const firstT = rawTangents[0];
    let currN = worldUp
      .clone()
      .sub(firstT.clone().multiplyScalar(worldUp.dot(firstT)))
      .normalize();
    if (currN.lengthSq() < 0.001) currN.set(0, 0, 1);
    baseNormals.push(currN.clone());

    const q = new THREE.Quaternion();
    for (let i = 1; i <= numSamples; i++) {
      q.setFromUnitVectors(rawTangents[i - 1], rawTangents[i]);
      currN = currN.clone().applyQuaternion(q).normalize();
      // Orthogonalize against tangent
      currN.sub(rawTangents[i].clone().multiplyScalar(currN.dot(rawTangents[i]))).normalize();
      baseNormals.push(currN);
    }

    // Distribute closure twist correction cleanly for closed loops
    let closureTwist = 0;
    if (this.closed) {
      const endN = baseNormals[numSamples];
      const startN = baseNormals[0];
      const dot = THREE.MathUtils.clamp(endN.dot(startN), -1, 1);
      const angle = Math.acos(dot);
      const cross = new THREE.Vector3().crossVectors(endN, startN);
      const sign = cross.dot(rawTangents[0]) >= 0 ? 1 : -1;
      closureTwist = angle * sign;
    }

    // Compute smoothed curvature & banking angle per sample
    const rawBanks: number[] = new Array(numSamples + 1).fill(0);
    const curvatures: number[] = new Array(numSamples + 1).fill(0);

    for (let i = 0; i <= numSamples; i++) {
      const iPrev = this.closed
        ? (i - 2 + numSamples) % numSamples
        : Math.max(0, i - 2);
      const iNext = this.closed ? (i + 2) % numSamples : Math.min(numSamples, i + 2);
      const ds = Math.max(
        rawPositions[iNext].distanceTo(rawPositions[iPrev]),
        0.001
      );
      const dT = new THREE.Vector3()
        .subVectors(rawTangents[iNext], rawTangents[iPrev])
        .divideScalar(ds);

      curvatures[i] = dT.length();

      // Horizontal lateral acceleration component determines natural inward banking
      const horizRight = new THREE.Vector3()
        .crossVectors(rawTangents[i], worldUp);
      if (horizRight.lengthSq() > 0.04) {
        horizRight.normalize();
        const lateralCurv = dT.dot(horizRight);
        // Only bank naturally when track isn't upside down inside a vertical loop
        const uprightFactor = THREE.MathUtils.clamp(baseNormals[i].y, 0, 1);
        rawBanks[i] = THREE.MathUtils.clamp(
          -lateralCurv * 0.42 * uprightFactor,
          -0.92,
          0.92
        );
      }
    }

    // Smooth bank angles with a box filter so transitions feel silky
    const smoothBanks = new Array(numSamples + 1).fill(0);
    const windowR = 4;
    for (let i = 0; i <= numSamples; i++) {
      let sum = 0;
      let cnt = 0;
      for (let k = -windowR; k <= windowR; k++) {
        let idx = i + k;
        if (this.closed) idx = ((idx % numSamples) + numSamples) % numSamples;
        else idx = THREE.MathUtils.clamp(idx, 0, numSamples);
        sum += rawBanks[idx];
        cnt++;
      }
      smoothBanks[i] = sum / cnt;
    }

    // Assemble final SamplePoints with segment types, manual roll offsets, and banking
    this.samples = [];
    for (let i = 0; i <= numSamples; i++) {
      const u = i / numSamples;
      // Find owning node interval
      const segFloat = this.closed ? u * nodeCount : u * (nodeCount - 1);
      const idxA = Math.floor(segFloat) % nodeCount;
      const idxB = this.closed
        ? (idxA + 1) % nodeCount
        : Math.min(idxA + 1, nodeCount - 1);
      const localAlpha = segFloat - Math.floor(segFloat);

      const nodeA = this.nodes[idxA];
      const nodeB = this.nodes[idxB];
      const segType: SegmentType = nodeA.type;

      // Station stays flat & level
      const stationFactor = segType === 'station' ? 0 : 1;
      const manualRoll = THREE.MathUtils.lerp(
        nodeA.rollOffset,
        nodeB.rollOffset,
        localAlpha
      );
      const totalRoll =
        closureTwist * u + smoothBanks[i] * stationFactor + manualRoll;

      const tangent = rawTangents[i];
      const normal = baseNormals[i]
        .clone()
        .applyAxisAngle(tangent, totalRoll)
        .normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, normal).normalize();

      this.samples.push({
        t: u,
        distance: rawDistances[i],
        position: rawPositions[i],
        tangent,
        normal,
        binormal,
        curvature: curvatures[i],
        bankAngle: totalRoll,
        type: segType,
        portalPairId: nodeA.portalPairId,
      });
    }
  }

  /**
   * Builds the signature wooden roller coaster station from the Pinterest reference:
   * reddish-brown timber deck, wooden under-truss, translucent cyan queue rails,
   * small operator booth, and tiny waving yellow figure!
   */
  private buildWoodenStation(): void {
    if (this.samples.length < 4) return;
    const midIdx = Math.min(Math.floor(this.samples.length * 0.03), this.samples.length - 1);
    const s = this.samples[midIdx];

    const station = new THREE.Group();
    station.position.copy(s.position);

    // Align station horizontally along the starting tangent
    const flatFwd = new THREE.Vector3(s.tangent.x, 0, s.tangent.z);
    if (flatFwd.lengthSq() < 0.001) flatFwd.set(1, 0, 0);
    flatFwd.normalize();
    const yaw = Math.atan2(flatFwd.x, flatFwd.z);
    station.rotation.y = yaw;

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0xb06346,
      roughness: 0.72,
      metalness: 0.04,
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({
      color: 0x7c412d,
      roughness: 0.8,
    });
    const cyanGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x1ee3ff,
      emissive: 0x008fb3,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.52,
      roughness: 0.15,
    });

    // Main timber platform deck sitting flush under the track rails
    const deckW = 0.44;
    const deckL = 0.62;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.036, deckL), woodMat);
    deck.position.set(0, -0.024, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    station.add(deck);

    // Subtle yellow safety stripe along boarding edge
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, deckL - 0.04), stripeMat);
    stripeL.position.set(-0.09, -0.005, 0);
    station.add(stripeL);
    const stripeR = stripeL.clone();
    stripeR.position.x = 0.09;
    station.add(stripeR);

    // Wooden under-truss apron beams
    const apronL = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.085, deckL - 0.02), darkWoodMat);
    apronL.position.set(-deckW * 0.44, -0.08, 0);
    station.add(apronL);
    const apronR = apronL.clone();
    apronR.position.x = deckW * 0.44;
    station.add(apronR);

    // Diagonal truss struts underneath
    const braceGeo = new THREE.BoxGeometry(0.016, 0.016, 0.16);
    for (const side of [-1, 1]) {
      for (const bz of [-0.18, 0, 0.18]) {
        const brace = new THREE.Mesh(braceGeo, darkWoodMat);
        brace.position.set(side * deckW * 0.44, -0.08, bz);
        brace.rotation.x = 0.55;
        station.add(brace);
      }
    }

    // Translucent glowing cyan queue guardrails along left boarding side
    const fenceBack = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.08, deckL - 0.06), cyanGlassMat);
    fenceBack.position.set(-deckW * 0.45, 0.035, 0);
    station.add(fenceBack);

    const fenceFront = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.012), cyanGlassMat);
    fenceFront.position.set(-deckW * 0.32, 0.035, deckL * 0.44);
    station.add(fenceFront);

    const fenceRear = fenceFront.clone();
    fenceRear.position.z = -deckL * 0.44;
    station.add(fenceRear);

    // Operator counter & tiny waving yellow low-poly attendant!
    const counter = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.062, 0.12), darkWoodMat);
    counter.position.set(-0.15, 0.025, -0.14);
    station.add(counter);

    const yellowMat = new THREE.MeshStandardMaterial({
      color: 0xffd23f,
      emissive: 0x6b4d00,
      emissiveIntensity: 0.2,
      roughness: 0.45,
    });
    const operator = new THREE.Group();
    operator.position.set(-0.185, 0.002, -0.14);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.052, 0.024), yellowMat);
    torso.position.y = 0.06;
    operator.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 10), yellowMat);
    head.position.y = 0.104;
    operator.add(head);

    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.035, 0.022), yellowMat);
    legs.position.y = 0.018;
    operator.add(legs);

    const waveArm = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.04, 0.01), yellowMat);
    waveArm.position.set(0.022, 0.082, 0.01);
    waveArm.geometry.translate(0, 0.018, 0);
    operator.add(waveArm);
    this.attendantArms.push(waveArm);

    station.add(operator);

    // Glowing cyan corner support legs under the station (with crisp white collars!)
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.35 });
    const legMat = new THREE.MeshStandardMaterial({
      color: this.theme.supportColor,
      emissive: this.theme.supportEmissive,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });

    const corners = [
      new THREE.Vector3(-deckW * 0.42, -0.12, -deckL * 0.42),
      new THREE.Vector3(deckW * 0.42, -0.12, -deckL * 0.42),
      new THREE.Vector3(-deckW * 0.42, -0.12, deckL * 0.42),
      new THREE.Vector3(deckW * 0.42, -0.12, deckL * 0.42),
    ];

    station.updateMatrixWorld(true);
    for (const localCorner of corners) {
      const worldTop = localCorner.clone().applyMatrix4(station.matrixWorld);
      const groundY = this.surfaceResolver(worldTop.x, worldTop.z, worldTop.y);
      const h = worldTop.y - groundY;
      if (h > 0.04) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, h, 10), legMat);
        pillar.position.set(worldTop.x, groundY + h * 0.5, worldTop.z);
        this.supportsGroup.add(pillar);

        const topCollar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.024, 0.022, 0.028, 12),
          collarMat
        );
        topCollar.position.set(worldTop.x, worldTop.y - 0.01, worldTop.z);
        this.supportsGroup.add(topCollar);

        const baseFoot = new THREE.Mesh(
          new THREE.CylinderGeometry(0.026, 0.032, 0.014, 12),
          collarMat
        );
        baseFoot.position.set(worldTop.x, groundY + 0.007, worldTop.z);
        this.supportsGroup.add(baseFoot);
      }
    }

    this.stationGroup.add(station);
  }

  private buildRailsAndTies(): void {
    const count = this.samples.length;
    if (count < 2) return;

    const halfGauge = RAIL_GAUGE * 0.5;
    // Build left & right extruded tubular rails with per-vertex segment coloring!
    const leftGeo = this.createExtrudedRailGeometry(-halfGauge, RAIL_RADIUS);
    const rightGeo = this.createExtrudedRailGeometry(halfGauge, RAIL_RADIUS);
    const spineGeo = this.createExtrudedRailGeometry(0, RAIL_RADIUS * 0.65, -0.022);

    const railMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.42,
      emissive: new THREE.Color(this.theme.railEmissive),
      emissiveIntensity: 0.48,
    });

    const leftRail = new THREE.Mesh(leftGeo, railMat);
    const rightRail = new THREE.Mesh(rightGeo, railMat);
    const spineRail = new THREE.Mesh(spineGeo, railMat);
    leftRail.castShadow = true;
    rightRail.castShadow = true;
    this.trackMeshGroup.add(leftRail, rightRail, spineRail);

    // Instanced white cross-ties (sleepers) every ~0.085m
    const tieSpacing = 0.085;
    const tieCount = Math.max(2, Math.floor(this.totalLength / tieSpacing));
    const tieGeo = new THREE.BoxGeometry(RAIL_GAUGE + 0.03, 0.009, 0.022);
    const tieMat = new THREE.MeshStandardMaterial({
      color: this.theme.tieColor,
      emissive: 0x1e3a5f,
      emissiveIntensity: 0.15,
      roughness: 0.35,
      metalness: 0.12,
    });

    const tieInst = new THREE.InstancedMesh(tieGeo, tieMat, tieCount);
    const dummy = new THREE.Object3D();
    const rotMat = new THREE.Matrix4();
    const colorTmp = new THREE.Color();

    // Boost chevron & lift tooth geometry
    const chevronGeo = new THREE.ConeGeometry(0.028, 0.052, 3);
    chevronGeo.rotateX(Math.PI / 2);
    const liftToothGeo = new THREE.BoxGeometry(0.024, 0.018, 0.012);
    const liftMat = new THREE.MeshStandardMaterial({
      color: this.theme.liftColor,
      emissive: this.theme.liftColor,
      emissiveIntensity: 0.7,
      roughness: 0.3,
    });

    for (let i = 0; i < tieCount; i++) {
      const dist = (i / tieCount) * this.totalLength;
      const s = this.getSampleAtDistance(dist);

      // Basis: X = binormal (right), Y = normal (up), Z = tangent (forward)
      rotMat.makeBasis(s.binormal, s.normal, s.tangent);
      dummy.position.copy(s.position).addScaledVector(s.normal, -0.008);
      dummy.quaternion.setFromRotationMatrix(rotMat);
      dummy.updateMatrix();
      tieInst.setMatrixAt(i, dummy.matrix);

      if (s.type === 'boost') colorTmp.setHex(this.theme.boostColor);
      else if (s.type === 'lift') colorTmp.setHex(this.theme.liftColor);
      else if (s.type === 'portal_in' || s.type === 'portal_out')
        colorTmp.setHex(this.theme.portalColorA);
      else colorTmp.setHex(this.theme.tieColor);
      tieInst.setColorAt(i, colorTmp);

      // Add glowing animated boost chevrons on boost segments
      if (s.type === 'boost' && i % 2 === 0) {
        const chevMat = new THREE.MeshBasicMaterial({
          color: this.theme.boostColor,
          transparent: true,
          opacity: 0.9,
        });
        const chev = new THREE.Mesh(chevronGeo, chevMat);
        chev.position.copy(s.position).addScaledVector(s.normal, 0.006);
        chev.quaternion.copy(dummy.quaternion);
        chev.userData.phase = i * 0.45;
        this.boostChevrons.push(chev);
        this.trackMeshGroup.add(chev);
      }

      // Add amber chain-lift teeth on lift segments
      if (s.type === 'lift' && i % 2 === 0) {
        const tooth = new THREE.Mesh(liftToothGeo, liftMat);
        tooth.position.copy(s.position).addScaledVector(s.normal, 0.004);
        tooth.quaternion.copy(dummy.quaternion);
        this.trackMeshGroup.add(tooth);
      }
    }

    tieInst.instanceMatrix.needsUpdate = true;
    if (tieInst.instanceColor) tieInst.instanceColor.needsUpdate = true;
    this.trackMeshGroup.add(tieInst);
  }

  private createExtrudedRailGeometry(
    lateralOffset: number,
    radius: number,
    verticalOffset = 0
  ): THREE.BufferGeometry {
    const n = this.samples.length;
    const radial = RAIL_RADIAL_SEGS;
    const positions = new Float32Array(n * radial * 3);
    const colors = new Float32Array(n * radial * 3);
    const indices: number[] = [];

    const c = new THREE.Color();
    const center = new THREE.Vector3();
    const pt = new THREE.Vector3();

    for (let i = 0; i < n; i++) {
      const s = this.samples[i];
      center
        .copy(s.position)
        .addScaledVector(s.binormal, lateralOffset)
        .addScaledVector(s.normal, verticalOffset);

      if (s.type === 'boost') c.setHex(this.theme.boostColor);
      else if (s.type === 'lift') c.setHex(this.theme.liftColor);
      else if (s.type === 'portal_in') c.setHex(this.theme.portalColorA);
      else if (s.type === 'portal_out') c.setHex(this.theme.portalColorB);
      else c.setHex(this.theme.railPrimary);

      for (let j = 0; j < radial; j++) {
        const ang = (j / radial) * Math.PI * 2;
        const cos = Math.cos(ang) * radius;
        const sin = Math.sin(ang) * radius;
        pt.copy(center)
          .addScaledVector(s.binormal, cos)
          .addScaledVector(s.normal, sin);

        const vIdx = (i * radial + j) * 3;
        positions[vIdx] = pt.x;
        positions[vIdx + 1] = pt.y;
        positions[vIdx + 2] = pt.z;

        colors[vIdx] = c.r;
        colors[vIdx + 1] = c.g;
        colors[vIdx + 2] = c.b;
      }

      if (i < n - 1) {
        for (let j = 0; j < radial; j++) {
          const jNext = (j + 1) % radial;
          const a = i * radial + j;
          const b = (i + 1) * radial + j;
          const d = (i + 1) * radial + jNext;
          const e = i * radial + jNext;
          indices.push(a, b, e, b, d, e);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Auto-generated glowing neon-cyan vertical support pillars with crisp white collars,
   * raycast straight onto coffee table / sofa / console / floor (or WebXR planes)!
   */
  private buildSupportPillars(): void {
    const pillarMat = new THREE.MeshStandardMaterial({
      color: this.theme.supportColor,
      emissive: this.theme.supportEmissive,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.15,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      roughness: 0.32,
      metalness: 0.1,
    });

    const spacing = 0.68;
    let nextDist = 0.48;

    while (nextDist < this.totalLength - 0.38) {
      const s = this.getSampleAtDistance(nextDist);
      // Skip station (it has its own 4 corner pillars) & skip inverted loop ceilings!
      if (s.type !== 'station' && s.normal.y > 0.22) {
        const topY = s.position.y - 0.03;
        const groundY = this.surfaceResolver(s.position.x, s.position.z, topY);
        const h = topY - groundY;

        if (h > 0.08) {
          const pillar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.013, 0.015, h, 9),
            pillarMat
          );
          pillar.position.set(s.position.x, groundY + h * 0.5, s.position.z);
          this.supportsGroup.add(pillar);

          // Crisp white upper joint collar
          const collar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.022, 0.019, 0.026, 10),
            collarMat
          );
          collar.position.set(s.position.x, topY - 0.008, s.position.z);
          this.supportsGroup.add(collar);

          // Glowing base anchor pad on the table/floor surface
          const pad = new THREE.Mesh(
            new THREE.CylinderGeometry(0.026, 0.032, 0.012, 12),
            collarMat
          );
          pad.position.set(s.position.x, groundY + 0.006, s.position.z);
          this.supportsGroup.add(pad);
        }
      }
      nextDist += spacing;
    }
  }

  /** Builds swirling holographic wormhole portal arches wherever portal_in / portal_out nodes exist */
  private buildPortalGates(): void {
    const seenPairs = new Set<string>();
    const rotMat = new THREE.Matrix4();

    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i];
      if ((s.type === 'portal_in' || s.type === 'portal_out') && s.portalPairId) {
        const key = `${s.portalPairId}_${s.type}`;
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);

        const isEntry = s.type === 'portal_in';
        const color = isEntry ? this.theme.portalColorA : this.theme.portalColorB;

        const gate = new THREE.Group();
        gate.position.copy(s.position).addScaledVector(s.normal, 0.055);
        rotMat.makeBasis(s.binormal, s.normal, s.tangent);
        gate.quaternion.setFromRotationMatrix(rotMat);

        const outerRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.145, 0.014, 12, 32),
          new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 1.5,
            roughness: 0.15,
          })
        );
        gate.add(outerRing);

        const innerRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.112, 0.007, 10, 24),
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.85,
          })
        );
        gate.add(innerRing);

        const coreDisc = new THREE.Mesh(
          new THREE.CircleGeometry(0.11, 24),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.24,
            side: THREE.DoubleSide,
          })
        );
        gate.add(coreDisc);

        this.portalsGroup.add(gate);
        this.portalGates.push({
          group: gate,
          outerRing,
          innerRing,
          coreDisc,
          kind: isEntry ? 'in' : 'out',
          sampleIndex: i,
          distance: s.distance,
          pairId: s.portalPairId,
        });
      }
    }
  }

  /** Glowing white orb handles (matching Pinterest reference!) at every control node */
  private rebuildHandles(): void {
    this.clearGroup(this.handlesGroup);
    this.handleMeshes.clear();

    const sphereGeo = new THREE.SphereGeometry(0.038, 16, 16);
    const headGeo = new THREE.SphereGeometry(0.048, 18, 18);
    const ringGeo = new THREE.TorusGeometry(0.058, 0.006, 8, 24);

    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i];
      const isHead = i === this.nodes.length - 1;
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x00e5ff,
        emissiveIntensity: isHead ? 0.9 : 0.45,
        roughness: 0.15,
      });

      const handle = new THREE.Mesh(isHead ? headGeo : sphereGeo, mat);
      handle.position.copy(node.position);
      handle.userData = { nodeId: node.id, nodeIndex: i };

      // Crisp halo ring on the active head node (just like the pinched white ring in the pin!)
      if (isHead || node.id === this.selectedNodeId) {
        const ring = new THREE.Mesh(
          ringGeo,
          new THREE.MeshBasicMaterial({
            color: isHead ? 0x22ff66 : 0x00f0ff,
            transparent: true,
            opacity: 0.9,
          })
        );
        ring.rotation.x = Math.PI / 2;
        handle.add(ring);
      }

      this.handlesGroup.add(handle);
      this.handleMeshes.set(node.id, handle);
    }

    this.handlesGroup.visible = this.handlesVisible;
    this.refreshHandleColors();
  }

  private refreshHandleColors(): void {
    for (const node of this.nodes) {
      const mesh = this.handleMeshes.get(node.id);
      if (!mesh) continue;
      const mat = mesh.material as THREE.MeshStandardMaterial;

      if (node.id === this.hoveredNodeId) {
        mat.color.setHex(0x88ffaa);
        mat.emissive.setHex(0x22ff66);
        mat.emissiveIntensity = 1.25;
        mesh.scale.setScalar(1.24);
      } else if (node.id === this.selectedNodeId) {
        mat.color.setHex(0xffffff);
        mat.emissive.setHex(0x00f5ff);
        mat.emissiveIntensity = 1.05;
        mesh.scale.setScalar(1.12);
      } else if (node.type === 'boost') {
        mat.color.setHex(0xffd0a8);
        mat.emissive.setHex(this.theme.boostColor);
        mat.emissiveIntensity = 0.7;
        mesh.scale.setScalar(1.0);
      } else if (node.type === 'lift') {
        mat.color.setHex(0xfff1b8);
        mat.emissive.setHex(this.theme.liftColor);
        mat.emissiveIntensity = 0.7;
        mesh.scale.setScalar(1.0);
      } else if (node.type === 'portal_in' || node.type === 'portal_out') {
        mat.color.setHex(0xd4fff9);
        mat.emissive.setHex(this.theme.portalColorA);
        mat.emissiveIntensity = 0.85;
        mesh.scale.setScalar(1.0);
      } else {
        mat.color.setHex(0xffffff);
        mat.emissive.setHex(0x00d9ff);
        mat.emissiveIntensity = 0.42;
        mesh.scale.setScalar(1.0);
      }
    }
  }

  /**
   * Bright translucent neon-green dual-rail preview segment + glowing cyan preview support pillar
   * while pulling a new track segment in mid-air (straight from the Pinterest pin!).
   */
  private rebuildPreview(): void {
    this.clearGroup(this.previewGroup);
    this.closeSnapRing.visible = false;

    if (!this.previewTarget || this.closed || this.nodes.length < 2) return;

    const head = this.nodes[this.nodes.length - 1].position;
    const start = this.nodes[0].position;
    const willSnapClose =
      this.nodes.length >= 4 && this.previewTarget.distanceTo(start) < 0.36;

    const target = willSnapClose ? start.clone() : this.previewTarget.clone();
    if (willSnapClose) {
      this.closeSnapRing.position.copy(start);
      this.closeSnapRing.visible = true;
    }

    const dir = new THREE.Vector3().subVectors(target, head);
    const len = dir.length();
    if (len < 0.05) return;

    const mid = head.clone().lerp(target, 0.5);
    const up = new THREE.Vector3(0, 1, 0);
    const fwd = dir.clone().normalize();
    const right = new THREE.Vector3().crossVectors(fwd, up);
    if (right.lengthSq() < 0.001) right.set(1, 0, 0);
    right.normalize();
    const trueUp = new THREE.Vector3().crossVectors(right, fwd).normalize();

    const previewMat = new THREE.MeshStandardMaterial({
      color: this.theme.previewColor,
      emissive: this.theme.previewColor,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.72,
      roughness: 0.2,
    });

    const rotMat = new THREE.Matrix4().makeBasis(right, trueUp, fwd);
    const quat = new THREE.Quaternion().setFromRotationMatrix(rotMat);

    // Two glowing neon-green preview rails
    const railGeo = new THREE.BoxGeometry(0.016, 0.016, len);
    for (const side of [-RAIL_GAUGE * 0.5, RAIL_GAUGE * 0.5]) {
      const rail = new THREE.Mesh(railGeo, previewMat);
      rail.position.copy(mid).addScaledVector(right, side);
      rail.quaternion.copy(quat);
      this.previewGroup.add(rail);
    }

    // Translucent green preview ties
    const ties = Math.max(2, Math.floor(len / 0.095));
    const tieGeo = new THREE.BoxGeometry(RAIL_GAUGE + 0.025, 0.008, 0.018);
    for (let i = 1; i < ties; i++) {
      const tie = new THREE.Mesh(tieGeo, previewMat);
      tie.position.copy(head).lerp(target, i / ties);
      tie.quaternion.copy(quat);
      this.previewGroup.add(tie);
    }

    // Glowing white pinched endpoint orb
    const orb = new THREE.Mesh(
      new THREE.TorusGeometry(0.036, 0.009, 10, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    orb.position.copy(target);
    this.previewGroup.add(orb);

    // Auto-generated glowing cyan preview support pillar dropping straight to the surface below!
    const groundY = this.surfaceResolver(target.x, target.z, target.y - 0.02);
    const h = target.y - 0.02 - groundY;
    if (h > 0.06) {
      const supMat = new THREE.MeshStandardMaterial({
        color: this.theme.supportColor,
        emissive: this.theme.supportEmissive,
        emissiveIntensity: 1.1,
        transparent: true,
        opacity: 0.85,
      });
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.014, h, 10),
        supMat
      );
      pillar.position.set(target.x, groundY + h * 0.5, target.z);
      this.previewGroup.add(pillar);
    }
  }

  /** Animate glowing boost chevrons, portal vortex rings, close-loop ring, and waving station attendant */
  public update(elapsed: number, cameraPos: THREE.Vector3): void {
    // Animate boost chevrons pulsing along track direction
    for (const chev of this.boostChevrons) {
      const phase = (chev.userData.phase as number) || 0;
      const pulse = 0.45 + 0.55 * Math.sin(elapsed * 9.0 - phase);
      (chev.material as THREE.MeshBasicMaterial).opacity = pulse;
      chev.scale.setScalar(0.85 + pulse * 0.25);
    }

    // Spin wormhole portal rings
    for (const gate of this.portalGates) {
      gate.outerRing.rotation.z = elapsed * (gate.kind === 'in' ? 2.4 : -2.4);
      gate.innerRing.rotation.z = -elapsed * 3.8;
      const mat = gate.coreDisc.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.18 + 0.12 * Math.sin(elapsed * 5.0);
    }

    // Wave station attendant's arm cheerfully
    for (const arm of this.attendantArms) {
      arm.rotation.z = -0.35 + Math.sin(elapsed * 4.5) * 0.55;
    }

    // Face close-snap ring toward camera & pulse
    if (this.closeSnapRing.visible) {
      this.closeSnapRing.lookAt(cameraPos);
      this.closeSnapRing.scale.setScalar(1.0 + Math.sin(elapsed * 8.0) * 0.15);
    }
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const child = g.children[0];
      g.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material?.dispose();
          }
        }
      });
    }
  }
}
