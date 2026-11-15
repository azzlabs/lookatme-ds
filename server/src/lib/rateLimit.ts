/**
 * Limitatore di tentativi falliti in memoria, a finestra scorrevole.
 * Usato per il login: max 10 fallimenti per IP e 5 per email ogni 15 minuti.
 */
export class FailureLimiter {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  private recent(key: string): number[] {
    const cutoff = this.now() - this.windowMs;
    const list = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length) this.failures.set(key, list);
    else this.failures.delete(key);
    return list;
  }

  isBlocked(key: string, max: number): boolean {
    return this.recent(key).length >= max;
  }

  record(key: string): void {
    const list = this.recent(key);
    list.push(this.now());
    this.failures.set(key, list);
  }

  reset(key: string): void {
    this.failures.delete(key);
  }

  /** Rimuove le chiavi scadute (chiamato periodicamente). */
  prune(): void {
    for (const key of [...this.failures.keys()]) this.recent(key);
  }
}

export const LOGIN_WINDOW_MS = 15 * 60_000;
export const LOGIN_MAX_PER_IP = 10;
export const LOGIN_MAX_PER_EMAIL = 5;
