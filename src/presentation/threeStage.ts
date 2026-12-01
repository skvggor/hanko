import type * as ThreeNamespace from "three";

export type ThreeModule = typeof ThreeNamespace;

export interface ThreeRenderer {
  toneMapping: ThreeNamespace.ToneMapping;
  toneMappingExposure: number;
  setClearColor: (color: number, alpha: number) => void;
  setPixelRatio: (ratio: number) => void;
  setSize: (width: number, height: number, updateStyle?: boolean) => void;
  render: (scene: ThreeNamespace.Scene, camera: ThreeNamespace.Camera) => void;
  clear: () => void;
  dispose: () => void;
}

export type CanvasRunner = (canvas: HTMLCanvasElement) => () => void;

export interface ThreeStageDeps {
  loadThree?: () => Promise<ThreeModule>;
  createRenderer?: (three: ThreeModule, canvas: HTMLCanvasElement) => ThreeRenderer;
}

export interface ThreeStageContext {
  three: ThreeModule;
  renderer: ThreeRenderer;
  scene: ThreeNamespace.Scene;
  camera: ThreeNamespace.PerspectiveCamera;
  syncSize: () => { width: number; height: number };
}

export function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return true;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function defaultCreateRenderer(three: ThreeModule, canvas: HTMLCanvasElement): ThreeRenderer {
  return new three.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
}

function viewportWorldSize(camera: ThreeNamespace.PerspectiveCamera): {
  width: number;
  height: number;
} {
  const verticalFov = (camera.fov * Math.PI) / 180;
  const height = 2 * Math.tan(verticalFov / 2) * camera.position.z;
  return { width: height * camera.aspect, height };
}

/**
 * Shared lazy Three.js lifecycle used by WebGL scenes: skips work under reduced motion,
 * loads the Three.js chunk on demand, tolerates missing WebGL contexts, and guarantees
 * teardown even when the caller unmounts while the chunk is still in flight.
 */
export function createThreeRunner(
  deps: ThreeStageDeps,
  exposure: number,
  setup: (stage: ThreeStageContext) => () => void,
): CanvasRunner {
  const loadThree = deps.loadThree ?? (() => import("three"));
  const createRenderer = deps.createRenderer ?? defaultCreateRenderer;

  return (canvas) => {
    if (prefersReducedMotion()) return () => undefined;

    let cancelled = false;
    let teardown: (() => void) | null = null;

    void loadThree()
      .then((three) => {
        if (cancelled) return;

        let renderer: ThreeRenderer;
        try {
          renderer = createRenderer(three, canvas);
        } catch {
          return;
        }

        renderer.setClearColor(0x000000, 0);
        renderer.toneMapping = three.ACESFilmicToneMapping;
        renderer.toneMappingExposure = exposure;

        const scene = new three.Scene();
        const camera = new three.PerspectiveCamera(45, 1, 0.1, 100);
        camera.position.set(0, 0, 10);

        const syncSize = () => {
          const width = Math.max(1, globalThis.innerWidth);
          const height = Math.max(1, globalThis.innerHeight);
          const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
          renderer.setPixelRatio(dpr);
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          return viewportWorldSize(camera);
        };

        teardown = setup({ three, renderer, scene, camera, syncSize });
      })
      .catch(() => {
        // Leaving the plain paper background is a clean fallback when WebGL is unavailable.
      });

    return () => {
      cancelled = true;
      teardown?.();
      teardown = null;
    };
  };
}
