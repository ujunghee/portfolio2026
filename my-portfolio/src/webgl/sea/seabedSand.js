import {
  BoxGeometry,
  Color,
  DirectionalLight,
  FogExp2,
  FrontSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PointLight,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
} from 'three'
import { assetUrl } from '../../assetUrl.js'
import { createSeabedProps } from './seabedProps.js'

const TERRAIN_SIZE = 520
const TERRAIN_THICKNESS = 60
const TERRAIN_SEG = 48
const FOG_COLOR = 0x071428
const FOG_DENSITY = 0.011

function applyRepeat(texture, repeat = 22) {
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.repeat.set(repeat, repeat)
  texture.anisotropy = 2
  texture.needsUpdate = true
  return texture
}

async function loadSandTextures() {
  const loader = new TextureLoader()
  // albedo + normal only — skip roughness/height (displacement is expensive every frame)
  const [map, normalMap] = await Promise.all(
    ['color.webp', 'normal.png'].map(async (name) => {
      const texture = await loader.loadAsync(assetUrl(`textures/sand-web/${name}`))
      if (name === 'color.webp') texture.colorSpace = SRGBColorSpace
      if (name === 'normal.png') texture.flipY = false
      return applyRepeat(texture)
    }),
  )
  return { map, normalMap, roughnessMap: null, displacementMap: null }
}

/**
 * Gentle rolling dunes — kept small so the camera can sit just above them
 * like the end-frame reference (lower half ridges, upper navy).
 */
export function sampleDuneHeight(x, z) {
  const soft =
    Math.sin(x * 0.018) * Math.cos(z * 0.014) * 3.4
    + Math.sin(x * 0.04 + z * 0.03) * 1.9
    + Math.cos(x * 0.07) * Math.sin(z * 0.055) * 1.1
  const ridge =
    Math.pow(Math.abs(Math.sin(x * 0.05) * Math.cos(z * 0.042)), 1.45) * 4.2
    + Math.pow(Math.abs(Math.sin((x + z) * 0.032)), 2) * 2.1
  const grit = Math.sin(x * 0.2 + z * 0.17) * Math.cos(x * 0.12 - z * 0.14) * 0.45
  return soft + ridge + grit
}

function applyTopNoise(geometry, thickness) {
  const pos = geometry.attributes.position
  const topY = thickness * 0.5
  const eps = 1e-3
  for (let i = 0; i < pos.count; i += 1) {
    if (Math.abs(pos.getY(i) - topY) > eps) continue
    pos.setY(i, topY + sampleDuneHeight(pos.getX(i), pos.getZ(i)))
  }
  pos.needsUpdate = true
  geometry.computeVertexNormals()
}

/**
 * Thick abyssal terrain + helper for the locked end-frame camera.
 * @param {{ floorY?: number }} [opts]
 */
export async function createSeabedSand({ floorY = 0 } = {}) {
  const textures = await loadSandTextures()
  const dispScale = textures.displacementMap ? 0.85 : 0
  const dispBias = textures.displacementMap ? -0.15 : 0
  const surfacePad = dispScale * 0.5 + 0.35

  const geometry = new BoxGeometry(
    TERRAIN_SIZE,
    TERRAIN_THICKNESS,
    TERRAIN_SIZE,
    TERRAIN_SEG,
    1,
    TERRAIN_SEG,
  )
  applyTopNoise(geometry, TERRAIN_THICKNESS)

  const topMat = new MeshStandardMaterial({
    color: new Color('#d2cdc4'),
    map: textures.map,
    normalMap: textures.normalMap || null,
    roughnessMap: textures.roughnessMap || null,
    roughness: textures.roughnessMap ? 0.9 : 0.82,
    metalness: 0,
    displacementMap: textures.displacementMap || null,
    displacementScale: dispScale,
    displacementBias: dispBias,
    side: FrontSide,
  })
  if (textures.normalMap) topMat.normalScale.set(1.25, 1.25)

  const sideMat = new MeshStandardMaterial({
    color: new Color('#060c14'),
    roughness: 0.98,
    metalness: 0,
    side: FrontSide,
  })
  const bottomMat = new MeshStandardMaterial({
    color: new Color('#02050a'),
    roughness: 1,
    metalness: 0,
    side: FrontSide,
  })

  const mesh = new Mesh(geometry, [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat])
  mesh.position.y = floorY - TERRAIN_THICKNESS * 0.5
  mesh.receiveShadow = false
  mesh.castShadow = false
  mesh.name = 'abyssal-sand-volume'

  const group = new Group()
  group.name = 'abyssal-seabed'
  group.add(mesh)

  const ambient = new HemisphereLight('#6a8fb0', '#1a2838', 0.85)
  group.add(ambient)

  const key = new DirectionalLight('#c5ddf0', 3.4)
  key.position.set(-48, 36, 30)
  key.target.position.set(0, floorY + 2, -18)
  key.castShadow = false
  group.add(key)
  group.add(key.target)

  const fill = new DirectionalLight('#4a6e90', 1.15)
  fill.position.set(36, 22, -40)
  group.add(fill)

  const bounce = new DirectionalLight('#8eabc4', 0.7)
  bounce.position.set(-16, 12, -24)
  group.add(bounce)

  // soft pool so future props on the sand stay readable
  const pool = new PointLight('#b8d0e8', 2.2, 55, 1.6)
  pool.position.set(0, floorY + 10, -8)
  group.add(pool)

  const getSurfaceY = (x, z) => floorY + sampleDuneHeight(x, z) + surfacePad
  const props = await createSeabedProps(getSurfaceY)
  group.add(props.group)
  const getEndFrame = props.getEndFrame

  return {
    group,
    mesh,
    key,
    fill,
    bounce,
    ambient,
    pool,
    floorY,
    size: TERRAIN_SIZE,
    thickness: TERRAIN_THICKNESS,
    fogDensity: FOG_DENSITY,
    fogColor: FOG_COLOR,
    getSurfaceY,
    getEndFrame,
    setWreckOpacity(amount) {
      props.setWreckOpacity?.(amount)
    },
    warmup() {
      props.warmup?.()
    },
    resetAfterWarmup() {
      props.resetAfterWarmup?.()
    },
    update(elapsed, cameraPosition) {
      if (props.update(elapsed, cameraPosition)) key.shadow.needsUpdate = true
    },
    applyAbyssLook(scene, renderer) {
      scene.fog = new FogExp2(FOG_COLOR, FOG_DENSITY)
      if (scene.background?.isColor) scene.background.set(FOG_COLOR)
      else scene.background = new Color(FOG_COLOR)
      renderer.setClearColor(FOG_COLOR, 1)
      document.body.style.background = '#071428'
    },
  }
}
