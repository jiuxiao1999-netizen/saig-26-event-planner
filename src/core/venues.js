import { computeSeatingLayout, errors } from './geometry.js'
const data = [
  ['P01', '主舞台', 70, 0, 100, 40, 6.0, '铝合金桁架+钢台板+红地毯', 40.0, '㎡'],
  ['P02', '左音响灯光塔', 45, 5, 10, 10, 40.0, '铝合金桁架+线阵音箱', 1.0, '套'],
  ['P03', '右音响灯光塔', 185, 5, 10, 10, 40.0, '铝合金桁架+线阵音箱', 1.0, '套'],
  ['P04', '观众席', 50, 50, 140, 50, 8.0, '白色宴会椅', 140.0, '把'],
  ['P05', '西排市集展棚', 5, 10, 30, 90, 25.0, '3×3m 白色篷房', 3.0, '个'],
  ['P06', '东排市集展棚', 205, 10, 30, 90, 25.0, '3×3m 白色篷房', 3.0, '个'],
  ['P07', '签到背景墙', 10, 125, 60, 10, 24.0, '桁架+户外 PP 写真喷绘', 14.4, '㎡'],
  ['P08', '签到台', 15, 142, 40, 8, 7.5, '雪弗板烤漆台面', 2.0, '张'],
  ['P09', '巴公房子红砖拍照装置', 70, 128, 25, 25, 28.0, '木作+红砖肌理贴膜', 1.0, '座'],
  ['P10', '入口拱门（可通行）', 95, 152, 50, 8, 40.0, '桁架门头+喷绘', 1.0, '座'],
  ['S01', '主舞台', 50, 4, 80, 30, 4.0, '钢台板+黑色地毯', 24.0, '㎡'],
  ['S02', 'LED 主屏', 50, 0, 80, 4, 45.0, 'P2.5 室内 LED', 36.0, '㎡'],
  ['S03', '左侧辅屏', 10, 5, 15, 5, 20.0, '75 寸立式电视', 1.0, '台'],
  ['S04', '右侧辅屏', 155, 5, 15, 5, 20.0, '75 寸立式电视', 1.0, '台'],
  ['S05', '剧院式座椅区', 35, 45, 110, 50, 8.0, '会议软椅', 110.0, '把'],
  ['S06', '签到台', 60, 108, 24, 6, 7.5, '雪弗板烤漆台面', 2.0, '张'],
  ['S07', '品牌签到墙', 5, 108, 50, 5, 24.0, '桁架+室内灯布', 12.0, '㎡'],
  ['S08', '茶歇区', 120, 105, 55, 15, 9.0, '长条桌+白色台布', 4.0, '张'],
  ['S09', '开发者 Demo 展台', 5, 45, 20, 40, 22.0, '标摊铝料+KT 板', 1.0, '个'],
  ['S10', '直播导播台', 155, 50, 20, 20, 12.0, '折叠桌+设备架', 1.0, '套'],
]
// Horizontal dimensions in dm. The two 75 cm counters retain exact elevation.
const prices = [
  120, 1600, 1600, 18, 620, 620, 85, 280, 2450, 1450, 135, 260, 850, 850, 24, 320, 98, 380, 1650, 1800,
]

const kinds =
  'stage audio audio seating tent tent signwall checkin decor arch stage screen tv tv seating checkin signwall catering booth control'.split(
    ' ',
  )
