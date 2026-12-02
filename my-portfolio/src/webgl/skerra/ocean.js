// The sea: a Gerstner-wave surface (seven trains, swell + wind sea + chop) on a grid that is dense under
// the boat and stretches to the horizon, a planar mirror pass for the boat's reflection, sky reflection
// from the same sky the background uses, sun glitter, crest foam, contact foam along the hull and a
// water cut-out where the hull is. waveHeight() evaluates the same trains on the CPU for the boat's motion.
import * as THREE from 'three';
import { LOA, HALF } from './hull.js';

// [dirDeg, wavelength m, amplitude m, steepness]
const TRAINS = [
  [200, 72, 0.34, 0.35], [228, 39, 0.2, 0.45], [178, 23, 0.11, 0.5], [245, 13.5, 0.06, 0.55],
  [160, 7.6, 0.035, 0.55], [215, 4.3, 0.018, 0.5], [190, 2.6, 0.01, 0.45],
];
const N = TRAINS.length;
const DIRS = TRAINS.map(([d]) => new THREE.Vector2(Math.cos(d * Math.PI / 180), Math.sin(d * Math.PI / 180)));
const K = TRAINS.map(([, l]) => 2 * Math.PI / l);
const W = K.map((k) => Math.sqrt(9.81 * k));

export function waveHeight(x, z, t, amp) {
  let y = 0;
  for (let i = 0; i < N; i++) { const a = TRAINS[i][2] * amp(i); y += a * Math.sin(K[i] * (DIRS[i].x * x + DIRS[i].y * z) - W[i] * t); }
  return y;
}

const vert = /* glsl */`
#define NW ${N}
uniform float uTime; uniform vec4 uW[NW]; uniform vec2 uD[NW]; uniform float uAmp[NW];
uniform mat4 textureMatrix;
varying vec3 vWorld; varying vec3 vN; varying vec4 vMirror; varying float vCrest; varying float vDist;
void main(){
  vec3 p = position; // grid already in world xz (y = 0)
  float dist = length(p.xz - cameraPosition.xz);
  vec3 o = vec3(p.x, 0.0, p.z); vec3 n = vec3(0.0, 1.0, 0.0); float crest = 0.0;
  for (int i = 0; i < NW; i++) {
    float k = uW[i].x, w = uW[i].y, q = uW[i].z;
    float fade = clamp(1.0 - dist / (6.2831 / k * 60.0), 0.0, 1.0);
    float a = uAmp[i] * fade;
    float ph = k * dot(uD[i], p.xz) - w * uTime;
    float s = sin(ph), c = cos(ph);
    o.xz += q * a * uD[i] * c; o.y += a * s;
    float wa = k * a;
    n.x -= uD[i].x * wa * c; n.z -= uD[i].y * wa * c; n.y -= q * wa * s;
    crest += q * wa * s;
  }
  vWorld = o; vN = normalize(n); vCrest = crest; vDist = dist;
  vMirror = textureMatrix * vec4(o, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(o, 1.0);
}`;

