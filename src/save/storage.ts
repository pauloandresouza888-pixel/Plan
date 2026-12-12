/**
 * Persistência em localStorage.
 *
 * Nesta rodada guardamos apenas: configurações (qualidade gráfica, teclas,
 * painel de debug) e o dinheiro inicial. O estado das máquinas NÃO é salvo —
 * o canteiro é reiniciável de propósito nesta etapa (ver ROADMAP).
 */
import { defaultQualitySetting, isMobileDevice, type QualitySetting } from '../core/device';
import { normalizeBindings, type Bindings } from '../input/bindings';

const STORAGE_KEY = 'obra-torta.save.v1';

export interface SaveData {
  version: 1;
  money: number;
  settings: {
    /** 'auto' segue o aparelho (celular = baixa). */
    quality: QualitySetting;
    bindings: Bindings;
    debug: boolean;
  };
}

export function defaultSave(): SaveData {
  const mobile = isMobileDevice();
  return {
    version: 1,
    money: 5000,
    settings: {
      quality: defaultQualitySetting(mobile),
      bindings: normalizeBindings(null),
      debug: false,
    },
  };
}

function isQualitySetting(value: unknown): value is QualitySetting {
  return value === 'auto' || value === 'low' || value === 'medium' || value === 'high';
}

export class SaveStore {
  private data: SaveData;

  constructor() {
    this.data = this.read();
  }

  get current(): SaveData {
    return this.data;
  }

  private read(): SaveData {
    const fallback = defaultSave();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const settings = (parsed.settings ?? {}) as Partial<SaveData['settings']>;
      return {
        version: 1,
        money: typeof parsed.money === 'number' && Number.isFinite(parsed.money) ? parsed.money : fallback.money,
        settings: {
          quality: isQualitySetting(settings.quality) ? settings.quality : fallback.settings.quality,
          bindings: normalizeBindings(settings.bindings),
          debug: settings.debug === true,
        },
      };
    } catch {
      // Modo privado / storage bloqueado: joga sem salvar, sem quebrar.
      return fallback;
    }
  }

  write(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      /* sem persistência disponível */
    }
  }

  setQuality(quality: QualitySetting): void {
    this.data.settings.quality = quality;
    this.write();
  }

  setBindings(bindings: Bindings): void {
    this.data.settings.bindings = bindings;
    this.write();
  }

  setDebug(debug: boolean): void {
    this.data.settings.debug = debug;
    this.write();
  }

  setMoney(money: number): void {
    this.data.money = money;
    this.write();
  }

  reset(): void {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* sem persistência disponível */
    }
    this.data = defaultSave();
  }
}
