import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
} from 'three'
import { canyonHalfWidth, terrainHeight } from './noise.js'

const vertexShader = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  #include <fog_pars_vertex>
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorld = worldPosition.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 mvPosition = viewMatrix * worldPosition;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uCaustic;
  uniform float uTime;
  uniform float uCausticStrength;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform float uDeepMix;
  varying vec3 vWorld;
  varying vec3 vNormal;
  #include <fog_pars_fragment>

  void main() {
    float slope = clamp(1.0 - vNormal.y, 0.0, 1.0);
    vec3 sand = mix(uShallow, vec3(0.15, 0.2, 0.22), slope);
    vec3 rock = mix(vec3(0.09, 0.15, 0.17), uDeep, uDeepMix);
    vec3 color = mix(sand, rock, smoothstep(0.16, 0.7, slope));
    vec2 uv = vWorld.xz * 0.04 + vec2(uTime * 0.02, -uTime * 0.013);
    float caustic = texture2D(uCaustic, uv).r;
    caustic += texture2D(uCaustic, vWorld.xz * 0.018 - uTime * 0.01).g * 0.4;
    color += vec3(0.42, 0.82, 0.92) * caustic * uCausticStrength * (1.0 - slope) * max(vNormal.y, 0.0);
    float light = 0.26 + max(dot(normalize(vNormal), normalize(vec3(0.25, 1.0, 0.2))), 0.0) * 0.8;
    gl_FragColor = vec4(color * light, 1.0);
    #include <fog_fragment>
  }
`

function gridGeometry(segX, segZ, sample) {
  const geometry = new BufferGeometry()
  const positions = []
  const indices = []
  for (let iz = 0; iz <= segZ; iz += 1) {
    for (let ix = 0; ix <= segX; ix += 1) {
      const point = sample(ix / segX, iz / segZ)
      positions.push(point.x, point.y, point.z)
    }
  }
  const stride = segX + 1
  for (let iz = 0; iz < segZ; iz += 1) {
    for (let ix = 0; ix < segX; ix += 1) {
      const a = iz * stride + ix
      indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1)
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function makeMaterial(causticTexture) {
  return new ShaderMaterial({
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        uCaustic: { value: causticTexture },
        uTime: { value: 0 },
        uCausticStrength: { value: 1 },
        uShallow: { value: new Color('#c4d0ae') },
        uDeep: { value: new Color('#061018') },
        uDeepMix: { value: 0 },
      },
    ]),
    vertexShader,
    fragmentShader,
    side: DoubleSide,
    fog: true,
  })
}

export function createTerrain(causticTexture) {
  const floorMaterial = makeMaterial(causticTexture)
  const wallMaterial = makeMaterial(causticTexture)
  const z0 = 48
  const z1 = -250

  const floor = new Mesh(gridGeometry(64, 100, (u, v) => {
    const x = (u - 0.5) * 170
    const z = z0 + (z1 - z0) * v
    return { x, y: terrainHeight(x, z), z }
  }), floorMaterial)
  floor.name = 'seabed'

  const wallMesh = (side) => new Mesh(gridGeometry(10, 90, (u, v) => {
    const z = 8 + (z1 - 8) * v
    const edge = side * canyonHalfWidth(z)
    const y0 = terrainHeight(edge - side * 2, z)
    return {
      x: edge + side * u * 28,
      y: y0 + u * (48 + Math.sin(z * 0.045) * 10),
      z,
    }
  }), wallMaterial)
  const left = wallMesh(-1)
  const right = wallMesh(1)
  left.name = 'canyon-left'
  right.name = 'canyon-right'

  const materials = [floorMaterial, wallMaterial]
  return {
    meshes: [floor, left, right],
    update(time, strength, deepMix, texture) {
      materials.forEach((material, index) => {
        material.uniforms.uTime.value = time
        material.uniforms.uCausticStrength.value = strength * (index === 0 ? 1 : 0.28)
        material.uniforms.uDeepMix.value = deepMix
        if (texture) material.uniforms.uCaustic.value = texture
      })
    },
  }
}
