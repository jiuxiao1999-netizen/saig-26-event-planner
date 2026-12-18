import { venue } from './venues.js'
import { commitPlan, quote } from './plan.js'
import { money, totals } from './engine.js'
const patch = (material, yuan) => ({ material, priceCents: yuan * 100 })
const extra = (name, unit, priceCents) => ({
  id: 'X01',
  name,
  unit,
  material: name,
  priceCents,
  qty: 1,
  priceCode: 'X01',
  pricingMode: 'each',
  tierOnly: 'premium',
})
export const TIERS = {
  economy: {
    label: '经济版',
    suitable: '适合预算优先的活动',
    patch: {
      P01: patch('铝合金桁架+钢台板+普通地毯', 95),
      P02: patch('铝合金桁架+点声源音箱', 800),
      P03: patch('铝合金桁架+点声源音箱', 800),
      P04: patch('白色折叠椅', 12),
      P05: patch('简易篷房', 480),
      P06: patch('简易篷房', 480),
      P07: patch('无桁架 PP 喷绘', 65),
      S01: patch('钢台板+普通地毯', 110),
      S02: patch('P3 室内 LED', 195),
      S05: patch('会议折叠椅', 16),
      S07: patch('室内喷绘', 72),
    },
  },
  standard: { label: '标准版', suitable: '适合常规活动', patch: {} },
  premium: {
    label: '品质版',
    suitable: '适合注重舞美和嘉宾体验的活动',
    patch: {
      P01: patch('钢台板+红地毯+台口灯带', 150),
      P02: patch('线阵+低音', 2200),
      P03: patch('线阵+低音', 2200),
      P04: patch('竹节宴会椅', 35),
      P05: patch('欧式尖顶篷房', 880),
      P06: patch('欧式尖顶篷房', 880),
      S02: patch('P1.9 室内 LED', 320),
      S05: patch('带写字板软椅', 38),
    },
    extras: [extra('舞台花艺布景', '项', 380000), extra('嘉宾休息区沙发组', '套', 420000)],
  },
}
export function applyTier(s, tier) {
  if (!Object.hasOwn(TIERS, tier)) throw Error('档位无效')
  const draft = structuredClone(s),
    base = venue(s.v)
  for (const p of draft.points) {
    const id = p.kind === 'tent' && Number(p.id.slice(1)) > 10 ? 'P05' : p.id
    const standard = base.points.find((r) => r.id === id)
    if (!standard || !(TIERS.economy.patch[id] || TIERS.premium.patch[id])) continue
    const choice = TIERS[tier].patch[id]
    p.material = choice?.material ?? standard.material
    draft.prices[p.priceCode] = choice?.priceCents ?? base.prices[id]
  }
  draft.tier = tier
  draft.pendingConfirm = null
  draft.extras = draft.extras.filter(p => !p.tierOnly || p.tierOnly === tier)
  if (tier !== 'premium') delete draft.prices.X01
  if (tier === 'premium' && !draft.extras.some(p => p.tierOnly === tier)) {
    const { priceCents, ...item } = TIERS.premium.extras[s.v - 1]
    draft.extras.push(item)
    draft.prices[item.priceCode] = priceCents
  }
  return commitPlan(s, draft)
}
// 含税单价按累计金额反算未税分，避免逐行四舍五入造成尾差。
// 固定项先计，再依次计入变动项，最终与整单使用同一个取整规则。
function netAmounts(s, q, changed) {
  const net = amount => s.inclusive
    ? totals({ rate: s.rate, inclusive: true, rows: [{ price: money(amount), qty: 1 }] }).net
    : amount
  const fee = q.net - net(q.base)
  let gross = q.items.reduce((sum,p) => sum + (changed.has(p.id) ? 0 : p.subtotal), 0)
  let before = net(gross)
  const lines = new Map()
  for (const p of q.items) {
    if (!changed.has(p.id)) continue
    gross += p.subtotal
    const after = net(gross)
    lines.set(p.id, after - before)
    before = after
  }
  return { fee, lines }
}

export const currency = n => '¥' + money(Math.abs(n)).replace(/\B(?=(\d{3})+\.)/g, ',')
export function compareTiers(s) {
  const baseline = 'standard'
  const base = structuredClone(s)
  applyTier(base, baseline)
  const standard = quote(base)
  const standardTotalCents = standard.total
  const seats = base.points.filter(p => p.kind === 'seating').reduce((n,p) => n + p.qty, 0)
  const byId = new Map(standard.items.map(p => [p.id, p]))
  const tiers = Object.entries(TIERS).map(([tier, { label, suitable }]) => {
    const copy = structuredClone(s)
    applyTier(copy, tier)
    const q = quote(copy)
    const { total, net, tax, fee, upper } = q
    const changes = q.items.filter(p => {
      const old = byId.get(p.id)
      return !old || old.price !== p.price || old.material !== p.material || old.qty !== p.qty
    })
    const ids = new Set(changes.map(p => p.id))
    const from = netAmounts(s, standard, ids), to = netAmounts(s, q, ids)
    const breakdown = changes.map(p => {
      const old = byId.get(p.id)
      const desc = item => item.material + '（' + currency(item === old ? base.prices[item.priceCode] : copy.prices[item.priceCode]) + '/' + item.unit + '）'
      const changeDesc = old
        ? '标准版：' + desc(old) + ' → ' + label + '：' + desc(p) + ' × ' + p.qty + p.unit
        : '新增专业增配：' + p.name + '（' + p.qty + p.unit + ' × ' + currency(copy.prices[p.priceCode]) + '）'
      const baseCents = from.lines.get(p.id) ?? 0, tierCents = to.lines.get(p.id)
      return { id: p.id, name: p.name, changeDesc, baseCents, tierCents, deltaCents: tierCents - baseCents }
    })
    const diffs = changes.map(({ id, name, material, priceCode }) =>
      ({ id, name, material, cents: copy.prices[priceCode] }))
    const deltaTotalCents = total - standardTotalCents
    const feeDeltaCents = to.fee - from.fee, taxDeltaCents = tax - standard.tax
    const added = changes.filter(p => !byId.has(p.id)).map(p => p.name).join('、')
    const reason = tier === 'economy' ? '简化材质与设备' : '升级材质与设备' + (added ? '，增配' + added : '')
    const deltaSummary = tier === baseline ? '标准版为比较基准，保留全部 ' + seats + ' 席'
      : '较标准版' + (deltaTotalCents < 0 ? '节省 ' : '增加 ') + currency(deltaTotalCents) +
        '（' + reason + '，保留全部 ' + seats + ' 席）'
    return { tier, label, totalCents: total, net, tax, fee, upper, diffs, suitable,
      standardTotalCents, deltaTotalCents, deltaSummary, breakdown, feeDeltaCents, taxDeltaCents }
  })
  return { tiers, baseline, standardTotalCents }
}
