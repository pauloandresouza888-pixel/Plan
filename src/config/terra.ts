/**
 * Parâmetros da terra escavável (Etapa 2).
 *
 * Fonte única de verdade dos números da terra: resolução dos voxels, orçamento
 * de partículas por preset, taxa de escavação, fração de torrões e tempos de
 * assentamento. Mexer aqui muda o comportamento do jogo e dos testes.
 *
 * Unidades: metros, segundos, m³, kg.
 */
import type { QualityLevel } from '../core/device';

export interface SoilConfig {
  /** Liga/desliga a terra escavável. Desligado, o terreno volta ao heightfield. */
  readonly enabled: boolean;
  /** Lado da célula (voxel) em metros. */
  readonly cellSize: number;
  /** Lado da área escavável, centrada na origem, em metros. */
  readonly areaSize: number;
  /** Base do volume de terra (y mínimo), em metros. */
  readonly originY: number;
  /** Altura do volume de terra em células (originY + depthCells*cellSize = topo). */
  readonly depthCells: number;
  /** Lado do chunk em células (16 = 16 x 16 x 16). */
  readonly chunkCells: number;
  /** Fração de preenchimento a partir da qual a célula conta como sólida. */
  readonly solidThreshold: number;
  /** Quantos chunks podem ser reconstruídos por quadro, por preset. */
  readonly maxRebuilds: Readonly<Record<QualityLevel, number>>;
  /** Tempo máximo por quadro gasto reconstruindo chunks (ms), por preset. */
  readonly maxRebuildMs: Readonly<Record<QualityLevel, number>>;
  /** Orçamento de partículas ativas (grãos + torrões) por preset. */
  readonly budget: Readonly<Record<QualityLevel, number>>;
  /** Piso do orçamento quando a redução automática entra em ação. */
  readonly minBudget: number;
  /** FPS abaixo do qual o orçamento é reduzido automaticamente. */
  readonly autoTuneFps: number;
  /**
   * Custo de física (ms por quadro) acima do qual o orçamento de partículas já
   * é reduzido, mesmo com FPS bom. Medido na bancada: ~7 µs por partícula
   * ativa, então 8 ms é o teto que ainda deixa 60 Hz com folga para o desenho.
   */
  readonly maxStepMs: number;
  /** Volume escavado por segundo, em m³/s. */
  readonly digRate: number;
  /** Recuo das paredes da concha na hora de escavar (m). */
  readonly bucketMargin: number;
  /**
   * Raio da faixa de corte em volta da **trajetória dos dentes** (m). O corte
   * segue os pontos da borda de corte transformados pela pose real da concha,
   * de um passo para o outro; esta faixa é a espessura de material que a borda
   * quebra ao se deslocar. 0,20 m cobre uma célula (0,25 m) com a folga
   * necessária para a casca não encostar em terra intacta.
   */
  readonly cutRadius: number;
  /**
   * Máximo de células removidas por passo. O corte é servido em pequenas
   * porções para o colisor local ser reconstruído entre elas; sem esse teto o
   * terreno já removido continuaria bloqueando a concha até a reconstrução.
   */
  readonly maxCutCellsPerStep: number;
  /**
   * Se a fila de chunks sujos passar disto, o corte **para** (a concha espera o
   * colisor ser reconstruído) em vez de deixar colisão e visual divergirem.
   */
  readonly maxDirtyChunks: number;
  /** Raio mínimo/máximo dos grãos (m) — é o raio *representado* (volume). */
  readonly grainRadiusMin: number;
  readonly grainRadiusMax: number;
  /**
   * Fração do raio usada no colisor esférico do grão.
   *
   * Cada grão representa um volume de terra (esfera de raio cheio), mas o
   * colisor é menor. Sem isso o conjunto tenta empacotar a 100% — esferas só
   * empacotam a ~64% — e as partículas ficam em interpenetração permanente: o
   * solver gasta o quadro inteiro empurrando-as e a pilha treme. Com 0,72 o
   * empacotamento fica em ~37% e a terra assenta como areia de verdade.
   */
  readonly grainColliderScale: number;
  readonly clodColliderScale: number;
  /**
   * Fração do raio **representado** usada no desenho do grão/torrão. O corpo
   * continua representando o mesmo volume (massa e conservação intactas); só a
   * bola desenhada é menor que o volume que carrega.
   *
   * Atenção às três escalas, que NÃO são a mesma coisa (medido em Node):
   * r representado 0,15–0,19 m · colisor 0,72·r = 0,108–0,137 m ·
   * desenho 0,38·r = 0,057–0,072 m. Ou seja, o desenho é **menor** que o
   * colisor (0,38 < 0,72), não maior. Consequência: o monte físico é mais
   * denso do que aparenta e há vãos entre as bolas desenhadas.
   */
  readonly grainVisualScale: number;
  readonly clodVisualScale: number;
  /**
   * Trava a rotação dos grãos. Uma esfera não tem orientação visível: girar é
   * trabalho puro para o solver. Travar três graus de liberdade por grão é o
   * corte de custo mais barato que existe aqui.
   */
  readonly lockGrainRotation: boolean;
  /** Iterações do solver de física (padrão do Rapier é 4). */
  readonly solverIterations: number;
  /** Densidade da terra (kg/m³) — dá massa às partículas. */
  readonly grainDensity: number;
  readonly friction: number;
  readonly restitution: number;
  readonly linearDamping: number;
  readonly angularDamping: number;
  /** Fração do volume escavado que sai como torrão (0..1). */
  readonly clodFraction: number;
  /** Quantidade de esferas por torrão. */
  readonly clodSpheresMin: number;
  readonly clodSpheresMax: number;
  /** Volume mínimo para formar um torrão (m³). */
  readonly clodMinVolume: number;
  /** Variação de velocidade por passo que quebra o torrão (m/s). */
  readonly clodBreakSpeed: number;
  /** Tempo parado até virar voxel (s) e velocidade considerada "parado" (m/s). */
  readonly settleTime: number;
  readonly settleSpeed: number;
  /** Conversões voxel↔partícula por quadro (teto de segurança). */
  readonly maxConversions: number;
  /** Espalhamento aleatório ao nascer a partícula (m). */
  readonly spawnJitter: number;
  /**
   * Tempo parada (s) antes de mandar o corpo dormir. Dormir é o que faz um
   * monte grande custar quase nada: o Rapier pula o corpo inteiro enquanto ele
   * dorme. O tempo de assentamento (1,5 s) continua valendo para virar voxel.
   */
  readonly sleepAfter: number;
  /**
   * Velocidade máxima de uma partícula (m/s). Um corpo que nasça sobreposto ao
   * chão é ejetado com velocidade absurda e atravessa o colisor; o teto evita
   * que a terra "desapareça" para fora do mapa.
   */
  readonly maxParticleSpeed: number;
  /** Máximo de grãos criados por quadro ao escavar (evita picos no solver). */
  readonly maxSpawnsPerStep: number;
}

