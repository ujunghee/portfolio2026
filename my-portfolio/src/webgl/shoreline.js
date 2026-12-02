export const shorelineGlsl = /* glsl */ `
  uniform float uShoreZ;

  float seabedHeightAt(vec2 p) {
    float dist = max(p.y - uShoreZ, 0.0);
    float shelf = clamp(dist / 110.0, 0.0, 1.0);
    float dunes = sin(p.x * 0.21) * cos(p.y * 0.13) * 0.22;
    return -0.32 - pow(shelf, 2.15) * 6.2 + dunes * (1.0 - clamp(dist / 55.0, 0.0, 1.0));
  }
`

export function seabedHeightAt(x, z, shoreZ) {
  const dist = Math.max(z - shoreZ, 0)
  const shelf = Math.min(dist / 110, 1)
  const dunes = Math.sin(x * 0.21) * Math.cos(z * 0.13) * 0.22
  return -0.32 - Math.pow(shelf, 2.15) * 6.2 + dunes * (1 - Math.min(dist / 55, 1))
}
