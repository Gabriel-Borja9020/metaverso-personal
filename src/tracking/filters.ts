/** One Euro filter: heavy smoothing when still, low lag when moving. (Casiez et al., 2012) */
export class OneEuro {
  private x: number | null = null;
  private dx = 0;
  private t = 0;
  private readonly minCutoff: number;
  private readonly beta: number;
  constructor(minCutoff = 1.2, beta = 6) { this.minCutoff = minCutoff; this.beta = beta; }

  reset() { this.x = null; this.dx = 0; }

  next(v: number, tMs: number) {
    if (this.x === null) { this.x = v; this.t = tMs; return v; }
    const dt = Math.max(1e-3, (tMs - this.t) / 1000);
    this.t = tMs;
    this.dx += alpha(1, dt) * ((v - this.x) / dt - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt) * (v - this.x);
    return this.x;
  }
}
const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

/** Only reports a new value once it has been stable for its activation delay. */
export class Debounced<T extends string> {
  value: T;
  private candidate: T;
  private since = 0;
  private readonly delay: Record<T, number>;
  constructor(initial: T, delay: Record<T, number>) { this.value = this.candidate = initial; this.delay = delay; }

  next(v: T, t: number): T {
    if (v !== this.candidate) { this.candidate = v; this.since = t; }
    if (this.candidate !== this.value && t - this.since >= this.delay[this.candidate]) this.value = this.candidate;
    return this.value;
  }
  reset(v: T) { this.value = this.candidate = v; }
}
