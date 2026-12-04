import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  PointLight,
  Vector3,
} from 'three'
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js'
import { loadModel, prepareMaterials } from '../loadModel.js'

const simplifyModifier = new SimplifyModifier()

/** Decimate shared source once — keep every prop, just fewer verts */
function lightenSource(root, keepRatio = 0.32) {
  root.traverse((node) => {
    if (!node.isMesh || !node.geometry?.attributes?.position) return
    const src = node.geometry.attributes.position.count
    if (src < 1800) return
    try {
      const remove = Math.floor(src * (1 - keepRatio))
      const next = simplifyModifier.modify(node.geometry.clone(), remove)
      next.computeVertexNormals()
      node.geometry.dispose()
      node.geometry = next
    } catch {
      // keep original
    }
  })
}

/** Split a single-mesh chest into body + hinged lid (model has no separate lid/anim) */
function rigChestLid(chestRoot) {
  let source = null
  chestRoot.traverse((node) => {
    if (node.isMesh && !source) source = node
  })
  if (!source?.geometry) return null

  const base = source.geometry.index ? source.geometry.toNonIndexed() : source.geometry.clone()
  const pos = base.attributes.position
  const nrm = base.attributes.normal
  const box = new Box3().setFromBufferAttribute(pos)
  const size = box.getSize(new Vector3())
  const splitY = box.min.y + size.y * 0.52
  const topShell = box.max.y - size.y * 0.16
  const xMin = box.min.x + size.x * 0.2
  const xMax = box.max.x - size.x * 0.2
  const zMin = box.min.z + size.z * 0.2
  const zMax = box.max.z - size.z * 0.2
  const hingeZ = box.min.z
  const hingeY = splitY

  // only outer lid shell moves — coins / jewels stay with the body
  function isLidTriangle(i) {
    const y0 = pos.getY(i)
    const y1 = pos.getY(i + 1)
    const y2 = pos.getY(i + 2)
    const avgY = (y0 + y1 + y2) / 3
    if (avgY < splitY) return false

    const maxY = Math.max(y0, y1, y2)
    if (maxY >= topShell) return true

    const avgX = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3
    const avgZ = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3
    const nearOuter = avgX <= xMin || avgX >= xMax || avgZ <= zMin || avgZ >= zMax
    if (!nearOuter) return false

    if (nrm) {
      const ny = (nrm.getY(i) + nrm.getY(i + 1) + nrm.getY(i + 2)) / 3
      // reject downward / flat coin faces inside the shell
      if (ny < 0.05) return false
    }
    return true
  }

  function extract(keepLid) {
    const positions = []
    const normals = nrm ? [] : null
    const uvs = base.attributes.uv ? [] : null
    for (let i = 0; i < pos.count; i += 3) {
      if (isLidTriangle(i) !== keepLid) continue
      for (let k = 0; k < 3; k += 1) {
        const idx = i + k
        positions.push(pos.getX(idx), pos.getY(idx), pos.getZ(idx))
        if (normals) normals.push(nrm.getX(idx), nrm.getY(idx), nrm.getZ(idx))
        if (uvs) {
          const uv = base.attributes.uv
          uvs.push(uv.getX(idx), uv.getY(idx))
        }
      }
    }
    if (!positions.length) return null
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
    if (normals) geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
    else geometry.computeVertexNormals()
    if (uvs) geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
    return geometry
  }

  const bodyGeo = extract(false)
  const lidGeo = extract(true)
  if (!bodyGeo || !lidGeo) return null

  // shift lid verts into hinge-local space
  const lidPos = lidGeo.attributes.position
  for (let i = 0; i < lidPos.count; i += 1) {
    lidPos.setXYZ(
      i,
      lidPos.getX(i),
      lidPos.getY(i) - hingeY,
      lidPos.getZ(i) - hingeZ,
    )
  }
  lidPos.needsUpdate = true
  lidGeo.computeBoundingSphere()

  const material = Array.isArray(source.material)
    ? source.material.map((m) => m.clone())
    : source.material.clone()
  const body = new Mesh(bodyGeo, material)
  const lid = new Mesh(lidGeo, Array.isArray(material) ? material.map((m) => m.clone()) : material.clone())
  body.name = 'chest-body'
  lid.name = 'chest-lid'
  body.castShadow = false
  body.receiveShadow = false
  lid.castShadow = false
  lid.receiveShadow = false

  const lidPivot = new Group()
  lidPivot.name = 'chest-lid-pivot'
  lidPivot.position.set(0, hingeY, hingeZ)
  lidPivot.add(lid)

  const parent = source.parent || chestRoot
  parent.add(body)
  parent.add(lidPivot)
  parent.remove(source)
  source.geometry.dispose()

  return lidPivot
}

