export const CELEBRATION_DURATION_SECONDS = 6.6;
export const CELEBRATION_DURATION_MS = CELEBRATION_DURATION_SECONDS * 1000;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface BambooLeafMeshData {
  positions: number[];
  indices: number[];
}

export interface BambooCulmArrays {
  positions: number[];
  uvs: number[];
  times: number[];
  edges: number[];
  nodeFracs: number[];
  sways: number[];
  isCulms: number[];
  indices: number[];
}

export interface BambooLeafSpec {
  anchor: Vec3;
  position: Vec3;
  rotation: Vec3;
  baseRotation: Vec3;
  velocity: Vec3;
  angularVelocity: Vec3;
  scale: number;
  spawnAt: number;
  ageStartAt: number;
  detachAt: number;
  detached: boolean;
  sway: number;
  phase: number;
}

export interface BambooGrove {
  culms: BambooCulmArrays;
  leaves: BambooLeafSpec[];
}

interface StalkConfig {
  xFactor: number;
  z: number;
  lean: number;
  curve: number;
  width: number;
  delay: number;
  segments: number;
}

const CULM_SPEED = 7.4;
const TWIG_SPEED = 4.6;

/** Six stalks framed along both edges so the centre stays clear for the consensus score. */
const STALK_LAYOUT: readonly StalkConfig[] = [
  { xFactor: -0.91, z: -0.35, lean: 0.06, curve: 0.025, width: 0.148, delay: 0.0, segments: 8 },
  { xFactor: -0.76, z: 0.1, lean: 0.1, curve: 0.038, width: 0.128, delay: 0.12, segments: 8 },
  { xFactor: -0.62, z: -0.75, lean: 0.04, curve: 0.018, width: 0.102, delay: 0.24, segments: 7 },
  { xFactor: 0.91, z: -0.32, lean: -0.07, curve: -0.028, width: 0.148, delay: 0.05, segments: 8 },
  { xFactor: 0.75, z: 0.08, lean: -0.11, curve: -0.04, width: 0.128, delay: 0.16, segments: 8 },
  { xFactor: 0.61, z: -0.72, lean: -0.05, curve: -0.02, width: 0.102, delay: 0.28, segments: 7 },
];

type Rgb = readonly [number, number, number];

const LEAF_YOUNG: Rgb = [0x4b / 255, 0x87 / 255, 0x3e / 255];
const LEAF_YELLOW: Rgb = [0xca / 255, 0xb6 / 255, 0x32 / 255];
const LEAF_GOLD: Rgb = [0xf5 / 255, 0xc0 / 255, 0x2e / 255];
const LEAF_AMBER: Rgb = [0xc8 / 255, 0x84 / 255, 0x1e / 255];

function lerpRgb(from: Rgb, to: Rgb, factor: number): Rgb {
  const clamped = Math.max(0, Math.min(1, factor));
  return [
    from[0] + (to[0] - from[0]) * clamped,
    from[1] + (to[1] - from[1]) * clamped,
    from[2] + (to[2] - from[2]) * clamped,
  ];
}

export function interpolateLeafRgb(ageNorm: number): Rgb {
  if (ageNorm < 0.4) return lerpRgb(LEAF_YOUNG, LEAF_YELLOW, ageNorm / 0.4);
  if (ageNorm < 0.78) return lerpRgb(LEAF_YELLOW, LEAF_GOLD, (ageNorm - 0.4) / 0.38);
  return lerpRgb(LEAF_GOLD, LEAF_AMBER, (ageNorm - 0.78) / 0.22);
}

/**
 * Lanceolate bamboo leaf with its stem pinned at the origin, a shallow V fold along the
 * central rib, and a slight downward arch so it catches directional light in 3D.
 */
export function buildBambooLeafMeshData(): BambooLeafMeshData {
  const length = 0.68;
  const maxHalfWidth = 0.088;
  const segments = 12;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let index = 0; index <= segments; index += 1) {
    const t = index / segments;
    const halfWidth = maxHalfWidth * Math.sin(Math.pow(t, 0.68) * Math.PI);
    const x = t * length;
    const archY = Math.sin(t * Math.PI * 0.85) * 0.055 - t * t * 0.085;
    const foldZ = halfWidth * 0.3;

    const leftZ = Math.abs(halfWidth) < 1e-6 ? 0 : -halfWidth;
    positions.push(x, archY, leftZ, x, archY + foldZ, 0, x, archY, halfWidth);

    if (index < segments) {
      const row = index * 3;
      const next = (index + 1) * 3;
      indices.push(
        row,
        row + 1,
        next,
        row + 1,
        next + 1,
        next,
        row + 1,
        row + 2,
        next + 1,
        row + 2,
        next + 2,
        next + 1,
      );
    }
  }

  return { positions, indices };
}

