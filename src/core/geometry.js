import { lanes } from './venues.js'
export const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d
export function errors(s) {
  const e = []
  for (const [i, p] of s.points.entries()) {
    if (
      ![p.x, p.y, p.w, p.d].every(Number.isInteger) ||
      p.x < 0 ||
      p.y < 0 ||
      p.w <= 0 ||
      p.d <= 0 ||
      !(p.h > 0) ||
      p.x + p.w > s.W ||
      p.y + p.d > s.H
    )
      e.push(p.id + ' 越界或尺寸无效')
    if (p.kind === 'seating' && !computeSeatingLayout(p).ok) e.push(p.id + ' 座椅超出容量')
    if (
      p.kind === 'tent' &&
      (!Number.isInteger(p.qty) ||
        p.qty < 1 ||
        !((p.w === 30 && p.d === 30 * p.qty) || (p.d === 30 && p.w === 30 * p.qty)))
    )
      e.push(p.id + ' 展棚须按每个 3×3m 排布')
    if (p.kind === 'checkin' && p.w !== p.unitW * p.qty) e.push(p.id + ' 签到台整组宽度与数量不符')
    if (p.kind === 'screen' && p.w > s.points[0].w) e.push(p.id + ' 主屏超过舞台宽度')
    if (p === s.points[0] && p.w > (s.v === 1 ? 130 : 120)) e.push(p.id + ' 超过安全宽度')
    if (!p.passable && lanes(s).some((l) => overlap(l, p))) e.push(p.id + ' 占用通道')
    for (const q of s.points.slice(0, i)) if (overlap(p, q)) e.push(p.id + ' 与 ' + q.id + ' 重叠')
  }
  return e
}
export function resize(p, w, W = p.id === 'P01' ? 240 : 180) {
  if (/01$/.test(p.id)) p.x = Math.round((W - w) / 2)
  p.w = w
}

export const SEAT = { seatW: 5, seatD: 5, pitchX: 6.5, pitchY: 7 }
export function computeSeatingLayout(p, qty = p.qty) {
  const { seatW, seatD, pitchX, pitchY } = SEAT
  const cols = Math.max(0, Math.floor(p.w / pitchX)),
    rows = Math.max(0, Math.floor(p.d / pitchY))
  const capacity = cols * rows,
    ok = qty <= capacity,
    drawn = Math.min(qty, capacity)
  const usedRows = cols ? Math.ceil(drawn / cols) : 0
  const offX = (p.w - cols * pitchX) / 2,
    offY = (p.d - usedRows * pitchY) / 2
  const seats = Array.from({ length: drawn }, (_, i) => {
    const row = Math.floor(i / cols),
      col = i % cols,
      count = Math.min(cols, drawn - row * cols)
    return {
      row,
      col,
      x: p.x + offX + ((cols - count) * pitchX) / 2 + col * pitchX + (pitchX - seatW) / 2,
      y: p.y + offY + row * pitchY + (pitchY - seatD) / 2,
    }
  })
  return {
    cols,
    rows,
    capacity,
    drawn,
    ok,
    seats,
    warning: ok
      ? null
      : '座椅区最多容纳 ' +
        capacity +
        ' 把（' +
        cols +
        ' 列 × ' +
        rows +
        ' 排），请扩大座椅区或减少人数',
  }
}
export function validatePoint(s, p, patch = {}) {
  const q = { ...p, ...patch }
  if (q.kind === 'seating') {
    const { ok, capacity, warning } = computeSeatingLayout(q)
    if (!ok)
      return { ok: false, code: 'CAPACITY_EXCEEDED', capacity, requested: q.qty, message: warning }
  }
  if (
    q.pricingMode === 'each' &&
    (!Number.isSafeInteger(q.qty) || q.qty < (q.kind === 'seating' ? 0 : 1))
  )
    return { ok: false, message: '数量无效' }
  const e = errors({ ...s, points: s.points.map((r) => (r.id === p.id ? q : r)) })
  return e.length ? { ok: false, message: e.join('、') } : { ok: true }
}
export function geometryBadge(s) {
  const e = errors(s)
  if (e.length) return { ok: false, level: 'error', text: '✗ ' + e.join('、') }
  const v = s.venue
  if (v.customFloorplanDataUrl) {
    if (!v.floorplanOverlay.calibrated)
      return { ok: false, level: 'warn', text: '✓ 内部几何无越界碰撞（自定义底图待人工校准对齐）' }
    return { ok: true, level: 'ok', text: '✓ 内部几何无越界碰撞 · 底图已人工校准' }
  }
  return {
    ok: true,
    level: 'ok',
    text:
      v.mode === 'custom' || v.customPhotoDataUrl
        ? '✓ 内部几何无越界碰撞'
        : '✓ 全部点位在场地边界内 · 与平面图 100% 对齐',
  }
}
