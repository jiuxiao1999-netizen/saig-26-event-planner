import { venue } from './venues.js'
import { commitPlan, quote } from './plan.js'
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
  draft.extras = []
  delete draft.prices.X01
  if (tier === 'premium') {
    const { priceCents, ...item } = TIERS.premium.extras[s.v - 1]
    draft.extras.push(item)
    draft.prices[item.priceCode] = priceCents
  }
  return commitPlan(s, draft)
}
export function compareTiers(s) {
  const baseline = 'standard',
    base = structuredClone(s)
  applyTier(base, baseline)
  const tiers = Object.entries(TIERS).map(([tier, { label, suitable }]) => {
    const copy = structuredClone(s)
    applyTier(copy, tier)
    const { total, net, tax, fee, upper, items } = quote(copy)
    const diffs = items
      .filter(
        (p) =>
          base.prices[p.priceCode] !== copy.prices[p.priceCode] ||
          base.points.find((r) => r.id === p.id)?.material !== p.material,
      )
      .map(({ id, name, material, priceCode }) => ({
        id,
        name,
        material,
        cents: copy.prices[priceCode],
      }))
    return { tier, label, totalCents: total, net, tax, fee, upper, diffs, suitable }
  })
  return { tiers, baseline }
}