function distance3(left: Vec3, right: Vec3): number {
  return Math.hypot(right.x - left.x, right.y - left.y, right.z - left.z);
}

interface RibbonInput {
  points: readonly Vec3[];
  widths: readonly number[];
  nodeFracs: readonly number[];
  sways: readonly number[];
  isCulm: number;
  startTime: number;
  speed: number;
}

function appendRibbon(arrays: BambooCulmArrays, input: RibbonInput): void {
  const { points, widths, nodeFracs, sways, isCulm, startTime, speed } = input;
  if (points.length < 2) return;

  const distances: number[] = [0];
  let totalDistance = 0;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    if (previous === undefined || current === undefined) continue;
    totalDistance += distance3(previous, current);
    distances.push(totalDistance);
  }
  const safeTotal = Math.max(0.001, totalDistance);
  const baseVertex = arrays.positions.length / 3;

  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const halfWidth = widths[index] ?? 0.02;
    const nodeFrac = nodeFracs[index] ?? 0;
    const sway = sways[index] ?? 0;
    const travelled = distances[index] ?? 0;

    if (current === undefined || previous === undefined || next === undefined) continue;

    const dx = next.x - previous.x;
    const dy = next.y - previous.y;
    const tangentLength = Math.max(0.0001, Math.hypot(dx, dy));
    const normalX = -dy / tangentLength;
    const normalY = dx / tangentLength;

    const u = travelled / safeTotal;
    const timeAtPoint = startTime + travelled / speed;

    arrays.positions.push(
      current.x - normalX * halfWidth,
      current.y - normalY * halfWidth,
      current.z,
      current.x + normalX * halfWidth,
      current.y + normalY * halfWidth,
      current.z,
    );
    arrays.uvs.push(u, 0, u, 1);
    arrays.times.push(timeAtPoint, timeAtPoint);
    arrays.edges.push(-1, 1);
    arrays.nodeFracs.push(nodeFrac, nodeFrac);
    arrays.sways.push(sway, sway);
    arrays.isCulms.push(isCulm, isCulm);

    if (index < points.length - 1) {
      const a = baseVertex + index * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      arrays.indices.push(a, b, c, b, d, c);
    }
  }
}

interface LeafClusterInput {
  leaves: BambooLeafSpec[];
  anchor: Vec3;
  branchAngle: number;
  spawnAt: number;
  sway: number;
  scaleMul: number;
  inwardDir: number;
  count: number;
  random: () => number;
}

function appendLeafCluster(input: LeafClusterInput): void {
  const { leaves, anchor, branchAngle, spawnAt, sway, scaleMul, inwardDir, count, random } = input;

  for (let index = 0; index < count; index += 1) {
    const spread = (index - (count - 1) * 0.5) * 0.28 + (random() - 0.5) * 0.08;
    const droop = inwardDir > 0 ? -0.22 : 0.22;
    const leafAngle = branchAngle + droop + spread;

    const ageStartAt = Math.max(spawnAt + 0.55, 1.95 + random() * 0.55);
    const detachAt = ageStartAt + 1.35 + random() * 0.95;

    const baseRotation: Vec3 = {
      x: (random() - 0.5) * 0.22,
      y: (random() - 0.5) * 0.22,
      z: leafAngle,
    };

    leaves.push({
      anchor: { ...anchor },
      position: { ...anchor },
      rotation: { x: 0, y: 0, z: leafAngle },
      baseRotation,
      velocity: {
        x: inwardDir * (0.85 + random() * 1.45) + (random() - 0.5) * 0.45,
        y: -(0.4 + random() * 0.65),
        z: (random() - 0.5) * 0.35,
      },
      angularVelocity: {
        x: (random() - 0.5) * 2.4,
        y: (random() - 0.5) * 3,
        z: (random() - 0.5) * 1.5,
      },
      scale: (0.68 + random() * 0.34) * scaleMul,
      spawnAt: spawnAt + index * 0.04,
      ageStartAt,
      detachAt,
      detached: false,
      sway,
      phase: random() * Math.PI * 2,
    });
  }
}

