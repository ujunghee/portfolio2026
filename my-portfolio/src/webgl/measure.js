import { Box3, Vector3 } from 'three'

const point = new Vector3()
const meshBox = new Box3()

export function measureWorldBox(root) {
  const box = new Box3()
  let found = false

  root.updateMatrixWorld(true)
  root.traverse((object) => {
    if (object.isSkinnedMesh && object.skeleton) {
      object.skeleton.update()
      for (const bone of object.skeleton.bones) {
        bone.getWorldPosition(point)
        box.expandByPoint(point)
        found = true
      }
      return
    }

    if (object.isMesh) {
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox()
      meshBox.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld)
      box.union(meshBox)
      found = true
    }
  })

  if (!found) box.setFromObject(root)
  return box
}

export function fitHeight(root, targetHeight) {
  const box = measureWorldBox(root)
  const height = Math.max(box.max.y - box.min.y, 0.0001)
  root.scale.multiplyScalar(targetHeight / height)
  root.updateMatrixWorld(true)
  return measureWorldBox(root)
}

export function facingYaw(root) {
  const left = new Vector3()
  const right = new Vector3()
  const head = new Vector3()
  const hips = new Vector3()
  let found = 0

  root.updateMatrixWorld(true)
  root.traverse((object) => {
    if (!object.isBone) return
    if (object.name.endsWith('LeftShoulder')) {
      object.getWorldPosition(left)
      found += 1
    } else if (object.name.endsWith('RightShoulder')) {
      object.getWorldPosition(right)
      found += 1
    } else if (object.name.endsWith('Head')) {
      object.getWorldPosition(head)
      found += 1
    } else if (object.name.endsWith('Hips')) {
      object.getWorldPosition(hips)
      found += 1
    }
  })

  if (found < 4) return 0

  const shoulderRight = right.sub(left)
  const up = head.sub(hips)
  const forward = new Vector3().crossVectors(up, shoulderRight).normalize()
  return Math.atan2(forward.x, forward.z)
}
