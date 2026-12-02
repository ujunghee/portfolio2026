import './style.css'
import { animate, stagger } from 'motion'
import { createExperience } from './webgl/sea/experience.js'

const canvas = document.querySelector('#webgl')
const header = document.querySelector('#site-header')
const loading = document.querySelector('#loading')
const depthLabel = document.querySelector('#depth-label')
const MAX_LOADING_MS = 3000

if (depthLabel) depthLabel.dataset.locked = '1'

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function splitLetters(nodes, className) {
  const chars = []
  nodes.forEach((node) => {
    const text = node.textContent || ''
    node.setAttribute('aria-label', text.trim())
    node.textContent = ''
    ;[...text].forEach((char) => {
      const span = document.createElement('span')
      span.className = className
      span.textContent = char === ' ' ? '\u00A0' : char
      node.appendChild(span)
      chars.push(span)
    })
  })
  return chars
}

const headerChars = header
  ? splitLetters([...header.querySelectorAll('.header-name, .header-nav a')], 'header-char')
  : []

async function fadeInScene() {
  const sceneFade = animate(
    canvas,
    { opacity: [0, 1] },
    { duration: 2.4, easing: [0.22, 1, 0.36, 1] },
  ).finished

  if (header) header.classList.add('is-ready')

  const headerFade = headerChars.length
    ? animate(
        headerChars,
        { opacity: [0, 1], transform: ['translateY(-14px)', 'translateY(0px)'] },
        {
          duration: 0.32,
          easing: [0.22, 1, 0.36, 1],
          delay: stagger(0.014),
        },
      ).finished
    : Promise.resolve()

  const depthChars = depthLabel
    ? splitLetters([depthLabel], 'depth-char')
    : []

  const depthFade = depthChars.length
    ? animate(
        depthChars,
        { opacity: [0, 1], transform: ['translateY(12px)', 'translateY(0px)'] },
        {
          duration: 0.38,
          easing: [0.22, 1, 0.36, 1],
          delay: stagger(0.03, { startDelay: 0.08 }),
        },
      ).finished.then(() => {
        if (!depthLabel) return
        depthLabel.textContent = depthLabel.getAttribute('aria-label') || '100m'
        depthLabel.dataset.locked = '0'
        window.dispatchEvent(new Event('scroll'))
      })
    : Promise.resolve()

  await Promise.all([sceneFade, headerFade, depthFade])
}

async function hideLoading() {
  if (!loading) return
  await animate(
    loading,
    { opacity: [1, 0] },
    { duration: 0.9, easing: [0.4, 0, 0.2, 1] },
  ).finished
  loading.classList.add('is-hidden')
  loading.setAttribute('aria-busy', 'false')
}

const loadPromise = createExperience(canvas).catch((error) => {
  console.error(error)
  if (loading) {
    loading.innerHTML = '<span id="loading-text">장면을 불러오지 못했습니다</span>'
  }
  throw error
})

Promise.race([loadPromise, wait(MAX_LOADING_MS)])
  .then(() => hideLoading())
  .then(() => loadPromise)
  .then(() => fadeInScene())
  .catch(() => {})
