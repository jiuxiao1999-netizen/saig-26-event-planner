import { zipSync, strToU8 } from 'fflate'
import { venue, setVenueField, confirmOverlayCalibration } from '../core/venues.js'
import { geometryBadge, errors } from '../core/geometry.js'
import { generate } from '../core/agent.js'
import { executeTurn, isNew, wantsRender } from '../core/dialog.js'
import { money, confirmPending, dismissPending } from '../core/engine.js'
import { quote, setPointField, planVersion, commitPlan, addCustomExtra, removeCustomExtra, checkAllMaterials } from '../core/plan.js'
import { AI_RENDER_LABEL, GENERATED_LABEL, LIVE3D_LABEL, UPLOAD_LABEL, files, proposal } from '../core/files.js'
import { parsePricebook } from '../core/excel.js'
import { applyTier, compareTiers } from '../core/tiers.js'
import { buildCuratorialBrief, renderBriefHtml, deltaBadge, renderTierDetails } from '../core/curate.js'
import { createScene3D } from './scene3d.js'
import { orientation } from '../../scripts/spatial_lock.mjs'
import { alignmentHtml, mountAlignment, rememberFrame, inheritFrame } from './alignment.js'
import { aiStatus, providerLabel, watermarkPhoto, markedRender } from './feedback.js'
import { svg, esc } from './svg.js'
const $ = (x) => document.querySelector(x)
const live = ['http:', 'https:'].includes(location.protocol)
let aiAvailable = live, renderAvailable = live
let modernApi = false
const tabs = ['方案与点位图', '实时 3D', '效果图', '策展方案书', '三档对比', '物料清单', '报价单']
const briefs = [
  '巴公房子广场，140 人市集开幕式，主舞台、签到墙和 6 个市集展棚。',
  'SAIG 室内开发者峰会，110 人，主舞台配 LED 主屏和签到墙。',
]
const steps = ['意图拆单', '空间校验', '三维同步', '含税核价']
const staged = new Map()
let drawing = false
let lastBrief = briefs[0]
let renderPrompt = ''
let historyStack = []
const spaces = new Map()
let active = '1',
  serial = 0,
  uploadPreview = null,
  blank = false

const welcomeHtml = (isBlank) =>
  isBlank
    ? '<div class="welcome">✨ 已新建空白自定义场地。<br>请直接在下方上传实拍图/底图，并告诉我活动类型、场地尺寸、人数和预算，点「发送指令」从零生成专属方案。</div>'
    : `<div class="welcome">告诉我场地、人数和预算，也可以拖入实拍图或底图。<br>当前可直接微调，或点「生成方案」体验示例。<div class="renderAction">${renderButton()}</div></div>`

function snapshot() {
  return {
    s,
    idx,
    blank,
    lastBrief,
    renderPrompt,
    historyStack: historyStack.slice(),
    log: $('#log').innerHTML,
    chat: $('#chatLog').innerHTML,
  }
}

function enterSpace(id, state) {
  active = id
  uploadPreview = null
  blank = !!state.blank
  s = state.s
  idx = state.idx ?? 0
  lastBrief = state.lastBrief ?? (id.startsWith('custom-') ? (blank ? '' : s.title) : briefs[s.v - 1])
  renderPrompt = state.renderPrompt ?? ''
  historyStack = state.historyStack ?? []
  $('#log').innerHTML = state.log ?? ''
  if (state.chat !== undefined) $('#chatLog').innerHTML = state.chat
  $('#brief').placeholder = blank
    ? '例如：汉口江滩科技快闪体验日，20×14米，90人，预算2万…'
    : lastBrief || briefs[0]
  if (id.startsWith('custom-')) {
    const opt = $(`#switch option[value="${id}"]`)
    const label = (blank ? '✨ 新建 · ' : '✨ 自定义 · ') + s.title
    if (opt) opt.textContent = label
    else $('#switch').add(new Option(label, id), $('#switch option[value=new]'))
  }
  spaces.set(id, state)
  lastDiff = []
  unknown = []
}
let designerState,
  client = false,
  scene,
  camera = 'canonical',
  lastDiff = [],
  unknown = []
let prices = {},
  s = venue(),
  tab = 0,
  idx = 0,
  note = '方案已就绪，点击图上点位可修改尺寸。',
  progress = 4
try {
  prices = JSON.parse(localStorage.hbird || '{}')
  client = localStorage.hbirdMode === 'client'
  if (prices[1]) s = generate('', 1, prices).s
} catch {}
const yuan = (n) => '¥' + Number(money(n)).toLocaleString('en-US', { minimumFractionDigits: 2 })
const list = (a, fn) => a.map(fn).join('')
const button = (name, cmd, cl = '') =>
  `<button data-cmd="${esc(cmd)}" class="${cl}">${esc(name)}</button>`
document.body.innerHTML = `<header><strong><svg width="40" height="38" viewBox="0 0 40 38"><path fill="#007b70" d="M0 0L26 15L31 9L40 8L33 13L29 23L8 33L17 21Z"/><path fill="#e6a031" d="M0 11L15 20L9 21Z"/></svg>蜂鸟策展智能体</strong><button type="button" id="theme-toggle"></button><span id="status">${live ? '正在检查 AI 引擎…' : '本地离线智能引擎（零外发 · 断网可用）'}</span><button data-cmd="mode" id="mode"></button><div class="designer">切换场地　<select id="switch" style="max-width:260px"><option value="1">巴公房子广场</option><option value="2">SAIG 峰会主会场</option><option value="new">+ 新建自定义场地</option></select></div><div id="zip"></div></header>
<div class="workspace"><aside>
<div class="consoleTitle"><h3>策展总控</h3><details><summary>修改记录</summary><div id="log"></div></details></div>
<section id="flow"></section>
<div id="pending"></div>
<div id="chatLog" role="log" aria-label="策展对话"><div class="welcome">告诉我场地、人数和预算，也可以拖入实拍图或底图。<br>当前可直接微调，或点「生成方案」体验示例。<div class="renderAction">${renderButton()}</div></div></div>
<div id="note" aria-live="polite"></div>
<div id="chips"></div>
<div id="composer">
<div id="mounted"></div><div id="attachments"></div>
<div class="entry"><textarea id="brief" aria-label="活动需求或微调" maxlength="600" placeholder="${briefs[0]}"></textarea><textarea id="chat" tabindex="-1" aria-label="继续微调" maxlength="600" placeholder="继续微调，或描述一场新活动…"></textarea></div>
<div class="tools">${uploads()}<label class="upload">📊 传价格表<input hidden type="file" data-pricebook="1" accept=".xlsx,.xls,.csv"></label>${live ? '<label><input id="autoRender" type="checkbox">随图生图</label>' : ''}</div>
<div class="actions">${button('生成方案', 'generate')}${button('发送指令', 'send', 'primary')}</div>
</div>
<footer>${live ? '在线模式会向 AI 服务发送需求和场地图 · 仅用已授权素材' : '本机离线 · 图片不外发　　Shift + 回车换行'}</footer>
</aside><main></main></div>`
const themeButton = document.getElementById('theme-toggle')
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme
  const next = theme === 'dark' ? '浅色' : '深色'
  themeButton.textContent = (theme === 'dark' ? '☀ ' : '☾ ') + next
  themeButton.title = '切换到' + next + '主题'
  themeButton.setAttribute('aria-label', themeButton.title)
}
let initialTheme = 'light'
try {
  const saved = localStorage.getItem('hbirdTheme')
  if (saved === 'dark' || saved === 'light') initialTheme = saved
} catch {}
applyTheme(initialTheme)
themeButton.onclick = () => {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')
  scene?.draw()
  try { localStorage.setItem('hbirdTheme', document.documentElement.dataset.theme) } catch {}
}

