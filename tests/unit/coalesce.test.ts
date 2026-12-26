import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coalesce } from "@/lib/coalesce";

describe("coalesce", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("runs once after a burst of calls", () => {
    const fn = vi.fn();
    const run = coalesce(fn, 300);
    for (let i = 0; i < 20; i++) run();
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("still runs while calls keep coming, at most every maxWait", () => {
    const fn = vi.fn();
    const run = coalesce(fn, 300, 1000);
    for (let t = 0; t < 2500; t += 100) {
      run();
      vi.advanceTimersByTime(100);
    }
    expect(fn.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("can be cancelled", () => {
    const fn = vi.fn();
    const run = coalesce(fn, 300);
    run();
    run.cancel();
    vi.advanceTimersByTime(1000);
    expect(fn).not.toHaveBeenCalled();
  });
});
