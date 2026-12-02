import {
  ACESFilmicToneMapping,
  AdditiveBlending,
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
  Mesh,
  NormalBlending,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { loadModel, prepareMaterials } from '../loadModel.js'

let frameId = 0
let generation = 0
let rendererHandle = null
let controlsHandle = null

const RANGE = 18
const SARDINE_SCHOOLS = [
  { count: 9, x: -1.4, y: 0.35, z: -2.4, heading: 0.25, spread: [2.8, 0.7, 1.7], speed: 0.34, scale: 0.56 },
  { count: 8, x: 1.6, y: -0.95, z: 2.6, heading: 2.35, spread: [2.4, 0.65, 1.8], speed: 0.26, scale: 0.5 },
  { count: 7, x: -2.2, y: 1.45, z: 1.3, heading: -1.2, spread: [2.2, 0.55, 1.5], speed: 0.4, scale: 0.44 },
  { count: 7, x: 2.8, y: -1.65, z: -3.6, heading: 1.45, spread: [2.6, 0.75, 1.6], speed: 0.22, scale: 0.62 },
  { count: 6, x: -3.2, y: 0.45, z: 3.3, heading: -2.55, spread: [2.2, 0.6, 1.4], speed: 0.3, scale: 0.4 },
  { count: 7, x: 3.5, y: 0.45, z: 0.2, heading: -0.5, spread: [1.8, 0.7, 1.6], speed: 0.3, scale: 0.48 },
  { count: 7, x: -3.6, y: -0.35, z: -0.3, heading: 1.15, spread: [1.8, 0.65, 1.5], speed: 0.28, scale: 0.46 },
  { count: 6, x: 2.4, y: 1.25, z: 1.1, heading: 2.8, spread: [1.6, 0.5, 1.3], speed: 0.24, scale: 0.4 },
  { count: 6, x: -2.6, y: -1.15, z: 0.9, heading: -2.05, spread: [1.7, 0.55, 1.4], speed: 0.34, scale: 0.42 },
  { count: 5, x: 4.4, y: -0.7, z: -1.3, heading: 0.7, spread: [2.0, 0.6, 1.4], speed: 0.22, scale: 0.38 },
  { count: 5, x: -4.2, y: 0.85, z: 1.5, heading: -1.6, spread: [2.0, 0.55, 1.3], speed: 0.26, scale: 0.36 },
]
const GRAY_WANDERERS = [
  { count: 1, x: 1.1, y: 0.85, z: -0.8, heading: 0.95, speed: 0.2, scale: 0.5, spread: [0.1, 0.06, 0.1] },
  { count: 1, x: -0.7, y: -0.45, z: 1.6, heading: -1.45, speed: 0.17, scale: 0.46, spread: [0.1, 0.06, 0.1] },
  { count: 2, x: 2.1, y: 1.55, z: -2.6, heading: 2.05, speed: 0.19, scale: 0.42, spread: [0.4, 0.18, 0.32] },
  { count: 1, x: -2.4, y: 0.15, z: -1.4, heading: -0.35, speed: 0.27, scale: 0.52, spread: [0.1, 0.06, 0.1] },
  { count: 1, x: 0.5, y: -1.25, z: 0.4, heading: 1.65, speed: 0.15, scale: 0.4, spread: [0.1, 0.06, 0.1] },
  { count: 2, x: -1.5, y: -0.85, z: 2.5, heading: -2.45, speed: 0.23, scale: 0.44, spread: [0.38, 0.16, 0.3] },
  { count: 1, x: 3.0, y: 0.05, z: 1.1, heading: 0.2, speed: 0.29, scale: 0.38, spread: [0.1, 0.06, 0.1] },
  { count: 1, x: -0.2, y: 1.75, z: -0.4, heading: 2.85, speed: 0.18, scale: 0.48, spread: [0.1, 0.06, 0.1] },
]
const COMPANIONS = [
  { url: '/new-models/blue_tang.glb', scale: 0.7, y: 1.25, lane: -3.4, heading: 0.45, speed: 0.38, phase: 1.2, amp: 0.08, tail: 4.2, min: -0.477, max: 0.474 },
  { url: '/new-models/blue_tang.glb', scale: 0.54, y: -1.45, lane: 2.8, heading: 2.7, speed: 0.3, phase: 8.1, amp: 0.08, tail: 4.2, min: -0.477, max: 0.474 },
  { url: '/new-models/blue_tang.glb', scale: 0.46, y: 0.15, lane: 4.8, heading: -1.35, speed: 0.44, phase: 12.6, amp: 0.07, tail: 4.2, min: -0.477, max: 0.474 },
  { url: '/new-models/blue_tang.glb', scale: 0.4, y: -0.35, lane: -5.4, heading: 1.85, speed: 0.26, phase: 5.4, amp: 0.07, tail: 4.2, min: -0.477, max: 0.474 },
  { url: '/new-models/butterflyfish.glb', scale: 0.36, y: 1.7, lane: 1.4, heading: -0.75, speed: 0.24, phase: 4.6, amp: 0.12, tail: 2.4, min: -0.951, max: 0.951 },
  { url: '/new-models/butterflyfish.glb', scale: 0.3, y: -1.85, lane: -2.2, heading: 2.15, speed: 0.22, phase: 16.2, amp: 0.12, tail: 2.4, min: -0.951, max: 0.951 },
  { url: '/new-models/butterflyfish.glb', scale: 0.28, y: 0.55, lane: 3.6, heading: 0.95, speed: 0.3, phase: 9.4, amp: 0.11, tail: 2.4, min: -0.951, max: 0.951 },
  { url: '/new-models/angelfish.glb', scale: 0.34, y: -0.15, lane: -4.2, heading: -2.25, speed: 0.2, phase: 6.8, amp: 0.05, tail: 1.8, min: -0.921, max: 0.921 },
  { url: '/new-models/angelfish.glb', scale: 0.26, y: 1.95, lane: 0.6, heading: 1.15, speed: 0.18, phase: 18.4, amp: 0.05, tail: 1.8, min: -0.921, max: 0.921 },
  { url: '/new-models/angelfish.glb', scale: 0.3, y: -1.15, lane: 5.4, heading: 3.05, speed: 0.22, phase: 3.2, amp: 0.05, tail: 1.8, min: -0.921, max: 0.921 },
  { url: '/new-models/blue_tang.glb', scale: 0.5, y: 0.35, lane: 3.3, heading: 1.55, speed: 0.32, phase: 2.2, amp: 0.08, tail: 4.2, min: -0.477, max: 0.474 },
  { url: '/new-models/butterflyfish.glb', scale: 0.32, y: -0.55, lane: -3.1, heading: -1.6, speed: 0.26, phase: 7.5, amp: 0.11, tail: 2.4, min: -0.951, max: 0.951 },
  { url: '/new-models/angelfish.glb', scale: 0.28, y: 0.9, lane: 2.6, heading: 4.7, speed: 0.2, phase: 11.1, amp: 0.05, tail: 1.8, min: -0.921, max: 0.921 },
  { url: '/new-models/butterflyfish.glb', scale: 0.4, y: 0.95, lane: 2.15, heading: 2.11, speed: 0.24, phase: 0.15, amp: 0.12, tail: 2.4, min: -0.951, max: 0.951 },
  { url: '/new-models/butterflyfish.glb', scale: 0.34, y: 1.22, lane: 2.45, heading: 2.11, speed: 0.24, phase: 0.55, amp: 0.12, tail: 2.4, min: -0.951, max: 0.951 },
  { url: '/new-models/butterflyfish.glb', scale: 0.32, y: 0.68, lane: 1.85, heading: 2.11, speed: 0.24, phase: -0.2, amp: 0.12, tail: 2.4, min: -0.951, max: 0.951 },
  { url: '/new-models/butterflyfish.glb', scale: 0.37, y: 1.05, lane: 2.6, heading: 2.11, speed: 0.24, phase: 0.85, amp: 0.12, tail: 2.4, min: -0.951, max: 0.951 },
]

const timeUniform = { value: 0 }

const tailGlsl = `
  float along = clamp((position.z - uMin) / max(uMax - uMin, 0.0001), 0.0, 1.0);
  float tail = smoothstep(0.42, 0.96, 1.0 - along);
  float wave = sin(uTime * uSpeed + PHASE + along * 2.6) * uAmp * tail;
  transformed.x += wave;
`

function bindTailMaterial(material, { phase = 0, speed, amp, min, max, instanced }) {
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
    const wave = tailGlsl.replace('PHASE', instanced ? 'instancePhase' : 'uPhase')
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
  material.customProgramCacheKey = () => `opening-tail-${instanced ? 'school' : phase}-${speed}-${amp}`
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
      instanced: false,
    }))
    child.frustumCulled = false
  })
}