const ready = live && fetch('/api/health', { signal: AbortSignal.timeout(4000) })
  .then(r => r.ok ? r.json() : null)
  .catch(() => null)
  .then(r => {
    modernApi = !!r?.activeProvider
    const enabled = chain => !!r?.ok && (chain ? chain.some(id => id !== 'offline') : r.preferredProvider !== 'offline-fallback')
    aiAvailable = enabled(r?.planProviderChain)
    renderAvailable = enabled(r?.renderProviderChain)
    if (!renderAvailable) {
      $('#autoRender').parentElement.hidden = true
      refreshAction()
      if (tab === 2) render()
    }
    if (!aiAvailable && !renderAvailable) $('aside footer').textContent = '本地规划 · 实时 3D 和报价可用 · 未调用 AI'
    if (!$('#chatLog .turn')) $('#status').textContent = !r?.ok ? '🟡 服务未连接 · 本地离线引擎' :
      r.activePlanProvider && r.activePlanProvider !== r.activeRenderProvider ?
        '拆单 · ' + providerLabel(r.activePlanProvider) + '　生图 · ' + providerLabel(r.activeRenderProvider) :
        aiStatus(true, r.activeProvider)
  })
function field(k, v, i = '', type = 'number') {
  return `<input type="${type}" aria-label="${k}" data-field="${k}" data-i="${i}" value="${esc(v)}" ${type === 'number' ? 'step="any"' : 'maxlength="90"'}>`
}
const viewport = document.createElement('div')
viewport.className = 'viewport'
function selectPoint(id) {
  const i = s.points.findIndex((p) => p.id === id)
  if (i < 0) return
  idx = i
  scene?.highlight(id)
  render()
}
function preview() {
  scene ??= createScene3D(viewport, { onSelectPoint: selectPoint })
  scene.update(s, s.points[idx]?.id)
  return scene
}
function uploads() {
  return list(
    ['📎 传实拍图', '🗺️ 传平面底图'],
    (name, i) =>
      `<label class="upload">${name}<input hidden type="file" data-photo="${i * 2}" accept="image/jpeg,image/png,image/webp"></label>`,
  )
}
function renderButton() {
  if (client || !renderAvailable) return ''
  return drawing
    ? '<span class="drawingState">效果图生成中…</span>'
    : button('✨ AI 实时生成商业效果图', 'ai-render', 'renderBtn')
}
function venueEditor() {
  const o = s.venue.floorplanOverlay
  return `<div class="custom"><div class="bar"><b>场地尺寸 m</b> ${field('W', s.W / 10)} × ${field('H', s.H / 10)}<label>出入口 <select id="entrance">${list(['south', 'north', 'east', 'west'], (k, i) => `<option value="${k}" ${s.venue.entrance === k ? 'selected' : ''}>${'南北东西'[i]}</option>`)}</select></label></div>
 ${
   s.venue.customFloorplanDataUrl
     ? `<div class="bar"><label>透明度 <input type="range" min="0" max="1" step=".01" value="${o.opacity}" data-field="opacity"></label>${list(['scale', 'offsetX', 'offsetY', 'rotation'], (k, i) => `<label>${['比例', 'X 偏移 m', 'Y 偏移 m', '旋转 °'][i]} ${field(k, k.startsWith('offset') ? o[k] / 10 : o[k]).replace('step="any"', k.startsWith('offset') ? 'step="0.1"' : 'step="any"')}</label>`)}</div>
 <div class="bar">两点标定 <label>原图映射长度 px <input type="number" id="pixels" min="1"></label><label>实际 m <input type="number" id="meters" min="0.1" step="0.1"></label>${button('计算比例', 'scale')}${button('人工校准确认', 'confirm', 'primary')}</div><small>以比例 1 的图纸坐标测量，横向全宽 ${s.W * 10} px。偏移步进 0.1 m。</small>`
     : ''
 }</div>`
}
function custom(plan = s) {
  return plan.venue.mode === 'custom' || !!plan.venue.customPhotoDataUrl || !!plan.venue.customFloorplanDataUrl
}
function photos() {
  const own = custom()
  const url = s.aiRenderDataUrl || (own ? s.venue.customPhotoDataUrl : pictures[s.v - 1][1])
  const title = s.aiRenderDataUrl
    ? '商业效果图 · AI 生成'
    : own
      ? '客户上传场地图（仅作场地示意）'
      : '商业氛围效果图（Nano Banana · 方案示意）'
  const label = s.aiRenderDataUrl ? GENERATED_LABEL : own ? UPLOAD_LABEL : AI_RENDER_LABEL
  if (s.aiRenderDataUrl || !own) return alignmentHtml(s, {
    url, title, label, action: renderButton(),
    redraw: !client && renderAvailable && !drawing ? button('几何漂移？一键强锁重绘', 'ai-relock', 'primary') : '',
    download: button('导出 PNG（方案示意 · 实时 3D 渲染）', 'png'),
  })
  return `<div class="photos"><div><h3>${title}</h3>${url ? `<img alt="场地参考" src="${esc(url)}"><p class="warning">${label}</p>` : '<div class="empty">尚未上传场地图</div>'}${renderButton()}</div><div><h3>实时 3D 布局渲染快照</h3><div id="snapshot" class="empty">正在渲染</div><p>${LIVE3D_LABEL}</p>${button('导出 PNG（方案示意 · 实时 3D 渲染）', 'png', 'primary')}</div></div>`
}
function pending() {
  const p = s.pendingConfirm
  return !p
    ? ''
    : `<h3>待确认授权 · 仍差 ${yuan(p.gapCents)}</h3>${list(p.options, (op, i) => `<p>节省 <b>${yuan(op.savingsCents)}</b> · 调整后 ${yuan(op.resultTotalCents)}<br>${esc(op.impact)}</p>${button('授权：' + op.reason, 'allow' + i, 'primary')}`)} ${button('暂不', 'dismiss')}`
}
function diffHtml(diff) {
  return list(
    diff || [],
    (d) => `<div>${esc(d.label)}　<del>${esc(d.before)}</del> → <b>${esc(d.after)}</b></div>`,
  )
}
function checkProgress(items) {
  const count = items.filter(r => r.checked).length
  return count === items.length
    ? '<b class="all-checked">✓ 全部物料已人工校对</b>'
    : '人工校对进度：已核对 ' + count + ' / ' + items.length + ' 项'
}

