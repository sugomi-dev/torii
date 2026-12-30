/** How many AI steps run at the same time. The others wait in line. */
export class Slots {
  #free: number;
  #queue: (() => void)[] = [];
  constructor(n: number) { this.#free = n; }

  async use<T>(work: () => Promise<T>): Promise<T> {
    if (this.#free > 0) this.#free--;
    else await new Promise<void>((go) => this.#queue.push(go));
    // Whoever leaves gives the place to the next one.
    try { return await work(); } finally { const next = this.#queue.shift(); if (next) next(); else this.#free++; }
  }
}
