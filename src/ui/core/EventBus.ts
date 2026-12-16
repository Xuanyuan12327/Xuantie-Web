/**
 * 极简强类型事件总线：解耦 UI 状态层（设置 / HUD / 路由）之间的通知。
 */

export type BusHandler<T> = (payload: T) => void;

export class EventBus<M extends Record<string, unknown>> {
  private map = new Map<keyof M, Set<BusHandler<unknown>>>();

  on<K extends keyof M>(ev: K, fn: BusHandler<M[K]>): () => void {
    let set = this.map.get(ev);
    if (!set) {
      set = new Set();
      this.map.set(ev, set);
    }
    set.add(fn as BusHandler<unknown>);
    return () => this.off(ev, fn);
  }

  off<K extends keyof M>(ev: K, fn: BusHandler<M[K]>): void {
    this.map.get(ev)?.delete(fn as BusHandler<unknown>);
  }

  emit<K extends keyof M>(ev: K, payload: M[K]): void {
    const set = this.map.get(ev);
    if (!set) return;
    for (const fn of Array.from(set)) {
      try {
        (fn as BusHandler<M[K]>)(payload);
      } catch (err) {
        console.error('[EventBus]', ev, err);
      }
    }
  }

  clear(): void {
    this.map.clear();
  }
}
