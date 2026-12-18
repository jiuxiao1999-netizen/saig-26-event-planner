import { test, expect } from 'bun:test'
import * as X from 'xlsx'
import { venue, createState, setVenueField, confirmOverlayCalibration } from '../src/core/venues.js'
import { computeSeatingLayout, errors, geometryBadge, overlap, SEAT } from '../src/core/geometry.js'
import { applyCommand, generate, adjust } from '../src/core/agent.js'
import { quote, setPointField, planVersion, addCustomExtra, removeCustomExtra, checkAllMaterials } from '../src/core/plan.js'
import { optimizeBudget, confirmPending, dismissPending } from '../src/core/engine.js'
import { applyTier, compareTiers } from '../src/core/tiers.js'
import { svg } from '../src/ui/svg.js'
import { aiStatus, watermarkPhoto } from '../src/ui/feedback.js'
import { files, proposal, UPLOAD_LABEL } from '../src/core/files.js'

const chair = (s) => s.points.find((p) => p.kind === 'seating')
const total = (s) => quote(s).total
const reduce = (s) => s.pendingConfirm.options.findIndex((o) => o.type === 'reduce-seats')
test('B1 B2 B3 户外默认、加宽和拒绝', () => {
  const s = venue()
  expect(total(s)).toBe(2323138)
  expect(adjust(s, '舞台加宽到16米')).toContain('上限')
  expect(s).toEqual(venue())
  const { diff } = applyCommand(s, '舞台加宽到12米')
  expect(diff.some((r) => r.path === 'total')).toBe(true)
  expect(total(s)).toBe(2435074)
})
test('B4 预算按序降级，节省含税费', () => {
  const s = venue()
  adjust(s, '舞台加宽到12米')
  const r = applyCommand(s, '预算22000')
  expect(r.reached).toBe(true)
  expect(r.applied.map((a) => a.item.slice(0, 3))).toEqual(['P01', 'P02', 'P03'])
  expect(r.applied.reduce((n, a) => n + a.savedCents, 0)).toBe(2435074 - 2108594)
  expect([total(s), chair(s).qty, s.pendingConfirm]).toEqual([2108594, 140, null])
})
test("B5 B5' 自动不减座，授权后保留最大可行人数", () => {
  const s = venue()
  adjust(s, '舞台加宽到12米')
  const r = applyCommand(s, '预算20000')
  expect([total(s), chair(s).qty, r.reached, r.gapCents]).toEqual([2108594, 140, false, 108594])
  expect(r.note).not.toContain('已在预算内')
  expect(reduce(s)).toBeGreaterThan(0)
  const trial = structuredClone(s)
  while (total(trial) > 2000000 && chair(trial).qty) chair(trial).qty--
  const { diff, totalCents } = confirmPending(s, reduce(s))
  expect(totalCents).toBeLessThanOrEqual(2000000)
  expect(chair(s).qty).toBe(chair(trial).qty)
  expect(diff.find((d) => d.path === 'points.P04.qty')).toMatchObject({
    before: '140把',
    after: chair(trial).qty + '把',
  })
  expect(s.history.at(-1)[0].label).toContain('经用户授权')
  expect(s.pendingConfirm).toBeNull()
})
test('B6 B7 N3 签到墙不串舞台', () => {
  for (const cmd of ['签到墙4米', '签到墙加宽到4米']) {
    const s = venue(2)
    expect(total(s)).toBe(2766452)
    applyCommand(s, cmd)
    expect([total(s), s.points[6].w, s.points[0].w]).toEqual([2739027, 40, 80])
  }
})
test('B8 B9 室内舞台尺寸和单价', () => {
  const s = venue(2)
  adjust(s, '舞台加宽到12米')
  expect(total(s)).toBe(2955344)
  expect(setPointField(s, 'S01', 'price', 145).ok).toBe(true)
  expect(total(s)).toBe(2997320)
})
test('N1 N2 N4 实体优先级及未识别条款', () => {
  const { s } = generate('SAIG户外市集开幕式，140人，6个市集展棚', 2)
  expect([
    s.v,
    chair(s).qty,
    s.points.filter((p) => p.kind === 'tent').reduce((n, p) => n + p.qty, 0),
  ]).toEqual([1, 140, 6])
  const a = generate('峰会80人，签到墙4米，舞台宽10米', 1).s
  expect([a.v, chair(a).qty, quote(a).items[6].qty, a.points[0].w]).toEqual([2, 80, 9.6, 100])
  const r = applyCommand(s, '140人，顺便把灯光调暗一点')
  expect(r.unrecognized).toContain('顺便把灯光调暗一点')
  expect(r.note).toContain('以下条款未理解')
  expect(applyCommand(s, '户外室内').unrecognized.length).toBeGreaterThan(0)
  expect(s.v).toBe(1)
})
for (const [v, cols, rows, capacity, qty, base] of [
  [1, 21, 7, 147, 140, 2323138],
  [2, 16, 7, 112, 110, 2766452],
]) {
  test('N5 N6 面积和逐椅几何 ' + v, () => {
    const s = venue(v),
      q = quote(s),
      p = chair(s),
      layout = computeSeatingLayout(p)
    const area = { P01: 40, P07: 14.4, S01: 24, S02: 36, S07: 12 }
    q.items.forEach((r, i) => {
      expect(r.area).toBe(area[r.id] ?? null)
      expect(q.lines[i].area).toBe(area[r.id] ?? 0)
    })
    expect(layout).toMatchObject({ cols, rows, capacity, drawn: qty, ok: true })
    expect(layout.seats.length).toBe(q.items.find((r) => r.id === p.id).qty)
    const rects = layout.seats.map((r) => ({ ...r, w: SEAT.seatW, d: SEAT.seatD }))
    rects.forEach((r, i) => {
      expect(r.x >= p.x && r.y >= p.y && r.x + r.w <= p.x + p.w && r.y + r.d <= p.y + p.d).toBe(true)
      expect(rects.slice(0, i).some((b) => overlap(b, r))).toBe(false)
    })
  })
  test('N10 三档可逆 ' + v, () => {
    const s = venue(v),
      orig = structuredClone(s),
      { tiers } = compareTiers(s)
    expect(s).toEqual(orig)
    expect(tiers[0].totalCents).toBeLessThan(base)
    expect(tiers[1].totalCents).toBe(base)
    expect(tiers[2].totalCents).toBeGreaterThan(base)
    for (const i of [0, 2, 1]) {
      applyTier(s, tiers[i].tier)
      expect(total(s)).toBe(tiers[i].totalCents)
      expect(chair(s).qty).toBe(qty)
      expect(s.points.map((p) => [p.x, p.y])).toEqual(orig.points.map((p) => [p.x, p.y]))
      expect(quote(s).items.filter((r) => r.kind === 'extra')).toHaveLength(i === 2 ? 1 : 0)
    }
  })
  test('N11 版本与四种导出一致 ' + v, () => {
    const s = venue(v),
      version = planVersion(s)
    expect(version).toMatch(/^[a-f0-9]{8}$/)
    expect(planVersion(s)).toBe(version)
    s.points[0].material += '升级'
    const id = planVersion(s)
    expect(id).not.toBe(version)
    const pack = files(s, [])
    expect(JSON.parse(pack['plan.json']).planVersion).toBe(id)
    expect(pack['VERSION.txt']).toBe(id)
    expect(pack['proposal.html'].match(/<footer>.*?<\/footer>/)?.[0]).toContain(id)
    expect(X.read(pack['quote.xlsx'], { type: 'array' }).Sheets['报价单'].A1.v).toContain(id)
  })
}
test('N8 超容量统一拒绝，组合语句回滚', () => {
  const s = venue(2)
  const r = setPointField(s, 'S05', 'qty', 120)
  expect(r).toMatchObject({ ok: false, code: 'CAPACITY_EXCEEDED', capacity: 112 })
  expect(applyCommand(s, '120人').rejected).toContain(r.error)
  expect(applyCommand(s, '舞台宽10米，120人，预算2万').ok).toBe(false)
  expect(s).toEqual(venue(2))
  chair(s).qty = 120
  expect(errors(s)).toContain('S05 座椅超出容量')
})
test('N9 底图和校准状态随方案保留', () => {
  const s = createState({
    v: 1,
    custom: { name: '实拍', W: 250, H: 170, type: 'outdoor', entrance: 'east' },
  })
  for (const key of ['customPhotoDataUrl', 'customFloorplanDataUrl'])
    expect(setVenueField(s, key, 'data:image/png;base64,AA==').ok).toBe(true)
  expect(geometryBadge(s).text).not.toContain('100%')
  confirmOverlayCalibration(s)
  expect(geometryBadge(s).level).toBe('ok')
  setVenueField(s, 'floorplanOverlay.offsetX', 1)
  expect(geometryBadge(s).level).toBe('warn')
  const a = generate('峰会80人', 2, null, s).s
  applyTier(a, 'premium')
  expect(a.venue).toEqual(s.venue)
})
test('不可达预算如实提示、可撤销待确认、可授权删除非核心', () => {
  const s = venue(2)
  optimizeBudget(s, 100)
  expect(s.pendingConfirm.options.at(-1).reason).toContain('即使减座仍差')
  const before = structuredClone(s)
  dismissPending(s)
  expect(s).toEqual({ ...before, pendingConfirm: null })
  optimizeBudget(s, 100)
  const op = s.pendingConfirm.options[0]
  expect(confirmPending(s, 0).totalCents).toBe(op.resultTotalCents)
  expect(s.points.some((p) => p.id === op.applyPayload.pointId)).toBe(false)
  expect(chair(s).qty).toBe(110)
})

