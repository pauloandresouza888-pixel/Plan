/**
 * Câmera orbital com zoom, "seguir máquina" e visão de cabine.
 *
 * Regras:
 * - orbitar (arrastar) solta o modo "seguir" e volta para a órbita livre;
 * - zoom por roda do mouse ou pinça;
 * - a cabine usa a posição/orientação real do corpo da máquina (física).
 * Nada é alocado por quadro: vetores e quaternions são reaproveitados.
 */
import * as THREE from 'three';
import { MathUtils } from 'three';

export type CameraMode = 'orbit' | 'follow' | 'cabin';

const MIN_RADIUS = 5;
const MAX_RADIUS = 30;
const MIN_POLAR = 0.18;
const MAX_POLAR = Math.PI / 2 - 0.06;

export class CameraRig {
  mode: CameraMode = 'orbit';
  private radius = 14;
  private targetRadius = 14;
  private azimuth = Math.PI * 0.25;
  private polar = 0.92;
  private readonly focus = new THREE.Vector3(0, 1.4, 0);
  private readonly smoothFocus = new THREE.Vector3(0, 1.4, 0);
  private readonly desired = new THREE.Vector3();

  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpVec = new THREE.Vector3();
  private readonly pitchQuat = new THREE.Quaternion();
  private readonly pitchEuler = new THREE.Euler();
  private cabinPitch = 0;
  private snapRequest = false;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  setMode(mode: CameraMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode === 'orbit') this.targetRadius = this.radius;
    if (mode !== 'cabin') this.radius = Math.max(MIN_RADIUS, this.radius);
  }

  toggleFollow(): void {
    this.setMode(this.mode === 'follow' ? 'orbit' : 'follow');
  }

  toggleCabin(): void {
    this.setMode(this.mode === 'cabin' ? 'orbit' : 'cabin');
  }

  /** Arrastar com o dedo/mouse. */
  orbit(deltaX: number, deltaY: number): void {
    if (this.mode === 'follow') this.mode = 'orbit';
    if (this.mode === 'cabin') {
      this.cabinPitch = MathUtils.clamp(this.cabinPitch - deltaY * 0.0025, -0.55, 0.45);
      return;
    }
    this.azimuth -= deltaX * 0.006;
    this.polar = MathUtils.clamp(this.polar - deltaY * 0.005, MIN_POLAR, MAX_POLAR);
  }

  /** Roda do mouse / pinça. delta > 0 aproxima. */
  zoom(delta: number): void {
    const factor = Math.exp(-delta * 0.0012);
    this.targetRadius = MathUtils.clamp(this.targetRadius * factor, MIN_RADIUS, MAX_RADIUS);
  }

  /** Pula direto para o alvo no próximo update (usado ao trocar de máquina). */
  snap(): void {
    this.snapRequest = true;
  }

  /** Atualiza alvo e posição. Chamado a cada quadro (não a cada passo). */
  update(dt: number, focus: THREE.Vector3, cabinPos: THREE.Vector3, cabinQuat: THREE.Quaternion): void {
    const snap = this.snapRequest;
    this.snapRequest = false;
    const lerp = snap ? 1 : 1 - Math.exp(-dt * (this.mode === 'orbit' ? 6 : 8));
    this.focus.copy(focus);
    this.smoothFocus.lerp(this.focus, lerp);
    this.radius += (this.targetRadius - this.radius) * (1 - Math.exp(-dt * 8));

    if (this.mode === 'cabin') {
      this.camera.position.copy(cabinPos);
      this.tmpQuat.copy(cabinQuat);
      if (this.cabinPitch !== 0) {
        this.pitchEuler.set(this.cabinPitch, 0, 0);
        this.pitchQuat.setFromEuler(this.pitchEuler);
        this.tmpQuat.multiply(this.pitchQuat);
      }
      this.camera.quaternion.copy(this.tmpQuat);
      return;
    }

    const sinPolar = Math.sin(this.polar);
    this.desired.set(
      this.smoothFocus.x + this.radius * sinPolar * Math.sin(this.azimuth),
      this.smoothFocus.y + this.radius * Math.cos(this.polar),
      this.smoothFocus.z + this.radius * sinPolar * Math.cos(this.azimuth),
    );
    this.camera.position.lerp(this.desired, snap ? 1 : this.mode === 'follow' ? 0.25 : 0.4);
    this.tmpVec.copy(this.smoothFocus);
    this.camera.lookAt(this.tmpVec);
  }

  get distance(): number {
    return this.radius;
  }
}
