import * as THREE from 'three';
import { SamplePoint, THEMES, ThemeId } from '../types';
import { TrackSystem } from './TrackSystem';

interface RiderRig {
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  head: THREE.Object3D;
  phase: number;
}

const CAR_COUNT = 3;
const CAR_SPACING = 0.165; // Arc distance between coupled coaster cars

/**
 * 3-car articulated roller coaster train with sleek aerodynamic lead nose,
 * glowing LED headlights & neon side strips, safety lap bars, and 6 animated
 * low-poly riders who throw their arms up during drops, boosts & loops!
 */
export class CoasterTrain {
  public readonly group = new THREE.Group();
  public readonly cars: THREE.Group[] = [];
  private readonly riders: RiderRig[] = [];
  private readonly bodyMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly accentMaterials: THREE.MeshStandardMaterial[] = [];
  private headlight: THREE.SpotLight | null = null;
  private headlightTarget = new THREE.Object3D();
  private rotMatrix = new THREE.Matrix4();

  constructor() {
    this.group.name = 'CoasterTrain';
    this.buildCars();
  }

  private buildCars(): void {
    const palette = THEMES['neon-mr'];
    const riderColors = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0xff924c, 0x2ec4b6];

    const bodyMat = new THREE.MeshStandardMaterial({
      color: palette.carBody,
      roughness: 0.25,
      metalness: 0.65,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: palette.carAccent,
      emissive: palette.carAccent,
      emissiveIntensity: 1.15,
      roughness: 0.2,
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x1e2530,
      roughness: 0.4,
      metalness: 0.7,
    });
    const seatMat = new THREE.MeshStandardMaterial({
      color: 0x2a3240,
      roughness: 0.85,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xffd1a9,
      roughness: 0.65,
    });

    this.bodyMaterials.push(bodyMat);
    this.accentMaterials.push(accentMat);

    for (let i = 0; i < CAR_COUNT; i++) {
      const car = new THREE.Group();
      const isLead = i === 0;

      // Main sculpted hull
      const chassis = new THREE.Mesh(
        new THREE.BoxGeometry(0.112, 0.044, isLead ? 0.142 : 0.132),
        bodyMat
      );
      chassis.position.set(0, 0.038, 0);
      chassis.castShadow = true;
      car.add(chassis);

      // Sleek tapered nose cone on lead car (visible in First-Person Ride Mode!)
      if (isLead) {
        const nose = new THREE.Mesh(
          new THREE.BoxGeometry(0.098, 0.036, 0.045),
          bodyMat
        );
        nose.position.set(0, 0.034, 0.082);
        nose.rotation.x = 0.22;
        car.add(nose);

        // Dual bright LED headlights
        const lampMat = new THREE.MeshBasicMaterial({ color: 0xecfeff });
        for (const lx of [-0.034, 0.034]) {
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 10), lampMat);
          lamp.position.set(lx, 0.042, 0.102);
          car.add(lamp);
        }

