import {
  AnimationMixer,
  CanvasTexture,
  Group,
  BufferAttribute,
  BufferGeometry,
  Points,
  PointsMaterial,
  SpotLight,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
} from 'three'
import { loadModel, prepareMaterials } from '../loadModel.js'
import { facingYaw, measureWorldBox } from '../measure.js'

const DIVE_PITCH = 1.05
const HOVER_PITCH = 0.08

function tankBubbles() {
  const count = 48
  const positions = new Float32Array(count * 3)
  const speeds = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 0.18
    positions[i * 3 + 1] = Math.random() * 1.4
    positions[i * 3 + 2] = (Math.random() - 0.5) * 0.18
    speeds[i] = 0.6 + Math.random() * 0.8
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 30)
  gradient.addColorStop(0, 'rgba(255,255,255,0.95)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  const points = new Points(geometry, new PointsMaterial({
    color: '#ffffff',
    map: new CanvasTexture(canvas),
    size: 0.16,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    sizeAttenuation: true,
  }))
  points.frustumCulled = false
  points.userData.speeds = speeds
  return points
}

function centerModel(model, height) {
  model.updateMatrixWorld(true)
  const box = measureWorldBox(model)
  const size = Math.max(box.max.y - box.min.y, box.max.x - box.min.x, box.max.z - box.min.z, 0.001)
  model.scale.multiplyScalar(height / (box.max.y - box.min.y || size))
  model.updateMatrixWorld(true)
  const fitted = measureWorldBox(model)
  model.position.x -= (fitted.min.x + fitted.max.x) / 2
  model.position.z -= (fitted.min.z + fitted.max.z) / 2
  model.position.y -= fitted.min.y
}

export function createDiverController() {
  const group = new Group()
  group.name = 'diver'
  const pivot = new Group()
  group.add(pivot)

  const lamp = new SpotLight('#e7f4ff', 0, 46, Math.PI / 5.2, 0.45, 1.2)
  lamp.position.set(0.2, 1.45, 0.35)
  lamp.target.position.set(0.1, 0.7, 2.4)
  const bulb = new Mesh(
    new SphereGeometry(0.045, 8, 8),
    new MeshBasicMaterial({ color: '#f5fbff' }),
  )
  bulb.position.copy(lamp.position)
  pivot.add(lamp, lamp.target, bulb)

  const bubbles = tankBubbles()
  bubbles.position.set(0, 1.15, -0.25)
  group.add(bubbles)

  const state = {
    ready: false,
    mixer: null,
    actions: {},
    pitch: HOVER_PITCH,
  }

  async function load() {
    try {
      const gltf = await loadModel('/models/diver.glb')
      const model = gltf.scene
      prepareMaterials(model, { castShadow: true })
      if (gltf.animations?.length) {
        state.mixer = new AnimationMixer(model)
        gltf.animations.forEach((clip) => {
          const trimmed = clip.clone()
          trimmed.tracks = trimmed.tracks.filter((track) => !track.name.endsWith('Hips.position'))
          state.actions[clip.name] = state.mixer.clipAction(trimmed)
        })
        const idle = state.actions.idle || state.actions[gltf.animations[0].name]
        idle?.play()
        state.mixer.update(0)
      }
      centerModel(model, 1.78)
      model.rotation.y = -facingYaw(model)
      pivot.add(model)
      state.ready = true
    } catch (error) {
      console.info('diver.glb is not in public/models yet. The dive path keeps running.', error?.message || error)
    }
  }

  function play(name) {
    const next = state.actions[name]
    if (!next || next.isRunning()) return
    Object.values(state.actions).forEach((action) => {
      if (action !== next) action.fadeOut(0.35)
    })
    next.reset().fadeIn(0.35).play()
  }

  function update(delta, { scrolling, depthMeters }) {
    state.mixer?.update(delta)
    const targetPitch = scrolling ? DIVE_PITCH : HOVER_PITCH
    state.pitch += (targetPitch - state.pitch) * (1 - Math.exp(-3.2 * delta))
    pivot.rotation.x = state.pitch
    bubbles.position.set(0, 1.15 - Math.sin(state.pitch) * 0.35, -0.25 - Math.sin(state.pitch) * 0.45)
    if (state.ready) play(scrolling ? (state.actions.fall ? 'fall' : 'drift') : 'idle')

    const deep = depthMeters >= 1000
    lamp.intensity = deep ? 90 : 0
    bulb.visible = deep

    const position = bubbles.geometry.attributes.position
    const speeds = bubbles.userData.speeds
    for (let i = 0; i < speeds.length; i += 1) {
      let y = position.getY(i) + speeds[i] * delta
      if (y > 1.8) {
        y = 0
        position.setX(i, (Math.random() - 0.5) * 0.16)
        position.setZ(i, (Math.random() - 0.5) * 0.16)
      }
      position.setY(i, y)
    }
    position.needsUpdate = true
  }

  return { group, load, update, get ready() { return state.ready } }
}
