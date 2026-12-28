// Sends batches one at a time, in order. A batch keeps its number when retried, so
// the server stores it once. Failure is silent and bounded.
import type { Batch } from "../core/types.ts";

const QUEUE = 6, ATTEMPTS = 6;

export class Transport {
  private queue: string[] = [];
  private busy = false;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private abort: AbortController | undefined;
  private closed = false;
  private readonly url: string;
  private readonly onStop: () => void;
  private readonly onLoss: () => void;

  constructor(url: string, onStop: () => void, onLoss: () => void) {
    this.url = url;
    this.onStop = onStop;
    this.onLoss = onLoss;
  }

  push(batch: Batch) {
    if (this.closed) return;
    this.queue.push(JSON.stringify(batch));
    if (this.queue.length > QUEUE) {
      this.queue.splice(this.busy ? 1 : 0, 1);
      this.onLoss();
    }
    void this.pump();
  }

  private async pump() {
    if (this.busy || this.closed || this.timer !== undefined || !this.queue.length) return;
    this.busy = true;
    const body = this.queue[0]!;
    let status = 0;
    try {
      this.abort = new AbortController();
      const res = await fetch(this.url, {
        method: "POST", headers: { "Content-Type": "application/json" }, body,
        credentials: "same-origin", signal: this.abort.signal,
      });
      status = res.status;
    } catch {}
    this.busy = false;
    if (this.closed) return;
    // Refused for good: deleted, over its size limit, or owned by someone else.
    if (status === 403 || status === 410 || status === 413) return this.stop();
    if (status === 0 || status === 429 || status >= 500) {
      if (++this.failures >= ATTEMPTS) return this.stop();
      const wait = Math.min(30_000, 1000 * 2 ** this.failures) * (0.8 + Math.random() * 0.4);
      this.timer = setTimeout(() => {
        this.timer = undefined;
        void this.pump();
      }, wait);
      return;
    }
    this.failures = 0;
    if (this.queue[0] === body) this.queue.shift();
    void this.pump();
  }

  /** Page exit. Anything in flight is sent again and recognized as a duplicate. */
  drain() {
    if (this.closed) return;
    for (const body of this.queue.splice(0)) {
      const blob = new Blob([body], { type: "application/json" });
      if (!navigator.sendBeacon?.(this.url, blob))
        void fetch(this.url, { method: "POST", body: blob, keepalive: true, credentials: "same-origin" }).catch(() => {});
    }
  }

  close() {
    this.closed = true;
    this.queue = [];
    clearTimeout(this.timer);
    this.abort?.abort();
  }
  private stop() {
    this.close();
    this.onStop();
  }
}
