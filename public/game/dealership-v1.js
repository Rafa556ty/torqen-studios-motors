// The Torqen Studios Motors building: a gold-framed glass front with a 3D sign,
// three shut entrances, and real-time reflections of the lot in the curtain wall.
import {
    cn as Std, in as Mesh, yn as Plane, pt as Box, wt as Cyl, an as Basic, ht as BufGeo, mt as BufAttr,
    Mn as Shape, kt as Extrude, gn as Path, jn as ShaderMat, _n as Camera, rn as M4, Kn as V3, Nt as Group, WebGLRenderTarget
} from "./index-v6.js";
import { GLYPHS } from "./sign-glyphs-v1.js";

// ---- shape of the building ----
export const FRONT_HALF = 34, HEIGHT = 17.4, DEPTH = 34, GLASS_TOP = 14.6;
export const DOORS_X = [-17, 0, 17];
const PANE = FRONT_HALF * 2 / 40, ROWS = [0, 2.7, 5.4, 6.3, 8.4, 10.5, 12.6, GLASS_TOP];
// Toward the sun: low over the lot, so it hits the glass front and glints back.
export const SUN_DIR = new V3(-.33, .34, .88).normalize();

/** Extruded lettering, centred on x, standing on y = 0 and facing +z. Returns one geometry per colour. */
export function signGeometry(text, size, depth) {
    const made = { main: [], accent: [] };
    let x = 0;
    for (const ch of text) {
        if (ch === ` `) { x += .5; continue; }
        const g = GLYPHS[ch], shape = new Shape;
        const trace = (path, pts) => { path.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i], pts[i + 1]); path.closePath(); return path; };
        trace(shape, g.o);
        for (const h of g.h) shape.holes.push(trace(new Path, h));
        const geo = new Extrude(shape, { depth: depth / size, bevelEnabled: true, bevelThickness: .03, bevelSize: .018, bevelSegments: 2, curveSegments: 4 });
        geo.translate(x, 0, 0), made[ch === `I` ? `accent` : `main`].push(geo), x += g.w + .13;
    }
    for (const list of Object.values(made)) for (const geo of list) geo.translate(-(x + .07) / 2, 0, 0), geo.scale(size, size, size);
    return made;
}

