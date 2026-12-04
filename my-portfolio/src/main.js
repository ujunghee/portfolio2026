import './style.css'
import { animate, stagger } from 'motion'
import { createExperience } from './webgl/sea/experience.js'
import { lenis, scrollToTop } from './scroll.js'

// Initialize the scene from shallow depth before reading scroll progress.
scrollToTop()
lenis.stop()
// The render loop reads Lenis directly. Redispatching native scroll here would
// feed back into Lenis.onNativeScroll and recurse on keyboard/native scrolling.

const canvas = document.querySelector('#webgl')
const header = document.querySelector('#site-header')
const loading = document.querySelector('#loading')
const depthLabel = document.querySelector('#depth-label')

async function showScrollCue() {
  const cue = document.querySelector('#scroll-cue')
  if (!cue) return
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const lines = [...cue.querySelectorAll('.scroll-cue-line-text')]
  const background = cue.querySelector('.scroll-cue-background')
  if (!background || lines.length < 2) {
    cue.remove()
    return
  }
  cue.style.visibility = 'visible'
  cue.style.opacity = '1'
  cue.setAttribute('aria-hidden', 'false')
  try {
    await Promise.all([
      animate(background, { opacity: [0, 1] }, {
        duration: reducedMotion ? 0 : 1.2,
        easing: [0.4, 0, 0.2, 1],
      }).finished,
      animate(lines[0], {
        opacity: [0, 1],
        transform: reducedMotion
          ? ['translateY(0%)', 'translateY(0%)']
          : ['translateY(110%)', 'translateY(0%)'],
      }, {
        duration: reducedMotion ? 0 : 0.8,
        delay: reducedMotion ? 0 : 0.2,
        easing: [0.22, 1, 0.36, 1],
      }).finished,
    ])
    await wait(1500)
    await Promise.all([
      animate(lines[0], {
        opacity: 0,
        transform: reducedMotion ? 'translateY(0%)' : 'translateY(-110%)',
      }, {
        duration: reducedMotion ? 0 : 0.65,
        easing: [0.45, 0, 0.2, 1],
      }).finished,
      animate(lines[1], {
        opacity: [0, 1],
        transform: reducedMotion
          ? ['translateY(0%)', 'translateY(0%)']
          : ['translateY(110%)', 'translateY(0%)'],
      }, {
        duration: reducedMotion ? 0 : 0.65,
        easing: [0.45, 0, 0.2, 1],
      }).finished,
    ])
    await wait(1500)
    await animate(background, { opacity: 0 }, {
      duration: reducedMotion ? 0 : 1,
      easing: [0.4, 0, 0.2, 1],
    }).finished
    await animate(lines[1], {
      opacity: 0,
      transform: reducedMotion ? 'translateY(0%)' : 'translateY(-110%)',
    }, {
      duration: reducedMotion ? 0 : 0.65,
      easing: [0.45, 0, 0.2, 1],
    }).finished
  } catch (error) {
    console.error(error)
  } finally {
    cue.remove()
  }
}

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

const headerName = header?.querySelector('.header-name')
const logoLines = headerName
  ? [...headerName.querySelectorAll('[data-logo-line]')]
  : []
const headerChars = header
  ? splitLetters([...header.querySelectorAll('.header-nav a')], 'header-char')
  : []

async function cycleHeaderLogo() {
  if (logoLines.length < 2) return
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let active = 0
  logoLines.forEach((line, index) => {
    line.classList.toggle('is-shown', index === 0)
    line.style.transform = index === 0 ? 'translateY(0%)' : 'translateY(110%)'
  })
  if (reducedMotion) return

  while (document.body.contains(logoLines[0])) {
    await wait(2600)
    const current = logoLines[active]
    const next = logoLines[(active + 1) % logoLines.length]
    await Promise.all([
      animate(current, {
        transform: ['translateY(0%)', 'translateY(-110%)'],
      }, {
        duration: 0.7,
        easing: [0.45, 0, 0.2, 1],
      }).finished,
      animate(next, {
        transform: ['translateY(110%)', 'translateY(0%)'],
      }, {
        duration: 0.7,
        easing: [0.22, 1, 0.36, 1],
      }).finished,
    ])
    current.classList.remove('is-shown')
    next.classList.add('is-shown')
    headerName?.setAttribute('aria-label', next.textContent.trim())
    active = (active + 1) % logoLines.length
  }
}

