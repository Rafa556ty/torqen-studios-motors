import { describe, expect, it } from "vitest";

import { startsInParkingLot } from "../../public/game/access-rules.js";
import { cardTriangles } from "../../public/game/door-shells.js";

describe("where a run starts", () => {
  it("sends the Veneno straight to the highway", () => {
    expect(startsInParkingLot("free", "veneno")).toBe(false);
  });

  it("still starts the Urus and the Jesko in the parking lot", () => {
    expect(startsInParkingLot("free", "urus")).toBe(true);
    expect(startsInParkingLot("free", "jesko")).toBe(true);
  });
});

describe("parts that move with the driver's door", () => {
  // Two panels in the door plane and two in the body, all meeting along one seal (z = 0).
  const seal = [-0.8, 0.5, 0, -0.8, 0.9, 0];
  const triangle = (x: number, z: number) => [...seal, x, 0.7, z];
  const local = new Float32Array([
    ...triangle(-0.75, -0.4), // door card
    ...triangle(-0.9, -0.4), // door frame behind it
    ...triangle(-0.75, 0.6), // body trim
    ...triangle(-0.9, 0.6), // body pillar
  ]);
  const env = { zmin: -0.5, zmax: 0.1, ymin: 0.4, ymax: 1 };

  it("takes the inner card along although it touches the body at the seal", () => {
    const item = { mesh: { material: { name: "interior" } }, local, idx: null, tris: 4 };
    const moved = cardTriangles(item, { maxX: -0.7 }, env);
    expect([...moved]).toEqual([1, 1, 0, 0]);
  });
});
