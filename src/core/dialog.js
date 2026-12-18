import { applyCommand, generate, parseCommand, pickVenue, venueTitle } from './agent.js'
import { setVenueField } from './venues.js'
import { commitPlan } from './plan.js'

export const wantsRender = (text) =>
  /(?:重画|重绘|再画|生图|出图|生成.*效果图|画.*效果图)/.test(text) &&
  !/(不要|不用|无需|别).*(画|绘|图)/.test(text)
function normalize(text) {
  return text
    .replace(/([PS]\d{2})\s*(换成|改成|改为)(?!\d)/gi, '$1材质$2')
    .replace(
      /(?:场地)?(\d+(?:\.\d+)?)\s*米?\s*[×xX*]\s*(\d+(?:\.\d+)?)\s*米?/g,
      '场地宽$1米，场地深$2米',
    )
    .replace(/座椅数量保持/g, '座椅数量改为')
    .replace(/含税预算/g, '预算')
    .replace(/^(?:请|帮我)?(?:新建|重新生成)(?:一个|一场)?/, '')
}
const preset = /巴公房子|SAIG/i
export function isNew(text, ai, images = {}) {
  if (!text.trim() || text === '更新场地附件' || /原来|原有|原场地|继续|沿用|还用|只换图/.test(text))
    return false
  if (/新建|重新生成/.test(text)) return true
  const event = /巴公房子|SAIG|广场|公园|草坪|江滩|酒店|礼堂|报告厅|展馆|会展中心|峰会|发布会|开幕式|年会|音乐节|婚礼|活动主题|场地名|市集(?!展棚|棚)|沙龙|路演|快闪|读书会|分享会|展会|展览|嘉年华|见面会|典礼|论坛|大赛|竞赛|派对|酒会|晚会|宣讲|新品|开业|庆典|招新|比赛|演出|培训|讲座/i.test(text)
  const multi = /\d+\s*人/.test(text) && /预算|舞台|场地|方案|活动|主题|布置/.test(text)
  const edit = /^(?:请|帮我|麻烦|把|将|再|给我|请帮我|咱们)*(?:[PS]\d{2}|主?舞台|签到墙|背景墙|座椅|展棚|预算|含税预算|税率|报价|改|加|压|调|减|换|增|删|缩|移|优化|修改)/i.test(text.trim())
  if (edit && !multi && !event) return false
  if (multi) return true
  if (wantsRender(text) && !event && !/\d+\s*人/.test(text)) return false
  if (images.customPhotoDataUrl || images.customFloorplanDataUrl || event || ai?.mode === 'new')
    return true
  return /室内|户外|室外|会场|活动|方案|\d+\s*人.+展棚/.test(text)
}

function activityTitle(raw, ai) {
  const theme = raw.split(/[，,；;。！？\n]/)[0].trim()
    .replace(/^(?:请|帮我|我想|我们要|计划|策划|准备|举办|办|做|一场|一个|在)+/, '')
    .split(/预算|\d+\s*人|场地宽/)[0].trim()
  return [ai?.title, venueTitle(raw), theme].find(
    (t) => typeof t === 'string' && t.trim() && !preset.test(t),
  )?.trim().slice(0, 20) || '自定义新场地活动'
}
function field(s, key, value) {
  const result = setVenueField(s, key, value)
  if (!result.ok) throw Error(result.error)
}
function attach(s, images) {
  for (const [key, url] of Object.entries(images)) {
    field(s, key, url)
    field(s, 'mode', 'custom')
  }
}