const frag = /* glsl */`
uniform sampler2D tMirror; uniform sampler2D tNormal; uniform sampler2D tSky;
uniform float uTime; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunI;
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFog; uniform float uFogD; uniform float uSkyI;
uniform float uChop; uniform float uRain; uniform float uNight; uniform mat4 uBoatInv; uniform float uFoam;
uniform vec3 uGlow; uniform float uClear;
varying vec3 vWorld; varying vec3 vN; varying vec4 vMirror; varying float vCrest; varying float vDist;
#define PI 3.14159265
${HULL_GLSL()}
vec3 sampleSky(vec3 d){
  vec3 n = normalize(d);
  float u = atan(n.z, n.x) * 0.15915494 + 0.5;
  float v = 1.0 - (asin(clamp(n.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  return texture2D(tSky, vec2(u, v)).rgb;
}
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  // boat-local position for the hull cut-out and the contact foam
  vec3 lp = (uBoatInv * vec4(vWorld, 1.0)).xyz;
  float u = (lp.x + ${HALF.toFixed(3)}) / ${LOA.toFixed(3)};
  float hb = hullHalf(u);
  float inside = (u > 0.0 && u < 1.0) ? hb - abs(lp.z) : -1.0 - min(abs(u), abs(u - 1.0)) * ${LOA.toFixed(3)};
  if (inside > 0.02) discard;
  float edge = max(-inside, 0.0);

  vec3 V = normalize(cameraPosition - vWorld);
  // detail normals: two scrolling samples of a measured water normal map, scaled by the wind
  vec2 uvA = vWorld.xz / 9.0 + vec2(uTime * 0.021, uTime * 0.013);
  vec2 uvB = vWorld.xz / 23.0 - vec2(uTime * 0.009, -uTime * 0.017);
  vec2 uvC = vWorld.xz / 2.6 + vec2(uTime * 0.05, uTime * 0.03);
  vec3 dn = texture2D(tNormal, uvA).xzy * 2.0 - 1.0;
  dn += texture2D(tNormal, uvB).xzy * 2.0 - 1.0;
  dn += (texture2D(tNormal, uvC).xzy * 2.0 - 1.0) * (0.35 + uRain);
  float far = clamp(vDist / 900.0, 0.0, 1.0);
  float detail = uChop * mix(0.55, 0.12, far);
  // rain: ring ripples
  if (uRain > 0.0) {
    vec2 cell = floor(vWorld.xz * 2.2); vec2 f = fract(vWorld.xz * 2.2) - 0.5;
    float ph = fract(uTime * 1.3 + hash(cell));
    float r = length(f + (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.5);
    float ring = sin((r - ph * 0.45) * 60.0) * smoothstep(0.08, 0.0, abs(r - ph * 0.45)) * (1.0 - ph);
    dn.xz += ring * 0.9 * uRain * (1.0 - far);
  }
  vec3 N = normalize(vN + vec3(dn.x, 0.0, dn.z) * detail);

  float NdV = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, N);
  vec3 sky = sampleSky(R) * uSkyI;
  // planar mirror (boat, coast) distorted by the normal
  vec2 muv = vMirror.xy / vMirror.w + N.xz * 0.028 * (1.0 - far);
  vec4 mir = texture2D(tMirror, muv);
  vec3 refl = mix(sky, mir.rgb * 0.9, mir.a);
  // body colour: deep → shallow scatter, brighter where the wave faces the sun / crests thin out
  float scat = pow(max(dot(V, -uSunDir) * 0.5 + 0.5, 0.0), 3.0) * clamp(vCrest * 2.0 + 0.4, 0.0, 1.5);
  vec3 body = mix(uDeep, uShallow, clamp(scat * 0.55 + vCrest * 0.6, 0.0, 1.0)) * (0.35 + 0.65 * uSunI) * (1.0 - 0.85 * uNight);
  vec3 col = mix(body, refl, F);
  // sun: broad sheen + tight glitter from the high-frequency normal
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 900.0) * 60.0 + pow(max(dot(N, H), 0.0), 90.0) * 0.6;
  float glint = step(0.996, vnoise(vWorld.xz * 6.0 + uTime * 2.0)) * pow(max(dot(N, H), 0.0), 40.0) * 30.0;
  col += uSunColor * uSunI * (spec + glint * (1.0 - far)) * (1.0 - uRain * 0.8) * uClear;
  // foam: crests + a churned band where water meets the hull
  float fn = vnoise(vWorld.xz * 1.7 + uTime * 0.4) * 0.6 + vnoise(vWorld.xz * 5.3 - uTime * 0.6) * 0.4;
  float crestFoam = smoothstep(0.55, 0.95, vCrest * uFoam + fn * 0.35) * (1.0 - far);
  float contact = smoothstep(0.9, 0.0, edge) * smoothstep(0.25, 0.75, fn) * (u > -0.08 && u < 1.04 ? 1.0 : 0.0);
  float wake = smoothstep(0.0, -0.06, u) * smoothstep(-0.25, 0.0, u) * smoothstep(3.6, 0.0, abs(lp.z)) * fn; // churn under the platform
  float foam = clamp(crestFoam * 0.6 + contact * 0.8 + wake * 0.7, 0.0, 1.0);
  vec3 foamCol = vec3(0.92, 0.95, 0.97) * (0.25 + 0.75 * uSunI + 0.3 * uSkyI) * (1.0 - 0.8 * uNight);
  col = mix(col, foamCol, foam * 0.85);
  // underwater lights at the stern, at night
  float g = exp(-pow(length(lp.xz - vec2(${(-HALF - 1.6).toFixed(2)}, 0.0)) / 3.2, 2.0));
  col += uGlow * g * uNight * 0.95;
  // aerial perspective
  float fog = 1.0 - exp(-pow(vDist * uFogD, 1.35));
  col = mix(col, uFog, clamp(fog, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// the hull half-breadth at the waterline, as GLSL (mirrors hull.js chineHalf/taper closely enough)
function HULL_GLSL() {
  return /* glsl */`
