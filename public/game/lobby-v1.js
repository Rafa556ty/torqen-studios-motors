// Free-drive lobby: the player starts on foot in the dealership lot, opens the
// driver's door of the car they picked, gets in, finds the start button, starts
// the engine, shuts the door and drives out to the highway.
import {
    cn as Std, in as Mesh, wt as Cyl, an as Basic, Kn as V3, rn as M4, wn as Quat,
    ht as BufGeo, mt as BufAttr, Ot as Euler, Nt as Group, ft as Box3, gt as CanvasTex, kn as SRGB, yn as Plane, pt as Box
} from "./index-v6.js";
import { r as steerAngle } from "./models3d-v6.js";
import { cardTriangles } from "./door-shells.js";
import { buildWorld, LOT, ROAD, ROAD_Z, HIGHWAY_X, CAR_SPOT, SPAWN, SHOWROOM_Z, SUN_DIR, DOORS_X } from "./lobby-world-v1.js";

// ---- feel ----
const WALK_SPEED = 3.4, RUN_SPEED = 5.8, EYE_HEIGHT = 1.68, BODY_RADIUS = .36;
const REACH = 2.3;            // how close to the door handle the player must stand
const AIM_CONE = .075;         // radians around the start button that count as aiming at it
const DOOR_TIME = .85, ENTER_TIME = 1.7, LID_TIME = .4;
const ACCEL = 5.2, BRAKE = 13, DRAG = .55, LOT_TOP = 24, REVERSE_TOP = 5, WHEELBASE = 2.7, STEER_LOCK = .55;
const HANDOFF_KMH = 70;

const DOORS = {
    svj: `scissor`, revuelto: `scissor`, veneno: `scissor`, jesko: `helix`,
    laferrari: `butterfly`, valhalla: `butterfly`, tourbillon: `butterfly`, "utopia-roadster": `butterfly`,
    huayra: `gull`, valkyrie: `gull`
};
// Per-car corrections to the door search, only where a model needs them.
const DOOR_TUNE = {
    revuelto: { cleanContours: true, depth: .3, fixedRearGlass: true, fixedSill: true },
    laferrari: { weldedContour: true },
    jesko: { noSlice: true, card: { maxX: -.53 } },
    urus: { cleanContours: true, rayZ: [-.65, -.4, -.2], maxSkinStart: -.2, pad: .035, depth: .3, fixedRearGlass: true, rearGlassFrom: .3, fixedRearDoorFrom: .15, noSlice: true, card: { maxX: -.686, top: 1.36, bottom: .22, rear: .155, fixed: [[[-.74, .42, .03], [-.71, .53, .2]]] } },
    "chiron-ss300": { cleanContours: true, depth: .3, reach: .14, pad: .035, sliceShare: .3, interiorLimit: -.67 },
    chiron: { weldedChiron: true },
    "huracan-evo": { depth: .37, fixedRearGlass: true, rearGlassFrom: .2 },
    "mustang-rtr": { cleanContours: true, depth: .43, reach: .18, sliceShare: .3 }
};
// Where the start button sits, as an offset from the driver's eyes.
const START_SPOTS = {
    console: [.36, -.42, -.5], consoleLow: [.37, -.5, -.36], wheel: [-.07, -.33, -.4], wheelRight: [.08, -.33, -.4], dash: [.25, -.3, -.56]
};
// Lamborghinis start under a red flip cover on the console; Ferrari and Bugatti on the steering wheel.
const FLIP = new Set([`revuelto`, `svj`, `veneno`, `huracan-evo`, `urus`]);
const BUTTON_STYLE = { laferrari: `ferrari`, chiron: `bugatti`, "chiron-ss300": `bugatti`, "voiture-noire": `bugatti`, tourbillon: `bugatti` };
const START_KIND = {
    revuelto: `console`, svj: `console`, veneno: `console`, "huracan-evo": `console`, urus: `console`, jesko: `console`,
    huayra: `console`, "utopia-roadster": `console`, valhalla: `console`,
    m2: `consoleLow`, "m4-competition": `consoleLow`, "m8-competition": `consoleLow`,
    laferrari: `wheel`, valkyrie: `wheel`, chiron: `wheelRight`, "chiron-ss300": `wheelRight`, "voiture-noire": `wheelRight`, tourbillon: `wheelRight`,
    "mustang-rtr": `dash`, demon: `dash`
};

const TEXT = {
    pt: {
        walk: `Vá até o seu carro e abra a porta do motorista`, open: `Abrir porta`, close: `Fechar porta`, enter: `Entrar no carro`, exit: `Sair do carro`,
        find: `Olhe em volta e mire no botão de partida para ligar o carro`, findLid: `Mire na tampa vermelha do console e levante`, findUnder: `Agora mire no botão START e aperte`, lift: `Levantar a tampa`, start: `Ligar o motor`, shut: `Feche a porta para sair dirigindo`,
        drive: `Dirija pelo estacionamento e siga as placas até a rodovia`, skip: `Ir direto para a rodovia`, cam: `Câmera`,
        lookTouch: `Arraste o dedo para olhar`, lookMouse: `Segure o botão direito do mouse e arraste para olhar`, move: `WASD para andar · Shift para correr`,
        driveKeys: `W/S acelerar e frear · A/D virar · C câmera`, other: `Este não é o seu carro`, closed: `Concessionária fechada`, highway: `Rodovia`
    },
    en: {
        walk: `Walk to your car and open the driver's door`, open: `Open door`, close: `Close door`, enter: `Get in`, exit: `Get out`,
        find: `Look around and aim at the start button to start the car`, findLid: `Aim at the red cover on the console and lift it`, findUnder: `Now aim at the START button and press it`, lift: `Lift the cover`, start: `Start engine`, shut: `Close the door to drive away`,
        drive: `Drive through the lot and follow the signs to the highway`, skip: `Go straight to the highway`, cam: `Camera`,
        lookTouch: `Drag a finger to look`, lookMouse: `Hold the right mouse button and drag to look`, move: `WASD to walk · Shift to run`,
        driveKeys: `W/S throttle and brake · A/D steer · C camera`, other: `This is not your car`, closed: `Dealership closed`, highway: `Highway`
    }
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const angleLerp = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

// ---------------------------------------------------------------------------
// Car scan: one pass over the model, in car space, that cuts the driver's door
// out of the body and finds the surface the start button sits on.
// ---------------------------------------------------------------------------
function measureCar(s3, eye) {
    const car = s3.player;
    // Bodywork only: light cones, halos and flames hang off the same group.
    const box = new Box3, part = new Box3, size = new V3;
    car.traverse(o => {
        if (!o.isMesh || !o.visible || !o.material?.isMeshStandardMaterial || o.material.depthWrite === false || o.userData.cabinOnly) return;
        part.setFromObject(o), part.getSize(size);
        if (size.x < 3 && size.z < 7 && size.y < 2.6 && Math.abs(part.min.z) < 4 && Math.abs(part.max.z) < 4) box.union(part);
    });
    if (box.isEmpty()) box.set(new V3(-1, 0, -2.3), new V3(1, 1.25, 2.3));
    const half = Math.min(1.2, Math.max(-box.min.x, box.max.x)), height = Math.min(2, box.max.y);
    const p = new V3;
    let front = -1.35, rear = 1.35, radius = .34;
    if (s3.playerWheels.length) {
        const zs = s3.playerWheels.map(w => (w.mesh.getWorldPosition(p), radius = w.radius || radius, p.z));
        front = Math.min(...zs), rear = Math.max(...zs);
    }
    const body = half - .09; // mirrors stick out past the bodywork
    return {
        half, body, height, radius, length: Math.min(5.6, box.max.z - box.min.z),
        doorFront: Math.max(front + radius + .08, eye[2] - .95),
        doorRear: Math.min(rear - radius - .08, eye[2] + .62),
        sill: Math.max(.22, radius * .72)
    };
}

function scanCar(s3, eye, dims, kind, spot) {
    const car = s3.player;
    car.updateMatrixWorld(true);
    const inv = new M4().copy(car.matrixWorld).invert(), m = new M4, v = new V3;
    const skip = new Set;
    for (const w of s3.playerWheels) w.mesh.traverse(o => skip.add(o));
    s3.steeringWheel?.traverse(o => skip.add(o));
    const low = eye[1] - .28, high = eye[1] + .05, roof = dims.height - .2;
    const inDoor = (x, y, z) => {
        if (z < dims.doorFront || z > dims.doorRear || y < dims.sill || x > 0) return false;
        const t = clamp((y - low) / (high - low), 0, 1);
        if (x < -lerp(dims.body - .33, .58, t)) return true;
        return kind === `gull` && y > roof && x < -.26;
    };
    // Ray from the driver's eyes toward where the start button should be.
    const dir = new V3(spot[0] - eye[0], spot[1] - eye[1], spot[2] - eye[2]);
    const want = dir.length();
    dir.normalize();
    let hitT = Infinity, hitN = null;
    const e1 = new V3, e2 = new V3, pv = new V3, tv = new V3, qv = new V3, a = new V3, b = new V3, c = new V3, o = new V3(eye[0], eye[1], eye[2]);
    const rayHit = () => {
        e1.subVectors(b, a), e2.subVectors(c, a), pv.crossVectors(dir, e2);
        const det = e1.dot(pv);
        if (Math.abs(det) < 1e-9) return;
        tv.subVectors(o, a);
        const u = tv.dot(pv) / det;
        if (u < 0 || u > 1) return;
        qv.crossVectors(tv, e1);
        const w = dir.dot(qv) / det;
        if (w < 0 || u + w > 1) return;
        const t = e2.dot(qv) / det;
        if (t > .22 && t < hitT) hitT = t, hitN = new V3().crossVectors(e1, e2).normalize();
    };
    // Outline of the body where the door is cut out, used to close the jambs behind it.
    const NB = 28, jamb = { front: new Float32Array(NB).fill(1), rear: new Float32Array(NB).fill(1), bottom: new Float32Array(NB).fill(1) };
    const note = (x, y, z) => {
        if (y > high + .01) return;
        const yb = clamp(Math.round((y - dims.sill) / (high - dims.sill) * (NB - 1)), 0, NB - 1);
        const zb = clamp(Math.round((z - dims.doorFront) / (dims.doorRear - dims.doorFront) * (NB - 1)), 0, NB - 1);
        if (z - dims.doorFront < .05) jamb.front[yb] = Math.min(jamb.front[yb], x);
        if (dims.doorRear - z < .05) jamb.rear[yb] = Math.min(jamb.rear[yb], x);
        if (y - dims.sill < .05) jamb.bottom[zb] = Math.min(jamb.bottom[zb], x);
    };
    const parts = [];
    const meshes = [];
    car.traverse(obj => {
        if (obj.isMesh && !obj.isInstancedMesh && !obj.isSkinnedMesh && !skip.has(obj) && !Array.isArray(obj.material) && !obj.userData.cabinOnly && obj.geometry?.attributes?.position) meshes.push(obj);
    });
    // The door outline as planes, so triangles that cross it are split along a clean edge.
    const inner = dims.body - .33, roofY = Math.max(roof, high + .02);
    const bandTop = kind === `gull` ? [low, high, roofY] : [low, high];
    const thr = (band, y) => band === 0 ? inner : band === 1 ? lerp(inner, .58, clamp((y - low) / (high - low), 0, 1)) : band === 2 ? .58 : .26;
    const nearest = Math.min(inner, .58, kind === `gull` ? .26 : 9);
    for (const mesh of meshes) {
        const geo = mesh.geometry, pos = geo.attributes.position, n = pos.count;
        m.multiplyMatrices(inv, mesh.matrixWorld);
        const local = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) v.fromBufferAttribute(pos, i).applyMatrix4(m), local[i * 3] = v.x, local[i * 3 + 1] = v.y, local[i * 3 + 2] = v.z;
        const idx = geo.index?.array, tris = (idx ? idx.length : n) / 3 | 0;
        const mat = mesh.material, clear = mat.transparent || mat.transmission > 0 || mat.opacity < 1;
        const door = [], rest = [];
        const names = Object.keys(geo.attributes), src = names.map(k => geo.attributes[k]);
        const canSplit = src.every(at => at.array && !at.isInterleavedBufferAttribute) && !Object.keys(geo.morphAttributes ?? {}).length;
        const extra = names.map(() => []), added = [];
        const X = i => i < n ? local[i * 3] : added[(i - n) * 3], Y = i => i < n ? local[i * 3 + 1] : added[(i - n) * 3 + 1], Z = i => i < n ? local[i * 3 + 2] : added[(i - n) * 3 + 2];
        // New vertex between two others, with every attribute blended the same way.
        const mix = (p, q, t) => {
            for (let k = 0; k < src.length; k++) {
                const size = src[k].itemSize, arr = src[k].array, ex = extra[k];
                for (let c = 0; c < size; c++) {
                    const va = p < n ? arr[p * size + c] : ex[(p - n) * size + c], vb = q < n ? arr[q * size + c] : ex[(q - n) * size + c];
                    ex.push(va + (vb - va) * t);
                }
            }
            added.push(X(p) + (X(q) - X(p)) * t, Y(p) + (Y(q) - Y(p)) * t, Z(p) + (Z(q) - Z(p)) * t);
            return n + added.length / 3 - 1;
        };
        const split = (poly, dist) => {
            const inn = [], out = [];
            let prev = poly[poly.length - 1], dp = dist(prev);
            for (const cur of poly) {
                const dc = dist(cur);
                if ((dp >= 0) !== (dc >= 0)) { const made = mix(prev, cur, dp / (dp - dc)); inn.push(made), out.push(made); }
                (dc >= 0 ? inn : out).push(cur), prev = cur, dp = dc;
            }
            return [inn, out];
        };
        const fan = (poly, into) => { for (let i = 1; i < poly.length - 1; i++) into.push(poly[0], poly[i], poly[i + 1]); };
        const cut = (poly, dist) => { const [inn, out] = split(poly, dist); fan(out, rest); return inn; };
        for (let t = 0; t < tris; t++) {
            const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
            const ax = local[i0 * 3], ay = local[i0 * 3 + 1], az = local[i0 * 3 + 2];
            const bx = local[i1 * 3], by = local[i1 * 3 + 1], bz = local[i1 * 3 + 2], cx = local[i2 * 3], cy = local[i2 * 3 + 1], cz = local[i2 * 3 + 2];
            const isDoor = inDoor(ax, ay, az) && inDoor(bx, by, bz) && inDoor(cx, cy, cz);
            if (!clear && !isDoor && Math.abs(ax - eye[0]) < 1.2 && Math.abs(az - eye[2]) < 1.4) {
                a.set(ax, ay, az), b.set(bx, by, bz), c.set(cx, cy, cz), rayHit();
            }
            if (isDoor) { door.push(i0, i1, i2); continue; }
            const outside = !canSplit
                || Math.max(az, bz, cz) <= dims.doorFront || Math.min(az, bz, cz) >= dims.doorRear
                || Math.max(ay, by, cy) <= dims.sill || Math.min(ax, bx, cx) >= -nearest;
            if (outside) { rest.push(i0, i1, i2); continue; }
            let poly = cut([i0, i1, i2], i => Z(i) - dims.doorFront);
            if (poly.length > 2) poly = cut(poly, i => dims.doorRear - Z(i));
            if (poly.length > 2) poly = cut(poly, i => Y(i) - dims.sill);
            for (let band = 0; band <= bandTop.length && poly.length > 2; band++) {
                let piece = poly;
                if (band < bandTop.length) { const top = bandTop[band]; [piece, poly] = split(poly, i => top - Y(i)); }
                else poly = [];
                if (piece.length > 2) fan(cut(piece, i => -X(i) - thr(band, Y(i))), door);
            }
        }
        if (!door.length) continue;
        if (!clear) for (const i of door) note(X(i), Y(i), Z(i));
        let attrs = null;
        if (added.length) {
            attrs = {};
            names.forEach((name, k) => {
                const at = src[k], arr = new at.array.constructor(at.array.length + extra[k].length);
                arr.set(at.array), arr.set(extra[k], at.array.length);
                attrs[name] = new at.constructor(arr, at.itemSize, at.normalized);
            });
        }
        parts.push({ mesh, door, rest, attrs });
    }
    const point = new V3(spot[0], spot[1], spot[2]);
    let normal = new V3(-dir.x, -dir.y, -dir.z);
    if (hitN && hitT > want - .3 && hitT < want + .45) {
        point.copy(o).addScaledVector(dir, hitT);
        if (hitN.dot(dir) > 0) hitN.negate();
        normal = hitN;
    }
    return { parts, point, normal, jamb: { ...jamb, NB, low, high, inner } };
}

