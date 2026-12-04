import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AnimationMixer,
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedMesh,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
  NormalBlending,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointLight,
  PointsMaterial,
  Raycaster,
  SphereGeometry,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js'
import {
  decodeObjectTextures,
  decodeTexture,
  loadModel,
  prepareMaterials,
  preloadModels,
  uploadObjectTextures,
} from '../loadModel.js'
import { getScrollProgress, scrollByDelta, tickScroll } from '../../scroll.js'
import { PROJECTS } from './projects.js'
import { createSeabedSand } from './seabedSand.js'

const simplifyModifier = new SimplifyModifier()

/** Drop verts on heavy fish meshes before instancing / cloning */
function lightenGeometry(geometry, keepRatio = 0.42) {
  if (!geometry?.attributes?.position) return geometry
  const src = geometry.attributes.position.count
  if (src < 3500) return geometry
  try {
    const remove = Math.floor(src * (1 - keepRatio))
    const simplified = simplifyModifier.modify(geometry.clone(), remove)
    simplified.computeVertexNormals()
    return simplified
  } catch {
    return geometry
  }
}

let frameId = 0
let generation = 0
let rendererHandle = null

const RANGE = 18
const SHALLOW_DEPTH = 15
const TURTLE_DEPTH = 100
const BELUGA_DEPTH = 200 // mid of 150–250
const BELUGA_SPAN = 100
const SCHOOL_DEPTH = 250
const TRANSITION_DEPTH = 280
const MANTA_DEPTH = 325 // mid of 250–400
const MANTA_SPAN = 150
const JELLY_START = 400
const JELLY_DEPTH = 500
const JELLY_EXIT = 560 // keep rising past 500, then leave upward
const SHARK_PREP = 420 // waiting below from here
const SHARK_START = 480 // becomes visible / starts crossing
const SHARK_DEPTH = 530 // mid of 480–580
const SHARK_END = 580
const SEABED_PREP = 420 // distant terrain is already present behind the shark
const SEABED_SHOW = 560 // begin descending and moving forward as the shark leaves
const SEABED_VISIBLE = 760 // shorter approach with the wreck visible soon after the shark
const SEABED_DEPTH = 760
const SEABED_OFFSET_Z = -40
const CREATURE_PASS_SPAN = 100

// cohesive bait-ball style schools (center moves, members stick together)
const SARDINE_SCHOOLS_350 = [
  { layer: MANTA_DEPTH, count: 6, x: -1.4, y: 0.8, z: -6.5, heading: 0, rx: 1.4, ry: 0.16, rz: 0.28, speed: 0.25, scale: 0.24 },
  { layer: TRANSITION_DEPTH, count: 8, x: -1.0, y: 0.7, z: -8.5, heading: 0, rx: 2.2, ry: 0.18, rz: 0.3, speed: 0.32, scale: 0.28 },
  { layer: TRANSITION_DEPTH, count: 6, x: 1.5, y: -0.5, z: -10.0, heading: 3.14, rx: 2.0, ry: 0.16, rz: 0.28, speed: 0.3, scale: 0.26 },
]


function packInSchool(rx, ry, rz) {
  // denser near the core — real school packing
  const u = Math.pow(Math.random(), 0.55)
  const theta = Math.random() * Math.PI * 2
  const phi = Math.acos(2 * Math.random() - 1)
  const sp = Math.sin(phi)
  return {
    lx: Math.cos(theta) * sp * rx * u,
    ly: Math.cos(phi) * ry * u,
    lz: Math.sin(theta) * sp * rz * u,
  }
}

// 15–100m: sardine + blue tang + butterflyfish
const SHALLOW_SPECIES = [
  { url: '/web-models/sardine.glb', scale: 0.46, amp: 0.075, tail: 3.2, min: -0.477, max: 0.475 },
  { url: '/web-models/blue_tang.glb', scale: 0.48, amp: 0.07, tail: 2.8, min: -0.477, max: 0.474 },
  { url: '/web-models/butterflyfish.glb', scale: 0.3, amp: 0.1, tail: 1.8, min: -0.951, max: 0.951 },
]
const SHALLOW_FISH = Array.from({ length: 9 }, (_, index) => {
  const row = Math.floor(index / 3)
  const column = index % 3
  // prefer light meshes: sardine / blue tang; butterflyfish only once
  const species = index === 4 ? SHALLOW_SPECIES[2] : SHALLOW_SPECIES[index % 2]
  return {
    ...species,
    layer: SHALLOW_DEPTH,
    scattered: true,
    x: (column - 1) * 1.35 + (row % 2) * 0.25,
    y: (row - 1) * 0.85,
    z: -1.1 - ((column * 3 + row * 2) % 5) * 0.65,
    scale: species.scale * (0.85 + (index % 4) * 0.09),
    speed: 0.1 + (index % 5) * 0.012,
    phase: index * 2.39996,
  }
})

function scatteredCruise(spec, time) {
  const phase = spec.phase + time * spec.speed
  const direction = Math.sin(spec.phase) > 0 ? 1 : -1
  const rx = spec.roamX ?? 0.6
  const rz = spec.roamZ ?? 0.35
  const x = spec.x + Math.sin(phase) * rx
  const z = spec.z + Math.cos(phase * 0.73) * rz * direction
  return {
    x,
    z,
    yaw: Math.atan2(Math.cos(phase) * rx, -Math.sin(phase * 0.73) * 0.73 * rz * direction),
  }
}

// Sparse, uneven pockets between chapters, prepared before the descent starts.
const MIDWATER_POCKETS = [
  { depth: 55, x: -2.2, z: -2.8, count: 3 },
  { depth: 115, x: 1.7, z: -3.8, count: 4 },
  { depth: 175, x: -0.8, z: -2.5, count: 3 },
  { depth: 220, x: 2.1, z: -4.2, count: 4 },
]
// Midwater pockets: sardines only — no tropical yellow/blue past ~100m
const MIDWATER_FISH = MIDWATER_POCKETS.flatMap((pocket) =>
  Array.from({ length: pocket.count }, () => {
    const species = SHALLOW_SPECIES[0]
    return {
      ...species,
      layer: pocket.depth + (Math.random() - 0.5) * 30,
      midwater: true,
      scattered: true,
      x: pocket.x + (Math.random() - 0.5) * 2.8,
      y: (Math.random() - 0.5) * 0.65,
      z: pocket.z + (Math.random() - 0.5) * 1.6,
      scale: species.scale * (0.75 + Math.random() * 0.4),
      speed: 0.07 + Math.random() * 0.09,
      phase: Math.random() * Math.PI * 2,
      roamX: 0.7 + Math.random() * 0.9,
      roamZ: 0.35 + Math.random() * 0.55,
    }
  }))

const DEEP_SPECIES = [
  SHALLOW_SPECIES[0],
  { url: '/web-models/lanternfish.glb', scale: 0.13, amp: 0.32, tail: 4.2,
    min: -0.480225, max: 0.477295, tailMotion: 'lantern' },
]
const DEEP_FISH = [260, 320].flatMap((layer) =>
  Array.from({ length: 3 }, (_, index) => {
    const species = DEEP_SPECIES[index % 2]
    return {
      ...species,
      layer: layer + (Math.random() - 0.5) * 16,
      deepwater: true,
      scattered: true,
      x: (Math.random() - 0.5) * 6.4,
      y: (Math.random() - 0.5) * 1.2,
      z: -1.8 - Math.random() * 2.8,
      scale: species.scale * (0.85 + Math.random() * 0.3),
      speed: 0.07 + Math.random() * 0.07,
      phase: Math.random() * Math.PI * 2,
      roamX: 0.5 + Math.random() * 0.8,
      roamZ: 0.25 + Math.random() * 0.4,
    }
  }))

const COMPANIONS = [...SHALLOW_FISH, ...MIDWATER_FISH, ...DEEP_FISH]

const timeUniform = { value: 0 }

const tailGlsl = `
  float along = clamp((position.z - uMin) / max(uMax - uMin, 0.0001), 0.0, 1.0);
  float tail = smoothstep(0.42, 0.96, 1.0 - along);
  float wave = sin(uTime * uSpeed + PHASE + along * 2.6) * uAmp * tail;
  transformed.x += wave;
`

const lanternTailGlsl = `
  float bodyLength = max(uMax - uMin, 0.0001);
  float along = clamp((position.z - uMin) / bodyLength, 0.0, 1.0);
  float tailWeight = smoothstep(0.0, 1.0, clamp((0.48 - along) / 0.48, 0.0, 1.0));
  float rhythm = uTime * uSpeed * (0.9 + 0.1 * sin(PHASE)) + PHASE;
  float sway = sin(rhythm - (1.0 - along) * 1.8);
  float angle = sway * uAmp * tailWeight;
  float hingeZ = uMin + bodyLength * 0.48;
  vec2 tailOffset = vec2(transformed.x, transformed.z - hingeZ);
  float c = cos(angle);
  float s = sin(angle);
  transformed.x = c * tailOffset.x + s * tailOffset.y;
  transformed.z = -s * tailOffset.x + c * tailOffset.y + hingeZ;
  transformed.x += sin(rhythm * 1.8 - along * 3.0) * bodyLength * 0.012 * tailWeight * tailWeight;
`

