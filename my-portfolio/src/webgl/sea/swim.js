import { Group } from 'three'
import { loadModel, prepareMaterials } from '../loadModel.js'

const timeUniform = { value: 0 }

function smoothstep(edge0, edge1, value) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function jellyContract(time, speed) {
  const t = ((time * speed) / (Math.PI * 2)) % 1
  const closeEnd = 0.3
  if (t < closeEnd) return smoothstep(0, closeEnd, t)
  return 1 - smoothstep(closeEnd, 1, t)
}

const tailGlsl = (axis, lateral) => `
  float along = clamp((position.${axis} - uMin) / max(uMax - uMin, 0.0001), 0.0, 1.0);
  float tail = pow(1.0 - along, 1.75);
  float wave = sin(uTime * uSpeed + along * 7.2) * uAmp * tail;
  transformed.${lateral} += wave;
  transformed.y += wave * 0.18;
`

const fishTailGlsl = (axis, lateral, phase) => `
  float along = clamp((position.${axis} - uMin) / max(uMax - uMin, 0.0001), 0.0, 1.0);
  float tail = smoothstep(0.38, 0.96, 1.0 - along);
  float wave = sin(uTime * uSpeed + ${phase.toFixed(3)} + along * 2.8) * uAmp * tail;
  transformed.${lateral} += wave;
`

const seaweedGlsl = `
  float height = clamp((position.y - uMin) / max(uMax - uMin, 0.0001), 0.0, 1.0);
  float tip = smoothstep(0.06, 1.0, height);
  tip *= tip;
  float sway = sin(uTime * uSpeed + position.x * 1.4 + height * 2.0) * uAmp * tip;
  float swayZ = cos(uTime * uSpeed * 0.8 + position.z * 1.2 + height * 1.6) * uAmp * tip;
  transformed.x += sway;
  transformed.z += swayZ * 0.7;
`

const flapGlsl = `
  float wing = smoothstep(0.14, 0.96, abs(position.x) / max(uMax, 0.0001));
  float flap = sin(uTime * uSpeed - abs(position.x) * 2.6);
  transformed.y += flap * uAmp * wing;
`

const whaleGlsl = `
  float lower = smoothstep(-0.04, -0.20, position.y) * (1.0 - smoothstep(-0.22, 0.02, position.z));
  lower *= smoothstep(-0.70, -0.46, position.x);
  float upper = smoothstep(0.18, 0.34, position.y) * smoothstep(0.32, 0.52, position.z);
  upper *= 1.0 - smoothstep(0.34, 0.50, position.x);
  float fins = clamp(lower + upper, 0.0, 1.0);

  float finStroke = sin(uTime * 0.42);
  float sL = sin(finStroke * 0.07 * lower);
  float cL = cos(finStroke * 0.07 * lower);
  float dy = transformed.y + 0.16;
  float dz = transformed.z + 0.22;
  transformed.y = -0.16 + dy * cL - dz * sL;
  transformed.z = -0.22 + dy * sL + dz * cL;

  float sU = sin(finStroke * 0.06 * upper);
  float cU = cos(finStroke * 0.06 * upper);
  dy = transformed.y - 0.22;
  dz = transformed.z - 0.38;
  transformed.y = 0.22 + dy * cU - dz * sU;
  transformed.z = 0.38 + dy * sU + dz * cU;

  float along = clamp((-0.08 - position.x) / 0.52, 0.0, 1.0);
  float fluke = smoothstep(-0.55, -0.70, position.x);
  float stroke = sin(uTime * uSpeed - along * 0.55);
  float lift = stroke * uAmp * mix(along, 1.0, fluke) * (1.0 - fins);
  transformed.y += lift;
`

