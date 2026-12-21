import {
  BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, LinearFilter, Mesh, NoColorSpace, PerspectiveCamera, Raycaster, Scene,
  ShaderMaterial, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Muscle, MuscleLevel } from "@/shared/gymmuscles";
import { FACING, FRAMES, MESH, PARTS } from "./fibres";

/*
 * The body in 3D (docs/decisions/fartlek-muscle-map.md#the-3d-body), coloured by what a session trained. Loaded
 * on its own by musclemap.tsx, since three.js and the model are heavy; if anything here fails the 2D map stays.
 * It draws only while something moves and it is on screen.
 */

export type View = "front" | "back" | "spin" | "free";
export interface Body {
  /** Colours the muscles, sweeping from the feet up. */
  setLevels(level: (m: Muscle) => MuscleLevel): void;
  /** Highlights one muscle; `turn` brings it to the front. */
  pick(m: Muscle | null, turn: boolean): void;
  setView(v: View): void;
  dispose(): void;
}
interface Options { onPick: (m: Muscle) => void; onView: (v: View) => void; onLost: () => void }

const P = PARTS.length, LIMBS = FRAMES.filter((f) => f.limb).length;
const KIND = { flat: 1, fan: 2, feather: 3 } as const;
const HEIGHT = 0.835;
/** How white the muscles go at their attachments, 0 (off) to 1. */
const TENDON = 0.62;

const vertexShader = `varying vec3 vN, vV, vP; varying vec2 vUv;
void main() { vP = position; vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;

const fragmentShader = `uniform sampler2D uParts, uRelief;
uniform float uLevel[${P}], uPrev[${P}], uDim[${P}], uScan, uGlow;
uniform vec4 uKind[${P}]; uniform vec3 uShape[${P}];
uniform vec4 uOrigin[${LIMBS}]; uniform vec3 uAlong[${LIMBS}], uZero[${LIMBS}], uSide[${LIMBS}];
uniform vec3 cBody, c0, c1, c2, c3, cScan, cTendon; uniform float uTendon;
varying vec3 vN, vV, vP; varying vec2 vUv;

