/**
 * Detecção de dispositivo e presets de qualidade.
 *
 * O preset "low" é obrigatório no celular: pixelRatio <= 1.5, sombra de 512/1024
 * e menos objetos no canteiro. Desktop começa em "medium".
 */
export type QualityLevel = 'low' | 'medium' | 'high';
export type QualitySetting = 'auto' | QualityLevel;

export interface QualityPreset {
  readonly level: QualityLevel;
  readonly maxPixelRatio: number;
  readonly shadowMapSize: number;
  readonly shadowsEnabled: boolean;
  readonly cloudCount: number;
  readonly rockCount: number;
  readonly terrainCells: number;
  readonly antialias: boolean;
  /** Quantos passos de física podem ser simulados no mesmo quadro. */
  readonly maxSubSteps: number;
}

const PRESETS: Record<QualityLevel, QualityPreset> = {
  low: {
    level: 'low',
    maxPixelRatio: 1.5,
    shadowMapSize: 512,
    shadowsEnabled: true,
    cloudCount: 6,
    rockCount: 8,
    terrainCells: 32,
    antialias: false,
    maxSubSteps: 3,
  },
  medium: {
    level: 'medium',
    maxPixelRatio: 2,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    cloudCount: 10,
    rockCount: 12,
    terrainCells: 48,
    antialias: true,
    maxSubSteps: 5,
  },
  high: {
    level: 'high',
    maxPixelRatio: 2,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    cloudCount: 14,
    rockCount: 16,
    terrainCells: 64,
    antialias: true,
    maxSubSteps: 5,
  },
};

/** Detecta celular/tablet sem depender de user-agent frágil. */
export function isMobileDevice(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  if (nav.userAgentData?.mobile === true) return true;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const touch = navigator.maxTouchPoints > 1;
  const smallScreen = Math.min(window.screen.width, window.screen.height) <= 900;
  const ua = navigator.userAgent.toLowerCase();
  const uaMobile = /android|iphone|ipad|ipod|mobile|opera mini|iemobile/.test(ua);
  return uaMobile || (coarse && touch && smallScreen);
}

export function resolveQuality(setting: QualitySetting, mobile: boolean): QualityPreset {
  if (setting === 'auto') return mobile ? PRESETS.low : PRESETS.medium;
  return PRESETS[setting];
}

/** Qualidade inicial de acordo com o aparelho (usada quando não há save). */
export function defaultQualitySetting(mobile: boolean): QualitySetting {
  return mobile ? 'low' : 'medium';
}

export function qualityLabel(level: QualityLevel): string {
  return level === 'low' ? 'baixa' : level === 'medium' ? 'média' : 'alta';
}
