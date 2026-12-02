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

export function prepareMaterials(root, { castShadow = false, color = null, roughness = null } = {}) {
  const maxAnisotropy = 8

  root.traverse((object) => {
    if (!object.isMesh) return
    object.castShadow = castShadow
    object.receiveShadow = true

    const materials = Array.isArray(object.material) ? object.material : [object.material]
    for (const material of materials) {
      material.envMapIntensity = 0.25
      if (color) material.color.set(color)
      if (roughness != null) material.roughness = roughness
      for (const texture of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap, material.aoMap]) {
        if (texture) texture.anisotropy = maxAnisotropy
      }
    }
  })
}
