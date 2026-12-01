import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BambooRenderer, ThreeModule } from "@presentation/bambooCelebration";
import {
  createLandingAtmosphereRunner,
  playLandingAtmosphere,
} from "@presentation/landingAtmosphere";

function createFakeRenderer(): BambooRenderer & {
  renderCalls: number;
  disposed: boolean;
} {
  return {
    toneMapping: 0,
    toneMappingExposure: 1,
    renderCalls: 0,
    disposed: false,
    setClearColor: vi.fn(),
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    render() {
      this.renderCalls += 1;
    },
    clear: vi.fn(),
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

describe("landingAtmosphere", () => {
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
    const run = createLandingAtmosphereRunner({ loadThree });
    const canvas = document.createElement("canvas");

    const stop = run(canvas);
    await Promise.resolve();
    stop();

    expect(loadThree).not.toHaveBeenCalled();
  });

  it("skips WebGL work when matchMedia is absent", () => {
    const canvas = document.createElement("canvas");

    expect(() => {
      const stop = playLandingAtmosphere(canvas);
      stop();
    }).not.toThrow();
  });

  it("renders frames, responds to pointer movement and resize, and disposes on stop", async () => {
    stubMatchMedia(false);
    const renderer = createFakeRenderer();
    const run = createLandingAtmosphereRunner({
      createRenderer: () => renderer,
    });
    const canvas = document.createElement("canvas");

    const stop = run(canvas);
    await vi.waitFor(() => {
      expect(frameCallbacks.length).toBeGreaterThan(0);
    });

    globalThis.dispatchEvent(new MouseEvent("pointermove", { clientX: 300, clientY: 200 }));
    globalThis.dispatchEvent(new Event("resize"));

    now += 40;
    frameCallbacks.shift()?.(now);
    now += 40;
    frameCallbacks.shift()?.(now);

    expect(renderer.renderCalls).toBe(2);
    expect(renderer.setSize).toHaveBeenCalledTimes(2);

    stop();
    expect(renderer.disposed).toBe(true);
  });

  it("cancels cleanly if stopped before Three.js finishes loading", async () => {
    stubMatchMedia(false);
    let resolveThree: ((mod: ThreeModule) => void) | undefined;
    const renderer = createFakeRenderer();
    const run = createLandingAtmosphereRunner({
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

  it("tolerates WebGL renderer creation failure without throwing", async () => {
    stubMatchMedia(false);
    const run = createLandingAtmosphereRunner({
      createRenderer: () => {
        throw new Error("webgl unavailable");
      },
    });
    const canvas = document.createElement("canvas");

    const stop = run(canvas);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(() => stop()).not.toThrow();
  });
});
