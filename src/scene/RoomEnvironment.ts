import * as THREE from 'three';

/**
 * Stylized sunlit living room modeled after the reference MR space:
 * hardwood floor, white TV console with wall-mounted screen, two sunlit blinded windows,
 * modern area rug, glass-top white coffee table, sectional sofa, bookshelf & plant.
 * Exposes `getSurfaceHeight(x, z, maxY)` so glowing cyan coaster supports automatically
 * anchor cleanly onto tables, consoles, couches, or the floor!
 */
export class RoomEnvironment {
  public readonly group = new THREE.Group();
  private readonly colliderMeshes: THREE.Object3D[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly downVec = new THREE.Vector3(0, -1, 0);
  private readonly originVec = new THREE.Vector3();

  constructor() {
    this.group.name = 'LivingRoomSimulator';
    this.buildRoom();
  }

  private buildRoom(): void {
    // Warm sunlit hardwood floor texture (procedural canvas)
    const floorTex = this.createWoodTexture('#8a5f3c', '#734d2e', '#5e3c22');
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(5, 5);

    const floorGeo = new THREE.PlaneGeometry(8.5, 8.5);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.55,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);
    this.colliderMeshes.push(floor);

    // Subtle spatial MR floor grid ring (very clean, non-intrusive)
    const grid = new THREE.GridHelper(6.4, 16, 0x00d9ff, 0x2b3e50);
    grid.position.y = 0.002;
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.14;
    this.group.add(grid);

    // Warm cream walls
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xd9d2c7,
      roughness: 0.92,
      metalness: 0.0,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xf4f2ee,
      roughness: 0.65,
    });

    // Back wall (z = -3.0)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(8.5, 3.2, 0.16), wallMat);
    backWall.position.set(0, 1.6, -3.0);
    backWall.receiveShadow = true;
    this.group.add(backWall);

    // Baseboard trim
    const baseboard = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.14, 0.04), trimMat);
    baseboard.position.set(0, 0.07, -2.9);
    this.group.add(baseboard);

    // Left wall (x = -4.2) & Right wall (x = 4.2)
    const sideWallGeo = new THREE.BoxGeometry(0.16, 3.2, 8.5);
    const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
    leftWall.position.set(-4.2, 1.6, 1.2);
    leftWall.receiveShadow = true;
    this.group.add(leftWall);

    const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
    rightWall.position.set(4.2, 1.6, 1.2);
    rightWall.receiveShadow = true;
    this.group.add(rightWall);

    // Two blinded sunlit windows flanking the TV (just like the reference living room!)
    this.addBlindedWindow(-2.25, 1.68, -2.91);
    this.addBlindedWindow(2.25, 1.68, -2.91);

    // White TV Console against back wall
    const consoleGroup = new THREE.Group();
    const whiteWood = new THREE.MeshStandardMaterial({
      color: 0xf2f0eb,
      roughness: 0.5,
      metalness: 0.02,
    });
    const darkWood = new THREE.MeshStandardMaterial({
      color: 0x4f3828,
      roughness: 0.6,
    });

    const consoleBody = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.62, 0.48), whiteWood);
    consoleBody.position.set(0, 0.35, -2.62);
    consoleBody.castShadow = true;
    consoleBody.receiveShadow = true;
    consoleGroup.add(consoleBody);
    this.colliderMeshes.push(consoleBody);

    const consoleTop = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.05, 0.52), darkWood);
    consoleTop.position.set(0, 0.68, -2.62);
    consoleTop.castShadow = true;
    consoleTop.receiveShadow = true;
    consoleGroup.add(consoleTop);
    this.colliderMeshes.push(consoleTop);

    // Cabinet doors detail
    for (const dx of [-0.72, -0.24, 0.24, 0.72]) {
      const door = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.48, 0.02),
        new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.55 })
      );
      door.position.set(dx, 0.35, -2.37);
      consoleGroup.add(door);

      const handle = new THREE.Mesh(
        new THREE.SphereGeometry(0.016, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0x3b3b3b, metalness: 0.7, roughness: 0.3 })
      );
      handle.position.set(dx + (dx < 0 ? 0.14 : -0.14), 0.37, -2.35);
      consoleGroup.add(handle);
    }
    this.group.add(consoleGroup);

    // Wall-mounted sleek TV above console
    const tvFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.98, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.25, metalness: 0.4 })
    );
    tvFrame.position.set(0, 1.48, -2.87);
    tvFrame.castShadow = true;
    this.group.add(tvFrame);

    const tvScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.67, 0.9),
      new THREE.MeshStandardMaterial({
        color: 0x101824,
        emissive: 0x0b2238,
        emissiveIntensity: 0.65,
        roughness: 0.12,
        metalness: 0.25,
      })
    );
    tvScreen.position.set(0, 1.48, -2.84);
    this.group.add(tvScreen);

    // Plush woven living room rug
    const rugGeo = new THREE.BoxGeometry(3.4, 0.018, 2.5);
    const rugMat = new THREE.MeshStandardMaterial({
      color: 0xcbc4b8,
      roughness: 0.95,
    });
    const rug = new THREE.Mesh(rugGeo, rugMat);
    rug.position.set(0, 0.009, 0.25);
    rug.receiveShadow = true;
    this.group.add(rug);
    this.colliderMeshes.push(rug);

    // Center Coffee Table (hero centerpiece that the coaster swoops over!)
    const tableGroup = new THREE.Group();
    tableGroup.position.set(0.15, 0, -0.05);

    const tableTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.32, 0.05, 0.78),
      whiteWood
    );
    tableTop.position.set(0, 0.44, 0);
    tableTop.castShadow = true;
    tableTop.receiveShadow = true;
    tableGroup.add(tableTop);
    this.colliderMeshes.push(tableTop);

    // Glass inset on coffee table
    const glassTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.015, 0.6),
      new THREE.MeshPhysicalMaterial({
        color: 0xdff6ff,
        roughness: 0.08,
        transmission: 0.45,
        transparent: true,
        opacity: 0.55,
      })
    );
    glassTop.position.set(0, 0.47, 0);
    tableGroup.add(glassTop);

    // Lower shelf & coffee-table art book
    const lowerShelf = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.035, 0.66), whiteWood);
    lowerShelf.position.set(0, 0.16, 0);
    lowerShelf.receiveShadow = true;
    tableGroup.add(lowerShelf);

    const book = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.035, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x2a6f97, roughness: 0.6 })
    );
    book.position.set(-0.22, 0.195, 0.05);
    book.rotation.y = 0.25;
    tableGroup.add(book);

    const legGeo = new THREE.BoxGeometry(0.06, 0.44, 0.06);
    for (const [lx, lz] of [
      [-0.6, -0.34],
      [0.6, -0.34],
      [-0.6, 0.34],
      [0.6, 0.34],
    ]) {
      const leg = new THREE.Mesh(legGeo, whiteWood);
      leg.position.set(lx, 0.22, lz);
      leg.castShadow = true;
      tableGroup.add(leg);
    }
    this.group.add(tableGroup);

    // Cozy modern Sofa behind the coffee table (z = 1.65)
    const sofaGroup = new THREE.Group();
    const fabricMat = new THREE.MeshStandardMaterial({
      color: 0x5c6b73,
      roughness: 0.9,
    });
    const cushionMat = new THREE.MeshStandardMaterial({
      color: 0x6b7b84,
      roughness: 0.88,
    });

    const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.34, 0.92), fabricMat);
    sofaBase.position.set(0, 0.25, 1.65);
    sofaBase.castShadow = true;
    sofaBase.receiveShadow = true;
    sofaGroup.add(sofaBase);
    this.colliderMeshes.push(sofaBase);

    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.56, 0.22), fabricMat);
    sofaBack.position.set(0, 0.66, 2.02);
    sofaBack.castShadow = true;
    sofaBack.receiveShadow = true;
    sofaGroup.add(sofaBack);
    this.colliderMeshes.push(sofaBack);

    // Armrests
    for (const ax of [-1.22, 1.22]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.44, 0.92), fabricMat);
      arm.position.set(ax, 0.46, 1.65);
      arm.castShadow = true;
      sofaGroup.add(arm);
      this.colliderMeshes.push(arm);
    }

    // Seat cushions & accent throw pillow
    for (const cx of [-0.72, 0, 0.72]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 0.72), cushionMat);
      seat.position.set(cx, 0.46, 1.56);
      seat.castShadow = true;
      seat.receiveShadow = true;
      sofaGroup.add(seat);
      this.colliderMeshes.push(seat);
    }
    const accentPillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.32, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xe07a5f, roughness: 0.85 })
    );
    accentPillow.position.set(0.9, 0.66, 1.82);
    accentPillow.rotation.set(-0.2, -0.35, 0.15);
    sofaGroup.add(accentPillow);
    this.group.add(sofaGroup);

    // Potted indoor plant in back-left corner
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.14, 0.36, 14),
      new THREE.MeshStandardMaterial({ color: 0xd98a5b, roughness: 0.75 })
    );
    pot.position.set(-2.95, 0.18, -2.35);
    pot.castShadow = true;
    this.group.add(pot);

    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3a7d44, roughness: 0.6 });
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.52, 6), leafMat);
      leaf.position.set(
        -2.95 + Math.cos(angle) * 0.16,
        0.55 + (i % 2) * 0.12,
        -2.35 + Math.sin(angle) * 0.16
      );
      leaf.rotation.set(Math.sin(angle) * 0.45, angle, -Math.cos(angle) * 0.45);
      leaf.castShadow = true;
      this.group.add(leaf);
    }

    // Modern warm floor lamp on back-right
    const lampPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.022, 1.65, 10),
      new THREE.MeshStandardMaterial({ color: 0x2c3038, metalness: 0.7, roughness: 0.3 })
    );
    lampPole.position.set(2.85, 0.825, -2.3);
    this.group.add(lampPole);

    const lampShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.24, 0.32, 16, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xfff5e4,
        emissive: 0xffd599,
        emissiveIntensity: 0.55,
        side: THREE.DoubleSide,
        roughness: 0.8,
      })
    );
    lampShade.position.set(2.85, 1.62, -2.3);
    this.group.add(lampShade);
  }

  private addBlindedWindow(x: number, y: number, z: number): void {
    const winGroup = new THREE.Group();
    winGroup.position.set(x, y, z);

    // Outer white frame
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 1.68, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xf4f2ee, roughness: 0.5 })
    );
    winGroup.add(frame);

    // Soft daylight glow behind blinds
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.04, 1.54),
      new THREE.MeshBasicMaterial({ color: 0xf5f9ff })
    );
    glass.position.z = 0.032;
    winGroup.add(glass);

    // Horizontal blinds
    const slatGeo = new THREE.BoxGeometry(1.04, 0.035, 0.02);
    const slatMat = new THREE.MeshStandardMaterial({ color: 0xeef1f5, roughness: 0.65 });
    for (let i = -11; i <= 11; i++) {
      const slat = new THREE.Mesh(slatGeo, slatMat);
      slat.position.set(0, i * 0.064, 0.042);
      slat.rotation.x = 0.25;
      winGroup.add(slat);
    }

    this.group.add(winGroup);
  }

  private createWoodTexture(base: string, mid: string, seam: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);

    const planks = 8;
    const plankH = 512 / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * plankH;
      ctx.fillStyle = i % 2 === 0 ? base : mid;
      ctx.fillRect(0, y, 512, plankH - 2);

      // Wood grain streaks
      ctx.strokeStyle = 'rgba(65, 38, 18, 0.14)';
      ctx.lineWidth = 1.5;
      for (let g = 0; g < 6; g++) {
        ctx.beginPath();
        ctx.moveTo(0, y + 6 + g * 9);
        ctx.bezierCurveTo(170, y + 4 + g * 9, 340, y + 10 + g * 9, 512, y + 6 + g * 9);
        ctx.stroke();
      }

      // Plank seams
      ctx.fillStyle = seam;
      ctx.fillRect(0, y + plankH - 2, 512, 2);
      const jointX = ((i * 193) % 420) + 40;
      ctx.fillRect(jointX, y, 2, plankH);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  /**
   * Finds the highest floor/furniture surface directly below (x, maxY, z)
   * so glowing cyan coaster supports land cleanly on the coffee table, sofa, console, or floor!
   */
  public getSurfaceHeight(x: number, z: number, maxY: number): number {
    if (!this.group.visible) return 0;

    this.originVec.set(x, Math.max(maxY - 0.04, 0.05), z);
    this.raycaster.set(this.originVec, this.downVec);
    this.raycaster.far = Math.max(maxY + 1.0, 2.0);
    const hits = this.raycaster.intersectObjects(this.colliderMeshes, false);
    if (hits.length > 0) {
      return hits[0].point.y;
    }
    return 0;
  }
}
