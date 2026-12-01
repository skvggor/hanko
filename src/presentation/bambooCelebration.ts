import type * as ThreeNamespace from "three";
import {
  CELEBRATION_DURATION_SECONDS,
  type BambooGrove,
  type BambooLeafSpec,
  buildBambooGrove,
  buildBambooLeafMeshData,
  interpolateLeafRgb,
} from "@presentation/bambooGeometry";

export type ThreeModule = typeof ThreeNamespace;

export interface BambooRenderer {
  toneMapping: ThreeNamespace.ToneMapping;
  toneMappingExposure: number;
  setClearColor: (color: number, alpha: number) => void;
  setPixelRatio: (ratio: number) => void;
  setSize: (width: number, height: number, updateStyle?: boolean) => void;
  render: (scene: ThreeNamespace.Scene, camera: ThreeNamespace.Camera) => void;
  clear: () => void;
  dispose: () => void;
}

export type BambooCelebrationRunner = (canvas: HTMLCanvasElement) => () => void;

export interface BambooCelebrationDeps {
  loadThree?: () => Promise<ThreeModule>;
  createRenderer?: (three: ThreeModule, canvas: HTMLCanvasElement) => BambooRenderer;
}

const BAMBOO_VERTEX_SHADER = `
  attribute float aTime;
  attribute float aEdge;
  attribute float aNodeFrac;
  attribute float aSway;
  attribute float aIsCulm;

  uniform float uElapsed;

  varying vec2 vUv;
  varying float vTime;
  varying float vEdge;
  varying float vNodeFrac;
  varying float vIsCulm;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vTime = aTime;
    vEdge = aEdge;
    vNodeFrac = aNodeFrac;
    vIsCulm = aIsCulm;

    vec3 pos = position;

    float breeze = 1.0 + smoothstep(3.1, 4.4, uElapsed) * 0.85;
    float wind = (sin(uElapsed * 1.7 + pos.x * 0.45 + pos.y * 0.2) * 0.07
               + sin(uElapsed * 2.9 + pos.x * 0.9) * 0.02) * breeze;
    pos.x += wind * aSway;

    if (aIsCulm > 0.5) {
      float distToNode = min(aNodeFrac, 1.0 - aNodeFrac);
      float nodeBulge = exp(-pow(distToNode * 16.0, 2.0)) * 0.18;
      pos.x += sign(aEdge) * nodeBulge * 0.085;
    }

    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const BAMBOO_FRAGMENT_SHADER = `
  uniform float uElapsed;
  uniform float uDuration;
  uniform vec2 uViewportWorld;

  varying vec2 vUv;
  varying float vTime;
  varying float vEdge;
  varying float vNodeFrac;
  varying float vIsCulm;
  varying vec3 vWorldPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    float d = abs(vEdge);

    float headProgress = (uElapsed - vTime) / 0.16;
    if (headProgress <= 0.0) discard;
    float tipTaper = smoothstep(0.0, 1.0, headProgress);
    float activeHalfEdge = mix(0.18, 0.78, tipTaper);
    float coreMask = 1.0 - smoothstep(activeHalfEdge - 0.12, activeHalfEdge + 0.04, d);
    if (coreMask <= 0.001) discard;

    float cylX = clamp(vEdge / max(0.2, activeHalfEdge), -1.0, 1.0);
    float dome = sqrt(max(0.0, 1.0 - cylX * cylX));
    float lightDot = clamp(cylX * -0.42 + dome * 0.90, 0.0, 1.0);

    float fibers = noise(vec2(vEdge * 22.0, vUv.x * 5.0)) * 0.12;

    float nodeShadow = 0.0;
    float nodeHighlight = 0.0;
    float distNode = min(vNodeFrac, 1.0 - vNodeFrac);
    if (vIsCulm > 0.5) {
      nodeShadow = exp(-pow(distNode * 40.0, 2.0)) * 0.58;
      float ring1 = exp(-pow((distNode - 0.04) * 32.0, 2.0));
      float ring2 = exp(-pow((distNode - 0.014) * 44.0, 2.0));
      nodeHighlight = ring1 * 0.65 + ring2 * 0.35;
    } else {
      nodeShadow = exp(-pow(distNode * 28.0, 2.0)) * 0.38;
      nodeHighlight = exp(-pow((distNode - 0.045) * 26.0, 2.0)) * 0.42;
    }

    float ageNoise = noise(vWorldPos.xy * 1.5) * 0.35;
    float matureAge = uElapsed - (1.85 + vUv.x * 0.7 + ageNoise);
    float toYellow = smoothstep(0.0, 1.0, matureAge);
    float toGold   = smoothstep(0.75, 1.85, matureAge);

    vec3 youngShadow  = vec3(0.15, 0.32, 0.16);
    vec3 youngMid     = vec3(0.30, 0.55, 0.27);
    vec3 youngBright  = vec3(0.56, 0.77, 0.42);

    vec3 yellowShadow = vec3(0.45, 0.40, 0.12);
    vec3 yellowMid    = vec3(0.78, 0.68, 0.22);
    vec3 yellowBright = vec3(0.95, 0.87, 0.46);

    vec3 goldShadow   = vec3(0.48, 0.31, 0.07);
    vec3 goldMid      = vec3(0.94, 0.71, 0.16);
    vec3 goldBright   = vec3(1.00, 0.91, 0.56);

    vec3 shadowCol = mix(mix(youngShadow, yellowShadow, toYellow), goldShadow, toGold);
    vec3 midCol    = mix(mix(youngMid, yellowMid, toYellow), goldMid, toGold);
    vec3 brightCol = mix(mix(youngBright, yellowBright, toYellow), goldBright, toGold);
    vec3 hotWhite  = vec3(1.00, 0.98, 0.90);

    vec3 color = mix(shadowCol, midCol, smoothstep(0.0, 0.68, lightDot + fibers));
    color = mix(color, brightCol, pow(lightDot, 2.7) * 0.82);
    color = mix(color, shadowCol * 0.55, nodeShadow);
    color = mix(color, brightCol, nodeHighlight * 0.68);

    float sweepT = (uElapsed - 2.70) / 1.60;
    float diagCoord = (vWorldPos.x / max(1.0, uViewportWorld.x) + 0.5) * 0.72
                    - (vWorldPos.y / max(1.0, uViewportWorld.y) - 0.5) * 0.48;
    float sweepBand = exp(-pow((diagCoord - mix(-0.35, 1.45, sweepT)) * 5.0, 2.0));
    float sweepActive = step(0.0, sweepT) * step(sweepT, 1.15);
    float specular = sweepBand * sweepActive * (0.35 + 0.65 * lightDot) * toGold;

    color = mix(color, hotWhite, clamp(specular * 0.85, 0.0, 1.0));

    float fadeStart = uDuration - 1.25;
    float fadeProgress = clamp((uElapsed - fadeStart) / 1.25, 0.0, 1.0);
    float fadeMask = 1.0 - smoothstep(0.0, 1.0, fadeProgress);

    gl_FragColor = vec4(color, coreMask * 0.98 * fadeMask);
  }
