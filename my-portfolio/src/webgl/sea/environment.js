import {
  Color,
  Group,
  MeshStandardMaterial,
  RepeatWrapping,
  TextureLoader,
  Vector3,
} from 'three'
import { loadModel, prepareMaterials } from '../loadModel.js'
import { measureWorldBox } from '../measure.js'

const timeUniform = { value: 0 }
const causticMap = { value: null }
const WATER_TINT = new Color('#4d737c')

function fit(object, size) {
  const box = measureWorldBox(object)
  const dims = box.getSize(new Vector3())
  object.scale.multiplyScalar(size / Math.max(dims.x, dims.y, dims.z, 0.001))
  object.updateMatrixWorld(true)
  const fitted = measureWorldBox(object)
  object.position.sub(fitted.getCenter(new Vector3()))
}

function applyCaustics(material, strength) {
  const strengthUniform = { value: strength }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform
    shader.uniforms.uCaustic = causticMap
    shader.uniforms.uCausticStrength = strengthUniform
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCausticWorld;\nvarying vec3 vCausticNormal;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vCausticWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vCausticNormal = normalize(mat3(modelMatrix) * objectNormal);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCausticWorld;
        varying vec3 vCausticNormal;
        uniform float uTime;
        uniform sampler2D uCaustic;
        uniform float uCausticStrength;`)
      .replace('#include <opaque_fragment>', `
        float topLight = smoothstep(0.05, 0.72, vCausticNormal.y);
        vec2 flow = vCausticWorld.xz * 0.28;
        float waveA = sin(flow.x + uTime) + sin(flow.y * 1.2 - uTime * 0.75);
        float waveB = sin((flow.x + flow.y) * 1.7 + uTime * 1.1);
        float lines = pow(1.0 - abs(sin(waveA * 1.6)), 16.0);
        lines += pow(1.0 - abs(sin(waveB * 1.3)), 14.0) * 0.45;
        float sampled = texture2D(uCaustic, vCausticWorld.xz * 0.035 + vec2(uTime * 0.02, -uTime * 0.014)).r;
        outgoingLight += vec3(0.55, 0.82, 0.78) * (lines * 0.42 + sampled * 0.55) * topLight * uCausticStrength;
        #include <opaque_fragment>
      `)
  }
  material.customProgramCacheKey = () => `caustic-${strength}`
}

function dress(object, { darkness, caustic, castShadow, keepColor = false }) {
  object.traverse((child) => {
    if (!child.isMesh) return
    const sources = Array.isArray(child.material) ? child.material : [child.material]
    const dressed = sources.map((source) => {
      const material = source.clone()
      if (!material.color) material.color = new Color('#ffffff')
      if (!keepColor) material.color.multiply(WATER_TINT)
      material.color.multiplyScalar(darkness)
      if ('roughness' in material) material.roughness = Math.max(material.roughness, 0.78)
      if ('metalness' in material) material.metalness = Math.min(material.metalness, 0.04)
      if (material instanceof MeshStandardMaterial || material.isMeshStandardMaterial) {
        applyCaustics(material, caustic)
      }
      return material
    })
    child.material = Array.isArray(child.material) ? dressed : dressed[0]
    child.castShadow = castShadow
    child.receiveShadow = true
  })
}

function place(template, spec, root) {
  const holder = new Group()
  const clone = template.clone(true)
  fit(clone, spec.size)
  dress(clone, spec)
  holder.add(clone)
  holder.position.set(spec.x, spec.y, spec.z)
  holder.rotation.y = spec.turn
  root.add(holder)
}

async function loadOptional(url) {
  try {
    return await loadModel(url)
  } catch (error) {
    console.warn(`${url} 을 불러오지 못했습니다.`, error)
    return null
  }
}

async function loadCausticFrames() {
  const loader = new TextureLoader()
  const frames = await Promise.all(
    Array.from({ length: 32 }, (_, index) => loader.loadAsync(`/textures/caust${String(index).padStart(2, '0')}.png`)),
  )
  frames.forEach((texture) => {
    texture.wrapS = RepeatWrapping
    texture.wrapT = RepeatWrapping
  })
  causticMap.value = frames[0]
  return frames
}

export async function createEnvironment() {
  const [cliffGltf, rockGltf, seaweedGltf, seabedGltf, coralSkeleton, coralBlock, deepCoral, redCoral, barrelGltf, frames] = await Promise.all([
    loadOptional('/models/cliff.glb'),
    loadOptional('/models/a_moss-covered_rock_or_mossy_boulder_3d_model.glb'),
    loadOptional('/models/seaweed_covered_foundationanchor.glb'),
    loadOptional('/models/underwater_environment.glb'),
    loadOptional('/models/coral_skeleton.glb'),
    loadOptional('/models/coral_block_lighthouse.glb'),
    loadOptional('/models/deep_sea_coral_group_at_sur_ridge.glb'),
    loadOptional('/models/red_coral.glb'),
    loadOptional('/models/barrel_with_kriek_lambic__vat_kriekenlambiek.glb'),
    loadCausticFrames(),
  ])

  const root = new Group()
  root.name = 'environment'

  if (cliffGltf) {
    prepareMaterials(cliffGltf.scene)
    const cliff = cliffGltf.scene
    const foreground = [
      { x: -11, y: -3, z: 6, size: 16, turn: 0.7, darkness: 0.34, caustic: 0.3, castShadow: true },
      { x: 12, y: -4, z: 2, size: 18, turn: -0.5, darkness: 0.3, caustic: 0.25, castShadow: true },
    ]
    const midground = [
      { x: -20, y: -8, z: -18, size: 36, turn: 0.4, darkness: 0.58, caustic: 0.8, castShadow: true },
      { x: 22, y: -10, z: -26, size: 42, turn: -0.25, darkness: 0.64, caustic: 0.7, castShadow: true },
      { x: -2, y: -14, z: -34, size: 30, turn: 0.9, darkness: 0.5, caustic: 0.55, castShadow: true },
    ]
    const background = [
      { x: -34, y: -8, z: -68, size: 86, turn: 0.15, darkness: 0.7, caustic: 0.15, castShadow: false },
      { x: 30, y: -6, z: -80, size: 100, turn: -0.1, darkness: 0.64, caustic: 0.12, castShadow: false },
      { x: 0, y: -4, z: -96, size: 120, turn: 0.05, darkness: 0.56, caustic: 0.06, castShadow: false },
    ]
    ;[...foreground, ...midground, ...background].forEach((spec) => place(cliff, spec, root))
  }

  if (rockGltf) {
    prepareMaterials(rockGltf.scene)
    const rocks = [
      { x: -4.5, y: -7.2, z: 2, size: 2.4, turn: 0.4, darkness: 0.42, caustic: 0.9, castShadow: true },
      { x: 5.2, y: -8, z: -4, size: 3.1, turn: 1.2, darkness: 0.4, caustic: 0.8, castShadow: true },
      { x: -9, y: -10, z: -20, size: 4.6, turn: 0.2, darkness: 0.46, caustic: 0.55, castShadow: true },
    ]
    rocks.forEach((spec) => place(rockGltf.scene, spec, root))
  }

  if (seaweedGltf) {
    prepareMaterials(seaweedGltf.scene)
    place(seaweedGltf.scene, {
      x: -6, y: -12, z: -28, size: 14, turn: 0.6, darkness: 0.4, caustic: 0.35, castShadow: true,
    }, root)
  }

  if (seabedGltf) {
    prepareMaterials(seabedGltf.scene)
    place(seabedGltf.scene, {
      x: 0, y: -42, z: -58, size: 70, turn: 0.15, darkness: 0.5, caustic: 0.45, castShadow: false,
    }, root)
  }

  const props = [
    { gltf: barrelGltf, x: 2.6, y: -7.4, z: -18, size: 1.5, turn: 0.7, darkness: 0.9, caustic: 0.3, castShadow: true, keepColor: true },
    { gltf: coralSkeleton, x: -1.4, y: -7.8, z: -20, size: 4.4, turn: 0.4, darkness: 0.95, caustic: 0.4, castShadow: true, keepColor: true },
    { gltf: redCoral, x: -4, y: -7.1, z: -16, size: 3.4, turn: 0.2, darkness: 1, caustic: 0.35, castShadow: true, keepColor: true },
    { gltf: deepCoral, x: -2.4, y: -6.8, z: -24, size: 5.5, turn: 0.6, darkness: 0.95, caustic: 0.25, castShadow: false, keepColor: true },
    { gltf: coralBlock, x: 0.6, y: -6.6, z: -26, size: 4.8, turn: -0.5, darkness: 0.9, caustic: 0.2, castShadow: false, keepColor: true },
  ]
  props.forEach((spec) => {
    if (!spec.gltf) return
    prepareMaterials(spec.gltf.scene)
    place(spec.gltf.scene, spec, root)
  })

  let frame = 0
  let accumulator = 0
  return {
    root,
    update(time, delta) {
      timeUniform.value = time
      accumulator += delta
      if (accumulator > 1 / 12) {
        accumulator = 0
        frame = (frame + 1) % frames.length
        causticMap.value = frames[frame]
      }
    },
  }
}