        // Front safety lap bar (gives awesome tangible cockpit anchor in 1st-person ride!)
        const lapBar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.0055, 0.0055, 0.095, 10),
          darkMetal
        );
        lapBar.rotation.z = Math.PI / 2;
        lapBar.position.set(0, 0.072, 0.052);
        car.add(lapBar);

        // Dynamic forward headlight beam
        this.headlight = new THREE.SpotLight(0xc2f5ff, 1.35, 3.2, Math.PI * 0.26, 0.55, 1.4);
        this.headlight.position.set(0, 0.055, 0.11);
        this.headlightTarget.position.set(0, 0.01, 0.95);
        car.add(this.headlight);
        car.add(this.headlightTarget);
        this.headlight.target = this.headlightTarget;
      }

      // Glowing neon side accent trim stripes
      for (const sx of [-0.058, 0.058]) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.006, 0.01, 0.128),
          accentMat
        );
        stripe.position.set(sx, 0.046, 0);
        car.add(stripe);
      }

      // Seat backrest
      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.055, 0.018), seatMat);
      seatBack.position.set(0, 0.074, -0.052);
      seatBack.rotation.x = -0.14;
      car.add(seatBack);

      // Bogie wheels hugging the left & right rails
      const wheelGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.012, 10);
      wheelGeo.rotateZ(Math.PI / 2);
      for (const wx of [-0.046, 0.046]) {
        for (const wz of [-0.042, 0.042]) {
          const wheel = new THREE.Mesh(wheelGeo, darkMetal);
          wheel.position.set(wx, 0.014, wz);
          car.add(wheel);
        }
      }

      // Two adorable tiny low-poly riders side-by-side!
      for (let r = 0; r < 2; r++) {
        const rx = r === 0 ? -0.026 : 0.026;
        const shirtMat = new THREE.MeshStandardMaterial({
          color: riderColors[(i * 2 + r) % riderColors.length],
          roughness: 0.55,
        });

        const riderGroup = new THREE.Group();
        riderGroup.position.set(rx, 0.058, -0.016);

        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.038, 0.022), shirtMat);
        torso.position.y = 0.019;
        riderGroup.add(torso);

        const head = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), skinMat);
        head.position.y = 0.048;
        riderGroup.add(head);

        // Articulated arms pivoted at shoulders
        const armGeo = new THREE.BoxGeometry(0.009, 0.032, 0.009);
        armGeo.translate(0, 0.014, 0);

        const leftArm = new THREE.Mesh(armGeo, shirtMat);
        leftArm.position.set(-0.017, 0.034, 0.004);
        riderGroup.add(leftArm);

        const rightArm = new THREE.Mesh(armGeo, shirtMat);
        rightArm.position.set(0.017, 0.034, 0.004);
        riderGroup.add(rightArm);

        car.add(riderGroup);
        this.riders.push({
          leftArm,
          rightArm,
          head,
          phase: i * 1.1 + r * 1.9,
        });
      }

      this.cars.push(car);
      this.group.add(car);
    }
  }

  public setTheme(themeId: ThemeId): void {
    const palette = THEMES[themeId];
    for (const m of this.bodyMaterials) {
      m.color.setHex(palette.carBody);
    }
    for (const m of this.accentMaterials) {
      m.color.setHex(palette.carAccent);
      m.emissive.setHex(palette.carAccent);
    }
  }

  /** Hide lead riders in First-Person Ride Mode so the rider sits cleanly in the front seat! */
  public setFirstPersonMode(active: boolean): void {
    if (this.cars.length === 0) return;
    // Lead car's two riders are the last 2 children of car 0
    const leadCar = this.cars[0];
    const len = leadCar.children.length;
    if (len >= 2) {
      leadCar.children[len - 1].visible = !active;
      leadCar.children[len - 2].visible = !active;
    }
  }

  /** Positions all 3 articulated cars along the spline and animates the tiny cheering riders */
  public update(
    track: TrackSystem,
    leadDistance: number,
    speed: number,
    verticalG: number,
    elapsed: number
  ): SamplePoint {
    const leadSample = track.getSampleAtDistance(leadDistance);

    for (let i = 0; i < this.cars.length; i++) {
      const carDist = leadDistance - i * CAR_SPACING;
      const sample = track.getSampleAtDistance(carDist);
      const car = this.cars[i];

      this.rotMatrix.makeBasis(sample.binormal, sample.normal, sample.tangent);
      car.position.copy(sample.position);
      car.quaternion.setFromRotationMatrix(this.rotMatrix);
    }

    // Animate tiny riders throwing their hands UP in the air on drops, airtime, and high speed!
    const excitement = THREE.MathUtils.clamp(
      (speed - 1.3) * 0.55 + (leadSample.tangent.y < -0.25 ? 0.65 : 0) + (verticalG < 0.7 ? 0.5 : 0),
      0,
      1
    );

    for (const r of this.riders) {
      // Arms down (resting on lap bar) -> straight UP waving wildly!
      const targetRaise = THREE.MathUtils.lerp(2.45, 0.18, excitement);
      const wave = Math.sin(elapsed * (6 + excitement * 9) + r.phase) * (0.08 + excitement * 0.28);
      r.leftArm.rotation.x = targetRaise;
      r.rightArm.rotation.x = targetRaise;
      r.leftArm.rotation.z = 0.25 + wave;
      r.rightArm.rotation.z = -0.25 - wave;
      r.head.rotation.y = Math.sin(elapsed * 3.5 + r.phase) * 0.22;
    }

    return leadSample;
  }

  public getLeadCarWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    if (this.cars.length > 0) {
      this.cars[0].getWorldPosition(out);
    }
    return out;
  }
}
