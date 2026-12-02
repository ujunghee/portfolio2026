import { Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three'
import { shorelineGlsl } from './shoreline.js'

const vertexShader = /* glsl */ `
  varying vec3 vWorld;

  ${shorelineGlsl}

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    worldPosition.y = seabedHeightAt(worldPosition.xz);
    vWorld = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDirection;
  varying vec3 vWorld;

  ${shorelineGlsl}

  float ripple(vec2 p) {
    float fine = sin(p.x * 1.7 + p.y * 0.8) * sin(p.y * 1.4 - p.x * 0.4);
    float broad = sin(p.x * 0.22 + 1.7) * cos(p.y * 0.18);
    return fine * 0.035 + broad * 0.08;
  }

  void main() {
    vec2 xz = vWorld.xz;
    float floorY = seabedHeightAt(xz);
    float depth = clamp((-floorY - 0.2) / 7.0, 0.0, 1.0);
    float sampleDistance = 0.35;
    float left = ripple(xz - vec2(sampleDistance, 0.0));
    float right = ripple(xz + vec2(sampleDistance, 0.0));
    float down = ripple(xz - vec2(0.0, sampleDistance));
    float up = ripple(xz + vec2(0.0, sampleDistance));
    vec3 normal = normalize(vec3(left - right, 0.45, down - up));

    vec3 drySand = vec3(0.86, 0.76, 0.55);
    vec3 wetSand = vec3(0.72, 0.66, 0.46);
    vec3 deepFloor = vec3(0.05, 0.28, 0.34);
    vec3 sand = mix(drySand, wetSand, smoothstep(0.0, 0.35, depth));
    sand = mix(sand, deepFloor, smoothstep(0.25, 1.0, depth));

    float grains = sin(xz.x * 22.0 + xz.y * 17.0);
    float ripples = sin(xz.y * 1.35 + sin(xz.x * 0.35) * 1.6);
    sand *= 0.96 + grains * 0.025 + ripples * 0.045;

    float light = 0.48 + max(dot(normal, normalize(uSunDirection)), 0.0) * 0.85;
    vec3 color = sand * light;

    float pool = sin(xz.x * 0.31 + uTime * 0.35) * sin(xz.y * 0.24 - uTime * 0.28);
    pool = smoothstep(0.15, 0.8, pool * 0.5 + 0.5);
    color += vec3(0.9, 1.0, 0.96) * pool * (1.0 - depth) * 0.22;

    gl_FragColor = vec4(color, 1.0);
  }
`

export function createSeabed(shoreZ, centerX) {
  const geometry = new PlaneGeometry(110, 80, 200, 140)
  geometry.rotateX(-Math.PI / 2)

  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uShoreZ: { value: shoreZ },
      uSunDirection: { value: new Vector3(0.35, 0.78, 0.52) },
    },
    vertexShader,
    fragmentShader,
  })

  const mesh = new Mesh(geometry, material)
  mesh.name = 'seabed'
  mesh.position.set(centerX, 0, shoreZ + 28)
  mesh.receiveShadow = true
  mesh.renderOrder = 1
  return mesh
}