// Work on one draft. One failing instruction rolls back the whole turn, including uploads.
export function executeTurn(draft, text, fresh, prices, ai, images = {}) {
  images = { ...images }
  const raw = normalize(text)
  const v = fresh ? pickVenue(raw, ai?.venue || draft.v) : draft.v
  const parsed = parseCommand(raw, draft)
  const tasks = []
  const missing = new Set(parsed.unrecognized)
  const notes = []
  let next = structuredClone(draft)
  if (parsed.unrecognized.some((t) => t.includes('冲突')))
    return { ok: false, note: '未应用 · 请确认冲突条款', unrecognized: [...missing], tasks }
  if (fresh) {
    const result = generate('', v, prices)
    if (!result.ok) return { ...result, tasks }
    next = result.s
    if (!preset.test(raw)) {
      field(next, 'name', activityTitle(raw, ai))
      field(next, 'mode', 'custom')
      tasks.push('🆕 已新开独立自定义场地 · ' + next.title)
    } else tasks.push('新建 · ' + next.title)
  }
  attach(next, images)
  if (images.customPhotoDataUrl) tasks.push('挂载实拍图')
  if (images.customFloorplanDataUrl) tasks.push('挂载底图')
  const original = parseCommand(raw, next)
  // Rendering alone must not mutate or re-authorize any part of a plan.
  if (!fresh && !original.intents.some((i) => i.field !== 'type') && wantsRender(text)) ai = null
  const commands = []
  const key = (i) => [i.entity, i.id, i.field].join('.')
  const explicit = new Set(original.intents.map(key))
  // Locally understood values take precedence. A model may not grant a budget exception,
  // silently change a unit price or introduce a venue switch.
  const byModel = new Set()
  for (const c of ai?.commands || []) {
    const cmd = normalize(c)
    const { intents, unrecognized } = parseCommand(cmd, next)
    if (!intents.length || unrecognized.some((t) => t.includes('冲突'))) {
      missing.add(c)
      continue
    }
    if (intents.every((i) => explicit.has(key(i)) || byModel.has(key(i)))) continue
    if (intents.some((i) => explicit.has(key(i)) || byModel.has(key(i)))) {
      missing.add(c)
      continue
    }
    if (intents.some((i) => i.field === 'price' || i.field === 'type')) {
      missing.add(c)
      continue
    }
    commands.push(cmd)
    intents.forEach((i) => byModel.add(key(i)))
  }
  for (const [entity, field, value, unit] of [
    ['venue', 'W', ai?.W, '场地宽'],
    ['venue', 'H', ai?.H, '场地深'],
    ['stage', 'w', ai?.width, '舞台宽'],
    ['seating', 'qty', ai?.people, '人数'],
    ['tent', 'qty', ai?.tents, '展棚'],
  ]) {
    const id = key({ entity, field })
    if (value != null && !explicit.has(id) && !byModel.has(id))
      commands.push(unit + value + (field === 'qty' ? '' : '米'))
  }
  // Preserve the native parser's conflict checks and ordering for compound user input.
  for (const clause of new Set(original.intents.filter((i) => i.field !== 'type').map((i) => i.raw)))
    commands.push(clause)
  const budget = (c) => parseCommand(c, next).intents.some((i) => i.entity === 'budget')
  commands.sort((a, b) => Number(budget(a)) - Number(budget(b)))
  for (const cmd of commands) {
    const prev = structuredClone(next)
    const result = applyCommand(next, cmd)
    tasks.push(cmd)
    for (const t of result.unrecognized) missing.add(t)
    if (!result.ok) return { ...result, tasks, unrecognized: [...missing] }
    if (!fresh && next.v !== draft.v) return { ok: false, tasks, note: '场地变化请明确新建方案' }
    const seats = (s) => s.points.find((p) => p.kind === 'seating')?.qty
    if (
      ai &&
      !explicit.has('seating..qty') &&
      seats(next) < seats(prev) &&
      (!fresh || /预算|压到|以内/.test(text)) &&
      !/\d+\s*(人|把|席)/.test(text)
    ) {
      next = prev
      tasks.pop()
      missing.add('未授权减座 · ' + cmd)
      continue
    }
    notes.push(result.note)
  }
  if (text === '更新场地附件' && !tasks.length) tasks.push('沿用当前附件')
  if (!tasks.length && !wantsRender(text) && text) missing.add(text)
  const diff = fresh ? [] : commitPlan(draft, next)
  if (!fresh)
    for (const key of Object.keys(images))
      diff.push({
        path: 'venue.' + key,
        label: key === 'customPhotoDataUrl' ? '实拍图' : '底图',
        before: '原版',
        after: '已更新',
      })
  return {
    ok: true,
    ...(fresh ? { s: next } : {}),
    tasks,
    diff,
    unrecognized: [...missing],
    note: notes.join(' · ') || (fresh ? '已生成方案' : '已沿用当前布局'),
  }
}