// ---------------------------------------------------------------------------
// The real door: car models are built from separate shells (door skin, door
// card, side glass, mirror, handle), with a true gap along the shut line. The
// shell a ray from outside hits at the driver's door is the door skin; every
// other shell that fits inside its outline belongs to the door too. Nothing is
// sliced, so the cut is exactly the car's own shut line.
// ---------------------------------------------------------------------------
function findDoorParts(s3, eye, dims, kind, tune = {}) {
    if (tune.weldedChiron) return ferrariDoorParts(s3, dims, true);
    if (tune.weldedContour) return ferrariDoorParts(s3, dims);
    const car = s3.player;
    car.updateMatrixWorld(true);
    const inv = new M4().copy(car.matrixWorld).invert(), m = new M4, v = new V3, box = new Box3;
    const skip = new Set;
    for (const w of s3.playerWheels) w.mesh.traverse(o => skip.add(o));
    s3.steeringWheel?.traverse(o => skip.add(o));
    const zLo = eye[2] - 1.9, zHi = eye[2] + 1.7;
    const items = [];
    car.traverse(obj => {
        if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh || skip.has(obj) || Array.isArray(obj.material) || (!obj.visible && !obj.userData.cabinOnly) || !obj.geometry?.attributes?.position) return;
        if (!obj.material?.isMeshStandardMaterial || obj.material.depthWrite === false && !obj.material.transparent) return;
        if (tune.cleanContours && /engine|exhaust|steering|seat|dashboard|caliper|calliper|brake/i.test(obj.name + " " + obj.material.name)) return;
        if (tune.interiorLimit && /light-head/i.test(obj.name)) return;
        const geo = obj.geometry;
        if (tune.fixedSill && /calliper|grille/i.test(obj.name + ` ` + obj.material.name)) return;
        if (!geo.boundingBox) geo.computeBoundingBox();
        box.copy(geo.boundingBox).applyMatrix4(m.multiplyMatrices(inv, obj.matrixWorld));
        if (box.min.x > -.2 || box.max.z < zLo || box.min.z > zHi || box.max.y < .05) return;
        items.push({ mesh: obj });
    });
    // Rays from outside, level with the door skin below the mirror.
    const low = eye[1] - .28;
    const rays = [];
    for (const ty of tune.rayY ?? [.25, .5, .75]) for (const dz of tune.rayZ ?? [-.2, .08, .32]) rays.push({ y: lerp(dims.sill + .1, low, ty), z: eye[2] + dz, x: Infinity, item: null, root: -1 });
    for (const item of items) {
        const mesh = item.mesh, geo = mesh.geometry, pos = geo.attributes.position, n = pos.count;
        m.multiplyMatrices(inv, mesh.matrixWorld);
        const local = item.local = new Float32Array(n * 3);
        const weld = new Int32Array(n), seen = new Map;
        for (let i = 0; i < n; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(m), local[i * 3] = v.x, local[i * 3 + 1] = v.y, local[i * 3 + 2] = v.z;
            const key = ((Math.round(v.x * 4000) + 32768) * 65536 + Math.round(v.y * 4000) + 32768) * 65536 + Math.round(v.z * 4000) + 32768;
            let id = seen.get(key);
            if (id === undefined) seen.set(key, id = i);
            weld[i] = id;
        }
        const parent = new Int32Array(n);
        for (let i = 0; i < n; i++) parent[i] = i;
        const find = i => { while (parent[i] !== i) parent[i] = parent[parent[i]], i = parent[i]; return i; };
        const idx = item.idx = geo.index?.array, tris = item.tris = (idx ? idx.length : n) / 3 | 0;
        for (let t = 0; t < tris; t++) {
            const a = find(weld[idx ? idx[t * 3] : t * 3]), b = find(weld[idx ? idx[t * 3 + 1] : t * 3 + 1]), c = find(weld[idx ? idx[t * 3 + 2] : t * 3 + 2]);
            if (a !== b) parent[b] = a;
            if (a !== c) parent[find(c)] = a;
        }
        const root = item.root = new Int32Array(n);
        for (let i = 0; i < n; i++) root[i] = find(weld[i]);
        const mat = mesh.material;
        item.clear = mat.transparent || mat.transmission > 0 || mat.opacity < 1;
        if (item.clear) continue;
        for (let t = 0; t < tris; t++) {
            const i0 = (idx ? idx[t * 3] : t * 3) * 3, i1 = (idx ? idx[t * 3 + 1] : t * 3 + 1) * 3, i2 = (idx ? idx[t * 3 + 2] : t * 3 + 2) * 3;
            const ay = local[i0 + 1], az = local[i0 + 2], by = local[i1 + 1], bz = local[i1 + 2], cy = local[i2 + 1], cz = local[i2 + 2];
            for (const ray of rays) {
                if ((ay > ray.y && by > ray.y && cy > ray.y) || (ay < ray.y && by < ray.y && cy < ray.y) || (az > ray.z && bz > ray.z && cz > ray.z) || (az < ray.z && bz < ray.z && cz < ray.z)) continue;
                const d = (by - cy) * (az - cz) + (cz - bz) * (ay - cy);
                if (Math.abs(d) < 1e-12) continue;
                const u = ((by - cy) * (ray.z - cz) + (cz - bz) * (ray.y - cy)) / d, w = ((cy - ay) * (ray.z - cz) + (az - cz) * (ray.y - cy)) / d;
                if (u < 0 || w < 0 || u + w > 1) continue;
                const x = u * local[i0] + w * local[i1] + (1 - u - w) * local[i2];
                if (x < ray.x) ray.x = x, ray.item = item, ray.root = root[idx ? idx[t * 3] : t * 3];
            }
        }
    }
    // Outline of each shell that was hit; the ones shaped like a door are the skin.
    const env = { zmin: Infinity, zmax: -Infinity, ymin: Infinity, ymax: -Infinity, xmin: Infinity, xmax: -Infinity };
    const skins = [], NY = 64, y0 = 0, dy = .04, profile = new Float32Array(NY).fill(-Infinity);
    for (const ray of rays) {
        if (!ray.item || ray.x > -.3 || skins.some(s => s.item === ray.item && s.root === ray.root)) continue;
        const { local, root } = ray.item, b = { zmin: Infinity, zmax: -Infinity, ymin: Infinity, ymax: -Infinity, xmin: Infinity, xmax: -Infinity };
        for (let i = 0; i < root.length; i++) if (root[i] === ray.root) {
            const x = local[i * 3], y = local[i * 3 + 1], z = local[i * 3 + 2];
            b.xmin = Math.min(b.xmin, x), b.xmax = Math.max(b.xmax, x), b.ymin = Math.min(b.ymin, y), b.ymax = Math.max(b.ymax, y), b.zmin = Math.min(b.zmin, z), b.zmax = Math.max(b.zmax, z);
        }
        if (tune.maxSkinStart !== undefined && b.zmin > tune.maxSkinStart) continue;
        const len = b.zmax - b.zmin;
        if (len < (tune.minLen ?? .6) || len > (tune.maxLen ?? 2.1) || b.xmax > (kind === `gull` ? .05 : -.2) || b.ymax - b.ymin < .22) continue;
        skins.push({ item: ray.item, root: ray.root, b });
    }
    if (!skins.length) return null;
    // Keep the shells that overlap the longest one; a short trim strip alone is not a door.
    skins.sort((a, b) => (b.b.zmax - b.b.zmin) - (a.b.zmax - a.b.zmin));
    for (const s of skins) {
        const { local, root } = s.item;
        for (const k in env) env[k] = k.endsWith(`min`) ? Math.min(env[k], s.b[k]) : Math.max(env[k], s.b[k]);
        for (let i = 0; i < root.length; i++) if (root[i] === s.root) {
            const bin = clamp(Math.round((local[i * 3 + 1] - y0) / dy), 0, NY - 1);
            profile[bin] = Math.max(profile[bin], local[i * 3]);
        }
    }
    const depth = tune.depth ?? .3, pad = tune.pad ?? .1, top = tune.top ?? .45;
    const limit = y => {
        const bin = clamp(Math.round((y - y0) / dy), 0, NY - 1);
        const base = -lerp(dims.body - depth, top, clamp((y - low) / Math.max(.1, dims.height - low), 0, 1));
        return Math.max(profile[bin] + .015, base);
    };
    const zA = env.zmin - (tune.padFront ?? pad), zB = env.zmax + (tune.padRear ?? pad), yA = env.ymin - (tune.padLow ?? .04), yB = tune.roof ?? Infinity;
    const parts = [];
    let outer = -Infinity;
    // Front and rear edge of the door at each height, from the shells that are wholly door.
    const zR = new Float32Array(NY).fill(NaN), zF = new Float32Array(NY).fill(NaN);
    // The outer skin defines the cut, never a seat, dashboard or trim strip.
    if (tune.cleanContours) for (const skin of skins) {
        const { local, root } = skin.item;
        for (let i = 0; i < root.length; i++) if (root[i] === skin.root) {
            const bin = clamp(Math.round((local[i * 3 + 1] - y0) / dy), 0, NY - 1), z = local[i * 3 + 2];
            zR[bin] = Number.isNaN(zR[bin]) ? z : Math.max(zR[bin], z);
            zF[bin] = Number.isNaN(zF[bin]) ? z : Math.min(zF[bin], z);
        }
    }
    for (const item of items) {
        const { local, root } = item, n = root.length;
        const count = new Uint32Array(n), over = new Uint32Array(n), deep = new Float32Array(n), within = item.within = new Uint32Array(n);
        const bad = item.bad = new Uint8Array(n), cmin = item.cmin = new Float32Array(n).fill(Infinity), cmax = item.cmax = new Float32Array(n).fill(-Infinity);
        for (let i = 0; i < n; i++) {
            const x = local[i * 3], y = local[i * 3 + 1], z = local[i * 3 + 2], r = root[i];
            bad[r] |= (z < zA || z > zB ? 1 : 0) | (y < yA || y > yB ? 2 : 0) | (x > limit(y) ? 4 : 0);
            if (z < cmin[r]) cmin[r] = z;
            if (z > cmax[r]) cmax[r] = z;
            count[r]++;
            if (z > zA + pad + .03 && z < zB - pad - .03 && y > env.ymin + .03 && y < yB && x <= limit(y)) within[r]++;
            const past = x - limit(y);
            if (past > 0) { over[r]++; if (past > deep[r]) deep[r] = past; }
        }
        // A door card with an armrest or a pull that reaches a little further into the cabin is still the door.
        item.count = count;
        for (let r = 0; r < n; r++) if (bad[r] === 4 && over[r] < count[r] * .3 && deep[r] < (tune.reach ?? .1)) bad[r] = 0;
        for (let i = 0; i < n; i++) if (!tune.cleanContours && !bad[root[i]]) {
            const bin = clamp(Math.round((local[i * 3 + 1] - y0) / dy), 0, NY - 1), z = local[i * 3 + 2];
            if (!(zR[bin] >= z)) zR[bin] = z;
            if (!(zF[bin] <= z)) zF[bin] = z;
        }
    }
    for (const arr of [zR, zF]) {
        const known = [];
        for (let i = 0; i < NY; i++) if (!Number.isNaN(arr[i])) known.push(i);
        for (let i = 0; i < NY; i++) if (Number.isNaN(arr[i])) arr[i] = known.length ? arr[known.reduce((best, k) => Math.abs(k - i) < Math.abs(best - i) ? k : best)] : arr === zR ? env.zmax : env.zmin;
    }
    const xL = Float32Array.from({ length: NY }, (_, i) => limit(y0 + i * dy));
    const edgeAt = (arr, y) => { const f = clamp((y - y0) / dy, 0, NY - 1.001), i = f | 0; return lerp(arr[i], arr[i + 1], f - i); };
    for (const item of items) {
        const { mesh, local, root, idx, tris, bad, cmin, cmax, within, count } = item, n = root.length;
        const door = [], rest = [];
        let sp;
        // The door card touches the body along the weather seal, so the search above sees one
        // welded shell. Split there it is a shell of its own, and all of it moves with the door.
        const card = tune.card && !item.clear ? cardTriangles(item, tune.card, env, tune.debug) : null;
        for (let t = 0; t < tris; t++) {
            const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2, r = root[i0];
            // Pillar trim, and hinges and edge trim of the rear door just behind the shut line, stay with the body.
            if (card && (card[t] === 2 || cmin[r] >= (tune.card.rear ?? Infinity))) { rest.push(i0, i1, i2); continue; }
            if (card?.[t]) { door.push(i0, i1, i2); continue; }
            // A rear door is a separate leaf, even when its front edge overlaps the front door at the B-pillar.
            if (tune.fixedRearDoorFrom !== undefined && cmin[r] >= tune.fixedRearDoorFrom && cmax[r] > env.zmax + .35) { rest.push(i0, i1, i2); continue; }
            // The rear quarter pane and its black surround are separate fixed shells, not door glass.
            if (tune.fixedRearGlass && (item.clear || /glass_surr/i.test(mesh.material.name)) && cmin[r] > (tune.rearGlassFrom ?? .05)) { rest.push(i0, i1, i2); continue; }
            if (tune.interiorLimit && /interior|cabin/i.test(mesh.name + ` ` + mesh.material.name) && (sp ??= splitter(mesh.geometry, local, n))) {
                let poly = [i0, i1, i2];
                for (const dist of [i => sp.Z(i) - edgeAt(zF, sp.Y(i)), i => edgeAt(zR, sp.Y(i)) - sp.Z(i), i => sp.Y(i) - env.ymin, i => env.ymax - sp.Y(i), i => tune.interiorLimit - sp.X(i)]) {
                    if (poly.length < 3) break;
                    poly = sp.cut(poly, dist, rest);
                }
                if (poly.length > 2) sp.fan(poly, door);
                continue;
            }
            if (!bad[r]) { door.push(i0, i1, i2); continue; }
            // A strip that runs on past the door (window trim, belt line): cut it at the door's own edges.
            if (bad[r] === 1 && !tune.noTrim && cmax[r] > env.zmin + .2 && cmin[r] < env.zmax - .2 && (sp ??= splitter(mesh.geometry, local, n))) {
                let poly = sp.cut([i0, i1, i2], i => sp.Z(i) - edgeAt(zF, sp.Y(i)) + .006, rest);
                if (poly.length > 2) poly = sp.cut(poly, i => edgeAt(zR, sp.Y(i)) + .006 - sp.Z(i), rest);
                if (poly.length > 2) sp.fan(poly, door);
                continue;
            }
            // A shell welded to the rest of the cabin (door card and dashboard in one piece): slice the door's share off it.
            if (!tune.noSlice && within[r] >= Math.max(tune.sliceMin ?? 80, count[r] * (tune.sliceShare ?? .2)) && (sp ??= splitter(mesh.geometry, local, n))) {
                let poly = sp.cut([i0, i1, i2], i => sp.Z(i) - edgeAt(zF, sp.Y(i)) - (tune.cleanContours ? 0 : .012), rest);
                if (poly.length > 2) poly = sp.cut(poly, i => edgeAt(zR, sp.Y(i)) - (tune.cleanContours ? 0 : .012) - sp.Z(i), rest);
                if (poly.length > 2) poly = sp.cut(poly, i => sp.Y(i) - env.ymin - (tune.cleanContours ? 0 : .012), rest);
                if (poly.length > 2 && yB < Infinity) poly = sp.cut(poly, i => yB - sp.Y(i), rest);
                if (poly.length > 2) poly = sp.cut(poly, i => edgeAt(xL, sp.Y(i)) - sp.X(i), rest);
                if (poly.length > 2) sp.fan(poly, door);
                continue;
            }
            rest.push(i0, i1, i2);
        }
        if (door.length) parts.push({ mesh, door, rest, attrs: sp ? sp.attrs() : null });
        if (tune.debug) {
            const boxes = new Map;
            for (let i = 0; i < n; i++) if (bad[root[i]] && cmax[root[i]] > env.zmin + .2 && cmin[root[i]] < env.zmax - .2 && local[i * 3] < limit(local[i * 3 + 1]) + .1) {
                let b = boxes.get(root[i]);
                if (!b) boxes.set(root[i], b = [9, 9, 9, -9, -9, -9, 0, bad[root[i]], within[root[i]], item.count[root[i]]]);
                for (let k = 0; k < 3; k++) b[k] = Math.min(b[k], local[i * 3 + k]), b[k + 3] = Math.max(b[k + 3], local[i * 3 + k]);
                b[6]++;
            }
            for (const b of boxes.values()) if (b[6] > 40) (tune.debug.strips ??= []).push([(mesh.material.name || mesh.name).slice(-22), ...b.map(x => Math.round(x * 100) / 100)]);
        }
    }
    // Outer face of the skin at its leading edge: where the hinge sits.
    for (const s of skins) {
        const { local, root } = s.item;
        for (let i = 0; i < root.length; i++) if (root[i] === s.root && local[i * 3 + 2] < env.zmin + .12) outer = Math.max(outer, -local[i * 3]);
    }
    env.hingeX = -(outer > 0 ? outer : dims.body) + .03;
    return { parts, env, skins: skins.length };
}