test('组合顺序、面积联动和点位字段', () => {
  const s = venue(2)
  const result = applyCommand(
    s,
    '预算2万以内，户外，舞台加宽到12米签到墙宽4米，6个展棚，140人，6%不含税，P08单价300元',
  )
  expect(result.unrecognized).toEqual([])
  expect(result.ok).toBe(true)
  expect(s.v).toBe(1)
  expect([s.points[0].w, s.points[6].w, s.prices.P08, chair(s).qty]).toEqual([120, 40, 30000, 140])
  expect(result.totalCents).toBe(total(s))
  expect(result.gapCents).toBe(total(s) - 2000000)
  const a = venue(2)
  expect(applyCommand(a, 'LED 屏宽9米').ok).toBe(false)
  expect(applyCommand(a, 'LED屏宽9米，舞台宽10米').ok).toBe(true)
  expect(a.points[1].w).toBe(90)
  expect(applyCommand(a, '舞台宽6米').ok).toBe(true)
  expect(a.points[1].w).toBe(60)
})
test('展棚单件与整排占地、空排撤除和恢复', () => {
  const s = venue()
  for (const n of [8, 7, 1, 0, 3, 6]) {
    expect(applyCommand(s, n + '个展棚').ok).toBe(true)
    const tents = s.points.filter((p) => p.kind === 'tent')
    expect(tents.reduce((n, p) => n + p.qty, 0)).toBe(n)
    for (const p of tents) expect([p.unitSpec, p.w, p.d]).toEqual(['3×3m/个', 30, 30 * p.qty])
    expect(errors(s)).toEqual([])
  }
})
test('最近三十次变更、容量端点和无效输入', () => {
  const s = venue()
  for (let i = 1; i <= 35; i++) setPointField(s, 'P04', 'qty', i)
  expect(s.history).toHaveLength(30)
  expect(applyCommand(s, '147人').ok).toBe(true)
  const before = structuredClone(s)
  expect(applyCommand(s, '148人').ok).toBe(false)
  expect(setPointField(s, 'P04', 'qty', 1.5).ok).toBe(false)
  expect(setVenueField(s, 'floorplanOverlay.calibrated', true).ok).toBe(false)
  expect(s).toEqual(before)
})

