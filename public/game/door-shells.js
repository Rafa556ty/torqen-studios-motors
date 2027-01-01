// Finds which shells of a car model belong to the driver's door. Plain math, no three.js.

// Shells of a mesh joined only across edges that exactly two triangles share. Where the
// door card and the body meet at the seal, four triangles share the edge: that is the cut.
export function edgeShells(local, idx, tris) {
    const n = local.length / 3, ids = new Int32Array(n), seen = new Map;
    for (let i = 0; i < n; i++) {
        const key = ((Math.round(local[i * 3] * 4000) + 32768) * 65536 + Math.round(local[i * 3 + 1] * 4000) + 32768) * 65536 + Math.round(local[i * 3 + 2] * 4000) + 32768;
        let id = seen.get(key);
        if (id === undefined) seen.set(key, id = seen.size);
        ids[i] = id;
    }
    const edges = new Map;
    for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) {
        const a = ids[idx ? idx[t * 3 + k] : t * 3 + k], b = ids[idx ? idx[t * 3 + (k + 1) % 3] : t * 3 + (k + 1) % 3];
        if (a === b) continue;
        const key = Math.min(a, b) * n + Math.max(a, b), list = edges.get(key);
        list ? list.push(t) : edges.set(key, [t]);
    }
    const parent = Int32Array.from({ length: tris }, (_, i) => i);
    const find = i => { while (parent[i] !== i) parent[i] = parent[parent[i]], i = parent[i]; return i; };
    for (const list of edges.values()) if (list.length === 2) {
        const a = find(list[0]), b = find(list[1]);
        if (a !== b) parent[b] = a;
    }
    return parent.map((_, i) => find(i));
}

// Marks the triangles of every shell that lies wholly inside the door with 1, and those
// inside one of the `card.fixed` boxes, which belong to the body, with 2.
export function cardTriangles({ mesh, local, idx, tris }, card, env, debug) {
    const shell = edgeShells(local, idx, tris), boxes = new Map;
    for (let t = 0; t < tris; t++) {
        let b = boxes.get(shell[t]);
        if (!b) boxes.set(shell[t], b = { min: [9, 9, 9], max: [-9, -9, -9], tris: 0 });
        b.tris++;
        for (let k = 0; k < 3; k++) {
            const i = idx ? idx[t * 3 + k] : t * 3 + k;
            for (let c = 0; c < 3; c++) b.min[c] = Math.min(b.min[c], local[i * 3 + c]), b.max[c] = Math.max(b.max[c], local[i * 3 + c]);
        }
    }
    const pad = card.pad ?? .02;
    const inside = (b, min, max) => b.min.every((v, c) => v >= min[c]) && b.max.every((v, c) => v <= max[c]);
    for (const b of boxes.values()) {
        b.door = inside(b, [-9, card.bottom ?? env.ymin, env.zmin - pad], [card.maxX, card.top ?? env.ymax + pad, env.zmax + pad]);
        b.fixed = (card.fixed ?? []).some(([min, max]) => inside(b, min, max));
        if (debug) (debug.shells ??= []).push([mesh.material.name.slice(-20), b.door, b.tris, ...[...b.min, ...b.max].map(v => +v.toFixed(3))]);
    }
    return Uint8Array.from(shell, id => boxes.get(id).fixed ? 2 : boxes.get(id).door ? 1 : 0);
}
