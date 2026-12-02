import {
  BackSide,
  CanvasTexture,
  Color,
  DirectionalLight,
  EquirectangularReflectionMapping,
  FogExp2,
  Group,
  HalfFloatType,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  AnimationMixer,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'
import { deckY, uOf } from './hull.js'
import { createOcean, waveHeight } from './ocean.js'
import { buildYacht } from './yacht.js'
import { loadModel, prepareMaterials } from '../loadModel.js'
import { facingYaw, fitHeight, measureWorldBox } from '../measure.js'

const DIVER_HEIGHT = 1.78
const raycaster = new Raycaster()
const rayOrigin = new Vector3()
const down = new Vector3(0, -1, 0)
const localPos = new Vector3()
const localLook = new Vector3()
const worldPos = new Vector3()
const worldLook = new Vector3()
const sunDirection = new Vector3(0.42, 0.78, 0.28).normalize()

const pathKeys = [
  { t: 0, pos: [-19.2, 5.2, 5.6], look: [-11.4, 3.0, 0.15] },
  { t: 0.34, pos: [-17.2, 3.35, 1.7], look: [-13.1, 2.15, 0.1] },
  { t: 0.64, pos: [-16.15, 1.7, 0.15], look: [-14.3, 1.25, 0.35] },
  { t: 1, pos: [-14.15, 1.42, -0.15], look: [-14.45, 1.05, 1.15] },
].map((key) => ({
  t: key.t,
  pos: new Vector3(...key.pos),
  look: new Vector3(...key.look),
}))

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const lerp = (a, b, t) => a + (b - a) * t
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt))
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2)
const smoothstep = (a, b, value) => {
  const t = clamp((value - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function flakeTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  const image = context.createImageData(128, 128)
  for (let i = 0; i < 128 * 128; i += 1) {
    const angle = Math.random() * Math.PI * 2
    const radius = Math.random() * 0.9
    image.data[i * 4] = 128 + Math.cos(angle) * radius * 127
    image.data[i * 4 + 1] = 128 + Math.sin(angle) * radius * 127
    image.data[i * 4 + 2] = 255
    image.data[i * 4 + 3] = 255
  }
  context.putImageData(image, 0, 0)
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(24, 24)
  return texture
}

function createMaterials() {
  const materials = {}
  const hullUniforms = {
    uBoot: { value: new Color(0x24282b) },
    uAnti: { value: new Color(0x1a1d22) },
  }
  materials.paint = new MeshPhysicalMaterial({
    color: 0xe9e7e0,
    metalness: 0,
    roughness: 0.28,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    normalMap: flakeTexture(),
    normalScale: new Vector2(0.06, 0.06),
    envMapIntensity: 1,
  })
  materials.paint.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hullUniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vHY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHY = position.y;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHY; uniform vec3 uBoot; uniform vec3 uAnti;')
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        'vec3 dcol = mix(diffuse, uBoot, step(vHY, 0.26)); dcol = mix(dcol, uAnti, step(vHY, 0.1)); vec4 diffuseColor = vec4( dcol, opacity );',
      )
      .replace('float roughnessFactor = roughness;', 'float roughnessFactor = mix(roughness, 0.75, step(vHY, 0.1));')
      .replace('float metalnessFactor = metalness;', 'float metalnessFactor = mix(metalness, 0.0, step(vHY, 0.26));')
  }
  materials.white = new MeshPhysicalMaterial({ color: 0xf1f0eb, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.08 })
  materials.innerWhite = materials.white.clone()
  materials.innerWhite.side = BackSide
  materials.glass = new MeshPhysicalMaterial({
    color: 0x6f797f,
    metalness: 0.55,
    roughness: 0.04,
    clearcoat: 1,
    envMapIntensity: 1.15,
    ior: 1.5,
  })
  materials.glassLit = materials.glass.clone()
  materials.steel = new MeshPhysicalMaterial({ color: 0xe2e5e8, metalness: 1, roughness: 0.16 })
  materials.dark = new MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.5 })
  materials.fabric = new MeshPhysicalMaterial({
    color: 0xe6e2d8,
    roughness: 0.88,
    sheen: 1,
    sheenRoughness: 0.55,
    sheenColor: new Color(0xffffff),
  })
  materials.club = new MeshStandardMaterial({
    color: 0xe6ddd0,
    roughness: 0.85,
    side: BackSide,
    emissive: 0x3a2a18,
    emissiveIntensity: 0,
  })
  materials.cavity = new MeshStandardMaterial({ color: 0x3b4146, roughness: 0.8, side: BackSide })
  materials.mosaic = new MeshStandardMaterial({ color: 0x8fd4d6, roughness: 0.35, side: BackSide })
  materials.pool = new MeshPhysicalMaterial({
    color: 0x2aa6b4,
    roughness: 0.04,
    clearcoat: 1,
    transparent: true,
    opacity: 0.88,
  })
  materials.lamp = new MeshStandardMaterial({ color: 0x222222, emissive: 0xffd2a0, emissiveIntensity: 0 })
  materials.tube = new MeshStandardMaterial({ color: 0x33383d, roughness: 0.62 })
  materials.teak = new MeshStandardMaterial({ color: 0xb9874f, roughness: 0.72 })
  materials.teakCap = new MeshPhysicalMaterial({ color: 0x8a5a2e, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.12 })
  materials.teakDark = new MeshPhysicalMaterial({ color: 0x6a4324, roughness: 0.45, clearcoat: 0.4 })
  return materials
}