test('P0 横竖图均按短边和实际字宽烧录完整来源', () => {
  expect(UPLOAD_LABEL).toBe('客户提供场地图 · 仅作场地示意')
  for (const [w, h] of [
    [1600, 900],
    [600, 1000],
    [200, 1600],
    [1600, 200],
  ]) {
    let bar, label
    const ctx = {
      measureText() {
        return { width: parseInt(this.font.split(' ')[1]) * 18 }
      },
      fillRect(...args) {
        bar = args
      },
      fillText(...args) {
        label = args
      },
    }
    watermarkPhoto(ctx, w, h)
    expect(label[0]).toBe(UPLOAD_LABEL)
    expect(label[1]).toBe(w / 2)
    expect(label[2]).toBe(h - bar[3] / 2)
    expect(bar[1] + bar[3]).toBe(h)
    expect(ctx.measureText().width).toBeLessThanOrEqual(label[3])
    expect(label[3]).toBeLessThan(w)
    expect(bar[3]).toBeLessThan(h)
    expect(ctx.textBaseline).toBe('middle')
  }
})

for (const [v, id, unitW, spec, amount] of [
  [1, 'P08', 20, '2×0.8×0.75 m', 56000],
  [2, 'S06', 12, '1.2×0.6×0.75 m', 64000],
]) {
  test('P1 签到台单件规格、数量联动及原子拒绝 ' + id, () => {
    const state = venue(v)
    const row = () => quote(state).items.find((p) => p.id === id)
    expect(row()).toMatchObject({ unitW, footprintW: unitW, w: 2 * unitW, subtotal: amount, h: 7.5 })
    expect(row().unitSpec).toContain(spec)
    const xy = v === 1 ? [15, 142] : [60, 108]
    expect([row().x, row().y]).toEqual(xy)
    expect(setPointField(state, id, 'qty', 3).ok).toBe(true)
    expect(row()).toMatchObject({ w: 3 * unitW, subtotal: amount * 1.5 })
    expect(errors(state)).toEqual([])
    const before = structuredClone(state)
    expect(setPointField(state, id, 'qty', 4).error).toMatch(/重叠|通道/)
    expect(applyCommand(state, id + '数量改为20张').ok).toBe(false)
    expect(setPointField(state, id, 'w', 50).ok).toBe(false)
    expect(state).toEqual(before)
    expect(applyCommand(state, id + '数量改为2张').ok).toBe(true)
    expect([row().x, row().y]).toEqual(xy)
    expect(applyCommand(state, '签到台改为3张').ok).toBe(true)
    expect(row().w).toBe(3 * unitW)
    const manual = venue(v)
    expect(setPointField(manual, id, 'x', xy[0] + 1).ok).toBe(true)
    const moved = structuredClone(manual)
    expect(setPointField(manual, id, 'qty', 3).ok).toBe(false)
    expect(manual).toEqual(moved)
  })

  test('P1 缩放保留报价和安全通道，重新生成仍按新中轴布局 ' + v, () => {
    const state = venue(v),
      amount = total(state)
    for (const [W, H] of [
      [200, 140],
      [260, 180],
    ]) {
      expect(setVenueField(state, 'W', W).ok).toBe(true)
      expect(setVenueField(state, 'H', H).ok).toBe(true)
      for (const a of [state, generate('', v, null, state).s]) {
        expect(errors(a)).toEqual([])
        expect([a.W, a.H, total(a)]).toEqual([W, H, amount])
        for (const p of a.points.filter((p) => ['stage', 'screen', 'seating', 'arch'].includes(p.kind)))
          expect(2 * p.x + p.w).toBe(W)
        expect(a.reserve.x + a.reserve.w).toBeLessThanOrEqual(W)
        expect(a.reserve.y + a.reserve.d).toBeLessThanOrEqual(H)
      }
    }
    expect(setPointField(state, state.points[0].id, 'w', 120).ok).toBe(true)
    expect(state.points[0].x).toBe(70)
    const before = structuredClone(state)
    expect(setVenueField(state, 'W', 100).error).toContain('最小建议尺寸')
    expect(setVenueField(state, 'H', 80).ok).toBe(false)
    expect(state).toEqual(before)
  })
}

