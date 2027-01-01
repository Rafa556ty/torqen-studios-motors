// Dealership forecourt for the free-drive lobby: a shopping-centre sized open-air car
// park in front of Torqen Studios Motors, and an exit road west to the highway ramp.
// Car-forward is -z everywhere in the game; the lot's exit road runs along -x.
import {
    cn as Std, in as Mesh, Rt as Instanced, yn as Plane, pt as Box, wt as Cyl, Ft as Ico, an as Basic, bt as Color,
    gt as CanvasTex, On as Repeat, kn as SRGB, Nt as Group, rn as M4, wn as Quat, Kn as V3, Ot as Euler, ht as BufGeo, mt as BufAttr
} from "./index-v6.js";
import { i as mergeGeometries } from "./models3d-v6.js";
import { buildDealership, SUN_DIR, DOORS_X } from "./dealership-v1.js";
export { SUN_DIR, DOORS_X };

export const LOT = { minX: -75, maxX: 75, minZ: -21, maxZ: 75 };
export const ROAD = { minX: -310, maxX: -74, minZ: 3.5, maxZ: 12.5 };
export const ROAD_Z = 8;
export const HIGHWAY_X = -172;
export const CAR_SPOT = { x: 3, z: -10, heading: Math.PI / 2 };
export const SHOWROOM_Z = LOT.minZ - 6;
export const SPAWN = { x: 7.5, z: 6.5, yaw: 0.16 };

// ---- parking plan: double rows of 3 m bays with 7 m lanes between them ----
const BAY = 3, BAY_DEEP = 5.5, ROW_X = [[-66, -6], [6, 66]];
export const ROWS = [15, 20.5, 33, 38.5, 51, 56.5, 69];       // north edge of each row
const COVERED = [38.5, 56.5];                                 // spine lines with a shade roof
const FRONT_ROWS = [[-69, -12], [18, 69]];                    // bays along the pavement

const hash = n => { const t = Math.sin(n * 127.1 + 311.7) * 43758.5453; return t - Math.floor(t); };

function canvasTex(w, h, draw, repeat) {
    const c = document.createElement(`canvas`);
    c.width = w, c.height = h;
    draw(c.getContext(`2d`), w, h);
    const t = new CanvasTex(c);
    t.colorSpace = SRGB, t.anisotropy = 4;
    if (repeat) t.wrapS = t.wrapT = Repeat, t.repeat.set(repeat[0], repeat[1]);
    return t;
}

function asphaltTex(base, speck) {
    return canvasTex(512, 512, (g, w, h) => {
        g.fillStyle = base, g.fillRect(0, 0, w, h);
        for (let i = 0; i < 9000; i++) {
            const v = hash(i * 3.1), s = 1 + hash(i * 7.7) * 2;
            g.fillStyle = v > .5 ? `rgba(255,255,255,${.03 + hash(i) * speck})` : `rgba(0,0,0,${.05 + hash(i * 1.7) * .16})`;
            g.fillRect(hash(i * 1.3) * w, hash(i * 2.9) * h, s, s);
        }
        for (let i = 0; i < 14; i++) {
            g.strokeStyle = `rgba(0,0,0,${.10 + hash(i * 5) * .12})`, g.lineWidth = 1 + hash(i * 9) * 1.5, g.beginPath();
            let x = hash(i * 11) * w, y = hash(i * 13) * h;
            g.moveTo(x, y);
            for (let k = 0; k < 6; k++) x += (hash(i * 17 + k) - .5) * 90, y += (hash(i * 19 + k) - .5) * 90, g.lineTo(x, y);
            g.stroke();
        }
    });
}

function signTex(text, sub, bg, fg, w = 1024, h = 256) {
    return canvasTex(w, h, g => {
        g.fillStyle = bg, g.fillRect(0, 0, w, h);
        g.fillStyle = fg, g.textAlign = `center`, g.textBaseline = `middle`;
        g.font = `900 ${sub ? h * .46 : h * .56}px "Arial Black", Arial, sans-serif`;
        g.fillText(text, w / 2, sub ? h * .4 : h * .52);
        if (sub) g.font = `600 ${h * .17}px Arial, sans-serif`, g.fillText(sub, w / 2, h * .8);
    });
}