// This model welds the door skin to the front body. Cut its actual tapered
// shut line instead of selecting the disconnected rear air-intake panel.
function ferrariDoorParts(s3, dims, chiron = false) {
    if (!chiron) {
        const named = namedFerrariDoorParts(s3);
        if (named) return named;
    }
    const car = s3.player, inv = new M4().copy(car.matrixWorld).invert(), m = new M4, v = new V3;
    const skip = new Set;
    for (const w of s3.playerWheels) w.mesh.traverse(o => skip.add(o));
    s3.steeringWheel?.traverse(o => skip.add(o));
    const parts = [], env = chiron
        ? { zmin: -.86, zmax: .47, ymin: .28, ymax: 1.1, xmin: -.98, xmax: -.53, hingeX: -.88 }
        : { zmin: -1.02, zmax: .43, ymin: .24, ymax: 1.08, xmin: -.98, xmax: -.58, hingeX: -.84 };
    car.traverse(mesh => {
        if (!mesh.isMesh || skip.has(mesh) || Array.isArray(mesh.material) || !mesh.geometry?.attributes?.position || /seat|steering|engine|exhaust|wheel|brake|calliper|caliper|chassis|grid/i.test(mesh.name)) return;
        if (chiron && (!mesh.material?.isMeshStandardMaterial || mesh.isInstancedMesh || mesh.isSkinnedMesh || /light/i.test(mesh.name))) return;
        const geo = mesh.geometry, p = geo.attributes.position, n = p.count, local = new Float32Array(n * 3);
        m.multiplyMatrices(inv, mesh.matrixWorld);
        for (let i = 0; i < n; i++) v.fromBufferAttribute(p, i).applyMatrix4(m), local.set([v.x, v.y, v.z], i * 3);
        const sp = splitter(geo, local, n);
        if (!sp) return;
        const door = [], rest = [], idx = geo.index?.array, count = idx?.length ?? n;
        const front = y => chiron ? lerp(-.86, -.51, clamp((y - .72) / .38, 0, 1)) : lerp(-.83, -.67, clamp((y - .65) / .4, 0, 1));
        const rear = y => chiron ? lerp(.38, .47, clamp((y - .28) / .45, 0, 1)) : lerp(.26, .43, clamp((y - .24) / .5, 0, 1));
        const interior = chiron && /cabin|interior/i.test(mesh.name);
        const inner = y => interior ? -.68 : chiron ? lerp(-.74, -.53, clamp((y - .76) / .34, 0, 1)) : lerp(-.75, -.48, clamp((y - .72) / .34, 0, 1));
        for (let i = 0; i < count; i += 3) {
            let poly = [idx ? idx[i] : i, idx ? idx[i + 1] : i + 1, idx ? idx[i + 2] : i + 2];
            for (const dist of [i => sp.Y(i) - env.ymin, i => env.ymax - sp.Y(i), i => sp.Z(i) - front(sp.Y(i)), i => rear(sp.Y(i)) - sp.Z(i), i => inner(sp.Y(i)) - sp.X(i)]) {
                if (poly.length < 3) break;
                poly = sp.cut(poly, dist, rest);
            }
            if (poly.length > 2) sp.fan(poly, door);
        }
        if (door.length) parts.push({ mesh, door, rest, attrs: sp.attrs() });
    });
    return parts.length ? { parts, env, skins: 1 } : null;
}

// All factory-named door pieces share one pivot, including the mirror support,
// mirror surface, window surround and inner carbon card. Never clip these parts.
function namedFerrariDoorParts(s3) {
    const car = s3.player;
    car.updateMatrixWorld(true);
    const inv = new M4().copy(car.matrixWorld).invert(), matrix = new M4, box = new Box3;
    const bounds = new Box3, parts = [];
    car.traverse(mesh => {
        if (!mesh.isMesh || !mesh.geometry?.attributes?.position || !/^laferrari-driver-door:/.test(mesh.name)) return;
        const geo = mesh.geometry, count = geo.index?.count ?? geo.attributes.position.count;
        const door = Array.from({ length: count }, (_, i) => geo.index ? geo.index.getX(i) : i);
        parts.push({ mesh, door, rest: [], attrs: null });
        geo.computeBoundingBox();
        box.copy(geo.boundingBox).applyMatrix4(matrix.multiplyMatrices(inv, mesh.matrixWorld));
        bounds.union(box);
    });
    if (!parts.length) return null;
    const env = { xmin: bounds.min.x, xmax: bounds.max.x, ymin: bounds.min.y, ymax: bounds.max.y,
        zmin: bounds.min.z, zmax: bounds.max.z, hingeX: -.84 };
    return { parts, env, skins: 1 };
}

// Splits triangles along a surface, blending every vertex attribute at the new points.
function splitter(geo, local, n) {
    const names = Object.keys(geo.attributes), src = names.map(k => geo.attributes[k]);
    if (!src.every(at => at.array && !at.isInterleavedBufferAttribute) || Object.keys(geo.morphAttributes ?? {}).length) return null;
    const extra = names.map(() => []), added = [];
    const P = (i, c) => i < n ? local[i * 3 + c] : added[(i - n) * 3 + c];
    const mix = (p, q, t) => {
        for (let k = 0; k < src.length; k++) {
            const size = src[k].itemSize, arr = src[k].array, ex = extra[k];
            for (let c = 0; c < size; c++) {
                const va = p < n ? arr[p * size + c] : ex[(p - n) * size + c], vb = q < n ? arr[q * size + c] : ex[(q - n) * size + c];
                ex.push(va + (vb - va) * t);
            }
        }
        added.push(P(p, 0) + (P(q, 0) - P(p, 0)) * t, P(p, 1) + (P(q, 1) - P(p, 1)) * t, P(p, 2) + (P(q, 2) - P(p, 2)) * t);
        return n + added.length / 3 - 1;
    };
    const fan = (poly, into) => { for (let i = 1; i < poly.length - 1; i++) into.push(poly[0], poly[i], poly[i + 1]); };
    return {
        X: i => P(i, 0), Y: i => P(i, 1), Z: i => P(i, 2), fan,
        // Keeps the part of the polygon where dist >= 0; the other part goes to `rest`.
        cut(poly, dist, rest) {
            const inn = [], out = [];
            let prev = poly[poly.length - 1], dp = dist(prev);
            for (const cur of poly) {
                const dc = dist(cur);
                if ((dp >= 0) !== (dc >= 0)) { const made = mix(prev, cur, dp / (dp - dc)); inn.push(made), out.push(made); }
                (dc >= 0 ? inn : out).push(cur), prev = cur, dp = dc;
            }
            fan(out, rest);
            return inn;
        },
        attrs() {
            if (!added.length) return null;
            const attrs = {};
            names.forEach((name, k) => {
                const at = src[k], arr = new at.array.constructor(at.array.length + extra[k].length);
                arr.set(at.array), arr.set(extra[k], at.array.length);
                attrs[name] = new at.constructor(arr, at.itemSize, at.normalized);
            });
            return attrs;
        }
    };
}

