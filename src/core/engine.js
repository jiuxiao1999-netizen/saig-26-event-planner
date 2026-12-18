export const AREA = '按面积(㎡)',
  EACH = '按件/套/项'
export const titles = {
  PRICE_MISMATCH: '单价偏差',
  SUBTOTAL_ERROR: '小计错误',
  AREA_ERROR: '面积错误',
  TAX_ERROR: '税额错误',
  TOTAL_ERROR: '含税总计错误',
  UPPERCASE_MISMATCH: '大写不符',
  MISSING_POINT: '点位漏项',
  UNMAPPED_POINT: '点位错配',
  DUPLICATE_ITEM: '重复计费',
  UNIT_MISMATCH: '单位不符',
  INVALID_VALUE: '数值或字段无效',
  SPEC_ANOMALY: '规格或价格异常',
}
const S = 1000000n
const div = (a, b) => (a + b / 2n) / b
function decimal(x) {
  const m = /^(\d{0,14})(?:\.(\d{0,6}))?$/.exec(String(x ?? '').trim())
  return m && (m[1] || m[2]) ? BigInt(m[1] || 0) * S + BigInt((m[2] || '').padEnd(6, '0')) : -1n
}
const positive = (x) => (decimal(x) > 0n ? decimal(x) : 0n)
function safe(x) {
  if (x > 9007199254740991n) throw Error('金额或面积超出安全范围，请核对数字')
  return Number(x)
}
export const cents = (x) => (decimal(x) < 0n ? -1 : safe(div(decimal(x) * 100n, S)))
export const money = (n) =>
  (n < 0 ? '-' : '') +
  String(BigInt(Math.abs(n)) / 100n) +
  '.' +
  String(Math.abs(n) % 100).padStart(2, '0')
export const delta = (n) => (n > 0 ? '+' : '') + money(n)
export const validRate = (x) => decimal(x) >= 0n && decimal(x) <= 100n * S
export function amountCentsToChineseUppercase(cents) {
  if (!Number.isSafeInteger(cents) || cents < 0) throw Error('金额必须为非负整数分')
  const digits = '零壹贰叁肆伍陆柒捌玖',
    groups = ['', '万', '亿', '万亿']
  const str = money(cents).split('.')[0]
  let result = '',
    zero = false,
    used = false
  for (let i = 0; i < str.length; i++) {
    const pos = str.length - i - 1,
      n = +str[i]
    if (n) {
      if (zero && result) result += '零'
      result += digits[n] + ['', '拾', '佰', '仟'][pos % 4]
      zero = false
      used = true
    } else zero = true
    if (pos % 4 === 0 && used) {
      result += groups[Math.floor(pos / 4)]
      used = false
    }
  }
  const j = Math.floor((cents % 100) / 10),
    f = cents % 10
  return (
    (result || '零') +
    '元' +
    (j ? digits[j] + '角' : f && result ? '零' : '') +
    (f ? digits[f] + '分' : '整')
  )
}
export function line(r) {
  const area = r.mode === AREA ? div(positive(r.length) * positive(r.width) * 100n, S * S) : 0n
  const price = Math.max(0, cents(r.price))
  const subtotal = div((r.mode === AREA ? area : 100n) * positive(r.qty) * positive(r.price), S * S)
  return { area: safe(area), subtotal: safe(subtotal), price }
}
export function totals(d) {
  const lines = d.rows.map(line)
  const base = lines.reduce((s, r) => s + BigInt(r.subtotal), 0n)
  const area = lines.reduce((s, r, i) => s + BigInt(r.area) * positive(d.rows[i].qty), 0n)
  if (!validRate(d.rate)) throw Error('税率应为 0 至 100 的数字')
  const rate = decimal(d.rate)
  const net = d.inclusive ? div(base * 100n * S, 100n * S + rate) : base
  const total = d.inclusive ? base : base + div(net * rate, 100n * S)
  return {
    lines,
    area: safe(div(area, S)),
    net: safe(net),
    tax: safe(total - net),
    total: safe(total),
    upper: amountCentsToChineseUppercase(safe(total)),
  }
}

import { quote, commitPlan } from './plan.js'
import { errors, validatePoint } from './geometry.js'
import { normalizeState } from './venues.js'

