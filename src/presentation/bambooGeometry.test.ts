import { describe, expect, it } from "vitest";
import {
  buildBambooGrove,
  buildBambooLeafMeshData,
  interpolateLeafRgb,
} from "@presentation/bambooGeometry";

function seededRandom(seed = 0.5): () => number {
  let current = seed;
  return () => {
    current = (current * 9301 + 49297) % 233280;
    return current / 233280;
  };
}

describe("buildBambooLeafMeshData", () => {
  it("anchors the leaf stem at the origin so it attaches cleanly to a twig", () => {
    const { positions, indices } = buildBambooLeafMeshData();

    expect(positions[0]).toBe(0);
    expect(positions[1]).toBe(0);
    expect(positions[2]).toBe(0);
    expect(indices.length).toBeGreaterThan(0);
    expect(indices.length % 3).toBe(0);
  });

  it("tapers to a point at the tip", () => {
    const { positions } = buildBambooLeafMeshData();
    const lastZ = positions.at(-1);

    expect(Math.abs(lastZ ?? 1)).toBeLessThan(0.001);
  });
});

describe("buildBambooGrove", () => {
  it("spans the full viewport height from below the bottom edge to past the top edge", () => {
    const worldHeight = 8.28;
    const worldWidth = 14.7;
    const grove = buildBambooGrove(worldWidth, worldHeight, seededRandom());

    let minY = Infinity;
    let maxY = -Infinity;
    for (let index = 1; index < grove.culms.positions.length; index += 3) {
      const y = grove.culms.positions[index];
      if (y === undefined) continue;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    expect(minY).toBeLessThan(-worldHeight * 0.5);
    expect(maxY).toBeGreaterThan(worldHeight * 0.5);
  });

  it("builds leaves that mature before detaching from their twigs", () => {
    const grove = buildBambooGrove(14, 8, seededRandom());

    expect(grove.leaves.length).toBeGreaterThan(20);
    for (const leaf of grove.leaves) {
      expect(leaf.ageStartAt).toBeGreaterThan(leaf.spawnAt);
      expect(leaf.detachAt).toBeGreaterThan(leaf.ageStartAt);
    }
  });

  it("produces matching vertex attribute lengths for the bamboo mesh", () => {
    const { culms } = buildBambooGrove(14, 8, seededRandom());
    const vertexCount = culms.positions.length / 3;

    expect(culms.uvs).toHaveLength(vertexCount * 2);
    expect(culms.times).toHaveLength(vertexCount);
    expect(culms.edges).toHaveLength(vertexCount);
    expect(culms.nodeFracs).toHaveLength(vertexCount);
    expect(culms.sways).toHaveLength(vertexCount);
    expect(culms.isCulms).toHaveLength(vertexCount);
    expect(culms.indices.length % 3).toBe(0);
  });
});

describe("interpolateLeafRgb", () => {
  it("starts green, turns gold in maturity, and finishes warm amber", () => {
    const young = interpolateLeafRgb(0);
    const yellow = interpolateLeafRgb(0.4);
    const gold = interpolateLeafRgb(0.78);
    const amber = interpolateLeafRgb(1);

    // Young leaf is predominantly green
    expect(young[1]).toBeGreaterThan(young[0]);
    // Yellow and gold are predominantly red+green over blue
    expect(yellow[0]).toBeGreaterThan(yellow[2]);
    expect(gold[0]).toBeGreaterThan(0.9);
    expect(gold[1]).toBeGreaterThan(0.7);
    // Amber darkens slightly from bright gold
    expect(amber[0]).toBeLessThan(gold[0]);
  });
});
