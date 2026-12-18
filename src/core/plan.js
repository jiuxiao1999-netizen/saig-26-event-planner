import { normalizeState, record, checkinPosition } from './venues.js'
import { resize, validatePoint } from './geometry.js'
import { cents, totals, money, line } from './engine.js'
export const spec = (p) =>
  p.kind === 'extra' ? (p.unitSpec ?? '') : [p.w, p.d, p.h].map((x) => x / 10).join(' × ')
export function quote(s) {
  const items = [...s.points, ...(s.extras ?? []).map((x) => ({ ...x, kind: 'extra' }))].map((p) => {
    const area = p.areaAxis ? Math.round(p.w * p[p.areaAxis]) / 100 : null
    const qty = area ?? p.qty
    const price = money(s.prices[p.priceCode])
    return {
      checked: false,
      checkNote: '',
      ...p,
      area,
      qty,
      price,
      spec: spec(p),
      mode: p.areaAxis ? '按面积' : '按件',
      subtotal: line({ price, qty }).subtotal,
    }
  })
  const base = items.reduce((n, r) => n + r.subtotal, 0)
  const fee = s.fee ? Math.round(base / 10) : 0
  const rows = [...items, { price: money(fee), qty: 1 }]
  const t = totals({ ...s, rows })
  return {
    ...t,
    lines: t.lines.map((r, i) => ({ ...r, area: items[i]?.area ?? 0 })),
    area: Math.round(items.reduce((n, r) => n + (r.area ?? 0), 0) * 100) / 100,
    items,
    fee,
    base,
    pricebook: items.map((p) => ({
      code: p.priceCode,
      name: p.name,
      material: p.material,
      spec: p.kind === 'checkin' ? p.unitSpec : p.spec,
      unit: p.unit,
      mode: p.mode,
      cents: s.prices[p.priceCode],
    })),
  }
}

function fields(s) {
  const map = new Map()
  function add(path, label, value) {
    map.set(path, { label, value: String(value) })
  }
  for (const k of ['tier', 'rate', 'inclusive', 'fee']) add(k, k, s[k])
  for (const k of ['name', 'type', 'W', 'H', 'entrance', 'mode'])
    add('venue.' + k, '场地 ' + k, s.venue[k])
  for (const p of [...s.points, ...s.extras]) {
    const path = (p.tierOnly || p.custom ? 'extras.' : 'points.') + p.id + '.'
    for (const [k, label] of Object.entries({
      x: '横坐标',
      y: '纵坐标',
      w: '宽度',
      d: '深度',
      h: '高度',
      name: '名称',
      unitSpec: '单件规格',
      unit: '单位',
      checked: '人工校对',
      checkNote: '校对备注',
      material: '材质',
      qty: '数量',
    })) {
      if (p[k] != null)
        add(
          path + k,
          p.name + label,
          k === 'qty' ? p.qty + p.unit : ['x','y','w','d','h'].includes(k) ? p[k] / 10 + ' m' :
            k === 'checked' ? (p.checked ? '已校对' : '待校对') : p[k],
        )
    }
    add('prices.' + p.priceCode, p.name + '单价', '¥' + money(s.prices[p.priceCode]))
  }
  add('total', '含税总计', '¥' + money(quote(s).total))
  return map
}
export function commitPlan(s, draft, prefix = '') {
  normalizeState(draft)
  const a = fields(s),
    b = fields(draft),
    diff = []
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    const before = a.get(path)?.value ?? '无',
      after = b.get(path)?.value ?? '无'
    if (before !== after)
      diff.push({ path, label: prefix + (b.get(path) ?? a.get(path)).label, before, after })
  }
  draft.history = s.history
  Object.assign(s, draft)
  return record(s, diff)
}
const materials = (s) => [...s.points, ...s.extras]

export function checkAllMaterials(s) {
  const draft = structuredClone(s)
  for (const p of materials(draft)) p.checked = true
  return commitPlan(s, draft)
}

export function addCustomExtra(s, values = {}) {
  const draft = structuredClone(s)
  let n = 1
  while (draft.extras.some(p => p.id === 'C' + n)) n++
  const id = 'C' + n
  draft.extras.push({
    id, priceCode: id, custom: true, pricingMode: 'each', qty: 1,
    name: '自定义物料', material: '待定', unitSpec: '待定', unit: '项', checked: false, checkNote: '',
  })
  draft.prices[id] = 0
  for (const [key, value] of Object.entries(values)) {
    const result = setPointField(draft, id, key, value)
    if (!result.ok) return result
  }
  draft.pendingConfirm = null
  return { ok: true, id, diff: commitPlan(s, draft) }
}

