import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  NormalBlending,
  Points,
  PointsMaterial,
  TextureLoader,
} from 'three'

function makePoints({ count, map, size, opacity, color, additive = false, spread }) {
  const positions = new Float32Array(count * 3)
  const speeds = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * spread.x
    positions[i * 3 + 1] = -Math.random() * spread.y
    positions[i * 3 + 2] = (Math.random() - 0.5) * spread.z
    speeds[i] = spread.speed * (0.4 + Math.random())
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  const material = new PointsMaterial({
    color,
    size,
    map,
    transparent: true,
    opacity,
    depthWrite: false,
    sizeAttenuation: true,
    blending: additive ? AdditiveBlending : NormalBlending,
  })
  const points = new Points(geometry, material)
  points.frustumCulled = false
  return { points, speeds, spread }
}

export async function createParticles() {
  const bubblesMap = await new TextureLoader().loadAsync('/textures/BubbleSimple.png')
  const dust = makePoints({
    count: 900,
    map: bubblesMap,
    size: 0.16,
    opacity: 0.28,
    color: '#d7fff4',
    additive: true,
    spread: { x: 80, y: 420, z: 260, speed: 0.25 },
  })
  const motes = makePoints({
    count: 420,
    map: bubblesMap,
    size: 0.45,
    opacity: 0.4,
    color: '#f4fff8',
    additive: true,
    spread: { x: 50, y: 420, z: 180, speed: 0.55 },
  })
  const bubbles = makePoints({
    count: 260,
    map: bubblesMap,
    size: 0.9,
    opacity: 0.72,
    color: '#ffffff',
    spread: { x: 36, y: 80, z: 36, speed: 1.6 },
  })
  return {
    points: [dust.points, motes.points, bubbles.points],
    update(delta, anchor) {
      ;[dust, motes, bubbles].forEach((layer, index) => {
        const position = layer.points.geometry.attributes.position
        const aroundCamera = index === 2
        for (let i = 0; i < layer.speeds.length; i += 1) {
          let y = position.getY(i) + layer.speeds[i] * delta
          const limit = aroundCamera ? anchor.y + 6 : 1
          if (y > limit) {
            y = aroundCamera ? anchor.y - 10 - Math.random() * 50 : -Math.random() * layer.spread.y
            position.setX(i, anchor.x + (Math.random() - 0.5) * layer.spread.x)
            position.setZ(i, anchor.z + (Math.random() - 0.5) * layer.spread.z)
          }
          position.setY(i, y)
        }
        position.needsUpdate = true
      })
    },
  }
}
