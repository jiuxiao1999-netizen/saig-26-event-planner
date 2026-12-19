import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { computeSeatingLayout } from '../core/geometry.js'
import { planVersion } from '../core/plan.js'
import { LIVE3D_LABEL } from '../core/files.js'
import { entrance, tentUnits } from './svg.js'

const green = 0x06645e,
  steel = 0x637579,
  ivory = 0xfffdf4,
  ink = 0x203439
function chair(h) {
  const parts = []
  function part(w, y, d, x, b, z) {
    parts.push(new T.BoxGeometry(w, y, d).translate(x, b, z))
  }
  part(0.5, 0.07, 0.49, 0, h * 0.52, 0)
  part(0.5, h * 0.43, 0.064, 0, h * 0.785, 0.21)
  for (const x of [-0.2, 0.2])
    for (const z of [-0.19, 0.19]) part(0.038, h * 0.52, 0.038, x, h * 0.26, z)
  const g = mergeGeometries(parts)
  parts.forEach((p) => p.dispose())
  return g
}
// Coordinates in plan dm are measured from the north-west corner of each footprint.
export function worldFootprint(p) {
  return { x: (p.x + p.w / 2) / 10, z: (p.y + p.d / 2) / 10, w: p.w / 10, d: p.d / 10 }
}

// Fit the venue and the tallest truss into the view frustum with a fixed 45° pitch.
// A zero yaw camera looking from +Z to -Z preserves east on screen right.
export function lockCanonicalBlueprintCamera(camera, plan) {
  const w = plan.W / 10, d = plan.H / 10
  const height = Math.max(0, ...plan.points.map(p => p.kind === 'stage' ?
    Math.max(4.65, p.h / 10 + 3.05) : p.h / 10))
  const target = new T.Vector3(w / 2, height / 2, d / 2)
  camera.zoom = 1
  camera.up.set(0, 1, 0)
  const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2))
  let distance = 0
  for (const y of [-height / 2, height / 2]) {
    for (const z of [-d / 2, d / 2]) {
      const near = (y + z) * Math.SQRT1_2
      const vertical = (y - z) * Math.SQRT1_2
      distance = Math.max(distance, near + Math.max(
        w / (2 * camera.aspect * 0.93), Math.abs(vertical) / 0.89,
      ) / tan)
    }
  }
  camera.position.copy(target).addScaledVector(new T.Vector3(0, 1, 1), distance * Math.SQRT1_2)
  camera.lookAt(target)
  camera.far = Math.max(1000, 3 * distance)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return target
}

export function blueprintProjection(plan) {
  const camera = new T.PerspectiveCamera(42, 16 / 9, 0.04, 1000)
  lockCanonicalBlueprintCamera(camera, plan)
  return plan.points.map(p => {
    const { x, z } = worldFootprint(p)
    const screen = new T.Vector3(x, 0, z).project(camera)
    return { id: p.id, left: (screen.x + 1) / 2, top: (1 - screen.y) / 2 }
  })
}

