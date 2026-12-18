import { venue, normalizeState, setVenueField, reflowPointsForVenue } from './venues.js'
import { errors } from './geometry.js'
import { commitPlan, setPointField } from './plan.js'
import { optimizeBudget } from './engine.js'

const outdoor = /户外|室外|广场|露天|草坪|江滩|公园/,
  indoor = /室内|报告厅|会场|会议厅|宴会厅|酒店|会展中心|博览中心|展馆|礼堂|剧院/
export function pickVenue(text, currentV = 1) {
  const a = outdoor.test(text),
    b = indoor.test(text)
  if (a || b) return a === b ? currentV : a ? 1 : 2
  if (/巴公房子|市集/.test(text)) return 1
  return /SAIG|峰会|开发者/i.test(text) ? 2 : currentV
}
const order = [
  'venue',
  'stage',
  'signwall',
  'screen',
  'checkin',
  'tent',
  'seating',
  'tax',
  'point',
  'budget',
]
const opOf = (verb) =>
  /减少|减去|^减$|缩小/.test(verb) ? 'sub' : /增加|新增|加上|^加$/.test(verb) ? 'add' : 'set'
const pointFields = { 宽: 'w', 深: 'd', 高: 'h', 数量: 'qty', 单价: 'price', 价格: 'price' }
export function venueTitle(text) {
  if (/巴公房子|黎黄陂|SAIG|峰会主会场/i.test(text)) return ''
  for (const part of text.split(/[，,；;。\n]/)) {
    const name = part.trim().replace(/^(?:场地(?:名称)?[：:]|请在|在)\s*/, '')
    if (/^(?:户外|室内|室外|露天|场地|会场|报告厅|会议厅|宴会厅|广场|草坪|公园)/.test(name)) continue
    if (
      /^[\p{L}\d· -]{2,32}(?:江滩|草坪|广场|公园|体育馆|场馆|报告厅|礼堂|酒店|会议厅|宴会厅|会展中心|博览中心|会场|剧院|展馆|展厅|码头)[\p{L}· -]{0,20}$/u.test(
        name,
      )
    )
      return name
  }
  return ''
}

const aliases = {
  stage: /舞台/,
  screen: /主屏|LED屏|大屏/i,
  signwall: /签到墙|背景墙/,
  checkin: /签到台|签到桌/,
  seating: /座椅|观众席|座位/,
  arch: /入口拱门/,
  decor: /拍照装置|拍照打卡/,
  S03: /左侧?辅屏/,
  S04: /右侧?辅屏/,
  P02: /左音响/,
  P03: /右音响/,
  P05: /西排.*展棚/,
  P06: /东排.*展棚/,
}
function pointConflict(raw) {
  const id = raw.match(/[PS]\d{2}/i)?.[0].toUpperCase()
  if (!id) return false
  const text = raw.split('材质')[0].replace(/\s/g, '')
  const points = venue(id.startsWith('P') ? 1 : 2).points
  const target = points.find((p) => p.id === id)
  if (points.some((p) => p.id !== id && text.includes(p.name.replace(/\s/g, '')))) return true
  return Object.entries(aliases).some(([key, re]) => re.test(text) && key !== id && key !== target?.kind)
}