const GLASS_VERT = `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const GLASS_FRAG = `
uniform sampler2D tMirror;
uniform mat4 mirrorMatrix;
uniform float live;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform float pane;
uniform float base;
varying vec3 vWorld;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 view = normalize(vWorld - cameraPosition);
  // No two panes of a curtain wall hang perfectly flat: each bends the picture a little.
  vec2 cell = floor(vec2(vWorld.x / pane, vWorld.y / 2.1));
  vec2 tilt = (vec2(h(cell), h(cell + 7.3)) - 0.5) * 0.012;
  vec3 n = normalize(vec3(tilt, 1.0));
  vec3 r = reflect(view, n);
  float f = base + (1.0 - base) * pow(1.0 - clamp(-view.z, 0.0, 1.0), 4.0);
  vec3 sky = mix(vec3(0.62, 0.74, 0.84), vec3(0.16, 0.34, 0.62), smoothstep(0.0, 0.55, r.y));
  vec3 refl = mix(vec3(0.10, 0.11, 0.12), sky, smoothstep(-0.02, 0.05, r.y));
  if (live > 0.5) {
    vec4 c = mirrorMatrix * vec4(vWorld, 1.0);
    vec2 uv = c.xy / c.w + tilt * 1.6;
    refl = min(texture2D(tMirror, clamp(uv, 0.002, 0.998)).rgb, vec3(4.0));
  }
  float s = max(dot(r, sunDir), 0.0);
  vec3 sun = sunColor * (pow(s, 2600.0) * 9.0 + pow(s, 220.0) * 0.8 + pow(s, 24.0) * 0.10);
  float a = 1.0 - (1.0 - f) * 0.52;
  vec3 body = vec3(0.010, 0.030, 0.042);
  vec3 col = (refl * f * vec3(0.78, 0.93, 1.0) + body * (1.0 - f)) / a + sun;
  gl_FragColor = vec4(min(col, vec3(12.0)), clamp(a + dot(sun, vec3(0.33)), 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * @param zone  batching helper of the world: zone(name).box / .geo
 * @param front z of the glass
 * @param mirror 0 = no live reflection, 1 = light, 2 = full
 */
export function buildDealership({ group, zone, solid, front: F, mirror }) {
    const inside = zone(`building`), outer = zone(`frame`);
    const W = FRONT_HALF, gold = new Std({ color: 0xd0a65a, roughness: .42, metalness: .5 });
    const seam = new Std({ color: 0x3c2f1a, roughness: .7, metalness: .4 });
    const soffit = new Std({ color: 0xb06a38, roughness: .55, metalness: .2 });
    const panel = new Std({ color: 0xc9ccce, roughness: .55, metalness: .25 });
    const dark = new Std({ color: 0x14171b, roughness: .4, metalness: .7 });
    const bronze = new Std({ color: 0x4a3a2c, roughness: .32, metalness: .85 });
    const steel = new Std({ color: 0xdfe3e7, roughness: .18, metalness: .95 });
    const white = new Std({ color: 0xf4f6f8, roughness: .3, metalness: .1 });
    const glow = new Basic({ color: 0xffe9c4, toneMapped: false });
    const red = new Std({ color: 0xa80f1e, roughness: .26, metalness: .35 });

    // ---- gold frame: a deep roof edge that leans out over the glass, and two slanted end walls ----
    const OUT = 6.6, prism = (profile, x0, x1) => {
        const pts = [], n = profile.length, q = (a, b, c, d) => pts.push(...a, ...b, ...c, ...a, ...c, ...d);
        for (let i = 0; i < n; i++) {
            const [z0, y0] = profile[i], [z1, y1] = profile[(i + 1) % n];
            q([x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]);
        }
        for (let i = 1; i < n - 1; i++) {
            const [a, b, c] = [profile[0], profile[i], profile[i + 1]];
            pts.push(x1, a[1], a[0], x1, c[1], c[0], x1, b[1], b[0], x0, a[1], a[0], x0, b[1], b[0], x0, c[1], c[0]);
        }
        const g = new BufGeo;
        g.setAttribute(`position`, new BufAttr(new Float32Array(pts), 3)), g.setAttribute(`uv`, new BufAttr(new Float32Array(pts.length / 3 * 2), 2));
        g.computeVertexNormals();
        return g;
    };
    const X = W + 1.4;
    outer.geo(prism([[F + OUT - .5, HEIGHT - 2], [F + OUT, HEIGHT], [F - .6, HEIGHT], [F - .6, HEIGHT - .3]].reverse(), -X, X), gold);
    outer.geo(prism([[F - .1, GLASS_TOP], [F + OUT - .5, HEIGHT - 2.02], [F + OUT - .8, HEIGHT - 1.9], [F - .1, GLASS_TOP + .3]].reverse(), -W, W), soffit);
    for (const s of [-1, 1]) {
        const a = s < 0 ? -X : W, b = s < 0 ? -W : X;
        outer.geo(prism([[F - .6, 0], [F + 2.1, 0], [F + OUT - .02, HEIGHT - .02], [F - .6, HEIGHT - .02]].reverse(), a, b), gold);
        // cladding joints on the end walls
        for (let y = 2.1; y < HEIGHT - 1; y += 2.1) {
            const z = F + 2.1 + (OUT - 2.1) * y / HEIGHT;
            outer.box(b - a + .03, .035, .04, seam, (a + b) / 2, y, z + .005);
            outer.box(.03, .035, z - F + .5, seam, s < 0 ? a - .005 : b + .005, y, (z + F) / 2 - .2);
        }
    }
    for (let x = -W; x <= W + .1; x += W / 16) outer.box(.04, 2.06, .05, seam, x, HEIGHT - 1, F + OUT - .24, { rx: .245 });
    for (let x = -W + 3; x < W; x += 5.6) { // downlights set into the soffit
        const t = .55, z = F + OUT * t;
        outer.geo(new Cyl(.16, .16, .05, 16), glow, x, GLASS_TOP + (HEIGHT - 2 - GLASS_TOP) * (z - F) / (OUT - .5) - .03, z, { cast: false });
    }

    // ---- body of the building behind the front ----
    const back = F - DEPTH;
    inside.box(W * 2 + 2.8, .5, DEPTH, panel, 0, HEIGHT - .6, F - DEPTH / 2 - .3);
    inside.box(W * 2 + 2, HEIGHT, .5, panel, 0, HEIGHT / 2, back);
    for (const s of [-1, 1]) {
        inside.box(.6, HEIGHT - .4, DEPTH - .6, panel, s * (W + .9), HEIGHT / 2 - .2, F - DEPTH / 2 - .4);
        for (let y = 2.1; y < HEIGHT; y += 2.1) inside.box(.03, .04, DEPTH - .7, dark, s * (W + 1.205), y, F - DEPTH / 2 - .4, { cast: false });
        for (let z = F - 4; z > back; z -= 3.4) inside.box(.03, HEIGHT - .5, .04, dark, s * (W + 1.205), HEIGHT / 2, z, { cast: false });
        for (const y of [3.2, 8.4, 12.9]) { // ribbon windows
            inside.box(.12, 1.9, DEPTH * .62, dark, s * (W + 1.2), y, F - DEPTH * .56, { cast: false });
            inside.box(.14, 1.7, DEPTH * .6, new Std({ color: 0x3d6076, roughness: .05, metalness: .95 }), s * (W + 1.21), y, F - DEPTH * .56, { cast: false });
        }
    }
    const floor = new Std({ color: 0xd9dde0, roughness: .14, metalness: .3 }), wall = new Std({ color: 0x24272c, roughness: .6, metalness: .2 });
    inside.box(W * 2, .08, DEPTH - 1, floor, 0, .03, F - DEPTH / 2, { cast: false });
    inside.box(W * 2, .9, DEPTH - 1.4, wall, 0, 5.85, F - DEPTH / 2 - .5);
    inside.box(W * 2, .3, DEPTH - 1, wall, 0, GLASS_TOP + .2, F - DEPTH / 2 - .5);
    for (const y of [2.7, 10.4]) inside.box(W * 2, y < 5 ? 5.4 : 8.4, .2, wall, 0, y, F - 15, { cast: false });
    for (const y of [5.36, GLASS_TOP + .02]) for (let i = -6; i <= 6; i++) inside.box(.16, .05, 11, glow, i * 5, y, F - 7.5, { cast: false });
    for (let i = -3; i <= 3; i++) inside.geo(new Cyl(.34, .34, GLASS_TOP, 18), white, i * 9.6 + 4.8, GLASS_TOP / 2, F - 3.2);

    // ---- curtain wall ----
    const glassUniforms = {
        tMirror: { value: null }, mirrorMatrix: { value: new M4 }, live: { value: 0 },
        sunDir: { value: SUN_DIR }, sunColor: { value: new V3(1, .86, .62) }, pane: { value: PANE }, base: { value: .46 }
    };
    const glassMat = new ShaderMat({ vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG, uniforms: glassUniforms, transparent: true, depthWrite: false });
    const building = inside.group;
    const pane = (w, h, x, y, z) => { const m = new Mesh(new Plane(w, h), glassMat); m.position.set(x, y, z), m.renderOrder = 2, building.add(m); return m; };
    pane(W * 2, GLASS_TOP, 0, GLASS_TOP / 2, F);
    for (let i = 0; i <= 40; i++) inside.box(i % 4 ? .05 : .09, GLASS_TOP, i % 4 ? .1 : .16, dark, -W + i * PANE, GLASS_TOP / 2, F + .02, { cast: false });
    for (const y of ROWS) inside.box(W * 2, .07, .1, dark, 0, y, F + .02, { cast: false });
    inside.box(W * 2, .84, .07, bronze, 0, 5.85, F + .01, { cast: false }); // floor edge band between shop front and sign
    inside.box(W * .62, .34, .22, white, W * .62, 11.9, F + .16, { cast: false });
    for (let i = 0; i < 40; i++) if (!DOORS_X.some(d => Math.abs(-W + (i + .5) * PANE - d) < 3)) { // spider fittings along the band
        for (const dy of [-.62, .62]) inside.box(.2, .05, .07, steel, -W + (i + 1) * PANE, 5.85 + dy, F + .1, { cast: false });
    }

    // ---- three entrances, shut and locked ----
    const DW = 3.6, DH = 3.5, OUTZ = 1.15;
    for (const x of DOORS_X) {
        for (const s of [-1, 1]) inside.box(.62, DH + .7, OUTZ + .1, bronze, x + s * (DW / 2 + .31), (DH + .7) / 2, F + OUTZ / 2);
        inside.box(DW + 1.24, .7, OUTZ + .1, bronze, x, DH + .35, F + OUTZ / 2);
        inside.box(DW + .1, DH, .08, wall, x, DH / 2, F + .12, { cast: false });
        inside.box(DW, .05, OUTZ, steel, x, .03, F + OUTZ / 2, { cast: false });
        const z = F + OUTZ - .22;
        for (const s of [-1, 1]) {
            const cx = x + s * DW / 4, lw = DW / 2 - .02;
            for (const e of [-1, 1]) inside.box(.09, DH - .06, .08, dark, cx + e * (lw / 2 - .045), DH / 2, z);
            for (const y of [.14, DH - .1]) inside.box(lw, y < 1 ? .24 : .12, .08, dark, cx, y, z);
            pane(lw - .18, DH - .3, cx, DH / 2, z);
            inside.geo(new Cyl(.028, .028, 1.5, 14), steel, x + s * .19, 1.25, z + .13);
            for (const y of [.62, 1.88]) inside.box(.03, .03, .12, steel, x + s * .19, y, z + .07);
        }
        inside.box(.34, .16, .07, steel, x, 1.25, z + .07);   // lock across both leaves
        inside.geo(new Cyl(.035, .035, .03, 14), red, x, 1.25, z + .115, { rx: Math.PI / 2, cast: false });
        inside.box(.16, .24, .05, dark, x + DW / 2 + .31, 1.35, F + OUTZ + .07, { cast: false }); // card reader, red = locked
        inside.box(.1, .025, .02, new Basic({ color: 0xff2a2a, toneMapped: false }), x + DW / 2 + .31, 1.42, F + OUTZ + .1, { cast: false });
        solid(x - DW / 2 - .62, x + DW / 2 + .62, F - .2, F + OUTZ + .08);
    }
    // The whole front is solid: nobody gets in.
    solid(-W - 1.5, W + 1.5, back - 1, F + .25);
    for (const s of [-1, 1]) solid(s < 0 ? -X : W, s < 0 ? -W : X, F - 1, F + 2.2);

    // ---- sign ----
    const signMat = new Std({ color: 0xffffff, roughness: .32, metalness: .12, emissive: 0xffffff, emissiveIntensity: .16 });
    const edge = new Std({ color: 0x23262b, roughness: .4, metalness: .7 });
    const addSign = (text, size, depth, place, face) => {
        const made = signGeometry(text, size, depth), sign = new Group;
        for (const [key, list] of Object.entries(made)) for (const geo of list) {
            const m = new Mesh(geo, [face ?? (key === `accent` ? red : signMat), key === `accent` ? red : edge]);
            m.castShadow = true, sign.add(m);
        }
        place(sign), building.add(sign);
        return sign;
    };
    addSign(`TORQEN STUDIOS MOTORS`, 2.5, .34, s => s.position.set(-.3, 7.05, F + .3));
    addSign(`TORQEN STUDIOS`, 1.15, .12, s => (s.position.set(-W - 1.24, 14.7, F - 13), s.rotation.y = -Math.PI / 2), dark);
    for (const x of DOORS_X) addSign(`TORQEN`, .3, .04, s => s.position.set(x, DH + .2, F + OUTZ + .08));

    // ---- live reflection: the lot drawn once more from behind the glass ----
    // On a slow machine the reflection is refreshed less often before anything else suffers.
    let target = null, tick = 0, every = mirror > 1 ? 1 : 3, last = 0, pace = 16;
    const cam = new Camera, pos = new V3, dir = new V3, bias = new M4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
    if (mirror) {
        const w = mirror > 1 ? 1280 : 640;
        target = new WebGLRenderTarget(w, w * .5, { type: 1016, samples: mirror > 1 ? 2 : 0 });
        glassUniforms.tMirror.value = target.texture;
    }
    return {
        building,
        reflect(renderer, scene, camera, hide) {
            if (!target) return;
            const now = performance.now();
            if (last && now - last < 400) pace += (now - last - pace) * .03;
            last = now;
            if (pace > 24 && every < 6) every++, pace = 18;
            camera.updateMatrixWorld(), camera.getWorldPosition(pos), camera.getWorldDirection(dir);
            const gap = pos.z - F;
            if (gap < .2 || gap > 130 || dir.z > .8) return;
            if (glassUniforms.live.value && tick++ % every) return;
            cam.position.set(pos.x, pos.y, F - gap), cam.up.set(0, 1, 0).applyQuaternion(camera.quaternion), cam.up.z *= -1;
            cam.lookAt(pos.x + dir.x, pos.y + dir.y, F - gap - dir.z);
            cam.far = camera.far, cam.updateMatrixWorld(), cam.projectionMatrix.copy(camera.projectionMatrix), cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
            glassUniforms.mirrorMatrix.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
            const was = hide.map(o => o.visible), old = renderer.getRenderTarget();
            for (const o of hide) o.visible = false;
            renderer.setRenderTarget(target), renderer.clear(), renderer.render(scene, cam), renderer.setRenderTarget(old);
            hide.forEach((o, i) => { o.visible = was[i]; });
            glassUniforms.live.value = 1;
        },
        dispose() { target?.dispose(); }
    };
}
