import { expect, test } from 'bun:test'
import { executeTurn, isNew, wantsRender } from '../src/core/dialog.js'
import { venue } from '../src/core/venues.js'
import { quote, planVersion } from '../src/core/plan.js'
import { GENERATED_LABEL, files } from '../src/core/files.js'

test('统一对话保留当前布局、税率、微调与预算边界', () => {
  const s = venue()
  for (const [text, total] of [
    ['把舞台加宽到12米', 2435074],
    ['预算压到22000以内', 2108594],
    ['预算压到20000以内', 2108594],
    ['重画一张商业效果图', 2108594],
    ['签到墙改4米', 2061022],
    ['帮我把P01换成实木拼板', 2061022],
  ]) {
    expect(isNew(text)).toBe(false)
    expect(executeTurn(s, text, false).ok).toBe(true)
    expect(quote(s).total).toBe(total)
    expect(s.points[0].w).toBe(120)
    if (wantsRender(text)) expect(s.pendingConfirm.gapCents).toBe(108594)
  }
  expect(s.points[0].material).toBe('实木拼板')
})
test('口语拆单只由本地执行，预算在最后，失败整轮回滚', () => {
  const s = venue()
  const text =
    '咱们还用原来的广场，舞台再宽一点，直接做到十二米吧，连税一起最好别过两万二，椅子一把也别少。'
  const ai = {
    mode: 'modify',
    venue: 1,
    commands: ['含税预算压到22000以内', '舞台宽12米', '座椅数量保持140把'],
    width: 12,
    people: 140,
  }
  expect(isNew(text, ai)).toBe(false)
  expect(executeTurn(s, text, false, {}, ai).ok).toBe(true)
  expect(quote(s).total).toBe(2108594)
  expect(s.points[3].qty).toBe(140)
  const version = planVersion(s)
  const bad = executeTurn(
    s,
    '调整',
    false,
    {},
    { commands: ['签到墙改4米', '舞台宽16米'] },
    { customPhotoDataUrl: 'data:image/jpeg;base64,YQ==' },
  )
  expect(bad.ok).toBe(false)
  expect(planVersion(s)).toBe(version)
})
test('模型不代客授权减座、不改价、不重复增棚', () => {
  const s = venue()
  const r = executeTurn(
    s,
    '预算紧，再加两个棚',
    false,
    {},
    {
      commands: [
        'P01单价1元',
        'P04数量改为40',
        '增加2个市集展棚',
        '增加2个市集展棚',
        '预算压到20000以内',
      ],
    },
  )
  expect(r.ok).toBe(true)
  expect(s.points.length).toBe(12)
  expect(s.points[3].qty).toBe(140)
  expect(s.prices.P01).toBe(9500)
  expect(s.pendingConfirm).toBeTruthy()
  expect(r.unrecognized.join(' ')).toContain('未授权')
})
test('新建自定义场地及随图版本', () => {
  const text = '新建武昌江滩草坪新品发布会，20×14米，80人，舞台宽8米，4个展棚'
  expect(isNew(text)).toBe(true)
  const { s } = executeTurn(venue(), text, true)
  expect([s.W, s.H, s.points[0].x]).toEqual([200, 140, 60])
  expect(quote(s).total).toBe(1940690)
  const original = planVersion(s)
  s.aiRenderDataUrl = 'data:image/jpeg;base64,YQ=='
  const result = files(s)
  expect(result['VERSION.txt']).not.toBe(original)
  expect(result['proposal.html']).toContain(GENERATED_LABEL)
  expect(result['render-marked.jpg']).toBeTruthy()
  expect(result['plan.json']).not.toContain('base64')
})

test('重绘期间不接受额外参数，保留待授权预算', () => {
  const s = venue()
  executeTurn(s, '预算压到20000以内', false)
  const before = structuredClone(s.pendingConfirm)
  const version = planVersion(s)
  executeTurn(
    s,
    '帮我重画一张商业效果图',
    false,
    {},
    {
      mode: 'modify',
      commands: ['舞台宽12米'],
      people: 90,
      tents: 2,
    },
  )
  expect(planVersion(s)).toBe(version)
  expect(s.pendingConfirm).toEqual(before)
})

const brief = '汉口江滩科技快闪体验日，90人，预算2万'
const photo = { customPhotoDataUrl: 'data:image/jpeg;base64,YQ==' }

test('新实拍和活动独立建场，清除旧底图、校准、微调和预设地标', () => {
  const old = venue()
  old.venue.customFloorplanDataUrl = 'data:image/png;base64,Yg=='
  old.venue.floorplanOverlay.offsetX = 12
  old.venue.floorplanOverlay.calibrated = true
  old.points[0].material = '旧场地专用'
  const ai = { mode: 'modify', title: '巴公房子广场' }
  expect(isNew(brief, ai, photo)).toBe(true)
  const { s, tasks } = executeTurn(old, brief, true, {}, ai, photo)
  expect(s.venue.mode).toBe('custom')
  expect(s.title).toBe('汉口江滩科技快闪体验日')
  expect(s.venue.name).toBe(s.title)
  expect(tasks[0]).toBe('🆕 已新开独立自定义场地 · ' + s.title)
  expect(s.venue.customPhotoDataUrl).toBe(photo.customPhotoDataUrl)
  expect(s.venue.customFloorplanDataUrl).toBeNull()
  expect(s.venue.floorplanOverlay).toEqual(venue().venue.floorplanOverlay)
  expect(s.points[0].material).not.toBe('旧场地专用')
  expect(s.points.find((p) => p.id === 'P09').name).toBe('主题拍照打卡装置')
  expect(files(s)['proposal.html']).not.toContain('巴公房子')
})

test('单点微调、沿用和纯附件优先于模型新建判定', () => {
  const { s } = executeTurn(venue(), '青创沙龙', true, {}, null, photo)
  const text = '把主舞台加宽到12米'
  for (const cmd of [text, '预算压到20000以内', '换6%含税报价', '更新场地附件', '继续原有活动方案', '只换图'])
    expect(isNew(cmd, { mode: 'new' }, photo)).toBe(false)
  expect(executeTurn(s, text, isNew(text)).ok).toBe(true)
  expect(s.points[0].w).toBe(120)
  expect(s.title).toBe('青创沙龙')
  expect(s.venue.customPhotoDataUrl).toBe(photo.customPhotoDataUrl)
})

test('仅新底图和场景描述也独立建场，原预设仍为 23231.38 元', () => {
  const original = venue(1)
  const images = { customFloorplanDataUrl: 'data:image/png;base64,Yg==' }
  const text = '蓝色星空主题，配暖光'
  const { s } = executeTurn(original, text, isNew(text, null, images), {}, null, images)
  expect(s.venue.mode).toBe('custom')
  expect(s.venue.customFloorplanDataUrl).toBe(images.customFloorplanDataUrl)
  executeTurn(s, '把主舞台加宽到12米', false)
  expect(original).toEqual(venue(1))
  expect(quote(original).total).toBe(2323138)
})
