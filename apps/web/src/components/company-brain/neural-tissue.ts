import * as THREE from "three"

// Decorative tissue has no graph IDs, data links or hit targets.
export function createNeuralTissue() {
  const tissue = new THREE.Group()
  const fibers: THREE.Vector3[] = []
  const tips: THREE.Vector3[] = []
  let seed = 137
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  // Grow short branching fibers along two folded ellipsoids with a medial cleft.
  for (const side of [-1, 1]) {
    const surface = (u: number, v: number) => {
      const x = Math.cos(u) * Math.cos(v)
      const y = Math.sin(v)
      const z = Math.sin(u) * Math.cos(v)
      const fold = Math.sin(13 * x + 3 * Math.sin(6 * y) + 4 * z) *
        Math.cos(10 * y + 4 * Math.sin(3 * z + x))
      const r = 1 + fold * 0.085
      return new THREE.Vector3(
        side * (44 + 40 * x * r),
        61 * y * r + 6 * z - 7 * x * x,
        81 * z * r,
      )
    }
    function grow(start: THREE.Vector3, u: number, v: number, angle: number, depth: number) {
      const step = 0.048 + random() * 0.09
      u += step * Math.cos(angle) / Math.max(0.4, Math.cos(v))
      v += step * Math.sin(angle)
      const end = surface(u, v)
      fibers.push(start, end)
      if (!depth) return
      grow(end, u, v, angle + random() - 0.5, depth - 1)
      if (random() < 0.45) {
        tips.push(end)
        grow(end, u, v, angle + (random() < 0.5 ? -1 : 1), depth - 1)
      }
    }
    for (let i = 0; i < 320; i++) {
      const u = random() * Math.PI * 2
      const v = Math.asin(random() * 2 - 1)
      grow(surface(u, v), u, v, random() * Math.PI * 2, 5)
    }
  }
  const blend = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }
  tissue.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(fibers),
      new THREE.LineBasicMaterial({ ...blend, color: 0x568dff, opacity: 0.095 }),
    ),
    new THREE.Points(
      new THREE.BufferGeometry().setFromPoints(tips),
      new THREE.PointsMaterial({ ...blend, color: 0x74ccff, opacity: 0.48, size: 1.45 }),
    ),
  )
  return tissue
}
