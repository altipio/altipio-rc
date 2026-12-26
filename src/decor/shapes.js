import * as T from 'three'
export function mesh(parent, geo, color, x = 0, y = 0, z = 0) {
  const mat = color.isMaterial ? color : new T.MeshStandardMaterial({ color, roughness: 0.65 })
  const obj = new T.Mesh(geo, mat)
  obj.position.set(x, y, z)
  parent.add(obj)
  return obj
}
export const box = (p, c, x, y, z, w, h, d) => mesh(p, new T.BoxGeometry(w, h, d), c, x, y, z)
export function tube(parent, color, start, end, r, r2 = r, n = 12) {
  const a = new T.Vector3(...start),
    b = new T.Vector3(...end)
  const geo = new T.CylinderGeometry(r2, r, b.distanceTo(a), n)
  const o = mesh(parent, geo, color, ...a.clone().lerp(b, 0.5).toArray())
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize())
  return o
}
export function texture(w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  // Drawn in ordinary memory. The graphics memory of a television is small.
  draw(canvas.getContext('2d', { willReadFrequently: true }), w, h)
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
export function grid(parent, material, n, m, point) {
  const geo = new T.BufferGeometry(),
    positions = [],
    uv = [],
    indices = []
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const [x, y, z, u, v] = point(i / n, j / m, i, j)
      positions.push(x, y, z)
      uv.push(u, v)
      const k = j * (n + 1) + i
      if (i < n && j < m) indices.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1)
    }
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  material.side = T.DoubleSide
  return mesh(parent, geo, material)
}
export function dispose(group) {
  const mats = new Set()
  group.traverse((o) => {
    if (o.geometry) o.geometry.dispose()
    if (o.material) mats.add(o.material)
  })
  for (const mat of mats) {
    mat.map?.dispose()
    mat.dispose()
  }
  group.removeFromParent()
}

// The same picture with fewer pixels. Texture storage has a fixed size, so the former
// one is released first. The full drawing stays in the page.
export function scalable(map) {
  const full = map.image
  return (scale, anisotropy = map.anisotropy) => {
    map.dispose()
    map.anisotropy = anisotropy
    map.image = full
    if (scale < 1) {
      const small = document.createElement('canvas')
      small.width = full.width * scale
      small.height = full.height * scale
      small.getContext('2d').drawImage(full, 0, 0, small.width, small.height)
      map.image = small
    }
    map.needsUpdate = true
  }
}

// Keep one draw call per landscape layer. Triangles are sorted by sector, so the sectors in
// view are one range and turning the camera sends nothing to the graphics chip. Around the
// pilot the list is written twice, which makes any arc one range as well.
export function sectors(geometry, source, cell, { padding = 0, reach = Infinity, around = false, share = 1 } = {}) {
  const pos = geometry.getAttribute('position')
  const p = new T.Vector3(),
    found = new Map()
  for (let i = 0; i < source.length; i += 6) {
    p.fromBufferAttribute(pos, source[i])
    const key = cell(p)
    if (!found.has(key)) found.set(key, { key, bounds: new T.Box3(), data: [] })
    const part = found.get(key)
    for (let j = 0; j < 6; j++) {
      part.data.push(source[i + j])
      part.bounds.expandByPoint(p.fromBufferAttribute(pos, source[i + j]))
    }
  }
  const parts = [...found.values()].sort((a, b) => a.key - b.key)
  const n = parts.length,
    list = [],
    starts = []
  for (let k = 0; k < (around ? 2 * n : n); k++) {
    const { data } = parts[k % n]
    starts.push(list.length)
    const count = Math.floor((data.length * share) / 6) * 6
    for (let j = 0; j < count; j++) list.push(data[j])
  }
  starts.push(list.length)
  for (const part of parts) part.bounds.expandByScalar(padding)
  geometry.dispose()
  geometry.setIndex(list)
  geometry.setDrawRange(0, 0)
  const seen = new Uint8Array(n)
  return (frustum, camera) => {
    for (let i = 0; i < n; i++)
      seen[i] =
        frustum.intersectsBox(parts[i].bounds) && parts[i].bounds.distanceToPoint(camera.position) < reach ? 1 : 0
    let first = seen.indexOf(1),
      last = seen.lastIndexOf(1)
    if (first < 0) {
      geometry.setDrawRange(0, 0)
      return
    }
    if (around) {
      // Leave out the widest hidden arc.
      let gap = first + n - last - 1
      const [a, b] = [first, last]
      for (let i = a, run = 0; i <= b; i++) {
        run = seen[i] ? 0 : run + 1
        if (run > gap) {
          gap = run
          first = i + 1
          last = i - run + n
        }
      }
    }
    geometry.setDrawRange(starts[first], starts[last + 1] - starts[first])
  }
}
