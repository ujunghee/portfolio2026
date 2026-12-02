import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  Raycaster,
  Vector3,
} from 'three'
import { seabedHeightAt } from './shoreline.js'

const raycaster = new Raycaster()
const rayOrigin = new Vector3()
const down = new Vector3(0, -1, 0)
const box = new Box3()

function hash(seed) {
  const value = Math.sin(seed * 127.1) * 43758.5453
  return value - Math.floor(value)
}

function createTrunkGeometry() {
  const height = 4.6
  const geometry = new CylinderGeometry(0.09, 0.22, height, 7, 16)
  geometry.translate(0, height / 2, 0)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i)
    const t = y / height
    const taper = 1 - t * 0.55
    const bark = 1 + Math.sin(y * 9.5) * 0.045
    position.setX(i, position.getX(i) * taper * bark + Math.sin(t * Math.PI) * 0.28)
    position.setZ(i, position.getZ(i) * taper * bark)
  }
  geometry.computeVertexNormals()
  return geometry
}

function createFrondGeometry(frondLength) {
  const segments = 10
  const positions = []
  const indices = []

  const point = (t, side) => {
    const z = t * frondLength
    const width = Math.sin(Math.pow(t, 0.6) * Math.PI) * 0.62 * (1 - t * 0.2)
    const y = Math.sin(t * Math.PI) * 0.7 - t * t * 0.72
    return [side * width, y, z]
  }

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments
    positions.push(...point(t, -1), ...point(t, 1))
  }
  const end = point(1, 0)
  positions.push(0, end[1] - 0.05, end[2] + 0.02)

  const tip = segments * 2 + 2
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  indices.push(segments * 2, segments * 2 + 1, tip)

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function createPalm(seed) {
  const palm = new Group()
  palm.name = 'palm'
  const trunk = new Mesh(createTrunkGeometry(), new MeshStandardMaterial({
    color: new Color().setHSL(0.07, 0.48, 0.16 + hash(seed) * 0.05),
    roughness: 0.86,
  }))
  trunk.castShadow = true
  trunk.receiveShadow = true
  palm.add(trunk)

  const frondMaterial = new MeshStandardMaterial({
    color: new Color().setHSL(0.28, 0.72, 0.28 + hash(seed + 2) * 0.06),
    roughness: 0.58,
    side: DoubleSide,
  })
  const layers = [
    [createFrondGeometry(3.3), 12, 4.35],
    [createFrondGeometry(2.15), 8, 4.48],
  ]
  layers.forEach(([geometry, count, height], layer) => {
    for (let i = 0; i < count; i += 1) {
      const frond = new Mesh(geometry, frondMaterial)
      frond.position.y = height
      frond.rotation.y = (i / count) * Math.PI * 2 + layer * 0.28 + hash(seed + i) * 0.15
      frond.rotation.x = -0.18 - layer * 0.08
      frond.castShadow = true
      palm.add(frond)
    }
  })

  const scale = 0.72 + hash(seed + 9) * 0.22
  palm.scale.setScalar(scale)
  palm.rotation.y = hash(seed + 3) * Math.PI * 2
  palm.userData.sway = hash(seed + 5) * Math.PI * 2
  return palm
}

function sitOnSurface(object, groundY) {
  object.updateMatrixWorld(true)
  box.setFromObject(object)
  object.position.y += groundY - box.min.y
}

function cliffTop(cliff, x, z) {
  rayOrigin.set(x, 40, z)
  raycaster.set(rayOrigin, down)
  const hit = raycaster.intersectObject(cliff, true)[0]
  return hit ? hit.point.y : null
}

function findRockSource(cliff) {
  let source = null
  cliff.traverse((object) => {
    if (object.isMesh && !source) source = object
  })
  return source
}