function populate(root, s) {
  const W = s.W / 10,
    D = s.H / 10
  let id = null
  function add(g, color, x, y, z, lit = false, count) {
    const mat = lit
      ? new T.MeshBasicMaterial({ color })
      : new T.MeshStandardMaterial({
          color,
          roughness: 0.68,
          metalness: color === steel ? 0.45 : 0,
        })
    const mesh = count === undefined ? new T.Mesh(g, mat) : new T.InstancedMesh(g, mat, count)
    mesh.position.set(x, y, z)
    mesh.userData = { id, color }
    mesh.receiveShadow = true
    mesh.castShadow = !!id
    root.add(mesh)
    return mesh
  }
  function box(x, z, w, d, h, color, b = 0, lit = false) {
    return add(new T.BoxGeometry(w, h, d), color, x, b + h / 2, z, lit)
  }
  box(W / 2, D / 2, W, D, 0.18, 0xdce4df, -0.18)
  // The perimeter and north marker remain visible on the unlabelled reference frame.
  for (const side of [0.035, -0.035]) {
    box(W / 2, side > 0 ? side : D + side, W, 0.07, 0.016, green, 0, true)
    box(side > 0 ? side : W + side, D / 2, 0.07, D, 0.016, green, 0, true)
  }
  const north = new T.Shape()
  north.moveTo(0, 0.32)
  north.lineTo(-0.24, -0.18)
  north.lineTo(0.24, -0.18)
  add(new T.ShapeGeometry(north).rotateX(-Math.PI / 2), green, W / 2, 0.02, -0.38, true)
  for (const lane of s.venue.channels) {
    const x = lane.x / 10,
      z = lane.y / 10,
      w = lane.w / 10,
      d = lane.d / 10
    box(x + w / 2, z + d / 2, w, d, 0.008, 0xa6d9c4)
    const horizontal = w > d
    for (let i = 0.25; i < (horizontal ? w : d) - 0.2; i += 0.8)
      box(
        x + (horizontal ? i : w / 2),
        z + (horizontal ? d / 2 : i),
        horizontal ? 0.44 : 0.06,
        horizontal ? 0.06 : 0.44,
        0.012,
        green,
      )
  }
  const [ax, az, angle] = entrance(s)
  const arrow = new T.Shape()
  arrow.moveTo(0, 0.64)
  for (const [x, y] of [
    [-0.54, 0.04],
    [-0.19, 0.04],
    [-0.19, -0.63],
    [0.19, -0.63],
    [0.19, 0.04],
    [0.54, 0.04],
  ])
    arrow.lineTo(x, y)
  add(
    new T.ShapeGeometry(arrow).rotateX(-Math.PI / 2).rotateY((-angle * Math.PI) / 180),
    green,
    ax / 10,
    0.02,
    az / 10,
    true,
  )
  for (const p of s.points) {
    id = p.id
    const { x, z, w, d } = worldFootprint(p)
    const h = p.h / 10, back = p.y / 10
    switch (p.kind) {
      case 'seating': {
        const layout = computeSeatingLayout(p)
        if (!layout.ok) throw Error('座椅超出容量')
        const mesh = add(
          chair(h),
          s.v === 1 ? ivory : 0x2a6472,
          0,
          0,
          0,
          false,
          layout.seats.length,
        )
        layout.seats.forEach((seat, i) =>
          mesh.setMatrixAt(
            i,
            new T.Matrix4().makeTranslation(seat.x / 10 + 0.25, 0, seat.y / 10 + 0.25),
          ),
        )
        break
      }
      case 'tent':
        for (const t of tentUnits(p)) {
          const a = t.x / 10 + 1.5,
            b = t.y / 10 + 1.5
          for (const dx of [-1.41, 1.41])
            for (const dz of [-1.41, 1.41]) box(a + dx, b + dz, 0.065, 0.065, h * 0.72, steel)
          box(a, b, 2.99, 2.99, h * 0.09, ivory, h * 0.63)
          box(a, b, 2.96, 2.96, 0.045, green, h * 0.625)
          add(
            new T.ConeGeometry(3 / Math.sqrt(2), h * 0.28, 4).rotateY(Math.PI / 4),
            0xf1b16f,
            a,
            h * 0.86,
            b,
          )
        }
        break
      case 'stage': {
        const depth = Math.min(0.6, d * 0.25)
        box(x, z - depth / 2, w, d - depth, h, ink)
        box(
          x,
          z - depth / 2,
          w,
          d - depth,
          0.035,
          /红/.test(p.material) ? 0xa43132 : 0x354547,
          h - 0.035,
        )
        for (let i = 0; i < 3; i++)
          box(x, back + d - ((i + 0.5) * depth) / 3, w * 0.45, depth / 3, (h * (i + 1)) / 4, steel)
        const top = Math.max(4.6, h + 3)
        for (const dx of [-1, 1])
          for (const dz of [0.09, 0.32])
            box(x + dx * (w / 2 - 0.12), back + dz, 0.075, 0.075, top, steel)
        for (const dy of [0, 0.3]) box(x, back + 0.19, w, 0.13, 0.08, steel, top - dy)
        const n = Math.ceil(w / 0.4)
        for (let i = 0; i < n; i++) {
          const beam = box(
            x - w / 2 + ((i + 0.5) * w) / n,
            back + 0.19,
            Math.hypot(0.3, w / n),
            0.06,
            0.045,
            steel,
            top - 0.13,
          )
          beam.rotation.z = (i % 2 ? 1 : -1) * Math.atan2(0.3, w / n)
          if (i % 3 === 1)
            box(beam.position.x, back + 0.29, 0.22, 0.2, 0.14, 0xffdf9f, top - 0.43, true)
        }
        break
      }
      case 'screen':
      case 'tv':
        box(x, z, w, d, h, ink)
        box(x, z + d / 2 - 0.01, w * 0.97, 0.03, h * 0.83, 0x1386a3, h * 0.12, true)
        for (let i = 0; i < 12; i++)
          box(
            x - w * 0.44 + w * 0.08 * i,
            z + d / 2 + 0.01,
            w * 0.054,
            0.015,
            h * (0.13 + 0.2 * Math.sin(i * 0.5) ** 2),
            0x6cddd2,
            h * 0.2,
            true,
          )
        break
      case 'arch':
        for (const dx of [-1, 1]) box(x + dx * w * 0.45, z, w * 0.1, d, h, green)
        box(x, z, w, d, h * 0.22, green, h * 0.78)
        box(x, z + d * 0.5, w, 0.02, 0.05, 0xfac777, h * 0.8)
        break
      case 'audio':
        for (const dx of [-1, 1])
          for (const dz of [-1, 1])
            box(x + dx * w * 0.39, z + dz * d * 0.39, w * 0.08, d * 0.08, h, steel)
        for (let i = 0; i < 6; i++) box(x, z, w, d, h * 0.073, ink, h * (0.5 + 0.085 * i))
        box(x, z, w, d, 0.15, ink)
        break
      case 'signwall':
        box(x, z, w, d, h, green)
        box(x, z + d / 2, w, 0.02, 0.08, 0xeac789, h * 0.85)
        break
      default:
        box(x, z, w, d, h - 0.06, p.kind === 'decor' ? 0xb65940 : green)
        box(x, z, w, d, 0.06, ivory, h - 0.06)
    }
  }
}