const turtleGlsl = `
  float side = sign(position.x);
  float front = smoothstep(0.10, 0.28, position.z);
  float reach = smoothstep(0.22, 0.40, abs(position.x));
  float flipper = front * reach;
  float rear = (1.0 - smoothstep(-0.30, -0.08, position.z)) * smoothstep(0.18, 0.34, abs(position.x));

  float cycle = uTime * uSpeed;
  float eight = sin(cycle * 2.0);
  float lift = cos(cycle) * uAmp;
  float sweep = eight * uAmp * 0.52 - max(-eight, 0.0) * uAmp * 0.28;
  float twist = -eight * uAmp * 0.55;
  float rearLift = sin(cycle - 0.8) * 0.05;
  float rearSweep = sin(cycle * 2.0 - 1.1) * 0.07;

  float aLift = (lift * flipper + rearLift * rear) * side;
  float aSweep = -(sweep * flipper + rearSweep * rear) * side;
  float aTwist = twist * flipper;

  vec3 pivot = mix(vec3(0.27 * side, -0.03, -0.37), vec3(0.20 * side, 0.09, 0.39), step(0.001, flipper));
  vec3 p = position - pivot;

  float ct = cos(aTwist);
  float st = sin(aTwist);
  float ty = p.y * ct - p.z * st;
  float tz = p.y * st + p.z * ct;
  p.y = ty;
  p.z = tz;

  float cs = cos(aSweep);
  float ss = sin(aSweep);
  float sx = p.x * cs + p.z * ss;
  float sz = -p.x * ss + p.z * cs;
  p.x = sx;
  p.z = sz;

  float cl = cos(aLift);
  float sl = sin(aLift);
  float lx = p.x * cl - p.y * sl;
  float ly = p.x * sl + p.y * cl;
  p.x = lx;
  p.y = ly;

  transformed = p + pivot;
`

const jellyGlsl = `
  float height = clamp((position.y - uMin) / max(uMax - uMin, 0.0001), 0.0, 1.0);
  float bell = smoothstep(0.42, 0.70, height);
  float radius = length(position.xz);
  float rim = smoothstep(0.12, 0.42, radius);
  float margin = bell * rim;
  float pinch = uContract * 0.32 * margin;
  transformed.x -= position.x * pinch;
  transformed.z -= position.z * pinch;
  transformed.y -= uContract * margin * 0.04;

  float tentacle = 1.0 - smoothstep(0.30, 0.48, height);
  float tip = tentacle * tentacle;
  float wave = sin(uTime * 0.8 + position.y * 6.5);
  float waveZ = cos(uTime * 0.55 + position.y * 5.0);
  transformed.x += wave * uAmp * tip;
  transformed.z += waveZ * uAmp * 0.85 * tip;
`

const moonJellyGlsl = `
  float height = clamp((position.y - uMin) / max(uMax - uMin, 0.0001), 0.0, 1.0);
  float bell = smoothstep(0.46, 0.78, height);
  float radius = length(position.xz);
  float rim = smoothstep(0.04, 0.20, radius);
  float margin = bell * rim;
  float pinch = uContract * 0.22 * margin;
  transformed.x -= position.x * pinch;
  transformed.z -= position.z * pinch;
  transformed.y -= uContract * margin * 0.012;

  float tentacle = 1.0 - smoothstep(0.28, 0.46, height);
  float tip = tentacle * tentacle;
  float wave = sin(uTime * 0.7 + position.y * 8.0);
  float waveZ = cos(uTime * 0.5 + position.y * 6.0);
  transformed.x += wave * uAmp * tip;
  transformed.z += waveZ * uAmp * 0.8 * tip;
`

