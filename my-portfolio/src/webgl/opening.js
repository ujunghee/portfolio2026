import { AnimationMixer, Group, Raycaster, Vector3 } from 'three'
import { loadModel, prepareMaterials } from './loadModel.js'
import { facingYaw, fitHeight, measureWorldBox } from './measure.js'
import { createSeabed } from './seabed.js'
import { createShore } from './shore.js'

const CLIFF_HEIGHT = 12
const DIVER_HEIGHT = 1.78
const WATERLINE = 2.6
const raycaster = new Raycaster()
const rayOrigin = new Vector3()
const rayDirection = new Vector3(0, -1, 0)
const center = new Vector3()

function plant(object) {
  const box = measureWorldBox(object)
  box.getCenter(center)
  object.position.x -= center.x
  object.position.z -= center.z
  object.position.y -= box.min.y
  object.updateMatrixWorld(true)
}

function findStandPoint(cliff) {
  const box = measureWorldBox(cliff)
  const size = box.getSize(new Vector3())
  let best = null

  const zStart = box.max.z - size.z * 0.36
  const zEnd = box.max.z - size.z * 0.1
  const xStart = box.min.x + size.x * 0.36
  const xEnd = box.max.x - size.x * 0.36

  for (let z = zStart; z <= zEnd; z += Math.max(size.z * 0.045, 0.4)) {
    for (let x = xStart; x <= xEnd; x += Math.max(size.x * 0.07, 0.4)) {
      rayOrigin.set(x, box.max.y + 30, z)
      raycaster.set(rayOrigin, rayDirection)
      const hit = raycaster.intersectObject(cliff, true)[0]
      if (!hit) continue
      if (!best || hit.point.y > best.y) best = hit.point.clone()
    }
  }

  if (best) return best
  return new Vector3(0, box.max.y, box.max.z - size.z * 0.2)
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

export async function createOpening() {
  const [cliffFile, diverFile] = await Promise.all([
    loadModel('/models/cliff.glb'),
    loadModel('/models/diver.glb'),
  ])

  const cliff = new Group()
  cliff.name = 'cliff'
  cliff.add(cliffFile.scene)
  prepareMaterials(cliffFile.scene, { castShadow: true, color: '#c9bfb2', roughness: 0.9 })
  plant(cliffFile.scene)
  fitHeight(cliff, CLIFF_HEIGHT)
  cliff.position.y = -WATERLINE

  const diverModel = diverFile.scene
  const diver = new Group()
  diver.name = 'diver'
  diver.add(diverModel)
  prepareMaterials(diverModel, { castShadow: true })

  const mixer = playIdle(diverModel, diverFile.animations)
  plant(diverModel)
  fitHeight(diver, DIVER_HEIGHT)
  diver.rotation.y = -facingYaw(diver)

  const stand = findStandPoint(cliff)
  diver.position.copy(stand)
  diver.position.y += 0.02

  const cameraPosition = new Vector3(stand.x + 0.35, stand.y + 2.45, stand.z - 8.2)
  const lookTarget = new Vector3(stand.x, stand.y + 0.15, stand.z + 16)
  const shoreZ = measureWorldBox(cliff).max.z - 0.4
  const seabed = createSeabed(shoreZ, stand.x)
  const shore = createShore({ cliff, shoreZ, stand })

  return { cliff, diver, mixer, cameraPosition, lookTarget, seabed, shore, shoreZ }
}