function subGeometry(source, indices, attrs) {
    const geo = new BufGeo;
    for (const name in source.attributes) geo.setAttribute(name, attrs?.[name] ?? source.attributes[name]);
    geo.setIndex(indices);
    geo.boundingSphere = source.boundingSphere?.clone() ?? null, geo.boundingBox = source.boundingBox?.clone() ?? null;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    return geo;
}

function buildDoor(s3, parts, dims, kind, eye, jamb, env, tune = {}) {
    const car = s3.player, pivot = new Group;
    pivot.name = `driver-door`;
    const hingeZ = dims.doorFront + .04;
    if (env) {
        const h = env.ymax - env.ymin;
        if (kind === `gull`) pivot.position.set(Math.min(-.12, env.xmax - .03), env.ymax - .03, (env.zmin + env.zmax) / 2);
        else if (kind === `scissor` || kind === `helix`) pivot.position.set(env.hingeX + .05, env.ymin + h * .42, env.zmin + .08);
        else if (kind === `butterfly`) pivot.position.set(env.hingeX + .22, Math.min(env.ymax - .1, eye[1] + .02), env.zmin + .12);
        else pivot.position.set(env.hingeX, env.ymin + h * .5, env.zmin + .03);
    }
    else if (kind === `gull`) pivot.position.set(-.3, dims.height - .08, (dims.doorFront + dims.doorRear) / 2);
    else if (kind === `scissor`) pivot.position.set(-(dims.body - .12), .62, hingeZ);
    else if (kind === `butterfly`) pivot.position.set(-(dims.body - .3), eye[1] - .05, hingeZ + .1);
    else pivot.position.set(-(dims.body - .06), .6, hingeZ);
    car.add(pivot), car.updateMatrixWorld(true);
    const restore = [];
    for (const { mesh, door, rest, attrs } of parts) {
        const original = mesh.geometry;
        const leaf = new Mesh(subGeometry(original, door, attrs), mesh.material);
        leaf.name = mesh.name + `:door`, leaf.castShadow = mesh.castShadow, leaf.receiveShadow = mesh.receiveShadow, leaf.userData.noDamage = true;
        if (mesh.userData.cabinOnly) leaf.userData.cabinOnly = true, leaf.visible = mesh.visible, s3.cabinOnly?.push(leaf);
        leaf.position.copy(mesh.position), leaf.quaternion.copy(mesh.quaternion), leaf.scale.copy(mesh.scale);
        mesh.parent.add(leaf), leaf.updateMatrixWorld(true), pivot.attach(leaf);
        mesh.geometry = subGeometry(original, rest, attrs);
        restore.push({ mesh, original, leaf });
    }
    const open = { swing: [0, -1.12, 0], scissor: [-1.08, -.14, 0], butterfly: [-.85, -.5, -.2], gull: [0, 0, -1.2], helix: [-1.5, 0, 0] }[kind];
    const homeX = pivot.position.x;
    // Dark panels on the three cut faces (hinge post, lock post and sill), so the
    // open doorway shows a door frame instead of the hollow inside of the body.
    let caps = null;
    let sill = null;
    if (tune.fixedSill && env) {
        // Interior threshold, recessed behind the outer skin. The lowest point
        // of the leaf includes its aero skirt and is not the cabin floor.
        const z0 = env.zmin + .12, z1 = env.zmax - .12;
        const outer = Math.max(env.xmin + .17, -dims.body + .17), inner = outer + .12;
        const top = Math.max(dims.sill + .025, env.ymin + .085), bottom = top - .025;
        const points = [], quad = (a,b,c,d) => points.push(...a,...b,...c,...a,...c,...d);
        quad([outer,top,z0+.08],[inner,top,z0],[inner,top,z1],[outer,top,z1-.08]);
        quad([outer,top,z0+.08],[outer,top,z1-.08],[outer+.025,bottom,z1-.08],[outer+.025,bottom,z0+.08]);
        quad([inner,top,z0],[outer,top,z0+.08],[outer+.025,bottom,z0+.08],[inner,bottom,z0]);
        quad([outer,top,z1-.08],[inner,top,z1],[inner,bottom,z1],[outer+.025,bottom,z1-.08]);
        const geo = new BufGeo;
        geo.setAttribute(`position`, new BufAttr(new Float32Array(points),3)), geo.computeVertexNormals();
        sill = new Mesh(geo, new Std({ color: 0x08090b, roughness: .72, metalness: .12, side: 2 }));
        sill.name = `fixed-black-door-sill`, sill.userData.noDamage = true;
        sill.receiveShadow = true, car.add(sill);
    }
    if (jamb) {
        const { NB, low, high, inner } = jamb, pos = [], limit = -(dims.body - .01);
        const fill = arr => {
            const out = Array.from(arr, v => v < .5 ? Math.max(limit, v) + .02 : null);
            if (out.every(v => v === null)) return null;
            for (let i = 0; i < NB; i++) if (out[i] === null) {
                let d = 1;
                while (out[i] === null) { const a = out[i - d], b = out[i + d]; out[i] = typeof a === `number` ? a : typeof b === `number` ? b : null; d++; }
            }
            return out;
        };
        const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
        const edge = y => -(y <= low ? inner : lerp(inner, .58, clamp((y - low) / (high - low), 0, 1)));
        for (const [arr, z] of [[fill(jamb.front), dims.doorFront - .004], [fill(jamb.rear), dims.doorRear + .004]]) {
            if (!arr) continue;
            for (let j = 0; j < NB - 1; j++) {
                const y0 = lerp(dims.sill, high, j / (NB - 1)), y1 = lerp(dims.sill, high, (j + 1) / (NB - 1));
                const o0 = Math.min(arr[j], edge(y0)), o1 = Math.min(arr[j + 1], edge(y1));
                if (o0 === edge(y0) && o1 === edge(y1)) continue;
                quad([o0, y0, z], [edge(y0), y0, z], [edge(y1), y1, z], [o1, y1, z]);
            }
        }
        const floor = fill(jamb.bottom);
        if (floor) for (let j = 0; j < NB - 1; j++) {
            const z0 = lerp(dims.doorFront, dims.doorRear, j / (NB - 1)), z1 = lerp(dims.doorFront, dims.doorRear, (j + 1) / (NB - 1)), y = dims.sill - .004;
            quad([Math.min(floor[j], -inner), y, z0], [-inner, y, z0], [-inner, y, z1], [Math.min(floor[j + 1], -inner), y, z1]);
        }
        if (pos.length) {
            const geo = new BufGeo;
            geo.setAttribute(`position`, new BufAttr(new Float32Array(pos), 3));
            caps = new Mesh(geo, new Basic({ color: 0x08090b, side: 2 }));
            caps.name = `door-jambs`, caps.userData.noDamage = true, caps.visible = false, car.add(caps);
        }
    }
    // Bodywork is modelled one-sided; while the door is open both faces are drawn,
    // so nothing is see-through from the doorway. No shader rebuild: only the culling changes.
    const sided = [];
    car.traverse(o => {
        if (!o.isMesh || o === caps) return;
        for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
            if (!mat?.isMeshStandardMaterial || mat.transparent || mat.opacity < 1 || mat.side === 2 || sided.some(e => e.mat === mat)) continue;
            sided.push({ mat, side: mat.side });
        }
    });
    let both = false;
    const setBoth = on => {
        if (on === both) return;
        both = on;
        for (const e of sided) e.mat.side = on ? 2 : e.side;
        if (caps) caps.visible = on;
    };
    return {
        pivot, amount: 0,
        set(t) {
            this.amount = t;
            const k = ease(t);
            // Koenigsegg: the door first moves straight out, then swings up and forward.
            if (kind === `helix`) { const out = ease(clamp(t / .45, 0, 1)), turn = ease(clamp((t - .2) / .8, 0, 1)); pivot.position.x = homeX - .24 * out, pivot.rotation.set(open[0] * turn, 0, 0); }
            else pivot.rotation.set(open[0] * k, open[1] * k, open[2] * k);
            setBoth(t > 0);
        },
        // Puts the model back exactly as it was loaded.
        dispose() {
            for (const { mesh, original, leaf } of restore) {
                mesh.geometry.dispose(), mesh.geometry = original, leaf.geometry.dispose();
                const at = s3.cabinOnly?.indexOf(leaf) ?? -1;
                if (at >= 0) s3.cabinOnly.splice(at, 1);
            }
            setBoth(false);
            if (caps) caps.geometry.dispose(), caps.material.dispose(), caps.removeFromParent();
            if (sill) sill.geometry.dispose(), sill.material.dispose(), sill.removeFromParent();
            pivot.removeFromParent();
        }
    };
}

const BUTTON_LOOK = {
    plain: { r: .03, base: `#b40f1d`, ring: `#ffffff`, cap: 0xb40f1d, glow: 0xff2030, lines: [[`START`, 26, 52], [`STOP`, 18, 80]] },
    ferrari: { r: .0175, base: `#d1101d`, ring: null, cap: 0xd1101d, glow: 0xff2030, lines: [[`ENGINE`, 24, 50], [`START`, 26, 80]] },
    bugatti: { r: .0165, base: `#0b0e14`, ring: `#2f86ff`, cap: 0x101623, glow: 0x2f86ff, lines: [[`START`, 22, 46], [`STOP`, 22, 70], [`ENGINE`, 13, 92]] },
    lambo: { r: .019, base: `#0b0b0c`, ring: `#6b6b6b`, cap: 0x0b0b0c, glow: 0xffffff, lines: [[`START`, 24, 42], [`ENGINE`, 13, 64], [`STOP`, 24, 88]] }
};

function buildStartButton(car, point, normal, style = `plain`) {
    const look = BUTTON_LOOK[style] ?? BUTTON_LOOK.plain, r = look.r;
    const group = new Group;
    group.name = `start-button`;
    const c = document.createElement(`canvas`);
    c.width = c.height = 128;
    const g = c.getContext(`2d`);
    g.fillStyle = look.base, g.beginPath(), g.arc(64, 64, 62, 0, 7), g.fill();
    if (look.ring) g.strokeStyle = look.ring, g.lineWidth = 5, g.beginPath(), g.arc(64, 64, 54, 0, 7), g.stroke();
    g.fillStyle = `#ffffff`, g.textAlign = `center`, g.textBaseline = `middle`;
    for (const [text, size, y] of look.lines) g.font = `bold ${size}px Arial`, g.fillText(text, 64, y);
    const tex = new CanvasTex(c);
    tex.colorSpace = SRGB;
    const ring = new Mesh(new Cyl(r, r * 1.07, .012, 28), new Std({ color: 0x1a1b1e, roughness: .3, metalness: .8 }));
    const cap = new Mesh(new Cyl(r * .8, r * .8, .018, 28), new Std({ color: look.cap, roughness: .35, emissive: look.glow, emissiveIntensity: .5 }));
    const face = new Mesh(new Plane(r * 1.53, r * 1.53), new Basic({ map: tex, transparent: true, toneMapped: false }));
    face.rotation.x = -Math.PI / 2, face.position.y = .0096;
    const top = new Group;
    top.add(cap, face), group.add(ring, top);
    group.position.copy(point).addScaledVector(normal, .006);
    group.quaternion.setFromUnitVectors(new V3(0, 1, 0), normal);
    car.add(group);
    return {
        group, cap,
        // 0 = at rest, 1 = pushed in
        push(t) { top.position.y = -.004 * t; },
        dispose() { tex.dispose(); for (const m of [ring, cap, face]) m.geometry.dispose(), m.material.dispose(); group.removeFromParent(); }
    };
}

