import { test, expect } from 'bun:test'
import { readFileSync as read, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import * as X from 'xlsx'
import { venue, lanes } from '../src/core/venues.js'
import { errors, overlap, resize } from '../src/core/geometry.js'
import { quote } from '../src/core/plan.js'
import { adjust, generate } from '../src/core/agent.js'
import { workbook } from '../src/core/excel.js'
import { confirmPending, money, cents, amountCentsToChineseUppercase as upper } from '../src/core/engine.js'
import { svg } from '../src/ui/svg.js'
import { proposal } from '../src/core/files.js'
const html = read('dist/index.html', 'utf8')
for (const v of [1, 2]) {
  const s = venue(v),
    max = v === 1 ? 13 : 12,
    cap = v === 1 ? 2 : 1
  const path = 'deliverables/venues/venue-' + (v === 1 ? '1-outdoor' : '2-indoor') + '/'
  test('场地 ' + v + ' 默认方案', () => {
    expect(s.points).toHaveLength(10)
    expect(errors(s)).toEqual([])
    expect(svg(s)).toContain('viewBox="0 0 ' + s.W * 10 + ' ' + s.H * 10 + '"')
    expect(quote(s).total).toBe(v === 1 ? 2323138 : 2766452)
  })
  for (const [i, p] of s.points.entries()) {
    test(p.id + ' 边界和落图坐标', () => {
      expect([p.x, p.y, p.w, p.d].every(Number.isInteger)).toBe(true)
      expect(p.x >= 0 && p.y >= 0 && p.x + p.w <= s.W && p.y + p.d <= s.H).toBe(true)
      expect(svg(s)).toContain(
        `x="${p.x * 10}" y="${p.y * 10}" width="${p.w * 10}" height="${p.d * 10}"`,
      )
      const bad = venue(v)
      bad.points[i].x = -1
      expect(errors(bad).join()).toContain(p.id + ' 越界')
    })
    test(p.id + ' 不与其他点位重叠', () => {
      expect(s.points.some((q) => q !== p && overlap(p, q))).toBe(false)
      const bad = venue(v)
      Object.assign(bad.points[i], { x: bad.points[(i + 1) % 10].x, y: bad.points[(i + 1) % 10].y })
      expect(errors(bad).join()).toContain('重叠')
    })
    test(p.id + ' 通道', () => {
      expect(lanes(s).some((l) => overlap(l, p))).toBe(p.id === 'P10')
      const bad = venue(v)
      bad.points[i].y = lanes(s)[0].y
      expect(errors(bad).join().includes('占用通道')).toBe(p.id !== 'P10')
    })
  }
  for (const w of [0, 8, 12, max + 0.1, max])
    test(v + ' 舞台宽度 ' + w, () => {
      const a = venue(v),
        msg = adjust(a, '把主舞台加宽到' + w + '米')
      if (w <= 0 || w > max) {
        expect(msg).toContain('上限')
        expect(a).toEqual(s)
      } else {
        const p = a.points[0]
        expect(p.x * 2 + p.w).toBe(s.W)
        expect(quote(a).items[0].qty).toBe((w * p.d) / 10)
        expect(errors(a)).toEqual([])
      }
    })
  test(v + ' 预留区、满额、撤展', () => {
    const a = venue(v)
    adjust(a, '增加' + cap + '个市集展棚')
    expect(a.points.length).toBe(10 + cap)
    expect(errors(a)).toEqual([])
    for (const p of a.points.slice(10)) {
      const r = a.reserve
      expect(p.x >= r.x && p.x + p.w <= r.x + r.w && p.y >= r.y && p.y + p.d <= r.y + r.d).toBe(true)
    }
    expect(adjust(a, '增加1个展棚')).toContain('未应用')
    adjust(a, '减少' + cap + '个展棚')
    expect(a.points).toHaveLength(10)
  })
  for (const rate of [3, 6, 9, 13])
    for (const inclusive of [false, true]) {
      test(v + ' 税率 ' + rate + ' 含税 ' + inclusive, () => {
        const a = venue(v)
        adjust(a, '换' + rate + '%' + (inclusive ? '' : '不') + '含税报价')
        expect([a.rate, a.inclusive]).toEqual([rate, inclusive])
        const q = quote(a)
        expect(q.net + q.tax).toBe(q.total)
        expect(q.lines.reduce((n, p) => n + p.subtotal, 0)).toBe(inclusive ? q.total : q.net)
        expect(q.tax).toBe(Math.round(((q.base + q.fee) * rate) / (inclusive ? 100 + rate : 100)))
        const wb = X.read(workbook(a), { type: 'array' })
        expect(wb.SheetNames).toEqual(['报价单', '物料清单', '点位坐标', '价格表'])
        const rows = X.utils.sheet_to_json(wb.Sheets['报价单'], { header: 1 })
        expect(rows.at(-1)[1]).toBe(upper(q.total))
        expect(rows.at(-1)[5]).toBe(q.total / 100)
        expect(rows.slice(1, -3).reduce((sum, row) => sum + cents(row[5]), 0)).toBe(q.base + q.fee)
        expect(rows.at(-2)[5]).toBe(q.tax / 100)
        expect(rows.at(-3)[5]).toBe(q.net / 100)
      })
    }
  test(v + ' 运输费关闭', () => expect(quote({ ...s, fee: false }).fee).toBe(0))
  test(v + ' 材质与 HTML 转义', () => {
    const a = venue(v)
    adjust(a, '把' + s.points[0].id + '材质换成<木制>')
    expect(proposal(a, ['', ''])).toContain('&lt;木制&gt;')
  })
  test(v + ' 超限禁导出', () => {
    const a = venue(v)
    resize(a.points[0], 160)
    expect(() => workbook(a)).toThrow()
  })
  test(v + ' 六件交付与回读', () => {
    expect(readdirSync(path).filter((f) => !f.startsWith('.')).length).toBe(6)
    expect(JSON.parse(read(path + 'plan.json')).quote.total).toBe(quote(s).total)
    expect(X.read(read(path + 'quote.xlsx'), { type: 'buffer' }).Sheets['报价单'].F15.v).toBe(
      quote(s).total / 100,
    )
    expect(read(path + 'floorplan.svg', 'utf8')).toBe(svg(s))
  })
  for (const side of ['before', 'after'])
    test(v + ' ' + side + ' 水印像素、元数据和内联一致', () => {
      const file = 'venue' + v + '_' + side + '.jpg',
        b = read('assets/marked/' + file)
      expect(b.includes('AIGC=true')).toBe(true)
      expect(read(path + (side === 'before' ? 'before' : 'render') + '-marked.jpg').equals(b)).toBe(true)
      expect(html.includes(b.toString('base64'))).toBe(true)
      expect(read(path + 'proposal.html', 'utf8').includes(b.toString('base64'))).toBe(true)
      const result = JSON.parse(execFileSync('node', ['tests/pixels.mjs', file], { encoding: 'utf8' }))
      expect(result.dim).toEqual([1280, 720])
      expect(result.delta).toBeGreaterThan(15)
    })
}
test('零外链', () => expect(/https?:\/\//i.test(html)).toBe(false))
test('预算收敛', () => {
  const a = venue()
  expect(adjust(a, '预算压到2万以内')).not.toContain('已在预算内')
  expect(quote(a).total).toBe(2019978)
  expect(a.points[3].qty).toBe(140)
  expect(a.pendingConfirm.gapCents).toBe(19978)
  confirmPending(a, a.pendingConfirm.options.findIndex(o => o.type === 'reduce-seats'))
  expect(quote(a).total).toBeLessThanOrEqual(2000000)
})
test('降级下限和差额', () => {
  const a = venue(2)
  const note = adjust(a, '预算压到20000以内')
  expect(quote(a).total).toBe(2423648)
  expect(a.points[4].qty).toBe(110)
  expect(note).toContain(money(quote(a).total - 2000000))
  const before = quote(a).total
  adjust(a, '预算压到1元以内')
  expect(quote(a).total).toBe(before)
})
test('按人数和场地生成', () => {
  const a = generate('峰会80人，签到墙4米，舞台宽10米', 1).s
  expect([a.v, a.points[4].qty, quote(a).items[6].qty, a.points[0].w]).toEqual([2, 80, 9.6, 100])
})
test('外场展棚首句', () => expect(generate('巴公房子8个市集展棚', 2).s.points).toHaveLength(12))
test('贴边允许', () =>
  expect(overlap({ x: 0, y: 0, w: 1, d: 1 }, { x: 1, y: 0, w: 1, d: 1 })).toBe(false))
for (const [value, name] of [
  [0, '零元整'],
  [105, '壹元零伍分'],
  [1000001, '壹万元零壹分'],
  [123456, '壹仟贰佰叁拾肆元伍角陆分'],
])
  test(name, () => expect(upper(value)).toBe(name))