export function parseCommand(text, s) {
  const intents = [],
    unrecognized = []
  const parts = text.split(/[，,；;。\n]|并且|同时|以及/).filter((part) => {
    if (!pointConflict(part)) return true
    unrecognized.push(part.trim() + '（编号与名称冲突，请确认目标点位）')
    return false
  })
  text = parts.join('，')
  const conflict = outdoor.test(text) && indoor.test(text)
  // “增加一个市集展棚” is a quantity edit, including in the indoor preset.
  const v = pickVenue(text.replace(/市集(?=展棚|棚)/g, ''), s.v)
  if (conflict) unrecognized.push('场地冲突，保留当前场地')
  else if (v !== s.v || outdoor.test(text) || indoor.test(text))
    intents.push({
      entity: 'venue',
      field: 'type',
      value: v === 1 ? 'outdoor' : 'indoor',
      op: 'set',
      unit: '',
      raw: text,
    })
  for (const part of parts) {
    const raw = part.trim()
    if (!raw) continue
    const start = intents.length
    function add(entity, field, value, unit = '', op = 'set', id) {
      intents.push({ entity, field, value, unit, op, raw, ...(id ? { id } : {}) })
      return ' '
    }
    // Replace consumed spans with a separator so adjacent entities cannot borrow numbers.
    const rest = raw
      .replace(
        /([PS]\d{2})\s*(?:LED\s*主屏|主屏|主舞台|签到台|签到桌|左侧?辅屏|右侧?辅屏|品牌签到墙|签到墙)\s*(?=加宽|宽|深|高|数量|价格|单价)/gi,
        '$1',
      )
      .replace(/([PS]\d{2})\s*加宽到/gi, '$1宽到')
      .replace(/签到[台桌](?:数量)?\s*(增加|减少|改为|改成|加到|为|到)?\s*(\d+)\s*张/g, (_, verb, n) =>
        add('checkin', 'qty', +n, '张', opOf(verb)),
      )
      .replace(
        /([PS]\d{2})\s*材质(?:换成|改为|改成|换为|为)\s*(.+?)(?=主?舞台|签到墙|预算|座椅|人数|$)/i,
        (_, id, m) => add('point', 'material', m, '', 'set', id.toUpperCase()),
      )
      .replace(
        /([PS]\d{2})\s*(数量|单价|价格|宽|深|高|qty|price|w|d|h)度?\s*(改为|改成|增加|减少|加到|为|到|至)?\s*(\d+(?:\.\d+)?)\s*(米|元|个|把|张|m)?/gi,
        (_, id, key, verb, n, u) => {
          const field = pointFields[key] ?? key.toLowerCase()
          return add(
            'point',
            field,
            +n,
            u ?? (['w', 'd', 'h'].includes(field) ? '米' : ''),
            opOf(verb),
            id.toUpperCase(),
          )
        },
      )
      .replace(
        /(场地|会场)(宽|长|深|高)度?(?:改为|改成|到|为|至)?\s*(\d+(?:\.\d+)?)\s*(?:米|m)/gi,
        (_, e, k, n) => add('venue', k === '宽' ? 'W' : 'H', +n, '米'),
      )
      .replace(/(?:出入口|入口)(?:改为|改到|朝向|朝|在|向)?([东西南北])/g, (_, d) =>
        add('venue', 'entrance', { 东: 'east', 西: 'west', 南: 'south', 北: 'north' }[d]),
      )
      .replace(
        /(主舞台|舞台|签到背景墙|签到墙|背景墙|LED\s*主?屏|主屏|大屏)\s*(?:加宽|改宽|宽度?|调整|改)?\s*(到|为|至|成|增加|减少|加|减)?\s*(\d+(?:\.\d+)?)\s*(?:米|m)/gi,
        (_, e, verb, n) =>
          add(
            e.includes('墙') ? 'signwall' : e.includes('屏') ? 'screen' : 'stage',
            'w',
            +n,
            '米',
            opOf(verb),
          ),
      )
      .replace(
        /(增加|新增|减少|加|减)?\s*(\d+(?:\.\d+)?)\s*个\s*(?:市集展棚|展棚|市集棚|摊位)/g,
        (_, verb, n) => add('tent', 'qty', +n, '个', opOf(verb)),
      )
      .replace(
        /(市集展棚|展棚|市集棚|摊位|座椅|座位|人数)(?:数量)?\s*(增加|新增|减少|加到|减到|改为|改成|到|为|加|减)?\s*(\d+(?:\.\d+)?)\s*(?:人|把|个)?/g,
        (_, e, verb, n) =>
          /座|人数/.test(e)
            ? add('seating', 'qty', +n, '把', opOf(verb))
            : add('tent', 'qty', +n, '个', opOf(verb)),
      )
      .replace(/(增加|新增|减少|加|减)?\s*(\d+(?:\.\d+)?)\s*(?:人|把)(?:座椅|座位)?/g, (_, verb, n) =>
        add('seating', 'qty', +n, '把', opOf(verb)),
      )
      .replace(
        /(?:预算\s*(?:压到|控制在|改为|调整到|为|约|上限)?|压到|控制在)\s*(\d+(?:\.\d+)?)\s*(万)?元?(?:以内)?|(\d+(?:\.\d+)?)\s*(万)?元?以内/g,
        (_, n, w, n2, w2) =>
          add('budget', 'targetCents', Math.round(+(n ?? n2) * (w || w2 ? 1000000 : 100)), '分'),
      )
      .replace(/(?:换|改为|改成)?\s*(\d+(?:\.\d+)?)\s*%/g, (_, n) => add('tax', 'rate', +n, '%'))
      .replace(/不含税|含税/g, (m) => add('tax', 'inclusive', m === '含税'))
    if (
      /\d|改|加|减|换|压|删|移|调暗|调亮|灯光|调整/.test(rest) ||
      (start === intents.length && /预算|控制在/.test(rest))
    )
      unrecognized.push(raw)
  }
  intents.sort((a, b) => order.indexOf(a.entity) - order.indexOf(b.entity))
  return { intents, unrecognized }
}