float hash(vec2 p) { p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 43.7); }
// One layer of strands: x across (n strands before it repeats), y along. High on a strand, low in the groove between.
float strands(vec2 q, float n) {
  float w = fwidth(q.x), i = mod(floor(q.x), n), f = abs(fract(q.x) * 2. - 1.), y = floor(q.y);
  float k = mix(hash(vec2(i, y)), hash(vec2(i, y + 1.)), smoothstep(0., 1., fract(q.y)));
  return mix((1. - f * f * f) * .7 + k * .6 - .3, .525, smoothstep(.3, .8, w));
}
float fibre(int id) {
  vec4 K = uKind[id]; vec3 S = uShape[id]; vec3 p = vec3(abs(vP.x), vP.yz); vec2 c; int f = int(K.y);
  if (f < ${LIMBS}) { vec3 v = p - uOrigin[f].xyz; c = vec2(atan(dot(v, uSide[f]), dot(v, uZero[f])) * uOrigin[f].w, dot(v, uAlong[f])); }
  else c = f == ${LIMBS} ? p.xy : vec2(atan(p.x, p.z + .12) * .16, p.y);
  vec2 q; float n = 1024.;
  if (K.x == 2.) { c -= S.xy; n = K.z; q = vec2(atan(c.y, -c.x) / 6.28318 * n, length(c)); }
  else {
    if (K.x == 3.) c.x = abs(c.x - S.x - S.y * c.y);
    float s = sin(S.z), o = cos(S.z);
    q = vec2((c.x * o + c.y * s) * K.z, c.x * s - c.y * o);
  }
  q.x += .3 * sin(q.y * 38.); // a slight wave, so the lines don't look ruled
  return strands(vec2(q.x, q.y * 16.), n) * .62 + strands(vec2(q.x * 3., q.y * 26. + 7.), n * 3.) * .38;
}
// The bulge of each muscle, as a slope on the surface.
vec3 bulged(vec3 n) {
  vec2 e = vec2(2. / 1024., 0.);
  vec2 g = vec2(texture2D(uRelief, vUv + e.xy).r - texture2D(uRelief, vUv - e.xy).r, texture2D(uRelief, vUv + e.yx).r - texture2D(uRelief, vUv - e.yx).r) * 256.;
  vec2 d = vec2(dot(g, dFdx(vUv)), dot(g, dFdy(vUv))) * .012;
  vec3 sx = dFdx(-vV), sy = dFdy(-vV), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
  return normalize(abs(det) * n - sign(det) * (d.x * r1 + d.y * r2));
}
vec3 ramp(float l) { return l < .5 ? c0 : l < 1.5 ? c1 : l < 2.5 ? c2 : c3; }
void main() {
  vec2 ts = vec2(2048.);
  int id = int(texture2D(uParts, (floor(vUv * ts) + .5) / ts).r * 255. + .5);
  if (id >= ${P}) id = 0;
  float cov = texture2D(uParts, vUv).g, tendon = texture2D(uRelief, vUv).g, l = vP.y < uScan ? uLevel[id] : uPrev[id];
  vec3 n = bulged(normalize(vN)), v = normalize(vV);
  float key = max(dot(n, normalize(vec3(.45, .6, .75))), 0.), rim = pow(1. - max(dot(normalize(vN), v), 0.), 2.5);
  vec3 base = mix(cBody, mix(ramp(l), c0, uDim[id] * .84), cov);
  // Towards its attachments the muscle pales into tendon, strand by strand.
  float strand = uKind[id].x < .5 ? 0. : fibre(id) - .525;
  float pale = smoothstep(.12, .95, tendon + strand * .7 * smoothstep(0., .25, tendon)) * uTendon * cov * (1. - uDim[id] * .6);
  base = mix(base, cTendon, pale * (l < .5 ? .25 : 1.));
  vec3 c = base * (.46 + .56 * key + .12 * n.y);
  // Grooves go darker, strands catch a little light; resting muscles stay calmer.
  float h = strand * cov * (1. - pale * .45) * (l < .5 ? .55 : 1.);
  c *= 1. + h * (h < 0. ? .85 : .5); c += base * max(h, 0.) * key * .35;
  c += base * rim * (.25 + uGlow * step(2.5, l) * cov * 1.1);
  c = mix(c, cScan, exp(-pow((vP.y - uScan) / .012, 2.)) * .8);
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`;

const asset = {
  mesh: new URL("./body.bin", import.meta.url).href,
  parts: new URL("./parts.webp", import.meta.url).href,
  relief: new URL("./relief.webp", import.meta.url).href,
};

/** The picture's pixels, untouched by colour management. */
async function pixels(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(img, 0, 0);
  return { canvas, ctx };
}
function texture(canvas: HTMLCanvasElement) {
  const t = new CanvasTexture(canvas);
  t.minFilter = t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = NoColorSpace;
  return t;
}
async function geometry() {
  const res = await fetch(asset.mesh);
  if (!res.ok) throw new Error(`body: ${res.status}`);
  const buf = await res.arrayBuffer(), n = MESH.count;
  const qp = new Int16Array(buf, ...MESH.position), qn = new Int8Array(buf, ...MESH.normal), qu = new Uint16Array(buf, ...MESH.uv);
  const pos = Float32Array.from(qp, (q, i) => MESH.min[i % 3] + ((q + 32768) / 65535) * (MESH.max[i % 3] - MESH.min[i % 3]));
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(pos, 3));
  geo.setAttribute("normal", new BufferAttribute(Float32Array.from(qn, (x) => x / 127), 3));
  geo.setAttribute("uv", new BufferAttribute(Float32Array.from(qu, (x) => x / 65535), 2));
  geo.setIndex(new BufferAttribute(new Uint16Array(buf, ...MESH.index), 1));
  if (pos.length !== n * 3) throw new Error("body: wrong size");
  return geo;
}

function limbUniforms() {
  const origin: Vector4[] = [], along: Vector3[] = [], zero: Vector3[] = [], side: Vector3[] = [];
  for (const f of FRAMES) {
    if (!f.limb) continue;
    const [far, near, z, r] = f.limb;
    const a = new Vector3(...far), d = new Vector3(...near).sub(a).normalize(), e0 = new Vector3(...z);
    e0.addScaledVector(d, -e0.dot(d)).normalize();
    const e1 = d.clone().cross(e0);
    if (e1.x + 0.5 * e1.y < 0) e1.negate();
    origin.push(new Vector4(a.x, a.y, a.z, r)); along.push(d); zero.push(e0); side.push(e1);
  }
  return { origin, along, zero, side };
}

export async function mountBody(host: HTMLElement, { onPick, onView, onLost }: Options): Promise<Body> {
  const [geo, parts, relief] = await Promise.all([geometry(), pixels(asset.parts), pixels(asset.relief)]);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvas = document.createElement("canvas");
  canvas.className = "absolute inset-0 block size-full cursor-grab";
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0, 0);
  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.05, 40);
  const target = new Vector3(0, HEIGHT, 0);
  camera.position.set(0, HEIGHT + 0.19, 4);

  // The page keeps its scroll: a wheel scrolls it unless it is a pinch, and so does a finger going up or down.
  canvas.addEventListener("wheel", (e) => { if (!e.ctrlKey) e.stopImmediatePropagation(); }, { capture: true });
  const controls = new OrbitControls(camera, canvas);
  canvas.style.touchAction = "pan-y";
  Object.assign(controls, { enableDamping: !reduced, enablePan: false, minDistance: 1.6, maxDistance: 6, minPolarAngle: 0.6, maxPolarAngle: 1.75, autoRotateSpeed: 1.6 });
  controls.target.copy(target);

  const limbs = limbUniforms(), zeros = () => new Array<number>(P).fill(0), color = () => ({ value: new Color() });
  const textures = [texture(parts.canvas), texture(relief.canvas)];
  const uni = {
    uParts: { value: textures[0] }, uRelief: { value: textures[1] },
    uLevel: { value: zeros() }, uPrev: { value: zeros() }, uDim: { value: zeros() }, uScan: { value: 3 }, uGlow: { value: 0 },
    uKind: { value: PARTS.map(({ fibres: f }) => f ? new Vector4(KIND[f.kind], FRAMES.findIndex((x) => x.id === f.frame), f.per, 0) : new Vector4()) },
    uShape: { value: PARTS.map(({ fibres: f }) => !f ? new Vector3() : new Vector3(...(f.kind === "flat" ? [0, 0] as const : f.at), f.kind === "fan" ? 0 : (f.angle * Math.PI) / 180)) },
    uOrigin: { value: limbs.origin }, uAlong: { value: limbs.along }, uZero: { value: limbs.zero }, uSide: { value: limbs.side },
    cBody: color(), c0: color(), c1: color(), c2: color(), c3: color(), cScan: color(), cTendon: color(), uTendon: { value: TENDON },
  };
  const bodyMaterial = new ShaderMaterial({ uniforms: uni, vertexShader, fragmentShader });
  const mesh = new Mesh(geo, bodyMaterial);
  const floorMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { c: uni.c2 },
    vertexShader: "varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec2 u; uniform vec3 c;
      void main() { float r = length(u - .5) * 2.; gl_FragColor = vec4(c, exp(-pow((r - .8) / .012, 2.)) * .5 + smoothstep(.8, 0., r) * .14);
      #include <colorspace_fragment>
      }`,
  });
  const floor = new Mesh(new CircleGeometry(0.5, 64), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor, mesh);

  let raf = 0, last = 0, seen = true, dead = false, scan = -1, turn: { t: number; from: number; by: number } | null = null;
  function wake() { if (!raf && seen && !dead) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function frame(now: number) {
    raf = 0;
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (scan >= 0) {
      scan += dt;
      const k = Math.min(scan / 1.1, 1);
      uni.uScan.value = -0.1 + (1 - (1 - k) ** 3) * 2;
      if (k >= 1) { scan = -1; uni.uScan.value = 3; }
    }
    if (turn) {
      turn.t = Math.min(turn.t + dt / 0.7, 1);
      stand(turn.from + turn.by * (1 - (1 - turn.t) ** 3));
      if (turn.t >= 1) turn = null;
    }
    const moved = controls.update(dt);
    renderer.render(scene, camera);
    if (moved || scan >= 0 || turn || controls.autoRotate) wake();
  }
  function stand(a: number) {
    const r = camera.position.distanceTo(target), y = 0.19, h = Math.sqrt(Math.max(r * r - y * y, 0.1));
    camera.position.set(Math.sin(a) * h, target.y + y, Math.cos(a) * h);
  }
  function turnTo(a: number) {
    controls.autoRotate = false;
    const from = Math.atan2(camera.position.x, camera.position.z), by = Math.atan2(Math.sin(a - from), Math.cos(a - from));
    if (reduced) { stand(a); controls.update(); } else turn = { t: 0, from, by };
    wake();
  }

  // The colours are the app's tokens, read through a pixel so any CSS colour works, and again when the theme changes.
  const probe = document.createElement("span");
  probe.hidden = true;
  const dot = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  function theme() {
    if (!dot) return;
    const read = (token: string) => {
      probe.style.color = `var(--${token})`;
      dot.fillStyle = getComputedStyle(probe).color;
      dot.fillRect(0, 0, 1, 1);
      const [r, g, b] = dot.getImageData(0, 0, 1, 1).data;
      return new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
    };
    uni.cBody.value = read("muscle-body"); uni.c0.value = read("muscle-0"); uni.c1.value = read("muscle-1");
    uni.c2.value.copy(read("muscle-2")); uni.c3.value = read("muscle-3"); uni.cScan.value = read("primary"); uni.cTendon.value = read("muscle-tendon");
    uni.uGlow.value = read("background").r < 0.3 ? 1 : 0;
    if (!uni.uGlow.value) uni.c0.value.multiplyScalar(0.8); // in light mode a rested muscle would pass for tendon
    wake();
  }

  const ray = new Raycaster(), at = new Vector2();
  function hit(e: PointerEvent): Muscle | null {
    const r = canvas.getBoundingClientRect(), { width: w, height: h } = parts.canvas;
    at.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(at, camera);
    const uv = ray.intersectObject(mesh)[0]?.uv;
    if (!uv) return null;
    const id = parts.ctx.getImageData(Math.min(w - 1, Math.floor(uv.x * w)), Math.min(h - 1, Math.floor((1 - uv.y) * h)), 1, 1).data[0];
    return PARTS[id]?.muscle ?? null;
  }
  let down: { x: number; y: number; dragged: boolean } | null = null;
  canvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, dragged: false }; });
  canvas.addEventListener("pointermove", (e) => {
    if (!down || down.dragged || Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 6) return;
    down.dragged = true; controls.autoRotate = false; onView("free");
  });
  canvas.addEventListener("pointercancel", () => { down = null; });
  canvas.addEventListener("pointerup", (e) => {
    const tap = down && !down.dragged;
    down = null;
    const m = tap ? hit(e) : null;
    if (m) onPick(m);
  });
  controls.addEventListener("change", wake);
  controls.addEventListener("start", () => { turn = null; wake(); });

  function dispose() {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf);
    themes.disconnect(); scheme.removeEventListener("change", theme); onScreen.disconnect(); size.disconnect();
    controls.dispose(); geo.dispose(); floor.geometry.dispose(); bodyMaterial.dispose(); floorMaterial.dispose(); textures.forEach((x) => x.dispose());
    renderer.dispose(); renderer.forceContextLoss();
    canvas.remove(); probe.remove();
  }
  canvas.addEventListener("webglcontextlost", () => { if (!dead) { dispose(); onLost(); } });
  const themes = new MutationObserver(theme), scheme = matchMedia("(prefers-color-scheme: dark)");
  themes.observe(document.documentElement, { attributes: true });
  scheme.addEventListener("change", theme);
  const onScreen = new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); });
  const size = new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Far enough away for the arms on a narrow screen, and for the head and the feet on a wide one.
    camera.fov = w / h < 0.72 ? 32 : 27;
    camera.updateProjectionMatrix();
    wake();
  });
  host.append(canvas, probe);
  theme();
  onScreen.observe(host);
  size.observe(host);

  return {
    setLevels(level) {
      uni.uPrev.value = uni.uLevel.value;
      uni.uLevel.value = PARTS.map((p) => (p.muscle ? level(p.muscle) : 0));
      if (!reduced) { scan = 0; uni.uScan.value = -0.1; }
      wake();
    },
    pick(m, toFront) {
      uni.uDim.value = PARTS.map((p) => (m && p.muscle !== m ? 1 : 0));
      if (m && toFront) { turnTo(FACING[m]); onView("free"); }
      wake();
    },
    setView(v) {
      if (v === "front") turnTo(0);
      else if (v === "back") turnTo(Math.PI);
      else { turn = null; controls.autoRotate = v === "spin"; wake(); }
    },
    dispose,
  };
}