float sm(float a, float b, float v){ float t = clamp((v-a)/(b-a), 0.0, 1.0); return t*t*(3.0-2.0*t); }
float hullHalf(float u){
  float base = 3.38 + 0.28 * sm(0.0, 0.32, u);
  float tp = u < 0.46 ? 1.0 : 1.0 - pow((u - 0.46) / 0.54, 1.55);
  float ratio = mix(0.985, 0.86, sm(0.35, 1.0, u));
  float aft = mix(0.9, 1.0, sm(0.0, 0.2, u));
  return base * ratio * tp * 0.97 * aft;
}`;
}

function flatWaterNormal() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  const image = context.createImageData(128, 128)
  for (let y = 0; y < 128; y += 1) {
    for (let x = 0; x < 128; x += 1) {
      const i = (y * 128 + x) * 4
      const nx = Math.sin(x * 0.37) * Math.cos(y * 0.21)
      const nz = Math.sin(x * 0.18 + y * 0.44)
      image.data[i] = 128 + nx * 24
      image.data[i + 1] = 128 + nz * 20
      image.data[i + 2] = 250
      image.data[i + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

export function createOcean(renderer, { segments = 320, mirrorScale = 0.5, normalMap = null } = {}) {
  // grid: t in [-1,1] remapped by |t|^2.4 so spacing is ~8 cm under the boat and kilometres at the edge
  const g = new THREE.PlaneGeometry(2, 2, segments, segments); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), z = p.getZ(k);
    const r = (v) => Math.sign(v) * (Math.pow(Math.abs(v), 2.6) * 6000 + Math.abs(v) * 30);
    p.setXYZ(k, r(x), 0, r(z));
  }
  const normal = normalMap || flatWaterNormal(); normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  const rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, samples: 4 });
  const textureMatrix = new THREE.Matrix4();
  const uniforms = {
    uTime: { value: 0 }, textureMatrix: { value: textureMatrix }, tMirror: { value: rt.texture }, tNormal: { value: normal }, tSky: { value: null },
    uW: { value: TRAINS.map((_, i) => new THREE.Vector4(K[i], W[i], TRAINS[i][3], 0)) }, uD: { value: DIRS }, uAmp: { value: TRAINS.map((t) => t[2]) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1, 0.8, 0.6) }, uSunI: { value: 1 }, uSkyI: { value: 1 },
    uDeep: { value: new THREE.Color(0x02141c) }, uShallow: { value: new THREE.Color(0x0f5a5c) }, uFog: { value: new THREE.Color(0x9fb0b8) }, uFogD: { value: 0.0004 },
    uChop: { value: 1 }, uRain: { value: 0 }, uNight: { value: 0 }, uBoatInv: { value: new THREE.Matrix4() }, uFoam: { value: 1 }, uGlow: { value: new THREE.Color(0x1aa8d8) }, uClear: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = -1; mesh.receiveShadow = false;

  // planar mirror at y = 0 (after Reflector.js, MIT)
  const mirrorCam = new THREE.PerspectiveCamera();
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const camPos = new THREE.Vector3(), look = new THREE.Vector3(), tgt = new THREE.Vector3(), rot = new THREE.Matrix4();
  const N0 = new THREE.Vector3(0, 1, 0);
  function renderMirror(scene, camera, hide = []) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(64, Math.round(size.x * mirrorScale)), h = Math.max(64, Math.round(size.y * mirrorScale));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    camPos.setFromMatrixPosition(camera.matrixWorld);
    const view = camPos.clone().reflect(N0).negate(); // reflect(normal).negate on (0 - cam) → mirror position
    view.set(camPos.x, -camPos.y, camPos.z);
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    tgt.set(look.x, -look.y, look.z);
    mirrorCam.position.copy(view);
    mirrorCam.up.set(0, 1, 0).applyMatrix4(rot); mirrorCam.up.y *= -1;
    mirrorCam.lookAt(tgt);
    mirrorCam.far = camera.far; mirrorCam.near = camera.near;
    mirrorCam.updateMatrixWorld();
    mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    textureMatrix.multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(N0, new THREE.Vector3(0, -0.05, 0)).applyMatrix4(mirrorCam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pm = mirrorCam.projectionMatrix;
    q.x = (Math.sign(clip.x) + pm.elements[8]) / pm.elements[0];
    q.y = (Math.sign(clip.y) + pm.elements[9]) / pm.elements[5];
    q.z = -1; q.w = (1 + pm.elements[10]) / pm.elements[14];
    clip.multiplyScalar(2 / clip.dot(q));
    pm.elements[2] = clip.x; pm.elements[6] = clip.y; pm.elements[10] = clip.z + 1; pm.elements[14] = clip.w;
    mesh.visible = false; hide.forEach((o) => { o.userData._v = o.visible; o.visible = false; });
    const prev = renderer.getRenderTarget(), sa = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    const bg = scene.background; // the sky comes from the shader's own sky sample; mirror holds only objects (alpha)
    scene.background = null; const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca); scene.background = bg;
    renderer.shadowMap.autoUpdate = sa;
    mesh.visible = true; hide.forEach((o) => { o.visible = o.userData._v; });
  }
  return { mesh, uniforms, renderMirror, rt };
}
