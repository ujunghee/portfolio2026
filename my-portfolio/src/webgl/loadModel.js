import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

const cache = new Map()

export function loadModel(url) {
  if (!cache.has(url)) {
    cache.set(url, loader.loadAsync(url))
  }
  return cache.get(url)
}

export function prepareMaterials(root, {
  castShadow = false,
  color = null,
  roughness = null,
  anisotropy = 8,
  stripExtraMaps = false,
} = {}) {
  root.traverse((object) => {
    if (!object.isMesh) return
    object.castShadow = castShadow
    object.receiveShadow = false

    const materials = Array.isArray(object.material) ? object.material : [object.material]
    for (const material of materials) {
      material.envMapIntensity = 0.25
      if (color) material.color.set(color)
      if (roughness != null) material.roughness = roughness
      if (stripExtraMaps) {
        // keep albedo only — big GPU win on heavy seabed props
        material.normalMap = null
        material.roughnessMap = null
        material.metalnessMap = null
        material.aoMap = null
        material.metalness = 0
        material.roughness = material.roughness ?? 0.85
      }
      for (const texture of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap, material.aoMap]) {
        if (texture) texture.anisotropy = anisotropy
      }
    }
  })
}

/** Kick GLB fetches early so the loading screen covers them */
export function preloadModels(urls, onItem) {
  return Promise.all(urls.map(async (url) => {
    const gltf = await loadModel(url)
    onItem?.(url)
    return gltf
  }))
}

/** Make sure browser has decoded image pixels before we hide the loader */
export async function decodeTexture(texture) {
  const image = texture?.image
  if (!image) return
  if (typeof image.decode === 'function') {
    try {
      await image.decode()
    } catch {
      // already decoded / not needed
    }
  }
}

export async function decodeObjectTextures(root) {
  const jobs = []
  root.traverse((object) => {
    if (!object.isMesh) return
    for (const material of [object.material].flat()) {
      if (!material) continue
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
        if (material[key]) jobs.push(decodeTexture(material[key]))
      }
    }
  })
  await Promise.all(jobs)
}

export function uploadObjectTextures(renderer, root) {
  root.traverse((object) => {
    if (!object.isMesh) return
    for (const material of [object.material].flat()) {
      if (!material) continue
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
        if (material[key]) renderer.initTexture(material[key])
      }
    }
  })
}