// Collects static pieces per material and zone and merges each set into one mesh, so a
// whole car park costs a handful of draw calls.
function makeZones(root) {
    const zones = new Map, m = new M4, q = new Quat, eu = new Euler, p = new V3, one = new V3(1, 1, 1);
    const zone = name => {
        let z = zones.get(name);
        if (z) return z;
        const group = new Group, sets = new Map;
        group.name = name, root.add(group);
        z = {
            group,
            geo(g, mat, x = 0, y = 0, zz = 0, o = {}) {
                if (g.index) { const flat = g.toNonIndexed(); g.dispose(), g = flat; }
                g.applyMatrix4(m.compose(p.set(x, y, zz), q.setFromEuler(eu.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), one));
                const key = mat.uuid + (o.cast === false ? `n` : `c`);
                let set = sets.get(key);
                if (!set) sets.set(key, set = { mat, cast: o.cast !== false, list: [] });
                set.list.push(g);
            },
            box(w, h, d, mat, x, y, zz, o) { z.geo(new Box(w, h, d), mat, x, y, zz, o); },
            flush() {
                for (const { mat, cast, list } of sets.values()) {
                    const g = mergeGeometries(list);
                    for (const part of list) part.dispose();
                    const mesh = new Mesh(g, mat);
                    mesh.castShadow = cast && !mat.isMeshBasicMaterial, mesh.receiveShadow = !mat.isMeshBasicMaterial, group.add(mesh);
                }
                sets.clear();
            }
        };
        zones.set(name, z);
        return z;
    };
    zone.flush = () => { for (const z of zones.values()) z.flush(); };
    return zone;
}

// One fan palm as a single geometry: ringed trunk and drooping fronds, coloured per vertex.
function palmGeometry(low) {
    const pos = [], col = [], tri = (a, b, c, k) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) col.push(...k); };
    const quad = (a, b, c, d, k) => { tri(a, b, c, k), tri(a, c, d, k); };
    const N = low ? 6 : 9, H = 7;
    for (let j = 0; j < 7; j++) for (let i = 0; i < N; i++) {
        const y0 = j * H / 7, y1 = (j + 1) * H / 7, r0 = .24 - j * .013, r1 = r0 - .03, a = i / N * 6.2832, b = (i + 1) / N * 6.2832, lean = y => Math.sin(y / H) * .35;
        const P = (r, t, y) => [Math.cos(t) * r + lean(y), y, Math.sin(t) * r], k = .8 + hash(i + j * 9) * .35;
        quad(P(r0, a, y0), P(r1, a, y1), P(r1, b, y1), P(r0, b, y0), [.27 * k, .19 * k, .12 * k]);
    }
    const fronds = low ? 12 : 22, S = low ? 4 : 6, top = [Math.sin(1) * .35, H, 0];
    for (let f = 0; f < fronds; f++) {
        const a = f * 2.399, up = .95 - f / fronds * 1.25, L = 2.5 + hash(f) * .7, cx = Math.cos(a), cz = Math.sin(a);
        const at = (t, side) => {
            const r = L * t * Math.cos(up * (1 - t)), y = L * (t * Math.sin(up) - t * t * .75), w = side * Math.sin(Math.min(1, t * 1.12 + .08) * 3.1) * .42;
            return [top[0] + cx * r - cz * w, H + y - Math.abs(w) * .55, cz * r + cx * w];
        };
        for (let j = 0; j < S; j++) {
            const t0 = j / S, t1 = (j + 1) / S, k = .75 + hash(f * 3 + j) * .5, c = [.10 * k, .22 * k, .055 * k];
            for (const s of [-1, 1]) quad(at(t0, 0), at(t0, s), at(t1, s), at(t1, 0), c);
        }
    }
    return colored(pos, col);
}
// Leafy shade tree: clumps of displaced spheres over a trunk.
function treeGeometry(low) {
    const pos = [], col = [];
    const put = (g, k) => {
        const p = (g.index ? g.toNonIndexed() : g).attributes.position;
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
            pos.push(x, y, z);
            const v = k ? [.20, .14, .09] : [.07, .15, .045].map(c => c * (.55 + clamp01((y - 2) / 3.2) * .9) * (.8 + hash(Math.round(x * 9) + Math.round(z * 9) * 31) * .4));
            col.push(...v);
        }
    };
    const trunk = new Cyl(.1, .17, 2.4, 7); trunk.translate(0, 1.2, 0), put(trunk, true);
    for (const [x, y, z, r] of [[0, 3.7, 0, 1.5], [1, 3.1, .3, 1.05], [-.9, 3.2, .5, 1.1], [.1, 3, -1, 1.05], [-.3, 4.6, -.2, .95]]) {
        const g = new Ico(r, low ? 1 : 2), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const a = p.getX(i), b = p.getY(i), c = p.getZ(i), n = 1 + Math.sin(a * 7 + x * 5) * Math.sin(b * 8) * Math.sin(c * 7 + z) * .22;
            p.setXYZ(i, a * n + x, b * n * .86 + y, c * n + z);
        }
        put(g, false);
    }
    return colored(pos, col);
}
const clamp01 = v => Math.max(0, Math.min(1, v));
function colored(pos, col) {
    const g = new BufGeo;
    g.setAttribute(`position`, new BufAttr(new Float32Array(pos), 3)), g.setAttribute(`color`, new BufAttr(new Float32Array(col), 3)), g.computeVertexNormals();
    return g;
}