function materialEditor(items) {
  const row = (r, i) => {
    const text = k => field(k, r[k] ?? '', i, 'text')
    const qty = r.areaAxis
      ? `<span title="点击编号修改尺寸">${r.w/10}×${r[r.areaAxis]/10}=${r.qty} ㎡</span>`
      : field('qty', r.qty, i) + (r.custom ? text('unit') : ' ' + esc(r.unit))
    const id = r.kind === 'extra' ? r.id : `<button data-point="${r.id}" title="编辑点位尺寸">${r.id}</button>`
    return `<tr data-material="${r.id}">
      <td><input aria-label="${r.id} 人工校对" type="checkbox" data-field="checked" data-i="${i}" ${r.checked ? 'checked' : ''}></td>
      <td>${id}${r.custom ? button('删除','remove-extra-' + r.id) : ''}</td>
      <td>${text('name')}${text('unitSpec')}</td><td>${text('material')}</td>
      <td>${qty}</td><td>${field('price', r.price, i)}</td>
      <td>${text('checkNote').replace('<input', '<input placeholder="校对备注"')}</td></tr>`
  }
  return `<div class="bar"><span id="check-progress" aria-live="polite">${checkProgress(items)}</span>
    ${button('全部标为已校对','check-all')}${button('+ 新增自定义物料','add-extra','primary')}</div>
    <div class="sheet"><table class="materials"><thead><tr><th>校对</th><th>编号</th><th>物料名称 / 单件规格</th>
    <th>材质</th><th>数量 / 单位</th><th>单价（元）</th><th>校对备注</th></tr></thead>
    <tbody>${list(items, row)}</tbody></table></div>`
}