test('P1 武昌异地活动重排与主题物料不沿用地标', () => {
  const title = '武昌江滩草坪新品发布会'
  const { s, ok } = generate(title + '，80人，舞台宽8米，4个展棚', 2)
  expect(ok).toBe(true)
  expect([s.title, s.venue.name, s.v, total(s)]).toEqual([title, title, 1, 1940690])
  expect(applyCommand(s, '场地宽20米，场地深14米').ok).toBe(true)
  expect([s.W, s.H, chair(s).qty]).toEqual([200, 140, 80])
  expect(errors(s)).toEqual([])
  expect(s.points.find((p) => p.id === 'P09')).toMatchObject({ name: '主题拍照打卡装置', w: 25, d: 25 })
  expect(s.prices.P09).toBe(245000)
  const html = files(s, [])['proposal.html']
  expect(html).toContain(title)
  expect(html).not.toContain('巴公房子')
  expect(generate('SAIG户外市集开幕式，140人，6个市集展棚').s.title).toBe(venue().title)
})

test('P1 底图等比居中，客户照片与底图各自参与四处版本', () => {
  const s = venue()
  expect(planVersion(s)).toBe(planVersion(venue()))
  for (const key of ['customPhotoDataUrl', 'customFloorplanDataUrl']) {
    for (const data of ['AAAA', 'AQID']) {
      const old = planVersion(s)
      setVenueField(s, key, 'data:image/png;base64,' + data)
      const id = planVersion(s),
        pack = files(s, [])
      expect(id).not.toBe(old)
      expect(pack['VERSION.txt']).toBe(id)
      expect(JSON.parse(pack['plan.json']).planVersion).toBe(id)
      expect(pack['proposal.html'].match(/<footer>.*?<\/footer>/)[0]).toContain(id)
      expect(X.read(pack['quote.xlsx'], { type: 'array' }).Sheets['报价单'].A1.v).toContain(id)
      expect(pack['proposal.html']).toContain(UPLOAD_LABEL)
    }
  }
  expect(svg(s)).toContain('preserveAspectRatio="xMidYMid meet"')
})

