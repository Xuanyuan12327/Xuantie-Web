import type { ArtCue, ArtCueType } from './types';

type Listener = (cue: ArtCue) => void;

class ArtCueBus {
  private listeners = new Set<Listener>();
  private queue: ArtCue[] = [];

  on(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(cue: ArtCue): void {
    this.queue.push(cue);
    for (const fn of this.listeners) fn(cue);
  }

  emitType(type: ArtCueType, x: number, y: number, z: number, extra?: Partial<ArtCue>): void {
    this.emit({ type, position: { x, y, z } as ArtCue['position'], ...extra });
  }

  clear(): void {
    this.queue.length = 0;
  }

  stats(): number {
    return this.listeners.size;
  }
}

export const artCueBus = new ArtCueBus();