function render(inlineEdit = false) {
  const q = quote(s)
  if (!s.points[idx]) idx = 0
  const p = q.items[idx],
    badge = geometryBadge(s)
  const exp = (label, cmd) =>
    button(label, cmd, 'primary').replace(
      '<button',
      badge.level === 'error' ? '<button disabled' : '<button',
    )
  document.body.classList.toggle('client', client)
  $('#mode').setAttribute('aria-pressed', String(client))
  $('#mode').textContent = client ? '设计师工作模式' : '客户演示模式'
  $('#zip').innerHTML = blank
    ? button('一键导出成品包', 'zip', 'primary').replace('<button', '<button disabled')
    : exp('一键导出成品包', 'zip')
  $('#switch').value = active
  $('#pending').innerHTML = client || blank ? '' : pending()
  $('#mounted').innerHTML = list([photoKey, floorKey], (key) =>
    s.venue[key] ? button((key === photoKey ? '实拍图' : '底图') + '已挂载 ×', 'detach-' + key) : '',
  )
  $('#note').innerHTML =
    esc(note) +
    diffHtml(lastDiff) +
    (unknown.length ? `<p>以下条款未理解，请确认<br>${esc(unknown.join('、'))}</p>` : '')
  $('#chips').innerHTML = blank
    ? ''
    : list(
        [
          '把主舞台加宽到12米',
          s.v === 1 ? '增加2个市集展棚' : '增加1个市集展棚',
          '预算压到20000以内',
          '换6%含税报价',
          '撤销修改',
        ],
        (t) => button(t, t),
      )
  $('#flow').innerHTML = list(
    steps,
    (t, i) =>
      `<div class="${!blank && i < progress ? 'done' : ''}"><b>${!blank && i < progress ? '✓' : i + 1}</b>${t}</div>`,
  )
  if (blank) {
    const preImg = [
      s.venue.customPhotoDataUrl
        ? `<div><small>已挂载场地实拍图</small><img alt="实拍预览" src="${esc(s.venue.customPhotoDataUrl)}" style="max-height:180px;border-radius:8px;display:block;margin-top:6px"></div>`
        : '',
      s.venue.customFloorplanDataUrl
        ? `<div><small>已挂载平面底图</small><img alt="底图预览" src="${esc(s.venue.customFloorplanDataUrl)}" style="max-height:180px;border-radius:8px;display:block;margin-top:6px"></div>`
        : '',
    ]
      .filter(Boolean)
      .join('')
    $('main').innerHTML =
      `<nav>${list(tabs, (name, i) => button(name, 'tab' + i, i === 0 ? 'on' : ''))}</nav><div class="page"><div class="heading"><div><h2>${esc(s.title)}</h2><div class="good warn">空白自定义场地 · 等待输入需求生成点位与报价</div></div><div class="total">含税总计<strong>¥0.00</strong></div></div><div class="empty" style="padding:36px 24px;text-align:center;line-height:1.9"><h3 style="margin:0 0 8px">✨ 全新空白场地已就绪（零残留）</h3><p style="margin:0 0 14px;color:#556">请在左侧对话框输入活动需求（如场地尺寸、人数、预算），并可直接拖入/上传实拍图与平面底图；点击「发送指令」即可从零生成 2D 平面图、实时 3D、策展方案书与报价单。</p>${preImg ? `<div style="display:flex;gap:16px;justify-content:center;flex-wrap:wrap;margin:14px 0">${preImg}</div>` : ''}</div>${client ? '' : venueEditor()}</div>`
    return
  }
  // Keep the next editor mounted when the previous cell commits on blur.
  if (inlineEdit && tab === 5 && !client && $('#check-progress')) {
    $('#check-progress').innerHTML = checkProgress(q.items)
    $('.total strong').textContent = yuan(q.total)
    return
  }
  if (tab === 2 && badge.level === 'ok') badge.text = '2D 与 3D 共用本版点位 · 效果图需目视核验'
  const pdf = exp('导出活动方案 PDF', 'pdf')
  let body = ''
  if (tab <= 1) {
    const graphic =
      tab === 0
        ? `${svg(s, p.id)}<div class="legend">每格 1 m　·　粗线 5 m　<span>┄ 安全通道</span>　<em>▧ 扩展预留区</em>　↑ 北　·　左上角为原点</div>`
        : `<div id="space"></div><div class="canonical-guide">标准机位 · ${esc(orientation(s))}</div><div class="bar">${list(['canonical', 'iso', 'top', 'audience', 'stage'], (k, i) => button(['恢复同机位 · 正南', '轴测', '俯视', '观众视角', '舞台视角'][i], 'camera-' + k, camera === k ? 'primary' : ''))}${button('导出 PNG', 'png')}</div><small id="sceneInfo"></small>`
    body = `<div class="split"><div class="drawing">${graphic}</div><div class="points"><h3>点位索引　${s.points.length}</h3>${list(s.points, (r) => `<button class="${p.id === r.id ? 'active' : ''}" data-point="${r.id}"><b>${r.id}</b>${esc(r.name)}</button>`)}</div></div>
 <div class="edit"><h3>${p.id}　${esc(p.name)}　<small>${p.qty} ${p.unit}　${yuan(p.subtotal)}　${esc(p.unitSpec)}</small></h3>
 ${client ? `${p.spec} m　·　${esc(p.material)}` : `<div class="fields">${list(['x', 'y', 'w', 'd', 'h'], (k, i) => `<label>${['X', 'Y', '宽', '深', '高'][i]} m ${field(k, p[k] / 10, idx)}</label>`)}${p.pricingMode === 'area' ? '' : `<label>数量 ${field('qty', p.qty, idx)}</label>`}<label>材质 ${field('material', p.material, idx, 'text')}</label></div>`}</div>${!client && !tab ? venueEditor() : ''}`
  } else if (tab === 2) body = photos()
  else if (tab === 3) body = '<div class="bar">' + pdf + '</div><article>' + renderBriefHtml(buildCuratorialBrief(s)) + '</article>'
  else if (tab === 4) {
    const { tiers } = compareTiers(s)
    body = `<div class="tiers">${list(tiers, t => `<div class="${t.tier === s.tier ? 'chosen' : ''}">
      <h3>${esc(t.label)}　${deltaBadge(t.deltaTotalCents)}</h3><strong>${yuan(t.totalCents)}</strong>
      <p>${esc(t.deltaSummary)}</p><small>${esc(t.suitable)}</small><br>
      ${button('切换至' + t.label, 'tier-' + t.tier, t.tier === s.tier ? 'primary' : '')}</div>`)}</div>
      <h3>三档差价明细 · 以标准版为基准</h3>${renderTierDetails(tiers)}`
  } else {
    const bill = tab === 6
    if (bill)
      body += client
        ? `<p>${s.inclusive ? '含税' : '不含税'}单价 · 税率 ${s.rate}%</p>`
        : `<div class="bar"><select id="rate">${list([3, 6, 9, 13], (n) => `<option value="${n}" ${s.rate === n ? 'selected' : ''}>${n}%</option>`)}</select><select id="tax"><option>不含税单价</option><option ${s.inclusive ? 'selected' : ''}>含税单价</option></select><label><input type="checkbox" id="fee" ${s.fee ? 'checked' : ''}> 10% 搭建运输费</label><label class="upload">导入价格表 (.xlsx)<input hidden type="file" data-pricebook="1" accept=".xlsx,.xls,.csv"></label>${button('重置价格表', 'reset')}</div>`
    if (!bill && !client) body += materialEditor(q.items)
    else body += `<div class="sheet"><table><thead><tr><th>点位</th><th>物料名称</th><th>单件规格</th><th>${bill ? '计价' : '材质'}</th><th>数量</th><th>单位</th>${bill ? '<th>单价（元）</th><th>金额（元）</th>' : ''}</tr></thead><tbody>${list(
      q.items,
      (r, i) => {
        const read = client
        return `<tr class="${p.id === r.id ? 'active' : ''}"><td>${r.kind === 'extra' ? r.id : `<button data-point="${r.id}">${r.id}</button>`}</td><td>${esc(r.name)}</td><td>${esc(r.unitSpec || r.spec || '—')}</td><td>${bill ? r.mode : read ? esc(r.material) : field('material', r.material, i, 'text')}</td><td>${read || r.pricingMode === 'area' ? r.qty : field('qty', r.qty, i)}</td><td>${esc(r.unit)}</td>${bill ? `<td>${read ? r.price : field('price', r.price, i)}</td><td>${money(r.subtotal)}</td>` : ''}</tr>`
      },
    )}</tbody></table></div>`
    if (bill)
      body += `<div class="sum">搭建运输费　${yuan(q.fee)}　　 未税小计　${yuan(q.net)}　　 税额　${yuan(q.tax)}<h3>含税合计　${yuan(q.total)}　<small>人民币${q.upper}</small></h3></div>`
    body += `<div class="bar">${pdf}${exp('导出方案单 HTML', 'html')}${exp('导出报价单 XLSX', 'xlsx')}<small>按面积计价的数量随点位尺寸更新</small></div>`
  }
  $('main').innerHTML =
    `<nav>${list(tabs, (name, i) => button(name, 'tab' + i, tab === i ? 'on' : ''))}</nav><div class="page"><div class="heading"><div><h2>${esc(s.title)}</h2><div class="good ${badge.level}">${client && badge.level === 'error' ? '点位布局待复核' : esc(badge.text)}</div></div><div class="total">含税总计<strong>${yuan(q.total)}</strong></div></div>${body}</div>`
  if (tab === 1) {
    $('#space').append(viewport)
    const view = preview()
    $('#sceneInfo').textContent =
      `${view.seatCount()} 席 · 拖动旋转，滚轮缩放，点击选择点位${client ? '' : ' · ' + (view.mode === 'webgl' ? 'WebGL' : 'Canvas 2.5D')}`
  } else if (tab === 2 && $('.alignment')) {
    void mountAlignment($('.alignment'), s, preview())
  } else if (tab === 2) {
    const dest = $('#snapshot')
    preview()
      .captureWatermarkedPng()
      .then((url) => (dest.innerHTML = url ? `<img alt="实时布局" src="${url}">` : '暂时无法生成预览'))
  }
}
function save() {
  try {
    localStorage.hbird = JSON.stringify(prices)
  } catch {}
}
function change(title, fn, inlineEdit = false) {
  const before = { s, priceList: structuredClone(prices[s.v]), idx, lastBrief, renderPrompt }
  const draft = structuredClone(s)
  let accepted = false
  $('#note').hidden = false
  lastDiff = []
  unknown = []
  try {
    const result = fn(draft) || {}
    unknown = result.unrecognized || []
    note = result.note || result.error || title
    if (result.ok !== false) {
      const next = result.s || draft
      if (errors(next).length) throw Error(errors(next).join('、'))
      lastDiff = Array.isArray(result) ? result : result.diff || []
      if (result.s && (result.independent || active !== String(next.v))) {
        const reuseBlank = blank && active.startsWith('custom-')
        if (!reuseBlank) spaces.set(active, uploadPreview?.before ?? snapshot())
        const nextId = reuseBlank
          ? active
          : result.independent
            ? 'custom-' + ++serial
            : String(next.v)
        enterSpace(nextId, { s: next, blank: false })
        render()
        return true
      }
      if (result.s) lastDiff = commitPlan(structuredClone(s), structuredClone(next))
      if (
        lastDiff.length ||
        result.s ||
        unknown.length ||
        JSON.stringify(s.pendingConfirm) !== JSON.stringify(next.pendingConfirm)
      ) {
        historyStack.push(before)
        if (historyStack.length > 30) historyStack.shift()
        $('#log').insertAdjacentHTML('afterbegin', '<p>' + esc(title) + diffHtml(lastDiff) + '</p>')
        if ($('#log').children.length > 30) $('#log').lastElementChild.remove()
      }
      if (result.s || lastDiff.some(d => !/\.(checked|checkNote|unitSpec)$/.test(d.path) &&
          !/^(extras|prices)\.C\d+\b/.test(d.path) && d.path !== 'total')) {
        delete next.aiRenderDataUrl
        renderPrompt = ''
      }
      inheritFrame(s, next)
      uploadPreview = null
      accepted = true
      s = next
      if (result.s) idx = 0
      const id = lastDiff.find((d) => d.path.startsWith('points.'))?.path.split('.')[1]
      if (id)
        idx = Math.max(
          0,
          s.points.findIndex((r) => r.id === id),
        )
    }
  } catch (e) {
    note = '未应用 · ' + e.message
    prices[before.s.v] = before.priceList
  }
  save()
  render(accepted && inlineEdit)
  if (s.pendingConfirm) $('#pending').scrollTop = 0
  return accepted
}
function userTurn(text) {
  const log = $('#chatLog')
  const turn = document.createElement('section')
  turn.className = 'turn'
  turn.innerHTML = `<div class="user">${esc(text)}</div><div class="assistant">正在拆解需求…</div>`
  log.append(turn)
  if (log.children.length > 20) log.firstElementChild.remove()
  log.scrollTop = log.scrollHeight
  return turn.lastElementChild
}