`;

function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return true;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function defaultCreateRenderer(three: ThreeModule, canvas: HTMLCanvasElement): BambooRenderer {
  return new three.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
}

function viewportWorldSize(camera: ThreeNamespace.PerspectiveCamera): { width: number; height: number } {
  const verticalFov = (camera.fov * Math.PI) / 180;
  const height = 2 * Math.tan(verticalFov / 2) * camera.position.z;
  return { width: height * camera.aspect, height };
}

function buildCulmMesh(
  three: ThreeModule,
  grove: BambooGrove,
  worldWidth: number,
  worldHeight: number,
): { mesh: ThreeNamespace.Mesh; material: ThreeNamespace.ShaderMaterial } {
  const geometry = new three.BufferGeometry();
  geometry.setAttribute("position", new three.Float32BufferAttribute(grove.culms.positions, 3));
  geometry.setAttribute("uv", new three.Float32BufferAttribute(grove.culms.uvs, 2));
  geometry.setAttribute("aTime", new three.Float32BufferAttribute(grove.culms.times, 1));
  geometry.setAttribute("aEdge", new three.Float32BufferAttribute(grove.culms.edges, 1));
  geometry.setAttribute("aNodeFrac", new three.Float32BufferAttribute(grove.culms.nodeFracs, 1));
  geometry.setAttribute("aSway", new three.Float32BufferAttribute(grove.culms.sways, 1));
  geometry.setAttribute("aIsCulm", new three.Float32BufferAttribute(grove.culms.isCulms, 1));
  geometry.setIndex(grove.culms.indices);

  const material = new three.ShaderMaterial({
    vertexShader: BAMBOO_VERTEX_SHADER,
    fragmentShader: BAMBOO_FRAGMENT_SHADER,
    uniforms: {
      uElapsed: { value: 0 },
      uDuration: { value: CELEBRATION_DURATION_SECONDS },
      uViewportWorld: { value: new three.Vector2(worldWidth, worldHeight) },
    },
    transparent: true,
    depthWrite: false,
    side: three.DoubleSide,
  });

  return { mesh: new three.Mesh(geometry, material), material };
}

function buildLeafInstancedMesh(
  three: ThreeModule,
  leaves: readonly BambooLeafSpec[],
): {
  mesh: ThreeNamespace.InstancedMesh;
  material: ThreeNamespace.MeshStandardMaterial;
} {
  const leafData = buildBambooLeafMeshData();
  const geometry = new three.BufferGeometry();
  geometry.setAttribute("position", new three.Float32BufferAttribute(leafData.positions, 3));
  geometry.setIndex(leafData.indices);
  geometry.computeVertexNormals();

  const material = new three.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x3b2604,
    emissiveIntensity: 0.1,
    metalness: 0.15,
    roughness: 0.58,
    side: three.DoubleSide,
    transparent: true,
    opacity: 1,
  });

  const mesh = new three.InstancedMesh(geometry, material, leaves.length);
  const hidden = new three.Object3D();
  hidden.scale.setScalar(0.0001);
  hidden.updateMatrix();
  const initialColor = new three.Color(...interpolateLeafRgb(0));

  for (let index = 0; index < leaves.length; index += 1) {
    mesh.setMatrixAt(index, hidden.matrix);
    mesh.setColorAt(index, initialColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;

  return { mesh, material };
}

interface LeafFrameContext {
  mesh: ThreeNamespace.InstancedMesh;
  material: ThreeNamespace.MeshStandardMaterial;
  leaves: readonly BambooLeafSpec[];
  dummy: ThreeNamespace.Object3D;
  scratchColor: ThreeNamespace.Color;
  elapsed: number;
  dt: number;
  fadeOut: number;
}

function updateLeaves(frame: LeafFrameContext): void {
  const { mesh, material, leaves, dummy, scratchColor, elapsed, dt, fadeOut } = frame;
  const breeze = 1 + Math.max(0, Math.min(1, (elapsed - 3.1) / 1.3)) * 0.85;
  const goldFactor = Math.max(0, Math.min(1, (elapsed - 2) / 1.5));

  material.metalness = 0.12 + goldFactor * 0.72;
  material.roughness = 0.6 - goldFactor * 0.36;
  material.emissiveIntensity = 0.05 + goldFactor * 0.34;
  material.opacity = fadeOut;

  for (let index = 0; index < leaves.length; index += 1) {
    const leaf = leaves[index];
    if (leaf === undefined) continue;

    const age = elapsed - leaf.spawnAt;
    if (age <= 0) {
      dummy.scale.setScalar(0.0001);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      continue;
    }

    const ageNorm = Math.max(0, Math.min(1, (elapsed - leaf.ageStartAt) / 1.45));
    const [r, g, b] = interpolateLeafRgb(ageNorm);
    scratchColor.setRGB(r, g, b);
    mesh.setColorAt(index, scratchColor);

    const windX =
      (Math.sin(elapsed * 1.7 + leaf.anchor.x * 0.45 + leaf.anchor.y * 0.2) * 0.07 +
        Math.sin(elapsed * 2.9 + leaf.anchor.x * 0.9) * 0.02) *
      breeze *
      leaf.sway;

    if (elapsed < leaf.detachAt) {
      const grow = Math.min(1, age / 0.38);
      const eased = 1 - Math.pow(1 - grow, 3);
      const flutter = Math.sin(elapsed * 3.2 + leaf.phase) * (0.07 * breeze);

      leaf.position.x = leaf.anchor.x + windX;
      leaf.position.y = leaf.anchor.y;
      leaf.position.z = leaf.anchor.z;
      leaf.rotation.x = leaf.baseRotation.x + flutter * 0.4;
      leaf.rotation.y = leaf.baseRotation.y;
      leaf.rotation.z = leaf.baseRotation.z + flutter;

      dummy.position.set(leaf.position.x, leaf.position.y, leaf.position.z);
      dummy.rotation.set(leaf.rotation.x, leaf.rotation.y, leaf.rotation.z);
      dummy.scale.setScalar(leaf.scale * eased);
    } else {
      if (!leaf.detached) {
        leaf.detached = true;
        leaf.position.x = leaf.anchor.x + windX;
        leaf.position.y = leaf.anchor.y;
        leaf.position.z = leaf.anchor.z;
      }

      leaf.velocity.x += Math.sin(elapsed * 2.3 + leaf.phase) * 0.65 * dt;
      leaf.velocity.x *= 0.988;
      leaf.velocity.y = Math.max(-1.85, leaf.velocity.y - 0.48 * dt);

      leaf.position.x += leaf.velocity.x * dt;
      leaf.position.y += leaf.velocity.y * dt;
      leaf.position.z += leaf.velocity.z * dt;

      leaf.rotation.x += leaf.angularVelocity.x * dt;
      leaf.rotation.y += leaf.angularVelocity.y * dt;
      leaf.rotation.z += leaf.angularVelocity.z * dt;

      dummy.position.set(leaf.position.x, leaf.position.y, leaf.position.z);
      dummy.rotation.set(leaf.rotation.x, leaf.rotation.y, leaf.rotation.z);
      dummy.scale.setScalar(leaf.scale);
    }

    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;
}

/**
 * Loads Three.js lazily so the initial bundle stays small and renders the three-act
 * bamboo growth, yellowing, and leaf-fall celebration on the supplied canvas.
 */
export function createBambooCelebrationRunner(
  deps: BambooCelebrationDeps = {},
): BambooCelebrationRunner {
  const loadThree = deps.loadThree ?? (() => import("three"));
  const createRenderer = deps.createRenderer ?? defaultCreateRenderer;

  return (canvas) => {
    if (prefersReducedMotion()) return () => undefined;

    let cancelled = false;
    let cleanup: (() => void) | null = null;

    void loadThree()
      .then((three) => {
        if (cancelled) return;

        let renderer: BambooRenderer;
        try {
          renderer = createRenderer(three, canvas);
        } catch {
          return;
        }

        renderer.setClearColor(0x000000, 0);
        renderer.toneMapping = three.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.22;

        const scene = new three.Scene();
        const camera = new three.PerspectiveCamera(45, 1, 0.1, 100);
        camera.position.set(0, 0, 10);

        const ambient = new three.AmbientLight(0xfff5dc, 1.45);
        const keyLight = new three.DirectionalLight(0xfff9e6, 3.2);
        keyLight.position.set(4, 6, 8);
        const rimLight = new three.DirectionalLight(0xf0b323, 2);
        rimLight.position.set(-6, -2, 6);
        scene.add(ambient, keyLight, rimLight);

        const syncSize = () => {
          const width = Math.max(1, globalThis.innerWidth);
          const height = Math.max(1, globalThis.innerHeight);
          const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
          renderer.setPixelRatio(dpr);
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        };

        syncSize();
        const world = viewportWorldSize(camera);
        const grove = buildBambooGrove(world.width, world.height);
        const culm = buildCulmMesh(three, grove, world.width, world.height);
        const foliage = buildLeafInstancedMesh(three, grove.leaves);
        scene.add(culm.mesh, foliage.mesh);

        const onResize = () => {
          syncSize();
          const resized = viewportWorldSize(camera);
          const uniform = culm.material.uniforms["uViewportWorld"];
          if (uniform !== undefined) {
            (uniform.value as ThreeNamespace.Vector2).set(resized.width, resized.height);
          }
        };
        globalThis.addEventListener("resize", onResize);

        const dummy = new three.Object3D();
        const scratchColor = new three.Color();
        const startedAt = performance.now();
        let lastFrameAt = startedAt;
        let rafId: number | null = null;
        let disposed = false;

        const disposeAll = () => {
          if (disposed) return;
          disposed = true;
          if (rafId !== null) {
            globalThis.cancelAnimationFrame(rafId);
            rafId = null;
          }
          globalThis.removeEventListener("resize", onResize);
          scene.remove(culm.mesh, foliage.mesh);
          culm.mesh.geometry.dispose();
          culm.material.dispose();
          foliage.mesh.geometry.dispose();
          foliage.material.dispose();
          renderer.clear();
          renderer.dispose();
        };

        cleanup = disposeAll;

        const tick = (now: number) => {
          if (disposed) return;

          const elapsed = (now - startedAt) / 1000;
          const dt = Math.min(0.05, (now - lastFrameAt) / 1000);
          lastFrameAt = now;

          if (elapsed >= CELEBRATION_DURATION_SECONDS) {
            disposeAll();
            return;
          }

          const elapsedUniform = culm.material.uniforms["uElapsed"];
          if (elapsedUniform !== undefined) elapsedUniform.value = elapsed;

          const fadeOut =
            elapsed < CELEBRATION_DURATION_SECONDS - 1.25
              ? 1
              : Math.max(0, 1 - (elapsed - (CELEBRATION_DURATION_SECONDS - 1.25)) / 1.25);

          updateLeaves({
            mesh: foliage.mesh,
            material: foliage.material,
            leaves: grove.leaves,
            dummy,
            scratchColor,
            elapsed,
            dt,
            fadeOut,
          });

          renderer.render(scene, camera);
          rafId = globalThis.requestAnimationFrame(tick);
        };

        rafId = globalThis.requestAnimationFrame(tick);
      })
      .catch(() => {
        // WebGL or chunk loading failure simply leaves the editorial banner in place.
      });

    return () => {
      cancelled = true;
      cleanup?.();
      cleanup = null;
    };
  };
}

export const playBambooCelebration: BambooCelebrationRunner = createBambooCelebrationRunner();