// First surface a ray from `origin` meets on the given meshes, in car space.
function rayMeshes(meshes, inv, origin, dir, near, far) {
    const m = new M4, a = new V3, b = new V3, c = new V3, e1 = new V3, e2 = new V3, pv = new V3, tv = new V3, qv = new V3;
    let best = far, normal = null;
    for (const mesh of meshes) {
        const pos = mesh.geometry?.attributes?.position;
        if (!pos) continue;
        m.multiplyMatrices(inv, mesh.matrixWorld);
        const idx = mesh.geometry.index?.array, tris = (idx ? idx.length : pos.count) / 3 | 0;
        for (let t = 0; t < tris; t++) {
            a.fromBufferAttribute(pos, idx ? idx[t * 3] : t * 3).applyMatrix4(m), b.fromBufferAttribute(pos, idx ? idx[t * 3 + 1] : t * 3 + 1).applyMatrix4(m), c.fromBufferAttribute(pos, idx ? idx[t * 3 + 2] : t * 3 + 2).applyMatrix4(m);
            e1.subVectors(b, a), e2.subVectors(c, a), pv.crossVectors(dir, e2);
            const det = e1.dot(pv);
            if (Math.abs(det) < 1e-10) continue;
            tv.subVectors(origin, a);
            const u = tv.dot(pv) / det;
            if (u < 0 || u > 1) continue;
            qv.crossVectors(tv, e1);
            const w = dir.dot(qv) / det;
            if (w < 0 || u + w > 1) continue;
            const d = e2.dot(qv) / det;
            if (d > near && d < best) best = d, normal = new V3().crossVectors(e1, e2).normalize();
        }
    }
    return normal ? { t: best, normal } : null;
}

// Start button on the steering wheel: beside the hub, low on the left (Ferrari) or the right (Bugatti).
function wheelSpot(s3, eye, side) {
    const wheel = s3.steeringWheel;
    if (!wheel?.userData?.axis) return null;
    const car = s3.player, box = new Box3().setFromObject(wheel);
    if (box.isEmpty()) return null;
    const inv = new M4().copy(car.matrixWorld).invert();
    const hub = box.getCenter(new V3).applyMatrix4(inv);
    const ax = wheel.userData.axis, axis = new V3(ax.x, ax.y, ax.z).transformDirection(wheel.matrixWorld).transformDirection(inv);
    if (axis.z < 0) axis.negate();
    const right = new V3(1, 0, 0);
    right.addScaledVector(axis, -right.dot(axis)).normalize();
    const up = new V3().crossVectors(axis, right);
    const target = hub.clone().addScaledVector(right, side * .075).addScaledVector(up, -.062);
    const origin = new V3(eye[0], eye[1], eye[2]), dir = target.clone().sub(origin), reach = dir.length();
    dir.normalize();
    const meshes = [];
    wheel.traverse(o => { if (o.isMesh) meshes.push(o); });
    const hit = rayMeshes(meshes, inv, origin, dir, .15, reach + .12);
    if (!hit) return { point: target.addScaledVector(axis, .02), normal: axis, wheel };
    if (hit.normal.dot(dir) > 0) hit.normal.negate();
    // Lie flat against the wheel face even where the ray grazes an edge.
    if (hit.normal.dot(axis) < .5) hit.normal.copy(axis);
    return { point: origin.addScaledVector(dir, hit.t), normal: hit.normal, wheel };
}

// The red flip cover over a Lamborghini's start button. Where the model already has
// the cover painted in its cabin texture, those triangles are lifted out and hinged;
// otherwise a cover is built over the spot on the console.
function buildFlipCover(s3, eye, skip, fallback) {
    const car = s3.player;
    car.updateMatrixWorld(true);
    const inv = new M4().copy(car.matrixWorld).invert(), m = new M4, v = new V3, p0 = new V3, p1 = new V3, p2 = new V3;
    let found = null;
    car.traverse(mesh => {
        if (!mesh.isMesh || skip.has(mesh) || Array.isArray(mesh.material) || mesh.userData.cabinOnly || mesh.name.endsWith(`:door`)) return;
        const geo = mesh.geometry, pos = geo?.attributes?.position, uv = geo?.attributes?.uv, image = mesh.material.map?.image;
        if (!pos || !uv || !image) return;
        m.multiplyMatrices(inv, mesh.matrixWorld);
        const idx = geo.index?.array, tris = (idx ? idx.length : pos.count) / 3 | 0;
        let pixels = null;
        const S = 256, red = [];
        for (let t = 0; t < tris; t++) {
            let cx = 0, cy = 0, cz = 0, u = 0, w = 0;
            for (let k = 0; k < 3; k++) {
                const i = idx ? idx[t * 3 + k] : t * 3 + k;
                v.fromBufferAttribute(pos, i).applyMatrix4(m), cx += v.x / 3, cy += v.y / 3, cz += v.z / 3, u += uv.getX(i) / 3, w += uv.getY(i) / 3;
            }
            if (Math.abs(cx) > .06 || cy < .3 || cy > .8 || cz < eye[2] - .75 || cz > eye[2] - .1) continue;
            if (!pixels) {
                try {
                    const canvas = document.createElement(`canvas`);
                    canvas.width = canvas.height = S;
                    const g = canvas.getContext(`2d`, { willReadFrequently: true });
                    g.drawImage(image, 0, 0, S, S), pixels = g.getImageData(0, 0, S, S).data;
                } catch { return; }
            }
            const o = (((w % 1 + 1) % 1 * S | 0) * S + ((u % 1 + 1) % 1 * S | 0)) * 4, col = mesh.material.color;
            const r = pixels[o] * col.r, g = pixels[o + 1] * col.g, b = pixels[o + 2] * col.b;
            if (r > 90 && r > 2.2 * g && r > 2.2 * b) {
                // surface area of the triangle, so the cover wins over small red switches
                const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
                p0.fromBufferAttribute(pos, i0).applyMatrix4(m), p1.fromBufferAttribute(pos, i1).applyMatrix4(m).sub(p0), p2.fromBufferAttribute(pos, i2).applyMatrix4(m).sub(p0);
                red.push({ t, x: cx, z: cz, area: p1.cross(p2).length() / 2 });
            }
        }
        // Group the red triangles into separate parts and keep the largest one.
        const groups = [];
        for (const tri of red) {
            let home = groups.find(g => Math.hypot(g.x - tri.x, g.z - tri.z) < .04);
            if (!home) groups.push(home = { x: tri.x, z: tri.z, area: 0, patch: [] });
            home.patch.push(tri), home.area += tri.area;
        }
        for (const g of groups) if (g.patch.length >= 6 && g.area > 4e-4 && (!found || g.area > found.area)) found = { mesh, patch: g.patch, area: g.area };
    });

    const pivot = new Group;
    pivot.name = `start-cover`;
    let restore = null, centre, own = [];
    if (found) {
        const { mesh, patch } = found, geo = mesh.geometry, pos = geo.attributes.position, idx = geo.index?.array;
        m.multiplyMatrices(inv, mesh.matrixWorld);
        const box = new Box3, taken = new Set(patch.map(p => p.t)), lid = [], rest = [];
        const tris = (idx ? idx.length : pos.count) / 3 | 0;
        for (let t = 0; t < tris; t++) {
            const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
            if (!taken.has(t)) { rest.push(i0, i1, i2); continue; }
            lid.push(i0, i1, i2);
            for (const i of [i0, i1, i2]) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(m));
        }
        // Hinged along its front edge, as on the car.
        pivot.position.set((box.min.x + box.max.x) / 2, box.min.y, box.min.z);
        car.add(pivot), car.updateMatrixWorld(true);
        const leaf = new Mesh(subGeometry(geo, lid), mesh.material);
        leaf.name = `start-cover:lid`, leaf.userData.noDamage = true;
        if (mesh.userData.cabinOnly) leaf.userData.cabinOnly = true, leaf.visible = mesh.visible, s3.cabinOnly?.push(leaf);
        leaf.position.copy(mesh.position), leaf.quaternion.copy(mesh.quaternion), leaf.scale.copy(mesh.scale);
        mesh.parent.add(leaf), leaf.updateMatrixWorld(true), pivot.attach(leaf);
        mesh.geometry = subGeometry(geo, rest);
        restore = () => { mesh.geometry.dispose(), mesh.geometry = geo, leaf.geometry.dispose(); };
        centre = new V3((box.min.x + box.max.x) / 2, box.min.y - .012, (box.min.z + box.max.z) / 2);
        // Dark well under the cover so the opening is not see-through.
        const size = box.getSize(new V3), well = new Mesh(new Box(size.x + .012, .004, size.z + .012), new Std({ color: 0x08090a, roughness: .6 }));
        well.position.copy(centre).y -= .006, car.add(well), own.push(well);
    } else {
        centre = fallback.clone();
        pivot.position.set(centre.x, centre.y + .004, centre.z - .03);
        car.add(pivot);
        const paint = new Std({ color: 0xc8102e, roughness: .28, metalness: .15 });
        const lid = new Mesh(new Box(.05, .012, .06), paint);
        lid.position.set(0, .022, .03), lid.castShadow = true;
        const lip = new Mesh(new Box(.05, .024, .008), paint);
        lip.position.set(0, .012, .058);
        pivot.add(lid, lip), own.push(lid, lip);
    }
    return {
        pivot, centre, found: !!found, amount: 0,
        set(t) { this.amount = t; pivot.rotation.x = -1.25 * ease(t); },
        // World position of the middle of the cover, for aiming.
        aim(target) { return target.copy(centre).setY(centre.y + .02).applyMatrix4(car.matrixWorld); },
        show(on) { if (!found) pivot.visible = on; for (const o of own) o.visible = on; },
        dispose() {
            pivot.rotation.x = 0, restore?.();
            for (const o of own) o.geometry.dispose(), o.material.dispose(), o.removeFromParent();
            pivot.removeFromParent();
        }
    };
}

// ---------------------------------------------------------------------------
// Sounds, built on the game's own audio graph and the car's own recordings.
// ---------------------------------------------------------------------------
function thunk(audio, heavy) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master || !audio.noiseBuf) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = audio.noiseBuf, lp.type = `lowpass`, lp.frequency.value = heavy ? 420 : 900;
    gain.gain.setValueAtTime(0, t), gain.gain.linearRampToValueAtTime(heavy ? .9 : .4, t + .006), gain.gain.exponentialRampToValueAtTime(.001, t + (heavy ? .22 : .12));
    src.connect(lp), lp.connect(gain), gain.connect(audio.master), src.start(t, Math.random(), .3);
    const osc = ctx.createOscillator(), og = ctx.createGain();
    osc.frequency.setValueAtTime(heavy ? 95 : 160, t), osc.frequency.exponentialRampToValueAtTime(heavy ? 48 : 90, t + .16);
    og.gain.setValueAtTime(heavy ? .55 : .2, t), og.gain.exponentialRampToValueAtTime(.001, t + .2);
    osc.connect(og), og.connect(audio.master), osc.start(t), osc.stop(t + .22);
}

function step(audio) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master || !audio.noiseBuf) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = audio.noiseBuf, bp.type = `bandpass`, bp.frequency.value = 500 + Math.random() * 300, bp.Q.value = .8;
    gain.gain.setValueAtTime(0, t), gain.gain.linearRampToValueAtTime(.1, t + .004), gain.gain.exponentialRampToValueAtTime(.001, t + .07);
    src.connect(bp), bp.connect(gain), gain.connect(audio.master), src.start(t, Math.random() * 1.5, .1);
}

// Starter motor, then the engine catching with a flare from the car's own recording.
function ignition(audio) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master) return;
    const t = ctx.currentTime, crank = .62;
    if (audio.noiseBuf) {
        const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), gain = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
        src.buffer = audio.noiseBuf, src.loop = true, bp.type = `bandpass`, bp.frequency.value = 1500, bp.Q.value = 1.6;
        gain.gain.setValueAtTime(0, t), gain.gain.linearRampToValueAtTime(.3, t + .03), gain.gain.setValueAtTime(.3, t + crank - .05), gain.gain.linearRampToValueAtTime(0, t + crank + .05);
        lfo.type = `square`, lfo.frequency.setValueAtTime(11, t), lfo.frequency.linearRampToValueAtTime(17, t + crank), depth.gain.value = .22;
        lfo.connect(depth), depth.connect(gain.gain);
        src.connect(bp), bp.connect(gain), gain.connect(audio.master), src.start(t), src.stop(t + crank + .1), lfo.start(t), lfo.stop(t + crank + .1);
        const whine = ctx.createOscillator(), wg = ctx.createGain();
        whine.type = `sawtooth`, whine.frequency.setValueAtTime(180, t), whine.frequency.linearRampToValueAtTime(330, t + crank);
        wg.gain.setValueAtTime(0, t), wg.gain.linearRampToValueAtTime(.05, t + .05), wg.gain.linearRampToValueAtTime(0, t + crank + .04);
        whine.connect(wg), wg.connect(audio.master), whine.start(t), whine.stop(t + crank + .1);
    }
    const buffer = audio.playerCar === `svj` ? audio.svj?.bufs?.blip ?? audio.svj?.bufs?.pull : audio.playerCar === `chiron` ? audio.chironBuffer : audio.revBuf;
    if (!buffer) return;
    const at = t + crank - .04, src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer;
    const own = buffer === audio.chironBuffer || buffer === audio.svj?.bufs?.pull;
    if (own) {
        src.loop = true, src.loopStart = .1, src.loopEnd = Math.max(.3, buffer.duration - .1);
        src.playbackRate.setValueAtTime(.55, at), src.playbackRate.linearRampToValueAtTime(1.3, at + .32), src.playbackRate.exponentialRampToValueAtTime(.68, at + 1.5);
    }
    gain.gain.setValueAtTime(0, at), gain.gain.linearRampToValueAtTime(.95, at + .05), gain.gain.setValueAtTime(.95, at + .55), gain.gain.exponentialRampToValueAtTime(.001, at + 1.75);
    src.connect(gain), gain.connect(audio.master), src.start(at, own ? .1 : 0), src.stop(at + 1.8);
}

