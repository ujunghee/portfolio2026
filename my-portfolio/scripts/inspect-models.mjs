import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'

const modelsDir = path.resolve('public/models')

function multiply(a, b) {
  const o = new Array(16).fill(0)
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      o[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3]
    }
  }
  return o
}

function compose(translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1]) {
  const [x, y, z, w] = rotation
  const [sx, sy, sz] = scale
  const x2 = x + x
  const y2 = y + y
  const z2 = z + z
  const xx = x * x2
  const xy = x * y2
  const xz = x * z2
  const yy = y * y2
  const yz = y * z2
  const zz = z * z2
  const wx = w * x2
  const wy = w * y2
  const wz = w * z2

  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    translation[0], translation[1], translation[2], 1,
  ]
}

function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ]
}

function readGlbJson(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  const magic = view.getUint32(0, true)
  if (magic !== 0x46546c67) throw new Error('Not a GLB file')
  let offset = 12
  while (offset < buffer.byteLength) {
    const length = view.getUint32(offset, true)
    const type = view.getUint32(offset + 4, true)
    const start = offset + 8
    if (type === 0x4e4f534a) {
      return JSON.parse(buffer.slice(start, start + length).toString('utf8'))
    }
    offset = start + length
  }
  throw new Error('JSON chunk not found')
}

function round(value) {
  return Math.round(value * 1000) / 1000
}

function roundVec(vec) {
  return vec?.map((value) => round(value)) ?? null
}

function emptyBox() {
  return {
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  }
}

function expand(box, point) {
  for (let i = 0; i < 3; i += 1) {
    box.min[i] = Math.min(box.min[i], point[i])
    box.max[i] = Math.max(box.max[i], point[i])
  }
}

function nodeMatrix(node) {
  if (node.matrix) return node.matrix
  return compose(node.translation, node.rotation, node.scale)
}

function worldMatrices(nodes) {
  const worlds = new Array(nodes.length)
  const visit = (index, parent) => {
    const local = nodeMatrix(nodes[index] ?? {})
    worlds[index] = parent ? multiply(parent, local) : local
    for (const child of nodes[index]?.children ?? []) visit(child, worlds[index])
  }
  nodes.forEach((node, index) => {
    if (node._visited) return
  })
  const childSet = new Set(nodes.flatMap((node) => node.children ?? []))
  nodes.forEach((_, index) => {
    if (!childSet.has(index)) visit(index, null)
  })
  return worlds
}

function textureInfo(gltf, info) {
  if (!info) return null
  const texture = gltf.textures?.[info.index]
  const image = gltf.images?.[texture?.source]
  const mime = image?.mimeType ?? (image?.uri ? path.extname(image.uri) : 'embedded')
  return mime
}

async function inspectFile(filePath) {
  const buffer = await readFile(filePath)
  const gltf = readGlbJson(buffer)
  const nodes = gltf.nodes ?? []
  const worlds = worldMatrices(nodes)
  const box = emptyBox()
  const meshes = []

  nodes.forEach((node, index) => {
    if (node.mesh == null) return
    const mesh = gltf.meshes[node.mesh]
    const meshBox = emptyBox()
    for (const primitive of mesh.primitives ?? []) {
      const accessor = gltf.accessors?.[primitive.attributes?.POSITION]
      if (!accessor?.min || !accessor?.max) continue
      const [min, max] = [accessor.min, accessor.max]
      for (const x of [min[0], max[0]]) {
        for (const y of [min[1], max[1]]) {
          for (const z of [min[2], max[2]]) {
            const point = transformPoint(worlds[index], x, y, z)
            expand(meshBox, point)
            expand(box, point)
          }
        }
      }
    }
    meshes.push({
      node: node.name || `(node ${index})`,
      mesh: mesh.name || `(mesh ${node.mesh})`,
      translation: roundVec(node.translation),
      rotation: roundVec(node.rotation),
      scale: roundVec(node.scale),
      size: meshBox.min[0] === Infinity
        ? null
        : roundVec(meshBox.min.map((value, axis) => meshBox.max[axis] - value)),
    })
  })

  const materials = (gltf.materials ?? []).map((material) => {
    const pbr = material.pbrMetallicRoughness ?? {}
    const textures = [
      ['baseColor', textureInfo(gltf, pbr.baseColorTexture)],
      ['metallicRoughness', textureInfo(gltf, pbr.metallicRoughnessTexture)],
      ['normal', textureInfo(gltf, material.normalTexture)],
      ['occlusion', textureInfo(gltf, material.occlusionTexture)],
      ['emissive', textureInfo(gltf, material.emissiveTexture)],
    ].filter(([, mime]) => mime).map(([slot, mime]) => `${slot}:${mime}`)

    return {
      name: material.name || '(unnamed)',
      alpha: material.alphaMode ?? 'OPAQUE',
      doubleSided: Boolean(material.doubleSided),
      baseColor: roundVec(pbr.baseColorFactor),
      metalness: pbr.metallicFactor ?? 1,
      roughness: pbr.roughnessFactor ?? 1,
      emissive: roundVec(material.emissiveFactor),
      unlit: Boolean(material.extensions?.KHR_materials_unlit),
      textures,
    }
  })

  const file = await stat(filePath)
  const size = box.min[0] === Infinity
    ? null
    : roundVec(box.min.map((value, axis) => box.max[axis] - value))

  return {
    file: path.basename(filePath),
    megabytes: round(file.size / 1024 / 1024),
    extensions: gltf.extensionsUsed ?? [],
    generator: gltf.asset?.generator ?? null,
    size,
    bounds: box.min[0] === Infinity ? null : { min: roundVec(box.min), max: roundVec(box.max) },
    meshCount: meshes.length,
    meshes: meshes.slice(0, 8),
    materials,
    skins: (gltf.skins ?? []).map((skin) => ({
      name: skin.name || '(unnamed)',
      joints: skin.joints?.length ?? 0,
    })),
    animations: (gltf.animations ?? []).map((animation) => ({
      name: animation.name || '(unnamed)',
      channels: animation.channels?.length ?? 0,
      samplers: animation.samplers?.length ?? 0,
    })),
  }
}

const files = (await readdir(modelsDir)).filter((name) => name.endsWith('.glb')).sort()
const report = []
for (const file of files) report.push(await inspectFile(path.join(modelsDir, file)))
console.log(JSON.stringify(report, null, 2))
