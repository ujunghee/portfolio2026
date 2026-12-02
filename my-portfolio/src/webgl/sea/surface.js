import {
  AdditiveBlending,
  BackSide,
  Color,
  DataTexture,
  DoubleSide,
  Group,
  LinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RGBAFormat,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  TextureLoader,
  Vector3,
} from 'three'
import { Water } from 'three/addons/objects/Water.js'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { EquirectangularReflectionMapping } from 'three'

const rayVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const rayFragment = /* glsl */ `
  varying vec2 vUv;
  uniform vec3 uColor;
  uniform float uOpacity;
  void main() {
    float shaft = smoothstep(0.5, 0.0, abs(vUv.x - 0.5));
    float falloff = pow(1.0 - vUv.y, 1.4);
    float alpha = shaft * falloff * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`

export async function createSurface() {
  const textureLoader = new TextureLoader()
  const [normals, hdr, skyExr, pierExr] = await Promise.all([
    textureLoader.loadAsync('/textures/waternormals.jpg'),
    new HDRLoader().loadAsync('/textures/sky_environment.hdr'),
    new EXRLoader().loadAsync('/textures/kloppenheim_06_puresky_4k.exr'),
    new EXRLoader().loadAsync('/textures/lake_pier_4k.exr'),
  ])
  normals.wrapS = normals.wrapT = RepeatWrapping
  hdr.mapping = EquirectangularReflectionMapping
  skyExr.mapping = EquirectangularReflectionMapping
  pierExr.mapping = EquirectangularReflectionMapping
  skyExr.colorSpace = LinearSRGBColorSpace
  pierExr.colorSpace = LinearSRGBColorSpace

  const sky = new Mesh(
    new SphereGeometry(900, 40, 24),
    new MeshBasicMaterial({ map: skyExr, side: BackSide, depthWrite: false, fog: false }),
  )
  sky.name = 'sky'
  sky.frustumCulled = false
  sky.renderOrder = -2

  const horizon = new Mesh(
    new SphereGeometry(420, 32, 16, 0, Math.PI * 2, 1.15, 0.7),
    new MeshBasicMaterial({ map: pierExr, side: BackSide, depthWrite: false, fog: false, transparent: true, opacity: 0.92 }),
  )
  horizon.name = 'horizon'
  horizon.frustumCulled = false
  horizon.renderOrder = -1

  const water = new Water(new PlaneGeometry(1800, 1800), {
    textureWidth: 512,
    textureHeight: 512,
    waterNormals: normals,
    sunDirection: new Vector3(0.25, 0.86, 0.2).normalize(),
    sunColor: '#fff6df',
    waterColor: '#0c7894',
    distortionScale: 3.4,
    fog: true,
    side: DoubleSide,
  })
  water.rotation.x = -Math.PI / 2
  water.position.y = 0
  water.name = 'surface'

  const skyGlow = new DataTexture(new Uint8Array([176, 214, 228, 255]), 1, 1, RGBAFormat)
  skyGlow.magFilter = LinearFilter
  skyGlow.needsUpdate = true
  skyGlow.colorSpace = LinearSRGBColorSpace
  const mirrorSampler = water.material.uniforms.mirrorSampler
  const capturedMirror = mirrorSampler.value
  water.material.uniforms.sunColor.value.set('#fff6dc')
  water.material.uniforms.waterColor.value.set('#1498b8')

  const rayMaterial = new ShaderMaterial({
    uniforms: {
      uColor: { value: new Color('#f3fdff') },
      uOpacity: { value: 0.18 },
    },
    vertexShader: rayVertex,
    fragmentShader: rayFragment,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  })
  const rays = new Group()
  rays.name = 'god-rays'
  const rayGeometry = new PlaneGeometry(1.15, 48)
  for (let i = 0; i < 9; i += 1) {
    const ray = new Mesh(rayGeometry, rayMaterial)
    const column = i - 4
    ray.position.set(column * 4.2, -24, -6 - Math.abs(column))
    ray.rotation.y = column * 0.06
    rays.add(ray)
  }

  return {
    meshes: [sky, horizon, water, rays],
    environment: hdr,
    water,
    rays,
    rayMaterial,
    update(time, depthRatio) {
      water.material.uniforms.time.value = time
      mirrorSampler.value = depthRatio < 0.45 ? skyGlow : capturedMirror
      const nearSurface = 1 - Math.min(Math.max((depthRatio - 0.015) / 0.16, 0), 1)
      rayMaterial.uniforms.uOpacity.value = 0.22 * nearSurface
      rays.visible = nearSurface > 0.02
      sky.visible = depthRatio < 0.08
      horizon.visible = depthRatio < 0.12
    },
  }
}
