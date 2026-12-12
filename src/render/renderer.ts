/**
 * Criação do renderer e da câmera, com ajuste de qualidade e redimensionamento.
 * Nada aqui aloca por quadro: os objetos são montados uma vez.
 */
import * as THREE from 'three';
import type { QualityPreset } from '../core/device';
import { ptBR } from '../i18n/pt-BR';

export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  private quality: QualityPreset;

  constructor(canvas: HTMLCanvasElement, quality: QualityPreset) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality.antialias,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = quality.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xcfeaff, 60, 190);

    this.camera = new THREE.PerspectiveCamera(58, 1, 0.1, 600);
    this.camera.position.set(8, 8, 12);
    this.camera.lookAt(0, 0, 0);

    this.applyQuality(quality);
    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', this.resize);
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  applyQuality(quality: QualityPreset): void {
    this.quality = quality;
    // Celular: nunca acima de 1.5 de pixelRatio para não derreter a GPU.
    const ratio = Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio);
    this.renderer.setPixelRatio(ratio);
    this.renderer.shadowMap.enabled = quality.shadowsEnabled;
    this.scene.traverse((obj) => {
      const light = obj as THREE.DirectionalLight;
      if (light.isDirectionalLight && light.shadow) {
        if (light.shadow.mapSize.width !== quality.shadowMapSize) {
          light.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
          light.shadow.map?.dispose();
          light.shadow.map = null;
        }
      }
    });
    this.resize();
  }

  resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  };

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  get drawCalls(): number {
    return this.renderer.info.render.calls;
  }

  get qualityLevel(): string {
    return this.quality.level;
  }

  /** Mensagem de erro amigável caso o WebGL não esteja disponível. */
  static isSupported(): boolean {
    try {
      const canvas = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
    } catch {
      return false;
    }
  }

  static errorMessage(): string {
    return ptBR.loadingScreen.webglError;
  }
}