function changeTents(s, n) {
  const out = s.v === 1,
    limit = out ? 8 : 1
  if (!Number.isInteger(n) || n < 0 || n > limit)
    throw Error(s.reserve.id + ' 预留空间有限，展棚总数须在 0–' + limit + ' 个')
  const original = venue(s.v),
    existing = new Map(s.points.map((p) => [p.id, p]))
  const tents = []
  if (out) {
    for (const [i, id] of ['P05', 'P06'].entries()) {
      const qty = Math.floor((Math.min(n, 6) + 1 - i) / 2)
      if (!qty) continue
      const p = existing.get(id) ?? original.points.find((r) => r.id === id)
      const edge = Math.min(5, Math.floor((s.W - s.points.find((r) => r.id === 'P04').w) / 2) - 30)
      const anchor = existing.has(id)
        ? {}
        : { x: i ? s.W - edge - 30 : edge, y: s.venue.channels[0].y - 90 }
      tents.push({ ...p, ...anchor, qty, w: 30, d: 30 * qty })
    }
  }
  for (let j = 0; j < n - (out ? 6 : 0); j++) {
    const id = (out ? 'P' : 'S') + (11 + j)
    tents.push({
      ...s.reserve,
      id,
      x: s.reserve.x + j * 30,
      w: out ? 30 : 20,
      d: out ? 30 : 20,
      h: out ? 25 : 22,
      priceCode: id,
      name: '市集展棚',
      material: out ? tents[0].material : '室内轻型展棚',
      qty: 1,
      unit: '个',
    })
    s.prices[id] ??= out ? s.prices.P05 : 48000
  }
  s.points = [...s.points.filter((p) => !isTent(p)), ...tents].sort((a, b) => a.id.localeCompare(b.id))
  normalizeState(s)
}
const isTent = (p) => p.kind === 'tent' || (p.kind === 'booth' && p.id !== 'S09')
const next = (i, current) => (i.op === 'set' ? i.value : current + (i.op === 'add' ? 1 : -1) * i.value)

