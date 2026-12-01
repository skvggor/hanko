import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createBambooCelebrationRunner,
  playBambooCelebration,
  type BambooRenderer,
  type ThreeModule,
} from "@presentation/bambooCelebration";

function createFakeRenderer(): BambooRenderer & {
  renderCalls: number;
  disposed: boolean;
  cleared: boolean;
} {
  return {
    toneMapping: 0,
    toneMappingExposure: 1,
    renderCalls: 0,
    disposed: false,
    cleared: false,
    setClearColor: vi.fn(),
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    render() {
      this.renderCalls += 1;
    },
    clear() {
      this.cleared = true;
    },
    dispose() {
      this.disposed = true;
    },
  };
}

function stubMatchMedia(reduced: boolean): void {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: reduced,
      media: "(prefers-reduced-motion: reduce)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe("bambooCelebration", () => {
  let frameCallbacks: FrameRequestCallback[];
  let now: number;

  beforeEach(() => {
    frameCallbacks = [];
    now = 1000;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("skips WebGL work when reduced motion is requested", async () => {
    stubMatchMedia(true);
    const loadThree = vi.fn(() => import("three"));
    const run = createBambooCelebrationRunner({ loadThree });
    const canvas = document.createElement("canvas");

    const stop = run(canvas);
    await Promise.resolve();
    stop();

    expect(loadThree).not.toHaveBeenCalled();
  });

  it("skips WebGL work when matchMedia is absent", () => {
    const canvas = document.createElement("canvas");

    expect(() => {
      const stop = playBambooCelebration(canvas);
      stop();
    }).not.toThrow();
  });

  it("animates growth, yellowing, leaf detachment, and disposes cleanly at the end", async () => {
    stubMatchMedia(false);
    const renderer = createFakeRenderer();
    const run = createBambooCelebrationRunner({
      createRenderer: () => renderer,
    });
    const canvas = document.createElement("canvas");

    const stop = run(canvas);
    await vi.waitFor(() => {
      expect(frameCallbacks.length).toBeGreaterThan(0);
    });

    const step = (advanceMs: number) => {
      now += advanceMs;
      const next = frameCallbacks.shift();
      next?.(now);
    };

    // Act 1: young green growth
    step(500);
    // Act 2: yellowing & golden maturity
    step(2000);
    // Act 3: golden leaves detaching and falling
    step(2000);
    // Past duration: finishes and disposes
    step(3000);

    expect(renderer.renderCalls).toBe(3);
    expect(renderer.disposed).toBe(true);
    expect(() => stop()).not.toThrow();
  });

  it("cancels cleanly if stopped before the Three.js chunk finishes loading", async () => {
    stubMatchMedia(false);
    let resolveThree: ((mod: ThreeModule) => void) | undefined;
    const renderer = createFakeRenderer();
    const run = createBambooCelebrationRunner({
      loadThree: () =>
        new Promise((resolve) => {
          resolveThree = resolve;
        }),
      createRenderer: () => renderer,
    });
    const canvas = document.createElement("canvas");

    const stop = run(canvas);
    stop();
    resolveThree?.(await import("three"));
    await Promise.resolve();

    expect(renderer.renderCalls).toBe(0);
  });

  it("handles a resize while animating and tolerates renderer creation failure", async () => {
    stubMatchMedia(false);
    const failing = createBambooCelebrationRunner({
      createRenderer: () => {
        throw new Error("no webgl");
      },
    });
    const canvas = document.createElement("canvas");
    const stopFailing = failing(canvas);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(() => stopFailing()).not.toThrow();

    const renderer = createFakeRenderer();
    const running = createBambooCelebrationRunner({
      createRenderer: () => renderer,
    });
    const stopRunning = running(canvas);
    await vi.waitFor(() => {
      expect(frameCallbacks.length).toBeGreaterThan(0);
    });

    globalThis.dispatchEvent(new Event("resize"));
    expect(renderer.setSize).toHaveBeenCalledTimes(2);
    stopRunning();
    expect(renderer.disposed).toBe(true);
  });
});