// Which bay holds which car. Everyday cars fill the car park, supercars stand along the pavement.
function parkingPlan(low) {
    const plan = new Map, put = (key, x, z, ry) => { if (!plan.has(key)) plan.set(key, []); plan.get(key).push({ x, z, ry }); };
    const daily = [`sedan`, `suv`, `hatch`, `suv`, `sedan`, `pickup`], share = low ? .17 : .34;
    let n = 0;
    for (const z of ROWS) for (const [x0, x1] of ROW_X) for (let x = x0 + BAY / 2; x < x1; x += BAY) {
        n++;
        if (hash(n * 1.37) > share) continue;
        put(daily[Math.floor(hash(n * 5.1) * daily.length)], x + (hash(n * 3) - .5) * .24, z + BAY_DEEP / 2 + (hash(n * 7) - .5) * .4, (hash(n * 11) > .5 ? 0 : Math.PI) + (hash(n * 13) - .5) * .05);
    }
    const stars = low ? [[`ferrari`, 22.5], [`porsche`, -16.5], [`mustang`, 28.5]]
        : [[`ferrari`, 19.5], [`porsche`, 25.5], [`mustang`, 28.5], [`bugatti`, 34.5], [`ferrari`, -13.5], [`mustang`, -19.5], [`porsche`, -22.5], [`bugatti`, -31.5]];
    for (const [key, x] of stars) put(key, x, LOT.minZ + 3.1, Math.PI);
    for (const [key, x, z, ry] of low ? [] : [[`bugatti`, -8.5, SHOWROOM_Z - 6, .7], [`ferrari`, 8.5, SHOWROOM_Z - 6, -.7], [`porsche`, 25, SHOWROOM_Z - 6.5, .5]]) put(key, x, z, ry);
    return plan;
}
const PAINTS = [0xf1f2f3, 0x17181b, 0x8d9298, 0xc9ccd0, 0x5b6067, 0x1d3a63, 0x7b1219, 0xe9e6dc, 0x2f3b34, 0xb7a98c];

