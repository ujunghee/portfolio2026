import {
  AnimationMixer,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from 'three'
import { loadModel, prepareMaterials } from '../loadModel.js'
import { measureWorldBox } from '../measure.js'
import { PROJECTS } from './projects.js'

const FISH_COUNT = 28

const CREATURES = [
  { url: '/models/turtle.glb', key: 'turtle', size: 2.6, at: 0.08, from: -1, span: 16, pace: 2.2, pitch: 0.16, roll: 0.1 },
  { url: '/models/jellyfish.glb', key: 'jellyfish', size: 2.1, at: 0.2, from: 1, span: 7, pace: 1.5, pitch: 0.05, roll: 0.04, pulse: true },
  { url: '/models/school_of_fish.glb', key: 'school-a', size: 6.5, at: 0.32, from: -1, span: 14, pace: 2.4, pitch: 0.12, roll: 0.14 },
  { url: '/models/lanternfish.glb', key: 'lanternfish', size: 1.15, at: 0.44, from: 1, span: 12, pace: 3.2, pitch: 0.2, roll: 0.22 },
  { url: '/models/school_of_fish_two.glb', key: 'school-b', size: 5.5, at: 0.56, from: -1, span: 13, pace: 2.6, pitch: 0.14, roll: 0.16 },
  { url: '/models/blue_whale_-_textured.glb', key: 'whale', size: 16, at: 0.68, from: 1, span: 22, pace: 0.85, pitch: 0.05, roll: 0.04 },
  { url: '/models/octopus.glb', key: 'octopus', size: 2.5, at: 0.8, from: -1, span: 9, pace: 1.4, pitch: 0.1, roll: 0.12 },
  { url: '/models/anglerfish.glb', key: 'anglerfish', size: 1.7, at: 0.92, from: 1, span: 11, pace: 1.8, pitch: 0.14, roll: 0.1 },
]

function dampAngle(current, target, delta, sharpness) {
  const deltaAngle = Math.atan2(Math.sin(target - current), Math.cos(target - current))
  return current + deltaAngle * (1 - Math.exp(-sharpness * delta))
}

function normalize(model, size) {
  let box = measureWorldBox(model)
  let dims = box.getSize(new Vector3())
  model.scale.multiplyScalar(size / Math.max(dims.x, dims.y, dims.z, 0.001))
  model.updateMatrixWorld(true)
  box = measureWorldBox(model)
  dims = box.getSize(new Vector3())
  if (dims.x > dims.z * 1.12 && dims.x > dims.y * 0.75) model.rotateY(Math.PI / 2)
  model.updateMatrixWorld(true)
  box = measureWorldBox(model)
  model.position.sub(box.getCenter(new Vector3()))
}

function addHitbox(holder, key, radius) {
  const hitbox = new Mesh(
    new SphereGeometry(Math.max(radius, 1.4), 10, 8),
    new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
  )
  hitbox.userData.project = key
  hitbox.name = `${key}-hit`
  holder.add(hitbox)
  return hitbox
}

function crossing(progress, at) {
  const span = 0.09
  return Math.min(Math.max((progress - (at - span)) / (span * 2), 0), 1)
}

function fishSchool(gltf, anchor) {
  let source = null
  gltf.scene.traverse((object) => {
    if (object.isMesh && !source) source = object
  })
  source.updateWorldMatrix(true, false)
  const geometry = source.geometry.clone()
  geometry.applyMatrix4(source.matrixWorld)
  geometry.computeBoundingBox()
  const size = geometry.boundingBox.getSize(new Vector3())
  if (size.x >= size.y && size.x >= size.z) geometry.rotateY(Math.PI / 2)
  geometry.computeBoundingBox()
  const fitted = geometry.boundingBox.getSize(new Vector3())
  const center = geometry.boundingBox.getCenter(new Vector3())
  const scale = 0.72 / Math.max(fitted.x, fitted.y, fitted.z)
  geometry.translate(-center.x, -center.y, -center.z)
  geometry.scale(scale, scale, scale)

  const school = new InstancedMesh(geometry, source.material, FISH_COUNT)
  school.name = 'fish-school'
  school.frustumCulled = false
  const members = Array.from({ length: FISH_COUNT }, (_, index) => ({
    lane: (index % 7) - 3,
    row: Math.floor(index / 7),
    phase: index * 0.55,
  }))
  const group = new Group()
  group.name = 'school'
  group.position.copy(anchor)
  group.add(school)
  const dummy = new Object3D()

  return {
    group,
    update(time, delta, progress = 0) {
      const pass = crossing(progress, 0.34)
      const direction = -1
      group.position.set(
        anchor.x + direction * (14 - pass * 28),
        anchor.y + 2.4 + Math.sin(time * 1.4) * 0.45,
        anchor.z - 1.5,
      )
      group.rotation.y = direction < 0 ? Math.PI / 2 : -Math.PI / 2
      group.rotation.z = Math.sin(time * 2.2) * 0.08
      members.forEach((member, index) => {
        const flick = Math.sin(time * 7 + member.phase)
        dummy.position.set(
          -member.row * 0.55 + flick * 0.04,
          member.lane * 0.32 + Math.sin(time * 3 + member.phase) * 0.12,
          (index % 3) * 0.2,
        )
        dummy.rotation.set(Math.sin(time * 4 + member.phase) * 0.12, 0, flick * 0.45)
        dummy.updateMatrix()
        school.setMatrixAt(index, dummy.matrix)
      })
      school.instanceMatrix.needsUpdate = true
    },
  }
}

export async function createLife(pointAt, onProgress) {
  const group = new Group()
  group.name = 'life'
  const mixers = []
  const motions = []
  const clickables = []
  const markers = []
  const anchor = new Vector3()
  let finished = 0

  async function place(spec) {
    const gltf = await loadModel(spec.url)
    prepareMaterials(gltf.scene)
    const model = gltf.scene
    if (gltf.animations?.length) {
      const mixer = new AnimationMixer(model)
      gltf.animations.forEach((clip) => mixer.clipAction(clip).play())
      mixer.update(0.02)
      mixers.push(mixer)
    }
    normalize(model, spec.size)
    const holder = new Group()
    holder.name = spec.key
    holder.add(model)
    pointAt(spec.at, anchor)
    const home = anchor.clone()
    holder.position.copy(home)
    group.add(holder)
    const baseScale = model.scale.x

    const project = PROJECTS[spec.key]
    if (project) {
      clickables.push(addHitbox(holder, spec.key, Math.min(Math.max(spec.size * 0.34, 1.2), 4.2)))
      markers.push({ object: holder, key: spec.key, title: project.title, at: spec.at })
    }

    let yaw = spec.from > 0 ? -Math.PI / 2 : Math.PI / 2
    motions.push((time, delta, progress) => {
      const pass = crossing(progress, spec.at)
      const swim = time * spec.pace
      const travel = spec.from * (spec.span * 0.5 - pass * spec.span)
      const previousX = holder.position.x
      holder.position.set(
        home.x + travel + Math.sin(swim * 0.65) * 0.35,
        home.y + 2.6 + Math.sin(swim * 1.7) * (spec.pulse ? 0.9 : 0.45),
        home.z - 2 + Math.cos(swim * 0.5) * 0.4,
      )
      const targetYaw = spec.from > 0 ? -Math.PI / 2 : Math.PI / 2
      yaw = dampAngle(yaw, targetYaw, delta, 3)
      const bank = Math.max(-0.35, Math.min(0.35, (previousX - holder.position.x) * -0.35))
      holder.rotation.y = yaw
      holder.rotation.z = bank
      model.rotation.x = Math.sin(swim) * spec.pitch
      model.rotation.z = Math.sin(swim + 0.7) * spec.roll
      if (spec.pulse) model.scale.y = baseScale * (1 + Math.sin(swim) * 0.14)
    })
  }

  const jobs = [
    ...CREATURES.map((spec) => async () => place(spec)),
    async () => {
      const gltf = await loadModel('/models/fish.glb')
      prepareMaterials(gltf.scene)
      pointAt(0.34, anchor)
      const school = fishSchool(gltf, anchor)
      group.add(school.group)
      motions.push(school.update)
    },
  ]

  const queue = [...jobs]
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const job = queue.shift()
      try {
        await job()
      } catch (error) {
        console.warn('A creature could not be placed.', error)
      }
      finished += 1
      onProgress?.(finished, jobs.length)
    }
  }))

  return {
    group,
    clickables,
    markers,
    update(time, delta, progress = 0) {
      mixers.forEach((mixer) => mixer.update(delta))
      motions.forEach((motion) => motion(time, delta, progress))
      markers.forEach((marker) => {
        marker.active = Math.abs(progress - marker.at) < 0.07
      })
    },
  }
}
