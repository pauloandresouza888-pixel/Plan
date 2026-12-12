/**
 * Estado do jogo separado da renderização.
 *
 * Nada aqui conhece Three.js. A ideia é que, numa versão multiplayer, este
 * objeto possa ser serializado e sincronizado entre clientes: os módulos de
 * render apenas leem este estado (e a posição dos corpos físicos) para desenhar.
 */
export type MachineId = 'truck' | 'excavator';

export interface EngineState {
  ignition: boolean;
  running: boolean;
  /** 0..1 */
  fuel: number;
  /** 0..1 */
  hydraulicPressure: number;
  /** Consumo acumulado em litros (apenas informativo). */
  fuelUsedLiters: number;
}

export interface BrokenJointState {
  partId: string;
  effort: number;
  limit: number;
  at: number;
}

export interface MachineState {
  id: MachineId;
  engine: EngineState;
  brokenJoints: BrokenJointState[];
}

export interface GameStateSnapshot {
  version: 1;
  money: number;
  activeMachine: MachineId;
  machines: Record<MachineId, MachineState>;
  seed: number;
}

const STARTING_MONEY = 5000;
const TANK_LITERS = 120;

export function createEngineState(): EngineState {
  return {
    ignition: false,
    running: false,
    fuel: 1,
    hydraulicPressure: 0,
    fuelUsedLiters: 0,
  };
}

export function createMachineState(id: MachineId): MachineState {
  return { id, engine: createEngineState(), brokenJoints: [] };
}

export class GameState {
  money: number;
  activeMachine: MachineId;
  readonly machines: Record<MachineId, MachineState>;
  readonly seed: number;
  readonly tankLiters = TANK_LITERS;

  constructor(seed: number, money = STARTING_MONEY) {
    this.seed = seed;
    this.money = money;
    this.activeMachine = 'truck';
    this.machines = {
      truck: createMachineState('truck'),
      excavator: createMachineState('excavator'),
    };
  }

  get active(): MachineState {
    return this.machines[this.activeMachine];
  }

  /** Instantâneo serializável (usado por save e, no futuro, pela rede). */
  toSnapshot(): GameStateSnapshot {
    return {
      version: 1,
      money: this.money,
      activeMachine: this.activeMachine,
      seed: this.seed,
      machines: {
        truck: {
          id: 'truck',
          engine: { ...this.machines.truck.engine },
          brokenJoints: this.machines.truck.brokenJoints.map((b) => ({ ...b })),
        },
        excavator: {
          id: 'excavator',
          engine: { ...this.machines.excavator.engine },
          brokenJoints: this.machines.excavator.brokenJoints.map((b) => ({ ...b })),
        },
      },
    };
  }
}
