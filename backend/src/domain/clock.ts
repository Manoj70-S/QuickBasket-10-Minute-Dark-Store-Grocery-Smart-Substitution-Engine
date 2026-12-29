export interface ClockProvider {
  nowMs(): number;
  nowIso(): string;
}

export class SystemClock implements ClockProvider {
  nowMs(): number {
    return Date.now();
  }

  nowIso(): string {
    return new Date(this.nowMs()).toISOString();
  }
}

export class ManualClock implements ClockProvider {
  private currentMs: number;

  constructor(initialMs: number | string) {
    this.currentMs = typeof initialMs === 'string' ? Date.parse(initialMs) : initialMs;
    if (!Number.isFinite(this.currentMs)) {
      throw new Error(`Invalid ManualClock timestamp: ${String(initialMs)}`);
    }
  }

  nowMs(): number {
    return this.currentMs;
  }

  nowIso(): string {
    return new Date(this.currentMs).toISOString();
  }

  advanceSeconds(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0) {
      throw new Error(`advanceSeconds requires a non-negative finite number, got ${seconds}`);
    }
    this.currentMs += Math.round(seconds * 1000);
  }

  setIso(iso: string): void {
    const parsed = Date.parse(iso);
    if (!Number.isFinite(parsed)) {
      throw new Error(`Invalid ISO timestamp: ${iso}`);
    }
    this.currentMs = parsed;
  }
}