// ---------------------------------------------------------------------------
// On-screen controls
// ---------------------------------------------------------------------------
const CSS = `
.lobby-ui{position:absolute;inset:0;z-index:30;pointer-events:none;font-family:Rajdhani,Oxanium,system-ui,sans-serif;color:#fff;user-select:none;-webkit-user-select:none;touch-action:none}
.lobby-ui *{box-sizing:border-box}
.lobby-hint{position:absolute;left:50%;top:max(env(safe-area-inset-top),14px);transform:translateX(-50%);width:max-content;max-width:min(62%,620px);padding:9px 18px;border-radius:999px;background:rgba(8,10,14,.72);border:1px solid rgba(255,255,255,.14);font-size:clamp(13px,1.9vw,17px);font-weight:600;letter-spacing:.02em;text-align:center;backdrop-filter:blur(6px)}
.lobby-sub{position:absolute;left:50%;top:calc(max(env(safe-area-inset-top),14px) + 46px);transform:translateX(-50%);font-size:12px;opacity:.72;text-shadow:0 1px 3px #000;white-space:nowrap}
.lobby-dot{position:absolute;left:50%;top:50%;width:8px;height:8px;margin:-4px;border-radius:50%;border:1.5px solid rgba(255,255,255,.9);box-shadow:0 0 0 1px rgba(0,0,0,.5);transition:transform .15s,background .15s}
.lobby-dot[data-on]{background:#ff2a3a;transform:scale(2.2);border-color:#fff}
.lobby-actions{position:absolute;right:max(env(safe-area-inset-right),18px);bottom:42%;display:flex;flex-direction:column;gap:10px;align-items:flex-end}
.lobby-ui[data-touch] .lobby-actions{bottom:auto;top:22%}
.lobby-btn{pointer-events:auto;display:flex;align-items:center;gap:10px;min-height:52px;padding:10px 20px;border-radius:14px;border:1px solid rgba(255,255,255,.22);background:rgba(10,12,16,.78);color:#fff;font:inherit;font-size:16px;font-weight:700;letter-spacing:.03em;cursor:pointer;backdrop-filter:blur(6px);touch-action:none}
.lobby-btn:active{transform:scale(.96)}
.lobby-btn[data-kind=start]{background:#c8102e;border-color:#ff8090;box-shadow:0 0 26px rgba(255,40,60,.65);animation:lobby-pulse 1s ease-in-out infinite}
.lobby-btn kbd{display:inline-grid;place-items:center;min-width:24px;height:24px;padding:0 6px;border-radius:6px;background:rgba(255,255,255,.16);font:inherit;font-size:13px}
.lobby-ui[data-touch] .lobby-btn kbd{display:none}
@keyframes lobby-pulse{50%{box-shadow:0 0 40px rgba(255,40,60,.95)}}
.lobby-skip{position:absolute;right:max(env(safe-area-inset-right),14px);top:max(env(safe-area-inset-top),14px);min-height:40px;padding:6px 14px;font-size:13px;font-weight:600;opacity:.85}
.lobby-stick{position:absolute;left:max(env(safe-area-inset-left),26px);bottom:max(env(safe-area-inset-bottom),26px);width:132px;height:132px;border-radius:50%;background:rgba(10,12,16,.4);border:1px solid rgba(255,255,255,.22);pointer-events:auto;touch-action:none}
.lobby-stick i{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px;border-radius:50%;background:rgba(255,255,255,.82)}
.lobby-pad{position:absolute;bottom:max(env(safe-area-inset-bottom),22px);display:flex;gap:14px;pointer-events:none}
.lobby-pad[data-side=left]{left:max(env(safe-area-inset-left),22px)}
.lobby-pad[data-side=right]{right:max(env(safe-area-inset-right),22px);align-items:flex-end}
.lobby-key{pointer-events:auto;width:78px;height:78px;border-radius:18px;border:1px solid rgba(255,255,255,.24);background:rgba(10,12,16,.6);color:#fff;font:inherit;font-size:30px;font-weight:700;touch-action:none}
.lobby-key[data-held]{background:rgba(255,255,255,.3)}
.lobby-key[data-k=gas]{height:112px;background:rgba(200,16,46,.72);font-size:15px;letter-spacing:.06em}
.lobby-key[data-k=brake]{font-size:14px;letter-spacing:.06em}
.lobby-speed{position:absolute;left:50%;bottom:max(env(safe-area-inset-bottom),18px);transform:translateX(-50%);padding:6px 16px;border-radius:12px;background:rgba(8,10,14,.66);font-size:26px;font-weight:700;font-variant-numeric:tabular-nums}
.lobby-speed small{font-size:12px;opacity:.7;margin-left:4px}
.lobby-way{position:absolute;left:50%;top:calc(max(env(safe-area-inset-top),14px) + 70px);transform:translateX(-50%);font-size:14px;font-weight:700;text-shadow:0 1px 4px #000;display:flex;gap:8px;align-items:center}
.lobby-way b{display:inline-block;font-size:20px;transition:transform .1s linear}
.lobby-fade{position:absolute;inset:0;background:#000;opacity:0;transition:opacity .6s}
.lobby-ui [hidden]{display:none!important}
`;

function el(tag, cls, parent, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    parent?.appendChild(node);
    return node;
}