export function removeCustomExtra(s, id) {
  const draft = structuredClone(s)
  const index = draft.extras.findIndex(p => p.custom && p.id === id)
  if (index < 0) return { ok: false, error: '仅可删除自定义物料', diff: [] }
  const [removed] = draft.extras.splice(index, 1)
  delete draft.prices[removed.priceCode]
  draft.pendingConfirm = null
  return { ok: true, diff: commitPlan(s, draft) }
}

export function setPointField(s, id, field, value) {
  const draft = structuredClone(s),
    p = materials(draft).find((p) => p.id === id)
  const fail = (error) => ({ ok: false, error, diff: [] })
  if (!p) return fail('未找到该点位')
  const extra = p.custom || p.tierOnly
  if (field === 'checked') {
    if (typeof value !== 'boolean') return fail('校对状态无效')
    p.checked = value
  } else if (['name', 'material', 'unitSpec', 'checkNote'].includes(field) || (p.custom && field === 'unit')) {
    if (typeof value !== 'string' || (field !== 'checkNote' && !value.trim()) || value.length > 160)
      return fail('物料字段无效')
    p[field] = value.trim()
    if (!extra && field === 'unitSpec') p.manualSpec = p.unitSpec
  } else if (field === 'price') {
    if (!Number.isFinite(Number(value)) || Number(value) > Number.MAX_SAFE_INTEGER / 100)
      return fail('单价无效')
    const n = cents(value)
    if (!Number.isSafeInteger(n) || n < 0) return fail('单价无效')
    draft.prices[p.priceCode] = n
  } else {
    if (extra && field !== 'qty') return fail('增配物料无点位尺寸')
    if (!['x', 'y', 'w', 'd', 'h', 'qty'].includes(field) || !Number.isFinite(value))
      return fail('字段或数字无效')
    if (field === 'qty' && p.areaAxis) return fail('数量由面积计算')
    if (field === 'w' && p.kind === 'stage') {
      const max = s.v === 1 ? 13 : 12
      if (!Number.isInteger(value) || value <= 0 || value > max * 10)
        return fail('舞台须按 0.1 米调整，安全上限 ' + max + ' 米')
      resize(p, value, draft.W)
      const screen = draft.points.find((r) => r.kind === 'screen')
      if (screen && screen.w > value) Object.assign(screen, { x: p.x, w: value })
    } else {
      if (p.kind === 'checkin') {
        if (field === 'w') return fail('签到台整组宽度由单张宽度和数量计算，请调整数量')
        if (field === 'qty') {
          const anchor = checkinPosition(draft, p.w)
          p.w = p.unitW * value
          // Respect a manually positioned desk, including any failed collision check.
          if (p.x === anchor.x && p.y === anchor.y) Object.assign(p, checkinPosition(draft, p.w))
        }
      }
      if (field === 'qty' && p.kind === 'tent') p[p.w > 30 ? 'w' : 'd'] = 30 * value
      if (field === 'w' && p.kind === 'screen')
        p.x = Math.round(draft.points[0].x + (draft.points[0].w - value) / 2)
      p[field] = value
    }
  }
  const result = validatePoint(draft, p)
  if (!result.ok) return { ...fail(result.message), ...result }
  if (!['checked', 'checkNote'].includes(field)) draft.pendingConfirm = null
  try {
    return { ok: true, diff: commitPlan(s, draft) }
  } catch (e) {
    return fail(e.message)
  }
}
export function planVersion(s) {
  const { venue, points, extras, prices, rate, inclusive, fee, tier } = s
  const { customPhotoDataUrl, customFloorplanDataUrl, ...geometry } = venue
  geometry.photoHash = customPhotoDataUrl ? fnv1a(customPhotoDataUrl) : ''
  geometry.floorplanHash = customFloorplanDataUrl ? fnv1a(customFloorplanDataUrl) : ''
  if (s.aiRenderDataUrl) geometry.renderHash = fnv1a(s.aiRenderDataUrl)
  const json = JSON.stringify(
    { venue: geometry, points, extras, prices, rate, inclusive, fee, tier },
    (_, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, v[k]]),
          )
        : v,
  )
  return fnv1a(json)
}
function fnv1a(json) {
  let hash = 0x811c9dc5
  for (const b of new TextEncoder().encode(json)) hash = Math.imul(hash ^ b, 0x01000193)
  return (hash >>> 0).toString(16).padStart(8, '0')
}