const specs = {
  stage: '按 ㎡（台面）',
  screen: '按 ㎡（屏面）',
  signwall: '按 ㎡（立面）',
  audio: '1 套/塔',
  tv: '75 寸/台',
  seating: '0.5×0.5m/把',
  tent: '3×3m/个',
  decor: '2.5×2.5m/座',
  arch: '5m/座（可通行）',
  catering: '1.8m 长桌/张',
  control: '1 套',
}
const overlay = { opacity: 0.35, scale: 1, offsetX: 0, offsetY: 0, rotation: 0, calibrated: false }
export function venue(v = 1) {
  return createState({ v })
}
export function createState({ v = 1, custom } = {}) {
  const out = v === 1
  const points = data
    .slice(out ? 0 : 10, out ? 10 : 20)
    .map(([id, name, x, y, w, d, h, material, qty, unit]) => ({
      id,
      name,
      x,
      y,
      w,
      d,
      h,
      material,
      qty,
      unit,
      priceCode: id,
      passable: id === 'P10',
    }))
  const state = normalizeState({
    venue: {
      id: custom ? 'custom-' + v : out ? 'V1-outdoor' : 'V2-indoor',
      mode: custom ? 'custom' : 'preset',
      name: out ? '黎黄陂路·巴公房子广场市集开幕式' : 'SAIG 开发者峰会室内主会场',
      type: out ? 'outdoor' : 'indoor',
      W: out ? 240 : 180,
      H: out ? 160 : 120,
      entrance: 'south',
      customPhotoDataUrl: null,
      customFloorplanDataUrl: null,
      floorplanOverlay: { ...overlay },
      reserve: out
        ? { id: 'R1', x: 150, y: 125, w: 60, d: 30 }
        : { id: 'R2', x: 155, y: 75, w: 20, d: 20 },
      ...custom,
    },
    points,
    rate: 6,
    inclusive: false,
    fee: true,
    prices: Object.fromEntries(points.map((p, i) => [p.id, prices[i + (out ? 0 : 10)] * 100])),
    extras: [],
    tier: 'standard',
    pendingConfirm: null,
    history: [],
  })
  if (custom) {
    const result = reflowPointsForVenue(state)
    if (!result.ok) throw Error(result.error)
  }
  return state
}
export function normalizeState(s) {
  if (!s.venue) {
    s.venue = venue(s.v).venue
    for (const k of ['W', 'H', 'reserve']) if (s[k] != null) s.venue[k] = s[k]
    s.venue.name = s.title ?? s.venue.name
  }
  const a = s.venue
  s.schema = 2
  s.v = a.reserve.id === 'R1' ? 1 : 2
  s.title = a.name
  s.W = a.W
  s.H = a.H
  s.reserve = { ...a.reserve }
  a.channels = lanes(s)
  s.extras ??= []
  s.history ??= []
  s.pendingConfirm ??= null
  s.tier ??= 'standard'
  for (const p of s.points) {
    p.kind ??= kinds[data.findIndex((r) => r[0] === p.id)] ?? (p.id.startsWith('P') ? 'tent' : 'booth')
    const k = p.kind
    p.locked ??= ['stage', 'screen', 'signwall', 'seating', 'checkin', 'arch'].includes(k)
    p.passable ??= false
    delete p.area
    p.areaAxis = k === 'stage' ? 'd' : ['screen', 'signwall'].includes(k) ? 'h' : null
    p.pricingMode = p.areaAxis ? 'area' : 'each'
    if (p.areaAxis) p.qty = Math.round(p.w * p[p.areaAxis]) / 100
    p.footprintW = k === 'tent' ? 30 : k === 'seating' ? 5 : p.w
    p.footprintD = k === 'tent' ? 30 : k === 'seating' ? 5 : p.d
    p.unitSpec = specs[k] ?? p.w / 10 + '×' + p.d / 10 + 'm/' + p.unit
    if (k === 'checkin') {
      p.unitW = p.id === 'P08' ? 20 : 12
      p.footprintW = p.unitW
      p.unitSpec = [p.unitW, p.d, p.h].map((n) => n / 10).join('×') + ' m（单张）'
    }
    if (p.manualSpec != null) p.unitSpec = p.manualSpec
    if (p.id === 'P09' && !/巴公房子/.test(a.name) && p.name === data[8][1]) {
      p.name = '主题拍照打卡装置'
      if (p.material === data[8][7]) p.material = '木作+主题画面贴膜'
    }
    if (k === 'seating') p.capacityMax = computeSeatingLayout(p).capacity
  }
  return s
}
export function record(s, diff) {
  if (diff.length) s.history = [...s.history, diff].slice(-30)
  return diff
}
export function setVenueField(s, path, value) {
  const a = structuredClone(s.venue)
  const nested = path.startsWith('floorplanOverlay.')
  const obj = nested ? a.floorplanOverlay : a
  const key = nested ? path.slice(17) : path
  const invalid = (error) => ({ ok: false, diff: [], error })
  const choices = {
    type: ['indoor', 'outdoor'],
    mode: ['custom', 'preset'],
    entrance: ['north', 'east', 'south', 'west'],
  }
  const image = ['customPhotoDataUrl', 'customFloorplanDataUrl'].includes(path)
  if (nested) {
    if (
      !['scale', 'opacity', 'rotation', 'offsetX', 'offsetY'].includes(key) ||
      !Number.isFinite(value) ||
      (key === 'scale' && value <= 0) ||
      (key === 'opacity' && (value < 0 || value > 1))
    )
      return invalid('底图参数无效')
  } else if (
    Object.hasOwn(choices, path)
      ? !choices[path].includes(value)
      : image
        ? value !== null && (typeof value !== 'string' || !value.startsWith('data:image/'))
        : path === 'name'
          ? typeof value !== 'string' || !value.trim()
          : !['W', 'H'].includes(path) || !Number.isSafeInteger(value) || value <= 0
  )
    return invalid('场地参数无效')
  if (obj[key] === value) return { ok: true, diff: [] }
  const show = (x) => (image ? (x ? '已上传' : '无') : String(x))
  const diff = [{ path: 'venue.' + path, label: path, before: show(obj[key]), after: show(value) }]
  obj[key] = value
  if (path === 'mode') {
    a.id = value === 'custom' ? 'custom-' + s.v : s.v === 1 ? 'V1-outdoor' : 'V2-indoor'
  }
  if (
    ((nested && key !== 'opacity') || path === 'customFloorplanDataUrl' || ['W', 'H'].includes(path)) &&
    a.floorplanOverlay.calibrated
  ) {
    a.floorplanOverlay.calibrated = false
    diff.push(calibrationDiff(false))
  }
  const draft = { ...s, venue: a }
  if (['W', 'H'].includes(path)) {
    const result = reflowPointsForVenue(draft)
    if (!result.ok) return invalid(result.error)
    s.points = draft.points
    s.pendingConfirm = null
    draft.venue.mode = 'custom'
    draft.venue.id = 'custom-' + s.v
  }
  s.venue = draft.venue
  normalizeState(s)
  return { ok: true, diff: record(s, diff) }
}
function calibrationDiff(on) {
  return {
    path: 'venue.floorplanOverlay.calibrated',
    label: '底图校准',
    before: String(!on),
    after: String(on),
  }
}
export function confirmOverlayCalibration(s) {
  if (s.venue.floorplanOverlay.calibrated) return []
  s.venue.floorplanOverlay.calibrated = true
  normalizeState(s)
  return record(s, [calibrationDiff(true)])
}
// Keep the cross aisle continuous. In a shallow plaza move it north with the
// seats and tent rows, leaving at least 2.5 m for the photo installation.
export function lanes({ W, H, v }) {
  const mid = Math.round(W / 2)
  if (v === 1) {
    const y = Math.min(100, H - 45)
    return [
      { x: 0, y, w: W, d: 20 },
      { x: mid - 20, y: y + 20, w: 40, d: H - y - 20 },
    ]
  }
  return [
    { x: 0, y: 95, w: W, d: 10 },
    { x: mid - 5, y: 105, w: 30, d: H - 105 },
    { x: mid - 65, y: 34, w: 10, d: 61 },
    { x: mid + 55, y: 34, w: 10, d: 61 },
  ]
}

