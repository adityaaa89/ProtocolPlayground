export interface ScheduledItem<T> {
  simTimeMs: number;
  sequence: number;
  cancelled?: boolean;
  payload: T;
}

/**
 * Min-heap priority queue ordered by (simTimeMs, sequence)
 * to guarantee deterministic event ordering.
 */
export class EventQueue<T> {
  private heap: ScheduledItem<T>[] = [];
  private nextSeq = 1;

  get size(): number {
    return this.heap.filter((i) => !i.cancelled).length;
  }

  push(simTimeMs: number, payload: T): ScheduledItem<T> {
    const item: ScheduledItem<T> = {
      simTimeMs,
      sequence: this.nextSeq++,
      payload,
    };
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1);
    return item;
  }

  peek(): ScheduledItem<T> | undefined {
    this.discardCancelledTop();
    return this.heap[0];
  }

  pop(): ScheduledItem<T> | undefined {
    this.discardCancelledTop();
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  clear(): void {
    this.heap = [];
    this.nextSeq = 1;
  }

  /** Marks any scheduled item matching `predicate` as cancelled so it is skipped and excluded from size. */
  cancelWhere(predicate: (payload: T) => boolean): void {
    for (const item of this.heap) {
      if (!item.cancelled && predicate(item.payload)) {
        item.cancelled = true;
      }
    }
  }

  /** Validates the binary min-heap ordering invariant and returns active/total item counts. */
  validateInvariant(): {
    valid: boolean;
    reason?: string;
    activeCount: number;
    totalHeapCount: number;
  } {
    let activeCount = 0;
    for (let i = 0; i < this.heap.length; i++) {
      const item = this.heap[i];
      if (!item.cancelled) {
        activeCount += 1;
      }
      const left = i * 2 + 1;
      const right = left + 1;
      if (left < this.heap.length && this.compare(this.heap[left], item) < 0) {
        return {
          valid: false,
          reason: `Heap invariant violated at index ${i} vs left child ${left}`,
          activeCount,
          totalHeapCount: this.heap.length,
        };
      }
      if (right < this.heap.length && this.compare(this.heap[right], item) < 0) {
        return {
          valid: false,
          reason: `Heap invariant violated at index ${i} vs right child ${right}`,
          activeCount,
          totalHeapCount: this.heap.length,
        };
      }
    }
    return {
      valid: true,
      activeCount,
      totalHeapCount: this.heap.length,
    };
  }

  /** Returns a read-only copy of uncancelled scheduled items in heap storage. */
  getPendingItems(): ReadonlyArray<ScheduledItem<T>> {
    return this.heap.filter((item) => !item.cancelled);
  }

  private discardCancelledTop(): void {
    while (this.heap.length > 0 && this.heap[0].cancelled) {
      const last = this.heap.pop()!;
      if (this.heap.length > 0) {
        this.heap[0] = last;
        this.sinkDown(0);
      }
    }
  }

  private compare(a: ScheduledItem<T>, b: ScheduledItem<T>): number {
    if (a.simTimeMs !== b.simTimeMs) {
      return a.simTimeMs - b.simTimeMs;
    }
    return a.sequence - b.sequence;
  }

  private bubbleUp(index: number): void {
    let idx = index;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.compare(this.heap[idx], this.heap[parent]) < 0) {
        [this.heap[idx], this.heap[parent]] = [this.heap[parent], this.heap[idx]];
        idx = parent;
      } else {
        break;
      }
    }
  }

  private sinkDown(index: number): void {
    let idx = index;
    const length = this.heap.length;
    while (true) {
      const left = idx * 2 + 1;
      const right = left + 1;
      let smallest = idx;

      if (left < length && this.compare(this.heap[left], this.heap[smallest]) < 0) {
        smallest = left;
      }
      if (right < length && this.compare(this.heap[right], this.heap[smallest]) < 0) {
        smallest = right;
      }
      if (smallest === idx) break;

      [this.heap[idx], this.heap[smallest]] = [this.heap[smallest], this.heap[idx]];
      idx = smallest;
    }
  }
}
