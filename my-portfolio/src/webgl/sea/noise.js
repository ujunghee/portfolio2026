function hash(x, z) {
  const value = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return value - Math.floor(value)
}

function noise(x, z) {
  const x0 = Math.floor(x)
  const z0 = Math.floor(z)
  const tx = x - x0
  const tz = z - z0
  const sx = tx * tx * (3 - 2 * tx)
  const sz = tz * tz * (3 - 2 * tz)
  const a = hash(x0, z0)
  const b = hash(x0 + 1, z0)
  const c = hash(x0, z0 + 1)
  const d = hash(x0 + 1, z0 + 1)
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz
}

export function fbm(x, z) {
  let amplitude = 0.5
  let sum = 0
  let frequency = 1
  for (let i = 0; i < 5; i += 1) {
    sum += noise(x * frequency, z * frequency) * amplitude
    frequency *= 2.02
    amplitude *= 0.5
  }
  return sum
}

export function terrainHeight(x, z) {
  if (z > 6) {
    const shore = Math.min(Math.max((z - 6) / 28, 0), 1)
    return -1.5 + shore * shore * 9 + (fbm(x * 0.08, z * 0.08) - 0.4) * 2.2
  }
  const along = Math.min(Math.max(-z / 230, 0), 1)
  const base = -18 - along * 378
  const dunes = (fbm(x * 0.045, z * 0.03) - 0.35) * (7 + along * 16)
  const trench = Math.exp(-((x * x) / 900)) * -6 * along
  return base + dunes + trench
}

export function canyonHalfWidth(z) {
  return 22 + fbm(z * 0.02, 2.2) * 10 + Math.sin(z * 0.015) * 4
}
