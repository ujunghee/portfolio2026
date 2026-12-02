import { PlaneGeometry, ShaderMaterial, Mesh, Vector3 } from 'three'
import { palette } from './palette.js'
import { shorelineGlsl } from './shoreline.js'

const waveFunction = /* glsl */ `
  float waveHeight(vec2 p) {
    float height = sin(dot(p, vec2(0.042, 0.018)) + uTime * 0.72) * 1.15;
    height += sin(dot(p, vec2(-0.028, 0.055)) - uTime * 0.58) * 0.72;
    height += sin(dot(p, vec2(0.086, -0.034)) + uTime * 0.95) * 0.34;
    height += sin(dot(p, vec2(0.15, 0.11)) - uTime * 1.25) * 0.14;
    return height * uAmplitude;
  }
`

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uAmplitude;
  varying vec3 vWorld;

  ${waveFunction}
  ${shorelineGlsl}

  void main() {
    float dist = max(position.z - uShoreZ, 0.0);
    float shore = smoothstep(0.0, 16.0, dist);
    vec3 displaced = position;
    displaced.y += waveHeight(position.xz) * mix(0.18, 1.0, shore);
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorld = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uAmplitude;
  uniform vec3 uSunDirection;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uCrestColor;
  uniform vec3 uSpecularColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec3 vWorld;

  ${waveFunction}
  ${shorelineGlsl}

  float rippleHeight(vec2 p) {
    float height = sin(p.x * 0.72 + p.y * 0.46 + uTime * 1.5) * 0.055;
    height += sin(p.x * 1.55 - p.y * 1.05 - uTime * 2.1) * 0.028;
    return height * uAmplitude;
  }

  void main() {
    vec2 xz = vWorld.xz;
    float height = waveHeight(xz);
    float swell = 1.1;
    float left = waveHeight(xz - vec2(swell, 0.0));
    float right = waveHeight(xz + vec2(swell, 0.0));
    float down = waveHeight(xz - vec2(0.0, swell));
    float up = waveHeight(xz + vec2(0.0, swell));
    vec3 swellNormal = vec3(left - right, swell * 2.0, down - up);

    float ripple = 0.22;
    float rippleLeft = rippleHeight(xz - vec2(ripple, 0.0));
    float rippleRight = rippleHeight(xz + vec2(ripple, 0.0));
    float rippleDown = rippleHeight(xz - vec2(0.0, ripple));
    float rippleUp = rippleHeight(xz + vec2(0.0, ripple));
    vec3 rippleNormal = vec3(rippleLeft - rippleRight, ripple * 2.0, rippleDown - rippleUp);
    vec3 normal = normalize(swellNormal + rippleNormal * 16.0);

    vec3 viewDirection = normalize(cameraPosition - vWorld);
    float fresnel = pow(1.0 - max(dot(viewDirection, normal), 0.0), 3.0);
    float floorY = seabedHeightAt(xz);
    float depth = max(vWorld.y - floorY, 0.08);
    float clarity = exp(-depth * 0.7);

    vec3 color = mix(uDeepColor, uShallowColor, clarity);
    float crest = smoothstep(0.85, 1.45, height);
    color = mix(color, uCrestColor, crest * 0.42);

    vec3 halfVector = normalize(normalize(uSunDirection) + viewDirection);
    float sparkle = pow(max(dot(normal, halfVector), 0.0), 48.0);
    float glitter = pow(max(dot(normal, halfVector), 0.0), 10.0);
    color += uSpecularColor * (sparkle * 0.9 + glitter * 0.16);

    float distanceToCamera = length(cameraPosition - vWorld);
    float fog = 1.0 - exp(-distanceToCamera * distanceToCamera * uFogDensity * uFogDensity);
    color = mix(color, uFogColor, clamp(fog, 0.0, 1.0));

    float alpha = clamp(0.015 + depth * 0.075, 0.015, 0.88);
    float shallow = 1.0 - smoothstep(0.35, 2.4, depth);
    alpha = mix(alpha, min(alpha + 0.34, 1.0), fresnel * (1.0 - shallow * 0.92));
    alpha = mix(alpha, 1.0, clamp(fog, 0.0, 1.0));
    gl_FragColor = vec4(color, alpha);
  }
`

export function createOcean(reducedMotion) {
  const geometry = new PlaneGeometry(2200, 2200, 260, 260)
  geometry.rotateX(-Math.PI / 2)

  const sunDirection = new Vector3(0.35, 0.78, 0.52).normalize()
  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAmplitude: { value: reducedMotion ? 0.2 : 1 },
      uSunDirection: { value: sunDirection },
      uDeepColor: { value: palette.waterDeep.clone() },
      uShallowColor: { value: palette.waterShallow.clone() },
      uCrestColor: { value: palette.waterCrest.clone() },
      uSpecularColor: { value: palette.specular.clone() },
      uFogColor: { value: palette.fog.clone() },
      uFogDensity: { value: 0.00115 },
      uShoreZ: { value: 0 },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  })

  const mesh = new Mesh(geometry, material)
  mesh.name = 'ocean'
  mesh.receiveShadow = false
  mesh.renderOrder = 3
  return mesh
}

export function syncOceanLight(ocean, sunDirection) {
  ocean.material.uniforms.uSunDirection.value.copy(sunDirection).normalize()
}