function bindTailMaterial(material, { phase = 0, speed, amp, min, max, instanced, tailMotion = 'wave' }) {
  const phaseUniform = { value: phase }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform
    shader.uniforms.uSpeed = { value: speed }
    shader.uniforms.uAmp = { value: amp }
    shader.uniforms.uMin = { value: min }
    shader.uniforms.uMax = { value: max }
    if (!instanced) shader.uniforms.uPhase = phaseUniform
    const decl = instanced
      ? 'attribute float instancePhase;\n        attribute float instanceFade;\n        varying float vFade;'
      : 'uniform float uPhase;'
    const wave = (tailMotion === 'lantern' ? lanternTailGlsl : tailGlsl)
      .replaceAll('PHASE', instanced ? 'instancePhase' : 'uPhase')
    const fadeAssign = instanced ? 'vFade = instanceFade;' : ''
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform float uSpeed;
        uniform float uAmp;
        uniform float uMin;
        uniform float uMax;
        ${decl}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        ${wave}
        ${fadeAssign}`)
    if (instanced) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vFade;`)
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>
          gl_FragColor.a *= vFade;`)
    }
  }
  material.customProgramCacheKey = () => `opening-tail-${tailMotion}-${instanced ? 'school' : phase}-${speed}-${amp}`
}

function cloneModel(source) {
  const model = source.clone(true)
  model.traverse((child) => {
    if (!child.isMesh) return
    const materials = Array.isArray(child.material)
      ? child.material.map((material) => material.clone())
      : child.material.clone()
    child.material = materials
    const list = Array.isArray(materials) ? materials : [materials]
    list.forEach((material) => {
      material.side = DoubleSide
    })
  })
  return model
}

function bindTail(root, spec) {
  root.traverse((child) => {
    if (!child.isMesh) return
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    materials.forEach((material) => bindTailMaterial(material, {
      phase: spec.phase,
      speed: spec.tail,
      amp: spec.amp,
      min: spec.min,
      max: spec.max,
      tailMotion: spec.tailMotion,
      instanced: false,
    }))
    child.frustumCulled = false
  })
}

function wrap(value) {
  const modulo = ((value + RANGE / 2) % RANGE + RANGE) % RANGE
  return modulo - RANGE / 2
}

function clamp01(value) {
  return Math.min(Math.max(value, 0), 1)
}

function smoothstep(edge0, edge1, value) {
  const t = clamp01((value - edge0) / Math.max(edge1 - edge0, 1e-5))
  return t * t * (3 - 2 * t)
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function damp(current, target, delta, rate) {
  return current + (target - current) * (1 - Math.exp(-rate * delta))
}

function scrollProgress() {
  return clamp01(getScrollProgress())
}

function edgeFade(x, z) {
  const room = RANGE / 2 - Math.max(Math.abs(x), Math.abs(z))
  const t = Math.min(Math.max(room / 2.8, 0), 1)
  return t * t * (3 - 2 * t)
}

function cacheFadeMaterials(root) {
  const list = []
  root.traverse((child) => {
    if (!child.isMesh) return
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      material.transparent = true
      list.push(material)
    }
  })
  root.userData.fadeMaterials = list
  root.userData.fadeAmount = -1
  return list
}

function fadeModel(root, amount) {
  const capped = Math.max(0, Math.min(1, amount))
  if (Math.abs((root.userData.fadeAmount ?? -1) - capped) < 0.008) return
  root.userData.fadeAmount = capped
  const list = root.userData.fadeMaterials || cacheFadeMaterials(root)
  const depthWrite = capped > 0.92
  for (let i = 0; i < list.length; i += 1) {
    list[i].opacity = capped
    list[i].depthWrite = depthWrite
  }
}

// chapters through Project 05 shark, then abyssal sand floor test
const DEPTH_START = SHALLOW_DEPTH
const DEPTH_END = SEABED_VISIBLE
// keep world scale locked to the original 15→500 stretch so earlier layers don't compress
const DEPTH_SPAN_REF = JELLY_DEPTH - DEPTH_START
const DESCEND_SPAN = 16.684

// continuous descent — slight ease so mid-depth (turtle) breathes, never a hard stop
function depthMeters(progress) {
  const p = clamp01(progress)
  // smoothstep-ish ease: a bit more scroll time around the middle without plateau
  const eased = p * p * (3 - 2 * p)
  const blended = lerp(p, eased, 0.35)
  return lerp(DEPTH_START, DEPTH_END, blended)
}

// 0 → enter, 0.5 → meet at home depth, 1 → exit — same span for all creatures
function creaturePassFromMeters(meters, homeDepth, span = CREATURE_PASS_SPAN) {
  const half = span * 0.5
  const start = homeDepth - half
  const end = homeDepth + half
  return meters <= homeDepth
    ? smoothstep(start, homeDepth, meters) * 0.5
    : 0.5 + smoothstep(homeDepth, end, meters) * 0.5
}

function metersToY(meters) {
  return -((meters - DEPTH_START) / DEPTH_SPAN_REF) * DESCEND_SPAN
}

function layerVisibility(focusY, layerY) {
  const dist = Math.abs(focusY - layerY)
  // wide soft overlap between layers so the handoff feels continuous
  return 1 - smoothstep(1.15, 3.6, dist)
}

function cruise(heading, travel, lane) {
  const side = heading + Math.PI / 2
  return {
    x: wrap(Math.cos(heading) * travel + Math.cos(side) * lane),
    z: wrap(Math.sin(heading) * travel + Math.sin(side) * lane),
    yaw: Math.PI / 2 - heading,
  }
}

function createSeaBubbles(map, sizeScale) {
  const count = 70
  const span = 5.4
  const low = -2.2
  const high = 2.3
  const positions = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const alphas = new Float32Array(count)
  const speed = new Float32Array(count)
  const phase = new Float32Array(count)
  const homeX = new Float32Array(count)
  const homeZ = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    const near = i < Math.floor(count * 0.35)
    homeX[i] = (Math.random() - 0.5) * (near ? 3.2 : span * 2)
    homeZ[i] = near ? -1.8 - Math.random() * 2.4 : -4.5 - Math.random() * 8
    positions[i * 3] = homeX[i]
    positions[i * 3 + 1] = low + Math.random() * (high - low)
    positions[i * 3 + 2] = homeZ[i]
    sizes[i] = near ? 0.032 + Math.random() * 0.032 : 0.018 + Math.random() * 0.025
    alphas[i] = near ? 0.5 + Math.random() * 0.25 : 0.3 + Math.random() * 0.2
    speed[i] = 0.18 + Math.random() * 0.22
    phase[i] = Math.random() * Math.PI * 2
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aSize', new Float32BufferAttribute(sizes, 1))
  geometry.setAttribute('aAlpha', new Float32BufferAttribute(alphas, 1))
  const points = new Points(geometry, createBubbleMaterial(map, sizeScale))
  points.frustumCulled = false
  points.renderOrder = 3
  return {
    points,
    update(delta) {
      const position = geometry.attributes.position
      const time = timeUniform.value
      for (let i = 0; i < count; i += 1) {
        let y = position.getY(i) + speed[i] * delta
        const drift = Math.sin(time * 0.35 + phase[i]) * 0.35
        if (y > high) y = low
        position.setY(i, y)
        position.setX(i, homeX[i] + drift)
        position.setZ(i, homeZ[i] + Math.cos(time * 0.28 + phase[i]) * 0.35)
      }
      position.needsUpdate = true
    },
  }
}

function createBubbleMaterial(map, sizeScale) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: NormalBlending,
    uniforms: {
      uMap: { value: map },
      uSizeScale: sizeScale,
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      varying float vAlpha;
      uniform float uSizeScale;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = aSize * uSizeScale / max(-mvPosition.z, 0.15);
        vAlpha = aAlpha * smoothstep(0.2, 1.0, -mvPosition.z) * exp(-max(-mvPosition.z - 3.0, 0.0) * 0.055);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying float vAlpha;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float radius = length(uv);
        if (radius > 0.48) discard;
        float rim = smoothstep(0.18, 0.42, radius) * smoothstep(0.48, 0.34, radius);
        float skin = smoothstep(0.46, 0.12, radius);
        float glint = smoothstep(0.14, 0.0, length(uv - vec2(-0.12, 0.14)));
        float alpha = (skin * 0.06 + rim * 0.6 + glint * 0.32) * vAlpha;
        if (alpha < 0.02) discard;
        vec3 rgb = mix(vec3(0.62, 0.84, 0.95), vec3(0.9, 0.97, 1.0), rim);
        gl_FragColor = vec4(rgb, alpha);
      }
    `,
  })
}

function createGodRays() {
  const group = new Group()
  const geometry = new PlaneGeometry(1, 1, 1, 24)
  const fadeUniform = { value: 1 }
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: {
      uTime: timeUniform,
      uFade: fadeUniform,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uFade;
      varying vec2 vUv;
      void main() {
        float along = 1.0 - vUv.y;
        float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float fall = pow(along, 1.35);
        float shimmer = 0.82 + 0.18 * sin(uTime * 0.35 + vUv.y * 7.0 + vUv.x * 3.0);
        float alpha = edge * fall * shimmer * 0.07 * uFade;
        if (alpha < 0.003) discard;
        vec3 tint = mix(vec3(0.55, 0.82, 0.95), vec3(0.85, 0.96, 1.0), along);
        gl_FragColor = vec4(tint, alpha);
      }
    `,
  })
  const shafts = [
    { x: -1.8, z: -1.2, yaw: 0.18, width: 1.5, height: 14 },
    { x: 0.35, z: -2.4, yaw: -0.1, width: 1.9, height: 16 },
    { x: 2.1, z: -0.6, yaw: 0.28, width: 1.35, height: 13 },
    { x: -0.7, z: 1.6, yaw: -0.22, width: 1.2, height: 12 },
    { x: 1.4, z: 2.2, yaw: 0.12, width: 1.6, height: 15 },
  ]
  shafts.forEach((spec) => {
    const mesh = new Mesh(geometry, material)
    mesh.position.set(spec.x, 4.8, spec.z)
    mesh.scale.set(spec.width, spec.height, 1)
    mesh.rotation.y = spec.yaw
    mesh.rotation.x = -0.08
    mesh.renderOrder = 1
    mesh.frustumCulled = false
    group.add(mesh)
  })
  return {
    group,
    setFade(amount) {
      fadeUniform.value = Math.max(0, amount)
    },
  }
}

function createPlankton(sizeScale) {
  const count = 90
  const positions = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const alphas = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 22
    positions[i * 3 + 1] = (Math.random() - 0.5) * 16
    positions[i * 3 + 2] = (Math.random() - 0.5) * 22
    sizes[i] = 0.008 + Math.random() * 0.014
    alphas[i] = 0.08 + Math.random() * 0.14
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aSize', new Float32BufferAttribute(sizes, 1))
  geometry.setAttribute('aAlpha', new Float32BufferAttribute(alphas, 1))
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: AdditiveBlending,
    uniforms: {
      uSizeScale: sizeScale,
      uTime: timeUniform,
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      varying float vAlpha;
      uniform float uSizeScale;
      uniform float uTime;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.12 + position.y * 0.4) * 0.08;
        p.z += cos(uTime * 0.1 + position.x * 0.35) * 0.08;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = aSize * uSizeScale / max(-mvPosition.z, 0.2);
        vAlpha = aAlpha;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        float radius = length(gl_PointCoord - vec2(0.5));
        if (radius > 0.48) discard;
        float alpha = smoothstep(0.48, 0.0, radius) * vAlpha;
        gl_FragColor = vec4(0.7, 0.9, 1.0, alpha);
      }
    `,
  })
  const points = new Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 2
  return {
    points,
    update() {
      // drift handled in the vertex shader
    },
  }
}