interface SubTwigInput {
  arrays: BambooCulmArrays;
  leaves: BambooLeafSpec[];
  start: Vec3;
  angle: number;
  startTime: number;
  sway: number;
  baseWidth: number;
  scaleMul: number;
  inwardDir: number;
  random: () => number;
}

function appendSubTwig(input: SubTwigInput): void {
  const { arrays, leaves, start, angle, startTime, sway, baseWidth, scaleMul, inwardDir, random } =
    input;
  const steps = 6;
  const length = (0.34 + random() * 0.24) * scaleMul;
  const points: Vec3[] = [];
  const widths: number[] = [];
  const nodeFracs: number[] = [];
  const sways: number[] = [];

  let current: Vec3 = { ...start };
  let direction = angle;

  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    points.push({ ...current });
    widths.push(Math.max(0.018, baseWidth * (1 - t * 0.42)));
    nodeFracs.push((t * 2) % 1);
    sways.push(sway + t * 0.16);

    direction += (inwardDir > 0 ? -0.04 : 0.04) * (0.5 + t);
    if (step < steps) {
      const delta = length / steps;
      current = {
        x: current.x + Math.cos(direction) * delta,
        y: current.y + Math.sin(direction) * delta,
        z: start.z,
      };
    }

    if (step === steps) {
      appendLeafCluster({
        leaves,
        anchor: current,
        branchAngle: direction,
        spawnAt: startTime + length / TWIG_SPEED + 0.03,
        sway: sway + 0.16,
        scaleMul: scaleMul * 0.9,
        inwardDir,
        count: 3,
        random,
      });
    }
  }

  appendRibbon(arrays, {
    points,
    widths,
    nodeFracs,
    sways,
    isCulm: 0,
    startTime,
    speed: TWIG_SPEED,
  });
}

interface TwigInput {
  arrays: BambooCulmArrays;
  leaves: BambooLeafSpec[];
  nodePosition: Vec3;
  side: number;
  nodeTime: number;
  sway: number;
  culmWidth: number;
  scaleMul: number;
  inwardDir: number;
  random: () => number;
}

function nextTwigAngle(angle: number, side: number, step: number, t: number, random: () => number): number {
  const sign = side > 0 ? -1 : 1;
  if (step === 3 || step === 6) {
    return angle + sign * 0.1 + (random() - 0.5) * 0.08;
  }
  return angle + sign * 0.03 * (0.5 + t);
}

function forkAngleOffset(step: number, side: number): number {
  const sign = side > 0 ? 1 : -1;
  return step === 3 ? sign * 0.42 : -sign * 0.34;
}

function appendTwig(input: TwigInput): void {
  const {
    arrays,
    leaves,
    nodePosition,
    side,
    nodeTime,
    sway,
    culmWidth,
    scaleMul,
    inwardDir,
    random,
  } = input;
  const steps = 9;
  const length = (0.72 + random() * 0.46) * scaleMul;
  const points: Vec3[] = [];
  const widths: number[] = [];
  const nodeFracs: number[] = [];
  const sways: number[] = [];

  let current: Vec3 = { ...nodePosition };
  let angle = side > 0 ? 0.58 + random() * 0.34 : Math.PI - (0.58 + random() * 0.34);

  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const width = Math.max(0.024, culmWidth * 0.38 * (1 - t * 0.45));
    points.push({ ...current });
    widths.push(width);
    nodeFracs.push((t * 3) % 1);
    sways.push(sway + t * 0.28);

    angle = nextTwigAngle(angle, side, step, t, random);

    if (step < steps) {
      const delta = length / steps;
      current = {
        x: current.x + Math.cos(angle) * delta,
        y: current.y + Math.sin(angle) * delta,
        z: nodePosition.z,
      };
    }

    if (step === 3 || step === 6) {
      appendSubTwig({
        arrays,
        leaves,
        start: current,
        angle: angle + forkAngleOffset(step, side),
        startTime: nodeTime + (t * length) / TWIG_SPEED + 0.02,
        sway: sway + t * 0.28,
        baseWidth: width * 0.78,
        scaleMul,
        inwardDir,
        random,
      });
    }
  }

  appendLeafCluster({
    leaves,
    anchor: current,
    branchAngle: angle,
    spawnAt: nodeTime + length / TWIG_SPEED + 0.04,
    sway: sway + 0.28,
    scaleMul,
    inwardDir,
    count: 4,
    random,
  });

  appendRibbon(arrays, {
    points,
    widths,
    nodeFracs,
    sways,
    isCulm: 0,
    startTime: nodeTime,
    speed: TWIG_SPEED,
  });
}