// Standard two-table positions stay fixed. Wider rows align with the wall
// outdoors or sit in front of it indoors, clear of the entrance aisle.
export function checkinPosition(s, w) {
  const { H, channels } = s.venue
  if (s.v === 1) {
    const wall = s.points.find((p) => p.id === 'P07')
    return { x: w <= 55 ? 15 : 10, y: Math.max(wall.y + wall.d, H - 18) }
  }
  const lane = channels[1].x
  return w <= 25 ? { x: lane - 25, y: H - 12 } : { x: lane - 36, y: H - 6 }
}

// Work on a candidate so a failed resize cannot move any live point.
export function reflowPointsForVenue(s) {
  const draft = normalizeState({
    ...s,
    venue: structuredClone(s.venue),
    points: structuredClone(s.points),
  })
  const { W, H, v, points, venue } = draft
  const mid = Math.round(W / 2)
  const byId = Object.fromEntries(points.map((p) => [p.id, p]))
  function place(id, x, y) {
    if (byId[id]) Object.assign(byId[id], { x, y })
  }
  for (const p of points) {
    if (['stage', 'screen', 'seating', 'arch'].includes(p.kind)) p.x = Math.round((W - p.w) / 2)
  }
  const aisle = venue.channels[0].y
  const reserve = venue.reserve
  if (v === 1) {
    const edge = Math.min(5, Math.floor((W - byId.P04.w) / 2) - 30)
    const tower = Math.min(45, mid - Math.ceil(byId.P01.w / 2) - 10, Math.max(edge + 30, mid - 75))
    place('P02', tower, 5)
    place('P03', W - tower - 10, 5)
    byId.P04.y = aisle - byId.P04.d
    place('P05', edge, aisle - 90)
    place('P06', W - edge - 30, aisle - 90)
    const back = aisle + 20
    const arch = byId.P10
    arch.y = H - arch.d
    const wallY = Math.max(back, H - 35)
    place('P07', 10, wallY)
    Object.assign(byId.P08, checkinPosition(draft, byId.P08.w))
    const photo = byId.P09
    const leftEnd = Math.max(byId.P07.x + byId.P07.w, byId.P08.x + byId.P08.w)
    let rightStart = arch.x + arch.w + 5
    if (photo) {
      const fitsLeft = leftEnd + photo.w <= arch.x
      place('P09', fitsLeft ? leftEnd : arch.x + arch.w, Math.max(back, H - photo.d - 7))
      if (!fitsLeft) rightStart = photo.x + photo.w
    }
    Object.assign(reserve, {
      x: rightStart,
      y: Math.max(back, H - 35),
      w: Math.min(60, W - rightStart),
      d: Math.min(30, H - back),
    })
  } else {
    place('S03', 10, 5)
    place('S04', W - 25, 5)
    Object.assign(byId.S06, checkinPosition(draft, byId.S06.w))
    place('S07', 5, H - 12)
    place('S08', W - 60, H - 15)
    place('S09', 5, 45)
    place('S10', W - 25, 50)
    reserve.x = W - 25
  }
  for (const [i, p] of points.filter((p) => /^[PS]1[12]$/.test(p.id)).entries())
    place(p.id, reserve.x + i * 30, reserve.y)
  const issues = errors(draft)
  if (reserve.x < 0 || reserve.y < 0 || reserve.x + reserve.w > W || reserve.y + reserve.d > H)
    issues.push('预留区越界')
  if (issues.length || reserve.w <= 0 || reserve.d <= 0)
    return {
      ok: false,
      error:
        '无法安全重排，默认布局最小建议尺寸 ' +
        (v === 1 ? '20 × 14 m' : '18 × 12 m') +
        '。' +
        issues.join('、'),
    }
  Object.assign(s, draft)
  return { ok: true }
}
