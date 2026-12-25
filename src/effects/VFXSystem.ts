import * as THREE from 'three';

interface Particle {
  active: boolean;
  age: number;
  life: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  gravity: number;
}

const MAX_PARTICLES = 650;

/**
 * High-FPS pooled GPU particle VFX system + First-Person radial speed-lines & warp flash:
 * - Rail wheel sparks on tight high-speed curves & turbo boosts
 * - Wormhole portal cyan/amber warp explosions
 * - Collectible star ring capture starbursts
 * - Lap completion rainbow confetti cannon
 */
export class VFXSystem {
  public readonly points: THREE.Points;
  private readonly particles: Particle[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly speedCanvas: HTMLCanvasElement;
  private readonly speedCtx: CanvasRenderingContext2D;
  private warpFlashAlpha = 0;
  private cursor = 0;

  constructor(speedCanvas: HTMLCanvasElement) {
    this.speedCanvas = speedCanvas;
    this.speedCtx = speedCanvas.getContext('2d')!;

    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        age: 0,
        life: 1,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        color: new THREE.Color(1, 1, 1),
        gravity: 2.2,
      });
      this.positions[i * 3 + 1] = -100;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.048,
      map: this.createGlowTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  private createGlowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.85)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  private spawn(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    hexColor: number,
    life: number,
    gravity = 2.4
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.age = 0;
    p.life = life;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.color.setHex(hexColor);
    p.gravity = gravity;
  }

  public emitRailSparks(
    pos: THREE.Vector3,
    backDir: THREE.Vector3,
    colorHex: number,
    count = 3
  ): void {
    for (let i = 0; i < count; i++) {
      const vel = backDir
        .clone()
        .multiplyScalar(0.6 + Math.random() * 0.9)
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 0.6,
            0.25 + Math.random() * 0.5,
            (Math.random() - 0.5) * 0.6
          )
        );
      this.spawn(pos, vel, colorHex, 0.28 + Math.random() * 0.25, 2.6);
    }
  }

  public emitBoostBurst(pos: THREE.Vector3): void {
    const palette = [0xff7b00, 0xffd000, 0x00f0ff];
    for (let i = 0; i < 28; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 1.9,
        (Math.random() - 0.2) * 1.6,
        (Math.random() - 0.5) * 1.9
      );
      this.spawn(pos, vel, palette[i % palette.length], 0.45 + Math.random() * 0.35, 1.8);
    }
  }

  public emitPortalWarp(inPos: THREE.Vector3, outPos: THREE.Vector3): void {
    this.warpFlashAlpha = 0.85;
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2;
      const spd = 0.7 + Math.random() * 1.4;
      const vel = new THREE.Vector3(
        Math.cos(ang) * spd,
        (Math.random() - 0.5) * 1.2,
        Math.sin(ang) * spd
      );
      this.spawn(inPos, vel, 0x00f5d4, 0.55 + Math.random() * 0.3, 0.4);
      this.spawn(outPos, vel.clone().multiplyScalar(1.2), 0xffb703, 0.6 + Math.random() * 0.3, 0.4);
    }
  }

  public emitRingBurst(pos: THREE.Vector3): void {
    const palette = [0xffd166, 0x00f5d4, 0xffffff, 0x22ff66];
    for (let i = 0; i < 34; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 2.1,
        (Math.random() - 0.3) * 2.1,
        (Math.random() - 0.5) * 2.1
      );
      this.spawn(pos, vel, palette[i % palette.length], 0.55 + Math.random() * 0.4, 1.4);
    }
  }

  public emitConfetti(pos: THREE.Vector3): void {
    const confettiColors = [0x00f0ff, 0x22ff66, 0xffd166, 0xff595e, 0xff9f1c, 0xffffff];
    for (let i = 0; i < 65; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 2.2,
        1.1 + Math.random() * 1.7,
        (Math.random() - 0.5) * 2.2
      );
      this.spawn(
        pos,
        vel,
        confettiColors[i % confettiColors.length],
        1.1 + Math.random() * 0.7,
        1.65
      );
    }
  }

  public update(
    dt: number,
    elapsed: number,
    isFirstPerson: boolean,
    speed: number
  ): void {
    const safeDt = Math.min(dt, 0.05);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.age += safeDt;
      if (p.age >= p.life) {
        p.active = false;
        this.positions[i * 3 + 1] = -100;
        continue;
      }

      p.vel.y -= p.gravity * safeDt;
      p.pos.addScaledVector(p.vel, safeDt);

      const fade = 1 - p.age / p.life;
      const idx = i * 3;
      this.positions[idx] = p.pos.x;
      this.positions[idx + 1] = p.pos.y;
      this.positions[idx + 2] = p.pos.z;

      this.colors[idx] = p.color.r * fade;
      this.colors[idx + 1] = p.color.g * fade;
      this.colors[idx + 2] = p.color.b * fade;
    }

    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    this.drawScreenOverlay(safeDt, elapsed, isFirstPerson, speed);
  }

  private drawScreenOverlay(
    dt: number,
    elapsed: number,
    isFirstPerson: boolean,
    speed: number
  ): void {
    const w = this.speedCanvas.width;
    const h = this.speedCanvas.height;
    const ctx = this.speedCtx;
    ctx.clearRect(0, 0, w, h);

    // Portal warp radial flash
    if (this.warpFlashAlpha > 0.01) {
      this.warpFlashAlpha = Math.max(0, this.warpFlashAlpha - dt * 2.2);
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.08, w * 0.5, h * 0.5, w * 0.65);
      grad.addColorStop(0, `rgba(0, 245, 212, ${this.warpFlashAlpha * 0.15})`);
      grad.addColorStop(0.6, `rgba(0, 224, 255, ${this.warpFlashAlpha * 0.35})`);
      grad.addColorStop(1, `rgba(255, 183, 3, ${this.warpFlashAlpha * 0.55})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Crisp radial anime/thrill speed lines in First-Person Ride Mode!
    if (isFirstPerson && speed > 1.85) {
      const intensity = THREE.MathUtils.clamp((speed - 1.85) / 2.2, 0, 1);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const outerR = Math.hypot(cx, cy);
      const lineCount = 34;

      ctx.save();
      ctx.strokeStyle = `rgba(180, 248, 255, ${intensity * 0.38})`;
      ctx.lineWidth = 2;

      for (let i = 0; i < lineCount; i++) {
        const angle = (i / lineCount) * Math.PI * 2 + Math.sin(elapsed * 2 + i) * 0.03;
        const pulse = (Math.sin(elapsed * 22 + i * 3.1) + 1) * 0.5;
        const innerR = outerR * (0.56 + pulse * 0.18 - intensity * 0.12);

        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
        ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