function wrap(value) {
  const modulo = ((value + RANGE / 2) % RANGE + RANGE) % RANGE
  return modulo - RANGE / 2
}

function edgeFade(x, z) {
  const room = RANGE / 2 - Math.max(Math.abs(x), Math.abs(z))
  const t = Math.min(Math.max(room / 2.8, 0), 1)
  return t * t * (3 - 2 * t)
}

function fadeModel(root, amount) {
  root.traverse((child) => {
    if (!child.isMesh) return
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    materials.forEach((material) => {
      material.transparent = true
      material.opacity = amount
      material.depthWrite = amount > 0.92
    })
  })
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
  const count = 160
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
    const near = i < 48
    homeX[i] = (Math.random() - 0.5) * (near ? 3.2 : span * 2)
    homeZ[i] = near ? 1.4 + Math.random() * 2.4 : (Math.random() - 0.5) * span * 2
    positions[i * 3] = homeX[i]
    positions[i * 3 + 1] = low + Math.random() * (high - low)
    positions[i * 3 + 2] = homeZ[i]
    sizes[i] = near ? 0.028 + Math.random() * 0.02 : 0.018 + Math.random() * 0.016
    alphas[i] = near ? 0.28 + Math.random() * 0.18 : 0.18 + Math.random() * 0.16
    speed[i] = 0.07 + Math.random() * 0.08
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
        vAlpha = aAlpha;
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
        float alpha = (skin * 0.08 + rim * 0.42 + glint * 0.18) * vAlpha;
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
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: {
      uTime: timeUniform,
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
      varying vec2 vUv;
      void main() {
        float along = 1.0 - vUv.y;
        float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float fall = pow(along, 1.35);
        float shimmer = 0.82 + 0.18 * sin(uTime * 0.35 + vUv.y * 7.0 + vUv.x * 3.0);
        float alpha = edge * fall * shimmer * 0.055;
        if (alpha < 0.004) discard;
        vec3 tint = mix(vec3(0.55, 0.82, 0.95), vec3(0.78, 0.94, 1.0), along);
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
  return group
}

function createPlankton(sizeScale) {
  const count = 520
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

function createSardines(gltf) {
  let source = null
  gltf.scene.traverse((child) => {
    if (child.isMesh) source = child
  })
  const geometry = source.geometry.clone()
  const groups = SARDINE_SCHOOLS.concat(GRAY_WANDERERS)
  const count = groups.reduce((sum, school) => sum + school.count, 0)
  const phases = new Float32Array(count)
  const seeds = []
  let cursor = 0
  groups.forEach((school) => {
    for (let i = 0; i < school.count; i += 1) {
      phases[cursor] = Math.random() * Math.PI * 2
      seeds.push({
        x: school.x,
        y: school.y,
        z: school.z,
        along: (Math.random() - 0.5) * school.spread[0],
        rise: (Math.random() - 0.5) * school.spread[1],
        aside: (Math.random() - 0.5) * school.spread[2],
        heading: school.heading,
        speed: school.speed,
        scale: school.scale * (0.84 + Math.random() * 0.32),
        phase: Math.random() * Math.PI * 2,
      })
      cursor += 1
    }
  })
  geometry.setAttribute('instancePhase', new InstancedBufferAttribute(phases, 1))
  const fades = new Float32Array(count).fill(1)
  const fadeAttr = new InstancedBufferAttribute(fades, 1)
  fadeAttr.setUsage(DynamicDrawUsage)
  geometry.setAttribute('instanceFade', fadeAttr)
  const material = source.material.clone()
  material.metalness = 0.74
  material.roughness = 0.26
  material.metalnessMap = null
  material.roughnessMap = null
  material.envMapIntensity = 1.4
  material.color = new Color('#d5e4ea')
  material.side = DoubleSide
  material.transparent = true
  material.depthWrite = false
  bindTailMaterial(material, {
    speed: 6.4,
    amp: 0.075,
    min: -0.477,
    max: 0.475,
    instanced: true,
  })
  const mesh = new InstancedMesh(geometry, material, count)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.castShadow = false
  mesh.receiveShadow = false
  return { mesh, seeds, fades }
}

const DEG = Math.PI / 180
const AXIS_X = new Vector3(1, 0, 0)
const AXIS_Z = new Vector3(0, 0, 1)
const SWING = new Quaternion()

function bindDiverPose(root) {
  const bones = new Map()
  root.traverse((object) => {
    if (object.isBone) bones.set(object.name, object)
    if (object.isMesh) object.frustumCulled = false
  })
  const rest = new Map()
  bones.forEach((bone) => rest.set(bone, bone.quaternion.clone()))
  const pose = (name, turns) => {
    const bone = bones.get(name)
    if (!bone) return
    bone.quaternion.copy(rest.get(bone))
    for (const [axis, angle] of turns) {
      SWING.setFromAxisAngle(axis, angle)
      bone.quaternion.multiply(SWING)
    }
  }
  return {
    update(time) {
      const kick = Math.sin(time * 2.6)
      const sway = Math.sin(time * 2.6 + 0.35) * 5 * DEG
      pose('mixamorigLeftArm', [[AXIS_Z, -35 * DEG + sway], [AXIS_X, 30 * DEG]])
      pose('mixamorigRightArm', [[AXIS_Z, 35 * DEG - sway], [AXIS_X, 30 * DEG]])
      pose('mixamorigLeftForeArm', [[AXIS_X, 38 * DEG + sway * 0.35]])
      pose('mixamorigRightForeArm', [[AXIS_X, 38 * DEG - sway * 0.35]])
      pose('mixamorigLeftHand', [[AXIS_X, sway * 0.3]])
      pose('mixamorigRightHand', [[AXIS_X, -sway * 0.3]])
      pose('mixamorigLeftUpLeg', [[AXIS_X, kick * 14 * DEG]])
      pose('mixamorigRightUpLeg', [[AXIS_X, -kick * 14 * DEG]])
      pose('mixamorigLeftLeg', [[AXIS_X, kick * 8 * DEG]])
      pose('mixamorigRightLeg', [[AXIS_X, -kick * 8 * DEG]])
      pose('mixamorigLeftFoot', [[AXIS_Z, -kick * 7 * DEG]])
      pose('mixamorigRightFoot', [[AXIS_Z, kick * 7 * DEG]])
      pose('mixamorigLeftToeBase', [[AXIS_Z, -kick * 9 * DEG]])
      pose('mixamorigRightToeBase', [[AXIS_Z, kick * 9 * DEG]])
    },
  }
}

export async function createExperience(canvas) {
  const ticket = ++generation
  cancelAnimationFrame(frameId)
  controlsHandle?.dispose()
  controlsHandle = null
  rendererHandle?.dispose()
  rendererHandle = null
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  rendererHandle = renderer
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.22
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  scene.background = null
  scene.fog = new FogExp2(0x6ec8f0, 0.016)

  const camera = new PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.08, 80)
  camera.position.set(0, 0.16, 3.42)

  scene.add(new HemisphereLight('#f5fcff', '#3aa8d0', 1.75))

  const key = new DirectionalLight('#f5fffd', 4.2)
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

  const dustMap = await new TextureLoader().loadAsync('/textures/BubbleSimple.png')
  dustMap.colorSpace = SRGBColorSpace

  const diverGltf = await loadModel('/new-models/scuba_diver.glb')
  const diver = diverGltf.scene
  prepareMaterials(diver)
  const pose = bindDiverPose(diver)
  pose.update(0)
  const holder = new Group()
  holder.add(diver)
  diver.rotation.y = -Math.PI / 2
  diver.updateMatrixWorld(true)
  const diverSize = new Vector3()
  const diverCenter = new Vector3()
  const diverBox = new Box3().setFromObject(diver)
  diverBox.getSize(diverSize)
  diverBox.getCenter(diverCenter)
  const diverFit = 1.65 / Math.max(diverSize.y, 0.001)
  diver.scale.multiplyScalar(diverFit)
  diver.position.copy(diverCenter).multiplyScalar(-diverFit)
  scene.add(holder)

  const tanHalf = Math.tan((camera.fov * Math.PI) / 360)
  const distance = 1.7 * 0.78 / tanHalf
  camera.position.set(0, 0.06, distance)
  camera.lookAt(0, 0, 0)

  const sizeScale = { value: window.innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360)) }
  scene.add(createGodRays())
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
    bindTail(model, spec)
    const swimmer = new Group()
    swimmer.add(model)
    swimmer.scale.setScalar(spec.scale)
    swimmer.userData.spec = spec
    scene.add(swimmer)
    fish.push(swimmer)
  }

  const sardineGltf = await loadModel('/new-models/sardine.glb')
  prepareMaterials(sardineGltf.scene)
  const sardines = createSardines(sardineGltf)
  scene.add(sardines.mesh)
  const dummy = new Object3D()

  if (ticket !== generation) return

  document.body.dataset.ready = 'true'

  const depthLabel = document.querySelector('#depth-label')
  const updateDepthLabel = () => {
    if (!depthLabel || depthLabel.dataset.locked === '1') return
    const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1)
    const progress = Math.min(Math.max(window.scrollY / maxScroll, 0), 1)
    const meters = Math.round(100 + progress * 3900)
    depthLabel.textContent = `${meters}m`
  }
  updateDepthLabel()
  window.addEventListener('scroll', updateDepthLabel, { passive: true })

  const controls = new OrbitControls(camera, canvas)
  controlsHandle = controls
  controls.target.set(0, 0.02, 0)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.enablePan = false
  controls.enableZoom = false
  controls.autoRotate = true
  controls.autoRotateSpeed = 0.7
  controls.rotateSpeed = 0.7
  controls.minPolarAngle = Math.PI / 2 - 0.42
  controls.maxPolarAngle = Math.PI / 2 + 0.36
  controls.update()

  const clockStart = performance.now()
  function frame(now) {
    if (ticket !== generation) return
    const elapsed = (now - clockStart) / 1000
    const delta = Math.min((now - (frame.last || now)) / 1000, 0.05)
    frame.last = now
    timeUniform.value = elapsed
    pose.update(elapsed)
    holder.position.y = Math.sin(elapsed * 0.5) * 0.055
    holder.rotation.z = 18 * Math.PI / 180
    bubbles.update(delta)
    fish.forEach((swimmer) => {
      const spec = swimmer.userData.spec
      const path = cruise(spec.heading, spec.phase + elapsed * spec.speed, spec.lane)
      swimmer.position.set(
        path.x,
        spec.y + Math.sin(elapsed * 0.28 + spec.phase) * 0.24,
        path.z,
      )
      swimmer.rotation.set(
        Math.sin(elapsed * 0.35 + spec.phase) * 0.07,
        path.yaw,
        Math.sin(elapsed * 0.7 + spec.phase) * 0.08,
      )
      fadeModel(swimmer, edgeFade(path.x, path.z))
    })
    sardines.seeds.forEach((seed, index) => {
      const path = cruise(seed.heading, elapsed * seed.speed, 0)
      const side = seed.heading + Math.PI / 2
      dummy.position.set(
        wrap(seed.x + path.x + Math.cos(seed.heading) * seed.along + Math.cos(side) * seed.aside),
        seed.y + seed.rise + Math.sin(elapsed * 0.45 + seed.phase) * 0.16,
        wrap(seed.z + path.z + Math.sin(seed.heading) * seed.along + Math.sin(side) * seed.aside),
      )
      dummy.scale.setScalar(seed.scale)
      dummy.rotation.set(
        Math.sin(elapsed * 0.5 + seed.phase) * 0.05,
        path.yaw,
        Math.sin(elapsed * 0.9 + seed.phase) * 0.07,
      )
      dummy.updateMatrix()
      sardines.mesh.setMatrixAt(index, dummy.matrix)
      sardines.fades[index] = edgeFade(dummy.position.x, dummy.position.z)
    })
    sardines.mesh.instanceMatrix.needsUpdate = true
    sardines.mesh.geometry.attributes.instanceFade.needsUpdate = true
    controls.update()
    renderer.render(scene, camera)
    frameId = requestAnimationFrame(frame)
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
    sizeScale.value = window.innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360))
  })

  frameId = requestAnimationFrame(frame)
}
