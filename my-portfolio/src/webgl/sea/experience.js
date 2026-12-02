import {
  ACESFilmicToneMapping,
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
  NormalBlending,
  Object3D,
  PerspectiveCamera,
  Points,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from 'three'
import { loadModel, prepareMaterials } from '../loadModel.js'

let frameId = 0
let generation = 0
let rendererHandle = null

const SPAN = 14
const SARDINE_BANDS = [
  { count: 15, y: 0.2, z: -1.55, spreadY: 0.9, spreadZ: 1.05, speed: 0.26, scale: 0.6, dir: 1 },
]
const COMPANIONS = [
  { url: '/new-models/blue_tang.glb', scale: 0.72, y: 0.9, z: -1.35, speed: 0.4, phase: 2.4, amp: 0.08, tail: 4.2, min: -0.477, max: 0.474 },
  { url: '/new-models/blue_tang.glb', scale: 0.58, y: -0.62, z: -2.15, speed: -0.32, phase: 8.1, amp: 0.08, tail: 4.2, min: -0.477, max: 0.474 },
  { url: '/new-models/blue_tang.glb', scale: 0.48, y: 0.28, z: -3.3, speed: 0.48, phase: 12.6, amp: 0.07, tail: 4.2, min: -0.477, max: 0.474 },
  { url: '/new-models/butterflyfish.glb', scale: 0.38, y: -0.2, z: -1.05, speed: -0.28, phase: 4.6, amp: 0.12, tail: 2.4, min: -0.951, max: 0.951 },
  { url: '/new-models/butterflyfish.glb', scale: 0.32, y: 1.08, z: -2.7, speed: 0.26, phase: 16.2, amp: 0.12, tail: 2.4, min: -0.951, max: 0.951 },
  { url: '/new-models/angelfish.glb', scale: 0.34, y: 0.48, z: -2.45, speed: 0.22, phase: 6.8, amp: 0.05, tail: 1.8, min: -0.921, max: 0.921 },
  { url: '/new-models/angelfish.glb', scale: 0.28, y: -0.9, z: -1.75, speed: -0.2, phase: 18.4, amp: 0.05, tail: 1.8, min: -0.921, max: 0.921 },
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
      ? 'attribute float instancePhase;'
      : 'uniform float uPhase;'
    const wave = tailGlsl.replace('PHASE', instanced ? 'instancePhase' : 'uPhase')
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform float uSpeed;
        uniform float uAmp;
        uniform float uMin;
        uniform float uMax;
        ${decl}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        ${wave}`)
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
  const modulo = ((value + SPAN / 2) % SPAN + SPAN) % SPAN
  return modulo - SPAN / 2
}

function createDrifters(map, sizeScale) {
  const count = 28
  const riseTop = 1.55
  const riseBottom = -1.2
  const positions = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const alphas = new Float32Array(count)
  const tints = new Float32Array(count)
  const speed = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 4.4
    positions[i * 3 + 1] = riseBottom + Math.random() * (riseTop - riseBottom)
    positions[i * 3 + 2] = -0.2 - Math.random() * 2.6
    sizes[i] = 0.055 + Math.random() * 0.04
    alphas[i] = 0.42 + Math.random() * 0.22
    tints[i] = Math.random()
    speed[i] = 0.09 + Math.random() * 0.07
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aSize', new Float32BufferAttribute(sizes, 1))
  geometry.setAttribute('aAlpha', new Float32BufferAttribute(alphas, 1))
  geometry.setAttribute('aTint', new Float32BufferAttribute(tints, 1))
  const points = new Points(geometry, createBubbleMaterial(map, sizeScale))
  points.frustumCulled = false
  points.renderOrder = 3
  return {
    points,
    update(delta) {
      const position = geometry.attributes.position
      for (let i = 0; i < count; i += 1) {
        let y = position.getY(i) + speed[i] * delta
        if (y > riseTop) y = riseBottom
        position.setY(i, y)
        position.setX(i, position.getX(i) + Math.sin(timeUniform.value * 0.4 + i) * 0.002)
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
      uTime: timeUniform,
      uSizeScale: sizeScale,
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aTint;
      varying float vAlpha;
      varying float vTint;
      uniform float uTime;
      uniform float uSizeScale;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.8 + aTint * 14.0) * 0.008;
        p.z += cos(uTime * 0.6 + aTint * 11.0) * 0.006;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = aSize * uSizeScale / max(-mvPosition.z, 0.15);
        vAlpha = aAlpha;
        vTint = aTint;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying float vAlpha;
      varying float vTint;
      void main() {
        vec2 uv = gl_PointCoord;
        float radius = length(uv - vec2(0.5));
        if (radius > 0.48) discard;
        vec4 tex = texture2D(uMap, uv);
        float disc = smoothstep(0.48, 0.2, radius);
        float yellow = smoothstep(0.05, 0.32, tex.r - tex.b);
        vec3 rgb = mix(tex.rgb, vec3(0.9, 0.98, 1.0), yellow * 0.75);
        float luma = dot(rgb, vec3(0.3, 0.59, 0.11));
        rgb = mix(vec3(0.88, 0.97, 1.0), rgb, smoothstep(0.05, 0.6, luma));
        vec3 tint = mix(vec3(1.0), vec3(0.72, 0.93, 1.0), vTint);
        gl_FragColor = vec4(rgb * tint, disc * vAlpha);
      }
    `,
  })
}

