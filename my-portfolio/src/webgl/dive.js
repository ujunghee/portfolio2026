import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  EquirectangularReflectionMapping,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  RepeatWrapping,
  Scene,
  BoxGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { Water } from 'three/addons/objects/Water.js'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

const SURFACE = new Color('#0096c7')
const MID = new Color('#023e8a')
const ABYSS = new Color('#000814')
const START = new Vector3(0, 25, 30)
const END = new Vector3(0, -400, 30)
const MAX_DEPTH = 400

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

function rayTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 512
  const context = canvas.getContext('2d')
  const vertical = context.createLinearGradient(0, 0, 0, 512)
  vertical.addColorStop(0, 'rgba(255,255,255,0.95)')
  vertical.addColorStop(0.28, 'rgba(214,244,255,0.42)')
  vertical.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = vertical
  context.fillRect(0, 0, 128, 512)
  const horizontal = context.createLinearGradient(0, 0, 128, 0)
  horizontal.addColorStop(0, 'rgba(0,0,0,0.55)')
  horizontal.addColorStop(0.5, 'rgba(0,0,0,0)')
  horizontal.addColorStop(1, 'rgba(0,0,0,0.55)')
  context.fillStyle = horizontal
  context.globalCompositeOperation = 'destination-in'
  context.fillRect(0, 0, 128, 512)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function bubbleTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  const gradient = context.createRadialGradient(32, 32, 4, 32, 32, 30)
  gradient.addColorStop(0, 'rgba(255,255,255,0.95)')
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.35)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.beginPath()
  context.arc(32, 32, 30, 0, Math.PI * 2)
  context.fill()
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function createBubbles() {
  const count = 700
  const positions = new Float32Array(count * 3)
  const speeds = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 70
    positions[i * 3 + 1] = -Math.random() * MAX_DEPTH
    positions[i * 3 + 2] = 30 + (Math.random() - 0.5) * 70
    speeds[i] = 0.8 + Math.random() * 2.4
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  const points = new Points(geometry, new PointsMaterial({
    color: '#ffffff',
    size: 0.55,
    map: bubbleTexture(),
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    sizeAttenuation: true,
  }))
  points.frustumCulled = false
  points.visible = false
  return { points, speeds }
}

function createRays() {
  const group = new Group()
  group.name = 'god-rays'
  const material = new MeshBasicMaterial({
    map: rayTexture(),
    color: '#d7f6ff',
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  })
  const geometry = new PlaneGeometry(3.2, 120)
  for (let i = 0; i < 14; i += 1) {
    const ray = new Mesh(geometry, material)
    const side = i % 2 === 0 ? -1 : 1
    ray.position.set(
      side * (4 + (i % 5) * 7),
      -55,
      8 + (i % 7) * 8,
    )
    ray.rotation.y = side * (0.15 + (i % 4) * 0.18)
    ray.rotation.z = side * 0.08
    group.add(ray)
  }
  group.visible = false
  return { group, material }
}

function underwaterColor(depthRatio, target) {
  if (depthRatio < 0.5) target.lerpColors(SURFACE, MID, depthRatio / 0.5)
  else target.lerpColors(MID, ABYSS, (depthRatio - 0.5) / 0.5)
  return target
}

export async function createDive(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05

  const scene = new Scene()
  const fogColor = new Color('#0096c7')
  scene.fog = new FogExp2(fogColor, 0)
  scene.background = fogColor

  const camera = new PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 8000)
  camera.position.copy(START)

  const [sky, waterNormals] = await Promise.all([
    new HDRLoader().loadAsync('/textures/sky_environment.hdr'),
    new TextureLoader().loadAsync('/textures/waternormals.jpg'),
  ])
  sky.mapping = EquirectangularReflectionMapping
  scene.environment = sky
  scene.background = sky
  waterNormals.wrapS = waterNormals.wrapT = RepeatWrapping

  const sun = new DirectionalLight('#fff4e2', 2.6)
  sun.position.set(60, 90, 30)
  const fill = new HemisphereLight('#d7ecff', '#6d7c72', 0.7)
  scene.add(sun, fill)

  const cliff = new Mesh(
    new BoxGeometry(80, 18, 32),
    new MeshStandardMaterial({ color: '#8d8478', roughness: 0.92 }),
  )
  cliff.position.set(0, 9, 42)
  cliff.castShadow = true
  cliff.receiveShadow = true
  scene.add(cliff)

  const water = new Water(new PlaneGeometry(6000, 6000), {
    textureWidth: 512,
    textureHeight: 512,
    waterNormals,
    sunDirection: sun.position.clone().normalize(),
    sunColor: '#fff4e2',
    waterColor: '#0a6f86',
    distortionScale: 3.2,
    fog: true,
    side: DoubleSide,
  })
  water.rotation.x = -Math.PI / 2
  water.position.y = 0
  scene.add(water)

  const bubbles = createBubbles()
  const rays = createRays()
  scene.add(bubbles.points, rays.group)

  const dive = { progress: 0 }
  const depthReadout = document.querySelector('#depth')
  const tint = new Color()
  const look = new Vector3()

  gsap.to(dive, {
    progress: 1,
    ease: 'none',
    scrollTrigger: {
      trigger: '#scroll',
      start: 'top top',
      end: 'bottom bottom',
      scrub: 0.7,
    },
  })

  const resize = () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setSize(window.innerWidth, window.innerHeight)
  }
  window.addEventListener('resize', resize)

  let frame = 0
  let last = performance.now()

  const render = (now) => {
    const delta = Math.min((now - last) / 1000, 0.05)
    last = now
    const progress = dive.progress
    camera.position.lerpVectors(START, END, progress)
    const underwater = camera.position.y < 0
    const depthRatio = clamp(-camera.position.y / MAX_DEPTH, 0, 1)
    const lookLift = underwater ? 22 * (1 - depthRatio) - 6 : -8
    look.set(0, camera.position.y + lookLift, camera.position.z - 55)
    camera.lookAt(look)
    if (underwater) {
      underwaterColor(depthRatio, tint)
      scene.background = tint
      scene.fog.color.copy(tint)
      scene.fog.density = 0.004 + depthRatio * 0.012
    } else {
      scene.background = sky
      scene.fog.density = 0
    }

    const bubblePosition = bubbles.points.geometry.attributes.position
    for (let i = 0; i < bubbles.speeds.length; i += 1) {
      let y = bubblePosition.getY(i) + bubbles.speeds[i] * delta
      if (y > 0.4) {
        y = camera.position.y - 8 - Math.random() * 55
        bubblePosition.setX(i, camera.position.x + (Math.random() - 0.5) * 48)
        bubblePosition.setZ(i, camera.position.z + (Math.random() - 0.5) * 48)
      }
      bubblePosition.setY(i, y)
    }
    bubblePosition.needsUpdate = true
    bubbles.points.visible = underwater
    rays.group.visible = underwater
    rays.material.opacity = underwater ? 0.18 * (1 - depthRatio) : 0

    water.material.uniforms.time.value += delta
    if (water.material.uniforms.eye) water.material.uniforms.eye.value.copy(camera.position)

    const meters = progress > 0.998 ? 4000 : Math.round(depthRatio * 4000)
    if (depthReadout.textContent !== String(meters)) depthReadout.textContent = String(meters)

    renderer.render(scene, camera)
    frame = requestAnimationFrame(render)
  }

  frame = requestAnimationFrame(render)
  ScrollTrigger.refresh()

  return () => {
    cancelAnimationFrame(frame)
    window.removeEventListener('resize', resize)
    ScrollTrigger.getAll().forEach((trigger) => trigger.kill())
    renderer.dispose()
  }
}