export async function createSeabedProps(getSurfaceY) {
  const files = [
    'Seabed_Terrain_Patch_',
    'underwater_rock_spire',
    'UnderwaterStoneArchMo',
    'coral',
    'glow_coral',
    'kelp',
    'shipwreck',
    'temple_ruins',
    'treasure_chest',
  ]
  const models = await Promise.all(files.map((name) => loadModel(`/web-models/${name}.glb`)))
  const sources = Object.fromEntries(files.map((name, i) => [name, models[i].scene]))

  // aggressive decimate — same props, fewer verts
  lightenSource(sources.shipwreck, 0.12)
  lightenSource(sources.coral, 0.12)
  lightenSource(sources.glow_coral, 0.12)
  lightenSource(sources.kelp, 0.14)
  lightenSource(sources.temple_ruins, 0.14)
  lightenSource(sources.UnderwaterStoneArchMo, 0.16)
  lightenSource(sources.Seabed_Terrain_Patch_, 0.18)
  lightenSource(sources.underwater_rock_spire, 0.22)
  lightenSource(sources.treasure_chest, 0.35)

  const group = new Group()
  group.name = 'abyssal-seabed-props'
  const currentTime = { value: 0 }
  const reveals = []
  const worldPosition = new Vector3()

  function addCurrent(model, strength, phase) {
    model.traverse((node) => {
      if (!node.isMesh) return
      node.geometry.computeBoundingBox()
      const bounds = node.geometry.boundingBox
      const height = Math.max(bounds.max.y - bounds.min.y, 0.001)
      const bend = (shader) => {
        shader.uniforms.uCurrentTime = currentTime
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>
            uniform float uCurrentTime;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            float leafHeight = clamp((position.y - ${bounds.min.y.toFixed(6)}) / ${height.toFixed(6)}, 0.0, 1.0);
            float rooted = smoothstep(0.18, 1.0, leafHeight);
            float flow = uCurrentTime * 0.65 + ${phase.toFixed(6)};
            transformed.x += sin(flow - leafHeight * 1.6) * rooted * ${(height * strength).toFixed(6)};
          `)
      }
      for (const material of [node.material].flat()) {
        material.side = DoubleSide
        material.onBeforeCompile = bend
        material.customProgramCacheKey = () => `seabed-current-lite-${strength}-${phase}`
      }
      node.frustumCulled = true
    })
  }

  function place(name, width, x, z, yaw = 0, baseY) {
    const model = sources[name].clone(true)
    model.name = name
    model.traverse((node) => {
      if (!node.isMesh) return
      node.material = Array.isArray(node.material)
        ? node.material.map((material) => material.clone())
        : node.material.clone()
      node.castShadow = false
      node.receiveShadow = false
      node.frustumCulled = true
    })
    prepareMaterials(model, { castShadow: false, anisotropy: 2, stripExtraMaps: true })
    const bounds = new Box3().setFromObject(model)
    model.scale.multiplyScalar(width / Math.max(bounds.getSize(new Vector3()).x, 0.001))
    model.rotation.y = yaw
    bounds.setFromObject(model)
    const center = bounds.getCenter(new Vector3())
    model.position.set(x - center.x, (baseY ?? getSurfaceY(x, z)) - bounds.min.y, z - center.z)
    group.add(model)
    if (baseY === undefined) {
      // seat the real hull/footprint into the dunes (wreck looks buried)
      model.updateMatrixWorld(true)
      bounds.setFromObject(model)
      const footTop = bounds.min.y + (bounds.max.y - bounds.min.y) * 0.14
      const point = new Vector3()
      let adjustment = Infinity
      model.traverse((node) => {
        if (!node.isMesh) return
        const positions = node.geometry.attributes.position
        const step = Math.max(1, Math.floor(positions.count / 900))
        for (let i = 0; i < positions.count; i += step) {
          point.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld)
          if (point.y > footTop) continue
          adjustment = Math.min(adjustment, getSurfaceY(point.x, point.z) - point.y)
        }
      })
      if (Number.isFinite(adjustment)) {
        // wreck sinks deeper into sand; others sit snug
        const bury = name === 'shipwreck' ? 1.35 : 0.25
        model.position.y += adjustment - bury
      }
    }
    if (name === 'kelp') {
      addCurrent(model, 0.08, x * 0.17 + z * 0.11)
    }
    const materials = []
    model.traverse((node) => {
      if (node.isMesh) materials.push(...[node.material].flat())
    })
    reveals.push({ model, materials, opacity: -1, x, z })
    return model
  }

  // restore previous layout
  place('Seabed_Terrain_Patch_', 24, -27, -22, 0.4)
  place('Seabed_Terrain_Patch_', 20, 29, -38, -0.5)
  place('underwater_rock_spire', 8, -25, -37, 0.3)
  place('underwater_rock_spire', 6, 25, -25, -0.5)
  place('UnderwaterStoneArchMo', 17, -29, -55, 0.25)
  place('temple_ruins', 23, 29, -65, -0.25)
  for (const [x, z, width, yaw] of [
    [-17, 6, 5, 0.2], [19, 1, 6, -0.4], [-21, -15, 4, 0.8],
    [23, -15, 4.5, 1.2], [-30, -30, 5, 0.5], [32, -41, 4, -0.7],
  ]) {
    place('coral', width, x, z, yaw)
    place('kelp', width * 0.55, x + 3, z - 4, yaw + 0.5)
  }
  for (const [x, z] of [[-12, -13], [13, -20], [-18, -30], [19, -39]]) {
    const coral = place('glow_coral', 3.4, x, z)
    coral.traverse((node) => {
      if (!node.isMesh) return
      for (const material of [node.material].flat()) {
        if (!material.emissive) continue
        material.emissive.set('#3bb8b5')
        material.emissiveIntensity = 0.45
      }
    })
  }

  const wreck = place('shipwreck', 29, 0, -27, 0)
  wreck.updateMatrixWorld(true)
  // sit on the sand inside the broken mid-hull opening (not up on the deck beams)
  const chestX = -0.35
  const chestZ = -24.2
  const sandY = getSurfaceY(chestX, chestZ)
  const chest = place('treasure_chest', 2.05, chestX, chestZ, 0.4, sandY + 0.1)
  const chestLidPivot = rigChestLid(chest)
  group.updateMatrixWorld(true)
  wreck.attach(chest)

  const treasureLight = new PointLight('#ffcf7b', 18, 12, 1.8)
  treasureLight.position.set(chestX, sandY + 2.2, chestZ + 0.35)
  treasureLight.castShadow = false
  group.add(treasureLight)
  let chestLidAngle = 0

  const wreckReveal = reveals.find((entry) => entry.model === wreck)
  const chestReveal = reveals.find((entry) => entry.model === chest)
  if (chestReveal) {
    // place() captured pre-split mats; refresh after lid rig
    chestReveal.materials = []
    chest.traverse((node) => {
      if (node.isMesh) chestReveal.materials.push(...[node.material].flat())
    })
  }
  let wreckTargetOpacity = 0
  let wreckSmoothOpacity = 0
  let lastElapsed = 0

  for (const entry of [wreckReveal, chestReveal]) {
    if (!entry) continue
    entry.opacity = 0
    entry.model.visible = false
    for (const material of entry.materials) {
      material.transparent = true
      material.opacity = 0
      material.depthWrite = false
      material.needsUpdate = true
    }
  }
  treasureLight.intensity = 0

  function applyReveal(entry, opacity, { soft = true } = {}) {
    if (!entry) return false
    if (!soft) {
      const visible = opacity > 0.2
      if (entry.opacity === (visible ? 1 : 0) && entry.model.visible === visible) return false
      entry.opacity = visible ? 1 : 0
      entry.model.visible = visible
      for (const material of entry.materials) {
        material.transparent = false
        material.opacity = 1
        material.depthWrite = true
      }
      return true
    }
    if (Math.abs(opacity - entry.opacity) < 0.004) return false
    entry.opacity = opacity
    entry.model.visible = opacity > 0.008
    for (const material of entry.materials) {
      // snap opaque early — long translucent fades are a major hitch
      const transparent = opacity < 0.82
      material.transparent = transparent
      material.opacity = transparent ? opacity : 1
      material.depthWrite = !transparent
    }
    return true
  }

  return {
    group,
    setWreckOpacity(amount) {
      wreckTargetOpacity = Math.max(0, Math.min(1, amount))
    },
    /** Force full reveal once so GPU compiles shaders during loading */
    warmup() {
      wreckTargetOpacity = 1
      wreckSmoothOpacity = 1
      chestLidAngle = 1.05
      if (chestLidPivot) chestLidPivot.rotation.x = -chestLidAngle
      treasureLight.intensity = 18
      for (const entry of reveals) {
        const soft = entry === wreckReveal || entry === chestReveal
        applyReveal(entry, 1, { soft })
        entry.model.visible = true
      }
    },
    resetAfterWarmup() {
      wreckTargetOpacity = 0
      wreckSmoothOpacity = 0
      chestLidAngle = 0
      if (chestLidPivot) chestLidPivot.rotation.x = 0
      treasureLight.intensity = 0
      for (const entry of reveals) {
        const soft = entry === wreckReveal || entry === chestReveal
        applyReveal(entry, 0, { soft })
        entry.model.visible = false
      }
    },
    update(elapsed, cameraPosition) {
      const step = elapsed - lastElapsed
      const delta = Math.max(0.001, Math.min(0.05, step > 0 ? step : 1 / 60))
      lastElapsed = elapsed
      currentTime.value = elapsed

      wreckSmoothOpacity += (wreckTargetOpacity - wreckSmoothOpacity) * (1 - Math.exp(-delta * 1.35))
      // open ↔ close loop once the wreck is readable
      const lidWave = 0.5 + 0.5 * Math.sin(elapsed * 0.85)
      const lidTarget = wreckSmoothOpacity > 0.2
        ? (0.15 + lidWave * 1.05) * Math.min(1, wreckSmoothOpacity * 1.35)
        : 0
      chestLidAngle += (lidTarget - chestLidAngle) * (1 - Math.exp(-delta * 2.4))
      if (chestLidPivot) chestLidPivot.rotation.x = -chestLidAngle
      treasureLight.intensity = (10 + chestLidAngle * 14) * wreckSmoothOpacity
      applyReveal(wreckReveal, wreckSmoothOpacity)
      applyReveal(chestReveal, wreckSmoothOpacity)

      // coral / kelp / ruins: hard show/hide (no translucent fade — big GPU win)
      for (const entry of reveals) {
        if (entry === wreckReveal || entry === chestReveal) continue
        entry.model.getWorldPosition(worldPosition)
        const dx = worldPosition.x - cameraPosition.x
        const dz = worldPosition.z - cameraPosition.z
        const distSq = dx * dx + dz * dz
        if (distSq > 160 * 160) {
          applyReveal(entry, 0, { soft: false })
          continue
        }
        const distance = Math.sqrt(distSq)
        const t = Math.max(0, Math.min(1, (140 - distance) / 70))
        applyReveal(entry, t * t * (3 - 2 * t), { soft: false })
      }
      return false
    },
    getEndFrame: () => ({
      cam: { x: 3, y: Math.max(getSurfaceY(3, 9) + 9, sandY + 14), z: 9 },
      look: { x: chestX, y: sandY + 1.2, z: chestZ },
    }),
  }
}