function bindSwim(root, spec) {
  const { glsl, key, amp, speed, min, max, pulse } = spec
  const ampUniform = { value: amp }
  const speedUniform = { value: speed }
  const minUniform = { value: min }
  const maxUniform = { value: max }
  const contract = pulse ? { value: 0 } : null
  if (contract) spec.contract = contract

  root.traverse((child) => {
    if (!child.isMesh) return
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    materials.forEach((material) => {
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = timeUniform
        shader.uniforms.uAmp = ampUniform
        shader.uniforms.uSpeed = speedUniform
        shader.uniforms.uMin = minUniform
        shader.uniforms.uMax = maxUniform
        if (pulse) shader.uniforms.uContract = contract
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>
            uniform float uTime;
            uniform float uAmp;
            uniform float uSpeed;
            uniform float uMin;
            uniform float uMax;
            ${pulse ? 'uniform float uContract;' : ''}`)
          .replace('#include <skinning_vertex>', `#include <skinning_vertex>
            ${glsl}`)
      }
      material.customProgramCacheKey = () => key
    })
    child.frustumCulled = false
  })
}

const SWIMMERS = [
  {
    url: '/new-models/whale.glb',
    key: 'whale-fluke-firm',
    glsl: whaleGlsl,
    amp: 0.2,
    speed: 0.55,
    min: -0.952,
    max: 0.952,
    x: 0.6,
    y: -0.15,
    z: -15,
    scale: 4.8,
    turn: 0.7,
    drift: 0.55,
  },
  {
    url: '/new-models/angelfish.glb',
    key: 'tail-z',
    glsl: tailGlsl('z', 'x'),
    amp: 0.2,
    speed: 4.4,
    min: -0.921,
    max: 0.921,
    x: -1.8,
    y: 0.35,
    z: -6.2,
    scale: 1.35,
    turn: 1.05,
    drift: 0.35,
  },
  {
    url: '/new-models/turtle_rigged.glb',
    key: 'turtle-figure8',
    glsl: turtleGlsl,
    row: true,
    amp: 0.62,
    speed: 1.35,
    min: 0,
    max: 0.952,
    x: 2.1,
    y: -0.55,
    z: -8.4,
    scale: 1.9,
    turn: -0.35,
    drift: 0.28,
  },
  {
    url: '/new-models/manta_ray.glb',
    key: 'flap-manta',
    glsl: flapGlsl,
    amp: 0.16,
    speed: 1.7,
    min: 0,
    max: 0.952,
    x: -2.2,
    y: -1.05,
    z: -11,
    scale: 2.8,
    turn: 0.25,
    drift: 0.4,
  },
  {
    url: '/new-models/jellyfish.glb',
    key: 'jelly-pulse-rim',
    glsl: jellyGlsl,
    pulse: true,
    amp: 0.02,
    speed: 1.25,
    lift: 0.5,
    min: -0.952,
    max: 0.951,
    x: 1.5,
    y: 1.15,
    z: -7.2,
    scale: 1.45,
    turn: 0.2,
    drift: 0.06,
  },
  {
    url: '/new-models/sardine.glb',
    key: 'fish-sardine',
    glsl: fishTailGlsl('z', 'x', 0.4),
    amp: 0.06,
    speed: 7.2,
    min: -0.477,
    max: 0.475,
    x: -2.15,
    y: 1.45,
    z: -5.6,
    scale: 1.25,
    turn: -0.95,
    drift: 0,
    still: true,
    metal: true,
  },
  {
    url: '/new-models/butterflyfish.glb',
    key: 'fish-butterfly',
    glsl: fishTailGlsl('z', 'x', 1.7),
    amp: 0.16,
    speed: 2.6,
    min: -0.951,
    max: 0.951,
    x: -1.05,
    y: 1.42,
    z: -5.6,
    scale: 0.58,
    turn: -0.95,
    drift: 0,
    still: true,
  },
  {
    url: '/new-models/blue_tang.glb',
    key: 'fish-tang',
    glsl: fishTailGlsl('z', 'x', 2.8),
    amp: 0.1,
    speed: 4.5,
    min: -0.477,
    max: 0.474,
    x: 0.05,
    y: 1.42,
    z: -5.6,
    scale: 1.15,
    turn: -0.95,
    drift: 0,
    still: true,
  },
  {
    url: '/new-models/lanternfish.glb',
    key: 'fish-lantern',
    glsl: fishTailGlsl('z', 'x', 4.2),
    amp: 0.11,
    speed: 3.3,
    min: -0.48,
    max: 0.477,
    x: 1.15,
    y: 1.42,
    z: -5.6,
    scale: 1.05,
    turn: -0.95,
    drift: 0,
    still: true,
  },
  {
    url: '/new-models/jellyfish.glb',
    key: 'jelly-small',
    glsl: jellyGlsl,
    pulse: true,
    clone: true,
    amp: 0.016,
    speed: 0.95,
    lift: 0.18,
    min: -0.952,
    max: 0.951,
    x: 2.05,
    y: 1.72,
    z: -5.6,
    scale: 0.5,
    turn: 0.2,
    drift: 0,
  },
  {
    url: '/new-models/kelp.glb',
    key: 'seaweed-sway',
    glsl: seaweedGlsl,
    amp: 0.13,
    speed: 0.8,
    min: -0.952,
    max: 0.951,
    x: 2.15,
    y: 0.35,
    z: -5.8,
    scale: 0.42,
    turn: 0.35,
    drift: 0,
    still: true,
  },
  {
    url: '/new-models/Moon_Jellyfish_Low_Po.glb',
    key: 'jelly-moon',
    glsl: moonJellyGlsl,
    pulse: true,
    amp: 0.008,
    speed: 0.72,
    lift: 0.16,
    min: -0.275,
    max: 0.287,
    x: -0.45,
    y: 2.2,
    z: -5.5,
    scale: 1.6,
    turn: 0.2,
    drift: 0,
  },
]

function cloneModel(source) {
  const model = source.clone(true)
  model.traverse((child) => {
    if (!child.isMesh) return
    child.material = Array.isArray(child.material)
      ? child.material.map((material) => material.clone())
      : child.material.clone()
  })
  return model
}

function polishMetal(root) {
  root.traverse((child) => {
    if (!child.isMesh) return
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    materials.forEach((material) => {
      material.metalness = 0.72
      material.roughness = 0.24
      material.metalnessMap = null
      material.roughnessMap = null
    })
  })
}

export async function createSwimmers() {
  const group = new Group()
  group.name = 'swimmers'

  const loaded = await Promise.all(SWIMMERS.map(async (spec) => {
    const gltf = await loadModel(spec.url)
    const model = spec.clone ? cloneModel(gltf.scene) : gltf.scene
    prepareMaterials(model)
    if (spec.metal) polishMetal(model)
    bindSwim(model, spec)
    const holder = new Group()
    holder.add(model)
    holder.scale.setScalar(spec.scale)
    holder.position.set(spec.x, spec.y, spec.z)
    holder.rotation.y = spec.turn
    holder.userData.swim = spec
    group.add(holder)
    return holder
  }))

  return {
    group,
    update(time) {
      timeUniform.value = time
      loaded.forEach((holder, index) => {
        const spec = holder.userData.swim
        if (spec.pulse) {
          spec.contract.value = jellyContract(time, spec.speed)
          holder.position.x = spec.x + Math.sin(time * 0.15) * spec.drift
          holder.position.y = spec.y + spec.contract.value * spec.lift
          holder.rotation.z = 0
          return
        }
        if (spec.still) return
        if (spec.row) {
          const cycle = time * spec.speed
          const eight = Math.sin(cycle * 2)
          const descending = Math.max(0, Math.sin(cycle))
          const sweepingBack = Math.max(0, -eight)
          const power = descending * sweepingBack
          const surge = power * 0.34
          holder.position.x = spec.x + Math.sin(spec.turn) * surge
          holder.position.y = spec.y + power * 0.16
          holder.position.z = spec.z + Math.cos(spec.turn) * surge
          holder.rotation.x = -power * 0.05
          holder.rotation.z = 0
          return
        }
        const phase = index * 1.3
        holder.position.x = spec.x + Math.sin(time * 0.18 + phase) * spec.drift
        holder.position.y = spec.y + Math.sin(time * 0.27 + phase) * spec.drift * 0.35
        holder.rotation.z = Math.sin(time * 0.22 + phase) * 0.04
      })
    },
  }
}