test('P2 冲突子句不改任一点，独立有效子句仍可执行', () => {
  const s = venue(2)
  const r = applyCommand(s, 'S03 LED 主屏加宽到7米')
  expect(r.ok).toBe(false)
  expect(r.unrecognized.join()).toContain('编号与名称冲突，请确认目标点位')
  expect(s).toEqual(venue(2))
  expect(applyCommand(s, 'S02 左辅屏宽1米，签到墙4米').ok).toBe(true)
  expect([s.points[1].w, s.points[2].w, s.points[6].w]).toEqual([80, 15, 40])
  expect(applyCommand(s, 'S02 LED 主屏加宽到7米').unrecognized).toEqual([])
  expect(s.points[1].w).toBe(70)
})
test('P2 AI 回退、恢复徽章', () => {
  expect(aiStatus(false)).toBe('🟡 已回退本地离线引擎（AI 响应超时）')
  expect(aiStatus(true)).toContain('已连线')
})

for (const v of [1, 2]) {
  test('T05 三档逐项未税差价与费税严格守恒 · 场地 ' + v, () => {
    const s = venue(v)
    for (const inclusive of [false, true]) for (const fee of [true, false]) for (const rate of [3, 6, 9, 13]) {
      Object.assign(s, { inclusive, fee, rate })
      const { tiers, standardTotalCents } = compareTiers(s)
      expect(standardTotalCents).toBe(total(s))
      expect(tiers.map(t => Math.sign(t.deltaTotalCents))).toEqual([-1, 0, 1])
      expect(tiers[1].breakdown).toEqual([])
      expect(tiers[2].breakdown.some(p => p.id === 'X01' && p.baseCents === 0)).toBe(true)
      for (const t of tiers) {
        let sum = 0
        for (const p of t.breakdown) {
          expect(Number.isSafeInteger(p.deltaCents)).toBe(true)
          expect(p.deltaCents).toBe(p.tierCents - p.baseCents)
          expect(p.changeDesc).toContain('¥')
          sum += p.deltaCents
        }
        expect(sum + t.feeDeltaCents + t.taxDeltaCents).toBe(t.deltaTotalCents)
        expect(t.deltaTotalCents).toBe(t.totalCents - standardTotalCents)
        expect(t.taxDeltaCents).toBe(t.tax - tiers[1].tax)
        if (!fee) expect(t.feeDeltaCents).toBe(0)
        expect(t.deltaSummary).toContain(chair(s).qty + ' 席')
      }
    }
  })
}

