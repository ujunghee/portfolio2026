import Lenis from 'lenis'
import 'lenis/dist/lenis.css'

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const lenis = new Lenis({
  // soft but snappier descent
  lerp: reducedMotion ? 1 : 0.11,
  smoothWheel: !reducedMotion,
  syncTouch: false,
  touchMultiplier: 1.45,
  wheelMultiplier: 1.2,
  autoRaf: false,
})

export function getScrollY() {
  return lenis.scroll
}

export function getScrollProgress() {
  const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1)
  return Math.min(Math.max(lenis.scroll / maxScroll, 0), 1)
}

export function tickScroll(time) {
  lenis.raf(time)
}

export function scrollByDelta(deltaY) {
  // canvas owns the wheel — nudge distance a bit so descent doesn't crawl
  lenis.scrollTo(lenis.scroll + deltaY * 1.4, { programmatic: true })
}

export function scrollToTop() {
  lenis.scrollTo(0, { immediate: true })
}
