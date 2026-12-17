// The Workers Rate Limiting binding (`env.API_LIMITER`, `env.AUTH_LIMITER`) for the Node server:
// a fixed window per key, kept in memory. One container serves everything, so the counters need no
// shared store; they start fresh after a restart, as the coarse first line they are (the finer
// limits per endpoint, address and account live in the database).

export interface RateLimitOptions {
  limit: number
  /** Window length in seconds. */
  period: number
}

export class MemoryRateLimiter {
  private windows = new Map<string, { start: number; count: number }>()

  constructor(
    private readonly options: RateLimitOptions,
    private readonly now: () => number = Date.now,
  ) {}

  async limit({ key }: { key: string }): Promise<{ success: boolean }> {
    const now = this.now()
    const periodMs = this.options.period * 1000
    let window = this.windows.get(key)
    if (!window || now - window.start >= periodMs) {
      if (this.windows.size >= 50_000) this.sweep(now)
      window = { start: now, count: 0 }
      this.windows.set(key, window)
    }
    window.count++
    return { success: window.count <= this.options.limit }
  }

  /** Drops finished windows, so the map does not grow with every client ever seen. */
  sweep(now = this.now()): void {
    const periodMs = this.options.period * 1000
    for (const [key, window] of this.windows) if (now - window.start >= periodMs) this.windows.delete(key)
  }
}

export function asRateLimit(limiter: MemoryRateLimiter): RateLimit {
  return limiter as unknown as RateLimit
}