// Project the actual triangles, including every chair instance, into a painter-sorted canvas.
function paint(ctx, root, camera, background = '#edf3f1') {
  const { width: w, height: h } = ctx.canvas
  ctx.fillStyle = background
  ctx.fillRect(0, 0, w, h)
  const vp = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  const faces = []
  for (const m of root.children) {
    const g = m.geometry,
      idx = g.index,
      attr = g.attributes.position
    for (let i = 0; i < (m.isInstancedMesh ? m.count : 1); i++) {
      const world = new T.Matrix4()
      if (m.isInstancedMesh) m.getMatrixAt(i, world)
      world.premultiply(m.matrixWorld)
      const mat = new T.Matrix4().multiplyMatrices(vp, world)
      const vertices = Array.from({ length: attr.count }, (_, j) =>
        new T.Vector3().fromBufferAttribute(attr, j).applyMatrix4(mat),
      )
      for (let j = 0; j < (idx?.count ?? attr.count); j += 3) {
        const [a, b, c] = [j, j + 1, j + 2].map((k) => vertices[idx ? idx.getX(k) : k])
        if (
          [a, b, c].some((v) => Math.abs(v.z) > 1) ||
          (b.x - a.x) * (c.y - a.y) <= (c.x - a.x) * (b.y - a.y)
        )
          continue
        const normal = new T.Vector3()
          .fromBufferAttribute(g.attributes.normal, idx ? idx.getX(j) : j)
          .transformDirection(world)
        const color = m.material.color
          .clone()
          .multiplyScalar(0.62 + 0.34 * normal.y + 0.14 * normal.x)
          .getStyle()
        faces.push({ a, b, c, color, depth: m.userData.id ? a.z + b.z + c.z : 5 })
      }
    }
  }
  for (const f of faces.sort((a, b) => b.depth - a.depth)) {
    ctx.beginPath()
    for (const v of [f.a, f.b, f.c]) ctx.lineTo(((v.x + 1) * w) / 2, ((1 - v.y) * h) / 2)
    ctx.closePath()
    ctx.fillStyle = ctx.strokeStyle = f.color
    ctx.lineWidth = 0.6
    ctx.fill()
    ctx.stroke()
  }
}