export function createShore({ cliff, shoreZ, stand }) {
  const group = new Group()
  group.name = 'shore'
  const palms = []
  const geometries = []

  for (let i = 0; i < 6; i += 1) {
    const side = i % 2 === 0 ? -1 : 1
    const worldX = stand.x + side * (3.4 + (i % 3) * 0.85)
    const worldZ = stand.z + 0.35 - (i % 3) * 0.55
    const hit = cliffTop(cliff, worldX, worldZ)
    const ground = hit == null ? stand.y : hit
    if (ground < stand.y - 2.5) continue
    const palm = createPalm(i + 1)
    palm.position.set(worldX, 0, worldZ)
    sitOnSurface(palm, ground)
    palms.push(palm)
    group.add(palm)
  }

  cliff.updateMatrixWorld(true)
  const rockSource = findRockSource(cliff)
  const worldScale = new Vector3(1, 1, 1)
  if (rockSource) {
    rockSource.getWorldScale(worldScale)
    if (worldScale.x < 0.01) worldScale.set(1, 1, 1)
  }

  const rockSpots = [
    [-5.2, 3.2, 0.18, 0.7],
    [-2.2, 4.4, 0.24, 0.95],
    [0.8, 3.6, 0.14, 0.55],
    [3.6, 5.2, 0.2, 0.8],
    [6.4, 4.1, 0.16, 0.6],
    [-7.2, 6.5, 0.15, 0.45],
    [2.4, 7.2, 0.12, 0.35],
    [-0.6, 6.8, 0.1, 0.25],
    [5.1, 2.8, 0.11, 0.4],
    [-3.8, 2.4, 0.13, 0.5],
  ]

  rockSpots.forEach(([xOffset, zOffset, scale, lift], index) => {
    if (!rockSource) return
    const x = stand.x + xOffset
    const z = shoreZ + zOffset
    const rock = rockSource.clone()
    rock.position.set(x, 0, z)
    rock.scale.copy(worldScale).multiplyScalar(scale)
    rock.rotateY(hash(index + 11) * Math.PI * 2)
    rock.rotateZ((hash(index + 19) - 0.5) * 0.4)
    sitOnSurface(rock, seabedHeightAt(x, z, shoreZ) + lift)
    rock.castShadow = true
    rock.receiveShadow = true
    group.add(rock)
  })

  const pebbleGeometry = new IcosahedronGeometry(0.42, 1)
  const pebblePosition = pebbleGeometry.attributes.position
  for (let vertex = 0; vertex < pebblePosition.count; vertex += 1) {
    const wobble = 0.72 + hash(vertex * 0.73) * 0.5
    pebblePosition.setXYZ(
      vertex,
      pebblePosition.getX(vertex) * wobble * 1.25,
      pebblePosition.getY(vertex) * wobble * 0.55,
      pebblePosition.getZ(vertex) * wobble,
    )
  }
  pebbleGeometry.computeVertexNormals()
  geometries.push(pebbleGeometry)
  const pebbleMaterial = new MeshStandardMaterial({
    color: '#6e6456',
    roughness: 0.94,
  })

  for (let i = 0; i < 28; i += 1) {
    const pebble = new Mesh(pebbleGeometry, pebbleMaterial)
    const inWater = hash(i + 4) > 0.38
    const x = stand.x + (hash(i + 30) - 0.5) * (inWater ? 16 : 10)
    const z = inWater
      ? shoreZ + 0.5 + hash(i + 50) * 5.5
      : stand.z + (hash(i + 70) - 0.6) * 5
    const ground = inWater ? seabedHeightAt(x, z, shoreZ) : cliffTop(cliff, x, z)
    if (ground == null) continue
    if (!inWater && Math.hypot(x - stand.x, z - stand.z) < 1.4) continue
    pebble.scale.setScalar(inWater ? 0.55 + hash(i + 9) * 1.1 : 0.28 + hash(i + 9) * 0.45)
    pebble.rotation.set(hash(i) * 2, hash(i + 2) * 6, hash(i + 6))
    pebble.position.set(x, 0, z)
    sitOnSurface(pebble, ground + (inWater && hash(i + 8) > 0.7 ? 0.18 : 0))
    pebble.castShadow = true
    pebble.receiveShadow = true
    group.add(pebble)
  }

  const stoneSpots = [
    [-3.2, 1.1, 0.85, 0.34, '#5c5348'],
    [-1.1, 1.8, 1.15, 0.48, '#4a433c'],
    [1.5, 1.2, 0.7, 0.26, '#6a5f50'],
    [3.4, 2.2, 1.3, 0.55, '#3f3a34'],
    [-5.2, 2.6, 0.95, 0.3, '#554c42'],
    [0.3, 3.1, 0.8, 0.22, '#74685a'],
    [5.1, 1.5, 1.05, 0.38, '#4e463d'],
    [-2.2, 3.6, 1.4, 0.4, '#3a342e'],
    [2.4, 4.2, 0.9, 0.2, '#62584c'],
    [-4.4, 4.4, 1.1, 0.28, '#514a40'],
  ]
  const stoneMaterials = []
  stoneSpots.forEach(([xOffset, zOffset, scale, lift, color], index) => {
    const geometry = new IcosahedronGeometry(1, 1)
    const position = geometry.attributes.position
    for (let vertex = 0; vertex < position.count; vertex += 1) {
      const wobble = 0.76 + hash(index * 19 + vertex * 0.41) * 0.42
      position.setXYZ(
        vertex,
        position.getX(vertex) * wobble * 1.4,
        position.getY(vertex) * wobble * 0.46,
        position.getZ(vertex) * wobble,
      )
    }
    geometry.computeVertexNormals()
    geometries.push(geometry)
    const material = new MeshStandardMaterial({ color, roughness: 0.94 })
    stoneMaterials.push(material)
    const stone = new Mesh(geometry, material)
    const x = stand.x + xOffset
    const z = shoreZ + zOffset
    stone.position.set(x, 0, z)
    stone.scale.setScalar(scale)
    stone.rotation.y = hash(index + 8) * Math.PI * 2
    sitOnSurface(stone, seabedHeightAt(x, z, shoreZ) + lift)
    stone.castShadow = true
    stone.receiveShadow = true
    group.add(stone)
  })

  return {
    group,
    palms,
    dispose() {
      geometries.forEach((geometry) => geometry.dispose())
      pebbleMaterial.dispose()
      stoneMaterials.forEach((material) => material.dispose())
      palms.forEach((palm) => {
        palm.traverse((object) => {
          if (!object.isMesh) return
          object.geometry?.dispose()
          object.material?.dispose()
        })
      })
    },
  }
}
