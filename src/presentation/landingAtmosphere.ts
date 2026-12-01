import type * as ThreeNamespace from "three";
import { buildBambooLeafMeshData, interpolateLeafRgb } from "@presentation/bambooGeometry";
import {
  createThreeRunner,
  type CanvasRunner,
  type ThreeModule,
  type ThreeStageDeps,
} from "@presentation/threeStage";

const DRIFT_LEAF_COUNT = 14;

const WASHI_MIST_VERTEX_SHADER = `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WASHI_MIST_FRAGMENT_SHADER = `
  uniform float uElapsed;
  uniform vec2 uPointer;

  varying vec2 vUv;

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

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 3; i += 1) {
      value += amplitude * noise(p);
      p = p * 2.02 + vec2(1.7, 9.2);
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec2 centered = vUv - vec2(0.5);
    vec2 drift = vec2(uElapsed * 0.028, -uElapsed * 0.016);
    vec2 parallax = uPointer * 0.06;

    float mistA = fbm((vUv + parallax) * 2.6 + drift);
    float mistB = fbm((vUv - parallax * 0.6) * 3.4 - drift * 0.8 + vec2(4.2, 1.8));

    // Keep the centre calm so the brand mark and start button always read cleanly.
    float edgeMask = smoothstep(0.16, 0.72, length(centered * vec2(1.15, 1.35)));
    float pointerGlow = exp(-pow(length(vUv - (uPointer * 0.5 + 0.5)) * 3.4, 2.0)) * 0.45;

    vec3 warmGold = vec3(0.94, 0.70, 0.14);
    vec3 shuinInk = vec3(0.72, 0.22, 0.12);
    vec3 bambooMist = vec3(0.32, 0.52, 0.30);

    vec3 color = mix(warmGold, shuinInk, smoothstep(0.38, 0.72, mistB));
    color = mix(color, bambooMist, smoothstep(0.55, 0.85, mistA) * 0.35);

    float alpha = (mistA * 0.065 + mistB * 0.045) * edgeMask + pointerGlow * 0.055;
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.14));
  }