function createSardines(gltf) {
  let source = null
  gltf.scene.traverse((child) => {
    if (child.isMesh) source = child
  })
  const geometry = source.geometry.clone()
  const count = SARDINE_BANDS.reduce((sum, band) => sum + band.count, 0)
  const phases = new Float32Array(count)
  const seeds = []
  let cursor = 0
  SARDINE_BANDS.forEach((band) => {
    for (let i = 0; i < band.count; i += 1) {
      phases[cursor] = Math.random() * Math.PI * 2
      seeds.push({
        x: (Math.random() - 0.5) * SPAN,
        y: band.y + (Math.random() - 0.5) * band.spreadY,
        z: band.z + (Math.random() - 0.5) * band.spreadZ,
        speed: band.speed * (0.82 + Math.random() * 0.36),
        scale: band.scale * (0.82 + Math.random() * 0.4),
        phase: Math.random() * Math.PI * 2,
        dir: band.dir,
      })
      cursor += 1
    }
  })
  geometry.setAttribute('instancePhase', new InstancedBufferAttribute(phases, 1))
  const material = source.material.clone()
  material.metalness = 0.74
  material.roughness = 0.26
  material.metalnessMap = null
  material.roughnessMap = null
  material.envMapIntensity = 1.4
  material.color = new Color('#d5e4ea')
  material.side = DoubleSide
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
  return { mesh, seeds }
}

export async function createExperience(canvas) {
  const ticket = ++generation
  cancelAnimationFrame(frameId)
  rendererHandle?.dispose()
  rendererHandle = null
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  rendererHandle = renderer
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.18
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  scene.background = null
  scene.fog = new FogExp2(0x5ec8dc, 0.01)

  const camera = new PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.08, 60)
  camera.position.set(0, 0.16, 3.42)

  scene.add(new HemisphereLight('#f4fffb', '#49c4dc', 1.85))

  const key = new DirectionalLight('#f3fdff', 4.6)
  key.position.set(-5, 15, 10)
  key.target.position.set(0, 0.3, 0)
  scene.add(key)
  scene.add(key.target)

  const rim = new DirectionalLight('#b7f4ff', 2.6)
  rim.position.set(5, 5, -10)
  rim.target.position.set(0, 0.4, 0)
  scene.add(rim)
  scene.add(rim.target)

  const dustMap = await new TextureLoader().loadAsync('/textures/BubbleSimple.png')
  dustMap.colorSpace = SRGBColorSpace

  const tanHalf = Math.tan((camera.fov * Math.PI) / 360)
  const distance = 1.7 * 0.78 / tanHalf
  camera.position.set(0, 0.06, distance)
  camera.lookAt(0, 0, 0)

  const sizeScale = { value: window.innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360)) }
  const drifters = createDrifters(dustMap, sizeScale)
  scene.add(drifters.points)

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

  const loading = document.querySelector('#loading')
  loading?.classList.add('is-hidden')
  document.body.dataset.ready = 'true'

  const clockStart = performance.now()
  function frame(now) {
    if (ticket !== generation) return
    const elapsed = (now - clockStart) / 1000
    const delta = Math.min((now - (frame.last || now)) / 1000, 0.05)
    frame.last = now
    timeUniform.value = elapsed
    drifters.update(delta)
    fish.forEach((swimmer) => {
      const spec = swimmer.userData.spec
      const direction = Math.sign(spec.speed || 1)
      swimmer.position.set(
        wrap(spec.phase + elapsed * spec.speed),
        spec.y + Math.sin(elapsed * 0.32 + spec.phase) * 0.1,
        spec.z,
      )
      swimmer.rotation.y = direction > 0 ? Math.PI / 2 : -Math.PI / 2
    })
    sardines.seeds.forEach((seed, index) => {
      dummy.position.set(
        wrap(seed.x + elapsed * seed.speed * seed.dir),
        seed.y + Math.sin(elapsed * 0.45 + seed.phase) * 0.16,
        seed.z + Math.sin(elapsed * 0.18 + seed.phase) * 0.22,
      )
      dummy.scale.setScalar(seed.scale)
      dummy.rotation.set(
        Math.sin(elapsed * 0.5 + seed.phase) * 0.06,
        seed.dir > 0 ? Math.PI / 2 : -Math.PI / 2,
        Math.sin(elapsed * 0.9 + seed.phase) * 0.08,
      )
      dummy.updateMatrix()
      sardines.mesh.setMatrixAt(index, dummy.matrix)
    })
    sardines.mesh.instanceMatrix.needsUpdate = true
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