function reply(bubble, before, tasks, ai, message) {
  const view = preview()
  const badge = geometryBadge(s)
  const seats = s.points.filter((p) => p.kind === 'seating').reduce((n, p) => n + p.qty, 0)
  const sceneState =
    view.seatCount() === seats
      ? (view.mode === 'webgl' ? 'WebGL' : 'Canvas 2.5D') + ' · 已同步 ' + seats + ' 席'
      : '未同步，请检查预览'
  const row = (title, body) => `<div class="module"><b>${title}</b>${body}</div>`
  const diff = lastDiff.length
    ? `<details><summary>查看 ${lastDiff.length} 项变更</summary>${diffHtml(lastDiff)}</details>`
    : ''
  const missing = unknown.length
    ? `<div class="missing">未识别或待确认 · ${esc(unknown.join('、'))}</div>`
    : ''
  const engine = !ai ? '本地确定性语义引擎' : !ai.provider || ai.provider === 'local-agy' ?
    'Gemini 4 Hydrogen（实时多模态）' : esc(providerLabel(ai.provider)) + ' · ' + esc(ai.model)
  bubble.innerHTML =
    row(
      '🧠 意图理解与拆单',
      `<span>${engine}</span><div>${esc(tasks.join(' → '))}</div>${ai ? esc(ai.advice) : ''}${missing}`,
    ) +
    row(
      '📐 空间与几何引擎',
      `${s.W / 10} × ${s.H / 10} m · ${s.points.length} 点位 · ${seats} 席 · ${badge.level === 'error' ? '需校验' : '通道畅通'}<div>${esc(badge.text)}</div>${diff}`,
    ) +
    row('🧊 Three.js 实时 3D', sceneState) +
    row('💰 整数分核价引擎', `<div class="amount">${yuan(before)} → ${yuan(quote(s).total)}</div>`) +
    row(
      '🎨 商业效果图',
      `<div class="art">${message || (renderAvailable ? '本轮未请求生成' : '离线 · 未调用生图')}</div>`,
    ) +
    '<div class="renderAction"></div>'
  $('#note').hidden = true
  refreshAction()
  $('#chatLog').scrollTop = $('#chatLog').scrollHeight
}
function refreshAction() {
  for (const a of document.querySelectorAll('.renderAction')) a.replaceChildren()
  const last = $('#chatLog > :last-child .renderAction')
  if (last) last.innerHTML = renderButton()
}
function undo() {
  const h = historyStack.pop()
  const old = s
  if (h) {
    uploadPreview = null
    s = h.s
    idx = h.idx
    if (!active.startsWith('custom-')) prices[s.v] = h.priceList
    lastBrief = h.lastBrief
    renderPrompt = h.renderPrompt
    $('#log').firstElementChild?.remove()
    save()
  }
  note = h ? '已撤销上一次修改' : '没有可撤销的修改'
  lastDiff = h ? commitPlan(structuredClone(old), structuredClone(s)) : []
  unknown = []
  render()
}
async function request(path, body, timeout) {
  if (!live) throw Error()
  const r = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  })
  if (r.status === 429) throw Object.assign(Error((await r.json()).reason), { limited: true })
  if (!r.ok) throw Error()
  return r.json()
}
function summary(plan) {
  return {
    venue: plan.v,
    entrance: plan.venue.entrance,
    title: plan.title,
    W: plan.W / 10,
    H: plan.H / 10,
    points: plan.points.map((p) => ({
      id: p.id,
      name: p.name,
      width: p.w / 10,
      depth: p.d / 10,
      height: p.h / 10,
      kind: p.kind,
      x: p.x / 10,
      y: p.y / 10,
      qty: p.qty,
      unit: p.unit,
      material: p.material.slice(0, 90),
    })),
  }
}
async function paint(bubble, prompt, lockStrength = 'strict') {
  const target = s
  const version = planVersion(target)
  const art = bubble.querySelector('.art')
  drawing = true
  art.textContent = '正在按当前 3D 蓝图生成效果图…'
  refreshAction()
  if (tab === 2) render()
  try {
    const layout3dDataUrl = await preview().captureBlueprintPng()
    if (!layout3dDataUrl) throw Error()
    const r = await request(
      'ai-render',
      {
        lockStrength,
        prompt: prompt || '按本版场地与点位生成活动全景',
        [modernApi ? 'blueprintDataUrl' : 'layout3dDataUrl']: layout3dDataUrl,
        venueTitle: target.title,
        pointsSummary: summary(target),
        [modernApi ? 'venuePhotoDataUrl' : 'sitePhotoDataUrl']: custom(target)
          ? target.venue.customPhotoDataUrl || undefined
          : pictures[target.v - 1][0],
      },
      350000,
    )
    if (r.provider === 'offline-fallback' || r.isPreset) {
      $('#status').textContent = aiStatus(false, 'offline-fallback')
      art.textContent = r.reason + '。未生成新图，已保留原图和实时 3D。'
      return
    }
    if (!r.ok || !r.imageDataUrl) throw Error()
    $('#status').textContent = aiStatus(true, r.provider)
    const marked = await markedRender(r.imageDataUrl)
    if (s !== target || planVersion(s) !== version) {
      art.textContent = '方案已变化，旧版效果图未应用'
      return
    }
    s = { ...target, aiRenderDataUrl: marked }
    rememberFrame(s, layout3dDataUrl, lockStrength)
    art.innerHTML = `<img alt="${GENERATED_LABEL}" src="${marked}">${GENERATED_LABEL} · v${planVersion(s)}`
  } catch (e) {
    art.textContent = e.limited ? e.message : '本次生图失败，已保留原图与报价'
  } finally {
    drawing = false
    refreshAction()
    if (tab === 2) render()
    if (bubble.parentElement === $('#chatLog').lastElementChild)
      $('#chatLog').scrollTop = $('#chatLog').scrollHeight
  }
}
function clearEntry() {
  $('#brief').value = $('#chat').value = ''
  $('#composer').classList.add('follow')
  $('#brief').tabIndex = -1
  $('#chat').tabIndex = 0
}
async function run(force = false, shortcut = '') {
  const relock = shortcut === 'ai-relock'
  const direct = shortcut === 'ai-render' || relock
  if (direct && drawing) return
  const images = relock || (shortcut && !direct) ? {} : { ...uploadPreview?.images, ...Object.fromEntries(staged) }
  const text = direct
    ? (relock ? '按当前点位强锁重绘' : '重画一张商业效果图')
    : shortcut ||
      $('#brief').value.trim() ||
      (force && !Object.keys(images).length
        ? lastBrief
        : staged.size || s.venue.customPhotoDataUrl || s.venue.customFloorplanDataUrl
          ? '更新场地附件'
          : '')
  if (live) await ready
  if (!text || document.body.inert || client) return
  const before = quote(s).total
  const bubble = userTurn(
    [text, images.customPhotoDataUrl && '实拍图', images.customFloorplanDataUrl && '平面底图']
      .filter(Boolean)
      .join(' · '),
  )
  if (/^撤销(修改)?$/.test(text)) {
    undo()
    if (!shortcut) clearEntry()
    return reply(bubble, before, [note])
  }
  if (direct && (relock || !staged.size)) {
    lastDiff = []
    unknown = []
    reply(bubble, before, ['按当前点位重绘'])
    if (renderAvailable && !drawing) void paint(bubble, renderPrompt, relock ? 'max' : 'strict')
    return
  }
  document.body.inert = true
  let ai, accepted
  try {
    progress = 0
    $('#note').hidden = true
    render()
    const creating = blank || isNew(text, null, images)
    const photo = images.customPhotoDataUrl || ((!creating || blank) && s.venue.customPhotoDataUrl) || undefined
    const floor = images.customFloorplanDataUrl || ((!creating || blank) && s.venue.customFloorplanDataUrl) || undefined
    const requested = aiAvailable && (!shortcut || direct)
    let fallbackReason
    if (requested) {
      try {
        const data = await request(
          'ai-plan',
          {
            text,
            currentStateSummary: creating ? { venue: s.v } : summary(s),
            newUpload: !!Object.keys(images).length,
            hasPhoto: !!photo,
            photoDataUrl: photo,
            floorplanDataUrl: floor,
          },
          55000,
        )
        if (data.provider === 'offline-fallback') {
          fallbackReason = data.reason
        } else if (
          typeof data.advice !== 'string' ||
          !Array.isArray(data.commands) ||
          !['new', 'modify'].includes(data.mode) ||
          ![1, 2].includes(data.venue)
        ) {
          throw Error()
        } else ai = data
      } catch (e) {
        if (e.limited) fallbackReason = e.message
      }
      $('#status').textContent = aiStatus(!!ai, fallbackReason ? 'offline-fallback' : ai?.provider)
    }
    const fresh = blank || isNew(text, ai, images)
    if (blank) {
      if (s.venue.customPhotoDataUrl && !images.customPhotoDataUrl) images.customPhotoDataUrl = s.venue.customPhotoDataUrl
      if (s.venue.customFloorplanDataUrl && !images.customFloorplanDataUrl) images.customFloorplanDataUrl = s.venue.customFloorplanDataUrl
    }
    if (fresh) tab = 0
    progress = 4
    let result
    accepted = change((fresh ? '生成方案 · ' : '') + text, (d) => {
      result = executeTurn(d, text, fresh, prices, ai, images)
      return {
        ...result,
        independent: fresh && (blank || result.s?.venue.mode === 'custom'),
        note:
          (ai ? 'AI 建议 · ' + ai.advice + '　' : requested ? '已回退本地规划 · ' : '') + result.note,
      }
    })
    const tasks = result?.tasks || []
    if (fallbackReason) tasks.unshift('已回退本地规划 · ' + fallbackReason)
    if (!accepted) tasks.splice(0, tasks.length, note)
    else {
      if (fresh) lastBrief = text
      if (!shortcut || direct) {
        if (!direct) clearEntry()
        staged.clear()
        showAttachments()
      }
      if (ai?.renderPrompt) renderPrompt = ai.renderPrompt
      if (wantsRender(text)) tasks.push('请求商业效果图')
      if (!tasks.length) tasks.push('沿用当前方案')
    }
    const trigger = accepted && (wantsRender(text) || (!shortcut && photo && $('#autoRender')?.checked))
    reply(bubble, before, tasks, ai, trigger && drawing ? '上一张仍在生成，请稍后重试' : '')
    if (trigger && renderAvailable && !drawing) void paint(bubble, ai?.renderPrompt || text)
  } finally {
    document.body.inert = false
    if (!shortcut) $('#chat').focus({ preventScroll: true })
  }
}
async function exportPdf(html) {
  const filename = 'proposal.pdf'
  if (live) {
    try {
      const response = await fetch('/api/export-pdf', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html, filename }), signal: AbortSignal.timeout(35000),
      })
      if (!response.ok || !response.headers.get('content-type')?.startsWith('application/pdf')) throw Error()
      const pdf = await response.blob()
      if (await pdf.slice(0, 5).text() !== '%PDF-') throw Error()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(pdf)
      a.download = filename
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      return
    } catch {
      // Print the same self-contained document when the local service is unavailable.
    }
  }
  const frame = document.createElement('iframe')
  frame.title = '活动方案 PDF 打印视图'
  frame.style.cssText = 'position:fixed;left:-200vw;top:0;width:210mm;height:297mm;border:0'
  frame.onload = async () => {
    const win = frame.contentWindow
    await win.document.fonts.ready
    win.addEventListener('afterprint', () => frame.remove(), { once: true })
    win.focus()
    win.print()
  }
  frame.srcdoc = html
  document.body.append(frame)
}