export const SOIL_CONFIG: SoilConfig = {
  enabled: true,
  cellSize: 0.25,
  areaSize: 40,
  originY: -3,
  depthCells: 32,
  chunkCells: 16,
  solidThreshold: 0.5,

  maxRebuilds: { low: 2, medium: 4, high: 4 },
  maxRebuildMs: { low: 1.5, medium: 3, high: 3 },
  budget: { low: 600, medium: 1500, high: 3000 },
  minBudget: 150,
  autoTuneFps: 30,
  maxStepMs: 8,

  digRate: 0.8,
  bucketMargin: 0.05,
  cutRadius: 0.24,
  maxCutCellsPerStep: 10,
  maxDirtyChunks: 10,

  // Volume representado por grão continua no topo da faixa (menos corpos para o
  // mesmo volume). O que muda é a **aparência**: o grão físico é desenhado
  // menor que o volume que carrega (`grainVisualScale`), senão a terra parece
  // um saco de bolas de tênis. É aproximação granular documentada, não fluido.
  grainRadiusMin: 0.15,
  grainRadiusMax: 0.19,
  grainColliderScale: 0.72,
  clodColliderScale: 0.8,
  /**
   * Fração do raio representado usada no desenho do grão: 0,38 desenha uma bola
   * de 5,7–7,2 cm de raio (11–14 cm de diâmetro) a partir de um colisor de
   * 10,8–13,7 cm de raio, sem mudar massa, volume nem número de corpos.
   */
  grainVisualScale: 0.38,
  /** Fração do raio usada no desenho das esferas do torrão. */
  clodVisualScale: 0.9,
  lockGrainRotation: true,
  solverIterations: 3,
  grainDensity: 1500,
  /**
   * Atrito da terra solta. Era 0,95: alto o bastante para a pilha ficar em
   * blocos e não escorrer da concha. 0,55 acomoda e despeja como areia grossa.
   */
  friction: 0.45,
  restitution: 0.02,
  linearDamping: 0.22,
  angularDamping: 0.5,

  /** Fração de torrões no material escavado (o resto é terra fina). */
  clodFraction: 0.18,
  clodSpheresMin: 3,
  clodSpheresMax: 5,
  clodMinVolume: 0.006,
  clodBreakSpeed: 3,
  settleTime: 1.5,
  settleSpeed: 0.12,
  maxConversions: 8,
  spawnJitter: 0.07,
  sleepAfter: 0.4,
  maxParticleSpeed: 6,
  maxSpawnsPerStep: 8,
};

/** Volume de uma célula cúbica (m³). */
export const CELL_VOLUME = SOIL_CONFIG.cellSize ** 3;

/** Volume de uma esfera (m³). */
export function sphereVolume(radius: number): number {
  return (4 / 3) * Math.PI * radius ** 3;
}

/** Raio de uma esfera com o volume dado (m³). */
export function radiusForSphereVolume(volume: number): number {
  return Math.cbrt((3 * volume) / (4 * Math.PI));
}

/** Preenchimento máximo de uma célula (Uint16 normalizado). */
export const FILL_MAX = 65535;

/** Orçamento de partículas do preset. */
export function budgetFor(level: QualityLevel): number {
  return SOIL_CONFIG.budget[level];
}

/** Reconstruções de chunk permitidas por quadro no preset. */
export function rebuildsFor(level: QualityLevel): number {
  return SOIL_CONFIG.maxRebuilds[level];
}