export function buildWorld(low, mirror = 0) {
    const group = new Group;
    group.name = `dealership-lobby`;
    const colliders = [], zone = makeZones(group), open = zone(`lot`), far = zone(`behind`);
    const solid = (minX, maxX, minZ, maxZ) => colliders.push({ minX, maxX, minZ, maxZ });
    const ground = (w, d, mat, x, y, z, offset = 0) => {
        const m = new Mesh(new Plane(w, d), mat);
        m.rotation.x = -Math.PI / 2, m.position.set(x, y, z), m.receiveShadow = true, group.add(m);
        if (offset) mat.polygonOffset = true, mat.polygonOffsetFactor = mat.polygonOffsetUnits = -offset;
        return m;
    };
    const instances = (geo, mat, list, cast = true, parent = group) => {
        const mesh = new Instanced(geo, mat, list.length), m = new M4, q = new Quat, p = new V3, s = new V3, e = new Euler;
        list.forEach((o, i) => mesh.setMatrixAt(i, m.compose(p.set(o.x, o.y ?? 0, o.z), q.setFromEuler(e.set(0, o.ry ?? 0, 0)), s.setScalar(o.s ?? 1))));
        mesh.castShadow = cast, mesh.receiveShadow = false, parent.add(mesh);
        return mesh;
    };
    const W = LOT.maxX - LOT.minX, D = LOT.maxZ - LOT.minZ, MZ = (LOT.minZ + LOT.maxZ) / 2;

    // ---- ground ----
    const verge = new Std({ map: canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = `#56693f`, g.fillRect(0, 0, w, h);
        for (let i = 0; i < 2600; i++) g.fillStyle = hash(i) > .55 ? `rgba(128,150,84,.4)` : `rgba(50,66,38,.4)`, g.fillRect(hash(i * 3) * w, hash(i * 5) * h, 2 + hash(i * 7) * 3, 2 + hash(i * 9) * 3);
    }, [150, 110]), roughness: 1 });
    ground(1300, 1000, verge, -100, -.03, 0);
    const lotTex = asphaltTex(`#3a3d41`, .07);
    lotTex.wrapS = lotTex.wrapT = Repeat, lotTex.repeat.set(22, 14);
    ground(W + 1, D + .5, new Std({ map: lotTex, roughness: .9, metalness: .02 }), 0, 0, MZ, 1);
    const roadTex = asphaltTex(`#2b2d30`, .05);
    roadTex.wrapS = roadTex.wrapT = Repeat, roadTex.repeat.set(40, 1.6);
    const roadLen = ROAD.maxX - ROAD.minX, roadX = (ROAD.minX + ROAD.maxX) / 2;
    ground(roadLen, ROAD.maxZ - ROAD.minZ, new Std({ map: roadTex, roughness: .9, metalness: .02 }), roadX, .004, ROAD_Z, 2);
    // brick paving in front of the building
    const paverTex = canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = `#6f665d`, g.fillRect(0, 0, w, h);
        for (let r = 0; r < 16; r++) for (let c = -1; c < 8; c++) {
            const v = 150 + hash(r * 31 + c * 7) * 46;
            g.fillStyle = `rgb(${v + 12},${v},${v - 14})`, g.fillRect(c * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14);
        }
    }, [W / 2, 3]);
    ground(W, 6.2, new Std({ map: paverTex, roughness: .82 }), 0, .012, SHOWROOM_Z + 3, 2);

    // ---- painted markings, as geometry so they stay sharp at any distance ----
    const layer = (color, f) => { const m = new Basic({ color }); m.polygonOffset = true, m.polygonOffsetFactor = m.polygonOffsetUnits = -f; return m; };
    const paint = layer(0xd9d9d2, 4), amber = layer(0xe0a606, 4), blue = layer(0x1f5fae, 3);
    const mark = (w, d, mat, x, z, ry = 0) => { const g = new Plane(w, d); g.rotateX(-Math.PI / 2), open.geo(g, mat, x, .014, z, { ry, cast: false }); };
    const bays = (x0, x1, z) => { for (let x = x0; x <= x1 + .01; x += BAY) mark(.12, BAY_DEEP - .2, paint, x, z + BAY_DEEP / 2); };
    for (const z of ROWS) for (const [x0, x1] of ROW_X) bays(x0, x1, z);
    for (const [x0, x1] of FRONT_ROWS) bays(x0, x1, LOT.minZ + .4);
    for (const z of [20.5, 38.5, 56.5]) for (const [x0, x1] of ROW_X) mark(x1 - x0, .12, paint, (x0 + x1) / 2, z);
    for (let i = 0; i < 4; i++) mark(BAY - .14, BAY_DEEP - .3, blue, 18 + BAY * (14.5 - i), LOT.minZ + .4 + BAY_DEEP / 2); // reserved bays
    const arrow = (x, z, ry) => {
        const g = new BufGeo, v = [[-1.9, -.16], [.5, -.16], [.5, .16], [-1.9, -.16], [.5, .16], [-1.9, .16], [.5, -.55], [1.9, 0], [.5, .55]];
        const p = new Float32Array(27), n = new Float32Array(27);
        v.forEach(([a, b], i) => { p[i * 3] = a, p[i * 3 + 2] = -b, n[i * 3 + 1] = 1; });
        g.setAttribute(`position`, new BufAttr(p, 3)), g.setAttribute(`normal`, new BufAttr(n, 3)), g.setAttribute(`uv`, new BufAttr(new Float32Array(18), 2));
        open.geo(g, paint, x, .014, z, { ry, cast: false });
    };
    for (let x = -66; x <= 60; x += 21) arrow(x, ROAD_Z + 2.1, Math.PI), arrow(x + 9, -1.2, 0);
    for (const z of [29.5, 47.5, 65.5]) for (const x of [-50, -22, 22, 50]) arrow(x, z, x % 4 ? Math.PI : 0);
    for (const x of [-70.5, 70.5]) for (const z of [24, 42, 60]) arrow(x, z, Math.PI / 2);
    for (let x = -64; x < 72; x += 6) mark(2.6, .14, paint, x, 3.4);            // middle line of the front avenue
    mark(8.4, .14, amber, CAR_SPOT.x, CAR_SPOT.z - 2.3), mark(8.4, .14, amber, CAR_SPOT.x, CAR_SPOT.z + 2.3);
    for (const s of [-1, 1]) mark(.14, 4.74, amber, CAR_SPOT.x + s * 4.2, CAR_SPOT.z);
    for (let i = 0; i < 8; i++) mark(.55, 4.6, paint, -8.4 + i * 1.05, -18.4);  // crossing to the doors
    for (let i = 0; i < 7; i++) mark(.55, 5.4, paint, -3.3 + i * 1.1, 29.5), mark(.55, 5.4, paint, -3.3 + i * 1.1, 47.5);
    mark(.45, ROAD.maxZ - ROAD.minZ - .4, paint, LOT.minX + .6, ROAD_Z);
    for (let x = ROAD.maxX - 6; x > ROAD.minX; x -= 9) mark(3.6, .16, paint, x, ROAD_Z);
    for (const z of [ROAD.minZ + .35, ROAD.maxZ - .35]) mark(roadLen, .14, amber, roadX, z);

    // ---- kerbs and hedges ----
    const kerb = new Std({ color: 0xb9bcc0, roughness: .85 }), black = new Std({ color: 0x1c1d1f, roughness: .8 }), hedge = new Std({ color: 0x2c4f2c, roughness: 1 });
    for (let x = LOT.minX; x < LOT.maxX; x += 1.5) open.box(1.5, .16, .3, (x / 1.5) % 2 ? kerb : black, x + .75, .08, LOT.minZ, { cast: false });
    const edge = (x0, x1, z0, z1) => {
        const along = Math.abs(x1 - x0) > 1, w = along ? x1 - x0 : .5, d = along ? .5 : z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        open.box(w, .16, d, kerb, cx, .08, cz, { cast: false });
        open.box(along ? w - .2 : .9, .95, along ? .9 : d - .2, hedge, cx + (along ? 0 : Math.sign(cx) * .75), .5, cz + (along ? .75 : 0));
    };
    edge(LOT.minX, LOT.maxX, LOT.maxZ + .25, LOT.maxZ + .25);
    edge(LOT.maxX + .25, LOT.maxX + .25, LOT.minZ, LOT.maxZ);
    edge(LOT.minX - .25, LOT.minX - .25, LOT.minZ, ROAD.minZ - .2);
    edge(LOT.minX - .25, LOT.minX - .25, ROAD.maxZ + .2, LOT.maxZ);
    for (const s of [-1, 1]) far.box(W / 2 - 37, .95, .9, hedge, s * (W / 2 + 37) / 2, .5, SHOWROOM_Z - .5);
    for (const z of [ROAD.minZ - .3, ROAD.maxZ + .3]) open.box(roadLen, .16, .4, kerb, roadX, .08, z, { cast: false });

    // ---- building ----
    const shop = buildDealership({ group, zone, solid, front: SHOWROOM_Z, mirror });

    // ---- planted islands at the row ends, lamps, shade roofs ----
    const steel = new Std({ color: 0x2a2d31, roughness: .5, metalness: .7 }), white = new Std({ color: 0xeef0f2, roughness: .45, metalness: .15 });
    const lamp = new Basic({ color: 0xfff1cf, toneMapped: false }), soil = new Std({ color: 0x5b6b3c, roughness: 1 });
    const palms = [], trees = [];
    const post = (x, z, ry, double) => {
        open.geo(new Cyl(.08, .13, 8.6, 10), steel, x, 4.3, z), open.geo(new Cyl(.3, .34, .5, 12), kerb, x, .25, z);
        for (const s of double ? [1, -1] : [1]) {
            const dx = Math.sin(ry) * s, dz = Math.cos(ry) * s;
            open.box(1.8, .09, .14, steel, x + dx * .85, 8.55, z + dz * .85, { ry: ry - Math.PI / 2 });
            open.box(.8, .07, .32, lamp, x + dx * 1.6, 8.47, z + dz * 1.6, { ry: ry - Math.PI / 2, cast: false });
        }
        solid(x - .34, x + .34, z - .34, z + .34);
    };
    const island = (x, z, d) => {
        open.box(1.5, .17, d, kerb, x, .085, z, { cast: false }), open.box(1.2, .2, d - .3, soil, x, .1, z, { cast: false });
        for (const s of [-1, 1]) solid(x - .75, x + .75, z + s * (d / 2 - .75) - .75, z + s * (d / 2 - .75) + .75);
        for (let k = -d / 2 + 1; k < d / 2; k += 2) solid(x - .75, x + .75, z + k - 1, z + Math.min(d / 2, k + 1));
    };
    for (const [z0, d] of [[15, 11], [33, 11], [51, 11], [69, 5.5]]) {
        const z = z0 + d / 2;
        for (const x of [-67, -5, 5, 67]) {
            island(x, z, d - .6);
            (Math.abs(x) < 10 ? palms : trees).push({ x, z: z - d * .3, y: .15, s: .9 + hash(x + z) * .3, ry: hash(x * z) * 6 });
            if (d > 6) (Math.abs(x) < 10 ? palms : trees).push({ x, z: z + d * .3, y: .15, s: .85 + hash(x - z) * .3, ry: hash(x * z + 1) * 6 });
            post(x, z, 0, true);
        }
    }
    for (const z of COVERED) for (const [x0, x1] of ROW_X) {
        for (let x = x0; x <= x1; x += BAY * 4) {
            open.box(.26, 3, .26, white, x, 1.5, z), solid(x - .2, x + .2, z - .2, z + .2);
            for (const s of [-1, 1]) open.box(.16, .2, 5.5, white, x, 3.28, z + s * 2.65, { rx: -s * .13 });
        }
        for (const s of [-1, 1]) open.box(x1 - x0 + 1.4, .08, 5.6, white, (x0 + x1) / 2, 3.46, z + s * 2.68, { rx: -s * .13 });
        open.box(x1 - x0 + 1.4, .1, .5, steel, (x0 + x1) / 2, 3.12, z);
    }
    for (const x of [-60, -40, 40, 60]) post(x, -21.9, 0, false);
    for (let x = ROAD.maxX - 14; x > ROAD.minX + 20; x -= 34) post(x, ROAD.maxZ + 1.3, Math.PI, false), post(x - 17, ROAD.minZ - 1.3, 0, false);
    // wheel stops in the front row
    for (const [x0, x1] of FRONT_ROWS) for (let x = x0 + BAY / 2; x < x1; x += BAY) open.box(1.7, .12, .16, kerb, x, .06, LOT.minZ + .75, { cast: false });

    // ---- pavement furniture: palms in planters, bollards, flags ----
    const chrome = new Std({ color: 0xd8dbe0, roughness: .22, metalness: .92 }), pot = new Std({ color: 0x2c2f34, roughness: .5, metalness: .3 });
    for (const x of [-30, -24, -8.5, 8.5, 24, 30]) {
        open.box(1.5, .75, 1.5, pot, x, .375, SHOWROOM_Z + 3.7), open.box(1.3, .08, 1.3, hedge, x, .78, SHOWROOM_Z + 3.7);
        palms.push({ x, y: .7, z: SHOWROOM_Z + 3.7, s: .62, ry: hash(x) * 6 }), solid(x - .78, x + .78, SHOWROOM_Z + 2.92, SHOWROOM_Z + 4.48);
    }
    for (let x = -11; x <= 17; x += 2) if (x < -9 || x > 0) open.geo(new Cyl(.07, .07, .95, 12), chrome, x, .47, LOT.minZ - .6), solid(x - .1, x + .1, LOT.minZ - .7, LOT.minZ - .5);
    const flags = [0xa80f1e, 0x111317, 0xf2f3f5];
    for (let i = 0; i < 6; i++) {
        const x = (i < 3 ? -46 : 41) + (i % 3) * 2.6, z = LOT.minZ - 2;
        open.geo(new Cyl(.05, .08, 11, 8), chrome, x, 5.5, z), solid(x - .12, x + .12, z - .12, z + .12);
        const cloth = new Plane(1.7, 3.2, 8, 1), p = cloth.attributes.position;
        for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin((p.getX(k) + .85) * 2.6 + i) * .14 * (p.getX(k) + .85));
        cloth.computeVertexNormals(), open.geo(cloth, new Std({ color: flags[i % 3], roughness: .75, side: 2 }), x + .9, 9.2, z);
    }

    // ---- exit gate and highway signs ----
    open.box(2.2, 2.6, 2.2, white, LOT.minX - 2.2, 1.3, ROAD.minZ - 1.9), open.box(2.6, .14, 2.6, steel, LOT.minX - 2.2, 2.68, ROAD.minZ - 1.9);
    solid(LOT.minX - 3.4, LOT.minX - 1, ROAD.minZ - 3.1, ROAD.minZ - .7);
    open.box(.3, 1.1, .3, steel, LOT.minX - 2, .55, ROAD.minZ - .45);
    const arm = new Group;
    arm.position.set(LOT.minX - 2, 1.05, ROAD.minZ - .45);
    const armMat = new Std({ map: canvasTex(256, 16, (g, w, h) => {
        for (let i = 0; i < 8; i++) g.fillStyle = i % 2 ? `#ffffff` : `#d21f2b`, g.fillRect(i * w / 8, 0, w / 8, h);
    }), roughness: .5 });
    const bar = new Mesh(new Box(.12, .12, ROAD.maxZ - ROAD.minZ), armMat);
    bar.position.z = (ROAD.maxZ - ROAD.minZ) / 2, bar.castShadow = true, arm.add(bar), group.add(arm);
    const green = new Basic({ map: signTex(`RODOVIA`, `SIGA EM FRENTE  ·  HIGHWAY`, `#0d6b3a`, `#ffffff`, 1024, 320), toneMapped: false }), board = new Std({ color: 0x0d6b3a, roughness: .6 });
    for (const x of [LOT.minX - 27, HIGHWAY_X + 12]) {
        for (const z of [ROAD.minZ - 1.1, ROAD.maxZ + 1.1]) open.geo(new Cyl(.16, .2, 6.6, 10), steel, x, 3.3, z), solid(x - .3, x + .3, z - .3, z + .3);
        open.box(.3, .3, ROAD.maxZ - ROAD.minZ + 2.6, steel, x, 6.5, ROAD_Z), open.box(.12, 2.5, 7.6, board, x, 5.2, ROAD_Z);
        open.geo(new Plane(7.4, 2.3), green, x + .08, 5.2, ROAD_Z, { ry: Math.PI / 2, cast: false });
    }
    const rail = new Std({ color: 0xb4b8be, roughness: .35, metalness: .85 });
    for (const z of [ROAD.minZ - .75, ROAD.maxZ + .75]) {
        open.box(roadLen - 12, .3, .06, rail, roadX - 6, .62, z);
        for (let x = ROAD.maxX - 14; x > ROAD.minX; x -= 4) open.box(.1, .7, .1, steel, x, .35, z, { cast: false });
    }

    // ---- planting around the lot and along the exit road ----
    for (let x = -70; x <= 70; x += 10) trees.push({ x: x + hash(x) * 3, z: LOT.maxZ + 4 + hash(x * 2) * 3, s: 1.2 + hash(x * 3) * .6, ry: x });
    for (let z = -14; z <= 70; z += 10) trees.push({ x: LOT.maxX + 4 + hash(z) * 3, z, s: 1.2 + hash(z * 3) * .5, ry: z }), z > 20 && trees.push({ x: LOT.minX - 4 - hash(z) * 3, z, s: 1.2 + hash(z * 5) * .5, ry: z });
    for (let x = ROAD.maxX - 16; x > ROAD.minX; x -= 15) palms.push({ x, z: ROAD.maxZ + 4, s: 1.05 + hash(x) * .3, ry: x }), palms.push({ x: x - 7, z: ROAD.minZ - 4, s: 1.05 + hash(x * 2) * .3, ry: x * 2 });
    const plant = new Std({ vertexColors: true, roughness: .9, side: 2 });
    instances(palmGeometry(low), plant, palms), instances(treeGeometry(low), plant, trees);
    for (const t of [...palms, ...trees]) if (t.y === undefined) solid(t.x - .3, t.x + .3, t.z - .3, t.z + .3);

    // ---- skyline ----
    const facade = (a, b, c) => new Std({ map: canvasTex(128, 128, (g, w, h) => {
        g.fillStyle = a, g.fillRect(0, 0, w, h);
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) g.fillStyle = hash(x * 3 + y * 17 + w) > .3 ? b : c, g.fillRect(x * 16 + 2, y * 16 + 3, 13, 11);
    }, [1, 1]), roughness: .3, metalness: .35 });
    const skins = [facade(`#8fa0ad`, `#3f6482`, `#5d86a6`), facade(`#c9c3b6`, `#4a5a68`, `#7d8f9d`), facade(`#56616b`, `#253a4d`, `#3d5a74`)];
    const tower = (x, z, w, d, h, k) => {
        const put = (a, b, hh, y) => { const g = new Box(a, hh, b), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round(a / 9), uv.getY(i) * Math.round(hh / 12)); (z < SHOWROOM_Z ? far : open).geo(g, skins[k % 3], x, y + hh / 2, z, { cast: false }); };
        put(w, d, h * .72, 0), put(w * .76, d * .76, h * .28, h * .72), (z < SHOWROOM_Z ? far : open).box(.8, h * .16, .8, steel, x, h * 1.08, z, { cast: false });
    };
    [[-150, 170, 26, 24, 96], [-108, 205, 22, 22, 128], [-62, 178, 30, 20, 70], [-18, 215, 24, 24, 150], [34, 185, 28, 22, 88], [78, 210, 22, 26, 118], [126, 175, 30, 24, 76], [168, 120, 24, 30, 104], [175, 50, 26, 26, 82],
        [-120, -95, 26, 26, 92], [-165, -130, 24, 24, 124], [95, -110, 28, 24, 86], [140, -75, 24, 28, 112], [20, -170, 30, 24, 78], [-60, -150, 24, 24, 66]].forEach((t, i) => tower(...t, i));

    zone.flush();

    // ---- parked cars, instanced per model ----
    const plan = parkingPlan(low), cars = [], farCars = [];
    const park = (key, model) => {
        const spots = plan.get(key) ?? [], root = new M4, local = new M4, boxes = [];
        model.updateMatrixWorld(true), root.copy(model.matrixWorld).invert();
        const scale = new M4().makeScale(model.scale.x, model.scale.y, model.scale.z);
        const kinds = { paint: [], trim: [], glass: [] }, own = [];
        let half = [.95, 2.35];
        model.traverse(o => {
            if (!o.isMesh || !o.visible || Array.isArray(o.material)) return;
            const mat = o.material, name = mat.name || ``;
            if (!o.geometry.attributes.position || /shadow|halo|glow/i.test(o.name)) return;
            local.multiplyMatrices(scale, root).multiply(o.matrixWorld);
            if (mat.map || !/sedan|suv|hatch|pickup/.test(key)) { own.push([o.geometry, mat, local.clone()]); return; }
            if (/interior|leather|seat|caliper|chassis/i.test(name)) return;
            // Plain-coloured traffic models fold into three meshes: paint, trim and glass.
            const src = o.geometry, p = src.attributes.position, n = src.attributes.normal, ix = src.index, count = ix ? ix.count : p.count;
            const kind = mat.transparent || /glass/i.test(name) ? `glass` : /^paint/i.test(name) ? `paint` : `trim`;
            const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), v = new V3;
            for (let i = 0; i < count; i++) {
                const k = ix ? ix.getX(i) : i;
                v.fromBufferAttribute(p, k).applyMatrix4(local).toArray(pos, i * 3), v.fromBufferAttribute(n, k).transformDirection(local).toArray(nor, i * 3);
                col[i * 3] = mat.color.r, col[i * 3 + 1] = mat.color.g, col[i * 3 + 2] = mat.color.b;
                if (Math.abs(pos[i * 3]) < 1.2) half = [Math.max(half[0], Math.abs(pos[i * 3])), Math.max(half[1], Math.abs(pos[i * 3 + 2]))];
            }
            const g = new BufGeo;
            g.setAttribute(`position`, new BufAttr(pos, 3)), g.setAttribute(`normal`, new BufAttr(nor, 3)), kind === `trim` && g.setAttribute(`color`, new BufAttr(col, 3));
            kinds[kind].push(g);
        });
        const mats = {
            paint: new Std({ color: 0xffffff, roughness: .24, metalness: .45 }), trim: new Std({ vertexColors: true, roughness: .5, metalness: .3 }),
            glass: new Std({ color: 0x0b1015, roughness: .05, metalness: .7 })
        };
        const merged = {};
        for (const k in kinds) merged[k] = kinds[k].length ? mergeGeometries(kinds[k]) : null, kinds[k].forEach(g => g.dispose());
        // Chunks let the cars behind the camera, and the far rows in the glass, be skipped.
        const chunks = new Map;
        for (const s of spots) { const id = (s.x < 0 ? 0 : 1) + (s.z > 31 ? 2 : 0); chunks.has(id) ? chunks.get(id).push(s) : chunks.set(id, [s]); }
        for (const [id, list] of chunks) {
            const at = list.map(s => ({ ...s, y: s.z < SHOWROOM_Z ? .08 : 0 })), made = [];
            for (const k in merged) if (merged[k]) {
                const mesh = instances(merged[k], mats[k], at, k !== `glass`);
                if (k === `paint`) at.forEach((s, i) => mesh.setColorAt(i, new Color(PAINTS[Math.floor(hash(s.x * 3.7 + s.z * 1.9) * PAINTS.length)])));
                made.push(mesh);
            }
            for (const [g, mat, m] of own) {
                const mesh = instances(g, mat, at), full = new M4;
                at.forEach((s, i) => { mesh.getMatrixAt(i, full), mesh.setMatrixAt(i, full.multiply(m)); });
                mesh.userData.shared = true, made.push(mesh);
            }
            (id > 1 ? farCars : cars).push(...made);
            for (const m of made) if (at.every(s => s.z < SHOWROOM_Z)) m.castShadow = false;
        }
        for (const s of spots) if (s.z > SHOWROOM_Z) boxes.push({ minX: s.x - half[0], maxX: s.x + half[0], minZ: s.z - half[1], maxZ: s.z + half[1], other: true });
        return boxes;
    };

    let lift = 0;
    return {
        group, colliders, arm, fleet: [...plan.keys()], park,
        reflect(renderer, scene, camera) { shop.reflect(renderer, scene, camera, [shop.building, far.group, ...farCars]); },
        // The barrier lifts as the car nears the gate.
        update(dt, carX, carZ, driving) {
            const near = driving && carX < LOT.minX + 16 && carZ > ROAD.minZ - 4 && carZ < ROAD.maxZ + 4;
            lift += ((near ? 1 : 0) - lift) * (1 - Math.exp(-3.5 * dt));
            arm.rotation.x = -lift * 1.45;
            return lift;
        },
        dispose() {
            group.traverse(o => {
                if (!o.isMesh) return;
                o.isInstancedMesh && o.dispose();
                if (o.userData.shared) return;              // geometry and textures belong to the cached car model
                o.geometry.dispose();
                if (Array.isArray(o.material)) { o.material.forEach(m => m.dispose()); return; }
                o.material.map?.dispose(), o.material.dispose();
            });
            shop.dispose(), group.removeFromParent();
        }
    };
}
