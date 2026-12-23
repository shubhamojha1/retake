/**
 * Part: many still copies of a group in few draw calls. Each material becomes one instanced mesh.
 * Copies receive shadows but make none: a second drawing of all of them is too slow without a GPU.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export function copies(source: THREE.Object3D, matrices: THREE.Matrix4[]): THREE.Group {
  source.updateWorldMatrix(true, true)
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>()
  const collect = (mesh: THREE.Mesh, matrix: THREE.Matrix4) => {
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    for (const key of Object.keys(geometry.attributes)) {
      if (!['position', 'normal', 'uv'].includes(key)) geometry.deleteAttribute(key)
    }
    const material = mesh.material as THREE.Material
    byMaterial.set(material, [...(byMaterial.get(material) ?? []), geometry.applyMatrix4(matrix)])
  }
  source.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) {
      for (let i = 0; i < object.count; i++) {
        const local = new THREE.Matrix4()
        object.getMatrixAt(i, local)
        collect(object, local.premultiply(object.matrixWorld))
      }
    } else if (object instanceof THREE.Mesh) {
      collect(object, object.matrixWorld)
    }
  })
  const group = new THREE.Group()
  for (const [material, geometries] of byMaterial) {
    const mesh = new THREE.InstancedMesh(mergeGeometries(geometries), material, matrices.length)
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
  }
  return group
}