// ---------------------------------------------------------------------------
export async function runLobby({ scene: s3, audio, surface, car: carKey, eyes, loadCar, snapshot }) {
    const lang = (localStorage.getItem(`revuelto-lang`) || `pt`).startsWith(`en`) ? `en` : `pt`;
    const L = TEXT[lang];
    const car = s3.player;
    if (!car) return {};
    const eye = (eyes?.[carKey]?.eye ?? [-.36, 1, .1]).slice();
    const look = s3.freeLook;

    // Light and sky as the highway has them at the start line.
    try { await s3.render({ ...snapshot, dt: .016, traffic: [], particles: [] }, true); } catch {}

    // ---- car ----
    car.position.set(0, 0, 0), car.rotation.set(0, 0, 0), car.updateMatrixWorld(true);
    const dims = measureCar(s3, eye);
    const kind = DOORS[carKey] ?? `swing`;
    const off = START_SPOTS[START_KIND[carKey] ?? `console`];
    const spot = [eye[0] + off[0], eye[1] + off[1], eye[2] + off[2]];
    const scan = scanCar(s3, eye, dims, kind, spot);
    const found = findDoorParts(s3, eye, dims, kind, { ...DOOR_TUNE[carKey], ...(window.__doorDebug ? { debug: window.__doorDebug } : null) });
    if (found) dims.doorFront = found.env.zmin, dims.doorRear = found.env.zmax;
    const door = buildDoor(s3, found?.parts ?? scan.parts, dims, kind, eye, found ? null : scan.jamb, found?.env, DOOR_TUNE[carKey]);
    if (window.__dev) window.__lobbyDev = { s3, door, found, dims, eye, carKey }; // localhost-only debug hook
    const buttonStyle = BUTTON_STYLE[carKey] ?? (FLIP.has(carKey) ? `lambo` : `plain`);
    const skipParts = new Set;
    for (const w of s3.playerWheels) w.mesh.traverse(o => skipParts.add(o));
    s3.steeringWheel?.traverse(o => skipParts.add(o));
    const cover = FLIP.has(carKey) ? buildFlipCover(s3, eye, skipParts, scan.point) : null;
    const onWheel = !cover && /^wheel/.test(START_KIND[carKey] ?? ``) ? wheelSpot(s3, eye, START_KIND[carKey] === `wheel` ? -1 : 1) : null;
    const button = cover ? buildStartButton(car, cover.centre, new V3(0, 1, 0), buttonStyle)
        : onWheel ? buildStartButton(car, onWheel.point, onWheel.normal, buttonStyle)
        : buildStartButton(car, scan.point, scan.normal, buttonStyle);
    if (onWheel) car.updateMatrixWorld(true), onWheel.wheel.attach(button.group); // turns with the wheel
    button.group.visible = false;
    cover?.show(false);
    const handle = new V3(-dims.half - .15, .9, (dims.doorFront + dims.doorRear) / 2);

    // ---- world ----
    const localhost = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    const world = buildWorld(s3.low && !(localhost && window.__lobbyFull), localhost && window.__lobbyMirror || (s3.software ? 0 : s3.low ? 1 : 2));
    const hidden = [];
    const keep = new Set([car, s3.sun, s3.sun.target, s3.hemi, s3.rimWarm, s3.rimCool, s3.playerShadow].filter(Boolean));
    for (const child of s3.scene.children) if (!keep.has(child) && child.visible) child.visible = false, hidden.push(child);
    s3.scene.add(world.group);
    const fogWas = [s3.fog.near, s3.fog.far];
    s3.fog.near = 120, s3.fog.far = 520;
    // A wider sun shadow than on the road: the lot is seen from eye height in every direction.
    const shade = s3.sun.shadow.camera, shadeWas = [shade.left, shade.right, shade.top, shade.bottom, shade.far], sunWas = s3.sun.color.getHex(), sunAt = s3.sun.position.clone(), sunTo = s3.sun.target.position.clone();
    shade.left = -24, shade.right = 24, shade.top = 26, shade.bottom = -18, shade.far = 110, shade.updateProjectionMatrix(), s3.sun.color.set(0xffe2b8);
    const obstacles = world.colliders.slice();
    let disposed = false;
    if (loadCar) for (const key of world.fleet) loadCar(key).then(model => {
        if (!disposed) obstacles.push(...world.park(key, model));
    }).catch(error => console.warn(`parked car ${key}`, error));

    // ---- state ----
    const state = {
        mode: `walk`,            // walk | entering | exiting | seated
        px: SPAWN.x, pz: SPAWN.z, bob: 0, stepAt: 0,
        cx: CAR_SPOT.x, cz: CAR_SPOT.z, heading: CAR_SPOT.heading, speed: 0, steer: 0,
        doorOpen: false, doorT: 0, lid: false, lidT: 0, pressAt: 0, engine: false, engineAt: 0, anim: 0, from: null,
        view: `cockpit`, done: false, t: 0, noteAt: 0, note: ``
    };
    look.reset(), look.yaw = SPAWN.yaw, look.yawLimit = Math.PI, look.pitchMin = -1.2, look.pitchMax = 1.1;
    // Body roll, the driver's head and lamps follow the highway's own rules.
    const M = s3.constructor.motion;
    const seatPitch = -Math.atan((eyes?.[carKey]?.drop ?? .9) / 30);
    const lightsOn = (s3.headL?.intensity ?? 0) > 0, noDrl = !!M?.noDrl.has(s3.playerKey);
    let braking = null, turned = 0;
    const setBrake = on => {
        if (on === braking) return;
        braking = on;
        if (s3.engineBrakeLight) s3.engineBrakeLight.visible = on;
        const level = M ? M.lamps(lightsOn, on, noDrl) : { tail: on ? 3 : .15, brake: on ? 4 : 0 };
        for (const m of s3.playerTail ?? []) m.emissiveIntensity = s3.playerKey === `chiron` ? on ? 2.6 : lightsOn ? 1.5 : .2 : level.tail;
        for (const m of s3.playerBrakeOnly ?? []) m.emissiveIntensity = level.brake;
        for (const { mesh, kind } of s3.lightHalos ?? []) {
            if (kind !== `brake` && kind !== `tail`) continue;
            mesh.material.opacity = on ? .65 : kind === `brake` ? 0 : lightsOn ? .4 : noDrl ? 0 : .035, mesh.visible = mesh.material.opacity > 0;
        }
        const rig = s3.chironRig;
        if (rig) rig.rear.material.opacity = on ? 1 : lightsOn ? .8 : 0, rig.rearGlow.material.opacity = on ? .5 : lightsOn ? .25 : 0;
    };
    car.rotation.order = `YXZ`;
    const placeCar = () => {
        car.position.set(state.cx, 0, state.cz), car.rotation.set(s3.body?.pitch ?? 0, state.heading, s3.body?.roll ?? 0), car.updateMatrixWorld(true);
        if (s3.playerShadow) s3.playerShadow.position.x = state.cx, s3.playerShadow.position.z = state.cz, s3.playerShadow.rotation.z = -state.heading;
    };
    placeCar();

    // ---- interface ----
    const style = el(`style`, ``, document.head);
    style.textContent = CSS;
    const ui = el(`div`, `lobby-ui`, surface);
    const hint = el(`div`, `lobby-hint`, ui), sub = el(`div`, `lobby-sub`, ui), dot = el(`div`, `lobby-dot`, ui);
    const way = el(`div`, `lobby-way`, ui);
    const wayArrow = el(`b`, ``, way, `↑`), wayText = el(`span`, ``, way);
    const actions = el(`div`, `lobby-actions`, ui);
    const skip = el(`button`, `lobby-btn lobby-skip`, ui, L.skip);
    const stick = el(`div`, `lobby-stick`, ui), knob = el(`i`, ``, stick);
    const padL = el(`div`, `lobby-pad`, ui), padR = el(`div`, `lobby-pad`, ui);
    padL.dataset.side = `left`, padR.dataset.side = `right`;
    const speedo = el(`div`, `lobby-speed`, ui);
    const fade = el(`div`, `lobby-fade`, ui);
    const coarse = window.matchMedia(`(pointer: coarse)`).matches || navigator.maxTouchPoints > 0;
    const setTouch = on => { on ? ui.dataset.touch = `` : delete ui.dataset.touch; };
    setTouch(coarse);

    const input = { fwd: 0, strafe: 0, run: false, gas: false, brake: false, left: false, right: false };
    const keys = new Set, held = new Set;
    const drivePad = {};
    for (const [k, label, parent] of [[`left`, `◀`, padL], [`right`, `▶`, padL], [`brake`, lang === `en` ? `BRAKE` : `FREIO`, padR], [`gas`, lang === `en` ? `GAS` : `ACELERAR`, padR]]) {
        const b = el(`button`, `lobby-key`, parent, label);
        b.dataset.k = k, drivePad[k] = b;
        const set = on => e => { e.preventDefault(); on ? (held.add(k), b.dataset.held = ``, b.setPointerCapture?.(e.pointerId)) : (held.delete(k), delete b.dataset.held); };
        b.addEventListener(`pointerdown`, set(true)), b.addEventListener(`pointerup`, set(false)), b.addEventListener(`pointercancel`, set(false)), b.addEventListener(`lostpointercapture`, set(false));
        b.addEventListener(`contextmenu`, e => e.preventDefault());
    }
    // Walking stick: tracks one finger; the vector is in screen space of the game.
    let stickId = null, stickX = 0, stickY = 0;
    const stickMove = e => {
        if (e.pointerId !== stickId) return;
        const r = stick.getBoundingClientRect();
        let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        if (surface.closest(`[data-phone-rotated]`)) [dx, dy] = [dy, -dx];
        const max = 46, len = Math.hypot(dx, dy) || 1, k = Math.min(1, max / len);
        dx *= k, dy *= k, knob.style.transform = `translate(${dx}px,${dy}px)`;
        stickX = dx / max, stickY = dy / max;
    };
    const stickEnd = e => { if (e.pointerId === stickId) stickId = null, stickX = stickY = 0, knob.style.transform = ``; };
    stick.addEventListener(`pointerdown`, e => { e.preventDefault(), stickId = e.pointerId, stick.setPointerCapture?.(e.pointerId), stickMove(e); });
    stick.addEventListener(`pointermove`, stickMove), stick.addEventListener(`pointerup`, stickEnd), stick.addEventListener(`pointercancel`, stickEnd);

    let buttons = [];   // [{ id, label, key, kind, run }]
    let shown = ``;
    const setButtons = list => {
        buttons = list;
        const sig = list.map(b => b.id).join(`|`);
        if (sig === shown) return;
        shown = sig, actions.replaceChildren();
        for (const b of list) {
            const node = el(`button`, `lobby-btn`, actions);
            node.dataset.kind = b.kind ?? ``, node.dataset.action = b.id;
            el(`kbd`, ``, node, b.key), el(`span`, ``, node, b.label);
            node.addEventListener(`pointerdown`, e => { e.preventDefault(), e.stopPropagation(), b.run(); });
        }
    };
    const onKey = down => e => {
        if (e.repeat && down) { if (/^(Arrow|Space|Key[WASDEFC])/.test(e.code)) e.preventDefault(); return; }
        if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
        down ? keys.add(e.code) : keys.delete(e.code);
        if (!down) return;
        setTouch(false);
        const key = e.code === `Enter` ? `E` : e.code.replace(`Key`, ``);
        if (key === `C` && state.mode === `seated`) { toggleView(); return; }
        buttons.find(b => b.key === key)?.run();
    };
    const kd = onKey(true), ku = onKey(false);
    window.addEventListener(`keydown`, kd), window.addEventListener(`keyup`, ku);
    const onTouch = e => { if (e.pointerType === `touch`) setTouch(true); };
    window.addEventListener(`pointerdown`, onTouch, true);
    const onBlur = () => { keys.clear(), held.clear(); };
    window.addEventListener(`blur`, onBlur);

    // ---- actions ----
    const setDoor = open => {
        if (state.doorOpen === open) return;
        state.doorOpen = open;
        open ? thunk(audio, false) : setTimeout(() => thunk(audio, true), DOOR_TIME * 620);
    };
    const seatWorld = (target = new V3) => target.set(eye[0], eye[1], eye[2]).applyMatrix4(car.matrixWorld);
    const enter = () => {
        state.mode = `entering`, state.anim = 0;
        state.from = { x: state.px, y: EYE_HEIGHT, z: state.pz, yaw: look.yaw, pitch: look.pitch };
        look.enabled = false;
    };
    const leave = () => {
        state.mode = `exiting`, state.anim = 0, state.from = { yaw: look.yaw, pitch: look.pitch };
        look.enabled = false, state.view = `cockpit`;
    };
    const start = () => {
        if (state.engine || state.engineAt) return;
        audio?.unlock?.(), ignition(audio), state.engineAt = state.t + .7, state.pressAt = state.t;
        button.cap.material.emissiveIntensity = 2.4;
    };
    const liftLid = () => { if (!state.lid) state.lid = true, thunk(audio, false); };
    const toggleView = () => { state.view = state.view === `cockpit` ? `chase` : `cockpit`, look.reset(); };
    const finish = () => {
        if (state.done) return;
        state.done = true, fade.style.opacity = `1`;
        setTimeout(end, 650);
    };
    skip.addEventListener(`pointerdown`, e => { e.preventDefault(), e.stopPropagation(), finish(); });

    // ---- collision ----
    const walkAreas = [
        { minX: LOT.minX, maxX: LOT.maxX, minZ: SHOWROOM_Z, maxZ: LOT.maxZ },
        { minX: ROAD.minX, maxX: ROAD.maxX + 1, minZ: ROAD.minZ, maxZ: ROAD.maxZ }
    ];
    const driveAreas = [
        { minX: LOT.minX, maxX: LOT.maxX, minZ: LOT.minZ, maxZ: LOT.maxZ },
        { minX: ROAD.minX, maxX: ROAD.maxX + 2, minZ: ROAD.minZ, maxZ: ROAD.maxZ }
    ];
    // Keeps a circle inside the union of the areas and out of the boxes.
    const confine = (p, r, areas, boxes) => {
        let best = null, bestD = Infinity, hit = false;
        for (const a of areas) {
            const x = clamp(p.x, a.minX + r, a.maxX - r), z = clamp(p.z, a.minZ + r, a.maxZ - r), d = (x - p.x) ** 2 + (z - p.z) ** 2;
            if (d < bestD) bestD = d, best = { x, z };
        }
        if (best && bestD > 1e-8) p.x = best.x, p.z = best.z, hit = true;
        for (const b of boxes) {
            const nx = clamp(p.x, b.minX, b.maxX), nz = clamp(p.z, b.minZ, b.maxZ), dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
            if (d2 >= r * r) continue;
            hit = true;
            if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = nx + dx / d * r, p.z = nz + dz / d * r; }
            else {
                const l = p.x - b.minX, rr = b.maxX - p.x, t = p.z - b.minZ, bt = b.maxZ - p.z, m = Math.min(l, rr, t, bt);
                if (m === l) p.x = b.minX - r; else if (m === rr) p.x = b.maxX + r; else if (m === t) p.z = b.minZ - r; else p.z = b.maxZ + r;
            }
        }
        return hit;
    };
    const tmp = new V3, tmp2 = new V3, invCar = new M4;
    // The player's own car is a box in its own frame.
    const avoidCar = p => {
        invCar.copy(car.matrixWorld).invert(), tmp.set(p.x, 0, p.z).applyMatrix4(invCar);
        const hw = dims.half + BODY_RADIUS - .05, hl = dims.length / 2 + BODY_RADIUS;
        if (Math.abs(tmp.x) >= hw || Math.abs(tmp.z) >= hl) return;
        const dx = hw - Math.abs(tmp.x), dz = hl - Math.abs(tmp.z);
        if (dx < dz) tmp.x = Math.sign(tmp.x || 1) * hw; else tmp.z = Math.sign(tmp.z || 1) * hl;
        tmp.y = 0, tmp.applyMatrix4(car.matrixWorld), p.x = tmp.x, p.z = tmp.z;
    };

    // ---- camera ----
    const cam = s3.camera, euler = new Euler(0, 0, 0, `YXZ`), headEuler = new Euler, q = new Quat, carQ = new Quat, forward = new V3, buttonWorld = new V3, eyeWorld = new V3;
    const setCabin = on => {
        s3.setCockpitGlass?.(on);
        for (const o of s3.cabinOnly ?? []) o.visible = on || state.doorT > 0;
        button.group.visible = on, cover?.show(on);
    };
    const firstPerson = (x, y, z, yaw, pitch) => {
        cam.position.set(x, y, z), cam.quaternion.setFromEuler(euler.set(pitch, yaw, 0));
    };
    const seatedCamera = () => {
        const n = s3.head ?? { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 };
        cam.position.set(eye[0] + n.x, eye[1] + n.y, eye[2] + n.z).applyMatrix4(car.matrixWorld);
        // The head leans and looks into the turn, and takes part of the body roll.
        cam.quaternion.setFromEuler(euler.set(seatPitch, state.heading, 0))
            .multiply(q.setFromEuler(headEuler.set(n.pitch, n.yaw, (s3.body?.roll ?? 0) * .45 + n.roll)))
            .multiply(q.setFromEuler(euler.set(look.pitch, look.yaw, 0)));
    };
    const chaseCamera = dt => {
        const fx = -Math.sin(state.heading), fz = -Math.cos(state.heading);
        const yaw = state.heading + look.yaw, dist = 6.4, up = clamp(.3 - look.pitch, .08, 1.3);
        const bx = Math.sin(yaw) * Math.cos(up) * dist, bz = Math.cos(yaw) * Math.cos(up) * dist;
        tmp.set(state.cx + bx, .9 + Math.sin(up) * dist, state.cz + bz);
        cam.position.lerp(tmp, 1 - Math.exp(-9 * dt));
        cam.up.set(0, 1, 0), cam.lookAt(state.cx + fx * 1.5, .95, state.cz + fz * 1.5);
    };
    const setLens = (fov, near) => {
        if (Math.abs(cam.fov - fov) > .05 || cam.near !== near) cam.fov = fov, cam.near = near, cam.updateProjectionMatrix();
    };

    // ---- frame ----
    let raf = 0, last = 0, resolve;
    const result = new Promise(r => { resolve = r; });
    const say = (text, secs = 2.2) => { state.note = text, state.noteAt = state.t + secs; };

    const update = dt => {
        state.t += dt;
        const touch = `touch` in ui.dataset;
        // merged input
        const kx = (keys.has(`KeyD`) || keys.has(`ArrowRight`) ? 1 : 0) - (keys.has(`KeyA`) || keys.has(`ArrowLeft`) ? 1 : 0);
        const ky = (keys.has(`KeyW`) || keys.has(`ArrowUp`) ? 1 : 0) - (keys.has(`KeyS`) || keys.has(`ArrowDown`) ? 1 : 0);
        input.strafe = clamp(kx + stickX, -1, 1), input.fwd = clamp(ky - stickY, -1, 1);
        input.run = keys.has(`ShiftLeft`) || keys.has(`ShiftRight`) || Math.hypot(stickX, stickY) > .92;
        input.gas = ky > 0 || held.has(`gas`), input.brake = ky < 0 || keys.has(`Space`) || held.has(`brake`);
        input.left = kx < 0 || held.has(`left`), input.right = kx > 0 || held.has(`right`);

        // door
        const target = state.doorOpen ? 1 : 0;
        if (state.doorT !== target) state.doorT = clamp(state.doorT + Math.sign(target - state.doorT) * dt / DOOR_TIME, 0, 1), door.set(state.doorT);
        if (state.engineAt && state.t >= state.engineAt) state.engine = true, state.engineAt = 0;
        if (cover && state.lid && state.lidT < 1) state.lidT = Math.min(1, state.lidT + dt / LID_TIME), cover.set(state.lidT);
        button.push(state.pressAt ? clamp(1 - Math.abs((state.t - state.pressAt) / .16 - 1), 0, 1) : 0);

        const driving = state.mode === `seated` && state.engine && !state.doorOpen && state.doorT === 0;
        let acts = [], message = L.walk, aimed = false;

        if (state.mode === `walk`) {
            look.enabled = true, look.yawLimit = Math.PI, look.pitchMin = -1.2, look.pitchMax = 1.1;
            const len = Math.hypot(input.fwd, input.strafe);
            if (len > .05) {
                const sp = (input.run ? RUN_SPEED : WALK_SPEED) * Math.min(1, len) * dt;
                const fx = -Math.sin(look.yaw), fz = -Math.cos(look.yaw);
                const p = { x: state.px + (fx * input.fwd - fz * input.strafe) / Math.max(1, len) * sp, z: state.pz + (fz * input.fwd + fx * input.strafe) / Math.max(1, len) * sp };
                confine(p, BODY_RADIUS, walkAreas, obstacles), avoidCar(p), confine(p, BODY_RADIUS, walkAreas, obstacles);
                const moved = Math.hypot(p.x - state.px, p.z - state.pz);
                state.px = p.x, state.pz = p.z, state.bob += moved * 3.4;
                if (state.bob - state.stepAt > Math.PI) state.stepAt = state.bob, step(audio);
            }
            setLens(66, .08), setCabin(false);
            firstPerson(state.px, EYE_HEIGHT + Math.sin(state.bob * 2) * .028, state.pz, look.yaw, look.pitch);
            tmp2.copy(handle).applyMatrix4(car.matrixWorld);
            const near = Math.hypot(tmp2.x - state.px, tmp2.z - state.pz) < REACH;
            if (near) {
                acts = state.doorOpen
                    ? [{ id: `enter`, label: L.enter, key: `E`, run: enter }, { id: `close`, label: L.close, key: `F`, run: () => setDoor(false) }]
                    : [{ id: `open`, label: L.open, key: `E`, run: () => setDoor(true) }];
                message = state.doorOpen ? L.enter : L.open;
            } else if (obstacles.some(b => b.other && Math.hypot(clamp(state.px, b.minX, b.maxX) - state.px, clamp(state.pz, b.minZ, b.maxZ) - state.pz) < 1.3)) message = L.other;
            else if (state.pz < SHOWROOM_Z + 5 && DOORS_X.some(x => Math.abs(state.px - x) < 2.6)) message = L.closed;
            sub.textContent = touch ? L.lookTouch : `${L.move} · ${L.lookMouse}`;
        } else if (state.mode === `entering` || state.mode === `exiting`) {
            state.anim = Math.min(1, state.anim + dt / ENTER_TIME);
            const inward = state.mode === `entering`, t = inward ? state.anim : 1 - state.anim, k = ease(t);
            seatWorld(eyeWorld);
            // Standing spot beside the open door, then duck under the roof into the seat.
            tmp2.set(-dims.half - .75, 0, eye[2] + .35).applyMatrix4(car.matrixWorld);
            const from = inward ? state.from : { x: tmp2.x, y: EYE_HEIGHT, z: tmp2.z };
            const mid = { x: lerp(tmp2.x, eyeWorld.x, .35), y: eye[1] + .22, z: lerp(tmp2.z, eyeWorld.z, .35) };
            const a = Math.min(1, k * 2), b = Math.max(0, k * 2 - 1);
            const x = lerp(lerp(from.x, mid.x, a), eyeWorld.x, b), y = lerp(lerp(from.y, mid.y, a), eyeWorld.y, b) - Math.sin(k * Math.PI) * .12, z = lerp(lerp(from.z, mid.z, a), eyeWorld.z, b);
            const seatYaw = state.heading, outYaw = inward ? state.from.yaw : state.heading - Math.PI / 2;
            const seatPitchNow = inward ? seatPitch : state.from.pitch + seatPitch, outPitch = inward ? state.from.pitch : -.05;
            const yaw = angleLerp(outYaw, inward ? seatYaw : seatYaw + state.from.yaw, k), pitch = lerp(outPitch, seatPitchNow, k) - Math.sin(k * Math.PI) * .3;
            setLens(lerp(66, 72, k), k > .4 ? .03 : .08), setCabin(k > .45);
            firstPerson(x, y, z, yaw, pitch);
            message = ``, sub.textContent = ``;
            if (state.anim >= 1) {
                look.enabled = true;
                if (inward) state.mode = `seated`, look.reset(), look.yawLimit = 2.6, look.pitchMin = -.8, look.pitchMax = .75;
                else state.mode = `walk`, state.px = tmp2.x, state.pz = tmp2.z, look.reset(), look.yaw = state.heading - Math.PI / 2, look.yawLimit = Math.PI;
            }
        } else {
            // seated: parked with the engine off, idling, or driving
            const cockpit = state.view === `cockpit` || !driving;
            look.enabled = true;
            look.yawLimit = cockpit ? 2.6 : Math.PI, look.pitchMin = cockpit ? -.8 : -1.2, look.pitchMax = cockpit ? .75 : .3;
            const headingWas = state.heading;
            if (driving) {
                const want = (input.right ? 1 : 0) - (input.left ? 1 : 0);
                state.steer += (want - state.steer) * (1 - Math.exp(-(want ? 5 : 8) * dt));
                if (input.gas) state.speed = state.speed < 0 ? Math.min(0, state.speed + BRAKE * dt) : Math.min(LOT_TOP, state.speed + ACCEL * dt);
                else if (input.brake) state.speed = state.speed > .3 ? Math.max(0, state.speed - BRAKE * dt) : Math.max(-REVERSE_TOP, state.speed - ACCEL * .6 * dt);
                else state.speed *= Math.exp(-DRAG * dt), Math.abs(state.speed) < .05 && (state.speed = 0);
                const lock = STEER_LOCK * (1 - Math.min(.6, Math.abs(state.speed) / 34));
                state.heading -= state.speed / WHEELBASE * Math.tan(state.steer * lock) * dt;
                const fx = -Math.sin(state.heading), fz = -Math.cos(state.heading);
                state.cx += fx * state.speed * dt, state.cz += fz * state.speed * dt;
                // three circles along the car against the lot edges and obstacles
                let bumped = false;
                for (const o of [-1.5, 0, 1.5]) {
                    const p = { x: state.cx + fx * o, z: state.cz + fz * o }, x0 = p.x, z0 = p.z;
                    if (confine(p, dims.half + .05, driveAreas, obstacles)) state.cx += p.x - x0, state.cz += p.z - z0, bumped = true;
                }
                if (bumped && Math.abs(state.speed) > 2.5) state.speed *= .35, thunk(audio, true);
                for (const w of s3.playerWheels) w.mesh.rotation.x -= (braking ? 0 : state.speed) / Math.max(.05, w.radius) * dt, w.front && (w.mesh.rotation.y = -state.steer * .49);
                if (s3.steeringWheel) s3.steeringWheel.quaternion.setFromAxisAngle(s3.steeringWheel.userData.axis, -steerAngle(state.steer));
                if (state.cx < HIGHWAY_X) finish();
            } else state.speed = 0;
            // The same body roll, dive and head sway as on the highway.
            turned = headingWas - state.heading;                      // to the right is positive
            const kmhNow = Math.abs(state.speed) * 3.6, rot = state.steer * .25 * (state.speed < 0 ? -1 : 1);
            setBrake(driving && (input.brake ? state.speed > .3 : input.gas && state.speed < -.3));
            if (M && s3.body && s3.head) {
                s3.body = M.body(s3.body, rot, kmhNow, braking, dt);
                s3.head.lastRot = rot - turned;                        // the head feels the real cornering force
                s3.head = M.head(s3.head, { rot, speedKmh: kmhNow, steer: state.steer, braking, shake: 0, dt });
            }
            placeCar();
            setCabin(cockpit);
            if (cockpit) setLens(72, .03), seatedCamera(); else setLens(62, .1), chaseCamera(dt);
            // aiming at the start button
            if (!state.engine && !state.engineAt) {
                const closed = cover && !state.lid;
                closed ? cover.aim(buttonWorld) : button.group.getWorldPosition(buttonWorld);
                cam.getWorldDirection(forward);
                tmp.subVectors(buttonWorld, cam.position).normalize();
                aimed = forward.angleTo(tmp) < AIM_CONE && (!cover || closed || state.lidT === 1);
                button.cap.material.emissiveIntensity = aimed && !closed ? 1.6 + Math.sin(state.t * 9) * .5 : .5;
                if (aimed) acts.push(closed ? { id: `lift`, label: L.lift, key: `E`, kind: `start`, run: liftLid } : { id: `start`, label: L.start, key: `E`, kind: `start`, run: start });
            }
            const still = Math.abs(state.speed) < .4;
            if (still && !state.engineAt) {
                acts.push({ id: state.doorOpen ? `close` : `open`, label: state.doorOpen ? L.close : L.open, key: `F`, run: () => setDoor(!state.doorOpen) });
                if (state.doorOpen && state.doorT === 1 && !aimed) acts.push({ id: `exit`, label: L.exit, key: `E`, run: leave });
            }
            message = !state.engine ? (cover ? (state.lid ? L.findUnder : L.findLid) : L.find) : state.doorOpen || state.doorT > 0 ? L.shut : L.drive;
            sub.textContent = driving ? (touch ? L.lookTouch : `${L.driveKeys} · ${L.lookMouse}`) : touch ? L.lookTouch : L.lookMouse;
        }

        // engine sound follows the lot speed; revving in place when stopped with the door open
        const kmh = Math.abs(state.speed) * 3.6;
        if (state.engine) audio?.setEngine?.(kmh, driving && input.gas, true, false, 0, 0, driving && input.brake);
        else audio?.setEngine?.(0, false, false);

        if (state.mode !== `seated`) turned = 0;

        const lift = world.update(dt, state.cx, state.cz, driving);
        if (driving && lift < .6 && state.cx < LOT.minX + 3.2 && state.cx > LOT.minX - 2 && state.speed > 0) state.speed = Math.min(state.speed, 1.2);

        // interface
        setButtons(acts);
        if (state.noteAt > state.t) message = state.note;
        hint.hidden = !message, hint.textContent = message;
        dot.hidden = state.mode === `entering` || state.mode === `exiting` || (driving && state.view !== `cockpit`);
        aimed ? dot.dataset.on = `` : delete dot.dataset.on;
        stick.hidden = !(touch && state.mode === `walk`);
        padL.hidden = padR.hidden = !(touch && driving);
        speedo.hidden = !driving;
        if (driving) speedo.innerHTML = `${Math.round(kmh)}<small>km/h</small>`;
        way.hidden = !driving;
        if (driving) {
            // arrow toward the gate, then down the exit road, relative to the car's nose
            const tx = state.cx > LOT.minX + 1 ? LOT.minX - 2 : HIGHWAY_X - 10, dx = tx - state.cx, dz = ROAD_Z - state.cz;
            const rel = Math.atan2(-dx, -dz) - state.heading;
            wayArrow.style.transform = `rotate(${-rel}rad)`;
            wayText.textContent = `${L.highway} · ${Math.max(0, Math.round(state.cx - HIGHWAY_X))} m`;
        }
        skip.hidden = state.mode !== `walk` && !driving;

        // sun shadow follows the action
        const fx = state.mode === `walk` ? state.px : state.cx, fz = state.mode === `walk` ? state.pz : state.cz;
        s3.sun.position.set(fx + SUN_DIR.x * 50, SUN_DIR.y * 50, fz + SUN_DIR.z * 50), s3.sun.target.position.set(fx, 0, fz), s3.sun.target.updateMatrixWorld();
        s3.renderer.shadowMap.needsUpdate = true;
        surface.dataset.lobby = state.mode + (driving ? `:drive` : ``);
    };

    const frame = now => {
        raf = requestAnimationFrame(frame);
        const dt = last ? Math.min((now - last) / 1000, .05) : .016;
        last = now;
        if (document.hidden || state.ended) return;
        try {
            update(dt);
            world.reflect(s3.renderer, s3.scene, cam), s3.gfx.setSpeed?.(0, dt), s3.gfx.render();
        } catch (error) {
            console.error(`lobby`, error), finish();
        }
    };

    function end() {
        if (state.ended) return;
        state.ended = true, disposed = true;
        cancelAnimationFrame(raf);
        window.removeEventListener(`keydown`, kd), window.removeEventListener(`keyup`, ku), window.removeEventListener(`pointerdown`, onTouch, true), window.removeEventListener(`blur`, onBlur);
        cover?.dispose(), door.set(0), door.dispose(), button.dispose();
        setCabin(false);
        for (const w of s3.playerWheels) w.front && (w.mesh.rotation.y = 0);
        world.dispose();
        for (const child of hidden) child.visible = true;
        s3.fog.near = fogWas[0], s3.fog.far = fogWas[1];
        [shade.left, shade.right, shade.top, shade.bottom, shade.far] = shadeWas, shade.updateProjectionMatrix(), s3.sun.color.setHex(sunWas);
        s3.sun.position.copy(sunAt), s3.sun.target.position.copy(sunTo), s3.sun.target.updateMatrixWorld(), s3.renderer.shadowMap.needsUpdate = true;
        setBrake(false);
        car.rotation.order = `XYZ`;
        car.position.set(0, 0, 0), car.rotation.set(0, 0, 0), cam.up.set(0, 1, 0);
        look.enabled = true, look.reset(), look.yawLimit = Math.PI;
        delete surface.dataset.lobby;
        const started = state.engine;
        // Leave the black cover up for a beat so the highway appears under it.
        setTimeout(() => { fade.style.opacity = `0`; setTimeout(() => { ui.remove(), style.remove(); }, 650); }, 250);
        for (const node of [hint, sub, dot, way, actions, skip, stick, padL, padR, speedo]) node.remove();
        resolve({ speed: started ? HANDOFF_KMH : 0, gas: started && input.gas, view: started ? state.view : null });
    }

    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__lobby = { found, door, get braking() { return braking; }, s3, car, cover, button, liftLid, state, look, dims, scan, eye, finish, setDoor, enter, start, input, keys };
    update(.016);
    raf = requestAnimationFrame(frame);
    return { ready: true, result };
}

// Geometry helpers are exported for regression checks against the real models.
export { findDoorParts, measureCar, buildDoor, DOOR_TUNE, DOORS };
