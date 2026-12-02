import { DirectionalLight, HemisphereLight } from 'three'
import { palette } from './palette.js'

export function createLighting() {
  const hemisphere = new HemisphereLight(palette.skyLight, palette.ground, 1.45)
  hemisphere.name = 'sky-fill'

  const sun = new DirectionalLight(palette.sun, 2.85)
  sun.name = 'sun'
  sun.position.set(36, 58, 48)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.near = 10
  sun.shadow.camera.far = 180
  sun.shadow.camera.left = -36
  sun.shadow.camera.right = 36
  sun.shadow.camera.top = 36
  sun.shadow.camera.bottom = -36
  sun.shadow.bias = -0.0002
  sun.shadow.normalBias = 0.04

  const fill = new DirectionalLight(palette.fill, 0.9)
  fill.name = 'back-fill'
  fill.position.set(-12, 10, -24)

  return { hemisphere, sun, fill }
}
