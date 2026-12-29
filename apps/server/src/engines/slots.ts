interface Waiting { user: number; go: () => void }

/** How many AI steps run at the same time, shared by everybody. A free place goes to whoever has the fewest running, so one user's backlog doesn't hold the others. */
export class Slots {
  #free: number;
  #running = new Map<number, number>();
  #queue: Waiting[] = [];
  constructor(n: number) { this.#free = n; }

  async use<T>(user: number, work: () => Promise<T>): Promise<T> {
    if (this.#free > 0) this.#take(user);
    else await new Promise<void>((go) => this.#queue.push({ user, go }));
    try { return await work(); } finally { this.#leave(user); }
  }

  #count(user: number) { return this.#running.get(user) ?? 0; }
  #take(user: number) { this.#free--; this.#running.set(user, this.#count(user) + 1); }
  #leave(user: number) {
    this.#free++;
    if (this.#count(user) > 1) this.#running.set(user, this.#count(user) - 1); else this.#running.delete(user);
    // The first one in line wins a tie.
    const next = this.#queue.reduce<Waiting | null>((best, w) => (best && this.#count(best.user) <= this.#count(w.user) ? best : w), null);
    if (!next) return;
    this.#queue.splice(this.#queue.indexOf(next), 1);
    this.#take(next.user);
    next.go();
  }
}