export function applyCommand(s, text) {
  const { intents, unrecognized } = parseCommand(text, s)
  const notes = [],
    suffix = unrecognized.length ? ' · 以下条款未理解，请确认：' + unrecognized.join('、') : ''
  if (!intents.length && unrecognized.some((item) => item.includes('编号与名称冲突')))
    return {
      ok: false,
      note: '未应用' + suffix,
      diff: [],
      unrecognized,
      rejected: unrecognized,
      pendingConfirm: s.pendingConfirm,
    }
  let draft = structuredClone(s),
    budget
  try {
    for (const i of intents) {
      const { entity, field, value } = i
      if (entity === 'venue') {
        if (field === 'type') {
          if (
            draft.venue.mode === 'preset' &&
            !draft.venue.customPhotoDataUrl &&
            !draft.venue.customFloorplanDataUrl &&
            draft.venue.type !== value
          )
            draft = venue(value === 'outdoor' ? 1 : 2)
          continue
        }
        const result = setVenueField(draft, field, i.unit === '米' ? value * 10 : value)
        if (!result.ok) throw Error(result.error)
      } else if (entity === 'tent') {
        const n = next(
          i,
          draft.points.filter(isTent).reduce((sum, p) => sum + p.qty, 0),
        )
        changeTents(draft, n)
        notes.push('市集展棚共 ' + n + ' 个')
      } else if (entity === 'tax') {
        if (field === 'rate' && ![3, 6, 9, 13].includes(value)) throw Error('仅支持 3%、6%、9%、13%')
        draft[field] = value
      } else if (entity === 'budget') {
        budget = optimizeBudget(draft, value)
        notes.push(
          ...budget.applied.map((r) => r.item + ' 换' + r.after),
          budget.reached
            ? '已在预算内'
            : budget.pendingConfirm.reason + '，请在待确认卡片中选择是否授权',
        )
      } else {
        const p = draft.points.find((p) => (entity === 'point' ? p.id === i.id : p.kind === entity))
        if (!p) throw Error('未找到该点位')
        const meters = ['w', 'd', 'h'].includes(field)
        const current =
          field === 'price' ? draft.prices[p.priceCode] / 100 : meters ? p[field] / 10 : p[field]
        const n = next(i, current)
        if (p.kind === 'seating' && field === 'qty' && n <= 0) throw Error('人数须大于零')
        const result = setPointField(
          draft,
          p.id,
          field,
          meters ? (i.op === 'set' ? n * 10 : Number((n * 10).toFixed(10))) : n,
        )
        if (!result.ok) throw Error(result.error)
        notes.push(p.name + ' ' + n + (meters ? ' 米' : i.unit))
      }
    }
    const e = errors(draft)
    if (e.length) throw Error(e.join('、'))
    if (!budget && intents.length) draft.pendingConfirm = null
    if (unrecognized.length) draft.unrecognized = [...(s.unrecognized ?? []), ...unrecognized].slice(-30)
    const diff = commitPlan(s, draft)
    return {
      ok: true,
      note: (notes.join(' · ') || (diff.length ? '已更新方案' : '已沿用当前布局')) + suffix,
      diff,
      unrecognized,
      rejected: [],
      pendingConfirm: s.pendingConfirm,
      ...budget,
    }
  } catch (e) {
    return {
      ok: false,
      note: '未应用 · ' + e.message + suffix,
      diff: [],
      unrecognized,
      rejected: [e.message],
      pendingConfirm: s.pendingConfirm,
    }
  }
}
export function adjust(s, text) {
  return applyCommand(s, text).note
}
export function generate(text, v = 1, prices, prev) {
  const keep =
    prev &&
    (prev.venue.mode === 'custom' || prev.venue.customPhotoDataUrl || prev.venue.customFloorplanDataUrl)
  const s = venue(keep ? prev.v : pickVenue(text, v))
  if (keep) {
    s.venue = structuredClone(prev.venue)
    normalizeState(s)
  }
  const title = venueTitle(text)
  if (title) {
    setVenueField(s, 'name', title)
    setVenueField(s, 'mode', 'custom')
  }
  if (keep) {
    const layout = reflowPointsForVenue(s)
    if (!layout.ok) return { s: structuredClone(prev), ok: false, note: layout.error, diff: [] }
  }
  Object.assign(s.prices, prices?.[s.v])
  const result = applyCommand(s, text)
  if (!result.ok) {
    const original = prev ? structuredClone(prev) : venue(v)
    if (!prev) Object.assign(original.prices, prices?.[v])
    return { s: original, ...result, pendingConfirm: original.pendingConfirm }
  }
  return { s, ...result }
}