`;

interface DriftLeaf {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
  phase: number;
}

/** Deterministic golden-ratio spread so the ambient leaves never clump in one corner. */
function spreadUnit(index: number, salt: number): number {
  const raw = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return raw - Math.floor(raw);
}

function createDriftLeaves(worldWidth: number, worldHeight: number): DriftLeaf[] {
  const leaves: DriftLeaf[] = [];
  for (let index = 0; index < DRIFT_LEAF_COUNT; index += 1) {
    leaves.push({
      x: (spreadUnit(index, 1) - 0.5) * worldWidth * 1.15,
      y: (spreadUnit(index, 2) - 0.5) * worldHeight * 1.15,
      z: (spreadUnit(index, 3) - 0.5) * 2.6,
      vx: 0.22 + spreadUnit(index, 4) * 0.28,
      vy: -(0.12 + spreadUnit(index, 5) * 0.18),
      rx: spreadUnit(index, 6) * Math.PI * 2,
      ry: spreadUnit(index, 7) * Math.PI * 2,
      rz: spreadUnit(index, 8) * Math.PI * 2,
      vrx: (spreadUnit(index, 9) - 0.5) * 0.85,
      vry: (spreadUnit(index, 10) - 0.5) * 1.15,
      vrz: (spreadUnit(index, 11) - 0.5) * 0.55,
      scale: 0.45 + spreadUnit(index, 12) * 0.42,
      phase: spreadUnit(index, 13) * Math.PI * 2,
    });
  }
  return leaves;
}

function buildDriftLeafMesh(
  three: ThreeModule,
  count: number,
): ThreeNamespace.InstancedMesh {
  const data = buildBambooLeafMeshData();
  const geometry = new three.BufferGeometry();
  geometry.setAttribute("position", new three.Float32BufferAttribute(data.positions, 3));
  geometry.setIndex(data.indices);
  geometry.computeVertexNormals();

  const material = new three.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x3b2604,
    emissiveIntensity: 0.18,
    metalness: 0.55,
    roughness: 0.36,
    side: three.DoubleSide,
    transparent: true,
    opacity: 0.52,
  });

  const mesh = new three.InstancedMesh(geometry, material, count);
  const color = new three.Color();
  for (let index = 0; index < count; index += 1) {
    // Alternates soft young bamboo greens and gentle gold tones to echo the room celebration.
    const tone = index % 3 === 0 ? 0.12 : 0.72;
    const [r, g, b] = interpolateLeafRgb(tone);
    color.setRGB(r, g, b);
    mesh.setColorAt(index, color);
  }
  if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;

  return mesh;
}

interface DriftFrame {
  mesh: ThreeNamespace.InstancedMesh;
  leaves: readonly DriftLeaf[];
  dummy: ThreeNamespace.Object3D;
  worldWidth: number;
  worldHeight: number;
  pointerX: number;
  pointerY: number;
  elapsed: number;
  dt: number;
}

function stepDriftLeaves(frame: DriftFrame): void {
  const { mesh, leaves, dummy, worldWidth, worldHeight, pointerX, pointerY, elapsed, dt } = frame;
  const halfW = worldWidth * 0.5 + 0.9;
  const halfH = worldHeight * 0.5 + 0.9;
  const cursorWorldX = pointerX * worldWidth * 0.5;
  const cursorWorldY = pointerY * worldHeight * 0.5;

  for (let index = 0; index < leaves.length; index += 1) {
    const leaf = leaves[index];
    if (leaf === undefined) continue;

    const dx = leaf.x - cursorWorldX;
    const dy = leaf.y - cursorWorldY;
    const distSq = dx * dx + dy * dy;
    const push = distSq < 4 && distSq > 0.01 ? (1 - distSq / 4) * 0.45 * dt : 0;

    leaf.x += (leaf.vx + Math.sin(elapsed * 0.85 + leaf.phase) * 0.12) * dt + dx * push;
    leaf.y += (leaf.vy + Math.cos(elapsed * 0.7 + leaf.phase) * 0.05) * dt + dy * push;
    leaf.rx += leaf.vrx * dt;
    leaf.ry += leaf.vry * dt;
    leaf.rz += leaf.vrz * dt;

    if (leaf.x > halfW) leaf.x = -halfW;
    if (leaf.y < -halfH) leaf.y = halfH;

    dummy.position.set(leaf.x, leaf.y, leaf.z);
    dummy.rotation.set(leaf.rx, leaf.ry, leaf.rz);
    dummy.scale.setScalar(leaf.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }

  mesh.instanceMatrix.needsUpdate = true;
}

/**
 * Ambient WebGL backdrop for the landing screen: a calm washi-and-ink mist shader plus a
 * handful of drifting bamboo leaves that respond gently to pointer movement.
 */
export function createLandingAtmosphereRunner(deps: ThreeStageDeps = {}): CanvasRunner {
  return createThreeRunner(deps, 1.15, ({ three, renderer, scene, camera, syncSize }) => {
    const ambient = new three.AmbientLight(0xfff5dc, 1.5);
    const keyLight = new three.DirectionalLight(0xfff8df, 2.8);
    keyLight.position.set(4, 6, 8);
    scene.add(ambient, keyLight);

    const mistGeo = new three.PlaneGeometry(1, 1);
    const mistMat = new three.ShaderMaterial({
      vertexShader: WASHI_MIST_VERTEX_SHADER,
      fragmentShader: WASHI_MIST_FRAGMENT_SHADER,
      uniforms: {
        uElapsed: { value: 0 },
        uPointer: { value: new three.Vector2(0, 0) },
      },
      transparent: true,
      depthWrite: false,
    });
    const mistMesh = new three.Mesh(mistGeo, mistMat);
    mistMesh.position.z = -2.2;
    scene.add(mistMesh);

    let world = { width: 14, height: 8 };
    const syncViewport = () => {
      world = syncSize();
      // Scale the mist plane slightly larger than z = 0 so it still fills the view at z = -2.2.
      mistMesh.scale.set(world.width * 1.35, world.height * 1.35, 1);
    };
    syncViewport();

    const leaves = createDriftLeaves(world.width, world.height);
    const leafMesh = buildDriftLeafMesh(three, leaves.length);
    scene.add(leafMesh);

    let targetPointerX = 0;
    let targetPointerY = 0;
    let pointerX = 0;
    let pointerY = 0;

    const onPointerMove = (event: PointerEvent) => {
      const width = Math.max(1, globalThis.innerWidth);
      const height = Math.max(1, globalThis.innerHeight);
      targetPointerX = (event.clientX / width) * 2 - 1;
      targetPointerY = 1 - (event.clientY / height) * 2;
    };

    globalThis.addEventListener("resize", syncViewport);
    globalThis.addEventListener("pointermove", onPointerMove, { passive: true });

    const dummy = new three.Object3D();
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
      globalThis.removeEventListener("resize", syncViewport);
      globalThis.removeEventListener("pointermove", onPointerMove);
      scene.remove(mistMesh, leafMesh);
      mistGeo.dispose();
      mistMat.dispose();
      leafMesh.geometry.dispose();
      (leafMesh.material as ThreeNamespace.Material).dispose();
      renderer.clear();
      renderer.dispose();
    };

    const tick = (now: number) => {
      if (disposed) return;

      const dt = Math.min(0.05, (now - lastFrameAt) / 1000);
      lastFrameAt = now;

      if (!globalThis.document?.hidden) {
        const elapsed = (now - startedAt) / 1000;
        pointerX += (targetPointerX - pointerX) * Math.min(1, dt * 3);
        pointerY += (targetPointerY - pointerY) * Math.min(1, dt * 3);

        const elapsedUniform = mistMat.uniforms["uElapsed"];
        const pointerUniform = mistMat.uniforms["uPointer"];
        if (elapsedUniform !== undefined) elapsedUniform.value = elapsed;
        if (pointerUniform !== undefined) {
          (pointerUniform.value as ThreeNamespace.Vector2).set(pointerX, pointerY);
        }

        stepDriftLeaves({
          mesh: leafMesh,
          leaves,
          dummy,
          worldWidth: world.width,
          worldHeight: world.height,
          pointerX,
          pointerY,
          elapsed,
          dt,
        });

        renderer.render(scene, camera);
      }

      rafId = globalThis.requestAnimationFrame(tick);
    };

    rafId = globalThis.requestAnimationFrame(tick);
    return disposeAll;
  });
}

export const playLandingAtmosphere: CanvasRunner = createLandingAtmosphereRunner();