function samplePath(progress) {
  let start = pathKeys[0]
  let end = pathKeys[pathKeys.length - 1]
  for (let i = 0; i < pathKeys.length - 1; i += 1) {
    if (progress >= pathKeys[i].t && progress <= pathKeys[i + 1].t) {
      start = pathKeys[i]
      end = pathKeys[i + 1]
      break
    }
  }
  const span = Math.max(end.t - start.t, 0.0001)
  const blended = ease(clamp((progress - start.t) / span, 0, 1))
  localPos.lerpVectors(start.pos, end.pos, blended)
  localLook.lerpVectors(start.look, end.look, blended)
}

function plantFeet(model) {
  const box = measureWorldBox(model)
  const center = new Vector3()
  box.getCenter(center)
  model.position.x -= center.x
  model.position.z -= center.z
  model.position.y -= box.min.y
  model.updateMatrixWorld(true)
}

function playIdle(root, animations) {
  const source = animations.find((clip) => clip.name === 'idle')
  if (!source) return null
  const clip = source.clone()
  clip.tracks = clip.tracks.filter((track) => !track.name.endsWith('Hips.position'))
  const mixer = new AnimationMixer(root)
  mixer.clipAction(clip).play()
  mixer.update(0)
  root.updateMatrixWorld(true)
  return mixer
}

async function loadLake() {
  const loader = new EXRLoader()
  loader.setDataType(HalfFloatType)
  const texture = await loader.loadAsync('/models/lake_pier_4k.exr')
  texture.colorSpace = LinearSRGBColorSpace
  texture.mapping = EquirectangularReflectionMapping
  return texture
}

function standOnDeck(boat) {
  const x = -13.15
  const fallback = new Vector3(x, deckY(uOf(x)) + 0.02, 0.35)
  boat.updateMatrixWorld(true)
  rayOrigin.set(x, 8, 0.35)
  raycaster.set(rayOrigin, down)
  const hit = raycaster.intersectObject(boat, true).find((entry) => entry.point.y > 1.4 && entry.point.y < 2.7)
  if (!hit) return fallback
  return hit.point.clone().setY(hit.point.y + 0.02)
}