async function download(c) {
  if (errors(s).length) return
  try {
    const plan = s
    // Only the explicit free-camera PNG export follows the orbit view.
    const snapshot3dPng = await preview().captureWatermarkedPng(c !== 'png' || tab !== 1)
    const a = document.createElement('a')
    if (c === 'png') {
      if (!snapshot3dPng) throw Error('暂时无法生成预览')
      a.href = snapshot3dPng
      a.download = 'layout-v' + planVersion(plan) + '.png'
      a.click()
      return
    }
    const images = plan.venue.mode === 'custom' ? {} : pictures[plan.v - 1]
    if (c === 'pdf') return await exportPdf(proposal(plan, images, { snapshot3dPng }))
    const f = files(plan, images, { snapshot3dPng })
    a.download = c === 'zip' ? 'venue-' + plan.v + '.zip' : c === 'html' ? 'proposal.html' : 'quote.xlsx'
    const data =
      c === 'zip'
        ? zipSync(
            Object.fromEntries(
              Object.entries(f).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v]),
            ),
          )
        : f[a.download]
    a.href = URL.createObjectURL(new Blob([data]))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  } catch (e) {
    if (client) alert('导出暂不可用')
    else {
      $('#note').hidden = false
      $('#note').textContent = e.message
    }
  }
}
function venueChange(path, value) {
  change('调整场地', (d) => {
    const r = setVenueField(d, path, value)
    if (r.ok && d.venue.mode !== 'custom')
      r.diff = [...r.diff, ...setVenueField(d, 'mode', 'custom').diff]
    return r
  })
}
function pricing(patch) {
  change('调整报价', (d) => ({ diff: commitPlan(d, { ...d, ...patch, pendingConfirm: null }) }))
}
document.onclick = (e) => {
  const el = e.target.closest('[data-point],[data-cmd]')
  if (!el) return
  if (el.dataset.point) {
    if (tab === 5 || tab === 6) tab = 0
    return selectPoint(el.dataset.point)
  }
  const c = el.dataset.cmd
  if (c === 'mode') {
    if (client && designerState) {
      s = designerState
      designerState = null
    }
    client = !client
    try {
      localStorage.hbirdMode = client ? 'client' : 'designer'
    } catch {}
  } else if (c.startsWith('tab')) tab = Number(c.slice(-1))
  else if (c.startsWith('camera-')) {
    camera = c.slice(7)
    for (const button of document.querySelectorAll('[data-cmd^="camera-"]'))
      button.classList.toggle('primary', button === el)
    return scene.setCamera(camera, true)
  } else if (client && c.startsWith('tier-')) {
    designerState ??= s
    s = structuredClone(designerState)
    applyTier(s, c.slice(5))
    if (planVersion(s) !== planVersion(designerState)) delete s.aiRenderDataUrl
    else inheritFrame(designerState, s)
  } else if (c.startsWith('tier-')) return change('切换方案档位', (d) => applyTier(d, c.slice(5)))
  else if (['png', 'zip', 'xlsx', 'html', 'pdf'].includes(c)) return download(c)
  else if (client) return
  else if (c === 'check-all') return change('全部标为已校对', checkAllMaterials)
  else if (c === 'add-extra') {
    if (change('新增自定义物料', addCustomExtra)) {
      const input = $('.materials tr:last-child [data-field=name]')
      input?.select()
      input?.scrollIntoView({ block: 'nearest' })
    }
    return
  } else if (c.startsWith('remove-extra-')) {
    return change('删除自定义物料', d => removeCustomExtra(d, c.slice('remove-extra-'.length)))
  }
  else if (c === 'generate') return run(true)
  else if (c === 'send') return run()
  else if (c.startsWith('detach-')) return venueChange(c.slice(7), null)
  else if (c.startsWith('attachment-')) return editAttachment(c)
  else if (c.startsWith('allow'))
    return change('经用户授权', (d) => confirmPending(d, Number(c.slice(5))))
  else if (c === 'dismiss') return change('暂不授权', (d) => dismissPending(d))
  else if (c === 'confirm') return change('已人工校准', (d) => confirmOverlayCalibration(d))
  else if (c === 'scale') {
    const px = Number($('#pixels').value),
      m = Number($('#meters').value)
    if (px > 0 && m > 0) return venueChange('floorplanOverlay.scale', (100 * m) / px)
    $('#note').hidden = false
    $('#note').textContent = '请输入正数像素长度和真实米数'
    return
  } else if (c === 'reset')
    return change('重置价格表', (d) => {
      const defaults = venue(d.v).prices
      const next = Object.fromEntries(
        d.points.map((p) => [p.priceCode, defaults[p.priceCode] ?? (d.v === 1 ? 62000 : 48000)]),
      )
      if (!active.startsWith('custom-')) delete prices[d.v]
      return commitPlan(d, { ...d, prices: { ...d.prices, ...next }, pendingConfirm: null })
    })
  else return run(false, c)
  render()
  refreshAction()
}
// Keep both historical selectors fillable while presenting one shared editor.
for (const id of ['brief', 'chat']) {
  const input = $('#' + id)
  input.onfocus = () => {
    $('#composer').classList.toggle('follow', id === 'chat')
    $('#brief').tabIndex = id === 'brief' ? 0 : -1
    $('#chat').tabIndex = id === 'chat' ? 0 : -1
  }
  input.oninput = () => {
    $(id === 'brief' ? '#chat' : '#brief').value = input.value
  }
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      void run()
    }
  }
}
const photoKey = 'customPhotoDataUrl',
  floorKey = 'customFloorplanDataUrl'
