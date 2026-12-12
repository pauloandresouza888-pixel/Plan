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
   * Reação do corte (N·s por m³ de terra removida): a terra que sai da frente
   * dos dentes **empurra a concha de volta**. Sem isso a máquina não sentia a
   * terra — ara a terra como se fosse isopor e não balançava. O impulso é
   * aplicado no meio da borda de corte, contra o sentido da varredura.
   */
  readonly digResistance: number;
  /** Teto da reação de corte (N), para não travar a máquina no chão duro. */
  readonly digResistanceMax: number;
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
   * Fator aplicado ao raio do grão no colisor. **Vigente: 1** — o grão não tem
   * raio "de desenho" e "de colisão": `grainRadiusMin/Max` já são o raio físico,
   * e o mesmo número define desenho, colisor, volume e massa. Antes havia três
   * raios diferentes (0,15–0,19 / 0,72× / 0,38×) e o corpo ocupava 37 % do
   * volume que declarava — a concha aceitava 1,6 m³ num caixote de 0,6 m³.
   */
  readonly grainColliderScale: number;
  readonly clodColliderScale: number;
  /**
   * Fator aplicado ao raio do grão no desenho. **Vigente: 1** — o que se vê é
   * exatamente o que colide e o que pesa.
   */
  readonly grainVisualScale: number;
  readonly clodVisualScale: number;
  /**
   * Trava a rotação dos grãos. Uma esfera não tem orientação visível: girar é
   * trabalho puro para o solver. Travar três graus de liberdade por grão é o
   * corte de custo mais barato que existe aqui.
   */
  readonly lockGrainRotation: boolean;
  /**
   * Iterações do solver de física (padrão do Rapier é 4). Com terra de
   * 1.800 kg/m³, 3 iterações deixavam os grãos se penetrarem (a concha aceitava
   * 8× o próprio volume): 8 iterações resolvem o contato antes do próximo passo.
   */
  readonly solverIterations: number;
  /** Densidade da terra (kg/m³) — dá massa às partículas. */
  readonly grainDensity: number;
  readonly friction: number;
  readonly restitution: number;
  readonly linearDamping: number;
  readonly angularDamping: number;
  /** Freio de giro de partícula rolando devagar no chão (1/s). */
  readonly rollingResistance: number;
  /** Velocidade (m/s) abaixo da qual a partícula conta como "rolando no chão". */
  readonly rollingSpeed: number;
  /**
   * Coesão entre grãos vizinhos (0..1): fração da velocidade de **separação**
   * anulada a cada passo entre dois grãos encostados e lentos.
   *
   * Areia seca sem coesão nenhuma tem repouso em ~30–35°, mas aqui o grão é
   * esfera lisa e o monte parava em 22°. Aumentar o atrito global já foi
   * tentado e **quebrava o despejo** (grão colava na concha), então a coesão é
   * aplicada só onde a terra está empilhada: fora das máquinas e em grão lento.
   */
  readonly cohesion: number;
  /** Alcance do vínculo, em múltiplos da soma dos raios (1 = só encostado). */
  readonly cohesionRange: number;
  /** Acima desta velocidade relativa (m/s) o vínculo não age (é queda/fluxo). */
  readonly cohesionSpeed: number;
  /** Fração do volume escavado que sai como torrão (0..1). */
  readonly clodFraction: number;
  /**
   * Fração do material cortado que nasce **no dente**, voando para a concha
   * (0..1). O resto já nasce dentro da concha. Sem isso a terra aparece dentro
   * da pá sem trajeto nenhum.
   */
  readonly digFlyShare: number;
  /** Volume máximo de um torrão (m³). Acima disso sai mais de um torrão. */
  readonly clodMaxVolume: number;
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
  digResistance: 22000,
  digResistanceMax: 26000,
  cutRadius: 0.24,
  maxCutCellsPerStep: 10,
  maxDirtyChunks: 10,

  // Raio físico do grão (m): desenho, colisor, massa e volume usam este mesmo
  // número. 0,108–0,137 m = 22–27 cm de diâmetro, um pouco menos que uma célula
  // de voxel (0,25 m) — é o tamanho de torrão que a concha pode carregar sem
  // virar bloco.
  grainRadiusMin: 0.108,
  grainRadiusMax: 0.137,
  grainColliderScale: 1,
  clodColliderScale: 1,
  /** Mesmo fator do colisor: o que se vê é exatamente o que colide e pesa. */
  grainVisualScale: 1,
  clodVisualScale: 1,
  lockGrainRotation: true,
  solverIterations: 6,
  /**
   * Densidade da terra **representada** (kg/m³). A massa de cada corpo sai
   * deste número vezes o volume que ele representa — não o volume do colisor.
   * Antes a massa saía do colisor (0,72³ = 37 % do volume), e a terra pesava
   * como isopor: 560 kg/m³ efetivos. 1.800 kg/m³ é terra argilosa compactada,
   * dentro da faixa pedida (1.600–2.000).
   */
  grainDensity: 1800,
  /**
   * Atrito da terra solta. Era 0,95: alto o bastante para a pilha ficar em
   * blocos e não escorrer da concha. A terra usa a regra de combinação
   * **mínimo** contra o chão (1,1), então este número vale também no contato
   * com o terreno.
   *
   * **0,6 = tan(31°)**: é o coeficiente de atrito interno de terra solta
   * (areia grossa/terra de obra fica entre 30° e 35° de ângulo de repouso).
   * Com 0,35 o monte de 2 m³ ficava em 8–20° na bancada; com 0,6 a mediana sobe
   * para ~20° e a altura do monte passa de 0,50 para 0,75 m, que é o que a foto
   * mostra. Testado também 0,5 e 0,7: 0,7 não melhora o ângulo e deixa a terra
   * mais "pegajosa" na concha.
   */
  friction: 0.35,
  restitution: 0,
  /** Amortecimento baixo: a terra precisa escorrer, não boiar. */
  linearDamping: 0.12,
  /** Amortecimento em voo: a terra precisa escorrer, não boiar. */
  angularDamping: 0.5,
  /**
   * Resistência ao rolamento (1/s): o Rapier não tem coeficiente de rolamento,
   * e grão esférico rola como bola de gude — é o que deixava o monte raso.
   * Este freio de giro só age em partícula **lenta e fora das máquinas**: quem
   * está na concha ou caindo continua solto. Medido: ver seção 3f do relatório.
   */
  rollingResistance: 6,
  /** Abaixo desta velocidade (m/s) a partícula conta como "rolando no chão" (m/s). */
  rollingSpeed: 0.8,
  cohesion: 0.85,
  cohesionRange: 1.22,
  cohesionSpeed: 1.1,

  /** Fração de torrões no material escavado (o resto é terra fina). */
  clodFraction: 0.45,
  digFlyShare: 0.15,
  /**
   * Torrões pequenos e coesos: no máximo 0,0045 m³ (≈ 20 cm de diâmetro
   * equivalente, somando 3–4 esferas). Antes o teto era 0,03 m³ e o medido na
   * bancada chegava a 0,0084 m³ (25 cm) — o que parecia bloco.
   */
  clodMaxVolume: 0.0045,
  clodSpheresMin: 3,
  clodSpheresMax: 4,
  clodMinVolume: 0.003,
  /** Variação de velocidade que desfaz o torrão: 1,5 m/s quebra no impacto. */
  clodBreakSpeed: 1.5,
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