export function createScene3D(container, { onSelectPoint } = {}) {
  let canvas = document.createElement('canvas'),
    renderer,
    ctx,
    controls,
    observer,
    version,
    state,
    selectedId,
    preset = 'canonical',
    transition, pendingDraw, canonicalPosition, canonicalTarget,
    start,
    disposed = false
  const scene = new T.Scene(),
    root = new T.Group(),
    camera = new T.PerspectiveCamera(42, 1, 0.04, 1000)
  scene.background = new T.Color(0xedf3f1)
  scene.add(root, new T.HemisphereLight(0xffffff, 0xb5c5c4, 1.32))
  const sun = new T.DirectionalLight(0xfff0db, 1.96)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.018
  scene.add(sun, sun.target)
  function fallback() {
    renderer?.dispose()
    renderer = null
    canvas = document.createElement('canvas')
    try {
      ctx = canvas.getContext('2d')
    } catch {}
  }
  try {
    const context = canvas.getContext('webgl2', { antialias: true })
    if (!context) throw Error()
    renderer = new T.WebGLRenderer({ canvas, context, antialias: true })
    renderer.shadowMap.enabled = true
    // Only layout changes affect the fixed sun and its shadow map.
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.type = T.PCFShadowMap
  } catch {
    fallback()
  }
  const compass = document.createElement('div')
  compass.className = 'compass'
  compass.innerHTML = '<b>北</b><b>东</b><b>南</b><b>西</b>'
  function draw() {
    if (!state || disposed) return
    const angle = controls?.getAzimuthalAngle() ?? 0
    compass.style.setProperty('--heading', angle + 'rad')
    const aligned = canonicalPosition && camera.position.distanceTo(canonicalPosition) < 0.001 &&
      controls.target.distanceTo(canonicalTarget) < 0.001
    compass.title = aligned ? '北在上，西在左，东在右' : '自由观察中，生图仍从正南朝北取景'
    container.dataset.aligned = String(aligned)
    try {
      camera.updateMatrixWorld()
      root.updateMatrixWorld()
      const dark = document.documentElement.dataset.theme === 'dark'
      const floor = root.children[0]
      try {
        if (dark) {
          scene.background.set(0x0c1c26)
          floor?.material.color.set(0x526b76)
        }
        if (renderer) renderer.render(scene, camera)
        else if (ctx) paint(ctx, root, camera, dark ? '#0c1c26' : undefined)
      } finally {
        // Keep the light, neutral blueprint used by AI and offline exports.
        scene.background.set(0xedf3f1)
        if (dark && floor) floor.material.color.set(floor.userData.color)
      }
    } catch {
      if (renderer) {
        controls?.dispose()
        fallback()
        mount()
        resize()
      } else container.setAttribute('aria-label', '预览不可用')
    }
  }
  function mount() {
    container.replaceChildren(canvas, compass)
    canvas.style.cssText = 'display:block;width:100%;height:100%'
    controls = new OrbitControls(camera, canvas)
    controls.maxPolarAngle = Math.PI * 0.495
    controls.minDistance = 0.5
    controls.rotateSpeed = 0.65
    controls.addEventListener('start', () => cancelAnimationFrame(transition))
    controls.addEventListener('change', () => {
      if (pendingDraw) return
      pendingDraw = requestAnimationFrame(() => {
        pendingDraw = null
        draw()
      })
    })
    canvas.onpointerdown = (e) => (start = [e.clientX, e.clientY])
    canvas.onclick = (e) => {
      if (!start || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5) return
      const r = canvas.getBoundingClientRect(),
        ray = new T.Raycaster()
      ray.setFromCamera(
        {
          x: ((e.clientX - r.left) * 2) / r.width - 1,
          y: 1 - ((e.clientY - r.top) * 2) / r.height,
        },
        camera,
      )
      const hit = ray.intersectObjects(root.children, false).find((o) => o.object.userData.id)
      if (hit) return onSelectPoint?.(hit.object.userData.id)
      // Allow selection through the gaps between adjacent chairs.
      const ground = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3())
      const area =
        ground &&
        state?.points.find(
          (p) =>
            p.kind === 'seating' &&
            ground.x * 10 >= p.x &&
            ground.x * 10 <= p.x + p.w &&
            ground.z * 10 >= p.y &&
            ground.z * 10 <= p.y + p.d,
        )
      if (area) onSelectPoint?.(area.id)
    }
  }
  function setCamera(name, animate = false) {
    cancelAnimationFrame(transition)
    preset = name
    if (!state || !controls) return
    if (name === 'canonical') {
      const from = controls.target.clone()
      const orbit = new T.Spherical().setFromVector3(camera.position.clone().sub(from))
      canonicalTarget = lockCanonicalBlueprintCamera(camera, state)
      canonicalPosition = camera.position.clone()
      const radius = canonicalPosition.distanceTo(canonicalTarget)
      if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        // Interpolate the orbit, so even a 180° return never cuts through the stage.
        const startTime = performance.now()
        const step = now => {
          const t = T.MathUtils.clamp((now - startTime) / 480, 0, 1)
          if (t === 1) return setCamera('canonical')
          const u = t * t * (3 - 2 * t)
          controls.target.lerpVectors(from, canonicalTarget, u)
          camera.position.setFromSphericalCoords(
            T.MathUtils.lerp(orbit.radius, radius, u),
            T.MathUtils.lerp(orbit.phi, Math.PI / 4, u),
            orbit.theta * (1 - u),
          ).add(controls.target)
          controls.update()
          transition = requestAnimationFrame(step)
        }
        return step(startTime)
      }
      controls.target.copy(canonicalTarget)
      controls.update()
      draw()
      return
    }
    const w = state.W / 10,
      d = state.H / 10,
      a = state.points.find((p) => p.kind === 'stage')
    const center = new T.Vector3(w / 2, 0, d / 2 + (name === 'iso' ? d * 0.09 : 0))
    const distance =
      name === 'top'
        ? Math.max(w / camera.aspect, d) * 1.42
        : Math.max(1, 1.5 / camera.aspect) * Math.hypot(w, d) * 1.06
    camera.position
      .copy(center)
      .addScaledVector(
        name === 'top' ? new T.Vector3(0, 1, 0.0001) : new T.Vector3(0.43, 0.83, 1).normalize(),
        distance,
      )
    if (a && (name === 'stage' || name === 'audience')) {
      const x = (a.x + a.w / 2) / 10,
        z = (a.y + a.d) / 10
      if (name === 'stage') {
        camera.position.set(x, a.h / 10 + 1.65, z - 0.7)
        center.set(x, 1, d * 0.7)
      } else {
        camera.position.set(x, 1.65, d * 0.83)
        center.set(x, 1.6, z)
      }
    }
    controls.target.copy(center)
    controls.update()
    draw()
  }
  function resize() {
    const w = container.clientWidth || 960,
      h = container.clientHeight || 600
    const aspect = w / h,
      k = Math.min(2, Math.max(1, 1280 / w))
    if (renderer) renderer.setSize(Math.round(w * k), Math.round(h * k), false)
    else {
      canvas.width = w * k
      canvas.height = h * k
    }
    const changed = !version || Math.abs(camera.aspect - aspect) > 0.01
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    if (changed) setCamera(preset)
    else draw()
  }
  function clear() {
    for (const m of root.children) {
      m.geometry.dispose()
      m.material.dispose()
      m.dispose?.()
    }
    root.clear()
  }
  function highlight(id) {
    selectedId = id
    for (const m of root.children) {
      const hot = id && m.userData.id === id
      m.material.color.set(m.userData.color)
      if (hot) m.material.color.lerp(new T.Color(0xffad29), 0.36)
      m.material.emissive?.set(hot ? 0x6e3700 : 0)
    }
    draw()
  }
  function update(s, id) {
    try {
      const v = planVersion(s)
      if (version !== v) {
        const fit = !state || state.W !== s.W || state.H !== s.H || state.v !== s.v
        state = { W: s.W, H: s.H, v: s.v, points: s.points.map((p) => ({ ...p })) }
        clear()
        populate(root, s)
        version = v
        const r = Math.max(s.W, s.H) / 10
        sun.target.position.set(s.W / 20, 0, s.H / 20)
        sun.position.copy(sun.target.position).add(new T.Vector3(r, 2 * r, r * 0.7))
        Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: r * 5 })
        sun.shadow.camera.updateProjectionMatrix()
        if (renderer) renderer.shadowMap.needsUpdate = true
        if (fit || ['canonical', 'audience', 'stage'].includes(preset)) setCamera(preset)
      }
      highlight(id)
    } catch {
      version = null
      clear()
      draw()
    }
  }
  async function captureBlueprintPng() {
    if (!version || (!renderer && !ctx)) throw Error('3D 布局不可用')
    const { width, height } = canvas
    const selected = selectedId
    const lens = new T.PerspectiveCamera(42, 16 / 9, 0.04, 1000)
    lockCanonicalBlueprintCamera(lens, state)
    try {
      highlight(null)
      if (renderer) {
        renderer.setSize(1280, 720, false)
        renderer.render(scene, lens)
        if (!renderer.getContext().isContextLost()) return canvas.toDataURL('image/png')
      }
      const out = document.createElement('canvas')
      out.width = 1280
      out.height = 720
      paint(out.getContext('2d'), root, lens)
      return out.toDataURL('image/png')
    } finally {
      renderer?.setSize(width, height, false)
      highlight(selected)
    }
  }
  async function captureWatermarkedPng(canonical = true) {
    try {
      if (!version || (!renderer && !ctx)) return ''
      const capturedVersion = version
      let source = canvas
      if (canonical) {
        source = new Image()
        source.src = await captureBlueprintPng()
        await source.decode()
      } else draw()
      const out = document.createElement('canvas')
      out.width = source.width
      out.height = source.height
      const c = out.getContext('2d'),
        size = Math.max(12, out.width * 0.018)
      c.drawImage(source, 0, 0)
      c.font = '600 ' + size + 'px sans-serif'
      const label = LIVE3D_LABEL + ' · v' + capturedVersion,
        width = c.measureText(label).width + size * 2
      c.fillStyle = '#092b30d9'
      c.fillRect(out.width - width, out.height - size * 2.4, width, size * 2.4)
      c.fillStyle = 'white'
      c.textAlign = 'right'
      c.fillText(label, out.width - size, out.height - size * 0.85, out.width - size * 2)
      return out.toDataURL('image/png')
    } catch {
      return ''
    }
  }
  function dispose() {
    disposed = true
    cancelAnimationFrame(transition)
    cancelAnimationFrame(pendingDraw)
    observer?.disconnect()
    controls?.dispose()
    clear()
    sun.shadow.dispose()
    renderer?.dispose()
    canvas.remove()
    compass.remove()
  }
  try {
    mount()
    resize()
    observer = new ResizeObserver(() => {
      if (container.isConnected) resize()
    })
    observer.observe(container)
  } catch {}
  return {
    update,
    draw,
    setCamera,
    highlight,
    captureBlueprintPng,
    captureWatermarkedPng,
    dispose,
    get mode() {
      return renderer ? 'webgl' : 'canvas25d'
    },
    seatCount: () => root.children.reduce((n, m) => n + (m.isInstancedMesh ? m.count : 0), 0),
  }
}
