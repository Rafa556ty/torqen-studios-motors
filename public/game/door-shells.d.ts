type Item = {
  mesh: { material: { name: string } };
  local: Float32Array;
  idx: ArrayLike<number> | null;
  tris: number;
};
type Card = { maxX: number; top?: number; bottom?: number; pad?: number; rear?: number; fixed?: number[][][] };
type Outline = { zmin: number; zmax: number; ymin: number; ymax: number };
export function cardTriangles(item: Item, card: Card, env: Outline): Uint8Array;