function appendNodeTwigs(
  arrays: BambooCulmArrays,
  leaves: BambooLeafSpec[],
  stalk: StalkConfig,
  segment: number,
  nodePosition: Vec3,
  totalDistance: number,
  random: () => number,
): void {
  const nodeTime = stalk.delay + totalDistance / CULM_SPEED;
  const nodeSway = Math.pow((segment + 1) / stalk.segments, 1.45);
  const inwardSide = stalk.xFactor < 0 ? 1 : -1;
  const scaleMul = stalk.z < -0.5 ? 0.82 : 1;

  appendTwig({
    arrays,
    leaves,
    nodePosition,
    side: inwardSide,
    nodeTime: nodeTime + 0.04,
    sway: nodeSway,
    culmWidth: stalk.width,
    scaleMul,
    inwardDir: inwardSide,
    random,
  });

  if (segment % 2 === 1) {
    appendTwig({
      arrays,
      leaves,
      nodePosition,
      side: -inwardSide,
      nodeTime: nodeTime + 0.09,
      sway: nodeSway,
      culmWidth: stalk.width * 0.82,
      scaleMul: scaleMul * 0.85,
      inwardDir: inwardSide,
      random,
    });
  }
}

function appendStalk(
  arrays: BambooCulmArrays,
  leaves: BambooLeafSpec[],
  stalk: StalkConfig,
  worldWidth: number,
  worldHeight: number,
  random: () => number,
): void {
  const halfWidth = worldWidth * 0.5;
  const halfHeight = worldHeight * 0.5;
  // Overshoots both viewport edges so leaning culms never appear clipped mid-screen.
  const segmentHeight = (worldHeight * 1.36) / stalk.segments;
  const subSteps = 6;

  const points: Vec3[] = [];
  const widths: number[] = [];
  const nodeFracs: number[] = [];
  const sways: number[] = [];

  let current: Vec3 = { x: stalk.xFactor * halfWidth, y: -halfHeight - 0.85, z: stalk.z };
  let angle = Math.PI * 0.5 - stalk.lean;
  let totalDistance = 0;

  points.push({ ...current });
  widths.push(stalk.width);
  nodeFracs.push(0);
  sways.push(0);

  for (let segment = 0; segment < stalk.segments; segment += 1) {
    const segmentLength = segmentHeight * (0.9 + random() * 0.18);
    const segmentCurve = stalk.curve * (0.65 + segment * 0.12);
    const stepDistance = segmentLength / subSteps;

    for (let sub = 1; sub <= subSteps; sub += 1) {
      const frac = sub / subSteps;
      const globalT = (segment + frac) / stalk.segments;

      angle -= segmentCurve / subSteps;
      current = {
        x: current.x + Math.cos(angle) * stepDistance,
        y: current.y + Math.sin(angle) * stepDistance,
        z: stalk.z,
      };
      totalDistance += stepDistance;

      points.push({ ...current });
      widths.push(stalk.width * (1 - globalT * 0.36));
      nodeFracs.push(frac);
      sways.push(Math.pow(globalT, 1.45));
    }

    const canBranch = segment >= 1 && segment < stalk.segments - 1 && current.y < halfHeight + 0.35;
    if (canBranch) {
      appendNodeTwigs(arrays, leaves, stalk, segment, current, totalDistance, random);
    }
  }

  appendRibbon(arrays, {
    points,
    widths,
    nodeFracs,
    sways,
    isCulm: 1,
    startTime: stalk.delay,
    speed: CULM_SPEED,
  });
}

export function buildBambooGrove(
  worldWidth: number,
  worldHeight: number,
  random: () => number = Math.random,
): BambooGrove {
  const culms: BambooCulmArrays = {
    positions: [],
    uvs: [],
    times: [],
    edges: [],
    nodeFracs: [],
    sways: [],
    isCulms: [],
    indices: [],
  };
  const leaves: BambooLeafSpec[] = [];

  for (const stalk of STALK_LAYOUT) {
    appendStalk(culms, leaves, stalk, worldWidth, worldHeight, random);
  }

  return { culms, leaves };
}
