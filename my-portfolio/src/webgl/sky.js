import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three'
import { palette } from './palette.js'

const vertexShader = /* glsl */ `
  varying vec3 vDirection;

  void main() {
    vDirection = position;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  varying vec3 vDirection;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 cell = floor(p);
    vec2 fraction = fract(p);
    fraction = fraction * fraction * (3.0 - 2.0 * fraction);
    float a = hash(cell);
    float b = hash(cell + vec2(1.0, 0.0));
    float c = hash(cell + vec2(0.0, 1.0));
    float d = hash(cell + vec2(1.0, 1.0));
    return mix(mix(a, b, fraction.x), mix(c, d, fraction.x), fraction.y);
  }

  float cloudsNoise(vec2 p) {
    float value = 0.0;
    float weight = 0.55;
    for (int i = 0; i < 5; i += 1) {
      value += noise(p) * weight;
      p = p * 2.05 + vec2(1.7, 9.2);
      weight *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 direction = normalize(vDirection);
    float height = direction.y;
    float gradient = smoothstep(-0.04, 0.62, height);
    vec3 color = mix(uHorizon, uZenith, pow(gradient, 0.85));

    vec2 cloudUv = direction.xz / max(height + 0.42, 0.12);
    cloudUv += vec2(uTime * 0.012, uTime * 0.004);
    float banks = cloudsNoise(cloudUv * 0.85);
    float puffs = cloudsNoise(cloudUv * 1.8 + vec2(4.0, 2.0));
    float lower = cloudsNoise(cloudUv * 2.3 + vec2(8.0, 3.2));
    float cover = smoothstep(0.4, 0.6, banks * 0.7 + puffs * 0.42);
    float lowerCover = smoothstep(0.56, 0.72, lower);
    lowerCover *= smoothstep(0.08, 0.26, height) * smoothstep(0.58, 0.28, height);
    cover = max(cover, lowerCover);
    cover *= smoothstep(0.0, 0.16, height);
    cover *= smoothstep(0.95, 0.34, height);

    vec3 cloud = mix(vec3(0.86, 0.93, 0.98), vec3(1.0, 0.995, 0.98), puffs);
    color = mix(color, cloud, cover * 0.92);

    gl_FragColor = vec4(color, 1.0);
  }
`

export function createSky() {
  const geometry = new SphereGeometry(2400, 48, 32)
  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uZenith: { value: palette.zenith },
      uHorizon: { value: palette.horizon },
    },
    vertexShader,
    fragmentShader,
    side: BackSide,
    depthWrite: false,
  })

  const sky = new Mesh(geometry, material)
  sky.name = 'sky'
  sky.frustumCulled = false
  sky.renderOrder = -1
  return sky
}
