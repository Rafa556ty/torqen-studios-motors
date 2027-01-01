// The Huracán model marks its cabin, engine and solid grilles as see-through, and the
// alpha channel of those textures is not opacity. Drawn blended they let the road show
// through the dashboard and seats, so they are drawn solid instead.
const SOLID = /Interior|EngineA|GrilleNoAlpha/i;
const CUTOUT = /GrilleAlpha/i; // real mesh grilles keep their holes, without blending
export function solidHuracanCabin(root) {
  root.traverse(obj => {
    if (!obj.isMesh) return;
    for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
      if (!mat || !mat.transparent) continue;
      const cutout = CUTOUT.test(mat.name);
      if (!cutout && !SOLID.test(mat.name)) continue;
      mat.transparent = false, mat.depthWrite = true, mat.opacity = 1, mat.alphaTest = cutout ? .5 : 0, mat.needsUpdate = true;
    }
  });
}