header?.querySelectorAll('.header-nav a').forEach((link) => {
  const tracks = []
  link.setAttribute('aria-label', link.getAttribute('aria-label').replaceAll('[', '').replaceAll(']', ''))
  link.querySelectorAll('.header-char').forEach((slot) => {
    const letter = slot.textContent
    slot.setAttribute('aria-hidden', 'true')
    if (letter === '[' || letter === ']') return
    slot.classList.add('nav-letter')
    const track = document.createElement('span')
    track.className = 'nav-letter-track'
    track.textContent = letter
    slot.replaceChildren(track)
    tracks.push(track)
  })

  let animations = []
  let hovering = false
  const updateHover = () => {
    const active = link.matches(':hover, :focus-visible')
    if (active === hovering) return
    hovering = active
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    animations.forEach((animation) => animation.stop())
    animations = tracks.map((track, index) => {
      const drift = index % 2 ? 1 : -1
      const lift = 3 + (index % 3) * 0.8
      return active && !reducedMotion
        ? animate(track, {
          y: [null, -lift, -lift * 0.45, 0],
          x: [null, drift * 0.9, -drift * 0.6, 0],
          rotate: [null, drift * 5, -drift * 3, 0],
        }, {
          duration: 2.6 + (index % 3) * 0.35,
          delay: index * 0.055,
          repeat: Infinity,
          ease: 'easeInOut',
        })
        : animate(track, { x: 0, y: 0, rotate: 0 }, {
          duration: reducedMotion ? 0 : 0.8,
          ease: [0.22, 1, 0.36, 1],
        })
    })
  }
  link.addEventListener('pointerenter', updateHover)
  link.addEventListener('pointerleave', updateHover)
  link.addEventListener('focus', updateHover)
  link.addEventListener('blur', updateHover)
})

async function fadeInScene() {
  const sceneFade = animate(
    canvas,
    { opacity: [0, 1] },
    { duration: 2.4, easing: [0.22, 1, 0.36, 1] },
  ).finished

  if (header) header.classList.add('is-ready')

  const logoFade = headerName
    ? animate(
        headerName,
        { opacity: [0, 1], transform: ['translateY(10px)', 'translateY(0px)'] },
        { duration: 0.45, easing: [0.22, 1, 0.36, 1] },
      ).finished
    : Promise.resolve()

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
        depthLabel.textContent = depthLabel.getAttribute('aria-label') || '15m'
        depthLabel.dataset.locked = '0'
      })
    : Promise.resolve()

  await Promise.all([sceneFade, logoFade, headerFade, depthFade])
  void cycleHeaderLogo()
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

async function startExperience() {
  try {
    // Resolves only after every asset, seabed build, GPU warm, and first frame.
    await createExperience(canvas)
    lenis.start()
    // cue must start as loading fades — not after, or it can get skipped/hidden
    await Promise.all([hideLoading(), fadeInScene(), showScrollCue()])
  } catch (error) {
    if (error?.name === 'ExperienceCancelled') return
    console.error(error)
    if (loading) {
      loading.classList.remove('is-hidden')
      loading.style.opacity = '1'
      loading.setAttribute('aria-busy', 'false')
      loading.setAttribute('role', 'alert')
      loading.setAttribute('aria-label', '장면 로딩 실패')
      const message = document.createElement('div')
      message.style.color = '#17354b'
      message.style.textAlign = 'center'
      const text = document.createElement('p')
      text.textContent = '장면을 불러오지 못했습니다. 다시 시도해 주세요.'
      const retry = document.createElement('button')
      retry.type = 'button'
      retry.textContent = '다시 불러오기'
      retry.addEventListener('click', () => window.location.reload())
      message.append(text, retry)
      loading.replaceChildren(message)
    }
  }
}

void startExperience()
