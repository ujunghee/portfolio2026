import { DoubleSide, Raycaster, Vector3 } from 'three'
import { loadModel, prepareMaterials } from '../loadModel.js'
import { measureWorldBox } from '../measure.js'

const TARGET_SPAN = 460

async function loadMapFile() {
  try {
    return await loadModel('/models/ocean_map.glb')
  } catch (error) {
    console.warn('ocean_map.glb is not in public/models. Using underwater_environment.glb.', error?.message || error)
    return loadModel('/models/underwater_environment.glb')
  }
}

function withDoubleSides(root, probe) {
  const previous = []
  root.traverse((object) => {
    if (!object.isMesh) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    materials.forEach((material) => {
      previous.push([material, material.side])
      material.side = DoubleSide
    })
  })
  const result = probe()
  previous.forEach(([material, side]) => {
    material.side = side
  })
  return result
}

function findOpenPoint(root, box) {
  return withDoubleSides(root, () => {
    const raycaster = new Raycaster()
    const origin = new Vector3()
    const down = new Vector3(0, -1, 0)
    const size = box.getSize(new Vector3())
    const hits = []
    const steps = 7
    for (let iz = 0; iz < steps; iz += 1) {
      for (let ix = 0; ix < steps; ix += 1) {
        origin.set(
          box.min.x + (size.x * (ix + 0.5)) / steps,
          box.max.y + 30,
          box.min.z + (size.z * (iz + 0.5)) / steps,
        )
        raycaster.set(origin, down)
        const hit = raycaster.intersectObject(root, true)[0]
        if (hit) hits.push(hit.point.clone())
      }
    }
    if (!hits.length) return box.getCenter(new Vector3())
    const heights = hits.map((point) => point.y).sort((a, b) => a - b)
    const median = heights[Math.floor(heights.length * 0.4)]
    const seabed = hits.filter((point) => point.y <= median + size.y * 0.08)
    const sample = seabed.length ? seabed : hits
    const open = new Vector3()
    sample.forEach((point) => open.add(point))
    open.multiplyScalar(1 / sample.length)
    open.y += 12
    const directions = [
      new Vector3(1, 0, 0), new Vector3(-1, 0, 0),
      new Vector3(0, 1, 0), new Vector3(0, -1, 0),
      new Vector3(0, 0, 1), new Vector3(0, 0, -1),
    ]
    const clearanceAt = (point) => {
      let nearest = Infinity
      directions.forEach((direction) => {
        raycaster.set(point, direction)
        const hit = raycaster.intersectObject(root, true)[0]
        nearest = Math.min(nearest, hit?.distance ?? 999)
      })
      return nearest
    }
    for (let step = 0; step < 24 && clearanceAt(open) < 14; step += 1) open.y += 6
    return { open, floorY: median }
  })
}

export async function createOceanMap() {
  const gltf = await loadMapFile()
  const model = gltf.scene
  model.name = 'ocean-map'
  prepareMaterials(model)

  const raw = measureWorldBox(model)
  const rawSize = raw.getSize(new Vector3())
  model.scale.setScalar(TARGET_SPAN / Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001))
  model.updateMatrixWorld(true)

  let box = measureWorldBox(model)
  const center = box.getCenter(new Vector3())
  model.position.x -= center.x
  model.position.z -= center.z
  model.updateMatrixWorld(true)

  box = measureWorldBox(model)
  const surveyed = findOpenPoint(model, box)
  const open = surveyed.open
  model.position.x -= open.x
  model.position.y += -5 - open.y
  model.position.z -= open.z
  model.updateMatrixWorld(true)

  box = measureWorldBox(model)
  const size = box.getSize(new Vector3())
  const endY = -78

  return {
    model,
    box,
    pointAt(progress, target) {
      const t = Math.min(Math.max(progress, 0), 1)
      const eased = t * t * (3 - 2 * t)
      target.set(
        Math.sin(eased * Math.PI) * 8,
        -5 + (endY - -5) * eased,
        -Math.min(18, size.z * 0.05) * eased,
      )
      return target
    },
  }
}