function createSardines(gltf, schoolDefs, {
  tailMotion = 'wave',
  color = null,
  amp = 0.075,
  speed = 6.4,
  min = -0.477,
  max = 0.475,
} = {}) {
  let source = null
  gltf.scene.traverse((child) => {
    if (child.isMesh) source = child
  })
  // do NOT SimplifyModifier here — it breaks lantern UVs/indices and schools go invisible
  const geometry = source.geometry.clone()
  const leaders = schoolDefs.map((def, id) => ({
    id,
    homeX: def.x,
    homeZ: def.z,
    layer: def.layer,
    layerY: metersToY(def.layer),
    x: def.x,
    y: def.y,
    z: def.z,
    heading: def.heading,
    speed: def.speed,
    turn: 0.35 + (id % 3) * 0.12,
    phase: Math.random() * Math.PI * 2,
    rx: def.rx,
    ry: def.ry,
    rz: def.rz,
    bob: 0,
  }))
  const count = schoolDefs.reduce((sum, school) => sum + school.count, 0)
  const phases = new Float32Array(count)
  const seeds = []
  let cursor = 0
  schoolDefs.forEach((def, schoolId) => {
    for (let i = 0; i < def.count; i += 1) {
      const local = packInSchool(def.rx, def.ry, def.rz)
      phases[cursor] = Math.random() * Math.PI * 2
      seeds.push({
        schoolId,
        lx: local.lx,
        ly: local.ly,
        lz: local.lz,
        swirl: 0.12 + Math.random() * 0.22,
        lag: (Math.random() - 0.5) * 0.35,
        scale: def.scale * (0.88 + Math.random() * 0.28),
        phase: Math.random() * Math.PI * 2,
      })
      cursor += 1
    }
  })
  geometry.setAttribute('instancePhase', new InstancedBufferAttribute(phases, 1))
  const fades = new Float32Array(count)
  const fadeAttr = new InstancedBufferAttribute(fades, 1)
  fadeAttr.setUsage(DynamicDrawUsage)
  geometry.setAttribute('instanceFade', fadeAttr)
  const material = source.material.clone()
  material.metalness = 0.74
  material.roughness = 0.26
  material.metalnessMap = null
  material.roughnessMap = null
  material.envMapIntensity = 1.4
  if (color) material.color = new Color(color)
  material.side = DoubleSide
  material.transparent = true
  material.depthWrite = false
  bindTailMaterial(material, {
    speed,
    amp,
    min,
    max,
    instanced: true,
    tailMotion,
  })
  const mesh = new InstancedMesh(geometry, material, count)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  // schools move far from origin — keep uncullable so they don't vanish
  mesh.frustumCulled = false
  mesh.castShadow = false
  mesh.receiveShadow = false
  return { mesh, seeds, fades, leaders }
}