test('T05 人工编辑、增删物料、校对、含税报价与 Excel 回读', () => {
  const s = venue()
  const edit = (key, value) => expect(setPointField(s, 'P01', key, value).ok).toBe(true)
  edit('name', '开幕舞台')
  edit('unitSpec', '加厚台面')
  edit('material', '红地毯')
  edit('checked', true)
  edit('checkNote', '甲方确认加厚地毯')
  expect(setPointField(s, 'P01', 'qty', 42).ok).toBe(false)
  const { id } = addCustomExtra(s, { name: '纪念品', unitSpec: '每盒 5 件', material: '礼盒', qty: 3, unit: '盒', price: 123.45 })
  const q = quote(s)
  expect([q.fee, q.net, q.tax, q.total, q.upper]).toEqual([202944, 2232379, 133943, 2366322, '贰万叁仟陆佰陆拾叁元贰角贰分'])
  expect(compareTiers(s).standardTotalCents).toBe(q.total)
  const pack = files(s, [])
  const wb = X.read(pack['quote.xlsx'], { type: 'array' })
  const read = key => X.utils.sheet_to_json(wb.Sheets[key], { header: 1 })
  const rows = read('物料清单')
  expect(rows[0].slice(-2)).toEqual(['人工校对', '校对备注'])
  expect(rows[1]).toEqual(['P01','开幕舞台','10 × 4 × 0.6','红地毯',40,'㎡','加厚台面','已校对','甲方确认加厚地毯'])
  expect(rows.at(-1).slice(3,8)).toEqual(['礼盒',3,'盒','每盒 5 件','待校对'])
  expect(read('报价单').at(-5)).toEqual([id,'纪念品',3,'盒',123.45,370.35])
  expect(read('报价单').at(-1)[5]).toBe(q.total / 100)
  expect(read('点位坐标')).toHaveLength(11)
  expect(pack['proposal.html']).toContain('甲方确认加厚地毯')
  applyTier(s, 'premium')
  checkAllMaterials(s)
  expect(quote(s).items.every(p => p.checked)).toBe(true)
  expect(removeCustomExtra(s, 'X01').ok).toBe(false)
  applyTier(s, 'standard')
  expect(total(s)).toBe(q.total)
  expect(removeCustomExtra(s, id).ok).toBe(true)
  expect(total(s)).toBe(2323138)
  expect(s.prices[id]).toBeUndefined()
})

test('T05 干净蓝图和带水印导出分离，PDF 与 HTML 复用完整 A4 方案书', async () => {
  const scene = await Bun.file(new URL('../src/ui/scene3d.js', import.meta.url)).text()
  const clean = scene.split('async function captureBlueprintPng()')[1].split('async function captureWatermarkedPng')[0]
  expect(clean).toContain('1280, 720')
  expect(clean).not.toMatch(/fillText|LIVE3D_LABEL/)
  const s = venue()
  s.aiRenderDataUrl = 'data:image/jpeg;base64,QUJD'
  const extras = { snapshot3dPng: 'data:image/png;base64,REVG' }
  const html = proposal(s, [], extras)
  expect(files(s, [], extras)['proposal.html']).toBe(html)
  expect(html.match(/data-section=/g)).toHaveLength(10)
  expect(html.match(/class="tier-detail"/g)).toHaveLength(3)
  for (const text of ['@page { size: A4; margin: 12mm }','@media print','break-inside: avoid',
    '<svg', extras.snapshot3dPng, s.aiRenderDataUrl, '方案示意 · 非实景（AI生成）', '物料差额',
    '10% 搭运费差额','税额差额','总差价','-¥5,326.28','+¥11,823.24','人工校对','校对备注','人民币大写'])
    expect(html).toContain(text)
})