function showAttachments() {
  $('#attachments').innerHTML = list(
    [...staged],
    ([key, url]) =>
      `<div><img alt="待发附件" src="${url}"><span>${key === photoKey ? '实拍图' : '底图'}</span>${button(key === photoKey ? '作底图' : '作实拍图', 'attachment-swap-' + key)}${button('移除', 'attachment-remove-' + key)}</div>`,
  )
}
function editAttachment(cmd) {
  const [, action, key] = cmd.split('-')
  const other = key === photoKey ? floorKey : photoKey
  const url = staged.get(key)
  staged.delete(key)
  if (action === 'swap') {
    if (staged.has(other)) staged.set(key, staged.get(other))
    staged.set(other, url)
  }
  showAttachments()
}
async function upload(file, floor, pending = false) {
  document.body.inert = true
  let img
  try {
    if (!/^image\/(?:jpeg|png|webp)$/.test(file.type)) throw Error()
    img = await createImageBitmap(file)
    const canvas = document.createElement('canvas'),
      scale = 1600 / Math.max(img.width, img.height)
    if (img.width / img.height > 8 || img.height / img.width > 8) throw Error()
    const w = (canvas.width = Math.round(img.width * scale)),
      h = (canvas.height = Math.round(img.height * scale)),
      ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    watermarkPhoto(ctx, w, h)
    let url = canvas.toDataURL(floor ? 'image/png' : 'image/jpeg', 0.94)
    for (let quality = 0.9; url.length > 2950000 && quality > 0.3; quality -= 0.1)
      url = canvas.toDataURL('image/jpeg', quality)
    if (url.length > 2950000) throw Error()
    const key = floor ? floorKey : photoKey
    if (pending) staged.set(key, url)
    else {
      staged.delete(key)
      // File inputs preview immediately. A subsequent new brief moves only these uploads.
      const preview = uploadPreview ?? { before: snapshot(), images: {} }
      venueChange(key, url)
      if (s.venue[key] === url) {
        preview.images[key] = url
        uploadPreview = preview
      }
      $('#note').textContent =
        (floor ? '平面底图已挂载 · 请校准' : '场地实拍已挂载') + ' · ' + UPLOAD_LABEL
    }
    showAttachments()
  } catch {
    $('#note').hidden = false
    $('#note').textContent = '图片无法读取，请使用 JPG、PNG 或 WebP'
  } finally {
    img?.close()
    document.body.inert = false
  }
}
async function importPriceFile(file) {
  document.body.inert = true
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const parsed = parsePricebook(bytes, s)
    const before = blank ? 0 : quote(s).total
    const bubble = userTurn('📊 导入价格表 · ' + file.name)
    const ok = change('导入价格表 · ' + file.name, (d) => {
      const prev = structuredClone(d)
      for (const [code, cents] of Object.entries(parsed.updates)) {
        d.prices[code] = cents
        if (!active.startsWith('custom-')) (prices[d.v] ??= {})[code] = cents
      }
      return {
        diff: commitPlan(prev, d),
        note: `已从「${parsed.sheetName}」导入 ${parsed.matched.length} 项单价`,
      }
    })
    const tasks = ok
      ? [
          `📊 解析「${parsed.sheetName}」并匹配更新 ${parsed.matched.length} 项单价`,
          ...parsed.matched.slice(0, 4).map((m) => `${m.id} ${m.name} → ¥${money(m.cents)}`),
        ]
      : [note]
    if (blank) {
      bubble.querySelector('.assistant').innerHTML = `<div class="step"><b>💰 价格表已预装</b><span>已从「${esc(parsed.sheetName)}」导入 ${parsed.matched.length} 项单价，发活动需求生成时将自动按此表核价。</span></div>`
    } else reply(bubble, before, tasks)
    $('#note').hidden = false
    $('#note').textContent = `已导入价格表（${parsed.sheetName} · 更新 ${parsed.matched.length} 项单价）`
  } catch (e) {
    $('#note').hidden = false
    $('#note').textContent = '价格表导入失败 · ' + (e?.message || '请使用标准 .xlsx / .csv 价格表')
  } finally {
    document.body.inert = false
  }
}
const composer = $('#composer')
composer.ondragover = (e) => {
  e.preventDefault()
  composer.classList.add('over')
}
composer.ondragleave = () => composer.classList.remove('over')
composer.ondrop = composer.onpaste = async (e) => {
  composer.classList.remove('over')
  const all = [...(e.dataTransfer || e.clipboardData).files]
  const sheet = all.find((f) => /\.(xlsx|xls|csv)$/i.test(f.name))
  const imgs = all.filter((f) => f.type.startsWith('image/'))
  if (!sheet && !imgs.length && e.type === 'paste') return
  e.preventDefault()
  if (sheet) await importPriceFile(sheet)
  for (const file of imgs.slice(0, 2)) await upload(file, staged.has(photoKey), true)
  $('#chat').focus({ preventScroll: true })
}
document.oninput = (e) => {
  if (e.target.dataset.field === 'opacity')
    $('[data-layer=floorplan]')?.setAttribute('opacity', e.target.value)
}
document.onchange = (e) => {
  if (client) return
  const a = e.target,
    k = a.dataset.field,
    v = Number(a.value),
    p = [...s.points, ...s.extras][Number(a.dataset.i)]
  if (a.id === 'switch') {
    tab = 0
    const id = a.value
    spaces.set(active, snapshot())
    if (id === 'new') {
      const nextSerial = ++serial
      const base = generate('', 1, prices).s
      base.title = '新建自定义场地 #' + nextSerial
      base.venue.name = base.title
      base.venue.mode = 'custom'
      base.venue.customPhotoDataUrl = ''
      base.venue.customFloorplanDataUrl = ''
      delete base.aiRenderDataUrl
      enterSpace('custom-' + nextSerial, {
        s: base,
        blank: true,
        chat: welcomeHtml(true),
        log: '',
        historyStack: [],
      })
      note = '已新建空白自定义场地，请在左侧输入需求或传图'
      render()
    } else {
      const target = spaces.get(id)
      enterSpace(
        id,
        target ?? {
          s: generate('', v, prices).s,
          blank: false,
          chat: welcomeHtml(false),
          log: '',
          historyStack: [],
        },
      )
      note = '已切换至 ' + s.title
      render()
    }
    clearEntry()
    staged.clear()
    showAttachments()
    composer.classList.remove('follow')
    $('#brief').tabIndex = 0
    $('#chat').tabIndex = -1
  } else if (a.dataset.pricebook && a.files[0]) {
    const file = a.files[0]
    a.value = ''
    return importPriceFile(file)
  } else if (a.dataset.photo && a.files[0]) {
    const file = a.files[0]
    a.value = ''
    return upload(file, a.dataset.photo === '2')
  } else if (a.id === 'entrance') venueChange('entrance', a.value)
  else if (a.id === 'rate') pricing({ rate: v })
  else if (a.id === 'tax') pricing({ inclusive: !!a.selectedIndex })
  else if (a.id === 'fee') pricing({ fee: a.checked })
  else if (k) {
    if (
      a.type === 'number' &&
      (!a.value ||
        !Number.isFinite(v) ||
        Math.abs(v) > (k === 'price' ? 1e6 : 10000) ||
        (k === 'price' && Math.abs(v * 100 - Math.round(v * 100)) > 1e-6))
    ) {
      $('#note').hidden = false
      note = '数值无效，请核对尺寸或单价'
      render()
      return
    }
    if (['W', 'H'].includes(k)) return venueChange(k, v * 10)
    if (['rotation', 'scale', 'opacity', 'offsetX', 'offsetY'].includes(k))
      return venueChange('floorplanOverlay.' + k, k.startsWith('offset') ? v * 10 : v)
    change('更新 ' + p.id + ' ' + p.name, (d) => {
      const result = setPointField(
        d,
        p.id,
        k,
        a.type === 'checkbox' ? a.checked : a.type === 'text' ? a.value : ['qty', 'price'].includes(k) ? v : v * 10,
      )
      if (k === 'price' && result.ok && !p.custom && !p.tierOnly && !active.startsWith('custom-')) (prices[d.v] ??= {})[p.priceCode] = d.prices[p.priceCode]
      if (result.ok && tab === 5 && a.type === 'text') a.value = a.value.trim()
      return result
    }, tab === 5)
  }
}
render()