export async function createVoyage(renderer) {
  const [lake, diverFile] = await Promise.all([
    loadLake(),
    loadModel('/models/diver.glb'),
  ])

  const pmrem = new PMREMGenerator(renderer)
  const environment = pmrem.fromEquirectangular(lake)
  pmrem.dispose()

  const scene = new Scene()
  scene.environment = environment.texture
  scene.environmentIntensity = 0.85
  scene.fog = new FogExp2(0xc5d0d6, 0.00016)

  const sky = new Mesh(
    new SphereGeometry(6800, 48, 32),
    new MeshBasicMaterial({ map: lake, side: BackSide, fog: false, depthWrite: false }),
  )
  sky.name = 'lake-sky'
  sky.frustumCulled = false
  sky.renderOrder = -2
  sky.rotation.y = Math.PI * 0.15
  scene.add(sky)

  const camera = new PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.25, 20000)
  const sun = new DirectionalLight(0xfff4e4, 3.1)
  sun.position.copy(sunDirection).multiplyScalar(70)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.near = 8
  sun.shadow.camera.far = 140
  sun.shadow.camera.left = -24
  sun.shadow.camera.right = 24
  sun.shadow.camera.top = 24
  sun.shadow.camera.bottom = -24
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)

  const materials = createMaterials()
  const boat = buildYacht(materials)
  scene.add(boat)
  const parts = boat.userData.parts

  const diverModel = diverFile.scene
  const diver = new Group()
  diver.name = 'diver'
  diver.add(diverModel)
  prepareMaterials(diverModel, { castShadow: true })
  const mixer = playIdle(diverModel, diverFile.animations)
  plantFeet(diverModel)
  fitHeight(diver, DIVER_HEIGHT)
  diver.rotation.y = -facingYaw(diver) - Math.PI / 2
  diver.position.copy(standOnDeck(boat))
  boat.add(diver)

  const ocean = createOcean(renderer, { segments: 240, mirrorScale: 0.45 })
  ocean.uniforms.tSky.value = lake
  ocean.uniforms.uSunDir.value.copy(sunDirection)
  ocean.uniforms.uSunColor.value.set(1, 0.93, 0.82)
  ocean.uniforms.uSunI.value = 1
  ocean.uniforms.uSkyI.value = 1.05
  ocean.uniforms.uClear.value = 1
  ocean.uniforms.uChop.value = 0.85
  ocean.uniforms.uFoam.value = 0.75
  ocean.uniforms.uFog.value.set(0xc5d0d6)
  ocean.uniforms.uFogD.value = 0.00022
  ocean.mesh.renderOrder = -1
  scene.add(ocean.mesh)

  let scrollTarget = 0
  let progress = 0
  let heave = 0
  let pitch = 0
  let roll = 0

  const probes = [[11, 0], [-11, 0], [0, 3.2], [0, -3.2]]
  const amplitude = (index) => ocean.uniforms.uAmp.value[index]

  function floatBoat(time, dt) {
    const heights = probes.map(([x, z]) => waveHeight(x, z, time, amplitude))
    const targetHeave = (heights[0] + heights[1] + heights[2] + heights[3]) / 4 * 0.6
    const targetPitch = Math.atan2(heights[0] - heights[1], 22) * 0.55
    const targetRoll = Math.atan2(heights[2] - heights[3], 6.4) * 0.4
    heave = damp(heave, targetHeave, 2.2, dt)
    pitch = damp(pitch, targetPitch, 1.6, dt)
    roll = damp(roll, targetRoll, 1.4, dt)
    boat.position.y = heave
    boat.rotation.z = pitch
    boat.rotation.x = roll
  }

  function update(dt, elapsed) {
    progress = damp(progress, scrollTarget, 2.6, dt)
    mixer?.update(dt)
    if (parts.radar) parts.radar.rotation.y += dt * 1.4
    floatBoat(elapsed, dt)

    const open = smoothstep(0.1, 0.42, progress)
    if (parts.transomDoor) parts.transomDoor.rotation.z = ease(open) * Math.PI / 2
    if (parts.clubLight) parts.clubLight.intensity = open * 8
    materials.club.emissiveIntensity = open * 0.45
    materials.lamp.emissiveIntensity = open * 3.2

    samplePath(progress)
    boat.updateMatrixWorld()
    worldPos.copy(localPos).applyMatrix4(boat.matrixWorld)
    worldLook.copy(localLook).applyMatrix4(boat.matrixWorld)
    camera.position.copy(worldPos)
    camera.lookAt(worldLook)

    sun.position.copy(sunDirection).multiplyScalar(70).add(boat.position)
    sun.target.position.copy(boat.position)
    ocean.uniforms.uTime.value = elapsed
    ocean.uniforms.uBoatInv.value.copy(boat.matrixWorld).invert()
    sky.position.y = boat.position.y * 0.15
  }

  return {
    scene,
    camera,
    update,
    get progress() {
      return progress
    },
    addScroll(delta) {
      const step = clamp(delta * 0.00042, -0.08, 0.08)
      scrollTarget = clamp(scrollTarget + step, 0, 1)
    },
    renderMirror() {
      ocean.renderMirror(scene, camera, [sky])
    },
    resize(width, height) {
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    },
    dispose() {
      environment.dispose()
      lake.dispose()
      ocean.rt.dispose()
      ocean.mesh.geometry.dispose()
      ocean.mesh.material.dispose()
      sky.geometry.dispose()
      sky.material.dispose()
      boat.traverse((object) => {
        if (!object.isMesh) return
        object.geometry?.dispose()
      })
      Object.values(materials).forEach((material) => material.dispose?.())
    },
  }
}