export async function createExperience(canvas, { onProgress } = {}) {
  const ticket = ++generation
  const assertLive = () => {
    if (ticket === generation) return
    const error = new Error('ExperienceCancelled')
    error.name = 'ExperienceCancelled'
    throw error
  }
  const report = (ratio, label) => {
    assertLive()
    onProgress?.(Math.min(1, Math.max(0, ratio)), label)
  }

  cancelAnimationFrame(frameId)
  rendererHandle?.dispose()
  rendererHandle = null
  const renderer = new WebGLRenderer({
    canvas,
    antialias: false,
    alpha: true,
    powerPreference: 'high-performance',
  })
  rendererHandle = renderer
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.28
  renderer.setClearColor(0x7aefe0, 1)
  // shadows are a major hitch when heavy creatures enter — keep off for the dive
  renderer.shadowMap.enabled = false

  const scene = new Scene()
  scene.background = new Color(0x7aefe0)
  scene.fog = new FogExp2(0x7aefe0, 0.014)

  const camera = new PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.08, 260)
  camera.position.set(0, 0.16, 3.42)

  const hemi = new HemisphereLight('#f5fcff', '#3aa8d0', 1.85)
  scene.add(hemi)

  const key = new DirectionalLight('#f5fffd', 4.4)
  key.position.set(-2, 18, 6)
  key.target.position.set(0, -1.2, 0)
  scene.add(key)
  scene.add(key.target)

  const fill = new DirectionalLight('#7ecce8', 1.55)
  fill.position.set(4, 4, -8)
  fill.target.position.set(0, 0.2, 0)
  scene.add(fill)
  scene.add(fill.target)

  const rim = new DirectionalLight('#b7f4ff', 2.1)
  rim.position.set(5, 8, -10)
  rim.target.position.set(0, 0.2, 0)
  scene.add(rim)
  scene.add(rim.target)

  // Load + build EVERY asset during the loading screen (nothing deferred to dive depth)
  const allAssetUrls = [
    ...new Set([
      '/web-models/Seabed_Terrain_Patch_.glb',
      '/web-models/underwater_rock_spire.glb',
      '/web-models/UnderwaterStoneArchMo.glb',
      '/web-models/coral.glb',
      '/web-models/glow_coral.glb',
      '/web-models/kelp.glb',
      '/web-models/shipwreck.glb',
      '/web-models/temple_ruins.glb',
      '/web-models/treasure_chest.glb',
      '/web-models/turtle.glb',
      '/web-models/lanternfish.glb',
      '/web-models/manta_ray.glb',
      '/web-models/Moon_Jellyfish_Low_Po.glb',
      '/web-models/dogfish_shark.glb',
      '/web-models/sardine.glb',
      '/web-models/blue_tang.glb',
      '/web-models/butterflyfish.glb',
      ...COMPANIONS.map((spec) => spec.url),
    ]),
  ]
  const textureUrls = [
    '/textures/BubbleSimple.png',
    '/textures/sand-web/color.webp',
    '/textures/sand-web/normal.png',
  ]
  report(0.02, '모델 불러오는 중')

  let assetsLoaded = 0
  const assetTotal = allAssetUrls.length + textureUrls.length
  const markAsset = () => {
    assetsLoaded += 1
    report(0.05 + (assetsLoaded / assetTotal) * 0.55, '모델 불러오는 중')
  }

  await preloadModels(allAssetUrls, markAsset)
  assertLive()

  const textureLoader = new TextureLoader()
  const preloadedTextures = new Map()
  await Promise.all(textureUrls.map(async (url) => {
    const texture = await textureLoader.loadAsync(url)
    await decodeTexture(texture)
    renderer.initTexture(texture)
    preloadedTextures.set(url, texture)
    markAsset()
  }))
  assertLive()

  const seabedFloorY = metersToY(SEABED_DEPTH) - 20
  report(0.62, '해저 장면 준비 중')
  const seabedPromise = createSeabedSand({ floorY: seabedFloorY })

  const sunKeyBase = 4.4
  const sunFillBase = 1.55
  const sunRimBase = 2.1
  const sunHemiBase = 1.85

  const dustMap = preloadedTextures.get('/textures/BubbleSimple.png')
  dustMap.colorSpace = SRGBColorSpace

  const turtleGltf = await loadModel('/web-models/turtle.glb')
  const turtleModel = turtleGltf.scene
  prepareMaterials(turtleModel)
  const turtleHolder = new Group()
  turtleHolder.name = 'turtle'
  const turtleOrient = new Group()
  turtleOrient.add(turtleModel)
  turtleHolder.add(turtleOrient)
  turtleModel.updateMatrixWorld(true)
  const turtleSize = new Vector3()
  const turtleCenter = new Vector3()
  const turtleBox = new Box3().setFromObject(turtleModel)
  turtleBox.getSize(turtleSize)
  turtleBox.getCenter(turtleCenter)
  const turtleFit = 2.25 / Math.max(turtleSize.x, turtleSize.y, turtleSize.z, 0.001)
  turtleModel.scale.multiplyScalar(turtleFit)
  turtleModel.position.copy(turtleCenter).multiplyScalar(-turtleFit)
  // face +X (travel left → right); shell-up
  turtleOrient.rotation.set(0, Math.PI / 2, 0)
  const turtleMixer = turtleGltf.animations?.length ? new AnimationMixer(turtleModel) : null
  if (turtleMixer) {
    const swimClip = turtleGltf.animations.find((clip) => /swim/i.test(clip.name))
      || turtleGltf.animations[0]
    const action = turtleMixer.clipAction(swimClip)
    action.setLoop(LoopRepeat, Infinity)
    action.play()
    turtleMixer.update(0.02)
  }
  turtleHolder.visible = false
  cacheFadeMaterials(turtleHolder)
  scene.add(turtleHolder)

  const tanHalf = Math.tan((camera.fov * Math.PI) / 360)
  const distance = 1.7 * 0.78 / tanHalf
  camera.position.set(0, 0.06, distance)
  camera.lookAt(0, 0, 0)

  const sizeScale = { value: window.innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360)) }
  const godRays = createGodRays()
  scene.add(godRays.group)
  const plankton = createPlankton(sizeScale)
  scene.add(plankton.points)
  const bubbles = createSeaBubbles(dustMap, sizeScale)
  scene.add(bubbles.points)

  const fish = []
  const fishSources = new Map()
  for (const spec of COMPANIONS) {
    if (!fishSources.has(spec.url)) {
      const gltf = await loadModel(spec.url)
      prepareMaterials(gltf.scene)
      fishSources.set(spec.url, gltf.scene)
    }
    const model = cloneModel(fishSources.get(spec.url))
    model.traverse((child) => {
      if (child.isMesh) child.geometry = lightenGeometry(child.geometry, 0.45)
    })
    bindTail(model, spec)
    const swimmer = new Group()
    swimmer.add(model)
    swimmer.scale.setScalar(spec.scale)
    swimmer.userData.spec = { ...spec, layerY: metersToY(spec.layer) }
    cacheFadeMaterials(swimmer)
    scene.add(swimmer)
    fish.push(swimmer)
  }

  // Project 02 — round lanternfish bait-ball (replaces beluga)
  const lanternGltf = await loadModel('/web-models/lanternfish.glb')
  prepareMaterials(lanternGltf.scene)
  const midLanternSchool = createSardines(lanternGltf, [{
    layer: BELUGA_DEPTH,
    count: 22,
    x: 0,
    y: 0.05,
    z: -1.15,
    heading: Math.PI,
    rx: 1.45,
    ry: 1.25,
    rz: 1.45,
    speed: 0.18,
    scale: 0.14,
  }], {
    tailMotion: 'lantern',
    amp: 0.28,
    speed: 4.0,
    min: -0.480225,
    max: 0.477295,
  })
  midLanternSchool.mesh.name = 'lanternfish-school-project-02'
  scene.add(midLanternSchool.mesh)

  const mantaGltf = await loadModel('/web-models/manta_ray.glb')
  const mantaModel = cloneModel(mantaGltf.scene)
  mantaModel.traverse((child) => {
    if (child.isMesh) child.geometry = lightenGeometry(child.geometry, 0.48)
  })
  prepareMaterials(mantaModel)
  const mantaBox = new Box3().setFromObject(mantaModel)
  const mantaSize = mantaBox.getSize(new Vector3())
  const mantaCenter = mantaBox.getCenter(new Vector3())
  const mantaScale = 3.4 / Math.max(mantaSize.x, mantaSize.y, mantaSize.z)
  mantaModel.scale.setScalar(mantaScale)
  mantaModel.position.copy(mantaCenter).multiplyScalar(-mantaScale)
  mantaModel.traverse((child) => {
    if (!child.isMesh) return
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    materials.forEach((material) => {
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uMantaTime = timeUniform
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uMantaTime;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            float wing = smoothstep(0.18, 0.95, abs(position.x));
            float beat = uMantaTime * 1.9;
            float flap = sin(beat - wing * 0.8) * 0.62 * wing;
            float reach = max(abs(position.x) - 0.18, 0.0);
            // Mirror the bend so both fins lift together; the torso stays still.
            transformed.x = sign(position.x) * (min(abs(position.x), 0.18) + reach * cos(flap));
            transformed.y += reach * sin(flap);
            // A smaller delayed ripple softens the trailing edges of the fins.
            transformed.y += sin(beat - wing * 1.4 + position.z * 1.5) * wing * wing * 0.055;
          `)
      }
      material.customProgramCacheKey = () => 'manta-wing-flap-v2'
    })
  })
  const mantaRoll = new Group()
  mantaRoll.add(mantaModel)
  const mantaHolder = new Group()
  mantaHolder.name = 'manta-project-03'
  mantaHolder.rotation.y = Math.PI / 2
  mantaHolder.add(mantaRoll)
  mantaHolder.visible = false
  cacheFadeMaterials(mantaHolder)
  scene.add(mantaHolder)

  // low-poly jelly (~1.9k verts) instead of full jellyfish (~41k × 3)
  const jellyGltf = await loadModel('/web-models/Moon_Jellyfish_Low_Po.glb')
  const jellyGroup = new Group()
  jellyGroup.name = 'glowing-jellyfish-project-04'
  // one soft aura per jelly (was two) — additive transparent draws are expensive
  const jellyAuraGeo = new SphereGeometry(1, 10, 8)
  function createSoftAura(tint, power) {
    const uColor = { value: new Color(tint) }
    const uOpacity = { value: 0 }
    const uPower = { value: power }
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: AdditiveBlending,
      side: DoubleSide,
      fog: false,
      uniforms: { uColor, uOpacity, uPower },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vView = normalize(-mvPosition.xyz);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uPower;
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          float falloff = pow(max(dot(normalize(vNormal), normalize(vView)), 0.0), uPower);
          float alpha = falloff * uOpacity;
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    })
    return { material, uOpacity }
  }
  const jellyfish = [-1.15, 0.05, 1.2].map((x, index) => {
    const tint = index === 1 ? '#8fdfff' : '#9bb8ff'
    const model = cloneModel(jellyGltf.scene)
    prepareMaterials(model)
    const box = new Box3().setFromObject(model)
    const size = box.getSize(new Vector3())
    const fit = (index === 1 ? 1.25 : 0.95) / Math.max(size.x, size.y, size.z)
    model.scale.setScalar(fit)
    model.position.copy(box.getCenter(new Vector3())).multiplyScalar(-fit)
    const materials = []
    model.traverse((child) => {
      if (!child.isMesh) return
      child.castShadow = false
      child.receiveShadow = false
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
        material.color?.set('#9fd4f0')
        material.transparent = true
        material.opacity = 0.16
        material.depthWrite = false
        material.side = DoubleSide
        if (material.emissive) {
          material.emissive.set(tint)
          material.emissiveIntensity = 0.35
        }
        materials.push(material)
      }
    })
    const holder = new Group()
    holder.add(model)

    const aura = createSoftAura(tint, 1.8)
    const auraMesh = new Mesh(jellyAuraGeo, aura.material)
    auraMesh.scale.setScalar(1.35)
    auraMesh.renderOrder = 4
    holder.add(auraMesh)

    const glow = new PointLight(tint, 0, 3.6, 2.4)
    glow.position.set(0, 0.1, 0)
    glow.castShadow = false
    holder.add(glow)
    holder.position.x = x
    jellyGroup.add(holder)
    return {
      holder,
      materials,
      glow,
      auraInner: aura.uOpacity,
      auraOuter: aura.uOpacity,
      auraInnerMesh: auraMesh,
      auraOuterMesh: auraMesh,
      phase: index * 2.1,
    }
  })
  scene.add(jellyGroup)

  const abyssGltf = lanternGltf
  const lanternSchoolOpts = {
    tailMotion: 'lantern',
    amp: 0.28,
    speed: 4.0,
    min: -0.480225,
    max: 0.477295,
  }
  const abyssSchool = createSardines(abyssGltf, [
    { layer: 440, count: 7, x: -1, y: 0.2, z: -3.5, heading: Math.PI, rx: 0.8, ry: 0.3, rz: 0.28, speed: 0.2, scale: 0.14 },
    { layer: 490, count: 7, x: 1, y: -0.2, z: -4.5, heading: 0, rx: 0.85, ry: 0.32, rz: 0.3, speed: 0.2, scale: 0.14 },
  ], lanternSchoolOpts)
  abyssSchool.mesh.material.emissiveIntensity = 0
  scene.add(abyssSchool.mesh)

  // Project 05 — dogfish shark: largest, left → right, with lanternfish escorts
  const sharkGltf = await loadModel('/web-models/dogfish_shark.glb')
  const sharkModel = cloneModel(sharkGltf.scene)
  sharkModel.traverse((child) => {
    if (child.isMesh) child.geometry = lightenGeometry(child.geometry, 0.55)
  })
  prepareMaterials(sharkModel)
  sharkModel.traverse((node) => {
    if (!node.isMesh) return
    const shade = (source) => {
      const material = source.isMeshBasicMaterial
        ? new MeshStandardMaterial({ map: source.map, color: source.color, side: source.side })
        : source.clone()
      material.color?.multiplyScalar(0.72)
      material.roughness = 0.88
      material.metalness = 0
      material.envMapIntensity = 0.12
      if (material.emissive) material.emissive.set(0x000000)
      return material
    }
    node.material = Array.isArray(node.material) ? node.material.map(shade) : shade(node.material)
  })
  const sharkBox = new Box3().setFromObject(sharkModel)
  const sharkSize = sharkBox.getSize(new Vector3())
  const sharkCenter = sharkBox.getCenter(new Vector3())
  const sharkFit = 5.4 / Math.max(sharkSize.x, sharkSize.y, sharkSize.z, 0.001)
  sharkModel.scale.setScalar(sharkFit)
  sharkModel.position.copy(sharkCenter).multiplyScalar(-sharkFit)
  const sharkSwimTime = { value: 0 }
  const sharkAlongX = sharkSize.x >= sharkSize.z
  const sharkAlongMin = sharkAlongX ? sharkBox.min.x : sharkBox.min.z
  const sharkAlongMax = sharkAlongX ? sharkBox.max.x : sharkBox.max.z
  const sharkSideMin = sharkAlongX ? sharkBox.min.z : sharkBox.min.x
  const sharkSideMax = sharkAlongX ? sharkBox.max.z : sharkBox.max.x
  const sharkAlongT = sharkAlongX ? 'transformed.x' : 'transformed.z'
  const sharkSideT = sharkAlongX ? 'transformed.z' : 'transformed.x'
  const sharkAlongP = sharkAlongX ? 'position.x' : 'position.z'
  const sharkSideP = sharkAlongX ? 'position.z' : 'position.x'
  sharkModel.traverse((child) => {
    if (!child.isMesh) return
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    materials.forEach((material) => {
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uSharkTime = sharkSwimTime
        shader.uniforms.uSharkMin = { value: sharkAlongMin }
        shader.uniforms.uSharkMax = { value: sharkAlongMax }
        shader.uniforms.uSharkSideMin = { value: sharkSideMin }
        shader.uniforms.uSharkSideMax = { value: sharkSideMax }
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>
            uniform float uSharkTime;
            uniform float uSharkMin;
            uniform float uSharkMax;
            uniform float uSharkSideMin;
            uniform float uSharkSideMax;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            float bodyLen = max(uSharkMax - uSharkMin, 0.0001);
            // invert so 0 = nose (still), 1 = tail (moves)
            float along = 1.0 - clamp((${sharkAlongP} - uSharkMin) / bodyLen, 0.0, 1.0);
            float sideSpan = max(uSharkSideMax - uSharkSideMin, 0.0001);
            float sideN = clamp((${sharkSideP} - uSharkSideMin) / sideSpan * 2.0 - 1.0, -1.0, 1.0);
            float beat = uSharkTime * 1.6;
            float headLock = smoothstep(0.08, 0.28, along);

            // torso undulation — head locked
            float bodyWave = sin(beat - along * 2.2) * 0.04 * smoothstep(0.2, 0.6, along) * headLock;
            ${sharkSideT} += bodyWave;

            // hinged caudal fin / tail (rear only)
            float tailWeight = pow(smoothstep(0.48, 0.98, along), 1.45);
            float hinge = uSharkMax - bodyLen * 0.48;
            float tailAngle = sin(beat - 0.4) * 0.28 * tailWeight;
            float alongPos = ${sharkAlongT};
            float sidePos = ${sharkSideT};
            vec2 tOff = vec2(sidePos, alongPos - hinge);
            float tc = cos(tailAngle);
            float ts = sin(tailAngle);
            ${sharkSideT} = mix(sidePos, tc * tOff.x + ts * tOff.y, tailWeight);
            ${sharkAlongT} = mix(alongPos, -ts * tOff.x + tc * tOff.y + hinge, tailWeight);

            // pectoral fins flap — mid body only
            float pecZone = smoothstep(0.28, 0.4, along) * (1.0 - smoothstep(0.58, 0.72, along));
            float pecTip = smoothstep(0.25, 0.75, abs(sideN));
            float pecFlap = sin(beat * 1.2 - 0.65 + sign(sideN) * 0.25) * 0.12 * pecZone * pecTip;
            transformed.y += pecFlap * max(abs(sideN), 0.15);
            ${sharkSideT} += sign(sideN) * pecFlap * 0.35 * pecTip;

            // dorsal fin sway — behind the head
            float dorsalZone = smoothstep(0.32, 0.45, along) * (1.0 - smoothstep(0.62, 0.8, along));
            float dorsalTip = smoothstep(0.05, 0.32, position.y);
            ${sharkSideT} += sin(beat * 0.9 - 0.15) * 0.035 * dorsalZone * dorsalTip;

            // tail tip flutter
            transformed.y += sin(beat * 1.85 - along * 3.2) * 0.028 * tailWeight * tailWeight;
          `)
      }
      material.customProgramCacheKey = () => `dogfish-swim-fins-v5-${sharkAlongX ? 'x' : 'z'}`
    })
  })
  const sharkHolder = new Group()
  sharkHolder.name = 'dogfish-shark-project-05'
  // face +X for left → right; if mesh length is already on X, skip extra yaw
  sharkHolder.rotation.y = sharkAlongX ? 0 : Math.PI / 2
  sharkHolder.add(sharkModel)
  sharkHolder.visible = false
  cacheFadeMaterials(sharkHolder)
  scene.add(sharkHolder)

  const sharkEscorts = createSardines(abyssGltf, [
    {
      layer: SHARK_DEPTH, count: 4, x: 0, y: 0.1, z: -0.8, heading: 0,
      rx: 1.2, ry: 0.4, rz: 0.65, speed: 0.12, scale: 0.11,
    },
  ], lanternSchoolOpts)
  sharkEscorts.mesh.material.emissiveIntensity = 0
  scene.add(sharkEscorts.mesh)

  // Abyssal sand — must finish before loading can end
  report(0.72, '해저·난파선 배치 중')
  const seabed = await seabedPromise
  assertLive()
  seabed.group.visible = false
  seabed.group.position.z = SEABED_OFFSET_Z
  scene.add(seabed.group)

  let seabedLookArmed = false

  const sardineGltf = await loadModel('/web-models/sardine.glb')
  prepareMaterials(sardineGltf.scene)
  const sardines = createSardines(
    sardineGltf,
    SARDINE_SCHOOLS_350,
  )
  scene.add(sardines.mesh)
  const dummy = new Object3D()

  assertLive()
  report(0.82, '텍스처·셰이더 준비 중')
  await decodeObjectTextures(scene)
  uploadObjectTextures(renderer, scene)
  assertLive()

  // Activate EVERY object once during loading and warm GPU at multiple depths
  const camStart = camera.position.clone()
  const toActivate = [
    turtleHolder,
    mantaHolder,
    sharkHolder,
    jellyGroup,
    midLanternSchool.mesh,
    abyssSchool.mesh,
    sharkEscorts.mesh,
    sardines.mesh,
    seabed.group,
    ...fish,
  ]
  const prevVisible = toActivate.map((object) => object.visible)
  seabed.warmup?.()
  for (const object of toActivate) object.visible = true
  scene.updateMatrixWorld(true)
  if (typeof renderer.compileAsync === 'function') {
    await renderer.compileAsync(scene, camera)
  } else {
    renderer.compile(scene, camera)
  }
  assertLive()

  const warmViews = [
    { y: metersToY(20), z: 3.4, lookY: metersToY(40) },
    { y: metersToY(200), z: 3.4, lookY: metersToY(230) },
    { y: metersToY(350), z: 3.6, lookY: metersToY(380) },
    { y: metersToY(500), z: 3.6, lookY: metersToY(530) },
    { y: metersToY(SEABED_DEPTH) + 14, z: SEABED_OFFSET_Z + 28, lookY: metersToY(SEABED_DEPTH) + 2, lookZ: SEABED_OFFSET_Z - 18 },
  ]
  for (let index = 0; index < warmViews.length; index += 1) {
    const view = warmViews[index]
    report(0.86 + (index / warmViews.length) * 0.1, 'GPU 워밍업 중')
    camera.position.set(view.x ?? 0, view.y, view.z)
    camera.lookAt(view.lookX ?? 0, view.lookY, view.lookZ ?? 0)
    camera.updateMatrixWorld(true)
    renderer.render(scene, camera)
    await new Promise((resolve) => requestAnimationFrame(resolve))
    assertLive()
  }

  seabed.resetAfterWarmup?.()
  toActivate.forEach((object, index) => {
    object.visible = prevVisible[index]
  })
  // start-of-dive defaults (hidden until their depth chapter)
  turtleHolder.visible = false
  mantaHolder.visible = false
  sharkHolder.visible = false
  jellyGroup.visible = false
  midLanternSchool.mesh.visible = false
  seabed.group.visible = false
  camera.position.copy(camStart)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld(true)
  renderer.render(scene, camera)

  // settle a few more frames while loading overlay is still up
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve))
    renderer.render(scene, camera)
    assertLive()
  }
  report(0.98, '거의 완료')

  const depthLabel = document.querySelector('#depth-label')

  const updateDepthLabel = (progress = scrollProgress()) => {
    if (!depthLabel || depthLabel.dataset.locked === '1') return
    const meters = Math.round(depthMeters(progress))
    depthLabel.textContent = `${meters}m`
  }
  updateDepthLabel()
  window.addEventListener('scroll', () => updateDepthLabel(), { passive: true })

  const lookAt = new Vector3()
  const camPos = new Vector3()
  const colorA = new Color(0x7aefe0) // 15m emerald aqua
  const colorB = new Color(0x2f9fd4) // 100m ocean blue
  const colorE = new Color(0x07182c) // deep dusk — still readable near 400–450
  const colorD = new Color(0x17507a) // ~325–400 mid-deep blue
  const colorC = new Color(0x1a4a8c) // 280m cobalt
  const colorSeabed = new Color(0x071428) // deep navy, still readable
  const fogNow = new Color()
  const bgTop = new Color()
  const bgMid = new Color()
  const bgBot = new Color()
  let smoothedProgress = 0
  let camFollowY = 0
  let previousSwimProgress = scrollProgress()
  let swimActivity = 0
  // lateral motion eases separately so creatures glide instead of snapping with scroll
  const lateral = {
    turtleX: 0,
    turtlePass: 0,
    lanternX: 0,
    lanternPass: 0,
    mantaX: 0,
    mantaPass: 0,
    mantaRoll: 0,
    jellyY: 0,
    jellyPass: 0,
    sharkX: 0,
    sharkPass: 0,
    wreckOpacity: 0,
  }
  const LATERAL_RATE = 3.2

  const raycaster = new Raycaster()
  const pointer = new Vector2()
  const projectDialog = document.querySelector('#project')
  const projectButton = document.querySelector('#project-open')
  let activeProject = 'lanternSchool'
  function openProject() {
    if (projectButton.hidden || projectDialog.open) return
    const project = PROJECTS[activeProject]
    document.querySelector('#project-title').textContent = project.title
    document.querySelector('#project-depth').textContent = project.depth
    document.querySelector('#project-summary').textContent = project.summary
    projectDialog.showModal()
  }
  function hitsMainCreature(event) {
    const schoolUp = midLanternSchool.mesh.visible
    if (!schoolUp && !mantaHolder.visible && !jellyGroup.visible && !sharkHolder.visible) return false
    const rect = canvas.getBoundingClientRect()
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1,
      -(event.clientY - rect.top) / rect.height * 2 + 1)
    camera.updateMatrixWorld()
    midLanternSchool.mesh.updateMatrixWorld(true)
    mantaHolder.updateMatrixWorld(true)
    jellyGroup.updateMatrixWorld(true)
    sharkHolder.updateMatrixWorld(true)
    raycaster.setFromCamera(pointer, camera)
    const target = activeProject === 'shark' ? sharkHolder
      : activeProject === 'jellyfish' ? jellyGroup
        : activeProject === 'manta' ? mantaHolder
          : midLanternSchool.mesh
    return raycaster.intersectObject(target, true).length > 0
  }
  canvas.addEventListener('pointermove', (event) => {
    canvas.style.cursor = hitsMainCreature(event) ? 'pointer' : 'default'
  })
  let pointerDown = null
  canvas.addEventListener('pointerdown', (event) => {
    pointerDown = { x: event.clientX, y: event.clientY }
  })
  canvas.addEventListener('click', (event) => {
    if (pointerDown && Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) < 8
      && hitsMainCreature(event)) openProject()
    pointerDown = null
  })
  projectButton.addEventListener('click', openProject)
  document.querySelector('#project-close').addEventListener('click', () => projectDialog.close())

  canvas.style.cursor = 'default'
  canvas.style.touchAction = 'pan-y'
  canvas.addEventListener(
    'wheel',
    (event) => {
      scrollByDelta(event.deltaY)
      event.preventDefault()
    },
    { passive: false },
  )

  const clockStart = performance.now()
  function frame(now) {
    if (ticket !== generation) return
    tickScroll(now)
    const elapsed = (now - clockStart) / 1000
    const delta = Math.min((now - (frame.last || now)) / 1000, 0.05)
    frame.last = now
    timeUniform.value = elapsed

    const progress = scrollProgress()
    // Lenis eases the wheel; extra progress damp keeps creature motion silky
    smoothedProgress = damp(smoothedProgress, progress, delta, 5.6)
    const meters = depthMeters(smoothedProgress)
    const scrollTravel = Math.abs(progress - previousSwimProgress)
    const scrollSpeed = scrollTravel / Math.max(delta, 0.001)
    const targetActivity = smoothstep(0.0005, 0.012, scrollSpeed)
    const response = targetActivity > swimActivity ? 9 : 3
    swimActivity += (targetActivity - swimActivity) * (1 - Math.exp(-delta * response))
    previousSwimProgress = progress
    const diveT = clamp01((meters - DEPTH_START) / (MANTA_DEPTH - DEPTH_START))
    updateDepthLabel(smoothedProgress)

    // scroll ↓ → continuous descend through layers
    const focusY = metersToY(meters)
    const turtlePass = creaturePassFromMeters(meters, TURTLE_DEPTH)
    const lanternPass = creaturePassFromMeters(meters, BELUGA_DEPTH, BELUGA_SPAN)
    const mantaPass = creaturePassFromMeters(meters, MANTA_DEPTH, MANTA_SPAN)
    // 350 → rise into view → continue up past 500 → gone by ~560
    const jellyPass = smoothstep(JELLY_START, JELLY_EXIT, meters)
    const sharkRise = smoothstep(SHARK_PREP, SHARK_START + 20, meters)
    const sharkPass = smoothstep(SHARK_START, SHARK_END, meters)
    const halfW = (distance - 0.4) * tanHalf * camera.aspect + 1.6

    // Opaque terrain stays in the distance; forward travel and fog reveal its volume.
    const seabedPrep = meters >= SEABED_PREP
    const seabedMode = meters >= SEABED_VISIBLE
    const seabedApproach = smoothstep(SEABED_SHOW, SEABED_VISIBLE, meters)
    const seabedLook = smoothstep(SEABED_SHOW, 660, meters)
    // faint light while jelly is up (background read), full light on approach
    const seabedReveal = Math.max(
      smoothstep(SEABED_PREP, 520, meters) * 0.45,
      smoothstep(SEABED_SHOW, 650, meters),
    )
    seabed.group.visible = seabedPrep
    if (seabedPrep) {
      seabed.key.intensity = lerp(0, 3.4, seabedReveal)
      if (seabed.fill) seabed.fill.intensity = lerp(0, 1.15, seabedReveal)
      if (seabed.bounce) seabed.bounce.intensity = lerp(0, 0.7, seabedReveal)
      if (seabed.ambient) seabed.ambient.intensity = lerp(0, 0.85, seabedReveal)
      if (seabed.pool) seabed.pool.intensity = lerp(0, 2.2, seabedReveal)
    }
    if (seabedMode && !seabedLookArmed) {
      seabed.applyAbyssLook(scene, renderer)
      seabedLookArmed = true
    } else if (!seabedMode) {
      seabedLookArmed = false
    }

    // sea color: emerald → ocean → cobalt → abyss → sand-floor night
    if (seabedMode) {
      fogNow.copy(colorSeabed)
    } else if (meters <= TURTLE_DEPTH) {
      fogNow.copy(colorA).lerp(colorB, smoothstep(SHALLOW_DEPTH, TURTLE_DEPTH, meters))
    } else if (meters <= TRANSITION_DEPTH) {
      fogNow.copy(colorB).lerp(colorC, smoothstep(TURTLE_DEPTH, TRANSITION_DEPTH, meters))
    } else if (meters <= 400) {
      fogNow.copy(colorC).lerp(colorD, smoothstep(TRANSITION_DEPTH, 400, meters))
    } else if (meters <= JELLY_DEPTH) {
      fogNow.copy(colorD).lerp(colorE, smoothstep(400, JELLY_DEPTH, meters))
    } else {
      fogNow.copy(colorE).lerp(colorSeabed, smoothstep(JELLY_DEPTH, SEABED_VISIBLE, meters))
    }
    const deepLift = smoothstep(TRANSITION_DEPTH, MANTA_DEPTH, meters)
    // keep ~400m lit; push true abyss dark toward 450–500 for jelly glow
    const abyssT = smoothstep(430, JELLY_DEPTH, meters)
    if (scene.fog) {
      scene.fog.color.copy(fogNow)
      scene.fog.density = lerp(
        lerp(0.013, 0.022, diveT) - deepLift * 0.004 + abyssT * 0.007,
        seabed.fogDensity ?? 0.0145,
        seabedApproach,
      )
    }
    if (scene.background?.isColor) scene.background.copy(fogNow)
    renderer.setClearColor(fogNow, 1)

    // sunlight fades gradually; hard dimming only in the last stretch
    const sun = Math.max(0, 1 - diveT * 0.7 + deepLift * 0.12 - abyssT * 0.55)
    hemi.intensity = lerp(sunHemiBase * Math.max(0.08, lerp(1, 0.34, diveT) + deepLift * 0.1 - abyssT * 0.16), 0.45, seabedApproach)
    key.intensity = lerp(sunKeyBase * sun, 0.18, seabedApproach)
    fill.intensity = lerp(sunFillBase * Math.max(0.08, lerp(1, 0.4, diveT) - abyssT * 0.2), 0.14, seabedApproach)
    rim.intensity = lerp(sunRimBase * Math.max(0.05, lerp(1, 0.24, diveT) - abyssT * 0.12), 0.1, seabedApproach)
    renderer.toneMappingExposure = lerp(Math.max(0.55, lerp(1.28, 0.88, diveT) - abyssT * 0.16), 1.2, seabedApproach)
    godRays.setFade(lerp(
      lerp(1, 0.08, smoothstep(SHALLOW_DEPTH, TRANSITION_DEPTH, meters)) * (1 - abyssT * 0.85),
      0.2, seabedApproach,
    ))

    bgTop.copy(fogNow).offsetHSL(0, 0, lerp(0.06, -0.01, abyssT))
    bgMid.copy(fogNow)
    bgBot.copy(fogNow).offsetHSL(0, 0.02, lerp(-0.06, -0.1, abyssT))
    document.body.style.background = `linear-gradient(180deg, ${bgTop.getStyle()} 0%, ${bgMid.getStyle()} 55%, ${bgBot.getStyle()} 100%)`

    if (seabedMode) {
      godRays.group.position.set(camera.position.x - 6, camera.position.y + 10, camera.position.z - 8)
      godRays.group.scale.set(2.4, 2.8, 2.4)
    } else {
      godRays.group.position.set(0, focusY, 0)
      godRays.group.scale.set(1, 1, 1)
    }
    key.target.position.set(0, focusY - 1.2, 0)
    key.target.updateMatrixWorld()
    fill.target.position.set(0, focusY, 0)
    fill.target.updateMatrixWorld()

    bubbles.update(delta)

    // layered ambient fish — skip far layers to cut CPU
    for (let fi = 0; fi < fish.length; fi += 1) {
      const swimmer = fish[fi]
      const spec = swimmer.userData.spec
      const tropical = spec.url.includes('blue_tang') || spec.url.includes('butterflyfish')
      const layerVis = spec.midwater
        ? smoothstep(15, 25, meters)
          * (1 - smoothstep(35, 90, spec.layer - meters))
          * (1 - smoothstep(25, 65, meters - spec.layer))
        : layerVisibility(focusY, spec.layerY)
      const speciesVisibility = tropical
        ? 1 - smoothstep(90, 110, meters)
        : spec.deepwater ? smoothstep(235, SCHOOL_DEPTH, meters) : 1
      if (layerVis * speciesVisibility < 0.02 && (swimmer.userData.opacity ?? 0) < 0.02) {
        swimmer.visible = false
        continue
      }
      const path = spec.scattered
        ? scatteredCruise(spec, elapsed)
        : cruise(spec.heading, spec.phase + elapsed * spec.speed, spec.lane)
      const edge = edgeFade(path.x, path.z)
      const targetOpacity = layerVis * edge * speciesVisibility
      const prev = swimmer.userData.opacity ?? 0
      const opacity = prev + (targetOpacity - prev) * Math.min(1, delta * 2.6)
      swimmer.userData.opacity = opacity
      swimmer.visible = opacity > 0.02
      if (!swimmer.visible) continue
      const yMix = spec.midwater || spec.deepwater ? spec.layerY : lerp(spec.layerY, focusY, 0.18)
      swimmer.position.set(
        path.x,
        yMix + spec.y + Math.sin(elapsed * 0.28 + spec.phase) * 0.2,
        path.z,
      )
      swimmer.rotation.set(
        Math.sin(elapsed * 0.35 + spec.phase) * 0.07,
        path.yaw,
        Math.sin(elapsed * 0.7 + spec.phase) * 0.08,
      )
      fadeModel(swimmer, opacity)
    }

    // sardine schools — only update near their depth band
    const sardinesNear = meters > 220 && meters < 420
    sardines.mesh.visible = sardinesNear
    if (sardinesNear) {
      for (let li = 0; li < sardines.leaders.length; li += 1) {
        const leader = sardines.leaders[li]
        leader.x = leader.homeX + Math.sin(elapsed * 0.12 + leader.id * 2) * 2.2
        leader.z = leader.homeZ + Math.sin(elapsed * 0.1 + leader.id) * 0.25
        leader.bob = Math.sin(elapsed * 0.25 + leader.id) * 0.12
      }
      for (let index = 0; index < sardines.seeds.length; index += 1) {
        const seed = sardines.seeds[index]
        const leader = sardines.leaders[seed.schoolId]
        const swirl = elapsed * seed.swirl + seed.phase
        const lx = seed.lx + Math.sin(swirl) * 0.12
        const ly = seed.ly + Math.cos(swirl * 1.3) * 0.08
        const lz = seed.lz + Math.sin(swirl * 0.85 + 1.2) * 0.1
        const cosH = Math.cos(leader.heading)
        const sinH = Math.sin(leader.heading)
        const sx = leader.x + lx * cosH - lz * sinH
        const sz = leader.z + lx * sinH + lz * cosH
        const layerVis = layerVisibility(focusY, leader.layerY)
        const edge = edgeFade(sx, sz)
        const targetOpacity = layerVis * Math.max(edge, 0.35) * 0.65
        const opacity = sardines.fades[index]
          + (targetOpacity - sardines.fades[index]) * (1 - Math.exp(-delta * 1.8))
        const yMix = lerp(leader.layerY, focusY, 0.18)
        dummy.position.set(sx, yMix + leader.y + leader.bob + ly, sz)
        dummy.scale.setScalar(seed.scale)
        const yaw = Math.PI / 2 - leader.heading + seed.lag
        dummy.rotation.set(
          Math.sin(elapsed * 0.7 + seed.phase) * 0.06,
          yaw,
          Math.sin(elapsed * 1.1 + seed.phase) * 0.08,
        )
        dummy.updateMatrix()
        sardines.mesh.setMatrixAt(index, dummy.matrix)
        sardines.fades[index] = opacity
      }
      sardines.mesh.instanceMatrix.needsUpdate = true
      sardines.mesh.geometry.attributes.instanceFade.needsUpdate = true
    }

    projectButton.hidden = true

    // light X glide only — pass stays on scroll so enter/exit don't lag weirdly
    lateral.lanternPass = damp(lateral.lanternPass, lanternPass, delta, LATERAL_RATE)
    lateral.jellyPass = damp(lateral.jellyPass, jellyPass, delta, LATERAL_RATE)
    lateral.sharkPass = damp(lateral.sharkPass, sharkPass, delta, LATERAL_RATE)

    // Turtle: left → right, world-locked at 100m (Lenis handles scroll smoothness)
    const turtleActive = turtlePass > 0.02 && turtlePass < 0.98
    turtleHolder.visible = turtleActive
    if (turtleActive) {
      const eight = turtlePass * Math.PI * 2
      const layerY = metersToY(TURTLE_DEPTH)
      const turtleXTarget = lerp(-halfW, halfW, turtlePass)
      if (!turtleHolder.userData.armed) {
        lateral.turtleX = turtleXTarget
        turtleHolder.userData.armed = true
      } else {
        lateral.turtleX = damp(lateral.turtleX, turtleXTarget, delta, 7.5)
      }
      turtleHolder.position.set(
        lateral.turtleX,
        layerY + 0.12 + Math.sin(eight) * 0.28,
        0.95 + Math.sin(eight * 2) * 0.12,
      )
      turtleHolder.rotation.set(Math.sin(eight) * 0.05, 0, Math.cos(eight) * 0.07)
      turtleMixer?.update(delta)
    } else {
      turtleHolder.userData.armed = false
    }

    // Round lanternfish bait-ball: right → left across 150–250m
    const lanternActive = lanternPass > 0.02 && lanternPass < 0.98
    const lanternLeader = midLanternSchool.leaders[0]
    const lanternXTarget = lerp(halfW + 1.6, -halfW - 1.6, lanternPass)
    if (!midLanternSchool.mesh.userData.armed && lanternActive) {
      lateral.lanternX = lanternXTarget
      midLanternSchool.mesh.userData.armed = true
    } else if (lanternActive) {
      lateral.lanternX = damp(lateral.lanternX, lanternXTarget, delta, 7.5)
    } else {
      midLanternSchool.mesh.userData.armed = false
    }
    const lanternLayerY = metersToY(BELUGA_DEPTH)
    midLanternSchool.mesh.visible = lanternActive
    if (lanternActive) {
      activeProject = 'lanternSchool'
      projectButton.hidden = lanternPass < 0.16 || lanternPass > 0.84
      projectButton.textContent = '샛비늘치 떼 · Project 02 보기'
      lanternLeader.x = lateral.lanternX + Math.sin(elapsed * 0.35) * 0.15
      lanternLeader.y = Math.sin(elapsed * 0.42) * 0.08
      lanternLeader.layerY = lanternLayerY + lerp(0.2, -0.15, lanternPass)
      lanternLeader.z = -1.05 + Math.sin(lanternPass * Math.PI) * 0.35
      midLanternSchool.seeds.forEach((seed, index) => {
        const swirl = elapsed * seed.swirl + seed.phase
        const visibility = smoothstep(0.02, 0.12, lanternPass)
          * (1 - smoothstep(0.88, 0.98, lanternPass))
        midLanternSchool.fades[index] += (visibility - midLanternSchool.fades[index]) * (1 - Math.exp(-delta * 3))
        dummy.position.set(
          lanternLeader.x + seed.lx * 0.92 + Math.sin(swirl) * 0.08,
          lanternLeader.layerY + lanternLeader.y + seed.ly * 0.92 + Math.sin(swirl * 1.2) * 0.05,
          lanternLeader.z + seed.lz * 0.92 + Math.cos(swirl * 0.9) * 0.06,
        )
        dummy.rotation.set(
          Math.sin(elapsed * 0.7 + seed.phase) * 0.08,
          -Math.PI / 2 + seed.lag + Math.sin(swirl) * 0.12,
          Math.sin(elapsed * 1.1 + seed.phase) * 0.1,
        )
        dummy.scale.setScalar(seed.scale)
        dummy.updateMatrix()
        midLanternSchool.mesh.setMatrixAt(index, dummy.matrix)
      })
      midLanternSchool.mesh.instanceMatrix.needsUpdate = true
      midLanternSchool.mesh.geometry.attributes.instanceFade.needsUpdate = true
    } else if (!mantaHolder.visible && !jellyGroup.visible && !sharkHolder.visible) {
      canvas.style.cursor = 'default'
    }

    // Manta: appear → exit 전 구간에서 부드럽게 한 바퀴
    const mantaExit = smoothstep(0.86, 0.99, mantaPass)
    mantaHolder.visible = mantaPass > 0.02 && mantaPass < 0.995
    if (mantaHolder.visible) {
      const mantaLayerY = metersToY(MANTA_DEPTH)
      const mantaTravel = mantaPass
      const mantaXTarget = lerp(-halfW - 0.8, halfW + 2.2, mantaTravel)
      if (!mantaHolder.userData.armed) {
        lateral.mantaX = mantaXTarget
        lateral.mantaRoll = 0
        mantaHolder.userData.armed = true
      } else {
        lateral.mantaX = damp(lateral.mantaX, mantaXTarget, delta, 9)
      }
      const rollT = smoothstep(0.02, 0.98, mantaPass)
      lateral.mantaRoll = damp(lateral.mantaRoll, rollT * Math.PI * 2, delta, 10)
      const bank = Math.sin(mantaTravel * Math.PI) * 0.04
      const lift = Math.sin(rollT * Math.PI) * 0.12
      mantaHolder.position.set(
        lateral.mantaX,
        mantaLayerY + 0.12 + Math.sin(elapsed * 0.5) * 0.06 + lift,
        -0.85 + Math.sin(mantaTravel * Math.PI) * 0.16,
      )
      mantaHolder.rotation.set(
        Math.sin(elapsed * 0.4) * 0.02 - Math.sin(rollT * Math.PI) * 0.08,
        Math.PI / 2 + Math.sin(elapsed * 0.28) * 0.015,
        bank,
      )
      mantaRoll.rotation.z = lateral.mantaRoll
      mantaRoll.rotation.x = Math.sin(elapsed * 0.45) * 0.025
      const mantaOpacity = smoothstep(0.02, 0.12, mantaPass) * (1 - mantaExit)
      fadeModel(mantaHolder, mantaOpacity)
      if (mantaOpacity < 0.04) mantaHolder.visible = false
      activeProject = 'manta'
      projectButton.hidden = mantaPass < 0.18 || mantaOpacity < 0.25
      projectButton.textContent = '대왕쥐가오리 · Project 03 보기'
    } else {
      mantaHolder.userData.armed = false
      lateral.mantaRoll = 0
    }

    // Jellyfish: world-rise from below, drift past the lens, exit upward & fade
    const jellyPresence = smoothstep(0.02, 0.14, lateral.jellyPass)
      * (1 - smoothstep(0.72, 0.96, lateral.jellyPass))
    jellyGroup.visible = jellyPresence > 0.02
    // start rising from the 400m layer, then climb past the lens
    const jellyYTarget = lerp(
      metersToY(400) - 1.5,
      metersToY(340) + 2.8,
      lateral.jellyPass,
    )
    lateral.jellyY = damp(lateral.jellyY, jellyYTarget, delta, LATERAL_RATE)
    jellyGroup.position.set(
      Math.sin(elapsed * 0.07) * 0.06,
      lateral.jellyY,
      0.55,
    )
    if (jellyGroup.visible) {
      jellyfish.forEach(({
        holder, materials, glow, auraInner, auraOuter, auraInnerMesh, phase,
      }, index) => {
        const pulse = Math.sin(elapsed * 0.85 + phase)
        const breath = 0.5 + 0.5 * pulse
        const rise = clamp01(lateral.jellyPass * 1.18 - index * 0.12)
        holder.position.x = [-1.0, 0.05, 1.05][index]
        holder.position.y = (index - 1) * 0.28 + pulse * 0.05 + lerp(-0.55, 0.55, rise)
        holder.position.z = 0.05 - index * 0.18
        holder.scale.set(1 + pulse * 0.03, 1 - pulse * 0.04, 1 + pulse * 0.03)
        holder.rotation.z = Math.sin(elapsed * 0.35 + phase) * 0.05
        materials.forEach((material) => {
          material.emissiveIntensity = (0.25 + breath * 0.35) * jellyPresence
          material.opacity = lerp(0.8, 0.4, breath) * Math.max(jellyPresence, 0.001)
        })
        auraInner.value = (0.14 + breath * 0.1) * jellyPresence
        auraOuter.value = auraInner.value
        auraInnerMesh.scale.setScalar(1.2 + breath * 0.22)
        glow.intensity = (0.28 + breath * 0.32) * jellyPresence
      })
      if (lateral.jellyPass > 0.18 && lateral.jellyPass < 0.78 && lateral.sharkPass < 0.08) {
        activeProject = 'jellyfish'
        projectButton.hidden = lateral.jellyPass < 0.28 || lateral.jellyPass > 0.7
        projectButton.textContent = '발광 해파리 · Project 04 보기'
      }
    }

    // wreck: soft fade starts near jelly so it reads as distant background behind them
    const wreckTarget = smoothstep(400, 680, meters)
    lateral.wreckOpacity = damp(lateral.wreckOpacity, wreckTarget, delta, 1.6)
    seabed.setWreckOpacity?.(lateral.wreckOpacity)

    // Dogfish shark: waits below from 400m, enters at 500m, grand L→R swim
    const sharkLayerY = metersToY(SHARK_DEPTH)
    const sharkVisible = meters >= SHARK_PREP && lateral.sharkPass < 0.995
    sharkHolder.visible = sharkVisible
    let sharkOpacity = 0
    if (sharkVisible) {
      sharkSwimTime.value += delta * 1.25
      // pre-positioned below (near-invisible) until 500m, then reveal
      sharkOpacity = meters < SHARK_START
        ? 0.015
        : smoothstep(SHARK_START, SHARK_START + 22, meters) * (1 - smoothstep(0.86, 0.98, lateral.sharkPass))
      const sharkXTarget = lerp(-halfW - 2.4, halfW + 2.8, lateral.sharkPass)
      lateral.sharkX = damp(lateral.sharkX, sharkXTarget, delta, LATERAL_RATE)
      const sharkY = lerp(focusY - 3.4, sharkLayerY + 0.05, sharkRise)
        + Math.sin(elapsed * 0.35) * 0.06
      sharkHolder.position.set(
        lateral.sharkX,
        sharkY,
        -0.55 + Math.sin(lateral.sharkPass * Math.PI) * 0.2,
      )
      sharkHolder.rotation.set(
        Math.sin(elapsed * 0.28) * 0.03,
        sharkAlongX ? 0 : Math.PI / 2,
        Math.sin(elapsed * 0.22) * 0.025,
      )
      fadeModel(sharkHolder, sharkOpacity)
      if (sharkOpacity >= 0.2) {
        activeProject = 'shark'
        projectButton.hidden = lateral.sharkPass < 0.12 || lateral.sharkPass > 0.82
        projectButton.textContent = '가시상어 · Project 05 보기'
      }
    }

    // Lanternfish escorts — only while shark is on screen
    const escortsOn = sharkVisible && sharkOpacity > 0.04
    sharkEscorts.mesh.visible = escortsOn
    if (escortsOn) {
      const escortLeader = sharkEscorts.leaders[0]
      escortLeader.x = sharkHolder.position.x
      escortLeader.y = 0.15 + Math.sin(elapsed * 0.4) * 0.08
      escortLeader.layerY = sharkHolder.position.y
      escortLeader.z = sharkHolder.position.z - 0.35
      for (let index = 0; index < sharkEscorts.seeds.length; index += 1) {
        const seed = sharkEscorts.seeds[index]
        const escortShow = sharkOpacity * smoothstep(SHARK_START, SHARK_START + 30, meters)
        sharkEscorts.fades[index] += (escortShow * 0.85 - sharkEscorts.fades[index]) * (1 - Math.exp(-delta * 2.4))
        const orbit = elapsed * 0.55 + seed.phase
        dummy.position.set(
          escortLeader.x + seed.lx + Math.sin(orbit) * 0.35,
          escortLeader.layerY + escortLeader.y + seed.ly + Math.sin(orbit * 1.3) * 0.08,
          escortLeader.z + seed.lz + Math.cos(orbit * 0.9) * 0.25,
        )
        dummy.rotation.set(0, Math.PI / 2 + Math.sin(orbit) * 0.25, 0)
        dummy.scale.setScalar(seed.scale)
        dummy.updateMatrix()
        sharkEscorts.mesh.setMatrixAt(index, dummy.matrix)
      }
      sharkEscorts.mesh.instanceMatrix.needsUpdate = true
      sharkEscorts.mesh.geometry.attributes.instanceFade.needsUpdate = true
    }

    const abyssNear = meters > 320 && meters < 540
    abyssSchool.mesh.visible = abyssNear
    if (abyssNear) {
      for (let index = 0; index < abyssSchool.seeds.length; index += 1) {
        const seed = abyssSchool.seeds[index]
        const leader = abyssSchool.leaders[seed.schoolId]
        const visibility = smoothstep(350, 390, meters) * layerVisibility(focusY, leader.layerY)
        abyssSchool.fades[index] += (visibility * 0.75 - abyssSchool.fades[index]) * (1 - Math.exp(-delta * 2))
        const direction = seed.schoolId === 0 ? -1 : 1
        dummy.position.set(
          leader.x + Math.sin(elapsed * 0.12) * 2 * direction + seed.lx,
          leader.layerY + leader.y + seed.ly + Math.sin(elapsed * 0.5 + seed.phase) * 0.025,
          leader.z + seed.lz,
        )
        dummy.rotation.set(0, direction * Math.PI / 2, 0)
        dummy.scale.setScalar(seed.scale)
        dummy.updateMatrix()
        abyssSchool.mesh.setMatrixAt(index, dummy.matrix)
      }
      abyssSchool.mesh.instanceMatrix.needsUpdate = true
      abyssSchool.mesh.geometry.attributes.instanceFade.needsUpdate = true
    }

    // Travel down and forward through the environment instead of fading it in place.
    const endFrame = seabed.getEndFrame()
    endFrame.cam.z += SEABED_OFFSET_Z
    endFrame.look.z += SEABED_OFFSET_Z
    if (seabedMode) {
      camPos.set(endFrame.cam.x, endFrame.cam.y, endFrame.cam.z)
      lookAt.set(endFrame.look.x, endFrame.look.y, endFrame.look.z)
      camera.position.copy(camPos)
      camera.lookAt(lookAt)
      camFollowY = metersToY(SEABED_VISIBLE)
    } else {
      const cappedFocusY = metersToY(Math.min(meters, SEABED_VISIBLE))
      camFollowY += (cappedFocusY - camFollowY) * Math.min(1, delta * 4.2)
      const cy = camFollowY
      const diveCamY = cy + lerp(0.1, 0.22, diveT)
      const diveLookY = cy - lerp(0.02, 0.2, diveT)
      camPos.set(
        lerp(0, endFrame.cam.x, seabedApproach),
        lerp(diveCamY, endFrame.cam.y, seabedApproach),
        lerp(distance, endFrame.cam.z, seabedApproach),
      )
      lookAt.set(
        lerp(0, endFrame.look.x, seabedLook),
        lerp(diveLookY, endFrame.look.y, seabedLook),
        lerp(0, endFrame.look.z, seabedLook),
      )
      camera.position.copy(camPos)
      camera.lookAt(lookAt)
    }

    // Follow the actual dolly into the wreck, not the old vertical dive axis.
    // Keep world-up so bubbles rise vertically even while the camera looks down.
    bubbles.points.position.copy(camera.position)
    plankton.points.position.copy(camera.position)
    if (seabed.group.visible) seabed.update(elapsed, camera.position)
    renderer.render(scene, camera)
    frameId = requestAnimationFrame(frame)
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
    sizeScale.value = window.innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360))
  })

  // Keep the loading overlay until an actual frame exists, not just loaded models.
  assertLive()
  await new Promise((resolve, reject) => {
    frameId = requestAnimationFrame((now) => {
      try {
        frame(now)
        resolve()
      } catch (error) {
        reject(error)
      }
    })
  })
  assertLive()
  report(1, '준비 완료')
  document.body.dataset.ready = 'true'
}
