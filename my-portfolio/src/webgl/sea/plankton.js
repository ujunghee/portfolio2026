import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Points,
  PointsMaterial,
  TextureLoader,
} from 'three'

function layer({ count, size, opacity, spread, speed, map }) {
  const positions = new Float32Array(count * 3)
  const drift = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * spread.x
    positions[i * 3 + 1] = (Math.random() - 0.5) * spread.y
    positions[i * 3 + 2] = (Math.random() - 0.5) * spread.z
    drift[i] = speed * (0.4 + Math.random())
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  const points = new Points(geometry, new PointsMaterial({
    map,
    color: '#d7fff4',
    size,
    transparent: true,
    opacity,
    alphaTest: 0.2,
    depthWrite: false,
    sizeAttenuation: true,
    blending: AdditiveBlending,
  }))
  points.frustumCulled = false
  return { points, drift, spread }
}

export async function createPlankton() {
  const map = await new TextureLoader().loadAsync('/textures/BubbleSimple.png')
  const near = layer({
    count: 36,
    size: 0.32,
    opacity: 0.4,
    speed: 0.35,
    spread: { x: 10, y: 7, z: 16 },
    map,
  })
  const far = layer({
    count: 260,
    size: 0.045,
    opacity: 0.22,
    speed: 0.08,
    spread: { x: 48, y: 28, z: 70 },
    map,
  })

  function driftLayer(entry, anchor, delta) {
    const position = entry.points.geometry.attributes.position
    for (let i = 0; i < entry.drift.length; i += 1) {
      let y = position.getY(i) + entry.drift[i] * delta
      if (y > entry.spread.y * 0.5) {
        y = -entry.spread.y * 0.5
        position.setX(i, (Math.random() - 0.5) * entry.spread.x)
        position.setZ(i, (Math.random() - 0.5) * entry.spread.z)
      }
      position.setY(i, y)
    }
    position.needsUpdate = true
    entry.points.position.copy(anchor)
  }

  return {
    points: [near.points, far.points],
    update(anchor, delta) {
      driftLayer(near, anchor, delta)
      driftLayer(far, anchor, delta)
    },
  }
}