const removable = (p) => !p.locked && ['decor', 'tv', 'catering', 'booth', 'control'].includes(p.kind)
export function optimizeBudget(s, targetCents) {
  if (!Number.isSafeInteger(targetCents) || targetCents < 0) throw Error('预算格式无效')
  const draft = structuredClone(s),
    beforeCents = quote(s).total,
    applied = []
  const sequence =
    s.v === 1
      ? [
          ['P01', '红地毯', '普通地毯', 95],
          ['P02', '线阵', '点声源', 800],
          ['P03', '线阵', '点声源', 800],
        ]
      : [
          ['S01', '黑色地毯', '普通地毯', 110],
          ['S02', 'P2.5', 'P3', 195],
        ]
  let totalCents = beforeCents
  for (const [id, from, to, price] of sequence) {
    if (totalCents <= targetCents) break
    const p = draft.points.find((r) => r.id === id)
    if (!p || !p.material.includes(from) || draft.prices[p.priceCode] <= price * 100) continue
    const label = () => p.material + ' ¥' + money(draft.prices[p.priceCode]) + '/' + p.unit
    const before = label()
    p.material = p.material.replace(from, to)
    draft.prices[p.priceCode] = price * 100
    const next = quote(draft).total
    applied.push({
      item: id + ' ' + p.name,
      before,
      after: label(),
      savedCents: totalCents - next,
      reason: '降低物料成本',
      impact: from + '改为' + to,
    })
    totalCents = next
  }
  const gapCents = Math.max(0, totalCents - targetCents),
    reached = !gapCents
  draft.pendingConfirm = null
  if (!reached) {
    const options = []
    for (const p of draft.points.filter(removable)) {
      const resultTotalCents = quote({ ...draft, points: draft.points.filter((r) => r !== p) }).total
      options.push({
        type: 'remove-noncore',
        reason: '移除 ' + p.id + ' ' + p.name,
        impact: '取消' + p.name,
        savingsCents: totalCents - resultTotalCents,
        resultTotalCents,
        applyPayload: { pointId: p.id },
      })
    }
    const trial = structuredClone(draft),
      seat = trial.points.find((p) => p.kind === 'seating')
    if (seat) {
      const original = seat.qty
      let resultTotalCents = totalCents
      while (seat.qty > 0 && resultTotalCents > targetCents) {
        seat.qty--
        resultTotalCents = quote(trial).total
      }
      options.push({
        type: 'reduce-seats',
        reason:
          resultTotalCents > targetCents
            ? '即使减座仍差 ¥' + money(resultTotalCents - targetCents)
            : '减至 ' + seat.qty + ' 把座椅',
        impact: '座位 ' + original + ' → ' + seat.qty + '，少于客户人数 ' + original,
        savingsCents: totalCents - resultTotalCents,
        resultTotalCents,
        applyPayload: { pointId: seat.id, qty: seat.qty },
      })
    }
    draft.pendingConfirm = {
      reason: '不减座位已降到极限，仍超预算 ¥' + money(gapCents),
      gapCents,
      options,
    }
  }
  commitPlan(s, draft)
  return { applied, beforeCents, totalCents, gapCents, reached, pendingConfirm: s.pendingConfirm }
}
export function confirmPending(s, index) {
  const op = s.pendingConfirm?.options[index]
  if (!op) throw Error('待确认选项无效')
  const draft = structuredClone(s),
    { pointId, qty } = op.applyPayload
  const p = draft.points.find((r) => r.id === pointId)
  if (op.type === 'reduce-seats' && p?.kind === 'seating' && qty < p.qty) {
    const check = validatePoint(draft, p, { qty })
    if (!check.ok) throw Error(check.message)
    p.qty = qty
  } else if (op.type === 'remove-noncore' && p && removable(p)) {
    draft.points = draft.points.filter((r) => r !== p)
  } else throw Error('此操作未获授权')
  draft.pendingConfirm = null
  const problems = errors(normalizeState(draft))
  if (problems.length) throw Error(problems.join('、'))
  const totalCents = quote(draft).total
  if (totalCents !== op.resultTotalCents) throw Error('报价已变化，请重新计算预算')
  return { diff: commitPlan(s, draft, '经用户授权 · '), totalCents }
}
export function dismissPending(s) {
  s.pendingConfirm = null
  normalizeState(s)
}
