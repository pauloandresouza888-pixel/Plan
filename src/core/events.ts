/**
 * Barramento de eventos do jogo. Serve para separar a simulação (que só emite
 * fatos) da interface (que decide como mostrar). Também é o ponto natural para
 * plugar um cliente de rede no futuro: basta assinar os eventos.
 */
export interface GameEventMap {
  jointBroken: { machineId: string; partId: string; partLabel: string; effort: number; limit: number };
  jointWarning: { machineId: string; partId: string; partLabel: string };
  engineStarted: { machineId: string };
  engineStopped: { machineId: string; reason: 'ignition' | 'noFuel' };
  fuelEmpty: { machineId: string };
  machineSwitched: { machineId: string };
  machineTowed: { machineId: string };
  worldReset: Record<string, never>;
}

type Handler<K extends keyof GameEventMap> = (payload: GameEventMap[K]) => void;

export class EventBus {
  private readonly handlers = new Map<keyof GameEventMap, Set<Handler<never>>>();

  on<K extends keyof GameEventMap>(event: K, handler: Handler<K>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as Handler<never>);
    return () => set?.delete(handler as Handler<never>);
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const handler of set) (handler as Handler<K>)(payload);
  }
}
