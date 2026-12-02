import {
  AgXToneMapping,
  SRGBColorSpace,
  Timer,
  WebGLRenderer,
} from 'three'
import { createVoyage } from './skerra/voyage.js'

export function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}

export async function startExperience(canvas) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = AgXToneMapping
  renderer.toneMappingExposure = 1
  renderer.shadowMap.enabled = true

  const voyage = await createVoyage(renderer)
  const hint = document.querySelector('.enter-hint')
  const timer = new Timer()
  timer.connect(document)
  if (reducedMotion) timer.setTimescale(0)
  let frame = 0

  const resize = () => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setSize(window.innerWidth, window.innerHeight)
    voyage.resize(window.innerWidth, window.innerHeight)
  }

  const onWheel = (event) => {
    voyage.addScroll(event.deltaY)
  }

  const render = () => {
    timer.update()
    const delta = Math.min(timer.getDelta(), 0.05)
    voyage.update(delta, timer.getElapsed())
    if (hint) {
      hint.textContent = voyage.progress > 0.72 ? '비치 클럽' : '스크롤하면 배 안으로 들어갑니다'
      hint.style.opacity = voyage.progress > 0.92 ? '0' : '1'
    }
    renderer.render(voyage.scene, voyage.camera)
    voyage.renderMirror()
    frame = requestAnimationFrame(render)
  }

  window.addEventListener('resize', resize)
  window.addEventListener('wheel', onWheel, { passive: true })
  document.body.classList.add('is-ready')
  render()

  const destroy = () => {
    cancelAnimationFrame(frame)
    window.removeEventListener('resize', resize)
    window.removeEventListener('wheel', onWheel)
    timer.dispose()
    voyage.dispose()
    renderer.dispose()
  }

  if (import.meta.hot) import.meta.hot.dispose(destroy)
  return { destroy }
}
